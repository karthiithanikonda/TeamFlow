import { closestCorners, DndContext, DragOverlay, KeyboardSensor, PointerSensor, useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ListChecks, MessageSquare, Paperclip, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { api } from '@/api/client';
import { Avatar, PriorityMark, StatusDot } from '@/components/common/bits';
import { useProjectMembers } from '@/components/common/person-select';
import { RiskMark } from '@/components/common/risk';
import { QueryView } from '@/components/common/states';
import { BlockedDialog } from '@/components/tasks/blocked-dialog';
import { LabelChip, TaskDialog } from '@/components/tasks/task-form';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/fields';
import { TASK_KEYS } from '@/hooks/use-action';
import { useFilters } from '@/hooks/use-filters';
import type { Board, BoardTask, Sprint, TaskStatus } from '@/types';
import { cn } from '@/utils/cn';
import { formatDay, isOverdue, label, TASK_STATUSES } from '@/utils/format';
import { useProject } from './project-pages';

function Card({ task, dragging }: { task: BoardTask; dragging?: boolean }) {
  return (
    <div className={cn('space-y-2.5 rounded-lg border bg-surface p-3 text-sm', dragging && 'rotate-1 shadow-lg')}>
      <div className="flex items-center gap-2 text-[0.8125rem] text-muted">
        <span>{task.ref}</span><PriorityMark priority={task.priority} /><RiskMark risk={task.risk} className="ml-auto" />
      </div>
      <p className="font-medium break-words">{task.title}</p>
      {task.blockedReason && <p className="line-clamp-2 text-[0.8125rem] text-danger">{task.blockedReason}</p>}
      {task.labels.length > 0 && <div className="flex flex-wrap gap-1">{task.labels.map((item) => <LabelChip key={item.id} label={item} />)}</div>}
      <div className="flex items-center gap-3 text-xs text-muted">
        {task.dueDate && <span className={isOverdue(task) ? 'font-medium whitespace-nowrap text-danger' : 'whitespace-nowrap'}>{formatDay(task.dueDate, { day: 'numeric', month: 'short' })}</span>}
        {task.subtaskCount > 0 && <span className="inline-flex items-center gap-1"><ListChecks className="size-3.5" aria-label="Subtasks" />{task.subtaskDone}/{task.subtaskCount}</span>}
        {task.commentCount > 0 && <span className="inline-flex items-center gap-1"><MessageSquare className="size-3.5" aria-label="Comments" />{task.commentCount}</span>}
        {task.attachmentCount > 0 && <span className="inline-flex items-center gap-1"><Paperclip className="size-3.5" aria-label="Files" />{task.attachmentCount}</span>}
        <span className="ml-auto"><Avatar person={task.assignee} size={24} /></span>
      </div>
    </div>
  );
}

function SortableCard({ task, movable }: { task: BoardTask; movable: boolean }) {
  const navigate = useNavigate();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled: !movable });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      aria-label={`${task.ref} ${task.title}`}
      data-testid={`card-${task.ref}`}
      onClick={() => void navigate(`/tasks/${task.id}`)}
      onKeyDown={(event) => { if (event.key === 'Enter') void navigate(`/tasks/${task.id}`); else listeners?.onKeyDown?.(event); }}
      className={cn('rounded-lg', movable ? 'cursor-grab touch-manipulation' : 'cursor-pointer', isDragging && 'opacity-40')}
    >
      <Card task={task} />
    </div>
  );
}

