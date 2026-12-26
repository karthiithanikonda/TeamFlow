import { useQuery } from '@tanstack/react-query';
import { Plus, UsersRound, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { Badge, PageHeader, Panel, PersonLine } from '@/components/common/bits';
import { FormError } from '@/components/common/form-error';
import { MemberSelect } from '@/components/common/person-select';
import { EmptyState, QueryView } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/fields';
import { useOrg, useSession, useUser } from '@/context/session';
import { useAction } from '@/hooks/use-action';
import type { Team } from '@/types';

const REFRESH = ['teams', 'members', 'analytics', 'dashboard'];

function TeamForm({ team, onDone }: { team?: Team; onDone: () => void }) {
  const save = useAction((body: object) => (team ? api.patch(`/teams/${team.id}`, body) : api.post('/teams', body)), { refresh: REFRESH, success: team ? 'Team saved' : 'Team created', toastError: false, onSuccess: onDone });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate({ name: form.get('name'), description: form.get('description'), leadId: form.get('leadId') || null });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <FormError message={save.error?.message} />
      <Field label="Name">{(props) => <Input name="name" required minLength={2} maxLength={60} autoFocus defaultValue={team?.name} {...props} />}</Field>
      <Field label="Description">{(props) => <Textarea name="description" maxLength={300} defaultValue={team?.description ?? ''} {...props} />}</Field>
      <Field label="Team lead" hint="A lead with the role Team leader can add and remove members.">{(props) => <MemberSelect name="leadId" empty="No lead" defaultValue={team?.lead?.id ?? ''} {...props} />}</Field>
      <div className="flex justify-end"><Button type="submit" loading={save.isPending}>{team ? 'Save changes' : 'Create team'}</Button></div>
    </form>
  );
}

export function TeamsPage() {
  const org = useOrg();
  const user = useUser();
  const { can } = useSession();
  const [form, setForm] = useState<{ team?: Team } | null>(null);
  const [deleting, setDeleting] = useState<Team | null>(null);
  const query = useQuery({ queryKey: ['teams', org.id], queryFn: () => api.get<Team[]>('/teams') });
  const add = useAction((input: { teamId: string; userId: string }) => api.post(`/teams/${input.teamId}/members`, { userId: input.userId }), { refresh: REFRESH, success: 'Member added' });
  const removeMember = useAction((input: { teamId: string; userId: string }) => api.delete(`/teams/${input.teamId}/members/${input.userId}`), { refresh: REFRESH, success: 'Member removed' });
  const remove = useAction((id: string) => api.delete(`/teams/${id}`), { refresh: REFRESH, success: 'Team deleted', onSuccess: () => setDeleting(null) });
  const admin = can('teams.manage');
  return (
    <>
      <PageHeader title="Teams" actions={admin && <Button onClick={() => setForm({})}><Plus /> New team</Button>} />
      <QueryView query={query}>
        {(teams) => teams.length === 0 ? <EmptyState icon={UsersRound} title="No teams yet">{admin ? 'Group people who work together, such as Design or Backend.' : 'An owner or admin can create teams.'}</EmptyState> : (
          <div className="grid items-start gap-5 lg:grid-cols-2">
            {teams.map((team) => {
              const manages = admin || (org.role === 'TEAM_LEADER' && team.lead?.id === user.id);
              return (
                <Panel key={team.id} title={team.name} actions={<div className="flex gap-1">{can('workload.view') && <Button asChild variant="ghost" size="sm"><Link to={`/analytics?view=team&team=${team.id}`}>Performance</Link></Button>}{admin && <><Button variant="ghost" size="sm" onClick={() => setForm({ team })}>Edit</Button><Button variant="ghost" size="sm" onClick={() => setDeleting(team)}>Delete</Button></>}</div>}>
                  {team.description && <p className="-mt-2 mb-4 text-sm text-muted">{team.description}</p>}
                  <ul className="space-y-2.5">
                    {team.members.map((member) => (
                      <li key={member.id} className="flex items-center gap-2">
                        <Link to={`/people/${member.id}`} className="min-w-0 flex-1 hover:underline"><PersonLine person={member} detail={member.jobTitle} presence /></Link>
                        {member.id === team.lead?.id && <Badge tone="brand">Lead</Badge>}
                        {manages && <Button variant="ghost" size="icon" className="size-7" aria-label={`Remove ${member.name}`} onClick={() => removeMember.mutate({ teamId: team.id, userId: member.id })}><X /></Button>}
                      </li>
                    ))}
                    {team.members.length === 0 && <li className="text-sm text-muted">No members yet.</li>}
                  </ul>
                  {manages && <MemberSelect aria-label={`Add a member to ${team.name}`} empty="Add a member" className="mt-4" includeViewers exclude={team.members.map(({ id }) => id)} value="" onChange={(event) => event.target.value && add.mutate({ teamId: team.id, userId: event.target.value })} />}
                </Panel>
              );
            })}
          </div>
        )}
      </QueryView>
      <Dialog open={form !== null} onOpenChange={() => setForm(null)} title={form?.team ? 'Edit team' : 'New team'}><TeamForm team={form?.team} onDone={() => setForm(null)} /></Dialog>
      <ConfirmDialog open={deleting !== null} onOpenChange={() => setDeleting(null)} title={`Delete ${deleting?.name ?? 'team'}?`} description="The people stay in the organization and keep their tasks." action="Delete team" loading={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting.id)} />
    </>
  );
}
