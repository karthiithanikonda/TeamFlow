import { db, type Db } from '../../config/db.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { Priority, TaskStatus } from '../../generated/prisma/enums.js';
import { requireProject, requireTask, visibleProjects } from '../../services/access.js';
import { audit, diff } from '../../services/audit.js';
import { notify } from '../../services/notifications.js';
import { allowedStatusChanges, projectCan } from '../../services/permissions.js';
import { emitTo, rooms } from '../../services/realtime.js';
import { assessRisk } from '../../services/risk.js';
import { discardStored } from '../../services/uploads.js';
import type { OrgContext } from '../../types/context.js';
import { startOfDay } from '../../utils/dates.js';
import { badRequest, conflict, forbidden } from '../../utils/errors.js';
import { pageArgs, pageResult, type PageQuery } from '../../utils/pagination.js';
import { personSelect, toPerson } from '../organizations/organizations.service.js';

const POSITION_STEP = 1000;

export interface TaskInput {
  title: string;
  description?: string | null;
  priority?: Priority;
  assigneeId?: string | null;
  startDate?: Date | null;
  dueDate?: Date | null;
  estimatedHours?: number | null;
  actualHours?: number;
  labelIds?: string[];
}

export interface TaskFilters extends PageQuery {
  projectId?: string;
  sprintId?: string;
  backlog?: boolean;
  search?: string;
  status?: TaskStatus[];
  priority?: Priority;
  assigneeId?: string;
  labelId?: string;
  overdue?: boolean;
  dueFrom?: Date | null;
  dueTo?: Date | null;
  sort: 'position' | 'dueDate' | 'priority' | 'createdAt' | 'updatedAt' | 'title';
  order: 'asc' | 'desc';
}

const cardInclude = {
  project: { select: { id: true, key: true, name: true } },
  assignee: { select: personSelect },
  labels: { include: { label: true } },
  subtasks: { select: { isDone: true } },
  sprints: { where: { sprint: { status: { not: 'COMPLETED' } } }, select: { sprint: { select: { id: true, name: true, status: true } } } },
  _count: { select: { comments: true, attachments: true } },
} satisfies Prisma.TaskInclude;

type TaskCard = Prisma.TaskGetPayload<{ include: typeof cardInclude }>;

const toCard = (task: TaskCard, warningDays: number) => ({
  id: task.id,
  ref: `${task.project.key}-${task.number}`,
  project: task.project,
  title: task.title,
  status: task.status,
  priority: task.priority,
  position: task.position,
  assignee: toPerson(task.assignee),
  startDate: task.startDate,
  dueDate: task.dueDate,
  estimatedHours: task.estimatedHours,
  actualHours: task.actualHours,
  blockedReason: task.blockedReason,
  completedAt: task.completedAt,
  createdAt: task.createdAt,
  updatedAt: task.updatedAt,
  labels: task.labels.map(({ label }) => ({ id: label.id, name: label.name, color: label.color })),
  sprint: task.sprints[0]?.sprint ?? null,
  subtaskCount: task.subtasks.length,
  subtaskDone: task.subtasks.filter((subtask) => subtask.isDone).length,
  commentCount: task._count.comments,
  attachmentCount: task._count.attachments,
  risk: assessRisk(task, { warningDays }),
});

const warningDaysOf = async (ctx: OrgContext) =>
  (await db.organization.findUniqueOrThrow({ where: { id: ctx.orgId }, select: { deadlineWarningDays: true } })).deadlineWarningDays;

