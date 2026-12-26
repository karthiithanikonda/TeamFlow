import { db } from '../config/db.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { ProjectRole } from '../generated/prisma/enums.js';
import type { OrgContext } from '../types/context.js';
import { forbidden, notFound } from '../utils/errors.js';
import { effectiveProjectRole, orgCan, projectCan, seesAllProjects, type OrgPermission, type ProjectPermission } from './permissions.js';

export function requireOrgPermission(ctx: OrgContext, permission: OrgPermission) {
  if (!orgCan(ctx.orgRole, permission)) throw forbidden();
}

/** Query filter for the projects a caller may see. Lists, search and analytics all start from this. */
export const visibleProjects = (ctx: OrgContext): Prisma.ProjectWhereInput => ({
  organizationId: ctx.orgId,
  ...(seesAllProjects(ctx.orgRole) ? {} : { members: { some: { userId: ctx.user.id } } }),
});

export interface ProjectAccess {
  project: { id: string; key: string; name: string; status: string };
  role: ProjectRole;
}

/** Loads a project inside the caller's organization and checks one permission on it. */
export async function requireProject(ctx: OrgContext, projectId: string, permission: ProjectPermission = 'project.view'): Promise<ProjectAccess> {
  const project = await db.project.findFirst({
    where: { id: projectId, organizationId: ctx.orgId },
    select: { id: true, key: true, name: true, status: true, members: { where: { userId: ctx.user.id }, select: { role: true } } },
  });
  const role = project && effectiveProjectRole(ctx.orgRole, project.members[0]?.role);
  // No access and no such project look the same from outside.
  if (!project || !role) throw notFound('Project');
  if (!projectCan(role, permission)) throw forbidden();
  return { project: { id: project.id, key: project.key, name: project.name, status: project.status }, role };
}

export async function requireTask(ctx: OrgContext, taskId: string, permission: ProjectPermission = 'project.view') {
  const task = await db.task.findFirst({ where: { id: taskId, organizationId: ctx.orgId } });
  if (!task) throw notFound('Task');
  const access = await requireProject(ctx, task.projectId, permission).catch((error) => {
    throw error.status === 404 ? notFound('Task') : error;
  });
  return { task, ...access, ref: `${access.project.key}-${task.number}`, isAssignee: task.assigneeId === ctx.user.id };
}
