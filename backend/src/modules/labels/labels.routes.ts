import { z } from 'zod';
import { db } from '../../config/db.js';
import { requireOrgPermission } from '../../services/access.js';
import { notFound } from '../../utils/errors.js';
import { apiModule, idParam } from '../../utils/http.js';

export const labelsModule = apiModule('/labels', 'Labels');
const permission = 'Owner, admin, project manager, team leader';
const body = z.object({ name: z.string().trim().min(1).max(30), color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Choose a color.') });

labelsModule.get('/', { access: 'org', summary: 'Labels of the workspace' }, ({ ctx }) =>
  db.label.findMany({ where: { organizationId: ctx.orgId }, orderBy: { name: 'asc' }, select: { id: true, name: true, color: true } }),
);
labelsModule.post('/', { access: 'org', permission, status: 201, body, summary: 'Create a label' }, ({ ctx, body }) => {
  requireOrgPermission(ctx, 'labels.manage');
  return db.label.create({ data: { ...body, organizationId: ctx.orgId }, select: { id: true, name: true, color: true } });
});
labelsModule.patch('/:id', { access: 'org', permission, params: idParam, body: body.partial(), summary: 'Edit a label' }, async ({ ctx, params, body }) => {
  requireOrgPermission(ctx, 'labels.manage');
  const { count } = await db.label.updateMany({ where: { id: params.id, organizationId: ctx.orgId }, data: body });
  if (count === 0) throw notFound('Label');
});
labelsModule.delete('/:id', { access: 'org', permission, params: idParam, summary: 'Delete a label' }, async ({ ctx, params }) => {
  requireOrgPermission(ctx, 'labels.manage');
  const { count } = await db.label.deleteMany({ where: { id: params.id, organizationId: ctx.orgId } });
  if (count === 0) throw notFound('Label');
});