export async function listTasks(ctx: OrgContext, filters: TaskFilters) {
  if (filters.projectId) await requireProject(ctx, filters.projectId);
  const numberMatch = filters.search?.match(/^(?:[A-Za-z][A-Za-z0-9]*-)?(\d{1,7})$/);
  const where: Prisma.TaskWhereInput = {
    organizationId: ctx.orgId,
    projectId: filters.projectId,
    project: { ...visibleProjects(ctx), ...(filters.projectId ? {} : { status: { not: 'ARCHIVED' } }) },
    status: filters.overdue ? { not: 'DONE' } : filters.status?.length ? { in: filters.status } : undefined,
    priority: filters.priority,
    assigneeId: filters.assigneeId === 'none' ? null : filters.assigneeId === 'me' ? ctx.user.id : filters.assigneeId,
    labels: filters.labelId ? { some: { labelId: filters.labelId } } : undefined,
    sprints: filters.sprintId
      ? { some: { sprintId: filters.sprintId } }
      : filters.backlog
        ? { none: { sprint: { status: { not: 'COMPLETED' } } } }
        : undefined,
    dueDate: filters.overdue ? { lt: startOfDay() } : filters.dueFrom || filters.dueTo ? { gte: filters.dueFrom ?? undefined, lte: filters.dueTo ?? undefined } : undefined,
    ...(filters.search
      ? {
          OR: [
            { title: { contains: filters.search, mode: 'insensitive' } },
            { description: { contains: filters.search, mode: 'insensitive' } },
            ...(numberMatch ? [{ number: Number(numberMatch[1]) }] : []),
          ],
        }
      : {}),
  };
  const sort = filters.sort === 'dueDate' ? { dueDate: { sort: filters.order, nulls: 'last' as const } } : { [filters.sort]: filters.order };
  const [tasks, total, warningDays] = await Promise.all([
    db.task.findMany({ where, include: cardInclude, orderBy: [sort, { id: 'asc' }], ...pageArgs(filters) }),
    db.task.count({ where }),
    warningDaysOf(ctx),
  ]);
  return pageResult(
    tasks.map((task) => toCard(task, warningDays)),
    total,
    filters,
  );
}

/** One request for the whole board. Done columns can grow without end, so only the latest entries are sent. */
export async function getBoard(ctx: OrgContext, projectId: string, filters: { sprintId?: string; assigneeId?: string }) {
  const { role } = await requireProject(ctx, projectId);
  const where = { projectId, sprints: filters.sprintId ? { some: { sprintId: filters.sprintId } } : undefined, assigneeId: filters.assigneeId };
  const [open, done, doneTotal, warningDays] = await Promise.all([
    db.task.findMany({ where: { ...where, status: { not: 'DONE' } }, include: cardInclude, orderBy: [{ position: 'asc' }, { id: 'asc' }], take: 500 }),
    db.task.findMany({ where: { ...where, status: 'DONE' }, include: cardInclude, orderBy: { completedAt: 'desc' }, take: 50 }),
    db.task.count({ where: { ...where, status: 'DONE' } }),
    warningDaysOf(ctx),
  ]);
  const cards = [...open, ...done].map((task) => ({
    ...toCard(task, warningDays),
    allowedStatuses: allowedStatusChanges(task.status, role, task.assigneeId === ctx.user.id),
  }));
  return { tasks: cards, doneTotal, canReorder: projectCan(role, 'task.update') };
}

export async function getTask(ctx: OrgContext, taskId: string) {
  const { role, isAssignee } = await requireTask(ctx, taskId);
  const task = await db.task.findUniqueOrThrow({
    where: { id: taskId },
    include: {
      ...cardInclude,
      createdBy: { select: personSelect },
      subtasks: { orderBy: { position: 'asc' }, select: { id: true, title: true, isDone: true } },
    },
  });
  return {
    ...toCard(task, await warningDaysOf(ctx)),
    description: task.description,
    createdBy: toPerson(task.createdBy),
    subtasks: task.subtasks,
    allowedStatuses: allowedStatusChanges(task.status, role, isAssignee),
    can: {
      edit: projectCan(role, 'task.update'),
      delete: projectCan(role, 'task.delete'),
      logWork: projectCan(role, 'task.update') || (role === 'MEMBER' && isAssignee),
      comment: projectCan(role, 'comment.create'),
      upload: projectCan(role, 'file.upload'),
      moderate: projectCan(role, 'comment.moderate'),
      useAi: projectCan(role, 'ai.use'),
    },
  };
}

async function requireAssignable(ctx: OrgContext, projectId: string, userId: string) {
  const member = await db.projectMember.findUnique({
    where: { projectId_userId: { projectId, userId } },
    include: { user: { select: { status: true, memberships: { where: { organizationId: ctx.orgId }, select: { role: true } } } } },
  });
  const orgRole = member?.user.memberships[0]?.role;
  if (!member || !orgRole || member.user.status !== 'ACTIVE') throw badRequest('Add this person to the project before assigning tasks to them.', 'NOT_PROJECT_MEMBER');
  if (member.role === 'VIEWER' || orgRole === 'VIEWER') throw badRequest('Viewers cannot be assigned tasks.', 'VIEWER_READ_ONLY');
}

async function requireLabels(ctx: OrgContext, labelIds: string[]) {
  const found = await db.label.count({ where: { id: { in: labelIds }, organizationId: ctx.orgId } });
  if (found !== new Set(labelIds).size) throw badRequest('One of the labels does not exist.', 'BAD_LABEL');
}

