import type { Server as HttpServer } from 'node:http';
import { parseCookie } from './cookies.js';
import { Server, type Socket } from 'socket.io';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { findSession, loadOrgContext, SESSION_COOKIE } from '../middleware/auth.js';
import { requireConversation } from '../modules/messaging/messaging.service.js';
import { requireProject } from '../services/access.js';
import { attachRealtime, rooms } from '../services/realtime.js';
import type { OrgContext } from '../types/context.js';
import { AppError } from '../utils/errors.js';

type Ack = (result: { ok: true } | { ok: false; error: string }) => void;
interface SocketData {
  ctx: OrgContext;
}
type AppSocket = Socket<Record<string, (...args: never[]) => void>, Record<string, (...args: unknown[]) => void>, Record<string, never>, SocketData>;

/** Open connections per person, by organization. One person may have several tabs open. */
const online = new Map<string, Map<string, number>>();

function changePresence(orgId: string, userId: string, step: 1 | -1) {
  const people = online.get(orgId) ?? new Map<string, number>();
  const before = people.get(userId) ?? 0;
  const after = before + step;
  if (after <= 0) people.delete(userId);
  else people.set(userId, after);
  if (people.size === 0) online.delete(orgId);
  else online.set(orgId, people);
  return before > 0 !== after > 0;
}

export function createSocketServer(httpServer: HttpServer) {
  const appOrigin = new URL(env.APP_URL).origin;
  const io = new Server(httpServer, {
    cors: { origin: appOrigin, credentials: true },
    maxHttpBufferSize: 100_000,
    // CORS does not cover WebSocket connections, so the origin is checked here as well.
    allowRequest: (req, callback) => callback(null, !req.headers.origin || req.headers.origin === appOrigin),
  });
  attachRealtime(io);

  io.use(async (socket, next) => {
    try {
      const session = await findSession(parseCookie(socket.handshake.headers.cookie)[SESSION_COOKIE]);
      if (!session) return next(new Error('UNAUTHENTICATED'));
      socket.data.ctx = await loadOrgContext(session, z.string().optional().catch(undefined).parse(socket.handshake.auth.organizationId));
      return next();
    } catch (error) {
      return next(new Error(error instanceof AppError ? error.code : 'CONNECTION_FAILED'));
    }
  });

  io.on('connection', (raw) => {
    const socket = raw as unknown as AppSocket;
    const { ctx } = socket.data;
    void socket.join([rooms.user(ctx.user.id), rooms.session(ctx.sessionId), rooms.org(ctx.orgId), rooms.member(ctx.orgId, ctx.user.id)]);
    if (changePresence(ctx.orgId, ctx.user.id, 1)) io.to(rooms.org(ctx.orgId)).emit('presence', { userId: ctx.user.id, online: true });
    raw.emit('presence:list', [...(online.get(ctx.orgId)?.keys() ?? [])]);

    /** Runs a room request with a fresh membership check, so a stale connection cannot join anything new. */
    const guarded = (check: (fresh: OrgContext, id: string) => Promise<unknown>, room: (id: string) => string) => async (input: unknown, ack?: Ack) => {
      const reply: Ack = typeof ack === 'function' ? ack : () => undefined;
      try {
        const id = z.uuid().parse(input);
        await check(await loadOrgContext(ctx, ctx.orgId), id);
        await raw.join(room(id));
        reply({ ok: true });
      } catch (error) {
        if (!(error instanceof AppError) && !(error instanceof z.ZodError)) logger.error({ err: error }, 'Socket request failed');
        reply({ ok: false, error: error instanceof AppError ? error.code : 'BAD_REQUEST' });
      }
    };

    raw.on('project:join', guarded((fresh, id) => requireProject(fresh, id), rooms.project));
    raw.on('conversation:join', guarded((fresh, id) => requireConversation(fresh, id), rooms.conversation));
    raw.on('project:leave', (id: unknown) => typeof id === 'string' && void raw.leave(rooms.project(id)));
    raw.on('conversation:leave', (id: unknown) => typeof id === 'string' && void raw.leave(rooms.conversation(id)));

    raw.on('typing', (id: unknown) => {
      // Joining the room was the permission check, so being in it is enough.
      if (typeof id !== 'string' || !raw.rooms.has(rooms.conversation(id))) return;
      raw.to(rooms.conversation(id)).emit('typing', { conversationId: id, userId: ctx.user.id, name: ctx.user.name });
    });

    raw.on('disconnect', () => {
      if (changePresence(ctx.orgId, ctx.user.id, -1)) io.to(rooms.org(ctx.orgId)).emit('presence', { userId: ctx.user.id, online: false });
    });
  });
  return io;
}
