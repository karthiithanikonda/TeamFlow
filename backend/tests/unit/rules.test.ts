import { describe, expect, it } from 'vitest';
import { csvCell } from '../../src/modules/analytics/export.service.js';
import { burndown } from '../../src/modules/sprints/sprints.service.js';
import { diff } from '../../src/services/audit.js';
import { assessRisk, assessWorkload } from '../../src/services/risk.js';
import { daysUntil, workingDaysBetween } from '../../src/utils/dates.js';
import { hashPassword, verifyPassword } from '../../src/utils/crypto.js';
import { parseCookie } from '../../src/sockets/cookies.js';

const now = new Date('2026-03-04T10:00:00Z'); // a Wednesday
const date = (value: string) => new Date(`${value}T00:00:00Z`);
const task = { status: 'IN_PROGRESS' as const, startDate: null, dueDate: null, estimatedHours: null, actualHours: 0, assigneeId: 'a' };

describe('deadline risk rules', () => {
  it('ignores finished tasks', () => expect(assessRisk({ ...task, status: 'DONE', dueDate: date('2026-01-01') }, { now }).level).toBe('none'));
  it('flags overdue tasks', () => expect(assessRisk({ ...task, dueDate: date('2026-03-02') }, { now })).toEqual({ level: 'high', reasons: ['Overdue by 2 days'] }));
  it('compares the remaining work with the time left', () => {
    const risk = assessRisk({ ...task, dueDate: date('2026-03-06'), estimatedHours: 40, actualHours: 10 }, { now, warningDays: 1 });
    expect(risk.level).toBe('high');
    expect(risk.reasons[0]).toContain('30 h of work left but about 24 h');
  });
  it('only watches a started task that is due soon', () => expect(assessRisk({ ...task, dueDate: date('2026-03-06') }, { now })).toEqual({ level: 'watch', reasons: ['Due in 2 days'] }));
  it('treats an unstarted task that is due soon as high risk', () => expect(assessRisk({ ...task, status: 'TODO', dueDate: date('2026-03-05') }, { now }).reasons).toContain('Not started yet'));
  it('stays quiet when there is time', () => expect(assessRisk({ ...task, dueDate: date('2026-04-30'), estimatedHours: 8 }, { now }).level).toBe('none'));
});

describe('workload rules', () => {
  const open = (dueDate: string | null, estimatedHours: number | null, actualHours = 0) => ({ status: 'TODO' as const, dueDate: dueDate ? date(dueDate) : null, estimatedHours, actualHours });
  it('adds up remaining hours, not task counts', () => {
    const result = assessWorkload([open('2026-03-06', 30, 10), open('2026-03-30', 50), open(null, null)], 40, 'AVAILABLE', now);
    expect(result).toMatchObject({ activeTasks: 3, remainingHours: 70, dueThisWeekHours: 20, unestimatedTasks: 1, loadPercent: 50, overloaded: false });
  });
  it('suggests an overload when the week does not fit', () => expect(assessWorkload([open('2026-03-06', 45)], 40, 'AVAILABLE', now).overloaded).toBe(true));
  it('points out open work of people on leave', () => expect(assessWorkload([open(null, 1)], 40, 'ON_LEAVE', now).overloaded).toBe(true));
});

describe('burndown', () => {
  it('drops on the day a task is finished and has no future values', () => {
    const points = burndown(
      { startDate: date('2026-03-02'), endDate: date('2026-03-06') },
      [
        { addedAt: now, task: { estimatedHours: 5, completedAt: new Date('2026-03-03T12:00:00Z') } },
        { addedAt: now, task: { estimatedHours: 3, completedAt: null } },
      ],
      now,
    );
    expect(points.map((point) => point.remaining)).toEqual([2, 1, 1, null, null]);
    expect(points[0]!.ideal).toBe(2);
    expect(points.at(-1)!.ideal).toBe(0);
  });
});

describe('small helpers', () => {
  it('counts working days without weekends', () => expect(workingDaysBetween(date('2026-03-06'), date('2026-03-09'))).toBe(2));
  it('counts whole days', () => expect(daysUntil(date('2026-03-05'), now)).toBe(1));
  it('records only fields that changed', () => expect(diff({ a: 1, b: 2 }, { a: 1, b: 3 })).toEqual({ before: { b: 2 }, after: { b: 3 }, changed: ['b'] }));
  it('keeps spreadsheet formulas as text', () => {
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csvCell(-5)).toBe('-5');
  });
  it('hashes passwords with Argon2id', async () => {
    const hash = await hashPassword('secret-password-1');
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(hash, 'secret-password-1')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });
  it('parses cookies', () => expect(parseCookie('a=1; tf_session=x%3Dy; bad')).toEqual({ a: '1', tf_session: 'x=y' }));
});
