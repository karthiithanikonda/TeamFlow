import { db } from '../../config/db.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Priority, ProjectRole, ProjectStatus } from '../../generated/prisma/enums.js';
import { requireOrgPermission, requireProject, visibleProjects } from '../../services/access.js';
import { audit, diff } from '../../services/audit.js';
import { notify } from '../../services/notifications.js';
import { effectiveProjectRole, projectPermissionsOf } from '../../services/permissions.js';
import { emitTo, leaveRooms, rooms } from '../../services/realtime.js';
import { discardStored } from '../../services/uploads.js';
import type { OrgContext } from '../../types/context.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { pageArgs, pageResult, type PageQuery } from '../../utils/pagination.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';

export interface ProjectInput {
  name: string;
  key?: string;
  description?: string | null;
  status?: ProjectStatus;
  priority?: Priority;
  managerId?: string | null;
  startDate?: Date | null;
  dueDate?: Date | null;
}

export interface ProjectFilters extends PageQuery {
  search?: string;
  status?: ProjectStatus;
  priority?: Priority;
  includeArchived?: boolean;
  sort: 'name' | 'dueDate' | 'createdAt' | 'updatedAt' | 'priority';
  order: 'asc' | 'desc';
}

const summaryInclude = {
  owner: { select: personSelect },
  manager: { select: personSelect },
  _count: { select: { members: true, tasks: true } },
} satisfies Prisma.ProjectInclude;

type ProjectSummary = Prisma.ProjectGetPayload<{ include: typeof summaryInclude }>;

const toSummary = (project: ProjectSummary, doneTasks: number) => ({
  id: project.id,
  key: project.key,
  name: project.name,
  description: project.description,
  status: project.status,
  priority: project.priority,
  startDate: project.startDate,
  dueDate: project.dueDate,
  completedAt: project.completedAt,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
  owner: toPerson(project.owner),
  manager: toPerson(project.manager),
  memberCount: project._count.members,
  taskCount: project._count.tasks,
  doneCount: doneTasks,
  progress: project._count.tasks === 0 ? 0 : Math.round((doneTasks / project._count.tasks) * 100),
});

async function doneCounts(projectIds: string[]) {
  const groups = await db.task.groupBy({ by: ['projectId'], where: { projectId: { in: projectIds }, status: 'DONE' }, _count: true });
  return new Map(groups.map((group) => [group.projectId, group._count]));
}

export async function listProjects(ctx: OrgContext, filters: ProjectFilters) {
  const where: Prisma.ProjectWhereInput = {
    ...visibleProjects(ctx),
    status: filters.status ?? (filters.includeArchived ? undefined : { not: 'ARCHIVED' }),
    priority: filters.priority,
    ...(filters.search
      ? { OR: [{ name: { contains: filters.search, mode: 'insensitive' } }, { key: { contains: filters.search, mode: 'insensitive' } }, { description: { contains: filters.search, mode: 'insensitive' } }] }
      : {}),
  };
  const sort = filters.sort === 'dueDate' ? { dueDate: { sort: filters.order, nulls: 'last' as const } } : { [filters.sort]: filters.order };
  const [projects, total] = await db.$transaction([
    db.project.findMany({ where, include: summaryInclude, orderBy: [sort, { id: 'asc' }], ...pageArgs(filters) }),
    db.project.count({ where }),
  ]);
  const done = await doneCounts(projects.map((project) => project.id));
  return pageResult(
    projects.map((project) => toSummary(project, done.get(project.id) ?? 0)),
    total,
    filters,
  );
}

export async function getProject(ctx: OrgContext, projectId: string) {
  const { role } = await requireProject(ctx, projectId);
  const project = await db.project.findUniqueOrThrow({ where: { id: projectId }, include: { ...summaryInclude, conversation: { select: { id: true } } } });
  const done = await doneCounts([projectId]);
  return {
    ...toSummary(project, done.get(projectId) ?? 0),
    conversationId: project.conversation?.id ?? null,
    role,
    permissions: projectPermissionsOf(role),
  };
}

/** Members of the organization who are not read-only viewers. Used for managers and assignees. */
async function requireWorkingMember(ctx: OrgContext, userId: string) {
  const member = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } } });
  if (!member) throw badRequest('This person is not a member of the organization.', 'NOT_ORG_MEMBER');
  return member;
}

const deriveKey = (name: string) => {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').split(' ').filter(Boolean);
  const initials = words.length > 1 ? words.map((word) => word[0]).join('') : (words[0] ?? 'PROJECT').slice(0, 4);
  return initials.slice(0, 5).padEnd(2, 'X').replace(/^[0-9]/, 'P');
};

async function freeKey(orgId: string, wanted: string) {
  const used = new Set((await db.project.findMany({ where: { organizationId: orgId, key: { startsWith: wanted } }, select: { key: true } })).map(({ key }) => key));
  if (!used.has(wanted)) return wanted;
  for (let suffix = 2; ; suffix += 1) if (!used.has(`${wanted}${suffix}`)) return `${wanted}${suffix}`;
}

