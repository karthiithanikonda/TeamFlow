import { db } from '../../config/db.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { requireProject, requireTask, visibleProjects } from '../../services/access.js';
import { audit } from '../../services/audit.js';
import { projectCan } from '../../services/permissions.js';
import { emitTo, rooms } from '../../services/realtime.js';
import { canPreview, discardStored, storeUpload } from '../../services/uploads.js';
import type { OrgContext } from '../../types/context.js';
import { forbidden, notFound } from '../../utils/errors.js';
import { pageArgs, pageResult, type PageQuery } from '../../utils/pagination.js';
import { requireConversation } from '../messaging/messaging.service.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';

const include = {
  uploadedBy: { select: personSelect },
  project: { select: { id: true, name: true, key: true } },
  task: { select: { id: true, number: true, title: true } },
} satisfies Prisma.AttachmentInclude;
type Row = Prisma.AttachmentGetPayload<{ include: typeof include }>;

export const toAttachment = (file: Row) => ({
  id: file.id,
  fileName: file.fileName,
  mimeType: file.mimeType,
  sizeBytes: file.sizeBytes,
  canPreview: canPreview(file.mimeType),
  createdAt: file.createdAt,
  uploadedBy: toPerson(file.uploadedBy),
  project: file.project,
  task: file.task && file.project ? { id: file.task.id, ref: `${file.project.key}-${file.task.number}`, title: file.task.title } : null,
});

async function save(ctx: OrgContext, target: { projectId: string; taskId?: string }, file: Express.Multer.File | undefined) {
  const stored = await storeUpload(file, 'files');
  try {
    const row = await db.$transaction(async (tx) => {
      const created = await tx.attachment.create({ data: { ...stored, ...target, organizationId: ctx.orgId, uploadedById: ctx.user.id }, include });
      await audit(
        {
          organizationId: ctx.orgId, projectId: target.projectId, actorId: ctx.user.id, action: 'file.uploaded', entityType: target.taskId ? 'Task' : 'Project',
          entityId: target.taskId ?? target.projectId, entityLabel: created.fileName, after: { fileName: created.fileName, sizeBytes: created.sizeBytes },
        },
        tx,
      );
      return created;
    });
    emitTo(rooms.project(target.projectId), target.taskId ? 'task:changed' : 'project:changed', target);
    return toAttachment(row);
  } catch (error) {
    await discardStored([stored.storageKey]);
    throw error;
  }
}

export async function uploadToTask(ctx: OrgContext, taskId: string, file: Express.Multer.File | undefined) {
  const { task } = await requireTask(ctx, taskId, 'file.upload');
  return save(ctx, { projectId: task.projectId, taskId }, file);
}

export async function uploadToProject(ctx: OrgContext, projectId: string, file: Express.Multer.File | undefined) {
  await requireProject(ctx, projectId, 'file.upload');
  return save(ctx, { projectId }, file);
}

export async function listAttachments(ctx: OrgContext, filters: PageQuery & { projectId?: string; taskId?: string; search?: string }) {
  if (filters.projectId) await requireProject(ctx, filters.projectId);
  if (filters.taskId) await requireTask(ctx, filters.taskId);
  const where: Prisma.AttachmentWhereInput = {
    organizationId: ctx.orgId,
    projectId: filters.projectId,
    taskId: filters.taskId,
    project: visibleProjects(ctx),
    fileName: filters.search ? { contains: filters.search, mode: 'insensitive' } : undefined,
  };
  const [rows, total] = await db.$transaction([
    db.attachment.findMany({ where, include, orderBy: { createdAt: 'desc' }, ...pageArgs(filters) }),
    db.attachment.count({ where }),
  ]);
  return pageResult(rows.map(toAttachment), total, filters);
}

/** Every download re-checks access to the project or conversation the file belongs to. */
export async function requireAttachment(ctx: OrgContext, id: string) {
  const file = await db.attachment.findFirst({ where: { id, organizationId: ctx.orgId } });
  if (!file) throw notFound('File');
  const hide = () => {
    throw notFound('File');
  };
  if (file.projectId) return { file, canModerate: projectCan((await requireProject(ctx, file.projectId).catch(hide)).role, 'file.moderate') };
  if (file.conversationId) return { file, canModerate: (await requireConversation(ctx, file.conversationId).catch(hide)).canModerate };
  return hide();
}

export async function deleteAttachment(ctx: OrgContext, id: string) {
  const { file, canModerate } = await requireAttachment(ctx, id);
  if (file.uploadedById !== ctx.user.id && !canModerate) throw forbidden('You can only delete files you uploaded.');
  await db.$transaction(async (tx) => {
    await tx.attachment.delete({ where: { id } });
    await audit(
      { organizationId: ctx.orgId, projectId: file.projectId, actorId: ctx.user.id, action: 'file.deleted', entityType: file.taskId ? 'Task' : 'Project', entityId: file.taskId ?? file.projectId ?? undefined, entityLabel: file.fileName },
      tx,
    );
  });
  await discardStored([file.storageKey]);
  if (file.projectId) emitTo(rooms.project(file.projectId), file.taskId ? 'task:changed' : 'project:changed', { projectId: file.projectId, taskId: file.taskId });
}
