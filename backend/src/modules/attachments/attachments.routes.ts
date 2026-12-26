import { z } from 'zod';
import { uploadLimiter } from '../../middleware/rate-limit.js';
import { sendStored, singleFile } from '../../services/uploads.js';
import { flag, searchField } from '../../utils/fields.js';
import { apiModule, idParam, RESPONSE_SENT } from '../../utils/http.js';
import { pageQuery } from '../../utils/pagination.js';
import * as attachments from './attachments.service.js';

export const attachmentsModule = apiModule('/attachments', 'Files');

attachmentsModule.get(
  '/',
  { access: 'org', permission: 'Files of the projects I can see', query: pageQuery.extend({ projectId: z.uuid().optional(), taskId: z.uuid().optional(), search: searchField }), summary: 'List files' },
  ({ ctx, query }) => attachments.listAttachments(ctx, query),
);
attachmentsModule.post(
  '/',
  { access: 'org', permission: 'Project members except viewers', status: 201, query: z.object({ projectId: z.uuid() }), use: [uploadLimiter, singleFile('file')], fileField: 'file', summary: 'Upload a project document' },
  ({ ctx, query, req }) => attachments.uploadToProject(ctx, query.projectId, req.file),
);
attachmentsModule.get(
  '/:id/download',
  {
    access: 'org',
    permission: 'People who can see the project or conversation',
    params: idParam,
    query: z.object({ inline: flag.optional(), organizationId: z.uuid().optional() }),
    summary: 'Download or preview a file. The organization may be given as ?organizationId=',
    produces: 'application/octet-stream',
  },
  async ({ ctx, params, query, res }) => {
    const { file } = await attachments.requireAttachment(ctx, params.id);
    await sendStored(res, file, query.inline ?? false);
    return RESPONSE_SENT;
  },
);
attachmentsModule.delete('/:id', { access: 'org', permission: 'The uploader, project manager', params: idParam, summary: 'Delete a file' }, ({ ctx, params }) =>
  attachments.deleteAttachment(ctx, params.id),
);
