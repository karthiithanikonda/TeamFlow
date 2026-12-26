import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { Project } from '@/types';
import { applyServerError } from '@/utils/form';
import { inputDay, label, PRIORITIES, PROJECT_STATUSES } from '@/utils/format';
import { FormError } from './common/form-error';
import { MemberSelect } from './common/person-select';
import { Button } from './ui/button';
import { Field, Input, Select, Textarea } from './ui/fields';

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter a project name.').max(100),
    key: z.string().trim().toUpperCase().regex(/^([A-Z][A-Z0-9]{1,5})?$/, 'Use 2 to 6 letters or numbers, starting with a letter.'),
    description: z.string().max(5000),
    status: z.enum(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED']),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    managerId: z.string(),
    startDate: z.string(),
    dueDate: z.string(),
  })
  .refine((value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate, { path: ['dueDate'], error: 'The due date must be on or after the start date.' });
export type ProjectValues = z.infer<typeof schema>;

export function ProjectForm({ project, submitLabel, onSubmit }: { project?: Project; submitLabel: string; onSubmit: (body: object) => Promise<unknown> }) {
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: project?.name ?? '', key: project?.key ?? '', description: project?.description ?? '', status: project?.status ?? 'ACTIVE', priority: project?.priority ?? 'MEDIUM',
      managerId: project?.manager?.id ?? '', startDate: inputDay(project?.startDate), dueDate: inputDay(project?.dueDate),
    },
  });
  const submit = handleSubmit((values) =>
    onSubmit({ ...values, key: values.key || undefined, managerId: values.managerId || undefined, startDate: values.startDate || null, dueDate: values.dueDate || null }).catch((error) =>
      applyServerError(error, setError, ['name', 'key', 'dueDate']),
    ),
  );
  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <FormError message={errors.root?.message} />
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <Field label="Name" error={errors.name?.message}>{(props) => <Input {...props} {...register('name')} />}</Field>
        <Field label="Key" error={errors.key?.message} hint="Used in task ids">{(props) => <Input className="uppercase" placeholder="Automatic" {...props} {...register('key')} />}</Field>
      </div>
      <Field label="Description" error={errors.description?.message}>{(props) => <Textarea {...props} {...register('description')} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Status">{(props) => <Select {...props} {...register('status')}>{PROJECT_STATUSES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>}</Field>
        <Field label="Priority">{(props) => <Select {...props} {...register('priority')}>{PRIORITIES.map((value) => <option key={value} value={value}>{label(value)}</option>)}</Select>}</Field>
        <Field label="Start date">{(props) => <Input type="date" {...props} {...register('startDate')} />}</Field>
        <Field label="Due date" error={errors.dueDate?.message}>{(props) => <Input type="date" {...props} {...register('dueDate')} />}</Field>
      </div>
      <Field label="Project manager">{(props) => <MemberSelect empty={project ? 'No manager' : 'Me'} {...props} {...register('managerId')} />}</Field>
      <div className="flex justify-end"><Button type="submit" loading={isSubmitting}>{submitLabel}</Button></div>
    </form>
  );
}
