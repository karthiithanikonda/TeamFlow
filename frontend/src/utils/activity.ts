import type { Activity } from '@/types';
import { formatDay, label } from './format';

const VERBS: Record<string, string> = {
  'organization.created': 'created the organization',
  'organization.updated': 'changed the settings of',
  'organization.logo_changed': 'changed the logo of',
  'organization.suspended': 'suspended',
  'organization.reactivated': 'reactivated',
  'member.invited': 'invited',
  'member.joined': 'joined the organization',
  'member.updated': 'changed the membership of',
  'member.removed': 'removed',
  'team.created': 'created the team',
  'team.updated': 'edited the team',
  'team.deleted': 'deleted the team',
  'team.member_added': 'added a member to',
  'team.member_removed': 'removed a member from',
  'project.created': 'created the project',
  'project.updated': 'edited the project',
  'project.status_changed': 'changed the status of',
  'project.deleted': 'deleted the project',
  'project.member_added': 'added a member to',
  'project.member_role_changed': 'changed a role in',
  'project.member_removed': 'removed a member from',
  'task.created': 'created',
  'task.updated': 'edited',
  'task.assigned': 'changed the assignee of',
  'task.status_changed': 'moved',
  'task.deleted': 'deleted',
  'task.commented': 'commented on',
  'task.comment_deleted': 'deleted a comment on',
  'task.subtasks_added': 'added subtasks to',
  'sprint.created': 'planned',
  'sprint.updated': 'edited',
  'sprint.deleted': 'deleted',
  'sprint.started': 'started',
  'sprint.completed': 'completed',
  'sprint.tasks_added': 'added tasks to',
  'sprint.task_removed': 'removed a task from',
  'file.uploaded': 'uploaded',
  'file.deleted': 'deleted the file',
  'message.removed_by_manager': 'removed a message',
  'report.exported': 'exported',
};

const FIELDS: Record<string, string> = {
  dueDate: 'Due date', startDate: 'Start date', endDate: 'End date', estimatedHours: 'Estimate', actualHours: 'Hours spent', blockedReason: 'Reason', weeklyCapacityHours: 'Weekly hours',
  managersCanCreateProjects: 'Managers can create projects', deadlineWarningDays: 'Warning days', completedTasks: 'Completed', unfinishedTasks: 'Unfinished',
};
const HIDDEN = new Set(['assigneeId', 'managerId', 'leadId', 'userId', 'taskId', 'titles', 'description', 'sizeBytes', 'fileName', 'count']);

export const describeActivity = (entry: Activity) => VERBS[entry.action] ?? entry.action.replace(/[._]/g, ' ');

const show = (value: unknown) => {
  if (value === null || value === undefined || value === '') return 'none';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) return formatDay(value);
  if (typeof value === 'string' && /^[A-Z_]+$/.test(value)) return label(value);
  return String(value);
};

/** Readable list of what changed. Internal ids are left out. */
export function activityChanges(entry: Activity) {
  const keys = [...new Set([...Object.keys(entry.before ?? {}), ...Object.keys(entry.after ?? {})])].filter((key) => !HIDDEN.has(key));
  return keys.map((key) => {
    const name = FIELDS[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
    return entry.before && key in entry.before ? `${name}: ${show(entry.before[key])} → ${show(entry.after?.[key])}` : `${name}: ${show(entry.after?.[key])}`;
  });
}
