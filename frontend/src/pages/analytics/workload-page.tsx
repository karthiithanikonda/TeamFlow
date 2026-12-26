import { useQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import { WorkloadChart } from '@/components/charts/charts';
import { PageHeader } from '@/components/common/bits';
import { QueryView } from '@/components/common/states';
import { WorkloadTable } from '@/components/common/workload-table';
import { Select } from '@/components/ui/fields';
import { useOrg } from '@/context/session';
import { useFilters } from '@/hooks/use-filters';
import type { Page, Project, Team, WorkloadRow } from '@/types';

export function WorkloadPage() {
  const org = useOrg();
  const filters = useFilters('teamId', 'projectId');
  const query = useQuery({ queryKey: ['analytics', 'workload', org.id, filters.teamId, filters.projectId], queryFn: () => api.get<WorkloadRow[]>('/analytics/workload', { teamId: filters.teamId, projectId: filters.projectId }) });
  const teams = useQuery({ queryKey: ['teams', org.id], queryFn: () => api.get<Team[]>('/teams') });
  const projects = useQuery({ queryKey: ['projects', org.id, 'options'], queryFn: () => api.get<Page<Project>>('/projects', { pageSize: 100, sort: 'name', order: 'asc' }) });
  return (
    <>
      <PageHeader
        title="Workload"
        description="Compares estimated hours with weekly capacity. It helps you plan and says nothing about how well someone works. Tasks are never reassigned automatically."
        actions={<>
          <Select aria-label="Team" className="w-auto" value={filters.teamId} onChange={(event) => filters.set({ teamId: event.target.value })}><option value="">All teams</option>{teams.data?.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</Select>
          <Select aria-label="Project" className="w-auto" value={filters.projectId} onChange={(event) => filters.set({ projectId: event.target.value })}><option value="">All projects</option>{projects.data?.items.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</Select>
        </>}
      />
      <QueryView query={query}>{(rows) => <div className="space-y-6"><WorkloadChart rows={rows} /><WorkloadTable rows={rows} /></div>}</QueryView>
    </>
  );
}
