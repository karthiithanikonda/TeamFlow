import { db } from '../../config/db.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { requireOrgPermission, requireProject, visibleProjects } from '../../services/access.js';
import { audit } from '../../services/audit.js';
import { notify } from '../../services/notifications.js';
import { orgCan, projectCan } from '../../services/permissions.js';
import { emitTo, rooms } from '../../services/realtime.js';
import { discardStored, storeUpload } from '../../services/uploads.js';
import type { OrgContext } from '../../types/context.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';

const EDIT_WINDOW_MINUTES = 60;
const attachmentSelect = { id: true, fileName: true, mimeType: true, sizeBytes: true } as const;
const messageInclude = { sender: { select: personSelect }, attachments: { select: attachmentSelect } } satisfies Prisma.MessageInclude;
type MessageRow = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

const toMessage = (message: MessageRow) => ({
  id: message.id,
  conversationId: message.conversationId,
  sender: toPerson(message.sender),
  body: message.deletedAt ? '' : message.body,
  deleted: Boolean(message.deletedAt),
  editedAt: message.editedAt,
  createdAt: message.createdAt,
  attachments: message.deletedAt ? [] : message.attachments,
});

/**
 * The one gate for every conversation: REST calls, uploads and Socket.IO rooms all pass through it.
 * Direct chats are open to their two members, project chats to everyone who can see the project.
 */
export async function requireConversation(ctx: OrgContext, conversationId: string) {
  const conversation = await db.conversation.findFirst({ where: { id: conversationId, organizationId: ctx.orgId }, include: { members: { select: { userId: true } } } });
  if (!conversation) throw notFound('Conversation');
  if (conversation.projectId) {
    const { role } = await requireProject(ctx, conversation.projectId).catch(() => {
      throw notFound('Conversation');
    });
    return { conversation, canSend: projectCan(role, 'message.send'), canModerate: projectCan(role, 'comment.moderate') };
  }
  if (!conversation.members.some(({ userId }) => userId === ctx.user.id)) throw notFound('Conversation');
  return { conversation, canSend: orgCan(ctx.orgRole, 'messages.direct'), canModerate: false };
}

export async function listConversations(ctx: OrgContext) {
  const conversations = await db.conversation.findMany({
    where: {
      organizationId: ctx.orgId,
      OR: [{ type: 'DIRECT', members: { some: { userId: ctx.user.id } } }, { type: 'PROJECT', project: { ...visibleProjects(ctx), status: { not: 'ARCHIVED' } } }],
    },
    include: {
      project: { select: { id: true, name: true, key: true } },
      members: { include: { user: { select: personSelect } } },
      messages: { orderBy: { createdAt: 'desc' }, take: 1, include: messageInclude },
    },
    orderBy: { lastMessageAt: 'desc' },
    take: 200,
  });
  const unread = await unreadCounts(ctx, conversations.map(({ id }) => id));
  return conversations.map((conversation) => {
    const other = conversation.members.find(({ userId }) => userId !== ctx.user.id)?.user ?? null;
    return {
      id: conversation.id,
      type: conversation.type,
      title: conversation.project?.name ?? other?.name ?? 'Former member',
      project: conversation.project,
      person: conversation.type === 'DIRECT' ? toPerson(other) : null,
      lastMessage: conversation.messages[0] ? toMessage(conversation.messages[0]) : null,
      lastMessageAt: conversation.lastMessageAt,
      unreadCount: unread.get(conversation.id) ?? 0,
    };
  });
}

