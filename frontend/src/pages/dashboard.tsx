import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, FolderKanban } from 'lucide-react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { PageHeader, Panel, PriorityMark, ProgressBar, ProjectStatusBadge, Stat, StatusLabel } from '@/components/common/bits';
import { RiskList } from '@/components/common/risk';
import { EmptyState, QueryView } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { useOrg, useSession, useUser } from '@/context/session';
import type { Dashboard } from '@/types';
import { formatDay } from '@/utils/format';

export function DashboardPage() {
  const user = useUser();
  const org = useOrg();
  const { can } = useSession();
  const query = useQuery({ queryKey: ['dashboard', org.id], queryFn: () => api.get<Dashboard>('/analytics/dashboard') });
  return (
    <>
      <PageHeader title={`Hello, ${user.name.split(' ')[0]}`} description={`Your work at ${org.name}`} />
      <QueryView query={query}>
        {({ me, projects, risks, riskCount, organization }) => (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="My open tasks" value={me.tasks.pending} />
              <Stat label="In review" value={me.tasks.byStatus.IN_REVIEW} />
              <Stat label="Overdue" value={me.tasks.overdue} tone="danger" />
              <Stat label="Completed" value={me.tasks.completed} />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <Panel title="My next deadlines" actions={<Link to="/my-tasks" className="text-sm text-brand hover:underline">All my tasks</Link>}>
                {me.upcoming.length === 0 ? <EmptyState icon={CalendarCheck} title="Nothing due in the next two weeks" /> : (
                  <ul className="divide-y">
                    {me.upcoming.map((task) => (
                      <li key={task.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                        <PriorityMark priority={task.priority} />
                        <Link to={`/tasks/${task.id}`} className="min-w-0 flex-1 truncate hover:underline"><span className="text-muted">{task.ref}</span> {task.title}</Link>
                        <span className="max-sm:hidden"><StatusLabel status={task.status} /></span>
                        <span className="text-[0.8125rem] text-muted tabular-nums">{formatDay(task.dueDate, { day: 'numeric', month: 'short' })}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel title={riskCount > risks.length ? `Deadline warnings (${riskCount})` : 'Deadline warnings'}><RiskList risks={risks} /></Panel>
            </div>
            <Panel title="Projects" actions={<Link to="/projects" className="text-sm text-brand hover:underline">All projects</Link>}>
              {projects.length === 0 ? (
                <EmptyState icon={FolderKanban} title="No projects yet" action={can('projects.create') && <Button asChild><Link to="/projects?new=1">Create a project</Link></Button>}>
                  {can('projects.create') ? 'Create the first one to start planning.' : 'A project manager has to add you to one.'}
                </EmptyState>
              ) : (
                <ul className="grid gap-x-10 gap-y-5 md:grid-cols-2">
                  {projects.map((project) => (
                    <li key={project.id}>
                      <div className="mb-1.5 flex items-center justify-between gap-3">
                        <Link to={`/projects/${project.id}`} className="truncate font-medium hover:underline">{project.name}</Link>
                        <ProjectStatusBadge status={project.status} />
                      </div>
                      <ProgressBar value={project.progress} label={`${project.name} progress`} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {organization && (
              <Panel title="Organization" actions={<Link to="/analytics" className="text-sm text-brand hover:underline">Analytics</Link>}>
                <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  {([['Employees', organization.employees], ['Teams', organization.teams], ['Active projects', organization.activeProjects], ['Completed projects', organization.completedProjects], ['Pending tasks', organization.pendingTasks], ['Overdue tasks', organization.overdueTasks]] as const).map(([name, value]) => (
                    <div key={name}><dt className="text-[0.8125rem] text-muted">{name}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>
                  ))}
                </dl>
              </Panel>
            )}
          </div>
        )}
      </QueryView>
    </>
  );
}
