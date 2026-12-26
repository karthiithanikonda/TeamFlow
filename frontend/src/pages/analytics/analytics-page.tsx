import { useQuery } from '@tanstack/react-query';
import { FileDown, UsersRound } from 'lucide-react';
import { Link } from 'react-router';
import { api, exportUrl } from '@/api/client';
import { CompletionChart, MonthlyChart, StatusChart, WorkloadChart } from '@/components/charts/charts';
import { PageHeader, Panel, ProgressBar, Stat } from '@/components/common/bits';
import { RiskList } from '@/components/common/risk';
import { EmptyState, QueryView } from '@/components/common/states';
import { WorkloadTable } from '@/components/common/workload-table';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/fields';
import { Menu, MenuItem } from '@/components/ui/menu';
import { useOrg, useSession } from '@/context/session';
import { useFilters } from '@/hooks/use-filters';
import type { OrgAnalytics, PersonalAnalytics, RiskTask, Team, TeamAnalytics } from '@/types';
import { cn } from '@/utils/cn';

export function AnalyticsPage() {
  const { can } = useSession();
  const filters = useFilters('view', 'team');
  const views = [...(can('org.analytics') ? [['organization', 'Organization']] : []), ...(can('workload.view') ? [['team', 'Teams']] : []), ['me', 'My work']] as [string, string][];
  const view = views.some(([key]) => key === filters.view) ? filters.view : views[0]![0];
  return (
    <>
      <PageHeader
        title="Analytics"
        description="Calculated from the tasks and projects stored right now."
        actions={view === 'organization' && (
          <Menu trigger={<Button variant="outline"><FileDown /> Export</Button>}>
            <MenuItem asChild><a href={exportUrl({ scope: 'organization', format: 'pdf' })} download>PDF report</a></MenuItem>
            <MenuItem asChild><a href={exportUrl({ scope: 'organization', format: 'csv' })} download>CSV for Excel</a></MenuItem>
          </Menu>
        )}
      />
      {views.length > 1 && <div role="group" aria-label="View" className="mb-6 inline-flex rounded-lg border bg-surface p-1">{views.map(([key, name]) => <button key={key} type="button" aria-pressed={view === key} onClick={() => filters.set({ view: key })} className={cn('rounded-md px-3 py-1.5 text-sm', view === key ? 'bg-brand-soft font-medium text-brand' : 'text-muted hover:text-ink')}>{name}</button>)}</div>}
      {view === 'organization' ? <OrganizationView /> : view === 'team' ? <TeamView teamId={filters.team} onChange={(team) => filters.set({ team })} /> : <PersonalView />}
    </>
  );
}

function OrganizationView() {
  const org = useOrg();
  const query = useQuery({ queryKey: ['analytics', 'organization', org.id], queryFn: () => api.get<OrgAnalytics>('/analytics/organization') });
  const risks = useQuery({ queryKey: ['analytics', 'risks', org.id], queryFn: () => api.get<RiskTask[]>('/analytics/risks') });
  return (
    <QueryView query={query}>
      {({ totals, tasks, monthlyCompletion, projects }) => (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6"><Stat label="Employees" value={totals.employees} /><Stat label="Teams" value={totals.teams} /><Stat label="Active projects" value={totals.activeProjects} /><Stat label="Completed projects" value={totals.completedProjects} /><Stat label="Pending tasks" value={totals.pendingTasks} /><Stat label="Overdue tasks" value={totals.overdueTasks} tone="danger" /></div>
          <div className="grid gap-6 lg:grid-cols-2"><StatusChart byStatus={tasks.byStatus} /><MonthlyChart data={monthlyCompletion} /><CompletionChart projects={projects} /><Panel title="Deadline warnings">{risks.data && <RiskList risks={risks.data.slice(0, 6)} />}</Panel></div>
        </div>
      )}
    </QueryView>
  );
}

function TeamView({ teamId, onChange }: { teamId: string; onChange: (id: string) => void }) {
  const org = useOrg();
  const teams = useQuery({ queryKey: ['teams', org.id], queryFn: () => api.get<Team[]>('/teams') });
  const id = teamId || teams.data?.[0]?.id;
  const query = useQuery({ queryKey: ['analytics', 'team', id], queryFn: () => api.get<TeamAnalytics>(`/analytics/teams/${id}`), enabled: Boolean(id) });
  if (teams.data?.length === 0) return <EmptyState icon={UsersRound} title="No teams yet" action={<Button asChild variant="outline"><Link to="/teams">Go to teams</Link></Button>} />;
  return (
    <div className="space-y-6">
      <Select aria-label="Team" className="w-auto" value={id ?? ''} onChange={(event) => onChange(event.target.value)}>{teams.data?.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</Select>
      <QueryView query={query}>
        {(data) => (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Active tasks" value={data.tasks.pending} /><Stat label="Completed" value={data.tasks.completed} /><Stat label="Blocked" value={data.tasks.blocked} tone="danger" /><Stat label="Overdue" value={data.tasks.overdue} tone="danger" /></div>
            <div className="grid gap-6 lg:grid-cols-2">
              <WorkloadChart rows={data.workload} /><StatusChart byStatus={data.tasks.byStatus} /><MonthlyChart data={data.monthlyCompletion} />
              <Panel title="Sprint results">{data.sprints.length === 0 ? <p className="text-sm text-muted">This team has not worked in a sprint yet.</p> : <ul className="space-y-3">{data.sprints.map((sprint) => <li key={sprint.id}><div className="mb-1 flex justify-between text-sm"><span>{sprint.name}</span><span className="text-muted">{sprint.done} of {sprint.total} done</span></div><ProgressBar value={Math.round((sprint.done / sprint.total) * 100)} label={sprint.name} /></li>)}</ul>}</Panel>
            </div>
            <WorkloadTable rows={data.workload} />
          </>
        )}
      </QueryView>
    </div>
  );
}

function PersonalView() {
  const org = useOrg();
  const { session } = useSession();
  const query = useQuery({ queryKey: ['analytics', 'person', session?.user.id, org.id], queryFn: () => api.get<PersonalAnalytics>(`/analytics/people/${session?.user.id}`) });
  return (
    <QueryView query={query}>
      {(data) => (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Assigned tasks" value={data.tasks.total} /><Stat label="Completed" value={data.tasks.completed} /><Stat label="Pending" value={data.tasks.pending} /><Stat label="Overdue" value={data.tasks.overdue} tone="danger" /></div>
          <div className="grid gap-6 lg:grid-cols-2"><StatusChart byStatus={data.tasks.byStatus} /><MonthlyChart data={data.monthlyCompletion} /></div>
        </div>
      )}
    </QueryView>
  );
}
