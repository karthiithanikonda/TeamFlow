import { z } from 'zod';
import { apiModule, idParam, RESPONSE_SENT } from '../../utils/http.js';
import * as analytics from './analytics.service.js';
import { exportReport } from './export.service.js';

export const analyticsModule = apiModule('/analytics', 'Analytics');
const planners = 'Owner, admin, project manager, team leader';

analyticsModule.get('/dashboard', { access: 'org', summary: 'Main dashboard for the current user' }, ({ ctx }) => analytics.dashboard(ctx));
analyticsModule.get('/organization', { access: 'org', permission: 'Owner, admin', summary: 'Organization dashboard' }, ({ ctx }) => analytics.organizationAnalytics(ctx));
analyticsModule.get('/projects/:id', { access: 'org', permission: 'Project members', params: idParam, summary: 'Project dashboard' }, ({ ctx, params }) => analytics.projectAnalytics(ctx, params.id));
analyticsModule.get('/teams/:id', { access: 'org', permission: planners, params: idParam, summary: 'Team dashboard' }, ({ ctx, params }) => analytics.teamAnalytics(ctx, params.id));
analyticsModule.get('/people/:id', { access: 'org', permission: `The person, ${planners.toLowerCase()}`, params: idParam, summary: 'Employee dashboard' }, ({ ctx, params }) =>
  analytics.personalAnalytics(ctx, params.id),
);
analyticsModule.get(
  '/workload',
  { access: 'org', permission: planners, query: z.object({ teamId: z.uuid().optional(), projectId: z.uuid().optional() }), summary: 'Workload per person' },
  ({ ctx, query }) => analytics.workload(ctx, query),
);
analyticsModule.get('/risks', { access: 'org', query: z.object({ projectId: z.uuid().optional() }), summary: 'Tasks that may miss their deadline, with reasons' }, ({ ctx, query }) =>
  analytics.deadlineRisks(ctx, query),
);
analyticsModule.get(
  '/export',
  {
    access: 'org',
    permission: 'Organization report: owner, admin. Project report: manager, lead, viewer',
    summary: 'Download a report as CSV or PDF',
    produces: 'text/csv or application/pdf',
    query: z
      .object({ scope: z.enum(['organization', 'project']), projectId: z.uuid().optional(), format: z.enum(['csv', 'pdf']).default('csv'), organizationId: z.uuid().optional() })
      .refine((value) => value.scope !== 'project' || value.projectId, { path: ['projectId'], error: 'Choose a project.' }),
  },
  async ({ ctx, query, res }) => {
    await exportReport(ctx, res, query);
    return RESPONSE_SENT;
  },
);
