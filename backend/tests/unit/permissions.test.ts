import { describe, expect, it } from 'vitest';
import { allowedStatusChanges, canAssignOrgRole, effectiveProjectRole, orgCan, projectCan } from '../../src/services/permissions.js';

describe('organization permissions', () => {
  it('lets only owners and admins manage members', () => {
    expect(orgCan('OWNER', 'members.manage')).toBe(true);
    expect(orgCan('ADMIN', 'members.manage')).toBe(true);
    for (const role of ['PROJECT_MANAGER', 'TEAM_LEADER', 'EMPLOYEE', 'VIEWER'] as const) expect(orgCan(role, 'members.manage')).toBe(false);
  });
  it('gives viewers nothing at organization level', () => {
    expect(orgCan('VIEWER', 'messages.direct')).toBe(false);
    expect(orgCan('VIEWER', 'projects.create')).toBe(false);
  });
  it('stops admins from creating or changing owners', () => {
    expect(canAssignOrgRole('ADMIN', 'EMPLOYEE', 'OWNER')).toBe(false);
    expect(canAssignOrgRole('ADMIN', 'OWNER', 'EMPLOYEE')).toBe(false);
    expect(canAssignOrgRole('ADMIN', 'EMPLOYEE', 'ADMIN')).toBe(true);
    expect(canAssignOrgRole('OWNER', 'EMPLOYEE', 'OWNER')).toBe(true);
    expect(canAssignOrgRole('EMPLOYEE', 'EMPLOYEE', 'ADMIN')).toBe(false);
  });
});

describe('project permissions', () => {
  it('makes owners and admins managers of every project', () => {
    expect(effectiveProjectRole('OWNER', null)).toBe('MANAGER');
    expect(effectiveProjectRole('ADMIN', 'VIEWER')).toBe('MANAGER');
  });
  it('gives no access without membership', () => expect(effectiveProjectRole('PROJECT_MANAGER', null)).toBeNull());
  it('keeps organization viewers read-only', () => expect(effectiveProjectRole('VIEWER', 'MANAGER')).toBe('VIEWER'));
  it('separates members from managers', () => {
    expect(projectCan('MEMBER', 'task.create')).toBe(false);
    expect(projectCan('MEMBER', 'comment.create')).toBe(true);
    expect(projectCan('VIEWER', 'comment.create')).toBe(false);
    expect(projectCan('LEAD', 'task.delete')).toBe(false);
  });
});

describe('task status transitions', () => {
  it('sends an assignee through review instead of straight to done', () => {
    expect(allowedStatusChanges('IN_PROGRESS', 'MEMBER', true)).toContain('IN_REVIEW');
    expect(allowedStatusChanges('IN_PROGRESS', 'MEMBER', true)).not.toContain('DONE');
    expect(allowedStatusChanges('IN_REVIEW', 'MEMBER', true)).not.toContain('DONE');
    expect(allowedStatusChanges('DONE', 'MEMBER', true)).toEqual([]);
  });
  it('blocks members on tasks of other people, and viewers always', () => {
    expect(allowedStatusChanges('TODO', 'MEMBER', false)).toEqual([]);
    expect(allowedStatusChanges('TODO', 'VIEWER', true)).toEqual([]);
  });
  it('lets reviewers make any change', () => expect(allowedStatusChanges('IN_REVIEW', 'LEAD', false)).toEqual(['TODO', 'IN_PROGRESS', 'BLOCKED', 'DONE']));
});
