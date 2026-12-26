import { db } from '../../config/db.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { requireProject, requireTask, visibleProjects } from '../../services/access.js';
import { orgCan } from '../../services/permissions.js';
import type { OrgContext } from '../../types/context.js';
import { forbidden } from '../../utils/errors.js';
import { pageArgs, pageResult, type PageQuery } from '../../utils/pagination.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';

const include = { actor: { select: personSelect } } satisfies Prisma.ActivityLogInclude;
type Row = Prisma.ActivityLogGetPayload<{ include: typeof include }>;

const toEntry = ({ actor, organizationId: _organizationId, ...row }: Row) => ({ ...row, actor: toPerson(actor) });

/** The whole organization's history is for administrators. Everyone else reads the history of projects they can see. */
export async function listActivity(ctx: OrgContext, filters: PageQuery & { projectId?: string; actorId?: string; entityType?: string; from?: Date | null; to?: Date | null }) {
  let projectScope: Prisma.ActivityLogWhereInput = {};
  if (filters.projectId) {
    await requireProject(ctx, filters.projectId);
    projectScope = { projectId: filters.projectId };
  } else if (!orgCan(ctx.orgRole, 'org.audit')) {
    if (ctx.orgRole === 'VIEWER') throw forbidden();
    const projects = await db.project.findMany({ where: visibleProjects(ctx), select: { id: true } });
    projectScope = { projectId: { in: projects.map(({ id }) => id) } };
  }
  const where: Prisma.ActivityLogWhereInput = {
    organizationId: ctx.orgId,
    ...projectScope,
    actorId: filters.actorId,
    entityType: filters.entityType,
    createdAt: filters.from || filters.to ? { gte: filters.from ?? undefined, lt: filters.to ? new Date(filters.to.getTime() + 86_400_000) : undefined } : undefined,
  };
  const [rows, total] = await db.$transaction([
    db.activityLog.findMany({ where, include, orderBy: { createdAt: 'desc' }, ...pageArgs(filters) }),
    db.activityLog.count({ where }),
  ]);
  return pageResult(rows.map(toEntry), total, filters);
}

export async function entityHistory(ctx: OrgContext, taskId: string) {
  await requireTask(ctx, taskId);
  const rows = await db.activityLog.findMany({ where: { organizationId: ctx.orgId, entityType: 'Task', entityId: taskId }, include, orderBy: { createdAt: 'desc' }, take: 200 });
  return rows.map(toEntry);
}
