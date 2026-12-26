import { db } from '../../config/db.js';
import type { Availability, OrgRole } from '../../generated/prisma/enums.js';
import { audit, diff } from '../../services/audit.js';
import { requireOrgPermission } from '../../services/access.js';
import { canAssignOrgRole } from '../../services/permissions.js';
import { disconnectRoom, emitTo, leaveRooms, rooms } from '../../services/realtime.js';
import { loadOrgContext } from '../../middleware/auth.js';
import type { OrgContext, UserContext } from '../../types/context.js';
import { conflict, forbidden, notFound } from '../../utils/errors.js';

export const personSelect = { id: true, name: true, email: true, jobTitle: true, avatarKey: true } as const;

/** Public shape of a person. The storage key stays on the server. */
export const toPerson = <T extends { id: string; name: string; email?: string; jobTitle?: string | null; avatarKey: string | null }>(user: T | null) =>
  user && { id: user.id, name: user.name, email: user.email, jobTitle: user.jobTitle, hasAvatar: Boolean(user.avatarKey) };

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40) || 'workspace';

export async function createOrganization(ctx: UserContext, input: { name: string; description?: string | null; website?: string | null; industry?: string | null }) {
  if (!ctx.user.emailVerified) throw forbidden('Confirm your email address before creating an organization.', 'EMAIL_NOT_VERIFIED');
  const base = slugify(input.name);
  const taken = await db.organization.count({ where: { slug: { startsWith: base } } });
  const slug = taken === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 7)}`;
  return db.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: { ...input, slug, members: { create: { userId: ctx.user.id, role: 'OWNER' } } },
    });
    await audit(
      { organizationId: organization.id, actorId: ctx.user.id, action: 'organization.created', entityType: 'Organization', entityId: organization.id, entityLabel: organization.name },
      tx,
    );
    return organization;
  });
}

/** Turns the :id in the address into a checked membership. The id must be one of the caller's own organizations. */
export const contextFor = (ctx: UserContext, organizationId: string) => loadOrgContext(ctx, organizationId);

export async function getOrganization(ctx: OrgContext) {
  const { logoKey, ...organization } = await db.organization.findUniqueOrThrow({
    where: { id: ctx.orgId },
    include: { _count: { select: { members: true, teams: true, projects: true } } },
  });
  return { ...organization, hasLogo: Boolean(logoKey), role: ctx.orgRole };
}

export interface OrganizationUpdate {
  name?: string;
  description?: string | null;
  website?: string | null;
  industry?: string | null;
  timezone?: string;
  managersCanCreateProjects?: boolean;
  deadlineWarningDays?: number;
}

export async function updateOrganization(ctx: OrgContext, input: OrganizationUpdate) {
  requireOrgPermission(ctx, 'org.update');
  await db.$transaction(async (tx) => {
    const current = await tx.organization.findUniqueOrThrow({ where: { id: ctx.orgId } });
    const change = diff(current, input);
    if (change.changed.length === 0) return;
    await tx.organization.update({ where: { id: ctx.orgId }, data: input });
    await audit(
      { organizationId: ctx.orgId, actorId: ctx.user.id, action: 'organization.updated', entityType: 'Organization', entityId: ctx.orgId, entityLabel: current.name, before: change.before, after: change.after },
      tx,
    );
  });
  return getOrganization(ctx);
}

async function findMember(ctx: OrgContext, userId: string) {
  const member = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: ctx.orgId, userId } },
    include: { user: { select: personSelect } },
  });
  if (!member) throw notFound('Member');
  return member;
}

async function requireAnotherOwner(ctx: OrgContext) {
  const owners = await db.organizationMember.count({ where: { organizationId: ctx.orgId, role: 'OWNER' } });
  if (owners <= 1) throw conflict('An organization needs at least one owner. Make someone else an owner first.', 'LAST_OWNER');
}

export async function updateMember(
  ctx: OrgContext,
  userId: string,
  input: { role?: OrgRole; availability?: Availability; weeklyCapacityHours?: number },
) {
  const member = await findMember(ctx, userId);
  const isSelf = userId === ctx.user.id;
  // People may set their own availability. Role and capacity belong to administrators.
  const onlyAvailability = input.role === undefined && input.weeklyCapacityHours === undefined;
  if (!(isSelf && onlyAvailability)) requireOrgPermission(ctx, 'members.manage');
  if (input.role && input.role !== member.role) {
    if (!canAssignOrgRole(ctx.orgRole, member.role, input.role)) throw forbidden('You cannot give or change this role.');
    if (member.role === 'OWNER') await requireAnotherOwner(ctx);
  }
  const change = diff({ role: member.role, availability: member.availability, weeklyCapacityHours: member.weeklyCapacityHours }, input);
  if (change.changed.length > 0) {
    await db.$transaction(async (tx) => {
      await tx.organizationMember.update({ where: { id: member.id }, data: input });
      await audit(
        { organizationId: ctx.orgId, actorId: ctx.user.id, action: 'member.updated', entityType: 'Member', entityId: userId, entityLabel: member.user.name, before: change.before, after: change.after },
        tx,
      );
    });
    emitTo(rooms.member(ctx.orgId, userId), 'session:changed', {});
    // A new role can close rooms that the old one opened. Reconnecting joins only what is still allowed.
    if (input.role) disconnectRoom(rooms.member(ctx.orgId, userId));
  }
  return { userId, role: input.role ?? member.role };
}

/** Removes someone from every part of the workspace in one transaction. Their open tasks become unassigned. */
export async function removeMember(ctx: OrgContext, userId: string) {
  const member = await findMember(ctx, userId);
  if (userId !== ctx.user.id) {
    requireOrgPermission(ctx, 'members.manage');
    if (!canAssignOrgRole(ctx.orgRole, member.role, 'EMPLOYEE')) throw forbidden('Only an owner can remove an owner.');
  }
  if (member.role === 'OWNER') await requireAnotherOwner(ctx);

  const conversations = await db.conversation.findMany({ where: { organizationId: ctx.orgId, members: { some: { userId } } }, select: { id: true } });
  const projects = await db.project.findMany({ where: { organizationId: ctx.orgId }, select: { id: true } });
  await db.$transaction(async (tx) => {
    await tx.task.updateMany({ where: { organizationId: ctx.orgId, assigneeId: userId, status: { not: 'DONE' } }, data: { assigneeId: null } });
    await tx.projectMember.deleteMany({ where: { userId, project: { organizationId: ctx.orgId } } });
    await tx.project.updateMany({ where: { organizationId: ctx.orgId, managerId: userId }, data: { managerId: null } });
    await tx.teamMember.deleteMany({ where: { userId, team: { organizationId: ctx.orgId } } });
    await tx.team.updateMany({ where: { organizationId: ctx.orgId, leadId: userId }, data: { leadId: null } });
    await tx.organizationMember.delete({ where: { id: member.id } });
    await audit(
      { organizationId: ctx.orgId, actorId: ctx.user.id, action: 'member.removed', entityType: 'Member', entityId: userId, entityLabel: member.user.name, before: { role: member.role } },
      tx,
    );
  });
  emitTo(rooms.member(ctx.orgId, userId), 'session:changed', {});
  leaveRooms(rooms.member(ctx.orgId, userId), [
    rooms.org(ctx.orgId),
    ...projects.map(({ id }) => rooms.project(id)),
    ...conversations.map(({ id }) => rooms.conversation(id)),
    rooms.member(ctx.orgId, userId),
  ]);
}
