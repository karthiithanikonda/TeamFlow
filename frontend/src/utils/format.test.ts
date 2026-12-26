import { describe, expect, it } from 'vitest';
import { monthGrid } from '@/pages/calendar';
import { safeNext } from '@/pages/auth/auth-pages';
import type { Activity } from '@/types';
import { activityChanges } from './activity';
import { formatBytes, isOverdue, label, localDay, timeAgo } from './format';

describe('format helpers', () => {
  it('writes readable labels', () => {
    expect(label('TODO')).toBe('To Do');
    expect(label('PROJECT_MANAGER')).toBe('Project manager');
    expect(label('CRITICAL')).toBe('Critical');
  });
  it('writes sizes and ages', () => {
    expect(formatBytes(900)).toBe('900 B');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(timeAgo('2026-01-01T10:00:00Z', Date.parse('2026-01-01T12:30:00Z'))).toBe('2 h ago');
  });
  it('does not call a task due today overdue', () => {
    expect(isOverdue({ dueDate: `${localDay()}T00:00:00.000Z`, status: 'TODO' })).toBe(false);
    expect(isOverdue({ dueDate: '2020-01-01T00:00:00.000Z', status: 'TODO' })).toBe(true);
    expect(isOverdue({ dueDate: '2020-01-01T00:00:00.000Z', status: 'DONE' })).toBe(false);
  });
});

describe('calendar grid', () => {
  it('starts on Monday and covers the whole month', () => {
    const days = monthGrid(2026, 1); // February 2026 starts on a Sunday
    expect(days[0]).toBe('2026-01-26');
    expect(days).toContain('2026-02-28');
    expect(days.length % 7).toBe(0);
  });
});

describe('redirect after login', () => {
  it('accepts only paths inside the app', () => {
    expect(safeNext('/projects?x=1')).toBe('/projects?x=1');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', null]) expect(safeNext(bad)).toBe('/dashboard');
  });
});

it('describes changes without internal ids', () => {
  const entry = { before: { status: 'TODO', assigneeId: 'a' }, after: { status: 'IN_PROGRESS', assigneeId: 'b' } } as unknown as Activity;
  expect(activityChanges(entry)).toEqual(['Status: To Do → In Progress']);
});