export async function createProject(ctx: OrgContext, input: ProjectInput) {
  requireOrgPermission(ctx, 'projects.create');
  if (ctx.orgRole === 'PROJECT_MANAGER') {
    const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { managersCanCreateProjects: true } });
    if (!org.managersCanCreateProjects) throw forbidden('Only owners and admins can create projects in this workspace.');
  }
  const managerId = input.managerId ?? ctx.user.id;
  const manager = await requireWorkingMember(ctx, managerId);
  if (manager.role === 'VIEWER') throw badRequest('A viewer cannot manage a project.', 'VIEWER_READ_ONLY');
  if (input.key && (await db.project.count({ where: { organizationId: ctx.orgId, key: input.key } }))) {
    throw conflict('Another project already uses this key.', 'KEY_TAKEN');
  }
  const key = input.key ?? (await freeKey(ctx.orgId, deriveKey(input.name)));

  const project = await db.$transaction(async (tx) => {
    const created = await tx.project.create({
      data: {
        ...input,
        key,
        managerId,
        ownerId: ctx.user.id,
        organizationId: ctx.orgId,
        completedAt: input.status === 'COMPLETED' ? new Date() : null,
        members: { create: [...new Set([ctx.user.id, managerId])].map((userId) => ({ userId, role: 'MANAGER' as const })) },
        // Every project gets its own chat from the start.
        conversation: { create: { organizationId: ctx.orgId, type: 'PROJECT' } },
      },
    });
    await audit(
      { organizationId: ctx.orgId, projectId: created.id, actorId: ctx.user.id, action: 'project.created', entityType: 'Project', entityId: created.id, entityLabel: created.name },
      tx,
    );
    return created;
  });
  await notify({
    userIds: [managerId],
    actorId: ctx.user.id,
    organizationId: ctx.orgId,
    type: 'PROJECT_MEMBER',
    title: `You manage the project ${project.name}`,
    link: `/projects/${project.id}`,
    dedupeKey: `project-manager:${project.id}:${managerId}`,
  });
  emitTo(rooms.org(ctx.orgId), 'project:changed', { projectId: project.id });
  return getProject(ctx, project.id);
}

export async function updateProject(ctx: OrgContext, projectId: string, input: Partial<ProjectInput>) {
  await requireProject(ctx, projectId, 'project.update');
  const current = await db.project.findUniqueOrThrow({ where: { id: projectId } });
  const startDate = input.startDate === undefined ? current.startDate : input.startDate;
  const dueDate = input.dueDate === undefined ? current.dueDate : input.dueDate;
  if (startDate && dueDate && startDate > dueDate) throw badRequest('The due date must be on or after the start date.', 'DATES_OUT_OF_ORDER');
  if (input.managerId) {
    const manager = await requireWorkingMember(ctx, input.managerId);
    if (manager.role === 'VIEWER') throw badRequest('A viewer cannot manage a project.', 'VIEWER_READ_ONLY');
  }
  if (input.key && input.key !== current.key && (await db.project.count({ where: { organizationId: ctx.orgId, key: input.key } }))) {
    throw conflict('Another project already uses this key.', 'KEY_TAKEN');
  }
  const { before, after, changed } = diff(current, input);
  if (changed.length === 0) return getProject(ctx, projectId);

  const statusChanged = changed.includes('status');
  await db.$transaction(async (tx) => {
    await tx.project.update({
      where: { id: projectId },
      data: { ...input, ...(statusChanged && input.status !== 'ARCHIVED' ? { completedAt: input.status === 'COMPLETED' ? new Date() : null } : {}) },
    });
    if (input.managerId) {
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId, userId: input.managerId } },
        create: { projectId, userId: input.managerId, role: 'MANAGER' },
        update: { role: 'MANAGER' },
      });
    }
    await audit(
      { organizationId: ctx.orgId, projectId, actorId: ctx.user.id, action: statusChanged ? 'project.status_changed' : 'project.updated', entityType: 'Project', entityId: projectId, entityLabel: current.name, before, after },
      tx,
    );
  });
  if (statusChanged) {
    const members = await db.projectMember.findMany({ where: { projectId }, select: { userId: true } });
    await notify({
      userIds: members.map(({ userId }) => userId),
      actorId: ctx.user.id,
      organizationId: ctx.orgId,
      type: 'PROJECT_STATUS',
      title: `${current.name} is now ${input.status!.toLowerCase().replace('_', ' ')}`,
      link: `/projects/${projectId}`,
      dedupeKey: `project-status:${projectId}:${input.status}:${Date.now()}`,
    });
  }
  emitTo([rooms.project(projectId), rooms.org(ctx.orgId)], 'project:changed', { projectId });
  return getProject(ctx, projectId);
}