const endOfColumn = async (tx: Db, projectId: string, status: TaskStatus) =>
  ((await tx.task.aggregate({ where: { projectId, status }, _max: { position: true } }))._max.position ?? 0) + POSITION_STEP;

function announce(projectId: string, taskId: string, extra: Record<string, unknown> = {}) {
  emitTo(rooms.project(projectId), 'task:changed', { projectId, taskId, ...extra });
}

export async function createTask(ctx: OrgContext, input: TaskInput & { projectId: string; status?: TaskStatus; sprintId?: string | null }) {
  const { projectId, status = 'TODO', labelIds = [], sprintId, ...fields } = input;
  const { project } = await requireProject(ctx, projectId, 'task.create');
  if (project.status === 'ARCHIVED' || project.status === 'COMPLETED') throw conflict('Reopen the project before adding tasks.', 'PROJECT_CLOSED');
  if (fields.assigneeId) await requireAssignable(ctx, projectId, fields.assigneeId);
  await requireLabels(ctx, labelIds);
  if (sprintId) {
    const sprint = await db.sprint.findFirst({ where: { id: sprintId, projectId, status: { not: 'COMPLETED' } } });
    if (!sprint) throw badRequest('Choose an open sprint of this project.', 'BAD_SPRINT');
  }

  const task = await db.$transaction(async (tx) => {
    // The row lock taken by this update hands out numbers one at a time.
    const { taskCounter } = await tx.project.update({ where: { id: projectId }, data: { taskCounter: { increment: 1 } }, select: { taskCounter: true } });
    const created = await tx.task.create({
      data: {
        ...fields,
        status,
        projectId,
        organizationId: ctx.orgId,
        number: taskCounter,
        createdById: ctx.user.id,
        position: await endOfColumn(tx, projectId, status),
        completedAt: status === 'DONE' ? new Date() : null,
        labels: { create: labelIds.map((labelId) => ({ labelId })) },
      },
    });
    if (sprintId) await tx.sprintTask.create({ data: { sprintId, taskId: created.id, projectId } });
    await audit(
      { organizationId: ctx.orgId, projectId, actorId: ctx.user.id, action: 'task.created', entityType: 'Task', entityId: created.id, entityLabel: `${project.key}-${created.number} ${created.title}` },
      tx,
    );
    return created;
  });
  await notifyAssignment(ctx, { ...task, ref: `${project.key}-${task.number}` }, null);
  announce(projectId, task.id);
  return getTask(ctx, task.id);
}

async function notifyAssignment(ctx: OrgContext, task: { id: string; title: string; ref: string; assigneeId: string | null }, previousAssigneeId: string | null) {
  if (task.assigneeId) {
    await notify({
      userIds: [task.assigneeId],
      actorId: ctx.user.id,
      organizationId: ctx.orgId,
      type: 'TASK_ASSIGNED',
      title: `${ctx.user.name} assigned you ${task.ref}`,
      body: task.title,
      link: `/tasks/${task.id}`,
      dedupeKey: `assigned:${task.id}:${task.assigneeId}:${Date.now()}`,
    });
  }
  if (previousAssigneeId && previousAssigneeId !== task.assigneeId) {
    await notify({
      userIds: [previousAssigneeId],
      actorId: ctx.user.id,
      organizationId: ctx.orgId,
      type: 'TASK_REASSIGNED',
      title: `${task.ref} is no longer assigned to you`,
      body: task.title,
      link: `/tasks/${task.id}`,
      dedupeKey: `reassigned:${task.id}:${previousAssigneeId}:${Date.now()}`,
    });
  }
}

