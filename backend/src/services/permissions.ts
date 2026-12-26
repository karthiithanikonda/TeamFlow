import type { OrgRole, ProjectRole, TaskStatus } from '../generated/prisma/enums.js';

/**
 * The one place that says who may do what. Services ask these functions; nothing else in the
 * code base compares roles. The functions are pure, so the whole matrix is covered by unit tests.
 */

const ORG_PERMISSIONS = {
  'org.update': ['OWNER', 'ADMIN'],
  'org.audit': ['OWNER', 'ADMIN'],
  'org.analytics': ['OWNER', 'ADMIN'],
  'members.invite': ['OWNER', 'ADMIN'],
  'members.manage': ['OWNER', 'ADMIN'],
  'teams.manage': ['OWNER', 'ADMIN'],
  'projects.create': ['OWNER', 'ADMIN', 'PROJECT_MANAGER'],
  'labels.manage': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'TEAM_LEADER'],
  'workload.view': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'TEAM_LEADER'],
  'messages.direct': ['OWNER', 'ADMIN', 'PROJECT_MANAGER', 'TEAM_LEADER', 'EMPLOYEE'],
} as const satisfies Record<string, readonly OrgRole[]>;

export type OrgPermission = keyof typeof ORG_PERMISSIONS;

export const orgCan = (role: OrgRole, permission: OrgPermission) =>
  (ORG_PERMISSIONS[permission] as readonly OrgRole[]).includes(role);

export const orgPermissionsOf = (role: OrgRole) =>
  (Object.keys(ORG_PERMISSIONS) as OrgPermission[]).filter((permission) => orgCan(role, permission));

const PROJECT_PERMISSIONS = {
  'project.view': ['MANAGER', 'LEAD', 'MEMBER', 'VIEWER'],
  'project.update': ['MANAGER'],
  'project.delete': ['MANAGER'],
  'project.members': ['MANAGER'],
  'project.report': ['MANAGER', 'LEAD', 'VIEWER'],
  'sprint.manage': ['MANAGER'],
  'task.create': ['MANAGER', 'LEAD'],
  'task.update': ['MANAGER', 'LEAD'],
  'task.delete': ['MANAGER'],
  'task.review': ['MANAGER', 'LEAD'],
  'comment.create': ['MANAGER', 'LEAD', 'MEMBER'],
  'comment.moderate': ['MANAGER'],
  'file.upload': ['MANAGER', 'LEAD', 'MEMBER'],
  'file.moderate': ['MANAGER'],
  'message.send': ['MANAGER', 'LEAD', 'MEMBER'],
  'ai.use': ['MANAGER', 'LEAD', 'MEMBER'],
} as const satisfies Record<string, readonly ProjectRole[]>;

export type ProjectPermission = keyof typeof PROJECT_PERMISSIONS;

export const projectCan = (role: ProjectRole, permission: ProjectPermission) =>
  (PROJECT_PERMISSIONS[permission] as readonly ProjectRole[]).includes(role);

export const projectPermissionsOf = (role: ProjectRole) =>
  (Object.keys(PROJECT_PERMISSIONS) as ProjectPermission[]).filter((permission) => projectCan(role, permission));

export const seesAllProjects = (role: OrgRole) => role === 'OWNER' || role === 'ADMIN';

/**
 * Combines the organization role with the project membership.
 * Owners and admins manage every project. Organization viewers stay read-only whatever the project says.
 */
export function effectiveProjectRole(orgRole: OrgRole, projectRole: ProjectRole | null | undefined): ProjectRole | null {
  if (seesAllProjects(orgRole)) return 'MANAGER';
  if (!projectRole) return null;
  return orgRole === 'VIEWER' ? 'VIEWER' : projectRole;
}

const RANK: Record<OrgRole, number> = { OWNER: 5, ADMIN: 4, PROJECT_MANAGER: 3, TEAM_LEADER: 2, EMPLOYEE: 1, VIEWER: 0 };

/** Nobody hands out or edits a role above their own, and only owners deal with owners. */
export function canAssignOrgRole(actor: OrgRole, current: OrgRole | null, next: OrgRole) {
  if (!orgCan(actor, 'members.manage')) return false;
  if (current === 'OWNER' || next === 'OWNER') return actor === 'OWNER';
  return RANK[actor] >= RANK[next];
}

/** What an assignee may do with their own task. Finishing it takes a reviewer. */
const ASSIGNEE_TRANSITIONS: Record<TaskStatus, TaskStatus[]> = {
  TODO: ['IN_PROGRESS', 'BLOCKED'],
  IN_PROGRESS: ['TODO', 'IN_REVIEW', 'BLOCKED'],
  IN_REVIEW: ['IN_PROGRESS', 'BLOCKED'],
  BLOCKED: ['TODO', 'IN_PROGRESS'],
  DONE: [],
};

export function allowedStatusChanges(from: TaskStatus, role: ProjectRole, isAssignee: boolean): TaskStatus[] {
  const all: TaskStatus[] = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'BLOCKED', 'DONE'];
  if (projectCan(role, 'task.review')) return all.filter((status) => status !== from);
  return role === 'MEMBER' && isAssignee ? ASSIGNEE_TRANSITIONS[from] : [];
}
