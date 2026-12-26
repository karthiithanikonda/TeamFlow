import { db } from '../../config/db.js';
import { Prisma } from '../../generated/prisma/client.js';
import { TaskStatus } from '../../generated/prisma/enums.js';
import { requireOrgPermission, requireProject, visibleProjects } from '../../services/access.js';
import { orgCan, seesAllProjects } from '../../services/permissions.js';
import { assessRisk, assessWorkload } from '../../services/risk.js';
import type { OrgContext } from '../../types/context.js';
import { addDays, startOfDay } from '../../utils/dates.js';
import { forbidden, notFound } from '../../utils/errors.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';
import { listSprints } from '../sprints/sprints.service.js';

const MONTHS = 6;

async function taskNumbers(where: Prisma.TaskWhereInput) {
  const today = startOfDay();
  const [groups, overdue] = await Promise.all([
    db.task.groupBy({ by: ['status'], where, _count: true }),
    db.task.count({ where: { AND: [where, { status: { not: 'DONE' }, dueDate: { lt: today } }] } }),
  ]);
  const byStatus = Object.fromEntries(Object.values(TaskStatus).map((status) => [status, groups.find((group) => group.status === status)?._count ?? 0])) as Record<TaskStatus, number>;
  const total = Object.values(byStatus).reduce((sum, count) => sum + count, 0);
  return { byStatus, total, completed: byStatus.DONE, pending: total - byStatus.DONE, blocked: byStatus.BLOCKED, overdue };
}

/** Completed tasks per month for the last six months, including months with none. */
async function monthlyCompletion(orgId: string, filter: { projectIds?: string[]; userIds?: string[] } = {}) {
  const rows = await db.$queryRaw<{ month: string; count: number }[]>`
    WITH months AS (
      SELECT generate_series(date_trunc('month', now()) - make_interval(months => ${MONTHS - 1}::int), date_trunc('month', now()), interval '1 month') AS month
    )
    SELECT to_char(months.month, 'YYYY-MM') AS month, COUNT(t.id)::int AS count
    FROM months
    LEFT JOIN "Task" t
      ON date_trunc('month', t."completedAt") = months.month
     AND t."organizationId" = ${orgId}::uuid
     ${filter.projectIds ? Prisma.sql`AND t."projectId" = ANY(${filter.projectIds}::uuid[])` : Prisma.empty}
     ${filter.userIds ? Prisma.sql`AND t."assigneeId" = ANY(${filter.userIds}::uuid[])` : Prisma.empty}
    GROUP BY months.month
    ORDER BY months.month`;
  return rows;
}

export async function organizationAnalytics(ctx: OrgContext) {
  requireOrgPermission(ctx, 'org.analytics');
  const [employees, teams, projectGroups, tasks, monthly, projects] = await Promise.all([
    db.organizationMember.count({ where: { organizationId: ctx.orgId } }),
    db.team.count({ where: { organizationId: ctx.orgId } }),
    db.project.groupBy({ by: ['status'], where: { organizationId: ctx.orgId }, _count: true }),
    taskNumbers({ organizationId: ctx.orgId, project: { status: { not: 'ARCHIVED' } } }),
    monthlyCompletion(ctx.orgId),
    projectProgress(ctx),
  ]);
  const projectCount = (status: string) => projectGroups.find((group) => group.status === status)?._count ?? 0;
  return {
    totals: {
      employees,
      teams,
      projects: projectGroups.reduce((sum, group) => sum + group._count, 0),
      activeProjects: projectCount('ACTIVE'),
      completedProjects: projectCount('COMPLETED'),
      pendingTasks: tasks.pending,
      overdueTasks: tasks.overdue,
    },
    projectsByStatus: projectGroups.map((group) => ({ status: group.status, count: group._count })),
    tasks,
    monthlyCompletion: monthly,
    projects,
  };
}

/** Progress of each open project the caller can see. */
async function projectProgress(ctx: OrgContext, take = 50) {
  const projects = await db.project.findMany({
    where: { ...visibleProjects(ctx), status: { not: 'ARCHIVED' } },
    select: { id: true, key: true, name: true, status: true, dueDate: true },
    orderBy: { updatedAt: 'desc' },
    take,
  });
  const groups = await db.task.groupBy({ by: ['projectId', 'status'], where: { projectId: { in: projects.map(({ id }) => id) } }, _count: true });
  return projects.map((project) => {
    const own = groups.filter((group) => group.projectId === project.id);
    const total = own.reduce((sum, group) => sum + group._count, 0);
    const done = own.find((group) => group.status === 'DONE')?._count ?? 0;
    return { ...project, total, done, progress: total === 0 ? 0 : Math.round((done / total) * 100) };
  });
}

