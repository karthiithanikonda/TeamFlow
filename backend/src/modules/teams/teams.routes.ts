import { z } from 'zod';
import { db } from '../../config/db.js';
import { requireOrgPermission } from '../../services/access.js';
import { audit, diff } from '../../services/audit.js';
import { orgCan } from '../../services/permissions.js';
import type { OrgContext } from '../../types/context.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';
import { apiModule, idParam } from '../../utils/http.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';

export const teamsModule = apiModule('/teams', 'Teams');

const fields = {
  name: z.string().trim().min(2, 'Enter a team name.').max(60),
  description: z.string().trim().max(300).nullish().transform((value) => value || null),
  leadId: z.uuid().nullish(),
};
const include = {
  lead: { select: personSelect },
  members: { include: { user: { select: personSelect } }, orderBy: { joinedAt: 'asc' as const } },
};

async function findTeam(ctx: OrgContext, id: string) {
  const team = await db.team.findFirst({ where: { id, organizationId: ctx.orgId }, include });
  if (!team) throw notFound('Team');
  return team;
}

const toTeam = (team: Awaited<ReturnType<typeof findTeam>>) => ({
  id: team.id,
  name: team.name,
  description: team.description,
  createdAt: team.createdAt,
  lead: toPerson(team.lead),
  members: team.members.map(({ user, joinedAt }) => ({ ...toPerson(user)!, joinedAt })),
});

async function requireOrgMember(ctx: OrgContext, userId: string) {
  const member = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } } });
  if (!member) throw badRequest('This person is not a member of the organization.', 'NOT_ORG_MEMBER');
}

/** Administrators manage every team. A team leader may manage the members of the team they lead. */
function requireTeamManager(ctx: OrgContext, team: { leadId: string | null }) {
  if (!orgCan(ctx.orgRole, 'teams.manage') && !(ctx.orgRole === 'TEAM_LEADER' && team.leadId === ctx.user.id)) throw forbidden();
}

teamsModule.get('/', { access: 'org', summary: 'All teams' }, async ({ ctx }) =>
  (await db.team.findMany({ where: { organizationId: ctx.orgId }, include, orderBy: { name: 'asc' } })).map(toTeam),
);

teamsModule.get('/:id', { access: 'org', params: idParam, summary: 'One team' }, async ({ ctx, params }) => toTeam(await findTeam(ctx, params.id)));

teamsModule.post(
  '/',
  { access: 'org', permission: 'Owner, admin', status: 201, body: z.object(fields), summary: 'Create a team' },
  async ({ ctx, body }) => {
    requireOrgPermission(ctx, 'teams.manage');
    if (body.leadId) await requireOrgMember(ctx, body.leadId);
    const team = await db.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: { ...body, organizationId: ctx.orgId, members: body.leadId ? { create: { userId: body.leadId } } : undefined },
      });
      await audit({ organizationId: ctx.orgId, actorId: ctx.user.id, action: 'team.created', entityType: 'Team', entityId: created.id, entityLabel: created.name }, tx);
      return created;
    });
    return toTeam(await findTeam(ctx, team.id));
  },
);

teamsModule.patch(
  '/:id',
  { access: 'org', permission: 'Owner, admin', params: idParam, body: z.object(fields).partial(), summary: 'Edit a team' },
  async ({ ctx, params, body }) => {
    requireOrgPermission(ctx, 'teams.manage');
    const team = await findTeam(ctx, params.id);
    if (body.leadId) await requireOrgMember(ctx, body.leadId);
    const change = diff({ name: team.name, description: team.description, leadId: team.leadId }, body);
    await db.$transaction(async (tx) => {
      await tx.team.update({ where: { id: team.id }, data: body });
      if (body.leadId) {
        await tx.teamMember.upsert({ where: { teamId_userId: { teamId: team.id, userId: body.leadId } }, create: { teamId: team.id, userId: body.leadId }, update: {} });
      }
      if (change.changed.length > 0) {
        await audit({ organizationId: ctx.orgId, actorId: ctx.user.id, action: 'team.updated', entityType: 'Team', entityId: team.id, entityLabel: team.name, before: change.before, after: change.after }, tx);
      }
    });
    return toTeam(await findTeam(ctx, team.id));
  },
);

teamsModule.delete('/:id', { access: 'org', permission: 'Owner, admin', params: idParam, summary: 'Delete a team' }, async ({ ctx, params }) => {
  requireOrgPermission(ctx, 'teams.manage');
  const team = await findTeam(ctx, params.id);
  await db.$transaction(async (tx) => {
    await tx.team.delete({ where: { id: team.id } });
    await audit({ organizationId: ctx.orgId, actorId: ctx.user.id, action: 'team.deleted', entityType: 'Team', entityId: team.id, entityLabel: team.name }, tx);
  });
});

teamsModule.post(
  '/:id/members',
  { access: 'org', permission: 'Owner, admin, leader of the team', params: idParam, body: z.object({ userId: z.uuid() }), status: 201, summary: 'Add a team member' },
  async ({ ctx, params, body }) => {
    const team = await findTeam(ctx, params.id);
    requireTeamManager(ctx, team);
    await requireOrgMember(ctx, body.userId);
    await db.teamMember.upsert({ where: { teamId_userId: { teamId: team.id, userId: body.userId } }, create: { teamId: team.id, userId: body.userId }, update: {} });
    await audit({ organizationId: ctx.orgId, actorId: ctx.user.id, action: 'team.member_added', entityType: 'Team', entityId: team.id, entityLabel: team.name, after: { userId: body.userId } });
    return toTeam(await findTeam(ctx, team.id));
  },
);

teamsModule.delete(
  '/:id/members/:userId',
  { access: 'org', permission: 'Owner, admin, leader of the team', params: z.object({ id: z.uuid(), userId: z.uuid() }), summary: 'Remove a team member' },
  async ({ ctx, params }) => {
    const team = await findTeam(ctx, params.id);
    requireTeamManager(ctx, team);
    await db.$transaction([
      db.teamMember.deleteMany({ where: { teamId: team.id, userId: params.userId } }),
      db.team.updateMany({ where: { id: team.id, leadId: params.userId }, data: { leadId: null } }),
    ]);
    await audit({ organizationId: ctx.orgId, actorId: ctx.user.id, action: 'team.member_removed', entityType: 'Team', entityId: team.id, entityLabel: team.name, before: { userId: params.userId } });
  },
);
