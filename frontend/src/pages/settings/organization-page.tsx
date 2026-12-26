import { useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { api } from '@/api/client';
import { PageHeader, Pagination, Panel, PersonLine, Table } from '@/components/common/bits';
import { FormError } from '@/components/common/form-error';
import { QueryView } from '@/components/common/states';
import { IMAGES, UploadButton } from '@/components/common/upload-button';
import { LabelChip, useLabels } from '@/components/tasks/task-form';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Select, Switch, Textarea } from '@/components/ui/fields';
import { useOrg, useSession, useUser } from '@/context/session';
import { useAction } from '@/hooks/use-action';
import type { Invitation, Member, Organization, OrgRole, Page } from '@/types';
import { formatDay, label, ORG_ROLES } from '@/utils/format';

export function OrganizationPage() {
  const org = useOrg();
  return (
    <>
      <PageHeader title="Organization settings" description={org.name} />
      <div className="space-y-6"><Members /><Invitations /><div className="grid items-start gap-6 lg:grid-cols-2"><Details /><Labels /></div></div>
    </>
  );
}

const rolesFor = (mine: OrgRole) => ORG_ROLES.filter((role) => mine === 'OWNER' || role !== 'OWNER');

function Members() {
  const org = useOrg();
  const user = useUser();
  const [page, setPage] = useState(1);
  const [removing, setRemoving] = useState<Member | null>(null);
  const query = useQuery({ queryKey: ['members', org.id, 'manage', page], queryFn: () => api.get<Page<Member>>(`/organizations/${org.id}/members`, { page }) });
  const refresh = ['members', 'teams', 'projects', 'project', 'dashboard', 'analytics'];
  const save = useAction((input: { id: string; role?: string; weeklyCapacityHours?: number }) => { const { id, ...body } = input; return api.patch(`/organizations/${org.id}/members/${id}`, body); }, { refresh, success: 'Member updated' });
  const remove = useAction((id: string) => api.delete(`/organizations/${org.id}/members/${id}`), { refresh, success: 'Member removed', onSuccess: () => setRemoving(null) });
  return (
    <section>
      <h2 className="mb-3 font-semibold">Members</h2>
      <QueryView query={query}>
        {(data) => (
          <>
            <Table head={['Person', 'Role', 'Hours per week', 'Joined', '']}>
              {data.items.map((member) => {
                const locked = member.role === 'OWNER' && org.role !== 'OWNER';
                return (
                  <tr key={member.id}>
                    <td className="min-w-56"><PersonLine person={member} detail={member.email} /></td>
                    <td><Select aria-label={`Role of ${member.name}`} className="w-auto" value={member.role} disabled={locked || save.isPending} onChange={(event) => save.mutate({ id: member.id, role: event.target.value })}>{(locked ? ORG_ROLES : rolesFor(org.role)).map((role) => <option key={role} value={role}>{label(role)}</option>)}</Select></td>
                    <td><Input key={member.weeklyCapacityHours} type="number" min={1} max={80} className="w-20" aria-label={`Weekly hours of ${member.name}`} defaultValue={member.weeklyCapacityHours} onBlur={(event) => { const hours = Number(event.target.value); if (hours !== member.weeklyCapacityHours && hours >= 1 && hours <= 80) save.mutate({ id: member.id, weeklyCapacityHours: hours }); }} /></td>
                    <td className="whitespace-nowrap">{formatDay(member.joinedAt)}</td>
                    <td className="text-right">{!locked && <Button variant="ghost" size="sm" onClick={() => setRemoving(member)}>{member.id === user.id ? 'Leave' : 'Remove'}</Button>}</td>
                  </tr>
                );
              })}
            </Table>
            <Pagination {...data} onChange={setPage} />
          </>
        )}
      </QueryView>
      <ConfirmDialog open={removing !== null} onOpenChange={() => setRemoving(null)} title={`Remove ${removing?.name ?? 'member'}?`} description="They lose access right away and their open tasks become unassigned. Their comments and history stay." action="Remove from organization" loading={remove.isPending} onConfirm={() => removing && remove.mutate(removing.id)} />
    </section>
  );
}

