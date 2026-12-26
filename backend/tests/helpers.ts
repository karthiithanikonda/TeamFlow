import request from 'supertest';
import { createApp } from '../src/app.js';
import { db } from '../src/config/db.js';
import type { OrgRole, ProjectRole } from '../src/generated/prisma/enums.js';
import { devInbox } from '../src/services/email.js';

export const app = createApp();
export const PASSWORD = 'correct-horse-42';

export async function resetDatabase() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map(({ tablename }) => `"${tablename}"`).join(', ')} CASCADE`);
  devInbox.length = 0;
}

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';

/** A logged-in browser: keeps its cookie, CSRF token and chosen organization. */
export class Client {
  cookie = '';
  csrf = '';
  userId = '';
  orgId = '';

  constructor(readonly email: string) {}

  absorb(response: request.Response) {
    const cookie = response.get('Set-Cookie')?.[0]?.split(';')[0];
    if (cookie) this.cookie = cookie;
    this.csrf = response.body.data.csrfToken;
    this.userId = response.body.data.user.id;
    return this;
  }

  call(method: Method, path: string, orgId = this.orgId) {
    const call = request(app)[method](`/api/v1${path}`).set('Cookie', this.cookie).set('X-CSRF-Token', this.csrf);
    return orgId ? call.set('X-Organization-Id', orgId) : call;
  }
  get = (path: string) => this.call('get', path);
  post = (path: string, body: object = {}) => this.call('post', path).send(body);
  patch = (path: string, body: object = {}) => this.call('patch', path).send(body);
  put = (path: string, body: object = {}) => this.call('put', path).send(body);
  delete = (path: string, body: object = {}) => this.call('delete', path).send(body);
}

export const post = (path: string, body: object) => request(app).post(`/api/v1${path}`).send(body);

export async function signUp(name: string, options: { verified?: boolean } = {}) {
  const client = new Client(`${name.toLowerCase().replace(/\W/g, '.')}@example.com`);
  client.absorb(await post('/auth/register', { name, email: client.email, password: PASSWORD }).expect(201));
  if (options.verified ?? true) await post('/auth/verify-email', { token: tokenFor(client.email, 'verify-email') }).expect(200);
  return client;
}

/** Reads the newest link of a kind from the development inbox, like a person opening their mail. */
export function tokenFor(email: string, page: string) {
  const mail = devInbox.find((message) => message.to === email && message.link?.url.includes(page));
  if (!mail) throw new Error(`No ${page} email for ${email}`);
  return new URL(mail.link!.url).searchParams.get('token')!;
}

export async function createOrg(owner: Client, name: string) {
  const { body } = await owner.post('/organizations', { name }).expect(201);
  owner.orgId = body.data.id;
  return owner.orgId;
}

export async function join(admin: Client, name: string, role: OrgRole) {
  const client = await signUp(name);
  await admin.post(`/organizations/${admin.orgId}/invitations`, { email: client.email, role }).expect(201);
  await client.post('/invitations/accept', { token: tokenFor(client.email, 'invitations/accept') }).expect(200);
  client.orgId = admin.orgId;
  return client;
}

export async function createProject(manager: Client, name: string, members: [Client, ProjectRole][] = []) {
  const { body } = await manager.post('/projects', { name, status: 'ACTIVE' }).expect(201);
  for (const [client, role] of members) await manager.put(`/projects/${body.data.id}/members/${client.userId}`, { role }).expect(200);
  return body.data as { id: string; key: string; conversationId: string };
}

export async function createTask(manager: Client, projectId: string, fields: object = {}) {
  const { body } = await manager.post('/tasks', { projectId, title: 'Build login page', ...fields }).expect(201);
  return body.data as { id: string; ref: string };
}

export const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** A company with one person in every role and one project. */
export async function company(prefix: string) {
  const owner = await signUp(`${prefix} Owner`);
  await createOrg(owner, `${prefix} Company`);
  const manager = await join(owner, `${prefix} Manager`, 'PROJECT_MANAGER');
  const lead = await join(owner, `${prefix} Lead`, 'TEAM_LEADER');
  const dev = await join(owner, `${prefix} Dev`, 'EMPLOYEE');
  const viewer = await join(owner, `${prefix} Viewer`, 'VIEWER');
  const project = await createProject(manager, `${prefix} Website`, [[lead, 'LEAD'], [dev, 'MEMBER'], [viewer, 'VIEWER']]);
  return { owner, manager, lead, dev, viewer, project };
}
