import { z } from 'zod';
import { aiLimiter } from '../../middleware/rate-limit.js';
import { apiModule, idParam } from '../../utils/http.js';
import * as ai from './ai.service.js';

export const aiModule = apiModule('/ai', 'Assistant');
const permission = 'Project members except viewers';
const use = [aiLimiter];

aiModule.get('/status', { access: 'user', summary: 'Whether an AI provider is configured' }, async () => ({ configured: ai.aiConfigured() }));
aiModule.post('/projects/:id/summary', { access: 'org', permission, use, params: idParam, summary: 'Project status report' }, ({ ctx, params }) => ai.summarizeProject(ctx, params.id));
aiModule.post(
  '/projects/:id/ask',
  { access: 'org', permission, use, params: idParam, body: z.object({ question: z.string().trim().min(3).max(500) }), summary: 'Ask about a project' },
  ({ ctx, params, body }) => ai.askProject(ctx, params.id, body.question),
);
aiModule.post('/tasks/:id/summary', { access: 'org', permission, use, params: idParam, summary: 'Summarize a task discussion' }, ({ ctx, params }) => ai.summarizeDiscussion(ctx, params.id));
aiModule.post('/tasks/:id/breakdown', { access: 'org', permission, use, params: idParam, summary: 'Suggest subtasks. Nothing is saved' }, ({ ctx, params }) => ai.suggestBreakdown(ctx, params.id));
