import { useQuery } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '@/api/client';
import { AnswerText } from '@/components/ai-panel';
import { ActivityList } from '@/components/common/activity-list';
import { Avatar, Badge, Panel, PersonLine, PriorityMark, StatusLabel } from '@/components/common/bits';
import { FileList } from '@/components/common/file-list';
import { useProjectMembers } from '@/components/common/person-select';
import { RiskMark } from '@/components/common/risk';
import { QueryView } from '@/components/common/states';
import { UploadButton } from '@/components/common/upload-button';
import { BlockedDialog } from '@/components/tasks/blocked-dialog';
import { LabelChip, TaskDialog } from '@/components/tasks/task-form';
import { Button } from '@/components/ui/button';
import { ConfirmDialog, Dialog } from '@/components/ui/dialog';
import { Input, Select, Textarea } from '@/components/ui/fields';
import { useRoom } from '@/context/realtime';
import { useUser } from '@/context/session';
import { TASK_KEYS, useAction } from '@/hooks/use-action';
import type { Activity, AiAnswer, Comment, FileItem, Page, TaskDetail, TaskStatus } from '@/types';
import { cn } from '@/utils/cn';
import { formatDay, isOverdue, label, timeAgo } from '@/utils/format';

export function TaskPage() {
  const { taskId } = useParams();
  const query = useQuery({ queryKey: ['task', taskId], queryFn: () => api.get<TaskDetail>(`/tasks/${taskId}`) });
  useRoom('project', query.data?.project.id);
  return <QueryView query={query}>{(task) => <TaskView key={task.id} task={task} />}</QueryView>;
}

const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-sm"><dt className="text-muted">{name}</dt><dd className="min-w-0">{children}</dd></div>;

