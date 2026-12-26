import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/config/db.js';
import { runDeadlineScan } from '../../src/jobs/deadline-scan.js';
import { devInbox } from '../../src/services/email.js';
import { app, company, createProject, createTask, day, resetDatabase, type Client } from '../helpers.js';
import request from 'supertest';

let c: Awaited<ReturnType<typeof company>>;
beforeAll(async () => {
  await resetDatabase();
  c = await company('Delta');
});

const notificationsOf = async (client: Client) => (await client.get('/notifications?pageSize=100').expect(200)).body.data.items as { type: string; title: string; link: string }[];

describe('projects', () => {
  it('searches, filters, sorts and pages', async () => {
    for (const name of ['Aardvark', 'Bison', 'Camel']) await createProject(c.owner, name);
    await c.owner.post('/projects', { name: 'Dingo', priority: 'CRITICAL', status: 'ON_HOLD' }).expect(201);
    const page = (await c.owner.get('/projects?sort=name&order=asc&pageSize=2&page=2').expect(200)).body.data;
    expect(page).toMatchObject({ total: 5, pageCount: 3, page: 2 });
    expect(page.items.map((item: { name: string }) => item.name)).toEqual(['Camel', 'Delta Website']);
    expect((await c.owner.get('/projects?priority=CRITICAL')).body.data.items).toHaveLength(1);
    expect((await c.owner.get('/projects?search=bis')).body.data.items[0].name).toBe('Bison');
  });
  it('checks dates and unique keys', async () => {
    await c.owner.post('/projects', { name: 'Bad Dates', startDate: '2026-02-02', dueDate: '2026-02-01' }).expect(400);
    await c.owner.post('/projects', { name: 'Same Key', key: c.project.key }).expect(409);
  });
  it('leaves archived projects out of the list and tells members about status changes', async () => {
    const project = await createProject(c.owner, 'Old Project', [[c.dev, 'MEMBER']]);
    await c.owner.patch(`/projects/${project.id}`, { status: 'ARCHIVED' }).expect(200);
    expect((await c.owner.get('/projects?search=Old')).body.data.total).toBe(0);
    expect((await c.owner.get('/projects?search=Old&includeArchived=true')).body.data.total).toBe(1);
    expect((await notificationsOf(c.dev)).some(({ type }) => type === 'PROJECT_STATUS')).toBe(true);
    await c.owner.post('/tasks', { projectId: project.id, title: 'Too late' }).expect(409);
  });
});