export async function updateTask(ctx: OrgContext, taskId: string, input: Partial<TaskInput>) {
  const { task, role, ref, isAssignee } = await requireTask(ctx, taskId);
  const { labelIds, ...fields } = input;
  // Assignees may log the hours they spent. Every other field needs edit rights.
  const onlyHours = Object.keys(input).every((key) => key === 'actualHours');
  if (!projectCan(role, 'task.update') && !(onlyHours && isAssignee && role === 'MEMBER')) throw forbidden();

  const startDate = fields.startDate === undefined ? task.startDate : fields.startDate;
  const dueDate = fields.dueDate === undefined ? task.dueDate : fields.dueDate;
  if (startDate && dueDate && startDate > dueDate) throw badRequest('The due date must be on or after the start date.', 'DATES_OUT_OF_ORDER');
  const reassigned = fields.assigneeId !== undefined && fields.assigneeId !== task.assigneeId;
  if (reassigned && fields.assigneeId) await requireAssignable(ctx, task.projectId, fields.assigneeId);
  if (labelIds) await requireLabels(ctx, labelIds);

  const change = diff(task, fields);
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.task.update({
      where: { id: taskId },
      data: { ...fields, ...(labelIds ? { labels: { deleteMany: {}, create: [...new Set(labelIds)].map((labelId) => ({ labelId })) } } : {}) },
    });
    if (change.changed.length > 0) {
      await audit(
        { organizationId: ctx.orgId, projectId: task.projectId, actorId: ctx.user.id, action: reassigned ? 'task.assigned' : 'task.updated', entityType: 'Task', entityId: taskId, entityLabel: `${ref} ${row.title}`, before: change.before, after: change.after },
        tx,
      );
    }
    return row;
  });
  if (reassigned) await notifyAssignment(ctx, { ...updated, ref }, task.assigneeId);
  announce(task.projectId, taskId);
  return getTask(ctx, taskId);
}

export interface MoveInput {
  status: TaskStatus;
  /** Task that should come right after this one. null means the end of the column. */
  beforeTaskId?: string | null;
  blockedReason?: string | null;
}

async function positionBefore(tx: Db, projectId: string, status: TaskStatus, taskId: string, beforeTaskId?: string | null) {
  const target = beforeTaskId ? await tx.task.findFirst({ where: { id: beforeTaskId, projectId, status }, select: { position: true } }) : null;
  if (!target) return endOfColumn(tx, projectId, status);
  const previous = await tx.task.findFirst({
    where: { projectId, status, id: { not: taskId }, position: { lt: target.position } },
    orderBy: { position: 'desc' },
    select: { position: true },
  });
  const low = previous?.position ?? target.position - 2 * POSITION_STEP;
  if (target.position - low > 0.001) return (low + target.position) / 2;

  // Halving the same gap many times runs out of room, so spread the column out again.
  const column = await tx.task.findMany({ where: { projectId, status, id: { not: taskId } }, orderBy: [{ position: 'asc' }, { id: 'asc' }], select: { id: true } });
  let result = 0;
  for (const [index, row] of column.entries()) {
    if (row.id === beforeTaskId) result = (index + 1) * POSITION_STEP - POSITION_STEP / 2;
    await tx.task.update({ where: { id: row.id }, data: { position: (index + 1) * POSITION_STEP } });
  }
  return result;
}

/** Moves a task on the board: checks the rules, saves, records history, notifies people, updates open screens. */
export async function moveTask(ctx: OrgContext, taskId: string, input: MoveInput) {
  const { task, project, role, ref, isAssignee } = await requireTask(ctx, taskId);
  const statusChanged = input.status !== task.status;
  if (statusChanged) {
    if (!allowedStatusChanges(task.status, role, isAssignee).includes(input.status)) {
      const needsReview = role === 'MEMBER' && isAssignee && input.status === 'DONE';
      throw forbidden(needsReview ? 'Move the task to In Review. A manager or team lead marks it as done.' : 'You cannot make this status change.', 'STATUS_NOT_ALLOWED');
    }
  } else if (!projectCan(role, 'task.update')) {
    throw forbidden('Only managers and leads can reorder the board.');
  }

  await db.$transaction(async (tx) => {
    // Serialises moves on one board, so two people dragging at once cannot compute the same slot.
    await tx.$executeRaw`SELECT 1 FROM "Project" WHERE id = ${task.projectId}::uuid FOR UPDATE`;
    const position = await positionBefore(tx, task.projectId, input.status, taskId, input.beforeTaskId);
    // Matching on the old status refuses a move that was based on outdated information.
    const { count } = await tx.task.updateMany({
      where: { id: taskId, status: task.status },
      data: {
        position,
        ...(statusChanged
          ? {
              status: input.status,
              completedAt: input.status === 'DONE' ? new Date() : null,
              blockedReason: input.status === 'BLOCKED' ? (input.blockedReason ?? null) : null,
            }
          : {}),
      },
    });
    if (count === 0) throw conflict('Someone else just moved this task. Try again.', 'STALE_MOVE');
    if (statusChanged) {
      await audit(
        {
          organizationId: ctx.orgId, projectId: task.projectId, actorId: ctx.user.id, action: 'task.status_changed', entityType: 'Task', entityId: taskId, entityLabel: `${ref} ${task.title}`,
          before: { status: task.status }, after: { status: input.status, ...(input.status === 'BLOCKED' && input.blockedReason ? { blockedReason: input.blockedReason } : {}) },
        },
        tx,
      );
    }
  });
  if (statusChanged) await notifyStatus(ctx, task, project.id, ref, input);
  announce(task.projectId, taskId, { status: input.status, actorId: ctx.user.id });
  return getTask(ctx, taskId);
}

