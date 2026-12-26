import { db } from '../../config/db.js';
import { requireProject } from '../../services/access.js';
import { audit, diff } from '../../services/audit.js';
import { notify } from '../../services/notifications.js';
import type { ProjectPermission } from '../../services/permissions.js';
import { emitTo, rooms } from '../../services/realtime.js';
import type { OrgContext } from '../../types/context.js';
import { addDays, isoDay, startOfDay } from '../../utils/dates.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';

export interface SprintInput {
  name: string;
  goal?: string | null;
  startDate: Date;
  endDate: Date;
}

const taskFacts = { select: { completed: true, addedAt: true, task: { select: { status: true, estimatedHours: true, completedAt: true } } } } as const;

async function findSprint(ctx: OrgContext, sprintId: string, permission: ProjectPermission = 'project.view') {
  const sprint = await db.sprint.findFirst({ where: { id: sprintId, project: { organizationId: ctx.orgId } }, include: { tasks: taskFacts } });
  if (!sprint) throw notFound('Sprint');
  const access = await requireProject(ctx, sprint.projectId, permission);
  return { sprint, ...access };
}

type SprintRow = Awaited<ReturnType<typeof findSprint>>['sprint'];

const toSprint = ({ tasks, ...sprint }: SprintRow) => {
  // A closed sprint keeps the result it had when it closed, whatever happens to the tasks later.
  const done = tasks.filter(({ completed, task }) => completed ?? task.status === 'DONE').length;
  return {
    ...sprint,
    taskCount: tasks.length,
    doneCount: done,
    estimatedHours: tasks.reduce((sum, { task }) => sum + (task.estimatedHours ?? 0), 0),
    progress: tasks.length === 0 ? 0 : Math.round((done / tasks.length) * 100),
  };
};

const changed = (projectId: string, sprintId: string) => emitTo(rooms.project(projectId), 'sprint:changed', { projectId, sprintId });

export async function listSprints(ctx: OrgContext, projectId: string) {
  await requireProject(ctx, projectId);
  const sprints = await db.sprint.findMany({ where: { projectId }, include: { tasks: taskFacts }, orderBy: [{ startDate: 'desc' }, { id: 'desc' }] });
  return sprints.map(toSprint);
}

export async function createSprint(ctx: OrgContext, projectId: string, input: SprintInput) {
  await requireProject(ctx, projectId, 'sprint.manage');
  const sprint = await db.$transaction(async (tx) => {
    const created = await tx.sprint.create({ data: { ...input, projectId, createdById: ctx.user.id }, include: { tasks: taskFacts } });
    await audit({ organizationId: ctx.orgId, projectId, actorId: ctx.user.id, action: 'sprint.created', entityType: 'Sprint', entityId: created.id, entityLabel: created.name }, tx);
    return created;
  });
  changed(projectId, sprint.id);
  return toSprint(sprint);
}

export async function updateSprint(ctx: OrgContext, sprintId: string, input: Partial<SprintInput>) {
  const { sprint } = await findSprint(ctx, sprintId, 'sprint.manage');
  if (sprint.status === 'COMPLETED') throw conflict('A completed sprint cannot be changed.', 'SPRINT_CLOSED');
  if ((input.startDate ?? sprint.startDate) > (input.endDate ?? sprint.endDate)) throw badRequest('The end date must be on or after the start date.', 'DATES_OUT_OF_ORDER');
  const change = diff({ name: sprint.name, goal: sprint.goal, startDate: sprint.startDate, endDate: sprint.endDate }, input);
  if (change.changed.length > 0) {
    await db.$transaction(async (tx) => {
      await tx.sprint.update({ where: { id: sprintId }, data: input });
      await audit({ organizationId: ctx.orgId, projectId: sprint.projectId, actorId: ctx.user.id, action: 'sprint.updated', entityType: 'Sprint', entityId: sprintId, entityLabel: sprint.name, before: change.before, after: change.after }, tx);
    });
    changed(sprint.projectId, sprintId);
  }
  return toSprint((await findSprint(ctx, sprintId)).sprint);
}