function Invitations() {
  const org = useOrg();
  const query = useQuery({ queryKey: ['invitations', org.id], queryFn: () => api.get<Invitation[]>(`/organizations/${org.id}/invitations`) });
  const invite = useAction((body: { email: string; role: string }) => api.post(`/organizations/${org.id}/invitations`, body), { refresh: ['invitations'], success: 'Invitation sent', toastError: false });
  const revoke = useAction((id: string) => api.delete(`/organizations/${org.id}/invitations/${id}`), { refresh: ['invitations'], success: 'Invitation cancelled' });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    invite.mutate({ email: String(data.get('email')), role: String(data.get('role')) }, { onSuccess: () => form.reset() });
  };
  return (
    <Panel title="Invite people">
      <form onSubmit={submit} className="space-y-3">
        <FormError message={invite.error?.message} />
        <div className="flex flex-wrap gap-2">
          <Input name="email" type="email" required placeholder="name@company.com" aria-label="Email" className="w-full sm:w-72" />
          <Select name="role" aria-label="Role" className="w-auto" defaultValue="EMPLOYEE">{rolesFor(org.role).map((role) => <option key={role} value={role}>{label(role)}</option>)}</Select>
          <Button type="submit" loading={invite.isPending}>Send invitation</Button>
        </div>
      </form>
      {Boolean(query.data?.length) && (
        <ul className="mt-5 divide-y border-t">
          {query.data?.map((item) => <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm"><span className="min-w-0 flex-1 truncate font-medium">{item.email}</span><span>{label(item.role)}</span><span className="text-muted">{new Date(item.expiresAt) < new Date() ? 'Expired' : `Valid until ${formatDay(item.expiresAt)}`}</span><Button variant="ghost" size="sm" onClick={() => revoke.mutate(item.id)}>Cancel</Button></li>)}
        </ul>
      )}
    </Panel>
  );
}

function Details() {
  const org = useOrg();
  const { refresh } = useSession();
  const query = useQuery({ queryKey: ['organization', org.id], queryFn: () => api.get<Organization>(`/organizations/${org.id}`) });
  const save = useAction((body: object) => api.patch(`/organizations/${org.id}`, body), { refresh: ['organization', 'dashboard', 'analytics'], success: 'Settings saved', toastError: false, onSuccess: () => void refresh() });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { deadlineWarningDays, ...rest } = Object.fromEntries(new FormData(event.currentTarget));
    save.mutate({ ...rest, deadlineWarningDays: Number(deadlineWarningDays) });
  };
  return (
    <Panel title="Workspace" actions={<UploadButton path={`/organizations/${org.id}/logo`} method="PUT" accept={IMAGES} label={org.hasLogo ? 'Change logo' : 'Add logo'} refresh={[]} onDone={() => void refresh()} />}>
      <QueryView query={query}>
        {(data) => (
          <form onSubmit={submit} className="space-y-4">
            <FormError message={save.error?.message} />
            <Field label="Name">{(props) => <Input name="name" required minLength={2} maxLength={80} defaultValue={data.name} {...props} />}</Field>
            <Field label="Description">{(props) => <Textarea name="description" maxLength={500} defaultValue={data.description ?? ''} {...props} />}</Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Industry">{(props) => <Input name="industry" maxLength={80} defaultValue={data.industry ?? ''} {...props} />}</Field>
              <Field label="Website">{(props) => <Input name="website" type="url" defaultValue={data.website ?? ''} {...props} />}</Field>
              <Field label="Time zone">{(props) => <Select name="timezone" defaultValue={data.timezone} {...props}>{[...new Set([data.timezone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map((zone) => <option key={zone}>{zone}</option>)}</Select>}</Field>
              <Field label="Warn before deadlines (days)">{(props) => <Input name="deadlineWarningDays" type="number" min={1} max={14} required defaultValue={data.deadlineWarningDays} {...props} />}</Field>
            </div>
            <div className="flex items-center justify-between gap-4 text-sm"><span>Project managers can create projects</span><Switch label="Project managers can create projects" checked={data.managersCanCreateProjects} disabled={save.isPending} onChange={(value) => save.mutate({ managersCanCreateProjects: value })} /></div>
            <Button type="submit" loading={save.isPending}>Save settings</Button>
          </form>
        )}
      </QueryView>
    </Panel>
  );
}

function Labels() {
  const query = useLabels();
  const add = useAction((body: object) => api.post('/labels', body), { refresh: ['labels'], success: 'Label created' });
  const remove = useAction((id: string) => api.delete(`/labels/${id}`), { refresh: ['labels', 'tasks', 'board', 'task'], success: 'Label deleted' });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    add.mutate(Object.fromEntries(new FormData(form)), { onSuccess: () => form.reset() });
  };
  return (
    <Panel title="Task labels">
      <ul className="mb-4 space-y-1">{query.data?.map((item) => <li key={item.id} className="flex items-center justify-between"><LabelChip label={item} /><Button variant="ghost" size="icon" className="size-8" aria-label={`Delete label ${item.name}`} onClick={() => remove.mutate(item.id)}><Trash2 /></Button></li>)}</ul>
      <form onSubmit={submit} className="flex gap-2"><input name="color" type="color" defaultValue="#257de0" aria-label="Color" className="h-9 w-12 rounded-md border bg-surface p-1" /><Input name="name" required maxLength={30} placeholder="New label" aria-label="Label name" /><Button type="submit" variant="outline" loading={add.isPending}>Add</Button></form>
    </Panel>
  );
}
