import { z } from 'zod';
import { uploadLimiter } from '../../middleware/rate-limit.js';
import { singleFile } from '../../services/uploads.js';
import { apiModule, idParam } from '../../utils/http.js';
import * as messaging from './messaging.service.js';

export const conversationsModule = apiModule('/conversations', 'Messaging');
export const messagesModule = apiModule('/messages', 'Messaging');

const text = z.string().trim().max(5000);

conversationsModule.get('/', { access: 'org', summary: 'My conversations with unread counts' }, ({ ctx }) => messaging.listConversations(ctx));
conversationsModule.post(
  '/direct',
  { access: 'org', permission: 'Everyone except viewers', body: z.object({ userId: z.uuid() }), summary: 'Open a one-to-one conversation' },
  ({ ctx, body }) => messaging.openDirect(ctx, body.userId),
);
conversationsModule.get(
  '/:id/messages',
  { access: 'org', permission: 'People in the conversation', params: idParam, query: z.object({ before: z.uuid().optional(), limit: z.coerce.number().int().min(1).max(100).default(50) }), summary: 'Message history' },
  ({ ctx, params, query }) => messaging.listMessages(ctx, params.id, query),
);
conversationsModule.post(
  '/:id/messages',
  { access: 'org', permission: 'People in the conversation except viewers', status: 201, params: idParam, body: z.object({ body: text.min(1, 'Write a message.') }), summary: 'Send a message' },
  ({ ctx, params, body }) => messaging.sendMessage(ctx, params.id, body),
);
conversationsModule.post(
  '/:id/files',
  { access: 'org', permission: 'People in the conversation except viewers', status: 201, params: idParam, use: [uploadLimiter, singleFile('file')], fileField: 'file', summary: 'Send a file, with optional text in the field "body"' },
  ({ ctx, params, req }) => messaging.sendMessage(ctx, params.id, { body: text.catch('').parse(req.body?.body), file: req.file }),
);
conversationsModule.post('/:id/read', { access: 'org', permission: 'People in the conversation', params: idParam, summary: 'Mark a conversation as read' }, ({ ctx, params }) =>
  messaging.markRead(ctx, params.id),
);

messagesModule.patch('/:id', { access: 'org', permission: 'The sender, within one hour', params: idParam, body: z.object({ body: text.min(1) }), summary: 'Edit a message' }, ({ ctx, params, body }) =>
  messaging.editMessage(ctx, params.id, body.body),
);
messagesModule.delete('/:id', { access: 'org', permission: 'The sender, project manager', params: idParam, summary: 'Delete a message' }, ({ ctx, params }) => messaging.deleteMessage(ctx, params.id));