export async function deleteSprint(ctx: OrgContext, sprintId: string) {
  const { sprint } = await findSprint(ctx, sprintId, 'sprint.manage');
  if (sprint.status !== 'PLANNED') throw conflict('Only a sprint that has not started can be deleted.', 'SPRINT_STARTED');
  await db.$transaction(async (tx) => {
    await tx.sprint.delete({ where: { id: sprintId } });
    await audit({ organizationId: ctx.orgId, projectId: sprint.projectId, actorId: ctx.user.id, action: 'sprint.deleted', entityType: 'Sprint', entityId: sprintId, entityLabel: sprint.name }, tx);
  });
  changed(sprint.projectId, sprintId);
}

export async function addTasks(ctx: OrgContext, sprintId: string, taskIds: string[]) {
  const { sprint } = await findSprint(ctx, sprintId, 'sprint.manage');
  if (sprint.status === 'COMPLETED') throw conflict('A completed sprint cannot be changed.', 'SPRINT_CLOSED');
  const ids = [...new Set(taskIds)];
  await db.$transaction(async (tx) => {
    const found = await tx.task.count({ where: { id: { in: ids }, projectId: sprint.projectId } });
    if (found !== ids.length) throw badRequest('Only tasks of the same project can join this sprint.', 'BAD_SPRINT_TASK');
    // A task is in one open sprint at a time, so adding it here takes it out of the other one.
    await tx.sprintTask.deleteMany({ where: { taskId: { in: ids }, sprintId: { not: sprintId }, sprint: { status: { not: 'COMPLETED' } } } });
    await tx.sprintTask.createMany({ data: ids.map((taskId) => ({ sprintId, taskId, projectId: sprint.projectId })), skipDuplicates: true });
    await audit({ organizationId: ctx.orgId, projectId: sprint.projectId, actorId: ctx.user.id, action: 'sprint.tasks_added', entityType: 'Sprint', entityId: sprintId, entityLabel: sprint.name, after: { count: ids.length } }, tx);
  });
  changed(sprint.projectId, sprintId);
}

export async function removeTask(ctx: OrgContext, sprintId: string, taskId: string) {
  const { sprint } = await findSprint(ctx, sprintId, 'sprint.manage');
  if (sprint.status === 'COMPLETED') throw conflict('A completed sprint cannot be changed.', 'SPRINT_CLOSED');
  await db.sprintTask.deleteMany({ where: { sprintId, taskId } });
  await audit({ organizationId: ctx.orgId, projectId: sprint.projectId, actorId: ctx.user.id, action: 'sprint.task_removed', entityType: 'Sprint', entityId: sprintId, entityLabel: sprint.name, before: { taskId } });
  changed(sprint.projectId, sprintId);
}

async function notifyTeam(ctx: OrgContext, sprint: SprintRow, title: string, event: string) {
  const members = await db.projectMember.findMany({ where: { projectId: sprint.projectId }, select: { userId: true } });
  await notify({
    userIds: members.map(({ userId }) => userId),
    actorId: ctx.user.id,
    organizationId: ctx.orgId,
    type: 'SPRINT_UPDATE',
    title,
    body: sprint.goal ?? undefined,
    link: `/projects/${sprint.projectId}/sprints`,
    dedupeKey: `sprint:${event}:${sprint.id}`,
  });
}

export async function startSprint(ctx: OrgContext, sprintId: string) {
  const { sprint, project } = await findSprint(ctx, sprintId, 'sprint.manage');
  if (sprint.status !== 'PLANNED') throw conflict('This sprint was already started.', 'SPRINT_STARTED');
  if (sprint.tasks.length === 0) throw badRequest('Add at least one task before starting the sprint.', 'EMPTY_SPRINT');
  if (await db.sprint.count({ where: { projectId: sprint.projectId, status: 'ACTIVE' } })) throw conflict('Complete the running sprint first.', 'SPRINT_RUNNING');
  await db.$transaction(async (tx) => {
    await tx.sprint.update({ where: { id: sprintId }, data: { status: 'ACTIVE', startedAt: new Date() } });
    await audit({ organizationId: ctx.orgId, projectId: sprint.projectId, actorId: ctx.user.id, action: 'sprint.started', entityType: 'Sprint', entityId: sprintId, entityLabel: sprint.name }, tx);
  });
  await notifyTeam(ctx, sprint, `${sprint.name} started in ${project.name}`, 'started');
  changed(sprint.projectId, sprintId);
}

