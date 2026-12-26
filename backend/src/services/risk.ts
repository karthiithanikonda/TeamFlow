import type { TaskStatus } from '../generated/prisma/enums.js';
import { addDays, daysUntil, startOfDay, workingDaysBetween } from '../utils/dates.js';

export type RiskLevel = 'none' | 'watch' | 'high';

export interface RiskInput {
  status: TaskStatus;
  startDate: Date | null;
  dueDate: Date | null;
  estimatedHours: number | null;
  actualHours: number;
  assigneeId: string | null;
}

const DEFAULT_DAILY_HOURS = 8;

/** Work left on a task. Without an estimate it is unknown, not zero. */
export const remainingHours = (task: { estimatedHours: number | null; actualHours: number }) =>
  task.estimatedHours === null ? null : Math.max(0, task.estimatedHours - task.actualHours);

/**
 * Deadline warnings from plain rules, each with a reason a manager can check.
 * This is not a prediction and does not claim to be one.
 */
export function assessRisk(task: RiskInput, options: { warningDays?: number; dailyHours?: number; now?: Date } = {}): { level: RiskLevel; reasons: string[] } {
  const { warningDays = 3, dailyHours = DEFAULT_DAILY_HOURS, now = new Date() } = options;
  if (task.status === 'DONE') return { level: 'none', reasons: [] };

  const high: string[] = [];
  const watch: string[] = [];
  const days = task.dueDate ? daysUntil(task.dueDate, now) : null;

  if (days !== null && days < 0) high.push(`Overdue by ${-days} day${days === -1 ? '' : 's'}`);
  if (task.status === 'BLOCKED') (days !== null && days <= warningDays ? high : watch).push('Blocked');

  if (task.dueDate && days !== null && days >= 0) {
    const left = remainingHours(task);
    const from = task.startDate && task.startDate > now ? task.startDate : startOfDay(now);
    const available = workingDaysBetween(from, task.dueDate) * dailyHours;
    if (left !== null && left > available) high.push(`${left} h of work left but about ${available} h available before the deadline`);
    if (days <= warningDays) {
      watch.push(days === 0 ? 'Due today' : `Due in ${days} day${days === 1 ? '' : 's'}`);
      if (task.status === 'TODO') high.push('Not started yet');
      if (!task.assigneeId) high.push('Nobody is assigned');
    }
  }
  return { level: high.length > 0 ? 'high' : watch.length > 0 ? 'watch' : 'none', reasons: [...high, ...watch] };
}

export interface WorkloadTask {
  status: TaskStatus;
  dueDate: Date | null;
  estimatedHours: number | null;
  actualHours: number;
}

/**
 * Summarises open work for one person. "Overloaded" compares hours due in the next seven days with
 * their weekly capacity. It says nothing about how well someone works.
 */
export function assessWorkload(tasks: WorkloadTask[], capacityHours: number, availability: string, now = new Date()) {
  const open = tasks.filter((task) => task.status !== 'DONE');
  const weekEnd = addDays(startOfDay(now), 7);
  let remaining = 0;
  let dueThisWeek = 0;
  let overdue = 0;
  let upcoming = 0;
  let unestimated = 0;
  for (const task of open) {
    const left = remainingHours(task);
    if (left === null) unestimated += 1;
    remaining += left ?? 0;
    if (!task.dueDate) continue;
    if (daysUntil(task.dueDate, now) < 0) overdue += 1;
    else if (task.dueDate <= weekEnd) upcoming += 1;
    if (task.dueDate <= weekEnd) dueThisWeek += left ?? 0;
  }
  const loadPercent = Math.round((dueThisWeek / capacityHours) * 100);
  const reasons: string[] = [];
  if (loadPercent > 100) reasons.push(`${round(dueThisWeek)} h due within 7 days, capacity is ${capacityHours} h`);
  if (availability === 'ON_LEAVE' && open.length > 0) reasons.push(`On leave with ${open.length} open task${open.length === 1 ? '' : 's'}`);
  return {
    activeTasks: open.length,
    remainingHours: round(remaining),
    dueThisWeekHours: round(dueThisWeek),
    overdueTasks: overdue,
    upcomingTasks: upcoming,
    unestimatedTasks: unestimated,
    loadPercent,
    overloaded: reasons.length > 0,
    reasons,
  };
}

const round = (value: number) => Math.round(value * 10) / 10;
