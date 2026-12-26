import { z } from 'zod';
import { db } from '../../config/db.js';
import { flag } from '../../utils/fields.js';
import { apiModule, idParam } from '../../utils/http.js';
import { pageArgs, pageQuery, pageResult } from '../../utils/pagination.js';

export const notificationsModule = apiModule('/notifications', 'Notifications');

const select = { id: true, organizationId: true, type: true, title: true, body: true, link: true, readAt: true, createdAt: true } as const;

/** Notifications from an organization the person has left, or that is suspended, are not shown. */
const mine = (userId: string) => ({
  userId,
  OR: [{ organizationId: null }, { organization: { status: 'ACTIVE' as const, members: { some: { userId } } } }],
});

notificationsModule.get('/', { access: 'user', query: pageQuery.extend({ unread: flag.optional() }), summary: 'My notifications' }, async ({ ctx, query }) => {
  const where = { ...mine(ctx.user.id), readAt: query.unread ? null : undefined };
  const [items, total] = await db.$transaction([
    db.notification.findMany({ where, select, orderBy: { createdAt: 'desc' }, ...pageArgs(query) }),
    db.notification.count({ where }),
  ]);
  return pageResult(items, total, query);
});
notificationsModule.get('/unread-count', { access: 'user', summary: 'Number of unread notifications' }, async ({ ctx }) => ({
  count: await db.notification.count({ where: { ...mine(ctx.user.id), readAt: null } }),
}));
notificationsModule.post('/read-all', { access: 'user', summary: 'Mark all as read' }, async ({ ctx }) => {
  const { count } = await db.notification.updateMany({ where: { userId: ctx.user.id, readAt: null }, data: { readAt: new Date() } });
  return { count };
});
notificationsModule.post('/:id/read', { access: 'user', params: idParam, summary: 'Mark one as read' }, async ({ ctx, params }) => {
  await db.notification.updateMany({ where: { id: params.id, userId: ctx.user.id, readAt: null }, data: { readAt: new Date() } });
});
notificationsModule.patch('/:id', { access: 'user', params: idParam, body: z.object({ read: z.boolean() }), summary: 'Mark one as read or unread' }, async ({ ctx, params, body }) => {
  await db.notification.updateMany({ where: { id: params.id, userId: ctx.user.id }, data: { readAt: body.read ? new Date() : null } });
});
