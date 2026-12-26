import { z } from 'zod';
import { Priority, TaskStatus } from '../../generated/prisma/enums.js';
import { uploadLimiter } from '../../middleware/rate-limit.js';
import { singleFile } from '../../services/uploads.js';
import { dayField, flag, longText, searchField, sortOrder } from '../../utils/fields.js';
import { apiModule, idParam } from '../../utils/http.js';
import { pageQuery } from '../../utils/pagination.js';
import { uploadToTask } from '../attachments/attachments.service.js';
import { entityHistory } from '../audit/audit.service.js';
import * as comments from '../comments/comments.service.js';
import * as tasks from './tasks.service.js';

export const tasksModule = apiModule('/tasks', 'Tasks');

const hours = z.number().min(0).max(10_000);
const fields = z.object({
  title: z.string().trim().min(2, 'Enter a title.').max(200),
  description: longText(20_000),
  priority: z.enum(Priority).optional(),
  assigneeId: z.uuid().nullish(),
  startDate: dayField,
  dueDate: dayField,
  estimatedHours: hours.nullish(),
  actualHours: hours.optional(),
  labelIds: z.array(z.uuid()).max(20).optional(),
});
const subtaskParams = z.object({ id: z.uuid(), subtaskId: z.uuid() });
const statusList = z
  .string()
  .transform((value) => value.split(','))
  .pipe(z.array(z.enum(TaskStatus)))
  .optional();

tasksModule.post(
  '/',
  {
    access: 'org',
    permission: 'Project manager, project lead',
    status: 201,
    summary: 'Create a task',
    body: fields
      .extend({ projectId: z.uuid(), status: z.enum(TaskStatus).optional(), sprintId: z.uuid().nullish() })
      .refine((value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate, { path: ['dueDate'], error: 'The due date must be on or after the start date.' }),
  },
  ({ ctx, body }) => tasks.createTask(ctx, body),
);

tasksModule.get(
  '/',
  {
    access: 'org',
    permission: 'Tasks of the projects I can see',
    summary: 'Search, filter and sort tasks',
    query: pageQuery.extend({
      projectId: z.uuid().optional(),
      sprintId: z.uuid().optional(),
      backlog: flag.optional(),
      search: searchField,
      status: statusList,
      priority: z.enum(Priority).optional(),
      assigneeId: z.union([z.uuid(), z.enum(['me', 'none'])]).optional(),
      labelId: z.uuid().optional(),
      overdue: flag.optional(),
      dueFrom: dayField,
      dueTo: dayField,
      sort: z.enum(['position', 'dueDate', 'priority', 'createdAt', 'updatedAt', 'title']).default('createdAt'),
      order: sortOrder.default('desc'),
    }),
  },
  ({ ctx, query }) => tasks.listTasks(ctx, query),
);

tasksModule.get(
  '/board',
  { access: 'org', permission: 'Project members', summary: 'Kanban board of a project', query: z.object({ projectId: z.uuid(), sprintId: z.uuid().optional(), assigneeId: z.uuid().optional() }) },
  ({ ctx, query }) => tasks.getBoard(ctx, query.projectId, query),
);

tasksModule.get('/:id', { access: 'org', permission: 'Project members', params: idParam, summary: 'Task details' }, ({ ctx, params }) => tasks.getTask(ctx, params.id));

tasksModule.patch(
  '/:id',
  { access: 'org', permission: 'Project manager, project lead. The assignee may log hours', params: idParam, body: fields.partial(), summary: 'Edit or reassign a task' },
  ({ ctx, params, body }) => tasks.updateTask(ctx, params.id, body),
);

tasksModule.patch(
  '/:id/status',
  {
    access: 'org',
    permission: 'Managers and leads: any change. Assignee: everything except Done',
    params: idParam,
    summary: 'Move a task to another column or position',
    body: z.object({ status: z.enum(TaskStatus), beforeTaskId: z.uuid().nullish(), blockedReason: longText(500) }),
  },
  ({ ctx, params, body }) => tasks.moveTask(ctx, params.id, body),
);

tasksModule.delete('/:id', { access: 'org', permission: 'Project manager', params: idParam, summary: 'Delete a task' }, ({ ctx, params }) => tasks.deleteTask(ctx, params.id));

tasksModule.post(
  '/:id/subtasks',
  { access: 'org', permission: 'Managers, leads, assignee', status: 201, params: idParam, body: z.object({ titles: z.array(z.string().trim().min(1).max(200)).min(1).max(30) }), summary: 'Add subtasks' },
  ({ ctx, params, body }) => tasks.addSubtasks(ctx, params.id, body.titles),
);
tasksModule.patch(
  '/:id/subtasks/:subtaskId',
  { access: 'org', permission: 'Managers, leads, assignee', params: subtaskParams, body: z.object({ title: z.string().trim().min(1).max(200).optional(), isDone: z.boolean().optional() }), summary: 'Edit or tick a subtask' },
  ({ ctx, params, body }) => tasks.updateSubtask(ctx, params.id, params.subtaskId, body),
);
tasksModule.delete('/:id/subtasks/:subtaskId', { access: 'org', permission: 'Managers, leads, assignee', params: subtaskParams, summary: 'Delete a subtask' }, ({ ctx, params }) =>
  tasks.deleteSubtask(ctx, params.id, params.subtaskId),
);

tasksModule.get('/:id/comments', { access: 'org', permission: 'Project members', params: idParam, summary: 'Task discussion' }, ({ ctx, params }) => comments.listComments(ctx, params.id));
tasksModule.post(
  '/:id/comments',
  {
    access: 'org',
    permission: 'Project members except viewers',
    status: 201,
    params: idParam,
    body: z.object({ body: z.string().trim().min(1, 'Write a comment.').max(5000), mentionIds: z.array(z.uuid()).max(20).default([]) }),
    summary: 'Add a comment and mention people',
  },
  ({ ctx, params, body }) => comments.addComment(ctx, params.id, body),
);

tasksModule.post(
  '/:id/attachments',
  { access: 'org', permission: 'Project members except viewers', status: 201, params: idParam, use: [uploadLimiter, singleFile('file')], fileField: 'file', summary: 'Attach a file' },
  ({ ctx, params, req }) => uploadToTask(ctx, params.id, req.file),
);

tasksModule.get('/:id/history', { access: 'org', permission: 'Project members', params: idParam, summary: 'Change history of a task' }, ({ ctx, params }) => entityHistory(ctx, params.id));
