import type { Availability, OrgRole, Priority, ProjectRole, ProjectStatus, SprintStatus, TaskStatus } from '@/types';

export const TASK_STATUSES: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'DONE'];
export const PRIORITIES: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const PROJECT_STATUSES: ProjectStatus[] = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'];
export const ORG_ROLES: OrgRole[] = ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'TEAM_LEADER', 'EMPLOYEE', 'VIEWER'];
export const PROJECT_ROLES: ProjectRole[] = ['MANAGER', 'LEAD', 'MEMBER', 'VIEWER'];
export const AVAILABILITIES: Availability[] = ['AVAILABLE', 'BUSY', 'ON_LEAVE'];

const LABELS: Record<string, string> = {
  TODO: 'To Do',
  ON_HOLD: 'On hold',
  ON_LEAVE: 'On leave',
  PROJECT_MANAGER: 'Project manager',
  TEAM_LEADER: 'Team leader',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
};

export const label = (value: OrgRole | ProjectRole | TaskStatus | Priority | ProjectStatus | SprintStatus | Availability | string) =>
  LABELS[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ');

export const STATUS_COLOR: Record<TaskStatus, string> = {
  TODO: 'var(--status-todo)',
  IN_PROGRESS: 'var(--status-progress)',
  IN_REVIEW: 'var(--status-review)',
  BLOCKED: 'var(--status-blocked)',
  DONE: 'var(--status-done)',
};

/** Due dates are calendar days. They are read as UTC so nobody sees them shift by a day. */
export const formatDay = (value: string | null | undefined, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  value ? new Intl.DateTimeFormat('en-IN', { ...options, timeZone: 'UTC' }).format(new Date(value)) : '';

export const formatTime = (value: string) => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
export const formatDateTime = (value: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
export const formatMonth = (value: string) => formatDay(`${value}-01T00:00:00Z`, { month: 'short', year: '2-digit' });

export const inputDay = (value: string | null | undefined) => value?.slice(0, 10) ?? '';
export const localDay = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function timeAgo(value: string, now = Date.now()) {
  const seconds = Math.round((now - new Date(value).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)} d ago`;
  return formatDay(value);
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}

export const isOverdue = (task: { dueDate: string | null; status: TaskStatus }) => Boolean(task.dueDate) && task.status !== 'DONE' && inputDay(task.dueDate) < localDay();
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
