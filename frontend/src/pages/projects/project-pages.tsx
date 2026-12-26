import { useQuery } from '@tanstack/react-query';
import { FileDown, MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate, useOutletContext, useParams } from 'react-router';
import { api, exportUrl } from '@/api/client';
import { ProjectAssistant } from '@/components/ai-panel';
import { BurndownChart, MonthlyChart, StatusChart } from '@/components/charts/charts';
import { ActivityList } from '@/components/common/activity-list';
import { FlowBar, PageHeader, Pagination, Panel, PersonLine, PriorityMark, ProjectStatusBadge, SearchInput, Stat, Table } from '@/components/common/bits';
import { FileList } from '@/components/common/file-list';
import { MemberSelect, useProjectMembers } from '@/components/common/person-select';
import { RiskList } from '@/components/common/risk';
import { QueryView } from '@/components/common/states';
import { UploadButton } from '@/components/common/upload-button';
import { ProjectForm } from '@/components/projects-form';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Select } from '@/components/ui/fields';
import { Menu, MenuItem } from '@/components/ui/menu';
import { useRoom } from '@/context/realtime';
import { useUser } from '@/context/session';
import { PROJECT_KEYS, useAction } from '@/hooks/use-action';
import { useDebounced } from '@/hooks/use-debounced';
import type { Activity, FileItem, Page, ProjectAnalytics, ProjectDetail, ProjectRole, RiskTask, SprintReport } from '@/types';
import { cn } from '@/utils/cn';
import { formatDay, label, PROJECT_ROLES } from '@/utils/format';

export const useProject = () => useOutletContext<ProjectDetail>();

export function ProjectLayout() {
  const { projectId } = useParams();
  useRoom('project', projectId);
  const query = useQuery({ queryKey: ['project', projectId], queryFn: () => api.get<ProjectDetail>(`/projects/${projectId}`) });
  return (
    <QueryView query={query}>
      {(project) => {
        const tabs = [['', 'Overview'], ['board', 'Board'], ['tasks', 'Tasks'], ['sprints', 'Sprints'], ['files', 'Files'], ['members', 'Members'], ['activity', 'Activity'], ...(project.permissions.includes('project.update') ? [['settings', 'Settings']] : [])] as [string, string][];
        const report = { scope: 'project', projectId: project.id };
        return (
          <>
            <PageHeader
              title={<span className="flex flex-wrap items-center gap-3">{project.name} <ProjectStatusBadge status={project.status} /></span>}
              actions={<>
                {project.permissions.includes('project.report') && (
                  <Menu trigger={<Button variant="outline"><FileDown /> Export</Button>}>
                    <MenuItem asChild><a href={exportUrl({ ...report, format: 'pdf' })} download>PDF report</a></MenuItem>
                    <MenuItem asChild><a href={exportUrl({ ...report, format: 'csv' })} download>CSV for Excel</a></MenuItem>
                  </Menu>
                )}
                {project.conversationId && <Button asChild variant="outline"><Link to={`/messages/${project.conversationId}`}><MessageSquare /> Chat</Link></Button>}
              </>}
            />
            <nav aria-label="Project" className="-mx-4 mb-6 flex gap-1 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
              {tabs.map(([to, name]) => (
                <NavLink key={to} to={to} end={to === ''} className={({ isActive }) => cn('-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap', isActive ? 'border-brand font-medium' : 'border-transparent text-muted hover:text-ink')}>{name}</NavLink>
              ))}
            </nav>
            <Outlet context={project} />
          </>
        );
      }}
    </QueryView>
  );
}