async function unreadCounts(ctx: OrgContext, conversationIds: string[]) {
  if (conversationIds.length === 0) return new Map<string, number>();
  // Someone who never opened a project chat has no read position yet. Their count starts when they joined the project.
  const rows = await db.$queryRaw<{ conversationId: string; count: number }[]>`
    SELECT m."conversationId", COUNT(*)::int AS count
    FROM "Message" m
    JOIN "Conversation" c ON c.id = m."conversationId"
    LEFT JOIN "ConversationMember" cm ON cm."conversationId" = c.id AND cm."userId" = ${ctx.user.id}::uuid
    LEFT JOIN "ProjectMember" pm ON pm."projectId" = c."projectId" AND pm."userId" = ${ctx.user.id}::uuid
    WHERE m."conversationId" = ANY(${conversationIds}::uuid[])
      AND m."senderId" IS DISTINCT FROM ${ctx.user.id}::uuid
      AND m."deletedAt" IS NULL
      AND m."createdAt" > COALESCE(cm."lastReadAt", pm."joinedAt", now())
    GROUP BY m."conversationId"`;
  return new Map(rows.map((row) => [row.conversationId, row.count]));
}

export async function openDirect(ctx: OrgContext, userId: string) {
  requireOrgPermission(ctx, 'messages.direct');
  if (userId === ctx.user.id) throw badRequest('Choose another person to message.', 'SELF_MESSAGE');
  const other = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } } });
  if (!other) throw notFound('Person');
  const directKey = [ctx.user.id, userId].sort().join(':');
  const conversation = await db.conversation.upsert({
    where: { organizationId_directKey: { organizationId: ctx.orgId, directKey } },
    create: { organizationId: ctx.orgId, type: 'DIRECT', directKey, members: { create: [{ userId: ctx.user.id }, { userId }] } },
    update: {},
  });
  return { id: conversation.id };
}

/** History in pages, newest page first. `before` is the id of the oldest message already shown. */
export async function listMessages(ctx: OrgContext, conversationId: string, options: { before?: string; limit: number }) {
  const { canSend, canModerate } = await requireConversation(ctx, conversationId);
  const [messages, readers] = await Promise.all([
    db.message.findMany({
      where: { conversationId, ...(options.before ? { id: { lt: options.before } } : {}) },
      include: messageInclude,
      // Ids are UUIDv7, which sort by creation time.
      orderBy: { id: 'desc' },
      take: options.limit + 1,
    }),
    db.conversationMember.findMany({ where: { conversationId, userId: { not: ctx.user.id } }, select: { userId: true, lastReadAt: true, user: { select: { name: true } } } }),
  ]);
  return {
    messages: messages.slice(0, options.limit).reverse().map(toMessage),
    hasMore: messages.length > options.limit,
    readBy: readers.map(({ userId, lastReadAt, user }) => ({ userId, name: user.name, lastReadAt })),
    canSend,
    canModerate,
  };
}

async function audienceOf(ctx: OrgContext, conversation: { id: string; projectId: string | null; members: { userId: string }[] }) {
  if (!conversation.projectId) {
    // Only people who still belong to the organization hear about new messages.
    const members = await db.organizationMember.findMany({
      where: { organizationId: ctx.orgId, userId: { in: conversation.members.map(({ userId }) => userId) } },
      select: { userId: true },
    });
    return members.map(({ userId }) => userId);
  }
  const members = await db.projectMember.findMany({ where: { projectId: conversation.projectId }, select: { userId: true } });
  return members.map(({ userId }) => userId);
}

