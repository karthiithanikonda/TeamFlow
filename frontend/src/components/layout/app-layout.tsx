import { useQuery } from '@tanstack/react-query';
import {
  Building2, CalendarDays, ChartNoAxesColumn, Check, ChevronsUpDown, CircleHelp, Files, FolderKanban, Gauge, History, LayoutDashboard, ListTodo, LogOut, Menu as MenuIcon, MessageSquare, Monitor, Moon, Plus, Search,
  Settings, Shield, Sun, User, Users, UsersRound, X, type LucideIcon,
} from 'lucide-react';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { api } from '@/api/client';
import { Avatar } from '@/components/common/bits';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { Spinner } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/fields';
import { Menu, MenuItem, MenuLabel, MenuSeparator } from '@/components/ui/menu';
import { useRealtime } from '@/context/realtime';
import { useSession, useUser } from '@/context/session';
import { useTheme, type Theme } from '@/context/theme';
import { useAction } from '@/hooks/use-action';
import type { Conversation } from '@/types';
import { cn } from '@/utils/cn';
import { label } from '@/utils/format';
import { Logo } from './logo';
import { NotificationBell } from './notification-bell';

function NavItem({ to, icon: Icon, children, badge }: { to: string; icon: LucideIcon; children: string; badge?: number }) {
  return (
    <NavLink to={to} className={({ isActive }) => cn('flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors', isActive ? 'bg-surface font-medium shadow-xs ring-1 ring-line' : 'text-ink/80 hover:bg-ink/6')}>
      <Icon className="size-4 shrink-0 text-muted" aria-hidden />
      <span className="flex-1">{children}</span>
      {badge ? <span className="rounded-full bg-brand px-1.5 text-xs font-semibold text-brand-ink">{badge}</span> : null}
    </NavLink>
  );
}

