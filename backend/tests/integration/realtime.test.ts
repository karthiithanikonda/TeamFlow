import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createSocketServer } from '../../src/sockets/index.js';
import { app, company, createTask, resetDatabase, type Client } from '../helpers.js';

let server: Server;
let sockets: ReturnType<typeof createSocketServer>;
let a: Awaited<ReturnType<typeof company>>;
let b: Awaited<ReturnType<typeof company>>;
const open: Socket[] = [];

beforeAll(async () => {
  await resetDatabase();
  a = await company('Sigma');
  b = await company('Omega');
  server = createServer(app);
  sockets = createSocketServer(server);
  await new Promise<void>((resolve) => server.listen(0, resolve));
});
afterAll(async () => {
  open.forEach((socket) => socket.disconnect());
  await sockets.close();
});

function connect(client: Pick<Client, 'cookie' | 'orgId'>, origin = 'http://localhost:5173') {
  const { port } = server.address() as AddressInfo;
  const socket = io(`http://localhost:${port}`, { transports: ['websocket'], extraHeaders: { cookie: client.cookie, origin }, auth: { organizationId: client.orgId }, reconnection: false });
  open.push(socket);
  return new Promise<Socket>((resolve, reject) => {
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
  });
}
const next = <T>(socket: Socket, event: string) => new Promise<T>((resolve) => socket.once(event, resolve));
const quiet = (socket: Socket, event: string) =>
  new Promise<boolean>((resolve) => {
    const fail = () => resolve(false);
    socket.once(event, fail);
    setTimeout(() => (socket.off(event, fail), resolve(true)), 300);
  });

describe('live updates', () => {
  it('refuses connections without a session, from other sites and to other organizations', async () => {
    await expect(connect({ cookie: '', orgId: a.dev.orgId })).rejects.toThrow('UNAUTHENTICATED');
    await expect(connect({ cookie: a.dev.cookie, orgId: b.dev.orgId })).rejects.toThrow('NOT_A_MEMBER');
    await expect(connect(a.dev, 'https://evil.example')).rejects.toThrow();
  });

  it('delivers messages, typing and read receipts to the conversation', async () => {
    const [dev, lead] = [await connect(a.dev), await connect(a.lead)];
    const room = a.project.conversationId;
    for (const socket of [dev, lead]) expect(await socket.emitWithAck('conversation:join', room)).toEqual({ ok: true });
    const typing = next<{ name: string }>(lead, 'typing');
    dev.emit('typing', room);
    expect((await typing).name).toBe('Sigma Dev');
    const arrived = next<{ body: string; id: string }>(lead, 'message:new');
    await a.dev.post(`/conversations/${room}/messages`, { body: 'Build is green' }).expect(201);
    const message = await arrived;
    expect(message.body).toBe('Build is green');
    expect((await a.lead.get('/conversations')).body.data.find((item: { id: string }) => item.id === room).unreadCount).toBe(1);
    const read = next<{ userId: string }>(dev, 'message:read');
    await a.lead.post(`/conversations/${room}/read`).expect(200);
    expect((await read).userId).toBe(a.lead.userId);
    expect((await a.lead.get('/conversations')).body.data.find((item: { id: string }) => item.id === room).unreadCount).toBe(0);
    await a.lead.patch(`/messages/${message.id}`, { body: 'Hacked' }).expect(403);
    await a.lead.delete(`/messages/${message.id}`).expect(403);
    await a.dev.patch(`/messages/${message.id}`, { body: 'Build is really green' }).expect(200);
    await a.dev.delete(`/messages/${message.id}`).expect(200);
    const history = (await a.lead.get(`/conversations/${room}/messages`)).body.data.messages;
    expect(history.at(-1)).toMatchObject({ deleted: true, body: '' });
  });

  it('keeps direct messages between two people', async () => {
    const id = (await a.dev.post('/conversations/direct', { userId: a.lead.userId }).expect(200)).body.data.id;
    expect((await a.lead.post('/conversations/direct', { userId: a.dev.userId })).body.data.id).toBe(id);
    await a.dev.post(`/conversations/${id}/messages`, { body: 'Private' }).expect(201);
    await a.lead.get(`/conversations/${id}/messages`).expect(200);
    await a.owner.get(`/conversations/${id}/messages`).expect(404);
    const owner = await connect(a.owner);
    expect(await owner.emitWithAck('conversation:join', id)).toEqual({ ok: false, error: 'NOT_FOUND' });
  });

  it('sends board changes to the project and to nobody else', async () => {
    const [manager, outsider] = [await connect(a.manager), await connect(b.owner)];
    expect(await manager.emitWithAck('project:join', a.project.id)).toEqual({ ok: true });
    expect(await outsider.emitWithAck('project:join', a.project.id)).toEqual({ ok: false, error: 'NOT_FOUND' });
    const task = await createTask(a.manager, a.project.id, { assigneeId: a.dev.userId });
    const silent = quiet(outsider, 'task:changed');
    const moved = next<{ taskId: string; status: string }>(manager, 'task:changed');
    await a.dev.patch(`/tasks/${task.id}/status`, { status: 'IN_PROGRESS' }).expect(200);
    expect(await moved).toMatchObject({ taskId: task.id, status: 'IN_PROGRESS' });
    expect(await silent).toBe(true);
  });

  it('announces presence inside the organization', async () => {
    const watcher = await connect(a.manager);
    const online = next<{ userId: string; online: boolean }>(watcher, 'presence');
    const viewer = await connect(a.viewer);
    expect(await online).toEqual({ userId: a.viewer.userId, online: true });
    const offline = next<{ userId: string; online: boolean }>(watcher, 'presence');
    viewer.disconnect();
    expect(await offline).toEqual({ userId: a.viewer.userId, online: false });
  });

  it('cuts the live connection on logout and when a member leaves the project', async () => {
    const lead = await connect(a.lead);
    await lead.emitWithAck('project:join', a.project.id);
    await a.manager.delete(`/projects/${a.project.id}/members/${a.lead.userId}`).expect(200);
    const silent = quiet(lead, 'task:changed');
    await createTask(a.manager, a.project.id);
    expect(await silent).toBe(true);
    const gone = next(lead, 'disconnect');
    await a.lead.post('/auth/logout').expect(200);
    await gone;
  });
});