async function notifyStatus(
  ctx: OrgContext,
  task: { id: string; title: string; assigneeId: string | null; createdById: string | null; status: TaskStatus },
  projectId: string,
  ref: string,
  input: MoveInput,
) {
  const base = { actorId: ctx.user.id, organizationId: ctx.orgId, link: `/tasks/${task.id}`, dedupeKey: `status:${task.id}:${input.status}:${Date.now()}` };
  const reviewers = async () =>
    (await db.projectMember.findMany({ where: { projectId, role: { in: ['MANAGER', 'LEAD'] } }, select: { userId: true } })).map(({ userId }) => userId);

  if (input.status === 'IN_REVIEW') {
    await notify({ ...base, userIds: await reviewers(), type: 'TASK_REVIEW', title: `${ref} is ready for review`, body: task.title });
  } else if (input.status === 'BLOCKED') {
    await notify({ ...base, userIds: [...(await reviewers()), task.assigneeId], type: 'TASK_STATUS', title: `${ref} is blocked`, body: input.blockedReason || task.title });
  } else if (input.status === 'DONE') {
    await notify({ ...base, userIds: [task.assigneeId, task.createdById], type: 'TASK_APPROVED', title: `${ref} was approved and marked as done`, body: task.title });
  } else {
    const label = input.status === 'TODO' ? 'To Do' : 'In Progress';
    await notify({ ...base, userIds: [task.assigneeId, task.createdById], type: 'TASK_STATUS', title: `${ref} moved to ${label}`, body: task.title });
  }
}

export async function deleteTask(ctx: OrgContext, taskId: string) {
  const { task, ref } = await requireTask(ctx, taskId, 'task.delete');
  const files = await db.attachment.findMany({ where: { taskId }, select: { storageKey: true } });
  await db.$transaction(async (tx) => {
    await tx.task.delete({ where: { id: taskId } });
    await audit({ organizationId: ctx.orgId, projectId: task.projectId, actorId: ctx.user.id, action: 'task.deleted', entityType: 'Task', entityId: taskId, entityLabel: `${ref} ${task.title}` }, tx);
  });
  await discardStored(files.map(({ storageKey }) => storageKey));
  announce(task.projectId, taskId, { deleted: true });
}

async function requireSubtaskEditor(ctx: OrgContext, taskId: string) {
  const access = await requireTask(ctx, taskId);
  if (!projectCan(access.role, 'task.update') && !(access.role === 'MEMBER' && access.isAssignee)) throw forbidden();
  return access;
}

export async function addSubtasks(ctx: OrgContext, taskId: string, titles: string[]) {
  const { task, ref } = await requireSubtaskEditor(ctx, taskId);
  const count = await db.subtask.count({ where: { taskId } });
  if (count + titles.length > 100) throw badRequest('A task can have up to 100 subtasks.', 'TOO_MANY_SUBTASKS');
  await db.$transaction(async (tx) => {
    await tx.subtask.createMany({ data: titles.map((title, index) => ({ taskId, title, position: count + index })) });
    await audit({ organizationId: ctx.orgId, projectId: task.projectId, actorId: ctx.user.id, action: 'task.subtasks_added', entityType: 'Task', entityId: taskId, entityLabel: `${ref} ${task.title}`, after: { titles } }, tx);
  });
  announce(task.projectId, taskId);
  return getTask(ctx, taskId);
}

export async function updateSubtask(ctx: OrgContext, taskId: string, subtaskId: string, input: { title?: string; isDone?: boolean }) {
  const { task } = await requireSubtaskEditor(ctx, taskId);
  const { count } = await db.subtask.updateMany({ where: { id: subtaskId, taskId }, data: input });
  if (count === 0) throw badRequest('This subtask no longer exists.', 'NOT_FOUND');
  announce(task.projectId, taskId);
  return getTask(ctx, taskId);
}

export async function deleteSubtask(ctx: OrgContext, taskId: string, subtaskId: string) {
  const { task } = await requireSubtaskEditor(ctx, taskId);
  await db.subtask.deleteMany({ where: { id: subtaskId, taskId } });
  announce(task.projectId, taskId);
  return getTask(ctx, taskId);
}
