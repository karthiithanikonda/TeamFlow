/**
 * Fills an empty development database with a small demo company.
 * It never runs in production and never touches a database that already has the demo company.
 */
import { randomBytes } from 'node:crypto';
import { db } from '../src/config/db.js';
import { isProduction } from '../src/config/env.js';
import type { OrgRole, Priority, ProjectRole, TaskStatus } from '../src/generated/prisma/enums.js';
import { hashPassword } from '../src/utils/crypto.js';
import { addDays, startOfDay } from '../src/utils/dates.js';

/** For local demos only. Change it with DEMO_PASSWORD. */
const PASSWORD = process.env.DEMO_PASSWORD ?? 'TeamFlow-demo-1';
const SLUG = 'abc-technologies-demo';
const today = startOfDay();
const day = (offset: number) => addDays(today, offset);
const at = (offset: number, hour = 10) => new Date(Math.min(day(offset).getTime() + hour * 3_600_000, Date.now() - 60_000));

type TaskSeed = [title: string, status: TaskStatus, assignee: string | null, dueIn: number | null, hours: number | null, extra?: { priority?: Priority; labels?: string[]; sprint?: boolean; doneAgo?: number; blocked?: string; spent?: number; subtasks?: [string, boolean][]; comments?: [string, string][]; description?: string }];

