import { z } from 'zod';
import { authLimiter } from '../../middleware/rate-limit.js';
import { apiModule } from '../../utils/http.js';
import * as invitations from './invitations.service.js';

export const invitationsModule = apiModule('/invitations', 'Invitations');
const body = z.object({ token: z.string().min(20).max(200) });

invitationsModule.post('/preview', { access: 'public', use: [authLimiter], body, summary: 'Show what an invitation is for' }, ({ body }) =>
  invitations.preview(body.token),
);
invitationsModule.post(
  '/accept',
  { access: 'user', permission: 'The invited email address', body, summary: 'Join the organization' },
  ({ ctx, body }) => invitations.accept(ctx, body.token),
);
