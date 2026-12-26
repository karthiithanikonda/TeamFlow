import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { toast } from 'sonner';
import { useSession } from './session';

interface RealtimeValue {
  socket: Socket | null;
  connected: boolean;
  online: Set<string>;
}

const RealtimeContext = createContext<RealtimeValue>({ socket: null, connected: false, online: new Set() });

/**
 * One live connection per organization. Events only say what changed. The affected queries are fetched
 * again through the REST API, which applies permissions.
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { session, org, refresh } = useSession();
  const client = useQueryClient();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const userId = session?.user.id;
  const orgId = org?.status === 'ACTIVE' ? org.id : undefined;

  useEffect(() => {
    if (!userId || !orgId) return;
    const next = io({ auth: { organizationId: orgId }, transports: ['websocket', 'polling'] });
    const invalidate = (...keys: string[]) => keys.forEach((key) => void client.invalidateQueries({ queryKey: [key] }));
    let wasConnected = false;

    next.on('connect', () => {
      setConnected(true);
      // Events sent while the connection was down are lost, so everything on screen is refreshed.
      if (wasConnected) void client.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'session' });
      wasConnected = true;
    });
    next.on('disconnect', (reason) => {
      setConnected(false);
      // The server closes the connection after a role change or logout. Check the session, then connect with the new rights.
      if (reason === 'io server disconnect') void refresh().then(() => next.connect());
    });
    next.on('presence:list', (ids: string[]) => setOnline(new Set(ids)));
    next.on('presence', (event: { userId: string; online: boolean }) =>
      setOnline((current) => {
        const copy = new Set(current);
        if (event.online) copy.add(event.userId);
        else copy.delete(event.userId);
        return copy;
      }),
    );
    next.on('session:changed', () => void refresh());
    next.on('task:changed', () => invalidate('tasks', 'task', 'board', 'files', 'analytics', 'dashboard', 'activity', 'project', 'projects', 'sprints'));
    next.on('project:changed', () => invalidate('projects', 'project', 'files', 'analytics', 'dashboard', 'activity', 'conversations'));
    next.on('sprint:changed', () => invalidate('sprints', 'tasks', 'board', 'task', 'analytics', 'activity'));
    next.on('message:new', () => invalidate('conversations'));
    next.on('notification:new', (event: { type: string; title: string; body?: string }) => {
      invalidate('notifications');
      if (event.type !== 'CHAT_MESSAGE' || !location.pathname.startsWith('/messages')) toast(event.title, { description: event.body });
    });
    setSocket(next);
    return () => {
      next.disconnect();
      setSocket(null);
      setConnected(false);
      setOnline(new Set());
    };
  }, [userId, orgId, client, refresh]);

  const value = useMemo(() => ({ socket, connected, online }), [socket, connected, online]);
  return <RealtimeContext value={value}>{children}</RealtimeContext>;
}

export const useRealtime = () => useContext(RealtimeContext);

/** Joins a project or conversation room while a component is on screen, and again after a reconnect. */
export function useRoom(kind: 'project' | 'conversation', id: string | null | undefined) {
  const { socket } = useRealtime();
  useEffect(() => {
    if (!socket || !id) return;
    const join = () => socket.emit(`${kind}:join`, id);
    if (socket.connected) join();
    socket.on('connect', join);
    return () => {
      socket.off('connect', join);
      socket.emit(`${kind}:leave`, id);
    };
  }, [socket, kind, id]);
}
