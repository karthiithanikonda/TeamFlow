import { z } from 'zod';
import { longText } from '../../utils/fields.js';
import { apiModule, idParam } from '../../utils/http.js';
import * as sprints from './sprints.service.js';

export const sprintsModule = apiModule('/sprints', 'Sprints');

const day = z.iso.date('Enter a valid date.').transform((value) => new Date(`${value}T00:00:00Z`));
const fields = z.object({ name: z.string().trim().min(2, 'Enter a sprint name.').max(80), goal: longText(500), startDate: day, endDate: day });
const permission = 'Project manager';

sprintsModule.get('/', { access: 'org', permission: 'Project members', query: z.object({ projectId: z.uuid() }), summary: 'Sprints of a project' }, ({ ctx, query }) =>
  sprints.listSprints(ctx, query.projectId),
);
sprintsModule.post(
  '/',
  {
    access: 'org',
    permission,
    status: 201,
    summary: 'Plan a sprint',
    body: fields.extend({ projectId: z.uuid() }).refine((value) => value.startDate <= value.endDate, { path: ['endDate'], error: 'The end date must be on or after the start date.' }),
  },
  ({ ctx, body: { projectId, ...input } }) => sprints.createSprint(ctx, projectId, input),
);
sprintsModule.get('/:id/report', { access: 'org', permission: 'Project members', params: idParam, summary: 'Sprint report with burndown' }, ({ ctx, params }) => sprints.sprintReport(ctx, params.id));
sprintsModule.patch('/:id', { access: 'org', permission, params: idParam, body: fields.partial(), summary: 'Edit a sprint' }, ({ ctx, params, body }) => sprints.updateSprint(ctx, params.id, body));
sprintsModule.delete('/:id', { access: 'org', permission, params: idParam, summary: 'Delete a sprint that has not started' }, ({ ctx, params }) => sprints.deleteSprint(ctx, params.id));
sprintsModule.post('/:id/start', { access: 'org', permission, params: idParam, summary: 'Start a sprint' }, ({ ctx, params }) => sprints.startSprint(ctx, params.id));
sprintsModule.post(
  '/:id/complete',
  { access: 'org', permission, params: idParam, body: z.object({ moveToSprintId: z.uuid().nullish() }), summary: 'Complete a sprint and move unfinished tasks' },
  ({ ctx, params, body }) => sprints.completeSprint(ctx, params.id, body.moveToSprintId),
);
sprintsModule.post(
  '/:id/tasks',
  { access: 'org', permission, params: idParam, body: z.object({ taskIds: z.array(z.uuid()).min(1).max(100) }), summary: 'Add tasks to a sprint' },
  ({ ctx, params, body }) => sprints.addTasks(ctx, params.id, body.taskIds),
);
sprintsModule.delete(
  '/:id/tasks/:taskId',
  { access: 'org', permission, params: z.object({ id: z.uuid(), taskId: z.uuid() }), summary: 'Remove a task from a sprint' },
  ({ ctx, params }) => sprints.removeTask(ctx, params.id, params.taskId),
);
