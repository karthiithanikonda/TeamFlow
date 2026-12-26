import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import { NavLink, Outlet } from 'react-router';
import { z } from 'zod';
import { api } from '@/api/client';
import { Avatar, Badge, PageHeader, Panel, Table } from '@/components/common/bits';
import { FormError } from '@/components/common/form-error';
import { QueryView } from '@/components/common/states';
import { IMAGES, UploadButton } from '@/components/common/upload-button';
import { Button } from '@/components/ui/button';
import { Field, Input, Switch, Textarea } from '@/components/ui/fields';
import { useSession, useUser } from '@/context/session';
import { useTheme, type Theme } from '@/context/theme';
import { useAction } from '@/hooks/use-action';
import { cn } from '@/utils/cn';
import { applyServerError } from '@/utils/form';
import { formatDateTime } from '@/utils/format';

export const SettingsLayout = () => (
  <div className="max-w-3xl">
    <PageHeader title="Settings" />
    <nav aria-label="Settings" className="mb-6 flex gap-1 border-b">
      {[['profile', 'Profile'], ['preferences', 'Preferences'], ['security', 'Security']].map(([to, name]) => <NavLink key={to} to={to!} className={({ isActive }) => cn('-mb-px border-b-2 px-3 py-2 text-sm', isActive ? 'border-brand font-medium' : 'border-transparent text-muted hover:text-ink')}>{name}</NavLink>)}
    </nav>
    <Outlet />
  </div>
);

export function ProfilePage() {
  const user = useUser();
  const { refresh } = useSession();
  const save = useAction((body: object) => api.patch('/users/me', body), { refresh: ['members'], success: 'Profile saved', toastError: false, onSuccess: () => void refresh() });
  const removePicture = useAction(() => api.delete('/users/me/avatar'), { success: 'Picture removed', onSuccess: () => void refresh() });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  };
  return (
    <Panel>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <Avatar person={user} size={64} />
        <UploadButton path="/users/me/avatar" method="PUT" accept={IMAGES} label={user.hasAvatar ? 'Change picture' : 'Add picture'} refresh={['members']} onDone={() => void refresh()} />
        {user.hasAvatar && <Button variant="ghost" size="sm" onClick={() => removePicture.mutate()}>Remove</Button>}
      </div>
      <form onSubmit={submit} className="space-y-4">
        <FormError message={save.error?.message} />
        <Field label="Full name">{(props) => <Input name="name" required minLength={2} maxLength={80} defaultValue={user.name} autoComplete="name" {...props} />}</Field>
        <Field label="Email" hint="The address you log in with.">{(props) => <Input value={user.email} disabled {...props} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Job title">{(props) => <Input name="jobTitle" maxLength={80} defaultValue={user.jobTitle ?? ''} {...props} />}</Field>
          <Field label="Phone">{(props) => <Input name="phone" type="tel" maxLength={30} defaultValue={user.phone ?? ''} autoComplete="tel" {...props} />}</Field>
        </div>
        <Field label="About me">{(props) => <Textarea name="bio" maxLength={500} defaultValue={user.bio ?? ''} {...props} />}</Field>
        <Button type="submit" loading={save.isPending}>Save profile</Button>
      </form>
    </Panel>
  );
}

const KINDS: Record<string, string> = {
  TASK_ASSIGNED: 'A task is assigned to me', TASK_REASSIGNED: 'A task moves to someone else', TASK_STATUS: 'A task changes status or is blocked', TASK_REVIEW: 'A task is ready for my review', TASK_APPROVED: 'My task is approved',
  TASK_COMMENT: 'Someone comments on my task', MENTION: 'Someone mentions me', DEADLINE_APPROACHING: 'A deadline is close', TASK_OVERDUE: 'A task is overdue', ORG_INVITATION: 'I am invited to an organization',
  PROJECT_MEMBER: 'I am added to a project', PROJECT_STATUS: 'A project changes status', SPRINT_UPDATE: 'A sprint starts or ends', CHAT_MESSAGE: 'I get a chat message',
};
interface Preference { type: string; inApp: boolean; email: boolean }