describe('tasks', () => {
  it('numbers tasks without gaps or duplicates when created together', async () => {
    const project = await createProject(c.owner, 'Numbers');
    const tasks = await Promise.all(Array.from({ length: 8 }, (_, i) => createTask(c.owner, project.id, { title: `Task ${i}` })));
    expect(tasks.map(({ ref }) => Number(ref.split('-')[1])).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('follows the whole life of a task with history and notifications', async () => {
    const task = await createTask(c.manager, c.project.id, { title: 'Payment page', assigneeId: c.dev.userId, dueDate: day(5), estimatedHours: 6 });
    expect((await notificationsOf(c.dev))[0]).toMatchObject({ type: 'TASK_ASSIGNED', link: `/tasks/${task.id}` });
    await c.dev.patch(`/tasks/${task.id}/status`, { status: 'IN_PROGRESS' }).expect(200);
    await c.dev.patch(`/tasks/${task.id}/status`, { status: 'BLOCKED', blockedReason: 'Waiting for API keys' }).expect(200);
    expect((await notificationsOf(c.manager))[0]).toMatchObject({ type: 'TASK_STATUS', title: `${task.ref} is blocked` });
    await c.dev.patch(`/tasks/${task.id}/status`, { status: 'IN_PROGRESS' }).expect(200);
    expect((await c.dev.patch(`/tasks/${task.id}/status`, { status: 'DONE' }).expect(403)).body.error.code).toBe('STATUS_NOT_ALLOWED');
    await c.dev.patch(`/tasks/${task.id}/status`, { status: 'IN_REVIEW' }).expect(200);
    expect((await notificationsOf(c.lead))[0]).toMatchObject({ type: 'TASK_REVIEW' });
    await c.dev.patch(`/tasks/${task.id}`, { actualHours: 5.5 }).expect(200);
    await c.dev.patch(`/tasks/${task.id}`, { title: 'Renamed' }).expect(403);
    const done = (await c.lead.patch(`/tasks/${task.id}/status`, { status: 'DONE' }).expect(200)).body.data;
    expect(done.completedAt).toBeTruthy();
    expect((await notificationsOf(c.dev))[0]).toMatchObject({ type: 'TASK_APPROVED' });
    const history = (await c.dev.get(`/tasks/${task.id}/history`).expect(200)).body.data as { action: string; before: unknown; after: unknown }[];
    expect(history.filter(({ action }) => action === 'task.status_changed')).toHaveLength(5);
    expect(history[0]).toMatchObject({ before: { status: 'IN_REVIEW' }, after: { status: 'DONE' } });
  });

  it('keeps the order of a column', async () => {
    const project = await createProject(c.owner, 'Order');
    const [one, two, three] = [await createTask(c.owner, project.id), await createTask(c.owner, project.id), await createTask(c.owner, project.id)];
    await c.owner.patch(`/tasks/${three!.id}/status`, { status: 'TODO', beforeTaskId: one!.id }).expect(200);
    const order = async () => (await c.owner.get(`/tasks/board?projectId=${project.id}`)).body.data.tasks.map((task: { id: string }) => task.id);
    expect(await order()).toEqual([three!.id, one!.id, two!.id]);
    // Squeeze into the same gap until the numbers run out, which forces the column to be spread again.
    for (let i = 0; i < 30; i += 1) await c.owner.patch(`/tasks/${(i % 2 ? one : three)!.id}/status`, { status: 'TODO', beforeTaskId: two!.id }).expect(200);
    expect(await order()).toEqual([three!.id, one!.id, two!.id]);
  });

  it('assigns only project members who are not viewers', async () => {
    const task = await createTask(c.manager, c.project.id);
    await c.manager.patch(`/tasks/${task.id}`, { assigneeId: c.viewer.userId }).expect(400);
    await c.manager.patch(`/tasks/${task.id}`, { assigneeId: c.owner.userId }).expect(400);
    await c.manager.patch(`/tasks/${task.id}`, { assigneeId: c.lead.userId }).expect(200);
    await c.manager.patch(`/tasks/${task.id}`, { assigneeId: c.dev.userId }).expect(200);
    expect((await notificationsOf(c.lead))[0]).toMatchObject({ type: 'TASK_REASSIGNED' });
  });

  it('supports labels, subtasks, filters and mentions', async () => {
    const label = (await c.lead.post('/labels', { name: 'bug', color: '#aa0000' }).expect(201)).body.data;
    const task = await createTask(c.manager, c.project.id, { title: 'Odd bug', priority: 'HIGH', assigneeId: c.dev.userId, labelIds: [label.id], dueDate: day(-2) });
    const { subtasks } = (await c.dev.post(`/tasks/${task.id}/subtasks`, { titles: ['Reproduce', 'Fix'] }).expect(201)).body.data;
    expect((await c.dev.patch(`/tasks/${task.id}/subtasks/${subtasks[0].id}`, { isDone: true }).expect(200)).body.data).toMatchObject({ subtaskCount: 2, subtaskDone: 1 });
    const filtered = (await c.dev.get(`/tasks?labelId=${label.id}&priority=HIGH&assigneeId=me&overdue=true&status=TODO`)).body.data;
    expect(filtered.items.map((item: { id: string }) => item.id)).toEqual([task.id]);
    expect(filtered.items[0].risk).toMatchObject({ level: 'high' });
    await c.manager.post(`/tasks/${task.id}/comments`, { body: 'Please look @Delta Lead', mentionIds: [c.lead.userId] }).expect(201);
    expect((await notificationsOf(c.lead))[0]).toMatchObject({ type: 'MENTION' });
    expect((await notificationsOf(c.dev))[0]).toMatchObject({ type: 'TASK_COMMENT' });
    const comment = (await c.dev.get(`/tasks/${task.id}/comments`)).body.data[0];
    await c.dev.patch(`/comments/${comment.id}`, { body: 'Changed' }).expect(403);
    await c.dev.delete(`/comments/${comment.id}`).expect(403);
    await c.manager.delete(`/comments/${comment.id}`).expect(200);
  });
});

describe('sprints', () => {
  it('runs from planning to the report', async () => {
    const project = await createProject(c.owner, 'Agile');
    const [a, b, d] = [await createTask(c.owner, project.id, { estimatedHours: 4 }), await createTask(c.owner, project.id, { estimatedHours: 2 }), await createTask(c.owner, project.id)];
    const make = async (name: string) => (await c.owner.post('/sprints', { projectId: project.id, name, startDate: day(-1), endDate: day(9) }).expect(201)).body.data.id as string;
    const [first, second] = [await make('Sprint 1'), await make('Sprint 2')];
    await c.owner.post(`/sprints/${first}/start`).expect(400); // no tasks yet
    await c.owner.post(`/sprints/${first}/tasks`, { taskIds: [a!.id, b!.id] }).expect(200);
    await c.owner.post(`/sprints/${second}/tasks`, { taskIds: [d!.id] }).expect(200);
    expect((await c.owner.get(`/tasks?projectId=${project.id}&backlog=true`)).body.data.total).toBe(0);
    await c.owner.post(`/sprints/${first}/start`).expect(200);
    await c.owner.post(`/sprints/${second}/start`).expect(409);
    await c.owner.patch(`/tasks/${a!.id}/status`, { status: 'DONE' }).expect(200);
    expect((await c.owner.post(`/sprints/${first}/complete`, { moveToSprintId: second }).expect(200)).body.data).toEqual({ completedTasks: 1, unfinishedTasks: 1 });
    expect((await c.owner.get(`/tasks?sprintId=${second}`)).body.data.total).toBe(2);
    // Finishing the task later must not rewrite the result of the closed sprint.
    await c.owner.patch(`/tasks/${b!.id}/status`, { status: 'DONE' }).expect(200);
    const report = (await c.owner.get(`/sprints/${first}/report`).expect(200)).body.data;
    expect(report).toMatchObject({ status: 'COMPLETED', taskCount: 2, doneCount: 1, progress: 50 });
    expect(report.burndown).toHaveLength(11);
    await c.owner.post(`/sprints/${first}/tasks`, { taskIds: [d!.id] }).expect(409);
    await c.owner.delete(`/sprints/${first}`).expect(409);
  });
});

describe('teams, workload and analytics', () => {
  it('builds team numbers from real tasks', async () => {
    const team = (await c.owner.post('/teams', { name: 'Core', leadId: c.lead.userId }).expect(201)).body.data;
    await c.lead.post(`/teams/${team.id}/members`, { userId: c.dev.userId }).expect(201);
    await c.dev.post(`/teams/${team.id}/members`, { userId: c.owner.userId }).expect(403);
    await createTask(c.manager, c.project.id, { title: 'Huge', assigneeId: c.dev.userId, dueDate: day(3), estimatedHours: 60 });
    const people = (await c.manager.get(`/analytics/workload?teamId=${team.id}`).expect(200)).body.data;
    expect(people.find((row: { person: { id: string } }) => row.person.id === c.dev.userId)).toMatchObject({ overloaded: true });
    const report = (await c.lead.get(`/analytics/teams/${team.id}`).expect(200)).body.data;
    expect(report.tasks.total).toBe(await db.task.count({ where: { projectId: c.project.id, assigneeId: { in: [c.dev.userId, c.lead.userId] } } }));
  });
  it('counts what is in the database', async () => {
    const orgId = c.owner.orgId;
    const data = (await c.owner.get('/analytics/organization').expect(200)).body.data;
    expect(data.totals.employees).toBe(await db.organizationMember.count({ where: { organizationId: orgId } }));
    expect(data.tasks.completed).toBe(await db.task.count({ where: { organizationId: orgId, status: 'DONE' } }));
    expect(data.monthlyCompletion).toHaveLength(6);
    expect(data.monthlyCompletion.at(-1).count).toBe(data.tasks.completed);
    await c.dev.get('/analytics/dashboard').expect(200);
    await c.manager.get(`/analytics/projects/${c.project.id}`).expect(200);
  });
  it('exports CSV and PDF', async () => {
    await createTask(c.manager, c.project.id, { title: '=HYPERLINK("http://evil")' });
    const csv = await c.manager.get(`/analytics/export?scope=project&projectId=${c.project.id}&format=csv`).expect(200);
    expect(csv.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    const pdf = await c.owner.get('/analytics/export?scope=organization&format=pdf').buffer(true).expect(200);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
  it('answers without an AI provider and says so', async () => {
    const summary = (await c.manager.post(`/ai/projects/${c.project.id}/summary`).expect(200)).body.data;
    expect(summary.source).toBe('rules');
    expect(summary.text).toContain('Delta Website is');
    await c.manager.post(`/ai/projects/${c.project.id}/ask`, { question: 'What is late?' }).expect(503);
    await c.viewer.post(`/ai/projects/${c.project.id}/summary`).expect(403);
  });
});

describe('notifications', () => {
  it('announces a deadline once, however often the job runs', async () => {
    const soon = await createTask(c.manager, c.project.id, { title: 'Due soon', assigneeId: c.dev.userId, dueDate: day(1) });
    const late = await createTask(c.manager, c.project.id, { title: 'Late', assigneeId: c.dev.userId, dueDate: day(-1) });
    await runDeadlineScan();
    await runDeadlineScan();
    const mine = await notificationsOf(c.dev);
    expect(mine.filter(({ type, link }) => type === 'DEADLINE_APPROACHING' && link.endsWith(soon.id))).toHaveLength(1);
    expect(mine.filter(({ type, link }) => type === 'TASK_OVERDUE' && link.endsWith(late.id))).toHaveLength(1);
  });
  it('respects preferences', async () => {
    await c.dev.put('/users/me/notification-preferences', { type: 'TASK_ASSIGNED', inApp: true, email: false }).expect(200);
    const mails = devInbox.length;
    await createTask(c.manager, c.project.id, { title: 'Quiet one', assigneeId: c.dev.userId });
    expect((await notificationsOf(c.dev))[0]!.type).toBe('TASK_ASSIGNED');
    expect(devInbox.length).toBe(mails);
  });
  it('marks as read, only for the owner', async () => {
    const id = (await c.dev.get('/notifications?unread=true')).body.data.items[0].id;
    await c.lead.post(`/notifications/${id}/read`).expect(200);
    expect((await db.notification.findUniqueOrThrow({ where: { id } })).readAt).toBeNull();
    await c.dev.post(`/notifications/${id}/read`).expect(200);
    await c.dev.post('/notifications/read-all').expect(200);
    expect((await c.dev.get('/notifications/unread-count')).body.data.count).toBe(0);
  });
});

describe('files', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const upload = (client: Client, content: Buffer, name: string) => client.call('post', `/attachments?projectId=${c.project.id}`).attach('file', content, name);

  it('stores under a random name and returns the same bytes', async () => {
    const file = (await upload(c.dev, PNG, 'photo.png').expect(201)).body.data;
    const row = await db.attachment.findUniqueOrThrow({ where: { id: file.id } });
    expect(row.storageKey).toMatch(/^files\/[0-9a-f-]{36}$/);
    expect(JSON.stringify(file)).not.toContain(row.storageKey);
    const download = await c.viewer.get(`/attachments/${file.id}/download`).expect(200);
    expect(Buffer.compare(download.body, PNG)).toBe(0);
    expect(download.get('Content-Disposition')).toMatch(/^attachment/);
    expect(download.get('X-Content-Type-Options')).toBe('nosniff');
    await c.lead.delete(`/attachments/${file.id}`).expect(403);
    await c.manager.delete(`/attachments/${file.id}`).expect(200);
    await c.dev.get(`/attachments/${file.id}/download`).expect(404);
  });
  it.each([
    ['virus.exe', Buffer.from('MZ'), 'FILE_TYPE_NOT_ALLOWED'],
    ['page.html', Buffer.from('<script>alert(1)</script>'), 'FILE_TYPE_NOT_ALLOWED'],
    ['image.svg', Buffer.from('<svg onload="alert(1)"/>'), 'FILE_TYPE_NOT_ALLOWED'],
    ['fake.png', Buffer.from('<script>alert(1)</script>'), 'FILE_CONTENT_MISMATCH'],
    ['picture.txt', PNG, 'FILE_CONTENT_MISMATCH'],
    ['empty.txt', Buffer.alloc(0), 'FILE_REQUIRED'],
  ])('refuses %s', async (name, content, code) => {
    expect((await upload(c.dev, content, name).expect(400)).body.error.code).toBe(code);
  });
  it('refuses files that are too large', async () => void (await upload(c.dev, Buffer.alloc(11 * 1024 * 1024, 'a'), 'big.txt').expect(413)));
  it('cleans path tricks out of file names', async () => {
    const file = (await upload(c.dev, Buffer.from('hello'), '..\\..\\etc\\notes.txt').expect(201)).body.data;
    expect(file.fileName).toBe('notes.txt');
  });
  it('accepts profile pictures only as images', async () => {
    await c.dev.call('put', '/users/me/avatar').attach('file', Buffer.from('text'), 'me.txt').expect(400);
    await c.dev.call('put', '/users/me/avatar').attach('file', PNG, 'me.png').expect(200);
    await c.lead.get(`/users/${c.dev.userId}/avatar`).expect(200);
  });
});

describe('audit trail and platform', () => {
  it('cannot be changed, not even with direct database access', async () => {
    await expect(db.activityLog.updateMany({ data: { action: 'nothing.happened' } })).rejects.toThrow(/append-only/);
    await expect(db.activityLog.deleteMany()).rejects.toThrow(/append-only/);
    const text = JSON.stringify(await db.activityLog.findMany());
    expect(text).not.toMatch(/argon2|tokenHash|passwordHash/);
  });
  it('describes every route in OpenAPI and answers unknown ones with 404', async () => {
    const document = (await request(app).get('/api/openapi.json').expect(200)).body;
    expect(Object.keys(document.paths).length).toBeGreaterThan(70);
    expect(document.paths['/api/v1/tasks/{id}/status'].patch.requestBody.content['application/json'].schema.properties).toHaveProperty('status');
    await request(app).get('/api/v1/nothing').expect(404);
  });
  it('hides internal errors', async () => {
    const response = await c.owner.get('/projects/not-a-uuid').expect(400);
    expect(response.body.error.code).toBe('VALIDATION_FAILED');
    await c.owner.call('post', '/projects').set('Content-Type', 'application/json').send('{bad').expect(400);
  });
});
