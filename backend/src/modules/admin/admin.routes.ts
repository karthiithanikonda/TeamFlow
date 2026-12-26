import { z } from 'zod';
import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { OrgStatus, UserStatus } from '../../generated/prisma/enums.js';
import { queueHealth } from '../../jobs/queue.js';
import { audit } from '../../services/audit.js';
import { emitTo, leaveRooms, rooms } from '../../services/realtime.js';
import { conflict, notFound } from '../../utils/errors.js';
import { searchField } from '../../utils/fields.js';
import { apiModule, idParam } from '../../utils/http.js';
import { pageArgs, pageQuery, pageResult } from '../../utils/pagination.js';
import { revokeSessions } from '../auth/auth.service.js';
import { platformSettings, savePlatformSetting } from './settings.service.js';

/** Platform administration. Super administrators see counts and accounts here, never the content of a workspace. */
export const adminModule = apiModule('/admin', 'Platform administration');
const permission = 'Super administrator';

adminModule.get('/overview', { access: 'admin', permission, summary: 'Platform numbers and system health' }, async () => {
  const startedAt = performance.now();
  await db.$queryRaw`SELECT 1`;
  const databaseMs = Math.round((performance.now() - startedAt) * 10) / 10;
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [users, newUsers, activeSessions, organizations, suspended, projects, tasks, messages, storage, jobs] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { createdAt: { gte: since } } }),
    db.userSession.count({ where: { expiresAt: { gt: new Date() } } }),
    db.organization.count(),
    db.organization.count({ where: { status: 'SUSPENDED' } }),
    db.project.count(),
    db.task.count(),
    db.message.count(),
    db.attachment.aggregate({ _sum: { sizeBytes: true }, _count: true }),
    queueHealth(),
  ]);
  return {
    totals: { users, newUsers, activeSessions, organizations, suspended, projects, tasks, messages, files: storage._count, storageBytes: storage._sum.sizeBytes ?? 0 },
    health: {
      databaseMs,
      redis: redis ? (redis.status === 'ready' ? 'connected' : 'unavailable') : 'not configured',
      jobs,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
      nodeVersion: process.version,
      emailDriver: env.EMAIL_DRIVER,
      storageDriver: env.STORAGE_DRIVER,
      aiConfigured: Boolean(env.AI_BASE_URL && env.AI_MODEL),
    },
  };
});

adminModule.get(
  '/organizations',
  { access: 'admin', permission, query: pageQuery.extend({ search: searchField, status: z.enum(OrgStatus).optional() }), summary: 'All organizations' },
  async ({ query }) => {
    const where = { status: query.status, name: query.search ? { contains: query.search, mode: 'insensitive' as const } : undefined };
    const [rows, total] = await db.$transaction([
      db.organization.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query),
        select: {
          id: true, name: true, slug: true, status: true, createdAt: true, _count: { select: { members: true, projects: true } },
          members: { where: { role: 'OWNER' }, take: 1, orderBy: { joinedAt: 'asc' }, select: { user: { select: { name: true, email: true } } } },
        },
      }),
      db.organization.count({ where }),
    ]);
    return pageResult(
      rows.map(({ _count, members, ...row }) => ({ ...row, memberCount: _count.members, projectCount: _count.projects, owner: members[0]?.user ?? null })),
      total,
      query,
    );
  },
);

adminModule.patch(
  '/organizations/:id',
  { access: 'admin', permission, params: idParam, body: z.object({ status: z.enum(OrgStatus) }), summary: 'Suspend or reactivate an organization' },
  async ({ ctx, params, body }) => {
    const organization = await db.organization.findUnique({ where: { id: params.id } });
    if (!organization) throw notFound('Organization');
    if (organization.status === body.status) return;
    await db.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: params.id }, data: { status: body.status } });
      await audit(
        {
          organizationId: params.id, actorId: ctx.user.id, action: body.status === 'SUSPENDED' ? 'organization.suspended' : 'organization.reactivated', entityType: 'Organization', entityId: params.id,
          entityLabel: organization.name, before: { status: organization.status }, after: { status: body.status },
        },
        tx,
      );
    });
    emitTo(rooms.org(params.id), 'session:changed', {});
    if (body.status === 'SUSPENDED') {
      // Live connections stop at once. REST calls are refused by the membership check.
      const [projects, conversations] = await Promise.all([
        db.project.findMany({ where: { organizationId: params.id }, select: { id: true } }),
        db.conversation.findMany({ where: { organizationId: params.id }, select: { id: true } }),
      ]);
      leaveRooms(rooms.org(params.id), [...projects.map(({ id }) => rooms.project(id)), ...conversations.map(({ id }) => rooms.conversation(id)), rooms.org(params.id)]);
    }
  },
);

adminModule.get(
  '/users',
  { access: 'admin', permission, query: pageQuery.extend({ search: searchField, status: z.enum(UserStatus).optional() }), summary: 'All accounts' },
  async ({ query }) => {
    const match = query.search ? { contains: query.search, mode: 'insensitive' as const } : undefined;
    const where = { status: query.status, ...(match ? { OR: [{ name: match }, { email: match }] } : {}) };
    const [rows, total] = await db.$transaction([
      db.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...pageArgs(query),
        select: { id: true, name: true, email: true, status: true, platformRole: true, emailVerifiedAt: true, lastLoginAt: true, createdAt: true, _count: { select: { memberships: true } } },
      }),
      db.user.count({ where }),
    ]);
    return pageResult(rows.map(({ _count, ...row }) => ({ ...row, organizationCount: _count.memberships })), total, query);
  },
);

adminModule.patch(
  '/users/:id',
  { access: 'admin', permission, params: idParam, body: z.object({ status: z.enum(UserStatus) }), summary: 'Disable or enable an account' },
  async ({ ctx, params, body }) => {
    if (params.id === ctx.user.id) throw conflict('You cannot disable your own account.', 'SELF_DISABLE');
    const user = await db.user.findUnique({ where: { id: params.id } });
    if (!user) throw notFound('User');
    if (user.status === body.status) return;
    await db.user.update({ where: { id: params.id }, data: { status: body.status } });
    await audit({ actorId: ctx.user.id, action: body.status === 'DISABLED' ? 'user.disabled' : 'user.enabled', entityType: 'User', entityId: params.id, entityLabel: user.name });
    if (body.status === 'DISABLED') await revokeSessions(params.id);
  },
);

adminModule.get('/settings', { access: 'admin', permission, summary: 'Platform settings' }, () => platformSettings());
adminModule.patch('/settings', { access: 'admin', permission, body: z.object({ registrationOpen: z.boolean() }), summary: 'Change platform settings' }, async ({ ctx, body }) => {
  await savePlatformSetting('registrationOpen', body.registrationOpen);
  await audit({ actorId: ctx.user.id, action: 'platform.settings_changed', entityType: 'Platform', after: body });
  return platformSettings();
});
