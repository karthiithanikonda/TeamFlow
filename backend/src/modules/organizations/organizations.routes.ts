import { z } from 'zod';
import { db } from '../../config/db.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { Availability, OrgRole } from '../../generated/prisma/enums.js';
import { uploadLimiter } from '../../middleware/rate-limit.js';
import { requireOrgPermission } from '../../services/access.js';
import { audit } from '../../services/audit.js';
import { discardStored, sendStored, singleFile, storeUpload } from '../../services/uploads.js';
import { notFound } from '../../utils/errors.js';
import { apiModule, idParam, RESPONSE_SENT } from '../../utils/http.js';
import { pageArgs, pageQuery, pageResult } from '../../utils/pagination.js';
import * as invitations from '../invitations/invitations.service.js';
import { emailField } from '../auth/auth.schemas.js';
import * as organizations from './organizations.service.js';

export const organizationsModule = apiModule('/organizations', 'Organizations');

const text = (max: number) => z.string().trim().max(max).nullish().transform((value) => value || null);
const website = z
  .union([z.literal(''), z.url({ protocol: /^https?$/, error: 'Enter a full address, for example https://example.com' }).max(200)])
  .nullish()
  .transform((value) => value || null);
const details = { description: text(500).optional(), website: website.optional(), industry: text(80).optional() };
const memberParams = z.object({ id: z.uuid(), userId: z.uuid() });

