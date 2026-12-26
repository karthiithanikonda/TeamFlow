import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MessageSquare, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '@/api/client';
import { MonthlyChart, StatusChart } from '@/components/charts/charts';
import { Avatar, PageHeader, Pagination, Panel, PersonLine, SearchInput, Stat, StatusLabel, Table } from '@/components/common/bits';
import { EmptyState, QueryView } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/fields';
import { useOrg, useSession, useUser } from '@/context/session';
import { useAction } from '@/hooks/use-action';
import { useDebounced } from '@/hooks/use-debounced';
import { useFilters } from '@/hooks/use-filters';
import type { Member, Page, PersonalAnalytics, Task, Team } from '@/types';
import { AVAILABILITIES, formatDay, label, ORG_ROLES } from '@/utils/format';

export function PeoplePage() {
  const org = useOrg();
  const filters = useFilters('search', 'role', 'availability', 'teamId');
  const teams = useQuery({ queryKey: ['teams', org.id], queryFn: () => api.get<Team[]>('/teams') });
  const [text, setText] = useState(filters.search);
  const search = useDebounced(text);
  const { set } = filters;
  useEffect(() => { if (search !== filters.search) set({ search }); }, [search, filters.search, set]);
  const params = { search: filters.search, role: filters.role, availability: filters.availability, teamId: filters.teamId, page: filters.page };
  const query = useQuery({ queryKey: ['members', org.id, params], queryFn: () => api.get<Page<Member>>(`/organizations/${org.id}/members`, params), placeholderData: keepPreviousData });
  return (
    <>
      <PageHeader title="People" description={`Everyone at ${org.name}`} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={text} onChange={setText} placeholder="Search by name, email or job" />
        <Select aria-label="Role" className="w-auto" value={filters.role} onChange={(event) => set({ role: event.target.value })}><option value="">All roles</option>{ORG_ROLES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>
        <Select aria-label="Availability" className="w-auto" value={filters.availability} onChange={(event) => set({ availability: event.target.value })}><option value="">Any availability</option>{AVAILABILITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>
        <Select aria-label="Team" className="w-auto" value={filters.teamId} onChange={(event) => set({ teamId: event.target.value })}><option value="">All teams</option>{teams.data?.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</Select>
      </div>
      <QueryView query={query}>
        {(data) => data.items.length === 0 ? <EmptyState icon={Users} title="Nobody matches these filters" /> : (
          <>
            <Table head={['Person', 'Role', 'Teams', 'Availability', 'Open tasks']}>
              {data.items.map((member) => (
                <tr key={member.id}>
                  <td className="min-w-56"><Link to={`/people/${member.id}`} className="hover:underline"><PersonLine person={member} detail={member.jobTitle ?? member.email} presence /></Link></td>
                  <td className="whitespace-nowrap">{label(member.role)}</td>
                  <td>{member.teams.map(({ name }) => name).join(', ') || <span className="text-muted">None</span>}</td>
                  <td className="whitespace-nowrap">{label(member.availability)}</td>
                  <td className="tabular-nums">{member.openTasks}</td>
                </tr>
              ))}
            </Table>
            <Pagination {...data} onChange={(page) => set({ page })} />
          </>
        )}
      </QueryView>
    </>
  );
}

export function PersonPage() {
  const { personId = '' } = useParams();
  const org = useOrg();
  const user = useUser();
  const { can } = useSession();
  const navigate = useNavigate();
  const allowed = personId === user.id || can('workload.view');
  const member = useQuery({ queryKey: ['members', org.id, 'all'], queryFn: () => api.get<Page<Member>>(`/organizations/${org.id}/members`, { pageSize: 100 }), select: (data) => data.items.find(({ id }) => id === personId) ?? null });
  const query = useQuery({ queryKey: ['analytics', 'person', personId], queryFn: () => api.get<PersonalAnalytics>(`/analytics/people/${personId}`), enabled: allowed });
  const history = useQuery({ queryKey: ['tasks', org.id, 'person', personId], queryFn: () => api.get<Page<Task>>('/tasks', { assigneeId: personId, sort: 'updatedAt', pageSize: 10 }) });
  const message = useAction(() => api.post<{ id: string }>('/conversations/direct', { userId: personId }), { refresh: ['conversations'], onSuccess: ({ id }) => void navigate(`/messages/${id}`) });
  const availability = useAction((value: string) => api.patch(`/organizations/${org.id}/members/${personId}`, { availability: value }), { refresh: ['members', 'analytics'], success: 'Availability saved' });
  const person = member.data ?? query.data?.person;
  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-3"><Avatar person={person ?? null} size={44} presence />{person?.name ?? 'Person'}</span>}
        description={person && [person.jobTitle, label(person.role), member.data?.teams.map(({ name }) => name).join(', ')].filter(Boolean).join(', ')}
        actions={<>
          {personId === user.id && person && <Select aria-label="My availability" className="w-auto" value={person.availability} onChange={(event) => availability.mutate(event.target.value)}>{AVAILABILITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>}
          {personId !== user.id && can('messages.direct') && <Button variant="outline" loading={message.isPending} onClick={() => message.mutate()}><MessageSquare /> Message</Button>}
        </>}
      />
      <div className="space-y-6">
        {allowed && (
          <QueryView query={query}>
            {(data) => (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-5"><Stat label="Pending tasks" value={data.tasks.pending} /><Stat label="Completed" value={data.tasks.completed} /><Stat label="Overdue" value={data.tasks.overdue} tone="danger" /><Stat label="Hours left" value={data.workload.remainingHours} hint={data.workload.unestimatedTasks ? `${data.workload.unestimatedTasks} without estimate` : undefined} /><Stat label="Due in 7 days" value={`${data.workload.dueThisWeekHours} h`} hint={`of ${data.person.weeklyCapacityHours} h a week`} /></div>
                <div className="grid gap-6 lg:grid-cols-2"><StatusChart byStatus={data.tasks.byStatus} /><MonthlyChart data={data.monthlyCompletion} /></div>
              </>
            )}
          </QueryView>
        )}
        <Panel title="Recent tasks">
          <QueryView query={history}>
            {(data) => data.items.length === 0 ? <p className="text-sm text-muted">No tasks in projects you can see.</p> : (
              <ul className="divide-y">{data.items.map((task) => <li key={task.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0"><Link to={`/tasks/${task.id}`} className="min-w-0 flex-1 truncate hover:underline"><span className="text-muted">{task.ref}</span> {task.title}</Link><StatusLabel status={task.status} /><span className="text-[0.8125rem] text-muted">{formatDay(task.dueDate, { day: 'numeric', month: 'short' }) || 'No date'}</span></li>)}</ul>
            )}
          </QueryView>
        </Panel>
      </div>
    </>
  );
}
