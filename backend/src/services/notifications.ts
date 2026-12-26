import { db } from '../config/db.js';
import { env } from '../config/env.js';
import type { NotificationType } from '../generated/prisma/enums.js';
import { enqueue } from '../jobs/queue.js';
import { emitTo, rooms } from './realtime.js';

export interface NotificationInput {
  userIds: (string | null | undefined)[];
  /** The person who caused the event. They are never notified about their own action. */
  actorId?: string;
  organizationId: string | null;
  type: NotificationType;
  title: string;
  body?: string;
  /** Path inside the web app. */
  link?: string;
  /** Same event, same key. The database keeps one notification per person and key. */
  dedupeKey: string;
}

/** Chat is noisy, so it does not send email unless the person asks for it. */
export const emailByDefault = (type: NotificationType) => type !== 'CHAT_MESSAGE' && type !== 'TASK_STATUS';

export async function notify(input: NotificationInput) {
  const userIds = [...new Set(input.userIds.filter((id): id is string => Boolean(id) && id !== input.actorId))];
  if (userIds.length === 0) return;

  const users = await db.user.findMany({
    where: { id: { in: userIds }, status: 'ACTIVE' },
    select: { id: true, email: true, preferences: { where: { type: input.type } } },
  });

  for (const user of users) {
    const preference = user.preferences[0] ?? { inApp: true, email: emailByDefault(input.type) };
    if (!preference.inApp && !preference.email) continue;
    const { count } = await db.notification.createMany({
      data: [
        {
          userId: user.id,
          organizationId: input.organizationId,
          type: input.type,
          title: input.title,
          body: input.body?.slice(0, 300),
          link: input.link,
          dedupeKey: input.dedupeKey,
          // With in-app turned off the row still exists, already read, so the email cannot be sent twice.
          readAt: preference.inApp ? null : new Date(),
        },
      ],
      skipDuplicates: true,
    });
    if (count === 0) continue;
    if (preference.inApp) emitTo(rooms.user(user.id), 'notification:new', { type: input.type, title: input.title, body: input.body, link: input.link });
    if (preference.email) {
      await enqueue('email', {
        to: user.email,
        subject: input.title,
        text: input.body ?? input.title,
        link: input.link ? { label: 'Open in TeamFlow', url: `${env.APP_URL}${input.link}` } : undefined,
      });
    }
  }
}