const isTimezone = (value: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

organizationsModule.post(
  '/',
  {
    access: 'user',
    permission: 'Any user with a confirmed email',
    status: 201,
    summary: 'Create an organization',
    body: z.object({ name: z.string().trim().min(2, 'Enter a name.').max(80), ...details }),
  },
  ({ ctx, body }) => organizations.createOrganization(ctx, body),
);

organizationsModule.get('/', { access: 'user', summary: 'Organizations I belong to' }, ({ ctx }) =>
  db.organization.findMany({
    where: { members: { some: { userId: ctx.user.id } } },
    select: { id: true, name: true, slug: true, status: true },
    orderBy: { name: 'asc' },
  }),
);

organizationsModule.get('/:id', { access: 'user', permission: 'Members', params: idParam, summary: 'Organization details' }, async ({ ctx, params }) =>
  organizations.getOrganization(await organizations.contextFor(ctx, params.id)),
);

organizationsModule.patch(
  '/:id',
  {
    access: 'user',
    permission: 'Owner, admin',
    params: idParam,
    summary: 'Update details and workspace settings',
    body: z.object({
      name: z.string().trim().min(2).max(80).optional(),
      ...details,
      timezone: z.string().refine(isTimezone, 'Unknown time zone.').optional(),
      managersCanCreateProjects: z.boolean().optional(),
      deadlineWarningDays: z.number().int().min(1).max(14).optional(),
    }),
  },
  async ({ ctx, params, body }) => organizations.updateOrganization(await organizations.contextFor(ctx, params.id), body),
);

organizationsModule.put(
  '/:id/logo',
  { access: 'user', permission: 'Owner, admin', params: idParam, summary: 'Upload the logo', use: [uploadLimiter, singleFile('file')], fileField: 'file' },
  async ({ ctx, params, req }) => {
    const org = await organizations.contextFor(ctx, params.id);
    requireOrgPermission(org, 'org.update');
    const { logoKey } = await db.organization.findUniqueOrThrow({ where: { id: org.orgId }, select: { logoKey: true } });
    const stored = await storeUpload(req.file, 'logos');
    await db.organization.update({ where: { id: org.orgId }, data: { logoKey: stored.storageKey } });
    await audit({ organizationId: org.orgId, actorId: ctx.user.id, action: 'organization.logo_changed', entityType: 'Organization', entityId: org.orgId, entityLabel: org.orgName });
    await discardStored([logoKey]);
  },
);

organizationsModule.get(
  '/:id/logo',
  { access: 'user', permission: 'Members', params: idParam, summary: 'Logo image', produces: 'image/*' },
  async ({ ctx, params, res }) => {
    const org = await organizations.contextFor(ctx, params.id);
    const { logoKey } = await db.organization.findUniqueOrThrow({ where: { id: org.orgId }, select: { logoKey: true } });
    if (!logoKey) throw notFound('Logo');
    await sendStored(res, { storageKey: logoKey, fileName: 'logo', mimeType: 'image/png' }, true);
    return RESPONSE_SENT;
  },
);

organizationsModule.get(
  '/:id/members',
  {
    access: 'user',
    permission: 'Members',
    params: idParam,
    summary: 'Employee directory',
    query: pageQuery.extend({
      search: z.string().trim().max(100).optional(),
      role: z.enum(OrgRole).optional(),
      availability: z.enum(Availability).optional(),
      teamId: z.uuid().optional(),
    }),
  },
  async ({ ctx, params, query }) => {
    const org = await organizations.contextFor(ctx, params.id);
    const where: Prisma.OrganizationMemberWhereInput = {
      organizationId: org.orgId,
      role: query.role,
      availability: query.availability,
      user: {
        ...(query.search
          ? { OR: [{ name: { contains: query.search, mode: 'insensitive' } }, { email: { contains: query.search, mode: 'insensitive' } }, { jobTitle: { contains: query.search, mode: 'insensitive' } }] }
          : {}),
        ...(query.teamId ? { teamMemberships: { some: { teamId: query.teamId } } } : {}),
      },
    };
    const [rows, total] = await db.$transaction([
      db.organizationMember.findMany({
        where,
        ...pageArgs(query),
        orderBy: { user: { name: 'asc' } },
        include: {
          user: {
            select: {
              ...organizations.personSelect,
              teamMemberships: { where: { team: { organizationId: org.orgId } }, select: { team: { select: { id: true, name: true } } } },
              _count: { select: { tasksAssigned: { where: { organizationId: org.orgId, status: { not: 'DONE' } } } } },
            },
          },
        },
      }),
      db.organizationMember.count({ where }),
    ]);
    const items = rows.map((row) => ({
      ...organizations.toPerson(row.user)!,
      role: row.role,
      availability: row.availability,
      weeklyCapacityHours: row.weeklyCapacityHours,
      joinedAt: row.joinedAt,
      teams: row.user.teamMemberships.map(({ team }) => team),
      openTasks: row.user._count.tasksAssigned,
    }));
    return pageResult(items, total, query);
  },
);

organizationsModule.patch(
  '/:id/members/:userId',
  {
    access: 'user',
    permission: 'Owner, admin. Everyone may change their own availability',
    params: memberParams,
    summary: 'Change role, availability or weekly capacity',
    body: z.object({
      role: z.enum(OrgRole).optional(),
      availability: z.enum(Availability).optional(),
      weeklyCapacityHours: z.number().int().min(1).max(80).optional(),
    }),
  },
  async ({ ctx, params, body }) => organizations.updateMember(await organizations.contextFor(ctx, params.id), params.userId, body),
);

organizationsModule.delete(
  '/:id/members/:userId',
  { access: 'user', permission: 'Owner, admin. Everyone may leave', params: memberParams, summary: 'Remove a member or leave' },
  async ({ ctx, params }) => organizations.removeMember(await organizations.contextFor(ctx, params.id), params.userId),
);

organizationsModule.get(
  '/:id/invitations',
  { access: 'user', permission: 'Owner, admin', params: idParam, summary: 'Open invitations' },
  async ({ ctx, params }) => invitations.listInvitations(await organizations.contextFor(ctx, params.id)),
);

organizationsModule.post(
  '/:id/invitations',
  {
    access: 'user',
    permission: 'Owner, admin',
    params: idParam,
    status: 201,
    summary: 'Invite someone by email',
    body: z.object({ email: emailField, role: z.enum(OrgRole).default('EMPLOYEE') }),
  },
  async ({ ctx, params, body }) => invitations.invite(await organizations.contextFor(ctx, params.id), body),
);

organizationsModule.delete(
  '/:id/invitations/:invitationId',
  { access: 'user', permission: 'Owner, admin', params: z.object({ id: z.uuid(), invitationId: z.uuid() }), summary: 'Cancel an invitation' },
  async ({ ctx, params }) => invitations.revoke(await organizations.contextFor(ctx, params.id), params.invitationId),
);
