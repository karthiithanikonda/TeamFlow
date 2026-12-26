import { db } from '../config/db.js';
import { notify } from '../services/notifications.js';
import { addDays, daysUntil, isoDay, startOfDay } from '../utils/dates.js';

const PAGE = 200;

/**
 * Finds open tasks that are due soon or late and notifies the people responsible.
 * It runs every hour. The dedupe key holds the due date, so each deadline is announced once,
 * and again only if the date changes.
 */
export async function runDeadlineScan(now = new Date()) {
  const today = startOfDay(now);
  const organizations = await db.organization.findMany({ where: { status: 'ACTIVE' }, select: { id: true, deadlineWarningDays: true } });
  for (const org of organizations) {
    let cursor: string | undefined;
    for (;;) {
      const tasks = await db.task.findMany({
        where: {
          organizationId: org.id,
          status: { not: 'DONE' },
          assigneeId: { not: null },
          dueDate: { gte: addDays(today, -30), lte: addDays(today, org.deadlineWarningDays) },
          project: { status: { in: ['PLANNING', 'ACTIVE'] } },
        },
        include: { project: { select: { key: true, managerId: true } } },
        orderBy: { id: 'asc' },
        take: PAGE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      for (const task of tasks) {
        const days = daysUntil(task.dueDate!, now);
        const overdue = days < 0;
        const ref = `${task.project.key}-${task.number}`;
        const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
        await notify({
          userIds: overdue ? [task.assigneeId, task.project.managerId] : [task.assigneeId],
          organizationId: org.id,
          type: overdue ? 'TASK_OVERDUE' : 'DEADLINE_APPROACHING',
          title: overdue ? `${ref} is overdue` : `${ref} is due ${when}`,
          body: task.title,
          link: `/tasks/${task.id}`,
          dedupeKey: `${overdue ? 'overdue' : 'due-soon'}:${task.id}:${isoDay(task.dueDate!)}`,
        });
      }
      if (tasks.length < PAGE) break;
      cursor = tasks.at(-1)!.id;
    }
  }
}
