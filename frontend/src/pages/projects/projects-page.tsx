import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { FolderKanban, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { Avatar, PageHeader, Pagination, PriorityMark, ProgressBar, ProjectStatusBadge, SearchInput, Table } from '@/components/common/bits';
import { EmptyState, QueryView } from '@/components/common/states';
import { ProjectForm } from '@/components/projects-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/fields';
import { useOrg, useSession } from '@/context/session';
import { PROJECT_KEYS, useAction } from '@/hooks/use-action';
import { useDebounced } from '@/hooks/use-debounced';
import { useFilters } from '@/hooks/use-filters';
import type { Page, Project } from '@/types';
import { formatDay, label, PRIORITIES, PROJECT_STATUSES } from '@/utils/format';

export function ProjectsPage() {
  const org = useOrg();
  const { can } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(params.has('new'));
  const filters = useFilters('search', 'status', 'priority', 'sort');
  const [text, setText] = useState(filters.search);
  const search = useDebounced(text);
  const { set } = filters;
  useEffect(() => { if (search !== filters.search) set({ search }); }, [search, filters.search, set]);

  const [sort, order] = (filters.sort || 'updatedAt-desc').split('-');
  const request = { search: filters.search, status: filters.status, priority: filters.priority, sort, order, page: filters.page };
  const query = useQuery({ queryKey: ['projects', org.id, request], queryFn: () => api.get<Page<Project>>('/projects', request), placeholderData: keepPreviousData });
  const create = useAction((body: object) => api.post<Project>('/projects', body), { refresh: PROJECT_KEYS, toastError: false, onSuccess: (project) => { toast.success(`${project.name} was created`); void navigate(`/projects/${project.id}`); } });
  const filtered = Boolean(filters.search || filters.status || filters.priority);

  return (
    <>
      <PageHeader title="Projects" actions={can('projects.create') && <Button onClick={() => setCreating(true)}><Plus /> New project</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={text} onChange={setText} placeholder="Search projects" />
        <Select aria-label="Status" className="w-auto" value={filters.status} onChange={(event) => set({ status: event.target.value })}><option value="">All open statuses</option>{PROJECT_STATUSES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>
        <Select aria-label="Priority" className="w-auto" value={filters.priority} onChange={(event) => set({ priority: event.target.value })}><option value="">All priorities</option>{PRIORITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>
        <Select aria-label="Sort by" className="w-auto" value={filters.sort} onChange={(event) => set({ sort: event.target.value })}><option value="">Recently changed</option><option value="name-asc">Name</option><option value="dueDate-asc">Due date</option><option value="priority-desc">Highest priority</option><option value="createdAt-desc">Newest</option></Select>
      </div>
      <QueryView query={query}>
        {(data) => data.items.length === 0 ? (
          <EmptyState icon={FolderKanban} title={filtered ? 'No project matches these filters' : 'No projects yet'} action={!filtered && can('projects.create') && <Button onClick={() => setCreating(true)}>Create a project</Button>}>
            {!filtered && !can('projects.create') && 'You will see projects here once a manager adds you to one.'}
          </EmptyState>
        ) : (
          <>
            <Table head={['Project', 'Status', 'Priority', 'Manager', 'Due', 'Progress']}>
              {data.items.map((project) => (
                <tr key={project.id}>
                  <td className="min-w-52"><Link to={`/projects/${project.id}`} className="font-medium hover:underline">{project.name}</Link><div className="text-[0.8125rem] text-muted">{project.key}, {project.taskCount} tasks</div></td>
                  <td><ProjectStatusBadge status={project.status} /></td>
                  <td><PriorityMark priority={project.priority} showLabel /></td>
                  <td><span className="flex items-center gap-2 whitespace-nowrap"><Avatar person={project.manager} size={24} />{project.manager?.name ?? 'None'}</span></td>
                  <td className="whitespace-nowrap">{formatDay(project.dueDate) || <span className="text-muted">No date</span>}</td>
                  <td className="min-w-40"><ProgressBar value={project.progress} label={`${project.name} progress`} /></td>
                </tr>
              ))}
            </Table>
            <Pagination {...data} onChange={(page) => set({ page })} />
          </>
        )}
      </QueryView>
      <Dialog open={creating} onOpenChange={setCreating} title="New project" wide><ProjectForm submitLabel="Create project" onSubmit={create.mutateAsync} /></Dialog>
    </>
  );
}