function TaskView({ task }: { task: TaskDetail }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const move = useAction((input: { status: TaskStatus; blockedReason?: string }) => api.patch<TaskDetail>(`/tasks/${task.id}/status`, input), { refresh: TASK_KEYS, success: (result) => `${task.ref} moved to ${label(result.status)}` });
  const remove = useAction(() => api.delete(`/tasks/${task.id}`), { refresh: ['tasks', 'board', 'dashboard', 'projects'], success: `${task.ref} was deleted`, onSuccess: () => void navigate(`/projects/${task.project.id}/board`) });
  const files = useQuery({ queryKey: ['files', 'task', task.id], queryFn: () => api.get<Page<FileItem>>('/attachments', { taskId: task.id, pageSize: 100 }) });
  const history = useQuery({ queryKey: ['task', task.id, 'history'], queryFn: () => api.get<Activity[]>(`/tasks/${task.id}/history`) });

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-muted"><Link to={`/projects/${task.project.id}/board`} className="hover:underline">{task.project.name}</Link> / {task.ref}</nav>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <h1 className="max-w-3xl text-2xl font-semibold tracking-tight break-words">{task.title}</h1>
        <div className="flex gap-2">
          {task.can.edit && <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}
          {task.can.delete && <Button variant="outline" size="icon" aria-label="Delete task" onClick={() => setDeleting(true)}><Trash2 /></Button>}
        </div>
      </div>
      {task.status === 'BLOCKED' && <p className="mb-6 rounded-lg bg-danger-soft px-4 py-3 text-sm"><strong>Blocked.</strong> {task.blockedReason ?? 'No reason was given.'}</p>}
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <Panel title="Description">{task.description ? <p className="break-words whitespace-pre-line">{task.description}</p> : <p className="text-sm text-muted">No description.</p>}</Panel>
          <Subtasks task={task} />
          <Panel title="Files" actions={task.can.upload && <UploadButton path={`/tasks/${task.id}/attachments`} refresh={TASK_KEYS} />}>
            {files.data?.items.length ? <FileList files={files.data.items} canModerate={task.can.moderate} compact /> : <p className="text-sm text-muted">No files attached.</p>}
          </Panel>
          <Discussion task={task} />
          <Panel title="History">{history.data && <ActivityList items={history.data} hideLabel />}</Panel>
        </div>
        <aside className="order-first h-fit rounded-xl border bg-surface p-4 sm:p-5 lg:order-last">
          <dl className="space-y-3.5">
            <Row name="Status">
              {task.allowedStatuses.length > 0 ? (
                <Select aria-label="Status" value={task.status} disabled={move.isPending} onChange={(event) => { const status = event.target.value as TaskStatus; if (status === 'BLOCKED') setBlocking(true); else move.mutate({ status }); }}>
                  {[task.status, ...task.allowedStatuses].map((value) => <option key={value} value={value}>{label(value)}</option>)}
                </Select>
              ) : <StatusLabel status={task.status} />}
            </Row>
            <Row name="Assignee"><PersonLine person={task.assignee} /></Row>
            <Row name="Priority"><PriorityMark priority={task.priority} showLabel /></Row>
            <Row name="Due"><span className={isOverdue(task) ? 'text-danger' : ''}>{formatDay(task.dueDate) || 'No date'}</span></Row>
            {task.startDate && <Row name="Start">{formatDay(task.startDate)}</Row>}
            <Row name="Sprint">{task.sprint ? <Link to={`/projects/${task.project.id}/sprints/${task.sprint.id}`} className="hover:underline">{task.sprint.name}</Link> : 'Backlog'}</Row>
            <Row name="Estimate">{task.estimatedHours === null ? 'None' : `${task.estimatedHours} h`}</Row>
            <Row name="Spent">{task.can.logWork ? <HoursInput key={task.actualHours} task={task} /> : `${task.actualHours} h`}</Row>
            {task.labels.length > 0 && <Row name="Labels"><span className="flex flex-wrap gap-1">{task.labels.map((item) => <LabelChip key={item.id} label={item} />)}</span></Row>}
            <Row name="Created by">{task.createdBy?.name ?? 'Former member'}</Row>
            <Row name="Created">{formatDay(task.createdAt)}</Row>
            {task.completedAt && <Row name="Completed">{formatDay(task.completedAt)}</Row>}
          </dl>
          {task.risk.level !== 'none' && <p className={cn('mt-4 flex gap-2 rounded-lg px-3 py-2.5 text-sm', task.risk.level === 'high' ? 'bg-danger-soft' : 'bg-warn-soft')}><RiskMark risk={task.risk} className="mt-0.5 h-4" /><span>{task.risk.reasons.join('. ')}</span></p>}
        </aside>
      </div>
      <TaskDialog projectId={task.project.id} task={task} open={editing} onOpenChange={setEditing} />
      <BlockedDialog open={blocking} onCancel={() => setBlocking(false)} onSubmit={(blockedReason) => { setBlocking(false); move.mutate({ status: 'BLOCKED', blockedReason }); }} />
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete ${task.ref}?`} description="Its comments, subtasks and files will be deleted too. This cannot be undone." action="Delete task" loading={remove.isPending} onConfirm={() => remove.mutate()} />
    </>
  );
}

function HoursInput({ task }: { task: TaskDetail }) {
  const save = useAction((actualHours: number) => api.patch(`/tasks/${task.id}`, { actualHours }), { refresh: TASK_KEYS, success: 'Hours saved' });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save.mutate(Number(new FormData(event.currentTarget).get('hours')));
  };
  return <form onSubmit={submit} className="flex items-center gap-2"><Input name="hours" type="number" min={0} max={10000} step={0.25} defaultValue={task.actualHours} aria-label="Hours spent" className="h-8 w-20" /> h <Button type="submit" size="sm" variant="ghost" loading={save.isPending}>Save</Button></form>;
}

function Subtasks({ task }: { task: TaskDetail }) {
  const [suggestions, setSuggestions] = useState<{ source: 'ai' | 'rules'; items: { title: string; chosen: boolean }[] } | null>(null);
  const base = `/tasks/${task.id}/subtasks`;
  const add = useAction((titles: string[]) => api.post(base, { titles }), { refresh: TASK_KEYS, onSuccess: () => setSuggestions(null) });
  const toggle = useAction((item: { id: string; isDone: boolean }) => api.patch(`${base}/${item.id}`, { isDone: item.isDone }), { refresh: TASK_KEYS });
  const remove = useAction((id: string) => api.delete(`${base}/${id}`), { refresh: TASK_KEYS });
  const suggest = useAction(() => api.post<{ source: 'ai' | 'rules'; suggestions: string[] }>(`/ai/tasks/${task.id}/breakdown`), { onSuccess: (result) => setSuggestions({ source: result.source, items: result.suggestions.map((title) => ({ title, chosen: true })) }) });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const title = String(new FormData(form).get('title')).trim();
    if (title) add.mutate([title], { onSuccess: () => form.reset() });
  };
  const editable = task.can.logWork;
  const chosen = suggestions?.items.filter((item) => item.chosen).map((item) => item.title) ?? [];
  return (
    <Panel title={task.subtaskCount ? `Subtasks (${task.subtaskDone} of ${task.subtaskCount} done)` : 'Subtasks'} actions={editable && task.can.useAi && <Button variant="outline" size="sm" loading={suggest.isPending} onClick={() => suggest.mutate()}>Suggest subtasks</Button>}>
      <ul className="space-y-1">
        {task.subtasks.map((item) => (
          <li key={item.id} className="group flex items-center gap-2.5 text-sm">
            <label className="flex min-w-0 flex-1 items-center gap-2.5 py-1"><input type="checkbox" className="size-4 accent-(--brand)" checked={item.isDone} disabled={!editable || toggle.isPending} onChange={(event) => toggle.mutate({ id: item.id, isDone: event.target.checked })} /><span className={cn('break-words', item.isDone && 'text-muted line-through')}>{item.title}</span></label>
            {editable && <Button variant="ghost" size="icon" className="size-7" aria-label={`Delete subtask ${item.title}`} onClick={() => remove.mutate(item.id)}><X /></Button>}
          </li>
        ))}
      </ul>
      {editable ? <form onSubmit={submit} className="mt-3 flex gap-2"><Input name="title" maxLength={200} placeholder="Add a subtask" aria-label="Add a subtask" /><Button type="submit" variant="outline" loading={add.isPending}><Plus /> Add</Button></form> : task.subtasks.length === 0 && <p className="text-sm text-muted">No subtasks.</p>}
      <Dialog open={suggestions !== null} onOpenChange={() => setSuggestions(null)} title="Suggested subtasks" description="Nothing is saved until you add them.">
        <Badge tone={suggestions?.source === 'ai' ? 'brand' : 'neutral'}>{suggestions?.source === 'ai' ? 'Written by AI' : 'Standard steps, no AI used'}</Badge>
        <ul className="my-4 space-y-2">
          {suggestions?.items.map((item, index) => (
            <li key={index}><label className="flex items-start gap-2.5 text-sm"><input type="checkbox" className="mt-0.5 size-4 accent-(--brand)" checked={item.chosen} onChange={(event) => setSuggestions({ ...suggestions, items: suggestions.items.map((other, at) => (at === index ? { ...other, chosen: event.target.checked } : other)) })} />{item.title}</label></li>
          ))}
        </ul>
        <div className="flex justify-end"><Button disabled={chosen.length === 0} loading={add.isPending} onClick={() => add.mutate(chosen)}>Add {chosen.length} subtasks</Button></div>
      </Dialog>
    </Panel>
  );
}

function Discussion({ task }: { task: TaskDetail }) {
  const user = useUser();
  const members = useProjectMembers(task.project.id);
  const query = useQuery({ queryKey: ['task', task.id, 'comments'], queryFn: () => api.get<Comment[]>(`/tasks/${task.id}/comments`) });
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const [summary, setSummary] = useState<AiAnswer | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const refresh = ['task', 'board', 'activity'];
  const add = useAction((body: string) => api.post(`/tasks/${task.id}/comments`, { body, mentionIds: members.data?.filter((member) => body.includes(`@${member.name}`)).map(({ id }) => id) }), { refresh, onSuccess: () => setText('') });
  const edit = useAction((input: { id: string; body: string }) => api.patch(`/comments/${input.id}`, { body: input.body }), { refresh, onSuccess: () => setEditing(null) });
  const remove = useAction((id: string) => api.delete(`/comments/${id}`), { refresh, success: 'Comment deleted' });
  const summarize = useAction(() => api.post<AiAnswer>(`/ai/tasks/${task.id}/summary`), { onSuccess: setSummary });

  // Typing "@as" offers people whose name starts with "as".
  const wanted = text.match(/@([\p{L}]*)$/u)?.[1]?.toLowerCase();
  const matches = wanted === undefined ? [] : (members.data ?? []).filter((member) => member.id !== user.id && member.name.toLowerCase().startsWith(wanted)).slice(0, 5);

  return (
    <Panel title="Discussion" actions={task.can.useAi && (query.data?.length ?? 0) > 2 && <Button variant="outline" size="sm" loading={summarize.isPending} onClick={() => summarize.mutate()}>Summarize</Button>}>
      {summary && <div className="mb-4"><AnswerText answer={summary} /></div>}
      <QueryView query={query}>
        {(comments) => (
          <ul className="space-y-4">
            {comments.map((comment) => (
              <li key={comment.id} className="flex gap-3">
                <Avatar person={comment.author} />
                <div className="min-w-0 flex-1 text-sm">
                  <div><span className="font-medium">{comment.author?.name ?? 'Former member'}</span> <span className="text-xs text-muted">{timeAgo(comment.createdAt)}{comment.editedAt && ', edited'}</span></div>
                  {editing?.id === comment.id ? (
                    <div className="mt-1 space-y-2"><Textarea aria-label="Edit comment" value={editing.body} onChange={(event) => setEditing({ ...editing, body: event.target.value })} /><div className="flex gap-2"><Button size="sm" loading={edit.isPending} disabled={!editing.body.trim()} onClick={() => edit.mutate(editing)}>Save</Button><Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button></div></div>
                  ) : <p className="break-words whitespace-pre-line">{comment.body}</p>}
                  {editing?.id !== comment.id && (
                    <div className="mt-0.5 flex gap-3 text-xs text-muted">
                      {comment.author?.id === user.id && task.can.comment && <button type="button" className="hover:underline" onClick={() => setEditing({ id: comment.id, body: comment.body })}>Edit</button>}
                      {((comment.author?.id === user.id && task.can.comment) || task.can.moderate) && <button type="button" className="hover:underline" onClick={() => remove.mutate(comment.id)}>Delete</button>}
                    </div>
                  )}
                </div>
              </li>
            ))}
            {comments.length === 0 && <li className="text-sm text-muted">No comments yet.</li>}
          </ul>
        )}
      </QueryView>
      {task.can.comment && (
        <form className="mt-5 space-y-2" onSubmit={(event) => { event.preventDefault(); if (text.trim()) add.mutate(text.trim()); }}>
          <Textarea ref={input} aria-label="Write a comment" placeholder="Write a comment. Type @ to mention someone." maxLength={5000} value={text} onChange={(event) => setText(event.target.value)} />
          {matches.length > 0 && <div className="flex flex-wrap gap-1.5" role="group" aria-label="People to mention">{matches.map((member) => <Button key={member.id} variant="outline" size="sm" onClick={() => { setText(text.replace(/@[\p{L}]*$/u, `@${member.name} `)); input.current?.focus(); }}>{member.name}</Button>)}</div>}
          <div className="flex justify-end"><Button type="submit" loading={add.isPending} disabled={!text.trim()}>Comment</Button></div>
        </form>
      )}
    </Panel>
  );
}