export function PreferencesPage() {
  const { theme, setTheme } = useTheme();
  const query = useQuery({ queryKey: ['preferences'], queryFn: () => api.get<Preference[]>('/users/me/notification-preferences') });
  const save = useAction((preference: Preference) => api.put('/users/me/notification-preferences', preference), { refresh: ['preferences'] });
  return (
    <div className="space-y-6">
      <Panel title="Theme">
        <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
          {([['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as system']] as [Theme, string][]).map(([value, name]) => <button key={value} type="button" role="radio" aria-checked={theme === value} onClick={() => setTheme(value)} className={cn('rounded-lg border px-4 py-2 text-sm', theme === value ? 'border-brand bg-brand-soft font-medium text-brand' : 'hover:bg-rail')}>{name}</button>)}
        </div>
      </Panel>
      <QueryView query={query}>
        {(preferences) => (
          <Table head={['Tell me when', 'In the app', 'By email']}>
            {preferences.map((item) => <tr key={item.type}><td>{KINDS[item.type] ?? item.type}</td><td><Switch label={`${KINDS[item.type]}, in the app`} checked={item.inApp} disabled={save.isPending} onChange={(inApp) => save.mutate({ ...item, inApp })} /></td><td><Switch label={`${KINDS[item.type]}, by email`} checked={item.email} disabled={save.isPending} onChange={(email) => save.mutate({ ...item, email })} /></td></tr>)}
          </Table>
        )}
      </QueryView>
    </div>
  );
}

const passwordSchema = z
  .object({ currentPassword: z.string().min(1, 'Enter your current password.'), newPassword: z.string().min(10, 'Use at least 10 characters.').max(128).regex(/[a-zA-Z]/, 'Include at least one letter.').regex(/[0-9]/, 'Include at least one number.'), repeat: z.string() })
  .refine((value) => value.newPassword === value.repeat, { path: ['repeat'], error: 'The passwords do not match.' });
interface Device { id: string; userAgent: string | null; ipAddress: string | null; lastSeenAt: string; current: boolean }

const deviceName = (agent: string | null) => {
  const browser = agent?.match(/(Edg|OPR|Firefox|Chrome|Safari)\//)?.[1];
  const system = agent?.match(/Windows|Android|iPhone|iPad|Mac OS X|Linux/)?.[0];
  return [browser === 'Edg' ? 'Edge' : browser === 'OPR' ? 'Opera' : browser, system?.replace(' OS X', '')].filter(Boolean).join(' on ') || 'Unknown device';
};

export function SecurityPage() {
  const { register, handleSubmit, setError, reset, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(passwordSchema), defaultValues: { currentPassword: '', newPassword: '', repeat: '' } });
  const devices = useQuery({ queryKey: ['devices'], queryFn: () => api.get<Device[]>('/auth/sessions') });
  const change = useAction((body: object) => api.post('/auth/change-password', body), { refresh: ['devices'], success: 'Password changed. Other devices were logged out.', toastError: false, onSuccess: () => reset() });
  const revoke = useAction((id: string | null) => api.delete(id ? `/auth/sessions/${id}` : '/auth/sessions'), { refresh: ['devices'], success: 'Logged out' });
  return (
    <div className="space-y-6">
      <Panel title="Change password">
        <form noValidate className="max-w-sm space-y-4" onSubmit={handleSubmit(({ currentPassword, newPassword }) => change.mutateAsync({ currentPassword, newPassword }).catch((error) => applyServerError(error, setError, ['currentPassword', 'newPassword'])))}>
          <FormError message={errors.root?.message} />
          <Field label="Current password" error={errors.currentPassword?.message}>{(props) => <Input type="password" autoComplete="current-password" {...props} {...register('currentPassword')} />}</Field>
          <Field label="New password" hint="At least 10 characters with a letter and a number." error={errors.newPassword?.message}>{(props) => <Input type="password" autoComplete="new-password" {...props} {...register('newPassword')} />}</Field>
          <Field label="Repeat new password" error={errors.repeat?.message}>{(props) => <Input type="password" autoComplete="new-password" {...props} {...register('repeat')} />}</Field>
          <Button type="submit" loading={isSubmitting}>Change password</Button>
        </form>
      </Panel>
      <Panel title="Logged-in devices" actions={(devices.data?.length ?? 0) > 1 && <Button variant="outline" size="sm" onClick={() => revoke.mutate(null)}>Log out all others</Button>}>
        <QueryView query={devices}>
          {(items) => <ul className="divide-y">{items.map((item) => <li key={item.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0"><div className="min-w-0 flex-1"><div className="text-sm font-medium">{deviceName(item.userAgent)}</div><div className="text-[0.8125rem] text-muted">{item.ipAddress}, last used {formatDateTime(item.lastSeenAt)}</div></div>{item.current ? <Badge tone="brand">This device</Badge> : <Button variant="ghost" size="sm" onClick={() => revoke.mutate(item.id)}>Log out</Button>}</li>)}</ul>}
        </QueryView>
      </Panel>
    </div>
  );
}