export async function deleteProject(ctx: OrgContext, projectId: string, confirmName: string) {
  const { project } = await requireProject(ctx, projectId, 'project.delete');
  if (confirmName !== project.name) throw badRequest('Type the exact project name to delete it.', 'CONFIRMATION_MISMATCH');
  const files = await db.attachment.findMany({
    where: { OR: [{ projectId }, { conversation: { projectId } }] },
    select: { storageKey: true },
  });
  await db.$transaction(async (tx) => {
    await tx.attachment.deleteMany({ where: { projectId } });
    await tx.project.delete({ where: { id: projectId } });
    await audit({ organizationId: ctx.orgId, projectId, actorId: ctx.user.id, action: 'project.deleted', entityType: 'Project', entityId: projectId, entityLabel: project.name }, tx);
  });
  await discardStored(files.map(({ storageKey }) => storageKey));
  emitTo([rooms.project(projectId), rooms.org(ctx.orgId)], 'project:changed', { projectId, deleted: true });
}

export async function listMembers(ctx: OrgContext, projectId: string) {
  await requireProject(ctx, projectId);
  const members = await db.projectMember.findMany({
    where: { projectId },
    orderBy: { user: { name: 'asc' } },
    include: { user: { select: { ...personSelect, memberships: { where: { organizationId: ctx.orgId }, select: { role: true, availability: true } } } } },
  });
  return members.map(({ user, role, joinedAt }) => ({
    ...toPerson(user)!,
    role: effectiveProjectRole(user.memberships[0]?.role ?? 'VIEWER', role) ?? role,
    availability: user.memberships[0]?.availability ?? 'AVAILABLE',
    joinedAt,
  }));
}

export async function setMember(ctx: OrgContext, projectId: string, userId: string, role: ProjectRole) {
  const { project } = await requireProject(ctx, projectId, 'project.members');
  const member = await requireWorkingMember(ctx, userId);
  if (member.role === 'VIEWER' && role !== 'VIEWER') throw badRequest('This person is a viewer in the organization, so they can only view projects.', 'VIEWER_READ_ONLY');
  const existing = await db.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } });
  if (existing?.role === role) return;
  await db.$transaction(async (tx) => {
    await tx.projectMember.upsert({ where: { projectId_userId: { projectId, userId } }, create: { projectId, userId, role }, update: { role } });
    await audit(
      {
        organizationId: ctx.orgId, projectId, actorId: ctx.user.id, action: existing ? 'project.member_role_changed' : 'project.member_added',
        entityType: 'Project', entityId: projectId, entityLabel: project.name, before: existing ? { userId, role: existing.role } : undefined, after: { userId, role },
      },
      tx,
    );
  });
  if (!existing) {
    await notify({
      userIds: [userId],
      actorId: ctx.user.id,
      organizationId: ctx.orgId,
      type: 'PROJECT_MEMBER',
      title: `You were added to ${project.name}`,
      link: `/projects/${projectId}`,
      dedupeKey: `project-member:${projectId}:${userId}:${Date.now()}`,
    });
  }
  emitTo([rooms.project(projectId), rooms.member(ctx.orgId, userId)], 'project:changed', { projectId });
}

export async function removeMember(ctx: OrgContext, projectId: string, userId: string) {
  const { project } = await requireProject(ctx, projectId, userId === ctx.user.id ? 'project.view' : 'project.members');
  const membership = await db.projectMember.findUnique({ where: { projectId_userId: { projectId, userId } } });
  if (!membership) throw notFound('Member');
  if (membership.role === 'MANAGER' && (await db.projectMember.count({ where: { projectId, role: 'MANAGER' } })) <= 1) {
    throw conflict('A project needs at least one manager.', 'LAST_MANAGER');
  }
  await db.$transaction(async (tx) => {
    await tx.task.updateMany({ where: { projectId, assigneeId: userId, status: { not: 'DONE' } }, data: { assigneeId: null } });
    await tx.project.updateMany({ where: { id: projectId, managerId: userId }, data: { managerId: null } });
    await tx.projectMember.delete({ where: { projectId_userId: { projectId, userId } } });
    await audit({ organizationId: ctx.orgId, projectId, actorId: ctx.user.id, action: 'project.member_removed', entityType: 'Project', entityId: projectId, entityLabel: project.name, before: { userId, role: membership.role } }, tx);
  });
  emitTo([rooms.project(projectId), rooms.member(ctx.orgId, userId)], 'project:changed', { projectId });
  const orgMember = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } } });
  if (orgMember && !effectiveProjectRole(orgMember.role, null)) {
    const conversation = await db.conversation.findUnique({ where: { projectId }, select: { id: true } });
    leaveRooms(rooms.member(ctx.orgId, userId), [rooms.project(projectId), ...(conversation ? [rooms.conversation(conversation.id)] : [])]);
  }
}
