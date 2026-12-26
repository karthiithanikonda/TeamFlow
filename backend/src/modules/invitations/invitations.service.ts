import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import type { OrgRole } from '../../generated/prisma/enums.js';
import { enqueue } from '../../jobs/queue.js';
import { requireOrgPermission } from '../../services/access.js';
import { audit } from '../../services/audit.js';
import { notify } from '../../services/notifications.js';
import { canAssignOrgRole } from '../../services/permissions.js';
import type { OrgContext, UserContext } from '../../types/context.js';
import { hashToken, randomToken } from '../../utils/crypto.js';
import { DAY_MS } from '../../utils/dates.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';

const INVITE_DAYS = 7;

export async function listInvitations(ctx: OrgContext) {
  requireOrgPermission(ctx, 'members.invite');
  return db.invitation.findMany({
    where: { organizationId: ctx.orgId, status: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    select: { id: true, email: true, role: true, expiresAt: true, createdAt: true, invitedBy: { select: { name: true } } },
  });
}

export async function invite(ctx: OrgContext, input: { email: string; role: OrgRole }) {
  requireOrgPermission(ctx, 'members.invite');
  if (!canAssignOrgRole(ctx.orgRole, null, input.role)) throw forbidden('You cannot invite someone with this role.');
  const existing = await db.user.findUnique({
    where: { email: input.email },
    select: { id: true, memberships: { where: { organizationId: ctx.orgId }, select: { id: true } } },
  });
  if (existing?.memberships.length) throw conflict('This person is already a member.', 'ALREADY_MEMBER');

  const token = randomToken();
  const invitation = await db.$transaction(async (tx) => {
    // A new invitation replaces the old one, so only the latest link works.
    await tx.invitation.updateMany({ where: { organizationId: ctx.orgId, email: input.email, status: 'PENDING' }, data: { status: 'REVOKED' } });
    const created = await tx.invitation.create({
      data: { ...input, organizationId: ctx.orgId, invitedById: ctx.user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + INVITE_DAYS * DAY_MS) },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
    });
    await audit(
      { organizationId: ctx.orgId, actorId: ctx.user.id, action: 'member.invited', entityType: 'Invitation', entityId: created.id, entityLabel: input.email, after: { role: input.role } },
      tx,
    );
    return created;
  });
  await enqueue('email', {
    to: input.email,
    subject: `${ctx.user.name} invited you to ${ctx.orgName}`,
    text: `${ctx.user.name} invited you to work with ${ctx.orgName} on TeamFlow. The link works for ${INVITE_DAYS} days.`,
    link: { label: 'Accept invitation', url: `${env.APP_URL}/invitations/accept?token=${token}` },
  });
  if (existing) {
    await notify({
      userIds: [existing.id],
      organizationId: null,
      type: 'ORG_INVITATION',
      title: `You are invited to join ${ctx.orgName}`,
      body: 'Open the invitation link in your email to accept.',
      dedupeKey: `invitation:${invitation.id}`,
    });
  }
  return invitation;
}

export async function revoke(ctx: OrgContext, invitationId: string) {
  requireOrgPermission(ctx, 'members.invite');
  const { count } = await db.invitation.updateMany({ where: { id: invitationId, organizationId: ctx.orgId, status: 'PENDING' }, data: { status: 'REVOKED' } });
  if (count === 0) throw notFound('Invitation');
}

const findOpen = async (token: string) => {
  const invitation = await db.invitation.findFirst({
    where: { tokenHash: hashToken(token), status: 'PENDING', expiresAt: { gt: new Date() }, organization: { status: 'ACTIVE' } },
    include: { organization: { select: { id: true, name: true } }, invitedBy: { select: { name: true } } },
  });
  if (!invitation) throw badRequest('This invitation is invalid, expired or already used. Ask for a new one.', 'BAD_TOKEN');
  return invitation;
};

/** What the invitation page shows before the person logs in. */
export async function preview(token: string) {
  const invitation = await findOpen(token);
  const hasAccount = (await db.user.count({ where: { email: invitation.email } })) > 0;
  return { email: invitation.email, role: invitation.role, organizationName: invitation.organization.name, invitedBy: invitation.invitedBy?.name ?? null, hasAccount };
}

export async function accept(ctx: UserContext, token: string) {
  const invitation = await findOpen(token);
  if (invitation.email !== ctx.user.email) {
    throw forbidden(`This invitation was sent to ${invitation.email}. Log in with that address to accept it.`, 'WRONG_ACCOUNT');
  }
  await db.$transaction(async (tx) => {
    const { count } = await tx.invitation.updateMany({ where: { id: invitation.id, status: 'PENDING' }, data: { status: 'ACCEPTED', acceptedAt: new Date() } });
    if (count === 0) throw badRequest('This invitation was already used.', 'BAD_TOKEN');
    await tx.organizationMember.upsert({
      where: { organizationId_userId: { organizationId: invitation.organizationId, userId: ctx.user.id } },
      create: { organizationId: invitation.organizationId, userId: ctx.user.id, role: invitation.role },
      update: {},
    });
    // The secret link reached this mailbox, which proves the address belongs to them.
    await tx.user.updateMany({ where: { id: ctx.user.id, emailVerifiedAt: null }, data: { emailVerifiedAt: new Date() } });
    await audit(
      { organizationId: invitation.organizationId, actorId: ctx.user.id, action: 'member.joined', entityType: 'Member', entityId: ctx.user.id, entityLabel: ctx.user.name, after: { role: invitation.role } },
      tx,
    );
  });
  return { organizationId: invitation.organizationId };
}