export function ProjectOverviewPage() {
  const project = useProject();
  const query = useQuery({ queryKey: ['analytics', 'project', project.id], queryFn: () => api.get<ProjectAnalytics>(`/analytics/projects/${project.id}`) });
  const risks = useQuery({ queryKey: ['analytics', 'risks', project.id], queryFn: () => api.get<RiskTask[]>('/analytics/risks', { projectId: project.id }) });
  const sprintId = query.data?.activeSprint?.id;
  const sprint = useQuery({ queryKey: ['sprints', 'report', sprintId], queryFn: () => api.get<SprintReport>(`/sprints/${sprintId}/report`), enabled: Boolean(sprintId) });
  return (
    <QueryView query={query}>
      {(data) => (
        <div className="space-y-6">
          <Panel>
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
              <h2 className="font-semibold">{data.progress}% complete</h2>
              <span className="text-sm text-muted">{data.tasks.completed} of {data.tasks.total} tasks done</span>
            </div>
            <FlowBar byStatus={data.tasks.byStatus} legend />
          </Panel>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Pending tasks" value={data.tasks.pending} />
            <Stat label="Blocked" value={data.tasks.blocked} tone="danger" />
            <Stat label="Overdue" value={data.tasks.overdue} tone="danger" />
            <Stat label="Members" value={data.members} />
            <Stat label="Hours spent" value={data.hours.actual} hint={`of ${data.hours.estimated} estimated`} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Details">
              {project.description && <p className="mb-4 whitespace-pre-line">{project.description}</p>}
              <dl className="grid grid-cols-[8rem_1fr] items-center gap-y-3 text-sm">
                <dt className="text-muted">Key</dt><dd>{project.key}</dd>
                <dt className="text-muted">Priority</dt><dd><PriorityMark priority={project.priority} showLabel /></dd>
                <dt className="text-muted">Manager</dt><dd><PersonLine person={project.manager} /></dd>
                <dt className="text-muted">Owner</dt><dd><PersonLine person={project.owner} /></dd>
                <dt className="text-muted">Dates</dt><dd>{formatDay(project.startDate) || 'No start'} to {formatDay(project.dueDate) || 'no due date'}</dd>
              </dl>
            </Panel>
            <Panel title="Deadline warnings">{risks.data ? <RiskList risks={risks.data.slice(0, 6)} /> : <QueryView query={risks}>{() => null}</QueryView>}</Panel>
          </div>
          {project.permissions.includes('ai.use') && <ProjectAssistant projectId={project.id} />}
          <div className="grid gap-6 lg:grid-cols-2">
            {sprint.data && <BurndownChart data={sprint.data.burndown} />}
            <StatusChart byStatus={data.tasks.byStatus} />
            <MonthlyChart data={data.monthlyCompletion} />
          </div>
        </div>
      )}
    </QueryView>
  );
}

export function ProjectFilesPage() {
  const project = useProject();
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounced(text);
  const query = useQuery({ queryKey: ['files', project.id, search, page], queryFn: () => api.get<Page<FileItem>>('/attachments', { projectId: project.id, search, page }) });
  return (
    <div className="max-w-4xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <SearchInput value={text} onChange={(value) => { setText(value); setPage(1); }} placeholder="Search files" />
        {project.permissions.includes('file.upload') && <UploadButton path={`/attachments?projectId=${project.id}`} refresh={['files', 'activity']} />}
      </div>
      <QueryView query={query}>{(data) => <><Panel><FileList files={data.items} showSource canModerate={project.permissions.includes('file.moderate')} /></Panel><Pagination {...data} onChange={setPage} /></>}</QueryView>
    </div>
  );
}