export async function sendMessage(ctx: OrgContext, conversationId: string, input: { body: string; file?: Express.Multer.File }) {
  const { conversation, canSend } = await requireConversation(ctx, conversationId);
  if (!canSend) throw forbidden('You can read this conversation but not write in it.');
  if (!input.body && !input.file) throw badRequest('Write a message or attach a file.', 'EMPTY_MESSAGE');
  const stored = input.file ? await storeUpload(input.file, 'files') : null;

  const message = await db.$transaction(async (tx) => {
    const created = await tx.message.create({
      data: {
        conversationId,
        senderId: ctx.user.id,
        body: input.body,
        attachments: stored ? { create: { ...stored, organizationId: ctx.orgId, conversationId, uploadedById: ctx.user.id } } : undefined,
      },
      include: messageInclude,
    });
    await tx.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: created.createdAt } });
    await tx.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId: ctx.user.id } },
      create: { conversationId, userId: ctx.user.id, lastReadAt: created.createdAt },
      update: { lastReadAt: created.createdAt },
    });
    return created;
  });

  const audience = await audienceOf(ctx, conversation);
  const payload = toMessage(message);
  // The conversation room holds people who have it open. Member rooms update unread badges everywhere else.
  emitTo([rooms.conversation(conversationId), ...audience.map((userId) => rooms.member(ctx.orgId, userId))], 'message:new', payload);
  const project = conversation.projectId ? await db.project.findUnique({ where: { id: conversation.projectId }, select: { name: true } }) : null;
  // One notification per conversation and quarter of an hour, so a lively chat does not flood anyone.
  const quarter = Math.floor(Date.now() / 900_000);
  await notify({
    userIds: audience,
    actorId: ctx.user.id,
    organizationId: ctx.orgId,
    type: 'CHAT_MESSAGE',
    title: project ? `New messages in ${project.name}` : `New message from ${ctx.user.name}`,
    body: input.body || `Sent a file: ${stored?.fileName}`,
    link: `/messages/${conversationId}`,
    dedupeKey: `chat:${conversationId}:${quarter}`,
  });
  return payload;
}

async function findMessage(ctx: OrgContext, messageId: string) {
  const message = await db.message.findFirst({ where: { id: messageId, deletedAt: null, conversation: { organizationId: ctx.orgId } }, include: { attachments: { select: { storageKey: true } } } });
  if (!message) throw notFound('Message');
  return { message, ...(await requireConversation(ctx, message.conversationId)) };
}

export async function editMessage(ctx: OrgContext, messageId: string, body: string) {
  const { message, canSend } = await findMessage(ctx, messageId);
  if (message.senderId !== ctx.user.id || !canSend) throw forbidden('You can only edit your own messages.');
  if (Date.now() - message.createdAt.getTime() > EDIT_WINDOW_MINUTES * 60_000) throw forbidden('Messages can be edited for one hour.', 'EDIT_WINDOW_OVER');
  const updated = toMessage(await db.message.update({ where: { id: messageId }, data: { body, editedAt: new Date() }, include: messageInclude }));
  emitTo(rooms.conversation(message.conversationId), 'message:updated', updated);
  return updated;
}

/** The row stays as "message deleted" so the conversation still reads in order. Text and files are erased. */
export async function deleteMessage(ctx: OrgContext, messageId: string) {
  const { message, conversation, canModerate } = await findMessage(ctx, messageId);
  if (message.senderId !== ctx.user.id && !canModerate) throw forbidden('You can only delete your own messages.');
  const updated = await db.$transaction(async (tx) => {
    await tx.attachment.deleteMany({ where: { messageId } });
    if (message.senderId !== ctx.user.id) {
      await audit({ organizationId: ctx.orgId, projectId: conversation.projectId, actorId: ctx.user.id, action: 'message.removed_by_manager', entityType: 'Message', entityId: messageId }, tx);
    }
    return tx.message.update({ where: { id: messageId }, data: { body: '', deletedAt: new Date() }, include: messageInclude });
  });
  await discardStored(message.attachments.map(({ storageKey }) => storageKey));
  emitTo(rooms.conversation(message.conversationId), 'message:updated', toMessage(updated));
}

export async function markRead(ctx: OrgContext, conversationId: string) {
  await requireConversation(ctx, conversationId);
  const lastReadAt = new Date();
  await db.$transaction([
    db.conversationMember.upsert({
      where: { conversationId_userId: { conversationId, userId: ctx.user.id } },
      create: { conversationId, userId: ctx.user.id, lastReadAt },
      update: { lastReadAt },
    }),
    db.notification.updateMany({ where: { userId: ctx.user.id, type: 'CHAT_MESSAGE', readAt: null, link: `/messages/${conversationId}` }, data: { readAt: lastReadAt } }),
  ]);
  emitTo(rooms.conversation(conversationId), 'message:read', { conversationId, userId: ctx.user.id, name: ctx.user.name, lastReadAt });
}
