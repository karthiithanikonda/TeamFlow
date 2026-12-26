import type { Server } from 'socket.io';

/**
 * Thin wrapper so services can send live events without knowing about Socket.IO.
 * Change events carry ids only. Clients refetch through the REST API, which checks permissions again.
 */
let io: Server | null = null;

export const attachRealtime = (server: Server | null) => {
  io = server;
};

export const rooms = {
  user: (userId: string) => `user:${userId}`,
  session: (sessionId: string) => `session:${sessionId}`,
  org: (orgId: string) => `org:${orgId}`,
  /** One person inside one organization. */
  member: (orgId: string, userId: string) => `member:${orgId}:${userId}`,
  project: (projectId: string) => `project:${projectId}`,
  conversation: (conversationId: string) => `conversation:${conversationId}`,
};

export function emitTo(room: string | string[], event: string, payload: unknown) {
  if (Array.isArray(room) && room.length === 0) return;
  io?.to(room).emit(event, payload);
}

export function leaveRooms(from: string, targets: string[]) {
  io?.in(from).socketsLeave(targets);
}

export function disconnectRoom(room: string) {
  io?.in(room).disconnectSockets(true);
}