export async function projectAnalytics(ctx: OrgContext, projectId: string) {
  const { project } = await requireProject(ctx, projectId);
  const [tasks, monthly, members, sprints, byPriority, hours] = await Promise.all([
    taskNumbers({ projectId }),
    monthlyCompletion(ctx.orgId, { projectIds: [projectId] }),
    db.projectMember.count({ where: { projectId } }),
    listSprints(ctx, projectId),
    db.task.groupBy({ by: ['priority'], where: { projectId, status: { not: 'DONE' } }, _count: true }),
    db.task.aggregate({ where: { projectId }, _sum: { estimatedHours: true, actualHours: true } }),
  ]);
  return {
    project,
    tasks,
    progress: tasks.total === 0 ? 0 : Math.round((tasks.completed / tasks.total) * 100),
    members,
    hours: { estimated: hours._sum.estimatedHours ?? 0, actual: hours._sum.actualHours ?? 0 },
    openByPriority: byPriority.map((group) => ({ priority: group.priority, count: group._count })),
    monthlyCompletion: monthly,
    activeSprint: sprints.find((sprint) => sprint.status === 'ACTIVE') ?? null,
    sprints: sprints.slice(0, 8),
  };
}

export async function personalAnalytics(ctx: OrgContext, userId = ctx.user.id) {
  // Everyone sees their own numbers. Managers see the numbers of people they work with.
  if (userId !== ctx.user.id && !orgCan(ctx.orgRole, 'workload.view')) throw forbidden();
  const member = await db.organizationMember.findUnique({ where: { organizationId_userId: { organizationId: ctx.orgId, userId } }, include: { user: { select: personSelect } } });
  if (!member) throw notFound('Person');
  const where: Prisma.TaskWhereInput = { organizationId: ctx.orgId, assigneeId: userId, project: { ...visibleProjects(ctx), status: { not: 'ARCHIVED' } } };
  const today = startOfDay();
  const projects = await db.project.findMany({ where: visibleProjects(ctx), select: { id: true } });
  const [tasks, monthly, upcoming, open] = await Promise.all([
    taskNumbers(where),
    monthlyCompletion(ctx.orgId, { userIds: [userId], projectIds: projects.map(({ id }) => id) }),
    db.task.findMany({
      where: { ...where, status: { not: 'DONE' }, dueDate: { gte: today, lte: addDays(today, 14) } },
      orderBy: { dueDate: 'asc' },
      take: 10,
      include: { project: { select: { key: true, name: true } } },
    }),
    db.task.findMany({ where: { ...where, status: { not: 'DONE' } }, select: { status: true, dueDate: true, estimatedHours: true, actualHours: true } }),
  ]);
  return {
    person: { ...toPerson(member.user)!, role: member.role, availability: member.availability, weeklyCapacityHours: member.weeklyCapacityHours, joinedAt: member.joinedAt },
    tasks,
    monthlyCompletion: monthly,
    workload: assessWorkload(open, member.weeklyCapacityHours, member.availability),
    upcoming: upcoming.map((task) => ({ id: task.id, ref: `${task.project.key}-${task.number}`, title: task.title, dueDate: task.dueDate, status: task.status, priority: task.priority })),
  };
}

/** Workload of everyone the caller may plan for: the whole company for administrators, own projects for managers and leads. */
export async function workload(ctx: OrgContext, filters: { teamId?: string; projectId?: string } = {}) {
  requireOrgPermission(ctx, 'workload.view');
  if (filters.projectId) await requireProject(ctx, filters.projectId);
  const members = await db.organizationMember.findMany({
    where: {
      organizationId: ctx.orgId,
      role: { not: 'VIEWER' },
      user: {
        AND: [
          filters.teamId ? { teamMemberships: { some: { teamId: filters.teamId } } } : {},
          filters.projectId ? { projectMembership: { some: { projectId: filters.projectId } } } : {},
          seesAllProjects(ctx.orgRole) ? {} : { projectMembership: { some: { project: visibleProjects(ctx) } } },
        ],
      },
    },
    include: { user: { select: personSelect } },
    orderBy: { user: { name: 'asc' } },
  });
  // Load is about the whole person, so all their tasks count, but only as totals. No task titles are exposed.
  const tasks = await db.task.findMany({
    where: { organizationId: ctx.orgId, assigneeId: { in: members.map(({ userId }) => userId) }, status: { not: 'DONE' }, project: { status: { notIn: ['ARCHIVED', 'COMPLETED'] } } },
    select: { assigneeId: true, status: true, dueDate: true, estimatedHours: true, actualHours: true },
  });
  return members.map((member) => ({
    person: toPerson(member.user)!,
    role: member.role,
    availability: member.availability,
    weeklyCapacityHours: member.weeklyCapacityHours,
    ...assessWorkload(
      tasks.filter((task) => task.assigneeId === member.userId),
      member.weeklyCapacityHours,
      member.availability,
    ),
  }));
}

