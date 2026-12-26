import { beforeAll, describe, expect, it } from 'vitest';
import { company, createProject, createTask, join, post, resetDatabase, signUp, tokenFor } from '../helpers.js';

let c: Awaited<ReturnType<typeof company>>;
beforeAll(async () => {
  await resetDatabase();
  c = await company('Gamma');
});

describe('invitations', () => {
  it('only works for the invited address, and only once', async () => {
    await c.owner.post(`/organizations/${c.owner.orgId}/invitations`, { email: 'invited@example.com', role: 'EMPLOYEE' }).expect(201);
    const token = tokenFor('invited@example.com', 'invitations/accept');
    expect((await post('/invitations/preview', { token }).expect(200)).body.data).toMatchObject({ organizationName: 'Gamma Company', hasAccount: false });
    const stranger = await signUp('Stranger');
    await stranger.post('/invitations/accept', { token }).expect(403);
    const invited = await signUp('Invited');
    await invited.post('/invitations/accept', { token }).expect(200);
    await invited.post('/invitations/accept', { token }).expect(400);
  });
  it('stops working when cancelled', async () => {
    const { body } = await c.owner.post(`/organizations/${c.owner.orgId}/invitations`, { email: 'cancelled@example.com', role: 'EMPLOYEE' }).expect(201);
    await c.owner.delete(`/organizations/${c.owner.orgId}/invitations/${body.data.id}`).expect(200);
    await post('/invitations/preview', { token: tokenFor('cancelled@example.com', 'invitations/accept') }).expect(400);
  });
  it('is closed to normal members', async () => {
    for (const client of [c.manager, c.lead, c.dev, c.viewer]) await client.post(`/organizations/${c.owner.orgId}/invitations`, { email: 'x@example.com', role: 'ADMIN' }).expect(403);
  });
});

describe('privilege escalation', () => {
  it('stops people from raising their own role', async () => {
    for (const client of [c.manager, c.lead, c.dev, c.viewer]) await client.patch(`/organizations/${c.owner.orgId}/members/${client.userId}`, { role: 'OWNER' }).expect(403);
    await c.dev.put(`/projects/${c.project.id}/members/${c.dev.userId}`, { role: 'MANAGER' }).expect(403);
    await c.dev.patch('/users/me', { name: 'Gamma Dev', platformRole: 'SUPER_ADMIN' }).expect(200);
    await c.dev.get('/admin/users').expect(403);
  });
  it('stops an admin from touching owners', async () => {
    const admin = await join(c.owner, 'Gamma Admin', 'ADMIN');
    await admin.patch(`/organizations/${c.owner.orgId}/members/${admin.userId}`, { role: 'OWNER' }).expect(403);
    await admin.patch(`/organizations/${c.owner.orgId}/members/${c.owner.userId}`, { role: 'EMPLOYEE' }).expect(403);
    await admin.delete(`/organizations/${c.owner.orgId}/members/${c.owner.userId}`).expect(403);
    await admin.post(`/organizations/${c.owner.orgId}/invitations`, { email: 'boss@example.com', role: 'OWNER' }).expect(403);
  });
  it('always keeps one owner', async () => {
    await c.owner.patch(`/organizations/${c.owner.orgId}/members/${c.owner.userId}`, { role: 'ADMIN' }).expect(409);
    await c.owner.delete(`/organizations/${c.owner.orgId}/members/${c.owner.userId}`).expect(409);
  });
  it('lets people set only their own availability', async () => {
    await c.dev.patch(`/organizations/${c.owner.orgId}/members/${c.dev.userId}`, { availability: 'BUSY' }).expect(200);
    await c.dev.patch(`/organizations/${c.owner.orgId}/members/${c.lead.userId}`, { availability: 'BUSY' }).expect(403);
    await c.dev.patch(`/organizations/${c.owner.orgId}/members/${c.dev.userId}`, { weeklyCapacityHours: 5 }).expect(403);
  });
});

describe('what each role may do in a project', () => {
  it('lets managers and leads create tasks, but not members and viewers', async () => {
    await createTask(c.manager, c.project.id);
    await createTask(c.lead, c.project.id);
    for (const client of [c.dev, c.viewer]) await client.post('/tasks', { projectId: c.project.id, title: 'Not allowed' }).expect(403);
  });
  it('keeps viewers read-only', async () => {
    const task = await createTask(c.manager, c.project.id);
    await c.viewer.get(`/tasks/${task.id}`).expect(200);
    await c.viewer.post(`/tasks/${task.id}/comments`, { body: 'Hi' }).expect(403);
    await c.viewer.patch(`/tasks/${task.id}/status`, { status: 'IN_PROGRESS' }).expect(403);
    await c.viewer.call('post', `/tasks/${task.id}/attachments`).attach('file', Buffer.from('x'), 'x.txt').expect(403);
    await c.viewer.post(`/conversations/${c.project.conversationId}/messages`, { body: 'Hi' }).expect(403);
    await c.viewer.post('/conversations/direct', { userId: c.dev.userId }).expect(403);
    await c.viewer.post('/projects', { name: 'Mine' }).expect(403);
  });
  it('hides projects from people who are not members', async () => {
    const hidden = await createProject(c.owner, 'Hidden Project');
    for (const client of [c.manager, c.lead, c.dev, c.viewer]) await client.get(`/projects/${hidden.id}`).expect(404);
    expect((await c.dev.get('/projects')).body.data.items.map((project: { name: string }) => project.name)).toEqual(['Gamma Website']);
    expect((await c.dev.get('/search?q=hidden')).body.data.items).toEqual([]);
  });
  it('follows the workspace setting for project creation', async () => {
    await c.owner.patch(`/organizations/${c.owner.orgId}`, { managersCanCreateProjects: false }).expect(200);
    await c.manager.post('/projects', { name: 'Second' }).expect(403);
    await c.owner.patch(`/organizations/${c.owner.orgId}`, { managersCanCreateProjects: true }).expect(200);
    await c.dev.post('/projects', { name: 'Second' }).expect(403);
  });
  it('limits analytics to the right people', async () => {
    await c.dev.get('/analytics/organization').expect(403);
    await c.dev.get('/analytics/workload').expect(403);
    await c.dev.get(`/analytics/people/${c.lead.userId}`).expect(403);
    await c.dev.get(`/analytics/people/${c.dev.userId}`).expect(200);
    await c.dev.get(`/analytics/export?scope=project&projectId=${c.project.id}`).expect(403);
    await c.manager.get('/analytics/workload').expect(200);
    await c.owner.get('/analytics/organization').expect(200);
  });
  it('needs the exact name before deleting a project', async () => {
    const project = await createProject(c.manager, 'Short Lived');
    await c.manager.delete(`/projects/${project.id}`, { confirmName: 'nope' }).expect(400);
    await c.manager.delete(`/projects/${project.id}`, { confirmName: 'Short Lived' }).expect(200);
    await c.manager.get(`/projects/${project.id}`).expect(404);
    const history = (await c.owner.get('/activity?entityType=Project')).body.data.items;
    expect(history[0]).toMatchObject({ action: 'project.deleted', entityLabel: 'Short Lived' });
  });
});
