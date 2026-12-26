import { db } from '../../config/db.js';
import { requireTask } from '../../services/access.js';
import { audit } from '../../services/audit.js';
import { notify } from '../../services/notifications.js';
import { projectCan, seesAllProjects } from '../../services/permissions.js';
import { emitTo, rooms } from '../../services/realtime.js';
import type { OrgContext } from '../../types/context.js';
import { forbidden, notFound } from '../../utils/errors.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';

const include = { author: { select: personSelect } } as const;

export async function listComments(ctx: OrgContext, taskId: string) {
  await requireTask(ctx, taskId);
  const comments = await db.comment.findMany({ where: { taskId }, include, orderBy: { createdAt: 'asc' }, take: 500 });
  return comments.map((comment) => ({ ...comment, author: toPerson(comment.author) }));
}

/** Only people who can open the task may be mentioned, so a mention never leaks a title. */
async function mentionable(ctx: OrgContext, projectId: string, userIds: string[]) {
  const members = await db.organizationMember.findMany({
    where: { organizationId: ctx.orgId, userId: { in: userIds } },
    select: { userId: true, role: true, user: { select: { projectMembership: { where: { projectId }, select: { projectId: true } } } } },
  });
  return members.filter((member) => seesAllProjects(member.role) || member.user.projectMembership.length > 0).map((member) => member.userId);
}

export async function addComment(ctx: OrgContext, taskId: string, input: { body: string; mentionIds: string[] }) {
  const { task, ref } = await requireTask(ctx, taskId, 'comment.create');
  const mentions = await mentionable(ctx, task.projectId, input.mentionIds);
  const comment = await db.$transaction(async (tx) => {
    const created = await tx.comment.create({ data: { taskId, authorId: ctx.user.id, body: input.body }, include });
    await audit({ organizationId: ctx.orgId, projectId: task.projectId, actorId: ctx.user.id, action: 'task.commented', entityType: 'Task', entityId: taskId, entityLabel: `${ref} ${task.title}` }, tx);
    return created;
  });
  const base = { actorId: ctx.user.id, organizationId: ctx.orgId, body: input.body, link: `/tasks/${taskId}`, dedupeKey: `comment:${comment.id}` };
  await notify({ ...base, userIds: mentions, type: 'MENTION', title: `${ctx.user.name} mentioned you in ${ref}` });
  await notify({
    ...base,
    userIds: [task.assigneeId, task.createdById].filter((id) => id && !mentions.includes(id)),
    type: 'TASK_COMMENT',
    title: `${ctx.user.name} commented on ${ref}`,
  });
  emitTo(rooms.project(task.projectId), 'task:changed', { projectId: task.projectId, taskId });
  return { ...comment, author: toPerson(comment.author) };
}

async function findComment(ctx: OrgContext, commentId: string) {
  const comment = await db.comment.findFirst({ where: { id: commentId, task: { organizationId: ctx.orgId } } });
  if (!comment) throw notFound('Comment');
  return { comment, ...(await requireTask(ctx, comment.taskId)) };
}

export async function editComment(ctx: OrgContext, commentId: string, body: string) {
  const { comment, task, role } = await findComment(ctx, commentId);
  if (comment.authorId !== ctx.user.id || !projectCan(role, 'comment.create')) throw forbidden('You can only edit your own comments.');
  const updated = await db.comment.update({ where: { id: commentId }, data: { body, editedAt: new Date() }, include });
  emitTo(rooms.project(task.projectId), 'task:changed', { projectId: task.projectId, taskId: task.id });
  return { ...updated, author: toPerson(updated.author) };
}

export async function deleteComment(ctx: OrgContext, commentId: string) {
  const { comment, task, role, ref } = await findComment(ctx, commentId);
  const own = comment.authorId === ctx.user.id && projectCan(role, 'comment.create');
  if (!own && !projectCan(role, 'comment.moderate')) throw forbidden();
  await db.$transaction(async (tx) => {
    await tx.comment.delete({ where: { id: commentId } });
    await audit({ organizationId: ctx.orgId, projectId: task.projectId, actorId: ctx.user.id, action: 'task.comment_deleted', entityType: 'Task', entityId: task.id, entityLabel: `${ref} ${task.title}` }, tx);
  });
  emitTo(rooms.project(task.projectId), 'task:changed', { projectId: task.projectId, taskId: task.id });
}
