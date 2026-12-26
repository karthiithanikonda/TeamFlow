import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { api } from '@/api/client';
import { Badge, PageHeader, Pagination, Panel, SearchInput, Stat, Table } from '@/components/common/bits';
import { QueryView } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Select, Switch } from '@/components/ui/fields';
import { useUser } from '@/context/session';
import { useAction } from '@/hooks/use-action';
import { useDebounced } from '@/hooks/use-debounced';
import type { Page } from '@/types';
import { cn } from '@/utils/cn';
import { formatBytes, formatDay, plural, timeAgo } from '@/utils/format';

interface Overview {
  totals: { users: number; newUsers: number; activeSessions: number; organizations: number; suspended: number; projects: number; tasks: number; messages: number; files: number; storageBytes: number };
  health: { databaseMs: number; redis: string; jobs: { driver: string; waiting: number; failed: number }; uptimeSeconds: number; memoryMb: number; nodeVersion: string; emailDriver: string; storageDriver: string; aiConfigured: boolean };
}
interface AdminOrg { id: string; name: string; status: 'ACTIVE' | 'SUSPENDED'; createdAt: string; memberCount: number; projectCount: number; owner: { name: string; email: string } | null }
interface AdminUser { id: string; name: string; email: string; status: 'ACTIVE' | 'DISABLED'; platformRole: string; emailVerifiedAt: string | null; lastLoginAt: string | null; createdAt: string; organizationCount: number }

export const AdminLayout = () => (
  <>
    <PageHeader title="Platform administration" description="Accounts and organizations on this TeamFlow server. The content of a workspace stays private to its members." />
    <nav aria-label="Administration" className="mb-6 flex gap-1 border-b">
      {[['/admin', 'Overview'], ['/admin/organizations', 'Organizations'], ['/admin/users', 'Users']].map(([to, name]) => <NavLink key={to} to={to!} end className={({ isActive }) => cn('-mb-px border-b-2 px-3 py-2 text-sm', isActive ? 'border-brand font-medium' : 'border-transparent text-muted hover:text-ink')}>{name}</NavLink>)}
    </nav>
    <Outlet />
  </>
);

export function AdminOverviewPage() {
  const query = useQuery({ queryKey: ['admin', 'overview'], queryFn: () => api.get<Overview>('/admin/overview'), refetchInterval: 15_000 });
  const settings = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => api.get<{ registrationOpen: boolean }>('/admin/settings') });
  const save = useAction((registrationOpen: boolean) => api.patch('/admin/settings', { registrationOpen }), { refresh: ['admin'], success: 'Setting saved' });
  return (
    <QueryView query={query}>
      {({ totals, health }) => {
        const hours = Math.floor(health.uptimeSeconds / 3600);
        const rows: [string, string][] = [
          ['Database', `answers in ${health.databaseMs} ms`], ['Redis', health.redis], ['Background jobs', `${health.jobs.driver}, ${health.jobs.waiting} waiting, ${health.jobs.failed} failed`],
          ['Running for', hours > 0 ? plural(hours, 'hour') : plural(Math.floor(health.uptimeSeconds / 60), 'minute')], ['Memory', `${health.memoryMb} MB`], ['Email', health.emailDriver === 'smtp' ? 'SMTP server' : 'Not sent, development only'], ['File storage', health.storageDriver], ['AI provider', health.aiConfigured ? 'configured' : 'not configured'], ['Node.js', health.nodeVersion],
        ];
        return (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Users" value={totals.users} hint={`${totals.newUsers} new in 30 days`} /><Stat label="Organizations" value={totals.organizations} hint={`${totals.suspended} suspended`} /><Stat label="Active sessions" value={totals.activeSessions} /><Stat label="Stored files" value={totals.files} hint={formatBytes(totals.storageBytes)} /><Stat label="Projects" value={totals.projects} /><Stat label="Tasks" value={totals.tasks} /><Stat label="Messages" value={totals.messages} /></div>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Panel title="System health"><dl className="grid grid-cols-[9rem_1fr] gap-y-2.5 text-sm">{rows.map(([name, value]) => <div key={name} className="contents"><dt className="text-muted">{name}</dt><dd>{value}</dd></div>)}</dl></Panel>
              <Panel title="Platform settings"><div className="flex items-center justify-between gap-4 text-sm"><div>Open registration<p className="text-muted">When off, only invited people can create an account.</p></div>{settings.data && <Switch label="Open registration" checked={settings.data.registrationOpen} disabled={save.isPending} onChange={(value) => save.mutate(value)} />}</div></Panel>
            </div>
          </div>
        );
      }}
    </QueryView>
  );
}

function useAdminList<T>(path: string) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounced(text);
  const query = useQuery({ queryKey: ['admin', path, search, status, page], queryFn: () => api.get<Page<T>>(path, { search, status, page }), placeholderData: keepPreviousData });
  return { query, setPage, bar: { text, status, setText: (value: string) => { setText(value); setPage(1); }, setStatus: (value: string) => { setStatus(value); setPage(1); } } };
}

