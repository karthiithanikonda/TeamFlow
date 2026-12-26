import { z } from 'zod';
import { db } from '../../config/db.js';
import { NotificationType } from '../../generated/prisma/enums.js';
import { uploadLimiter } from '../../middleware/rate-limit.js';
import { emailByDefault } from '../../services/notifications.js';
import { discardStored, sendStored, singleFile, storeUpload } from '../../services/uploads.js';
import { notFound } from '../../utils/errors.js';
import { apiModule, idParam, RESPONSE_SENT } from '../../utils/http.js';

export const usersModule = apiModule('/users', 'Users');

const optionalLine = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);

usersModule.patch(
  '/me',
  {
    access: 'user',
    summary: 'Update my profile',
    body: z.object({
      name: z.string().trim().min(2).max(80).optional(),
      jobTitle: optionalLine(80).optional(),
      phone: optionalLine(30).optional(),
      bio: optionalLine(500).optional(),
    }),
  },
  ({ ctx, body }) =>
    db.user.update({ where: { id: ctx.user.id }, data: body, select: { id: true, name: true, jobTitle: true, phone: true, bio: true } }),
);

usersModule.put(
  '/me/avatar',
  { access: 'user', summary: 'Upload my profile picture', use: [uploadLimiter, singleFile('file')], fileField: 'file' },
  async ({ ctx, req }) => {
    const { avatarKey } = await db.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { avatarKey: true } });
    const stored = await storeUpload(req.file, 'avatars');
    await db.user.update({ where: { id: ctx.user.id }, data: { avatarKey: stored.storageKey } });
    await discardStored([avatarKey]);
  },
);

usersModule.delete('/me/avatar', { access: 'user', summary: 'Remove my profile picture' }, async ({ ctx }) => {
  const { avatarKey } = await db.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { avatarKey: true } });
  await db.user.update({ where: { id: ctx.user.id }, data: { avatarKey: null } });
  await discardStored([avatarKey]);
});

usersModule.get(
  '/:id/avatar',
  { access: 'user', permission: 'People who share an organization', params: idParam, summary: 'Profile picture', produces: 'image/*' },
  async ({ ctx, params, res }) => {
    const user = await db.user.findFirst({
      where: {
        id: params.id,
        OR: [{ id: ctx.user.id }, { memberships: { some: { organization: { members: { some: { userId: ctx.user.id } } } } } }],
      },
      select: { avatarKey: true },
    });
    if (!user?.avatarKey) throw notFound('Picture');
    await sendStored(res, { storageKey: user.avatarKey, fileName: 'avatar', mimeType: 'image/png' }, true);
    return RESPONSE_SENT;
  },
);

usersModule.get('/me/notification-preferences', { access: 'user', summary: 'My notification preferences' }, async ({ ctx }) => {
  const saved = await db.notificationPreference.findMany({ where: { userId: ctx.user.id } });
  return Object.values(NotificationType).map((type) => {
    const row = saved.find((preference) => preference.type === type);
    return { type, inApp: row?.inApp ?? true, email: row?.email ?? emailByDefault(type) };
  });
});

usersModule.put(
  '/me/notification-preferences',
  {
    access: 'user',
    summary: 'Change one notification preference',
    body: z.object({ type: z.enum(NotificationType), inApp: z.boolean(), email: z.boolean() }),
  },
  ({ ctx, body }) =>
    db.notificationPreference.upsert({
      where: { userId_type: { userId: ctx.user.id, type: body.type } },
      create: { userId: ctx.user.id, ...body },
      update: { inApp: body.inApp, email: body.email },
    }),
);