/** Closes the sprint and stores each task's result. Unfinished tasks return to the backlog or move to another sprint. */
export async function completeSprint(ctx: OrgContext, sprintId: string, moveToSprintId?: string | null) {
  const { sprint, project } = await findSprint(ctx, sprintId, 'sprint.manage');
  if (sprint.status !== 'ACTIVE') throw conflict('Only a running sprint can be completed.', 'SPRINT_NOT_RUNNING');
  if (moveToSprintId) {
    const target = await db.sprint.findFirst({ where: { id: moveToSprintId, projectId: sprint.projectId, status: 'PLANNED' } });
    if (!target) throw badRequest('Choose a planned sprint of this project.', 'BAD_SPRINT');
  }
  const result = await db.$transaction(async (tx) => {
    const done = await tx.sprintTask.updateMany({ where: { sprintId, task: { status: 'DONE' } }, data: { completed: true } });
    const unfinished = await tx.sprintTask.findMany({ where: { sprintId, task: { status: { not: 'DONE' } } }, select: { taskId: true } });
    await tx.sprintTask.updateMany({ where: { sprintId, taskId: { in: unfinished.map(({ taskId }) => taskId) } }, data: { completed: false } });
    await tx.sprint.update({ where: { id: sprintId }, data: { status: 'COMPLETED', completedAt: new Date() } });
    if (moveToSprintId) {
      await tx.sprintTask.createMany({ data: unfinished.map(({ taskId }) => ({ sprintId: moveToSprintId, taskId, projectId: sprint.projectId })), skipDuplicates: true });
    }
    const summary = { completedTasks: done.count, unfinishedTasks: unfinished.length };
    await audit({ organizationId: ctx.orgId, projectId: sprint.projectId, actorId: ctx.user.id, action: 'sprint.completed', entityType: 'Sprint', entityId: sprintId, entityLabel: sprint.name, after: summary }, tx);
    return summary;
  });
  await notifyTeam(ctx, sprint, `${sprint.name} was completed in ${project.name}`, 'completed');
  changed(sprint.projectId, sprintId);
  return result;
}

/** Burndown in tasks and estimated hours, one point per day. Days in the future have no actual value. */
export function burndown(
  sprint: { startDate: Date; endDate: Date },
  tasks: { addedAt: Date; task: { estimatedHours: number | null; completedAt: Date | null } }[],
  now = new Date(),
) {
  const start = startOfDay(sprint.startDate);
  const days = Math.round((startOfDay(sprint.endDate).getTime() - start.getTime()) / 86_400_000);
  const total = tasks.length;
  const totalHours = tasks.reduce((sum, { task }) => sum + (task.estimatedHours ?? 0), 0);
  return Array.from({ length: days + 1 }, (_, index) => {
    const day = addDays(start, index);
    const endOfDay = addDays(day, 1);
    const future = day > now;
    const open = tasks.filter(({ task }) => !task.completedAt || task.completedAt >= endOfDay);
    return {
      date: isoDay(day),
      ideal: Math.round((total - (total * index) / Math.max(days, 1)) * 10) / 10,
      remaining: future ? null : open.length,
      remainingHours: future ? null : open.reduce((sum, { task }) => sum + (task.estimatedHours ?? 0), 0),
      totalHours,
    };
  });
}

export async function sprintReport(ctx: OrgContext, sprintId: string) {
  const { sprint } = await findSprint(ctx, sprintId);
  const rows = await db.sprintTask.findMany({
    where: { sprintId },
    include: { task: { include: { project: { select: { key: true } }, assignee: { select: { id: true, name: true } } } } },
    orderBy: { task: { number: 'asc' } },
  });
  return {
    ...toSprint(sprint),
    burndown: burndown(sprint, rows),
    tasks: rows.map(({ task, completed }) => ({
      id: task.id,
      ref: `${task.project.key}-${task.number}`,
      title: task.title,
      status: task.status,
      assignee: task.assignee,
      estimatedHours: task.estimatedHours,
      done: completed ?? task.status === 'DONE',
    })),
  };
}
