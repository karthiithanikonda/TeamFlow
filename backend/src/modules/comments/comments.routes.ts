import { z } from 'zod';
import { apiModule, idParam } from '../../utils/http.js';
import * as comments from './comments.service.js';

export const commentsModule = apiModule('/comments', 'Tasks');
commentsModule.patch(
  '/:id',
  { access: 'org', permission: 'The author', params: idParam, body: z.object({ body: z.string().trim().min(1).max(5000) }), summary: 'Edit a comment' },
  ({ ctx, params, body }) => comments.editComment(ctx, params.id, body.body),
);
commentsModule.delete('/:id', { access: 'org', permission: 'The author, project manager', params: idParam, summary: 'Delete a comment' }, ({ ctx, params }) =>
  comments.deleteComment(ctx, params.id),
);
