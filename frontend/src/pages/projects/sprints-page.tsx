import { useQuery } from '@tanstack/react-query';
import { Plus, Rocket } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '@/api/client';
import { BurndownChart } from '@/components/charts/charts';
import { Badge, Pagination, Panel, PriorityMark, ProgressBar, Stat, StatusLabel, Table } from '@/components/common/bits';
import { FormError } from '@/components/common/form-error';
import { EmptyState, QueryView } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/fields';
import { useAction } from '@/hooks/use-action';
import type { Page, Sprint, SprintReport, Task } from '@/types';
import { formatDay, inputDay, label, localDay, plural } from '@/utils/format';
import { useProject } from './project-pages';

const REFRESH = ['sprints', 'tasks', 'board', 'task', 'analytics', 'activity'];

function SprintForm({ projectId, sprint, onDone }: { projectId: string; sprint?: Sprint; onDone: () => void }) {
  const save = useAction((body: object) => (sprint ? api.patch(`/sprints/${sprint.id}`, body) : api.post('/sprints', { ...body, projectId })), { refresh: REFRESH, success: sprint ? 'Sprint saved' : 'Sprint planned', onSuccess: onDone, toastError: false });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(Object.fromEntries(new FormData(event.currentTarget)));
  };
  const twoWeeks = localDay(new Date(Date.now() + 13 * 86_400_000));
  return (
    <form onSubmit={submit} className="space-y-4">
      <FormError message={save.error?.message} />
      <Field label="Name">{(props) => <Input name="name" required minLength={2} maxLength={80} defaultValue={sprint?.name} autoFocus {...props} />}</Field>
      <Field label="Goal">{(props) => <Textarea name="goal" maxLength={500} defaultValue={sprint?.goal ?? ''} placeholder="What should be true at the end?" {...props} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Starts">{(props) => <Input type="date" name="startDate" required defaultValue={sprint ? inputDay(sprint.startDate) : localDay()} {...props} />}</Field>
        <Field label="Ends">{(props) => <Input type="date" name="endDate" required defaultValue={sprint ? inputDay(sprint.endDate) : twoWeeks} {...props} />}</Field>
      </div>
      <div className="flex justify-end"><Button type="submit" loading={save.isPending}>{sprint ? 'Save changes' : 'Plan sprint'}</Button></div>
    </form>
  );
}

