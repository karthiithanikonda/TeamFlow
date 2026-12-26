import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ListTodo, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '@/api/client';
import { Avatar, PageHeader, Pagination, PriorityMark, SearchInput, StatusLabel, Table } from '@/components/common/bits';
import { useProjectMembers } from '@/components/common/person-select';
import { RiskMark } from '@/components/common/risk';
import { EmptyState, QueryView } from '@/components/common/states';
import { LabelChip, TaskDialog, useLabels } from '@/components/tasks/task-form';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/fields';
import { useOrg } from '@/context/session';
import { useDebounced } from '@/hooks/use-debounced';
import { useFilters } from '@/hooks/use-filters';
import type { Page, Task } from '@/types';
import { formatDay, isOverdue, label, PRIORITIES, TASK_STATUSES } from '@/utils/format';
import { useProject } from '../projects/project-pages';

function TaskTable({ projectId }: { projectId?: string }) {
  const org = useOrg();
  const filters = useFilters('search', 'status', 'priority', 'assignee', 'label', 'sort');
  const members = useProjectMembers(projectId);
  const labels = useLabels();
  const [text, setText] = useState(filters.search);
  const search = useDebounced(text);
  const { set } = filters;
  useEffect(() => { if (search !== filters.search) set({ search }); }, [search, filters.search, set]);

  const [sort, order] = (filters.sort || (projectId ? 'createdAt-desc' : 'dueDate-asc')).split('-');
  // "My tasks" starts with open work. Finished tasks are one filter away.
  const status = filters.status === 'overdue' ? undefined : filters.status || (projectId ? undefined : 'TODO,IN_PROGRESS,IN_REVIEW,BLOCKED');
  const request = { projectId, search: filters.search, status, overdue: filters.status === 'overdue' || undefined, priority: filters.priority, assigneeId: projectId ? filters.assignee : 'me', labelId: filters.label, sort, order, page: filters.page };
  const query = useQuery({ queryKey: ['tasks', org.id, request], queryFn: () => api.get<Page<Task>>('/tasks', request), placeholderData: keepPreviousData });
  const filtered = Boolean(filters.search || filters.status || filters.priority || filters.assignee || filters.label);
  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={text} onChange={setText} placeholder="Search tasks" />
        <Select aria-label="Status" className="w-auto" value={filters.status} onChange={(event) => set({ status: event.target.value })}><option value="">{projectId ? 'All statuses' : 'Open tasks'}</option>{TASK_STATUSES.map((value) => <option key={value} value={value}>{label(value)}</option>)}<option value="overdue">Overdue</option></Select>
        <Select aria-label="Priority" className="w-auto" value={filters.priority} onChange={(event) => set({ priority: event.target.value })}><option value="">All priorities</option>{PRIORITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>
        {projectId && <Select aria-label="Assignee" className="w-auto" value={filters.assignee} onChange={(event) => set({ assignee: event.target.value })}><option value="">Everyone</option><option value="me">Me</option><option value="none">Unassigned</option>{members.data?.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</Select>}
        {Boolean(labels.data?.length) && <Select aria-label="Label" className="w-auto" value={filters.label} onChange={(event) => set({ label: event.target.value })}><option value="">All labels</option>{labels.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>}
        <Select aria-label="Sort by" className="w-auto" value={filters.sort} onChange={(event) => set({ sort: event.target.value })}><option value="">{projectId ? 'Newest' : 'Due date'}</option>{projectId && <option value="dueDate-asc">Due date</option>}<option value="priority-desc">Highest priority</option><option value="updatedAt-desc">Recently changed</option><option value="title-asc">Title</option></Select>
      </div>
      <QueryView query={query}>
        {(data) => data.items.length === 0 ? <EmptyState icon={ListTodo} title={filtered ? 'No task matches these filters' : projectId ? 'No tasks yet' : 'You have no open tasks'} /> : (
          <>
            <Table head={['Task', 'Status', 'Priority', projectId ? 'Assignee' : 'Project', 'Due']}>
              {data.items.map((task) => (
                <tr key={task.id}>
                  <td className="min-w-64">
                    <Link to={`/tasks/${task.id}`} className="font-medium hover:underline"><span className="font-normal text-muted">{task.ref}</span> {task.title}</Link>
                    {(task.labels.length > 0 || task.sprint) && <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">{task.labels.map((item) => <LabelChip key={item.id} label={item} />)}{task.sprint?.name}</div>}
                  </td>
                  <td><StatusLabel status={task.status} /></td>
                  <td><PriorityMark priority={task.priority} showLabel /></td>
                  <td className="whitespace-nowrap">{projectId ? <span className="flex items-center gap-2"><Avatar person={task.assignee} size={24} />{task.assignee?.name ?? <span className="text-muted">Unassigned</span>}</span> : <Link to={`/projects/${task.project.id}`} className="hover:underline">{task.project.name}</Link>}</td>
                  <td className="whitespace-nowrap"><span className="flex items-center gap-1.5"><span className={isOverdue(task) ? 'text-danger' : ''}>{formatDay(task.dueDate, { day: 'numeric', month: 'short' }) || <span className="text-muted">No date</span>}</span><RiskMark risk={task.risk} /></span></td>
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

export const MyTasksPage = () => <><PageHeader title="My tasks" description="Everything assigned to you, across all projects." /><TaskTable /></>;

export function ProjectTasksPage() {
  const project = useProject();
  const [adding, setAdding] = useState(false);
  return (
    <>
      {project.permissions.includes('task.create') && <div className="mb-3 flex justify-end"><Button onClick={() => setAdding(true)}><Plus /> New task</Button></div>}
      <TaskTable projectId={project.id} />
      <TaskDialog projectId={project.id} open={adding} onOpenChange={setAdding} />
    </>
  );
}