async function main() {
  if (isProduction) throw new Error('The demo data is for development only.');
  if (await db.organization.findUnique({ where: { slug: SLUG } })) {
    console.log('The demo company already exists. Nothing was changed.');
    return;
  }
  const passwordHash = await hashPassword(PASSWORD);
  const person = async (name: string, jobTitle: string, platformRole: 'USER' | 'SUPER_ADMIN' = 'USER') => {
    const email = `${name.split(' ')[0]!.toLowerCase()}@demo.teamflow.local`;
    return db.user.create({ data: { name, email, jobTitle, passwordHash, platformRole, emailVerifiedAt: new Date(), createdAt: at(-90) } });
  };
  const people = {
    asha: await person('Asha Rao', 'Founder'),
    imran: await person('Imran Khan', 'Operations lead'),
    priya: await person('Priya Nair', 'Project manager'),
    rahul: await person('Rahul Verma', 'Frontend lead'),
    meera: await person('Meera Iyer', 'Backend developer'),
    arjun: await person('Arjun Das', 'Frontend developer'),
    sara: await person('Sara Thomas', 'QA engineer'),
    client: await person('Victor Client', 'Client contact'),
  };
  await person('Super Admin', 'Platform administrator', 'SUPER_ADMIN');
  type Key = keyof typeof people;
  const id = (key: string) => people[key as Key].id;

  const roles: [Key, OrgRole][] = [['asha', 'OWNER'], ['imran', 'ADMIN'], ['priya', 'PROJECT_MANAGER'], ['rahul', 'TEAM_LEADER'], ['meera', 'EMPLOYEE'], ['arjun', 'EMPLOYEE'], ['sara', 'EMPLOYEE'], ['client', 'VIEWER']];
  const org = await db.organization.create({
    data: {
      name: 'ABC Technologies', slug: SLUG, description: 'Software company used in the TeamFlow demo', industry: 'Software', createdAt: at(-90),
      members: { create: roles.map(([key, role]) => ({ userId: id(key), role, joinedAt: at(-85), availability: key === 'sara' ? 'BUSY' : 'AVAILABLE' })) },
      teams: {
        create: [
          { name: 'Frontend', description: 'Everything the customer sees', leadId: id('rahul'), members: { create: [{ userId: id('rahul') }, { userId: id('arjun') }] } },
          { name: 'Backend and QA', description: 'APIs, data and testing', leadId: id('priya'), members: { create: [{ userId: id('priya') }, { userId: id('meera') }, { userId: id('sara') }] } },
        ],
      },
      labels: { create: [{ name: 'Bug', color: '#c4302b' }, { name: 'Design', color: '#8b5cf6' }, { name: 'API', color: '#257de0' }, { name: 'Testing', color: '#0f8a6a' }] },
    },
    include: { labels: true },
  });
  const labelId = (name: string) => org.labels.find((label) => label.name === name)!.id;
  await db.activityLog.create({ data: { organizationId: org.id, actorId: id('asha'), action: 'organization.created', entityType: 'Organization', entityId: org.id, entityLabel: org.name, createdAt: at(-90) } });

  async function project(input: { key: string; name: string; description: string; priority: Priority; start: number; due: number; done?: boolean; members: [Key, ProjectRole][]; sprint?: string; tasks: TaskSeed[]; chat: [Key, string][] }) {
    const created = await db.project.create({
      data: {
        organizationId: org.id, key: input.key, name: input.name, description: input.description, priority: input.priority, status: input.done ? 'COMPLETED' : 'ACTIVE',
        ownerId: id('priya'), managerId: id('priya'), startDate: day(input.start), dueDate: day(input.due), completedAt: input.done ? at(input.due) : null, createdAt: at(input.start), taskCounter: input.tasks.length,
        members: { create: input.members.map(([key, role]) => ({ userId: id(key), role })) },
        conversation: { create: { organizationId: org.id, type: 'PROJECT' } },
      },
      include: { conversation: true },
    });
    const log = (actor: string, action: string, entityId: string, entityLabel: string, createdAt: Date, after?: object) =>
      db.activityLog.create({ data: { organizationId: org.id, projectId: created.id, actorId: id(actor), action, entityType: action.split('.')[0] === 'project' ? 'Project' : 'Task', entityId, entityLabel, createdAt, ...(after ? { after } : {}) } });
    await log('priya', 'project.created', created.id, created.name, at(input.start));
    const sprint = input.sprint
      ? await db.sprint.create({ data: { projectId: created.id, name: input.sprint, goal: 'Customers can sign up, log in and see their orders.', status: 'ACTIVE', startDate: day(-7), endDate: day(6), startedAt: at(-7, 4), createdById: id('priya') } })
      : null;
    for (const [index, [title, status, assignee, dueIn, hours, extra = {}]] of input.tasks.entries()) {
      const createdAt = at(Math.max(input.start, -30) + Math.min(index, 5));
      const completedAt = status === 'DONE' ? at(-(extra.doneAgo ?? 2), 9) : null;
      const task = await db.task.create({
        data: {
          organizationId: org.id, projectId: created.id, number: index + 1, title, status, description: extra.description, priority: extra.priority ?? 'MEDIUM', assigneeId: assignee ? id(assignee) : null, createdById: id('priya'),
          startDate: dueIn === null ? null : day(Math.min(dueIn, dueIn - 7)), dueDate: dueIn === null ? null : day(dueIn), estimatedHours: hours, actualHours: extra.spent ?? (status === 'DONE' ? (hours ?? 0) : 0), blockedReason: extra.blocked, position: (index + 1) * 1000, completedAt,
          createdAt: completedAt && completedAt < createdAt ? addDays(completedAt, -5) : createdAt,
          labels: { create: (extra.labels ?? []).map((name) => ({ labelId: labelId(name) })) },
          subtasks: { create: (extra.subtasks ?? []).map(([subtitle, isDone], position) => ({ title: subtitle, isDone, position })) },
          comments: { create: (extra.comments ?? []).map(([author, body], position) => ({ authorId: id(author), body, createdAt: new Date(at(-1, 5).getTime() + position * 900_000) })) },
        },
      });
      const label = `${input.key}-${task.number} ${title}`;
      if (sprint && extra.sprint) await db.sprintTask.create({ data: { sprintId: sprint.id, taskId: task.id, projectId: created.id, addedAt: at(-7, 4) } });
      await log('priya', 'task.created', task.id, label, task.createdAt);
      if (status !== 'TODO') {
        await db.activityLog.create({ data: { organizationId: org.id, projectId: created.id, actorId: id(status === 'DONE' ? 'priya' : (assignee ?? 'priya')), action: 'task.status_changed', entityType: 'Task', entityId: task.id, entityLabel: label, before: { status: status === 'DONE' ? 'IN_REVIEW' : 'TODO' }, after: { status }, createdAt: completedAt ?? at(-1, 6) } });
      }
      if (assignee && status !== 'DONE') {
        await db.notification.create({ data: { userId: id(assignee), organizationId: org.id, type: 'TASK_ASSIGNED', title: `Priya Nair assigned you ${input.key}-${task.number}`, body: title, link: `/tasks/${task.id}`, dedupeKey: `seed:${task.id}`, createdAt: at(-1, 6), readAt: index % 2 ? new Date() : null } });
      }
    }
    for (const [index, [sender, body]] of input.chat.entries()) await db.message.create({ data: { conversationId: created.conversation!.id, senderId: id(sender), body, createdAt: new Date(at(-1, 5).getTime() + index * 420_000) } });
    if (input.chat.length > 0) await db.conversation.update({ where: { id: created.conversation!.id }, data: { lastMessageAt: at(-1, 6) } });
  }

  await project({
    key: 'SHOP', name: 'Customer portal', description: 'A portal where customers sign up, follow their orders and talk to support.', priority: 'HIGH', start: -28, due: 24, sprint: 'Sprint 3',
    members: [['priya', 'MANAGER'], ['rahul', 'LEAD'], ['meera', 'MEMBER'], ['arjun', 'MEMBER'], ['sara', 'MEMBER'], ['client', 'VIEWER']],
    tasks: [
      ['Design the login and sign-up screens', 'DONE', 'rahul', -5, 10, { labels: ['Design'], sprint: true, doneAgo: 6 }],
      ['Create the customer accounts API', 'DONE', 'meera', -3, 14, { labels: ['API'], sprint: true, doneAgo: 4, priority: 'HIGH' }],
      ['Build the login page', 'IN_REVIEW', 'arjun', 1, 8, { priority: 'HIGH', sprint: true, spent: 7, subtasks: [['Form and validation', true], ['Error messages', true], ['Keyboard and screen reader check', false]], comments: [['arjun', 'Ready for review. The error texts follow the design.'], ['rahul', 'Looks good. I will test it on a phone today.']], description: 'Customers log in with email and password.\n\nAcceptance criteria:\n- Wrong passwords show a clear message\n- Works with the keyboard only\n- Works at 360 pixels width' }],
      ['Show order history', 'IN_PROGRESS', 'arjun', 3, 16, { sprint: true, spent: 5, labels: ['Design'], subtasks: [['List of orders', true], ['Filter by date', false], ['Empty state', false]] }],
      ['Order status API', 'IN_PROGRESS', 'meera', 2, 12, { sprint: true, spent: 4, labels: ['API'], priority: 'HIGH' }],
      ['Send order confirmation emails', 'BLOCKED', 'meera', 4, 6, { sprint: true, blocked: 'Waiting for the mail server account from the client.', labels: ['API'] }],
      ['Test sign-up on slow connections', 'TODO', 'sara', 5, 8, { sprint: true, labels: ['Testing'] }],
      ['Fix wrong totals in the cart', 'TODO', 'arjun', -1, 5, { priority: 'CRITICAL', labels: ['Bug'], sprint: true }],
      ['Write the regression test plan', 'TODO', 'sara', 6, 10, { labels: ['Testing'] }],
      ['Support chat for customers', 'TODO', null, null, null, {}],
      ['Dark mode for the portal', 'TODO', 'arjun', 6, 18, { labels: ['Design'], priority: 'LOW' }],
      ['Download invoices as PDF', 'TODO', 'meera', 12, 10, { labels: ['API'] }],
    ],
    chat: [['priya', 'Good morning. The client wants to see the login page on Friday.'], ['arjun', 'It is in review now. I am continuing with the order history.'], ['meera', 'The status API will be ready tomorrow. Emails are blocked until we get the mail account.'], ['priya', 'Thanks. I will ask the client about the mail account today.']],
  });
  await project({
    key: 'MOB', name: 'Mobile app', description: 'First version of the Android and iOS app for field engineers.', priority: 'MEDIUM', start: -14, due: 45,
    members: [['priya', 'MANAGER'], ['rahul', 'LEAD'], ['arjun', 'MEMBER'], ['meera', 'MEMBER']],
    tasks: [
      ['Choose the mobile framework', 'DONE', 'rahul', -8, 6, { doneAgo: 9 }],
      ['Offline storage prototype', 'IN_PROGRESS', 'rahul', 5, 20, { spent: 8, priority: 'HIGH' }],
      ['Photo upload from the camera', 'TODO', 'arjun', 14, 12, {}],
      ['Push notification service', 'TODO', 'meera', 16, 14, { labels: ['API'] }],
      ['Prepare the app store listing', 'TODO', null, 38, 4, { priority: 'LOW' }],
    ],
    chat: [['rahul', 'The offline prototype works on Android. iOS is next.']],
  });
  await project({
    key: 'WEB', name: 'Company website', description: 'New website with a blog and a careers page.', priority: 'MEDIUM', start: -85, due: -32, done: true,
    members: [['priya', 'MANAGER'], ['rahul', 'LEAD'], ['arjun', 'MEMBER'], ['sara', 'MEMBER']],
    tasks: [
      ['Home page', 'DONE', 'arjun', -70, 16, { doneAgo: 72, labels: ['Design'] }],
      ['Blog', 'DONE', 'arjun', -55, 12, { doneAgo: 57 }],
      ['Careers page', 'DONE', 'rahul', -45, 8, { doneAgo: 44 }],
      ['Test on all browsers', 'DONE', 'sara', -36, 10, { doneAgo: 35, labels: ['Testing'] }],
    ],
    chat: [],
  });

  const pair = [id('priya'), id('rahul')].sort();
  const direct = await db.conversation.create({ data: { organizationId: org.id, type: 'DIRECT', directKey: pair.join(':'), lastMessageAt: at(-1, 7), members: { create: pair.map((userId) => ({ userId, lastReadAt: at(-2) })) } } });
  await db.message.create({ data: { conversationId: direct.id, senderId: id('rahul'), body: 'Can we move the dark mode task to the next sprint? Arjun already has a full week.', createdAt: at(-1, 7) } });
  await db.invitation.create({ data: { organizationId: org.id, email: 'newhire@demo.teamflow.local', role: 'EMPLOYEE', tokenHash: randomBytes(32).toString('hex'), invitedById: id('asha'), expiresAt: day(7) } });

  console.log(`Demo data is ready. Every demo account uses the password: ${PASSWORD}`);
  console.table([...Object.entries(people).map(([, user]) => ({ name: user.name, email: user.email })), { name: 'Super Admin', email: 'super@demo.teamflow.local' }]);
}

try {
  await main();
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
