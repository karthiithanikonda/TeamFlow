import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { api, ApiError, setCsrfToken, setOrganizationId } from '@/api/client';
import { FullPageLoader, ErrorState } from '@/components/common/states';
import type { Session, SessionOrg } from '@/types';

const ORG_KEY = 'teamflow-organization';

/** Forgets everything the previous person or organization loaded. The session query stays, because this provider is watching it. */
const forgetData = (client: QueryClient) => client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'session' });

interface SessionValue {
  session: Session | null;
  org: SessionOrg | null;
  /** Store the answer of login or registration. */
  signIn: (session: Session) => void;
  signOut: () => Promise<void>;
  switchOrg: (id: string) => void;
  refresh: () => Promise<void>;
  /** Decides what to show. The server checks every permission again. */
  can: (permission: string) => boolean;
}

const SessionContext = createContext<SessionValue | null>(null);

function chooseOrg(session: Session | null, wanted: string | null) {
  const orgs = session?.organizations ?? [];
  return orgs.find((org) => org.id === wanted) ?? orgs.find((org) => org.status === 'ACTIVE') ?? orgs[0] ?? null;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [wantedOrg, setWantedOrg] = useState(() => localStorage.getItem(ORG_KEY));
  const query = useQuery({
    queryKey: ['session'],
    staleTime: 5 * 60_000,
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
    queryFn: () =>
      api.get<Session>('/auth/me').catch((error) => {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }),
  });

  const session = query.data ?? null;
  const org = useMemo(() => chooseOrg(session, wantedOrg), [session, wantedOrg]);
  // Set during render, so the first requests of child components already carry them.
  setCsrfToken(session?.csrfToken ?? '');
  setOrganizationId(org?.id ?? '');

  const signIn = useCallback(
    (next: Session) => {
      forgetData(client);
      client.setQueryData(['session'], next);
    },
    [client],
  );
  const signOut = useCallback(async () => {
    await api.post('/auth/logout').catch((error) => {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    });
    forgetData(client);
    client.setQueryData(['session'], null);
  }, [client]);
  const switchOrg = useCallback(
    (id: string) => {
      localStorage.setItem(ORG_KEY, id);
      setOrganizationId(id);
      setWantedOrg(id);
      forgetData(client);
    },
    [client],
  );
  const refresh = useCallback(() => client.invalidateQueries({ queryKey: ['session'] }), [client]);
  const can = useCallback((permission: string) => org?.permissions.includes(permission) ?? false, [org]);

  const value = useMemo(() => ({ session, org, signIn, signOut, switchOrg, refresh, can }), [session, org, signIn, signOut, switchOrg, refresh, can]);
  if (query.isPending) return <FullPageLoader />;
  if (query.isError) return <div className="grid min-h-dvh place-items-center p-6"><ErrorState error={query.error} onRetry={() => void query.refetch()} /></div>;
  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}

/** For pages behind the login, where a user is always present. */
export function useUser() {
  const { session } = useSession();
  if (!session) throw new Error('This page needs a logged-in user');
  return session.user;
}

export function useOrg() {
  const { org } = useSession();
  if (!org) throw new Error('This page needs an organization');
  return org;
}