export function SprintsPage() {
  const project = useProject();
  const canManage = project.permissions.includes('sprint.manage');
  const query = useQuery({ queryKey: ['sprints', project.id], queryFn: () => api.get<Sprint[]>('/sprints', { projectId: project.id }) });
  const [planning, setPlanning] = useState(false);
  const [completing, setCompleting] = useState<Sprint | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const start = useAction((id: string) => api.post(`/sprints/${id}/start`), { refresh: REFRESH, success: 'Sprint started' });
  const complete = useAction((id: string) => api.post<{ completedTasks: number; unfinishedTasks: number }>(`/sprints/${id}/complete`, { moveToSprintId: moveTo || null }), {
    refresh: REFRESH, success: (result) => `Sprint completed: ${result.completedTasks} done, ${result.unfinishedTasks} unfinished`, onSuccess: () => setCompleting(null),
  });
  return (
    <QueryView query={query}>
      {(sprints) => {
        const open = sprints.filter((sprint) => sprint.status !== 'COMPLETED').sort((a, b) => (a.status === 'ACTIVE' ? -1 : b.status === 'ACTIVE' ? 1 : a.startDate.localeCompare(b.startDate)));
        const closed = sprints.filter((sprint) => sprint.status === 'COMPLETED');
        const planned = open.filter((sprint) => sprint.status === 'PLANNED');
        return (
          <div className="space-y-6">
            <Panel title="Current and planned sprints" actions={canManage && <Button size="sm" onClick={() => setPlanning(true)}><Plus /> Plan sprint</Button>}>
              {open.length === 0 ? <EmptyState icon={Rocket} title="No sprint planned">A sprint is a short period, often two weeks, with a fixed set of tasks.</EmptyState> : (
                <ul className="divide-y">
                  {open.map((sprint) => (
                    <li key={sprint.id} className="grid items-center gap-x-6 gap-y-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[1fr_12rem_auto]">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2"><Link to={sprint.id} className="font-medium hover:underline">{sprint.name}</Link><Badge tone={sprint.status === 'ACTIVE' ? 'brand' : 'neutral'}>{sprint.status === 'ACTIVE' ? 'Running' : 'Planned'}</Badge></div>
                        {sprint.goal && <p className="text-sm">{sprint.goal}</p>}
                        <p className="text-[0.8125rem] text-muted">{formatDay(sprint.startDate)} to {formatDay(sprint.endDate)}, {plural(sprint.taskCount, 'task')}, {sprint.estimatedHours} h estimated</p>
                      </div>
                      <ProgressBar value={sprint.progress} label={`${sprint.name} progress`} />
                      {canManage && (sprint.status === 'ACTIVE' ? <Button variant="outline" size="sm" onClick={() => { setMoveTo(''); setCompleting(sprint); }}>Complete sprint</Button> : <Button size="sm" loading={start.isPending} onClick={() => start.mutate(sprint.id)}>Start sprint</Button>)}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Backlog projectId={project.id} sprints={open} canManage={canManage} />
            {closed.length > 0 && (
              <Panel title="Sprint history">
                <ul className="divide-y">{closed.map((sprint) => <li key={sprint.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"><Link to={sprint.id} className="font-medium hover:underline">{sprint.name}</Link><span className="text-sm text-muted">{sprint.doneCount} of {sprint.taskCount} done, closed {formatDay(sprint.completedAt)}</span></li>)}</ul>
              </Panel>
            )}
            <Dialog open={planning} onOpenChange={setPlanning} title="Plan a sprint"><SprintForm projectId={project.id} onDone={() => setPlanning(false)} /></Dialog>
            <Dialog open={completing !== null} onOpenChange={() => setCompleting(null)} title={`Complete ${completing?.name ?? 'sprint'}?`} description={completing ? `${completing.doneCount} of ${completing.taskCount} tasks are done.` : ''}>
              <Field label="Move unfinished tasks to">{(props) => <Select value={moveTo} onChange={(event) => setMoveTo(event.target.value)} {...props}><option value="">Backlog</option>{planned.map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}</Select>}</Field>
              <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => setCompleting(null)}>Cancel</Button><Button loading={complete.isPending} onClick={() => completing && complete.mutate(completing.id)}>Complete sprint</Button></div>
            </Dialog>
          </div>
        );
      }}
    </QueryView>
  );
}

function Backlog({ projectId, sprints, canManage }: { projectId: string; sprints: Sprint[]; canManage: boolean }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [target, setTarget] = useState('');
  const params = { projectId, backlog: true, status: 'TODO,IN_PROGRESS,IN_REVIEW,BLOCKED', sort: 'priority', order: 'desc', page };
  const query = useQuery({ queryKey: ['tasks', 'backlog', params], queryFn: () => api.get<Page<Task>>('/tasks', params) });
  const sprintId = sprints.some(({ id }) => id === target) ? target : (sprints[0]?.id ?? '');
  const add = useAction(() => api.post(`/sprints/${sprintId}/tasks`, { taskIds: selected }), { refresh: REFRESH, success: 'Tasks added to the sprint', onSuccess: () => setSelected([]) });
  const choose = canManage && sprints.length > 0;
  return (
    <Panel
      title="Product backlog"
      actions={choose && <div className="flex flex-wrap gap-2"><Select aria-label="Add to sprint" className="h-8 w-auto" value={sprintId} onChange={(event) => setTarget(event.target.value)}>{sprints.map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}</Select><Button size="sm" disabled={selected.length === 0} loading={add.isPending} onClick={() => add.mutate()}>Add {selected.length || ''} to sprint</Button></div>}
    >
      <QueryView query={query}>
        {(data) => data.items.length === 0 ? <p className="text-sm text-muted">Every open task is in a sprint.</p> : (
          <>
            <ul className="divide-y">
              {data.items.map((task) => (
                <li key={task.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  {choose && <input type="checkbox" className="size-4 accent-(--brand)" aria-label={`Select ${task.ref}`} checked={selected.includes(task.id)} onChange={(event) => setSelected(event.target.checked ? [...selected, task.id] : selected.filter((id) => id !== task.id))} />}
                  <PriorityMark priority={task.priority} />
                  <Link to={`/tasks/${task.id}`} className="min-w-0 flex-1 truncate hover:underline"><span className="text-muted">{task.ref}</span> {task.title}</Link>
                  <span className="max-sm:hidden"><StatusLabel status={task.status} /></span>
                  <span className="w-12 text-right text-[0.8125rem] text-muted">{task.estimatedHours === null ? '' : `${task.estimatedHours} h`}</span>
                </li>
              ))}
            </ul>
            <Pagination {...data} onChange={setPage} />
          </>
        )}
      </QueryView>
    </Panel>
  );
}

export function SprintReportPage() {
  const project = useProject();
  const { sprintId } = useParams();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const query = useQuery({ queryKey: ['sprints', 'report', sprintId], queryFn: () => api.get<SprintReport>(`/sprints/${sprintId}/report`) });
  const removeTask = useAction((taskId: string) => api.delete(`/sprints/${sprintId}/tasks/${taskId}`), { refresh: REFRESH, success: 'Task moved to the backlog' });
  const remove = useAction(() => api.delete(`/sprints/${sprintId}`), { refresh: REFRESH, success: 'Sprint deleted', onSuccess: () => history.back() });
  return (
    <QueryView query={query}>
      {(sprint) => {
        const canEdit = project.permissions.includes('sprint.manage') && sprint.status !== 'COMPLETED';
        return (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">{sprint.name}</h2><p className="text-sm text-muted">{formatDay(sprint.startDate)} to {formatDay(sprint.endDate)}, {label(sprint.status).toLowerCase()}</p>{sprint.goal && <p className="mt-1">{sprint.goal}</p>}</div>
              {canEdit && <div className="flex gap-2"><Button variant="outline" size="sm" onClick={() => setEditing(true)}>Edit</Button>{sprint.status === 'PLANNED' && <Button variant="danger" size="sm" onClick={() => setDeleting(true)}>Delete</Button>}</div>}
            </div>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><Stat label="Tasks" value={sprint.taskCount} /><Stat label="Done" value={sprint.doneCount} /><Stat label="Progress" value={`${sprint.progress}%`} /><Stat label="Estimated hours" value={sprint.estimatedHours} /></div>
            {sprint.status !== 'PLANNED' && <BurndownChart data={sprint.burndown} />}
            <Table head={['Task', 'Status', 'Assignee', 'Estimate', '']}>
              {sprint.tasks.map((task) => (
                <tr key={task.id}>
                  <td className="min-w-56"><Link to={`/tasks/${task.id}`} className="font-medium hover:underline"><span className="font-normal text-muted">{task.ref}</span> {task.title}</Link></td>
                  <td>{sprint.status === 'COMPLETED' ? (task.done ? 'Finished in this sprint' : 'Not finished') : <StatusLabel status={task.status} />}</td>
                  <td>{task.assignee?.name ?? <span className="text-muted">Unassigned</span>}</td>
                  <td>{task.estimatedHours === null ? '' : `${task.estimatedHours} h`}</td>
                  <td className="text-right">{canEdit && <Button variant="ghost" size="sm" onClick={() => removeTask.mutate(task.id)}>Remove</Button>}</td>
                </tr>
              ))}
            </Table>
            <Dialog open={editing} onOpenChange={setEditing} title="Edit sprint"><SprintForm projectId={project.id} sprint={sprint} onDone={() => setEditing(false)} /></Dialog>
            <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete ${sprint.name}?`} description="Its tasks stay in the project and return to the backlog." action="Delete sprint" loading={remove.isPending} onConfirm={() => remove.mutate()} />
          </div>
        );
      }}
    </QueryView>
  );
}
