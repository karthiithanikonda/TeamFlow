import { z } from 'zod';
import { dayField } from '../../utils/fields.js';
import { apiModule } from '../../utils/http.js';
import { pageQuery } from '../../utils/pagination.js';
import { listActivity } from './audit.service.js';

export const activityModule = apiModule('/activity', 'Activity history');
activityModule.get(
  '/',
  {
    access: 'org',
    permission: 'Owners and admins see everything, others the projects they belong to',
    summary: 'Activity history',
    query: pageQuery.extend({
      projectId: z.uuid().optional(),
      actorId: z.uuid().optional(),
      entityType: z.enum(['Organization', 'Member', 'Invitation', 'Team', 'Project', 'Task', 'Sprint', 'Message']).optional(),
      from: dayField,
      to: dayField,
    }),
  },
  ({ ctx, query }) => listActivity(ctx, query),
);
