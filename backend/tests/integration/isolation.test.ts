import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../../src/config/db.js';
import { company, createTask, resetDatabase, signUp, type Client } from '../helpers.js';

/** The critical requirement: changing an id in a request never reaches another company's data. */
describe('isolation between organizations', () => {
  let a: Awaited<ReturnType<typeof company>>;
  let b: Awaited<ReturnType<typeof company>>;
  const secret: Record<string, string> = {};

  beforeAll(async () => {
    await resetDatabase();
    a = await company('Alpha');
    b = await company('Beta');
    secret.project = b.project.id;
    secret.conversation = b.project.conversationId;
    secret.task = (await createTask(b.manager, b.project.id, { title: 'Beta secret plan', assigneeId: b.dev.userId })).id;
    secret.subtask = (await b.manager.post(`/tasks/${secret.task}/subtasks`, { titles: ['hidden'] }).expect(201)).body.data.subtasks[0].id;
    secret.comment = (await b.dev.post(`/tasks/${secret.task}/comments`, { body: 'Beta secret comment' }).expect(201)).body.data.id;
    secret.message = (await b.dev.post(`/conversations/${secret.conversation}/messages`, { body: 'Beta secret message' }).expect(201)).body.data.id;
    secret.file = (await b.dev.call('post', `/tasks/${secret.task}/attachments`).attach('file', Buffer.from('beta secret'), 'beta-secret.txt').expect(201)).body.data.id;
    secret.chatFile = (await b.dev.call('post', `/conversations/${secret.conversation}/files`).attach('file', Buffer.from('beta chat'), 'chat.txt').expect(201)).body.data.attachments[0].id;
    secret.sprint = (await b.manager.post('/sprints', { projectId: b.project.id, name: 'Beta Sprint', startDate: '2026-01-01', endDate: '2026-01-14' }).expect(201)).body.data.id;
    secret.team = (await b.owner.post('/teams', { name: 'Beta Team' }).expect(201)).body.data.id;
    secret.label = (await b.owner.post('/labels', { name: 'beta-label', color: '#112233' }).expect(201)).body.data.id;
    secret.org = b.owner.orgId;
  });

  const reads = [
    (s: typeof secret) => `/projects/${s.project}`,
    (s: typeof secret) => `/projects/${s.project}/members`,
    (s: typeof secret) => `/tasks/${s.task}`,
    (s: typeof secret) => `/tasks/${s.task}/comments`,
    (s: typeof secret) => `/tasks/${s.task}/history`,
    (s: typeof secret) => `/tasks/board?projectId=${s.project}`,
    (s: typeof secret) => `/tasks?projectId=${s.project}`,
    (s: typeof secret) => `/sprints?projectId=${s.project}`,
    (s: typeof secret) => `/sprints/${s.sprint}/report`,
    (s: typeof secret) => `/conversations/${s.conversation}/messages`,
    (s: typeof secret) => `/attachments/${s.file}/download`,
    (s: typeof secret) => `/attachments/${s.chatFile}/download`,
    (s: typeof secret) => `/attachments?projectId=${s.project}`,
    (s: typeof secret) => `/activity?projectId=${s.project}`,
    (s: typeof secret) => `/analytics/projects/${s.project}`,
    (s: typeof secret) => `/analytics/teams/${s.team}`,
    (s: typeof secret) => `/analytics/risks?projectId=${s.project}`,
    (s: typeof secret) => `/analytics/export?scope=project&projectId=${s.project}`,
    (s: typeof secret) => `/teams/${s.team}`,
  ];
  it.each(reads.map((path) => [path.toString().replace(/.*`(.*)`.*/s, '$1'), path] as const))('hides GET %s', async (_name, path) => {
    // The owner is the most powerful role in company A and still sees nothing of company B.
    await a.owner.get(path(secret)).expect(404);
  });

  it('refuses every write with ids of the other company', async () => {
    const s = secret;
    const attempts: [string, Promise<{ status: number }>][] = [
      ['edit project', a.owner.patch(`/projects/${s.project}`, { name: 'Hacked' })],
      ['delete project', a.owner.delete(`/projects/${s.project}`, { confirmName: 'Beta Website' })],
      ['add project member', a.owner.put(`/projects/${s.project}/members/${a.dev.userId}`, { role: 'MANAGER' })],
      ['create task', a.owner.post('/tasks', { projectId: s.project, title: 'Hacked' })],
      ['edit task', a.owner.patch(`/tasks/${s.task}`, { title: 'Hacked' })],
      ['move task', a.owner.patch(`/tasks/${s.task}/status`, { status: 'DONE' })],
      ['delete task', a.owner.delete(`/tasks/${s.task}`)],
      ['tick subtask', a.owner.patch(`/tasks/${s.task}/subtasks/${s.subtask}`, { isDone: true })],
      ['comment', a.owner.post(`/tasks/${s.task}/comments`, { body: 'Hacked' })],
      ['edit comment', a.owner.patch(`/comments/${s.comment}`, { body: 'Hacked' })],
      ['delete comment', a.owner.delete(`/comments/${s.comment}`)],
      ['send message', a.owner.post(`/conversations/${s.conversation}/messages`, { body: 'Hacked' })],
      ['edit message', a.owner.patch(`/messages/${s.message}`, { body: 'Hacked' })],
      ['delete message', a.owner.delete(`/messages/${s.message}`)],
      ['mark read', a.owner.post(`/conversations/${s.conversation}/read`)],
      ['delete file', a.owner.delete(`/attachments/${s.file}`)],
      ['start sprint', a.owner.post(`/sprints/${s.sprint}/start`)],
      ['delete sprint', a.owner.delete(`/sprints/${s.sprint}`)],
      ['edit team', a.owner.patch(`/teams/${s.team}`, { name: 'Hacked' })],
      ['delete label', a.owner.delete(`/labels/${s.label}`)],
      ['direct message', a.owner.post('/conversations/direct', { userId: b.dev.userId })],
      ['ai summary', a.owner.post(`/ai/projects/${s.project}/summary`)],
    ];
    for (const [name, attempt] of attempts) expect((await attempt).status, name).toBe(404);
    expect(await db.task.findUniqueOrThrow({ where: { id: s.task } })).toMatchObject({ title: 'Beta secret plan', status: 'TODO' });
  });

  it('refuses to act inside another organization, even with its id in the header', async () => {
    const intruder = Object.assign(Object.create(Object.getPrototypeOf(a.owner)) as Client, a.owner);
    for (const path of ['/projects', '/tasks', '/teams', '/labels', '/conversations', '/activity', '/analytics/dashboard', '/search?q=secret', '/attachments']) {
      expect((await intruder.call('get', path, secret.org)).body.error.code, path).toBe('NOT_A_MEMBER');
    }
    await a.owner.get(`/organizations/${secret.org}`).expect(403);
    await a.owner.get(`/organizations/${secret.org}/members`).expect(403);
    await a.owner.patch(`/organizations/${secret.org}`, { name: 'Hacked' }).expect(403);
    await a.owner.post(`/organizations/${secret.org}/invitations`, { email: 'x@example.com' }).expect(403);
    await a.owner.call('get', '/projects', '').expect(400);
  });

  it('cannot mix records of two companies', async () => {
    const own = await createTask(a.manager, a.project.id);
    await a.manager.patch(`/tasks/${own.id}`, { assigneeId: b.dev.userId }).expect(400);
    await a.manager.patch(`/tasks/${own.id}`, { labelIds: [secret.label] }).expect(400);
    await a.owner.put(`/projects/${a.project.id}/members/${b.dev.userId}`, {}).expect(400);
    await a.manager.post('/tasks', { projectId: a.project.id, title: 'Wrong sprint', sprintId: secret.sprint }).expect(400);
    const sprint = (await a.manager.post('/sprints', { projectId: a.project.id, name: 'Alpha Sprint', startDate: '2026-01-01', endDate: '2026-01-14' })).body.data;
    await a.manager.post(`/sprints/${sprint.id}/tasks`, { taskIds: [secret.task] }).expect(400);
    // The database refuses it too, even if application code had a mistake.
    await expect(db.task.create({ data: { organizationId: a.owner.orgId, projectId: secret.project!, number: 999, title: 'x' } })).rejects.toThrow();
    await expect(db.sprintTask.create({ data: { sprintId: sprint.id, taskId: secret.task!, projectId: a.project.id } })).rejects.toThrow();
  });

  it('keeps the other company out of lists and search', async () => {
    const found = (await a.owner.get('/search?q=beta').expect(200)).body.data;
    expect(found.items).toEqual([]);
    expect(Object.values(found.counts)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(JSON.stringify((await a.owner.get('/tasks?pageSize=100')).body)).not.toContain('Beta');
    expect(JSON.stringify((await a.owner.get('/activity?pageSize=100')).body)).not.toContain('Beta');
    const mine = (await b.owner.get('/search?q=beta').expect(200)).body.data.counts;
    expect(mine).toMatchObject({ projects: 1, tasks: 1, teams: 1, comments: 1, files: 1 });
  });

  it('closes everything to a removed member at once', async () => {
    await b.owner.delete(`/organizations/${b.owner.orgId}/members/${b.dev.userId}`).expect(200);
    await b.dev.get('/projects').expect(403);
    await b.dev.get(`/attachments/${secret.file}/download`).expect(403);
    expect((await db.task.findUniqueOrThrow({ where: { id: secret.task } })).assigneeId).toBeNull();
  });

  it('closes a suspended organization to everyone', async () => {
    const admin = await signUp('Platform Admin');
    await admin.get('/admin/overview').expect(403);
    await db.user.update({ where: { id: admin.userId }, data: { platformRole: 'SUPER_ADMIN' } });
    await admin.get('/admin/overview').expect(200);
    // Platform administrators run the platform. They do not get to read company data.
    await admin.call('get', '/projects', secret.org).expect(403);
    await admin.patch(`/admin/organizations/${secret.org}`, { status: 'SUSPENDED' }).expect(200);
    expect((await b.owner.get('/projects').expect(403)).body.error.code).toBe('ORG_SUSPENDED');
    await admin.patch(`/admin/organizations/${secret.org}`, { status: 'ACTIVE' }).expect(200);
    await b.owner.get('/projects').expect(200);
    await admin.patch(`/admin/users/${a.dev.userId}`, { status: 'DISABLED' }).expect(200);
    await a.dev.get('/auth/me').expect(401);
  });
});