function Column({ status, tasks, count, disabled, canReorder, onAdd }: { status: TaskStatus; tasks: BoardTask[]; count: number; disabled: boolean; canReorder: boolean; onAdd?: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status, disabled });
  return (
    <section aria-label={label(status)} data-testid={`column-${status}`} className={cn('flex w-[17.5rem] shrink-0 snap-start flex-col rounded-xl bg-ink/4 p-2 transition-opacity xl:w-auto xl:min-w-0 xl:flex-1', disabled && 'opacity-45', isOver && 'ring-2 ring-brand/50')}>
      <header className="flex h-9 items-center gap-2 px-1.5">
        <StatusDot status={status} /><h2 className="text-sm font-semibold">{label(status)}</h2><span className="text-sm text-muted tabular-nums">{count}</span>
        {onAdd && <Button variant="ghost" size="icon" className="ml-auto size-7" aria-label={`Add task to ${label(status)}`} onClick={onAdd}><Plus /></Button>}
      </header>
      <SortableContext items={tasks.map(({ id }) => id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="min-h-28 flex-1 space-y-2 pt-1">
          {tasks.map((task) => <SortableCard key={task.id} task={task} movable={canReorder || task.allowedStatuses.length > 0} />)}
          {count > tasks.length && <p className="px-1.5 py-2 text-[0.8125rem] text-muted">{count - tasks.length} older tasks are in the task list</p>}
        </div>
      </SortableContext>
    </section>
  );
}

interface Move { task: BoardTask; status: TaskStatus; beforeTaskId: string | null }

export function BoardPage() {
  const project = useProject();
  const client = useQueryClient();
  const filters = useFilters('sprintId', 'assigneeId');
  const key = ['board', project.id, filters.sprintId, filters.assigneeId];
  const query = useQuery({ queryKey: key, queryFn: () => api.get<Board>('/tasks/board', { projectId: project.id, sprintId: filters.sprintId, assigneeId: filters.assigneeId }) });
  const sprints = useQuery({ queryKey: ['sprints', project.id], queryFn: () => api.get<Sprint[]>('/sprints', { projectId: project.id }) });
  const members = useProjectMembers(project.id);
  const [dragged, setDragged] = useState<BoardTask | null>(null);
  const [draft, setDraft] = useState<BoardTask[] | null>(null);
  const [blocking, setBlocking] = useState<Move | null>(null);
  const [adding, setAdding] = useState<TaskStatus | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }));

  const tasks = draft ?? query.data?.tasks ?? [];
  const columnOf = (id: string) => (TASK_STATUSES.includes(id as TaskStatus) ? (id as TaskStatus) : tasks.find((task) => task.id === id)?.status);
  const allowed = (task: BoardTask, status: TaskStatus) => (status === task.status ? Boolean(query.data?.canReorder) : task.allowedStatuses.includes(status));

  /** Returns the list with the task placed at its new spot. */
  const place = (list: BoardTask[], task: BoardTask, status: TaskStatus, overId: string) => {
    const from = list.findIndex(({ id }) => id === task.id);
    const over = list.findIndex(({ id }) => id === overId);
    const rest = list.filter(({ id }) => id !== task.id);
    const sameColumnDown = list[from]?.status === status && over > from;
    const target = rest.findIndex(({ id }) => id === overId);
    const index = target === -1 ? rest.length : target + (sameColumnDown ? 1 : 0);
    return [...rest.slice(0, index), { ...task, status }, ...rest.slice(index)];
  };

  const save = async (move: Move, blockedReason?: string) => {
    try {
      await api.patch(`/tasks/${move.task.id}/status`, { status: move.status, beforeTaskId: move.beforeTaskId, blockedReason });
    } catch (error) {
      toast.error((error as Error).message);
    }
    // Success or failure, the board shows what the server has stored.
    await client.invalidateQueries({ queryKey: ['board'] });
    setDraft(null);
    for (const name of TASK_KEYS) void client.invalidateQueries({ queryKey: [name] });
  };

  const onDragOver = ({ over }: DragOverEvent) => {
    if (!dragged || !over) return;
    const status = columnOf(String(over.id));
    const current = tasks.find(({ id }) => id === dragged.id);
    if (status && current && status !== current.status && allowed(dragged, status)) setDraft(place(tasks, dragged, status, String(over.id)));
  };
  const onDragEnd = ({ over }: DragEndEvent) => {
    const task = dragged;
    setDragged(null);
    if (!task || !over) return setDraft(null);
    const status = columnOf(String(over.id));
    if (!status || !allowed(task, status)) {
      if (status && status !== task.status) toast.error('You cannot move this task there.');
      return setDraft(null);
    }
    const next = over.id === task.id ? tasks : place(tasks, task, status, String(over.id));
    const column = next.filter((item) => item.status === status);
    const beforeTaskId = column[column.findIndex(({ id }) => id === task.id) + 1]?.id ?? null;
    if (status === task.status) {
      const original = query.data!.tasks.filter((item) => item.status === status);
      if ((original[original.findIndex(({ id }) => id === task.id) + 1]?.id ?? null) === beforeTaskId) return setDraft(null);
    }
    setDraft(next);
    const move = { task, status, beforeTaskId };
    if (status === 'BLOCKED' && task.status !== 'BLOCKED') setBlocking(move);
    else void save(move);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Select aria-label="Sprint" className="w-auto" value={filters.sprintId} onChange={(event) => filters.set({ sprintId: event.target.value })}><option value="">All tasks</option>{sprints.data?.map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}{sprint.status === 'ACTIVE' ? ' (running)' : ''}</option>)}</Select>
        <Select aria-label="Assignee" className="w-auto" value={filters.assigneeId} onChange={(event) => filters.set({ assigneeId: event.target.value })}><option value="">Everyone</option>{members.data?.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</Select>
      </div>
      <QueryView query={query}>
        {(board) => (
          <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={({ active }) => setDragged(board.tasks.find(({ id }) => id === active.id) ?? null)} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setDragged(null); setDraft(null); }}>
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
              {TASK_STATUSES.map((status) => {
                const column = tasks.filter((task) => task.status === status);
                const hidden = status === 'DONE' ? board.doneTotal - board.tasks.filter((task) => task.status === 'DONE').length : 0;
                return <Column key={status} status={status} tasks={column} count={column.length + hidden} canReorder={board.canReorder} disabled={dragged !== null && !allowed(dragged, status) && dragged.status !== status} onAdd={project.permissions.includes('task.create') ? () => setAdding(status) : undefined} />;
              })}
            </div>
            <DragOverlay>{dragged && <Card task={dragged} dragging />}</DragOverlay>
          </DndContext>
        )}
      </QueryView>
      <BlockedDialog open={blocking !== null} onCancel={() => { setBlocking(null); setDraft(null); }} onSubmit={(reason) => { const move = blocking!; setBlocking(null); void save(move, reason); }} />
      <TaskDialog projectId={project.id} status={adding ?? undefined} open={adding !== null} onOpenChange={() => setAdding(null)} />
    </>
  );
}