export function ProjectMembersPage() {
  const project = useProject();
  const user = useUser();
  const query = useProjectMembers(project.id);
  const canManage = project.permissions.includes('project.members');
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<ProjectRole>('MEMBER');
  const refresh = [...PROJECT_KEYS, 'board', 'tasks'];
  const save = useAction((input: { id: string; role: ProjectRole }) => api.put(`/projects/${project.id}/members/${input.id}`, { role: input.role }), { refresh, success: 'Members updated', onSuccess: () => setUserId('') });
  const remove = useAction((id: string) => api.delete(`/projects/${project.id}/members/${id}`), { refresh, success: 'Member removed' });
  return (
    <QueryView query={query}>
      {(members) => (
        <div className="max-w-4xl space-y-4">
          {canManage && (
            <div className="flex flex-wrap items-end gap-2">
              <MemberSelect aria-label="Person" className="w-auto" includeViewers exclude={members.map(({ id }) => id)} value={userId} onChange={(event) => setUserId(event.target.value)} />
              <Select aria-label="Project role" className="w-auto" value={role} onChange={(event) => setRole(event.target.value as ProjectRole)}>{PROJECT_ROLES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>
              <Button disabled={!userId} loading={save.isPending} onClick={() => save.mutate({ id: userId, role })}>Add member</Button>
            </div>
          )}
          <Table head={['Person', 'Project role', 'Availability', '']}>
            {members.map((member) => (
              <tr key={member.id}>
                <td><Link to={`/people/${member.id}`} className="hover:underline"><PersonLine person={member} detail={member.jobTitle ?? member.email} presence /></Link></td>
                <td>{canManage ? <Select aria-label={`Role of ${member.name}`} className="w-auto" value={member.role} disabled={save.isPending} onChange={(event) => save.mutate({ id: member.id, role: event.target.value as ProjectRole })}>{PROJECT_ROLES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select> : label(member.role)}</td>
                <td>{label(member.availability)}</td>
                <td className="text-right">{(canManage || member.id === user.id) && <Button variant="ghost" size="sm" disabled={remove.isPending} onClick={() => remove.mutate(member.id)}>{member.id === user.id ? 'Leave' : 'Remove'}</Button>}</td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </QueryView>
  );
}

export function ProjectActivityPage() {
  const project = useProject();
  const [page, setPage] = useState(1);
  const query = useQuery({ queryKey: ['activity', 'project', project.id, page], queryFn: () => api.get<Page<Activity>>('/activity', { projectId: project.id, page, pageSize: 30 }) });
  return <div className="max-w-3xl"><QueryView query={query}>{(data) => <><Panel><ActivityList items={data.items} /></Panel><Pagination {...data} onChange={setPage} /></>}</QueryView></div>;
}

export function ProjectSettingsPage() {
  const project = useProject();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const save = useAction((body: object) => api.patch(`/projects/${project.id}`, body), { refresh: PROJECT_KEYS, success: 'Project saved', toastError: false });
  const archive = useAction((status: string) => api.patch(`/projects/${project.id}`, { status }), { refresh: PROJECT_KEYS, success: 'Project updated' });
  const remove = useAction(() => api.delete(`/projects/${project.id}`, { confirmName: project.name }), { refresh: ['projects', 'dashboard', 'conversations'], success: `${project.name} was deleted`, onSuccess: () => void navigate('/projects') });
  const archived = project.status === 'ARCHIVED';
  return (
    <div className="max-w-2xl space-y-6">
      <Panel title="Project details"><ProjectForm key={project.id + project.status} project={project} submitLabel="Save changes" onSubmit={save.mutateAsync} /></Panel>
      <Panel title={archived ? 'Bring back this project' : 'Archive or delete'}>
        <p className="mb-4 text-sm text-muted">Archiving hides the project from lists and keeps everything in it. Deleting removes its tasks, files and messages for good.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" loading={archive.isPending} onClick={() => archive.mutate(archived ? 'ACTIVE' : 'ARCHIVED')}>{archived ? 'Restore project' : 'Archive project'}</Button>
          <Button variant="danger" onClick={() => setDeleting(true)}>Delete project</Button>
        </div>
      </Panel>
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete ${project.name}?`} description="All tasks, sprints, files and messages of this project will be deleted. This cannot be undone." action="Delete project" typeToConfirm={project.name} loading={remove.isPending} onConfirm={() => remove.mutate()} />
    </div>
  );
}