export async function teamAnalytics(ctx: OrgContext, teamId: string) {
  requireOrgPermission(ctx, 'workload.view');
  const team = await db.team.findFirst({ where: { id: teamId, organizationId: ctx.orgId }, include: { members: { select: { userId: true } } } });
  if (!team) throw notFound('Team');
  const userIds = team.members.map(({ userId }) => userId);
  const projects = await db.project.findMany({ where: { ...visibleProjects(ctx), status: { not: 'ARCHIVED' } }, select: { id: true } });
  const projectIds = projects.map(({ id }) => id);
  const where: Prisma.TaskWhereInput = { organizationId: ctx.orgId, assigneeId: { in: userIds }, projectId: { in: projectIds } };
  const [tasks, monthly, people, sprintRows] = await Promise.all([
    taskNumbers(where),
    monthlyCompletion(ctx.orgId, { userIds, projectIds }),
    workload(ctx, { teamId }),
    db.sprintTask.findMany({
      where: { task: where, sprint: { status: { not: 'PLANNED' } } },
      select: { completed: true, task: { select: { status: true } }, sprint: { select: { id: true, name: true, status: true, startDate: true } } },
    }),
  ]);
  const sprints = new Map<string, { id: string; name: string; status: string; startDate: Date; total: number; done: number }>();
  for (const row of sprintRows) {
    const entry = sprints.get(row.sprint.id) ?? { ...row.sprint, total: 0, done: 0 };
    entry.total += 1;
    if (row.completed ?? row.task.status === 'DONE') entry.done += 1;
    sprints.set(row.sprint.id, entry);
  }
  return {
    team: { id: team.id, name: team.name },
    tasks,
    monthlyCompletion: monthly,
    workload: people,
    sprints: [...sprints.values()].sort((a, b) => b.startDate.getTime() - a.startDate.getTime()).slice(0, 8),
  };
}

const RISK_ORDER = { high: 0, watch: 1, none: 2 } as const;

/** Tasks that may miss their deadline, with the reasons. */
export async function deadlineRisks(ctx: OrgContext, filters: { projectId?: string } = {}) {
  if (filters.projectId) await requireProject(ctx, filters.projectId);
  const org = await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { deadlineWarningDays: true } });
  const tasks = await db.task.findMany({
    where: {
      organizationId: ctx.orgId,
      projectId: filters.projectId,
      status: { not: 'DONE' },
      project: { ...visibleProjects(ctx), status: { in: ['PLANNING', 'ACTIVE'] } },
      OR: [{ dueDate: { not: null } }, { status: 'BLOCKED' }],
      // People without planning duties see the risks of their own tasks.
      assigneeId: orgCan(ctx.orgRole, 'workload.view') ? undefined : ctx.user.id,
    },
    include: { project: { select: { id: true, key: true, name: true } }, assignee: { select: personSelect } },
    orderBy: { dueDate: { sort: 'asc', nulls: 'last' } },
    take: 1000,
  });
  return tasks
    .map((task) => ({
      id: task.id,
      ref: `${task.project.key}-${task.number}`,
      title: task.title,
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate,
      project: task.project,
      assignee: toPerson(task.assignee),
      ...assessRisk(task, { warningDays: org.deadlineWarningDays }),
    }))
    .filter((task) => task.level !== 'none')
    .sort((a, b) => RISK_ORDER[a.level] - RISK_ORDER[b.level])
    .slice(0, 50);
}

export async function dashboard(ctx: OrgContext) {
  const [me, projects, risks] = await Promise.all([personalAnalytics(ctx), projectProgress(ctx, 6), deadlineRisks(ctx)]);
  return { me, projects, risks: risks.slice(0, 6), riskCount: risks.length, organization: orgCan(ctx.orgRole, 'org.analytics') ? (await organizationAnalytics(ctx)).totals : null };
}