const Bar = ({ text, status, setText, setStatus, statuses, placeholder }: { text: string; status: string; setText: (value: string) => void; setStatus: (value: string) => void; statuses: [string, string][]; placeholder: string }) => (
  <div className="mb-4 flex flex-wrap gap-2"><SearchInput value={text} onChange={setText} placeholder={placeholder} /><Select aria-label="Status" className="w-auto" value={status} onChange={(event) => setStatus(event.target.value)}><option value="">All statuses</option>{statuses.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</Select></div>
);

export function AdminOrganizationsPage() {
  const { query, setPage, bar } = useAdminList<AdminOrg>('/admin/organizations');
  const [target, setTarget] = useState<AdminOrg | null>(null);
  const save = useAction((input: { id: string; status: string }) => api.patch(`/admin/organizations/${input.id}`, { status: input.status }), { refresh: ['admin'], success: 'Organization updated', onSuccess: () => setTarget(null) });
  return (
    <>
      <Bar {...bar} placeholder="Search organizations" statuses={[['ACTIVE', 'Active'], ['SUSPENDED', 'Suspended']]} />
      <QueryView query={query}>
        {(data) => (
          <>
            <Table head={['Organization', 'Owner', 'Members', 'Projects', 'Created', 'Status', '']}>
              {data.items.map((org) => <tr key={org.id}><td className="font-medium">{org.name}</td><td>{org.owner?.name}<div className="text-[0.8125rem] text-muted">{org.owner?.email}</div></td><td>{org.memberCount}</td><td>{org.projectCount}</td><td className="whitespace-nowrap">{formatDay(org.createdAt)}</td><td><Badge tone={org.status === 'ACTIVE' ? 'brand' : 'danger'}>{org.status === 'ACTIVE' ? 'Active' : 'Suspended'}</Badge></td><td className="text-right">{org.status === 'ACTIVE' ? <Button variant="ghost" size="sm" onClick={() => setTarget(org)}>Suspend</Button> : <Button variant="outline" size="sm" onClick={() => save.mutate({ id: org.id, status: 'ACTIVE' })}>Reactivate</Button>}</td></tr>)}
            </Table>
            <Pagination {...data} onChange={setPage} />
          </>
        )}
      </QueryView>
      <ConfirmDialog open={target !== null} onOpenChange={() => setTarget(null)} title={`Suspend ${target?.name ?? 'organization'}?`} description="Its members cannot open the workspace until you reactivate it. No data is deleted." action="Suspend organization" loading={save.isPending} onConfirm={() => target && save.mutate({ id: target.id, status: 'SUSPENDED' })} />
    </>
  );
}

export function AdminUsersPage() {
  const me = useUser();
  const { query, setPage, bar } = useAdminList<AdminUser>('/admin/users');
  const [target, setTarget] = useState<AdminUser | null>(null);
  const save = useAction((input: { id: string; status: string }) => api.patch(`/admin/users/${input.id}`, { status: input.status }), { refresh: ['admin'], success: 'Account updated', onSuccess: () => setTarget(null) });
  return (
    <>
      <Bar {...bar} placeholder="Search by name or email" statuses={[['ACTIVE', 'Active'], ['DISABLED', 'Disabled']]} />
      <QueryView query={query}>
        {(data) => (
          <>
            <Table head={['User', 'Organizations', 'Email', 'Last login', 'Status', '']}>
              {data.items.map((user) => <tr key={user.id}><td><span className="font-medium">{user.name}</span> {user.platformRole === 'SUPER_ADMIN' && <Badge tone="brand">Super admin</Badge>}<div className="text-[0.8125rem] text-muted">{user.email}</div></td><td>{user.organizationCount}</td><td>{user.emailVerifiedAt ? 'Confirmed' : 'Not confirmed'}</td><td className="whitespace-nowrap">{user.lastLoginAt ? timeAgo(user.lastLoginAt) : 'Never'}</td><td><Badge tone={user.status === 'ACTIVE' ? 'brand' : 'danger'}>{user.status === 'ACTIVE' ? 'Active' : 'Disabled'}</Badge></td><td className="text-right">{user.id !== me.id && (user.status === 'ACTIVE' ? <Button variant="ghost" size="sm" onClick={() => setTarget(user)}>Disable</Button> : <Button variant="outline" size="sm" onClick={() => save.mutate({ id: user.id, status: 'ACTIVE' })}>Enable</Button>)}</td></tr>)}
            </Table>
            <Pagination {...data} onChange={setPage} />
          </>
        )}
      </QueryView>
      <ConfirmDialog open={target !== null} onOpenChange={() => setTarget(null)} title={`Disable ${target?.name ?? 'account'}?`} description="They are logged out everywhere and cannot log in until you enable the account again." action="Disable account" loading={save.isPending} onConfirm={() => target && save.mutate({ id: target.id, status: 'DISABLED' })} />
    </>
  );
}
