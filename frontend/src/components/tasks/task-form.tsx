import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api } from '@/api/client';
import { FormError } from '@/components/common/form-error';
import { useProjectMembers } from '@/components/common/person-select';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/fields';
import { useOrg } from '@/context/session';
import { TASK_KEYS, useAction } from '@/hooks/use-action';
import type { Label, Sprint, TaskDetail, TaskStatus } from '@/types';
import { cn } from '@/utils/cn';
import { applyServerError } from '@/utils/form';
import { inputDay, label, PRIORITIES } from '@/utils/format';

const hours = z.string().refine((value) => value === '' || (Number(value) >= 0 && Number(value) <= 10_000), 'Enter a number of hours.');
const schema = z
  .object({
    title: z.string().trim().min(2, 'Enter a title.').max(200), description: z.string().max(20_000), priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']), assigneeId: z.string(),
    startDate: z.string(), dueDate: z.string(), estimatedHours: hours, sprintId: z.string(), labelIds: z.array(z.string()),
  })
  .refine((value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate, { path: ['dueDate'], error: 'The due date must be on or after the start date.' });

export const useLabels = () => {
  const org = useOrg();
  return useQuery({ queryKey: ['labels', org.id], queryFn: () => api.get<Label[]>('/labels'), staleTime: 5 * 60_000 });
};

export function LabelChip({ label: item, className }: { label: Label; className?: string }) {
  return <span className={cn('inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs', className)}><span aria-hidden className="size-2 rounded-full" style={{ background: item.color }} />{item.name}</span>;
}

/** One dialog for creating and editing, so both always offer the same fields. */
export function TaskDialog({ projectId, task, status, open, onOpenChange }: { projectId: string; task?: TaskDetail; status?: TaskStatus; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={task ? `Edit ${task.ref}` : 'New task'} wide>
      <TaskForm projectId={projectId} task={task} status={status} onDone={() => onOpenChange(false)} />
    </Dialog>
  );
}

function TaskForm({ projectId, task, status, onDone }: { projectId: string; task?: TaskDetail; status?: TaskStatus; onDone: () => void }) {
  const members = useProjectMembers(projectId);
  const labels = useLabels();
  const sprints = useQuery({ queryKey: ['sprints', projectId], queryFn: () => api.get<Sprint[]>('/sprints', { projectId }), enabled: !task });
  const { register, handleSubmit, setError, watch, setValue, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title ?? '', description: task?.description ?? '', priority: task?.priority ?? 'MEDIUM', assigneeId: task?.assignee?.id ?? '', startDate: inputDay(task?.startDate), dueDate: inputDay(task?.dueDate),
      estimatedHours: task?.estimatedHours?.toString() ?? '', sprintId: '', labelIds: task?.labels.map(({ id }) => id) ?? [],
    },
  });
  const save = useAction((body: object) => (task ? api.patch(`/tasks/${task.id}`, body) : api.post('/tasks', { ...body, projectId, status })), { refresh: TASK_KEYS, success: task ? 'Task saved' : 'Task created', toastError: false, onSuccess: onDone });
  const submit = handleSubmit(({ sprintId, ...values }) =>
    save.mutateAsync({ ...values, assigneeId: values.assigneeId || null, startDate: values.startDate || null, dueDate: values.dueDate || null, estimatedHours: values.estimatedHours === '' ? null : Number(values.estimatedHours), ...(task ? {} : { sprintId: sprintId || null }) })
      .catch((error) => applyServerError(error, setError, ['title', 'dueDate'])),
  );
  const chosen = watch('labelIds');
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <FormError message={errors.root?.message} />
      <Field label="Title" error={errors.title?.message}>{(props) => <Input autoFocus {...props} {...register('title')} />}</Field>
      <Field label="Description">{(props) => <Textarea rows={4} {...props} {...register('description')} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Assignee">{(props) => <Select {...props} {...register('assigneeId')} key={members.data ? 'ready' : 'loading'}><option value="">Unassigned</option>{members.data?.filter((member) => member.role !== 'VIEWER').map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}</Select>}</Field>
        <Field label="Priority">{(props) => <Select {...props} {...register('priority')}>{PRIORITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>}</Field>
        <Field label="Start date">{(props) => <Input type="date" {...props} {...register('startDate')} />}</Field>
        <Field label="Due date" error={errors.dueDate?.message}>{(props) => <Input type="date" {...props} {...register('dueDate')} />}</Field>
        <Field label="Estimated hours" error={errors.estimatedHours?.message}>{(props) => <Input type="number" min={0} step={0.5} {...props} {...register('estimatedHours')} />}</Field>
        {!task && <Field label="Sprint">{(props) => <Select {...props} {...register('sprintId')}><option value="">Backlog</option>{sprints.data?.filter((sprint) => sprint.status !== 'COMPLETED').map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}</Select>}</Field>}
      </div>
      {Boolean(labels.data?.length) && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Labels</legend>
          <div className="flex flex-wrap gap-1.5">
            {labels.data?.map((item) => {
              const selected = chosen.includes(item.id);
              return <button key={item.id} type="button" aria-pressed={selected} onClick={() => setValue('labelIds', selected ? chosen.filter((id) => id !== item.id) : [...chosen, item.id])} className="rounded-md"><LabelChip label={item} className={selected ? 'border-brand bg-brand-soft' : ''} /></button>;
            })}
          </div>
        </fieldset>
      )}
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onDone}>Cancel</Button><Button type="submit" loading={isSubmitting}>{task ? 'Save changes' : 'Create task'}</Button></div>
    </form>
  );
}