function OrgSwitcher() {
  const { session, org, switchOrg } = useSession();
  const navigate = useNavigate();
  if (!org) return null;
  return (
    <Menu
      align="start"
      className="w-60"
      trigger={
        <button type="button" className="flex w-full items-center gap-2.5 rounded-lg border bg-surface px-2.5 py-2 text-left hover:border-muted/50">
          {org.hasLogo ? <img src={`/api/v1/organizations/${org.id}/logo`} alt="" className="size-7 rounded-md object-cover" /> : <span className="grid size-7 place-items-center rounded-md bg-brand text-xs font-semibold text-brand-ink">{org.name.slice(0, 1).toUpperCase()}</span>}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{org.name}</span>
            <span className="block text-xs text-muted">{label(org.role)}</span>
          </span>
          <ChevronsUpDown className="size-4 text-muted" aria-hidden />
        </button>
      }
    >
      <MenuLabel>Your organizations</MenuLabel>
      {session?.organizations.map((item) => (
        <MenuItem key={item.id} onSelect={() => { switchOrg(item.id); void navigate('/dashboard'); }}>
          <span className="flex-1 truncate">{item.name}</span>
          {item.id === org.id && <Check aria-label="Selected" />}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem onSelect={() => void navigate('/organizations/new')}><Plus /> New organization</MenuItem>
    </Menu>
  );
}

function Sidebar() {
  const { org, can } = useSession();
  const user = useUser();
  const active = org?.status === 'ACTIVE';
  const conversations = useQuery({ queryKey: ['conversations'], queryFn: () => api.get<Conversation[]>('/conversations'), enabled: active });
  const unread = conversations.data?.reduce((sum, item) => sum + item.unreadCount, 0);
  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto p-3">
      <Link to="/dashboard" className="px-1.5 pt-1.5"><Logo /></Link>
      <OrgSwitcher />
      {active && (
        <nav aria-label="Main" className="space-y-5">
          <div className="space-y-0.5">
            <NavItem to="/dashboard" icon={LayoutDashboard}>Dashboard</NavItem>
            <NavItem to="/my-tasks" icon={ListTodo}>My tasks</NavItem>
            <NavItem to="/projects" icon={FolderKanban}>Projects</NavItem>
            <NavItem to="/calendar" icon={CalendarDays}>Calendar</NavItem>
            <NavItem to="/messages" icon={MessageSquare} badge={unread}>Messages</NavItem>
            <NavItem to="/files" icon={Files}>Files</NavItem>
          </div>
          <div className="space-y-0.5">
            <NavItem to="/people" icon={Users}>People</NavItem>
            <NavItem to="/teams" icon={UsersRound}>Teams</NavItem>
            {can('workload.view') && <NavItem to="/workload" icon={Gauge}>Workload</NavItem>}
            <NavItem to="/analytics" icon={ChartNoAxesColumn}>Analytics</NavItem>
            {org.role !== 'VIEWER' && <NavItem to="/activity" icon={History}>Activity</NavItem>}
          </div>
          {can('org.update') && <NavItem to="/organization" icon={Building2}>Organization settings</NavItem>}
        </nav>
      )}
      <div className="mt-auto space-y-0.5">
        {user.platformRole === 'SUPER_ADMIN' && <NavItem to="/admin" icon={Shield}>Platform admin</NavItem>}
        <NavItem to="/help" icon={CircleHelp}>Help</NavItem>
      </div>
    </div>
  );
}

const THEMES: { value: Theme; name: string; icon: LucideIcon }[] = [
  { value: 'light', name: 'Light', icon: Sun },
  { value: 'dark', name: 'Dark', icon: Moon },
  { value: 'system', name: 'Same as system', icon: Monitor },
];

function UserMenu() {
  const user = useUser();
  const { signOut } = useSession();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();
  return (
    <Menu trigger={<button type="button" className="rounded-full" aria-label="Account menu"><Avatar person={user} size={32} /></button>}>
      <div className="px-2.5 py-2">
        <div className="font-medium">{user.name}</div>
        <div className="text-[0.8125rem] text-muted">{user.email}</div>
      </div>
      <MenuSeparator />
      <MenuItem onSelect={() => void navigate('/settings/profile')}><User /> Profile</MenuItem>
      <MenuItem onSelect={() => void navigate('/settings/preferences')}><Settings /> Settings</MenuItem>
      <MenuSeparator />
      <MenuLabel>Theme</MenuLabel>
      {THEMES.map(({ value, name, icon: Icon }) => (
        <MenuItem key={value} onSelect={() => setTheme(value)}><Icon /> <span className="flex-1">{name}</span>{theme === value && <Check aria-label="Selected" />}</MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem onSelect={() => void signOut().then(() => navigate('/login'))}><LogOut /> Log out</MenuItem>
    </Menu>
  );
}

function VerifyBanner() {
  const user = useUser();
  const resend = useAction(() => api.post('/auth/resend-verification'), { success: 'Email sent. Check your inbox.' });
  if (user.emailVerified) return null;
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b bg-warn-soft px-4 py-2 text-sm">
      Confirm {user.email} to create an organization.
      <button type="button" className="font-medium underline" disabled={resend.isPending} onClick={() => resend.mutate()}>Send the email again</button>
      {import.meta.env.DEV && <Link to="/dev/inbox" className="font-medium underline">Open the development inbox</Link>}
    </div>
  );
}

export function AppLayout() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { org } = useSession();
  const { connected } = useRealtime();
  useEffect(() => setOpen(false), [pathname]);

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const q = String(new FormData(event.currentTarget).get('q')).trim();
    if (q.length >= 2) void navigate(`/search?q=${encodeURIComponent(q)}`);
  };
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_1fr]">
      <a href="#main" className="sr-only z-50 rounded-md bg-brand px-3 py-2 text-brand-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <aside className="sticky top-0 hidden h-dvh border-r bg-rail lg:block"><Sidebar /></aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/45" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-72 max-w-[85vw] border-r bg-rail">
            <Button variant="ghost" size="icon" className="absolute top-3 right-2 z-10" aria-label="Close menu" onClick={() => setOpen(false)}><X /></Button>
            <Sidebar />
          </aside>
        </div>
      )}
      <div className="flex min-h-dvh min-w-0 flex-col">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b bg-page/95 px-4 py-2.5 backdrop-blur-sm sm:px-6">
          <Button variant="ghost" size="icon" className="-ml-2 lg:hidden" aria-label="Open menu" onClick={() => setOpen(true)}><MenuIcon /></Button>
          <form role="search" onSubmit={search} className="relative max-w-md flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input name="q" type="search" minLength={2} disabled={org?.status !== 'ACTIVE'} placeholder="Search projects, tasks, people" aria-label="Search everything" className="pl-9" />
          </form>
          <div className="ml-auto flex items-center gap-1.5">
            {org?.status === 'ACTIVE' && !connected && <span className="hidden text-[0.8125rem] text-muted sm:inline" role="status">Reconnecting…</span>}
            <NotificationBell />
            <UserMenu />
          </div>
        </div>
        <VerifyBanner />
        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<Spinner />}><Outlet /></Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
