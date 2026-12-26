import { z } from 'zod';
import { Priority, ProjectRole, ProjectStatus } from '../../generated/prisma/enums.js';
import { dayField, flag, longText, searchField, sortOrder } from '../../utils/fields.js';
import { apiModule, idParam } from '../../utils/http.js';
import { pageQuery } from '../../utils/pagination.js';
import * as projects from './projects.service.js';

export const projectsModule = apiModule('/projects', 'Projects');

const fields = z.object({
  name: z.string().trim().min(2, 'Enter a project name.').max(100),
  key: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9]{1,5}$/, 'Use 2 to 6 letters or numbers, starting with a letter.').optional(),
  description: longText(5000),
  status: z.enum(ProjectStatus).optional(),
  priority: z.enum(Priority).optional(),
  managerId: z.uuid().nullish(),
  startDate: dayField,
  dueDate: dayField,
});
const memberParams = z.object({ id: z.uuid(), userId: z.uuid() });

projectsModule.post(
  '/',
  {
    access: 'org',
    permission: 'Owner, admin, project manager (if the workspace allows it)',
    status: 201,
    summary: 'Create a project',
    body: fields.refine((value) => !value.startDate || !value.dueDate || value.startDate <= value.dueDate, {
      path: ['dueDate'],
      error: 'The due date must be on or after the start date.',
    }),
  },
  ({ ctx, body }) => projects.createProject(ctx, body),
);

projectsModule.get(
  '/',
  {
    access: 'org',
    permission: 'Owners and admins see all projects, others see the projects they belong to',
    summary: 'List projects',
    query: pageQuery.extend({
      search: searchField,
      status: z.enum(ProjectStatus).optional(),
      priority: z.enum(Priority).optional(),
      includeArchived: flag.optional(),
      sort: z.enum(['name', 'dueDate', 'createdAt', 'updatedAt', 'priority']).default('updatedAt'),
      order: sortOrder.default('desc'),
    }),
  },
  ({ ctx, query }) => projects.listProjects(ctx, query),
);

projectsModule.get('/:id', { access: 'org', permission: 'Project members', params: idParam, summary: 'Project details and my permissions' }, ({ ctx, params }) =>
  projects.getProject(ctx, params.id),
);
projectsModule.patch(
  '/:id',
  { access: 'org', permission: 'Project manager', params: idParam, body: fields.partial(), summary: 'Edit, archive or change the status of a project' },
  ({ ctx, params, body }) => projects.updateProject(ctx, params.id, body),
);
projectsModule.delete(
  '/:id',
  { access: 'org', permission: 'Project manager', params: idParam, body: z.object({ confirmName: z.string() }), summary: 'Delete a project and everything in it' },
  ({ ctx, params, body }) => projects.deleteProject(ctx, params.id, body.confirmName),
);
projectsModule.get('/:id/members', { access: 'org', permission: 'Project members', params: idParam, summary: 'Project members' }, ({ ctx, params }) =>
  projects.listMembers(ctx, params.id),
);
projectsModule.put(
  '/:id/members/:userId',
  { access: 'org', permission: 'Project manager', params: memberParams, body: z.object({ role: z.enum(ProjectRole).default('MEMBER') }), summary: 'Add a member or change their role' },
  ({ ctx, params, body }) => projects.setMember(ctx, params.id, params.userId, body.role),
);
projectsModule.delete(
  '/:id/members/:userId',
  { access: 'org', permission: 'Project manager. Everyone may leave', params: memberParams, summary: 'Remove a member' },
  ({ ctx, params }) => projects.removeMember(ctx, params.id, params.userId),
);
