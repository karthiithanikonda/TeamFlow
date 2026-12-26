import { db, type Db } from '../config/db.js';
import type { Prisma } from '../generated/prisma/client.js';

export interface AuditEntry {
  organizationId?: string | null;
  projectId?: string | null;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  entityLabel?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}

const toJson = (value?: Record<string, unknown>) =>
  value ? (JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue) : undefined;

/** Writes one audit row. Pass the open transaction so the change and its record succeed or fail together. */
export async function audit(entry: AuditEntry, tx: Db = db) {
  await tx.activityLog.create({ data: { ...entry, before: toJson(entry.before), after: toJson(entry.after) } });
}

/** Keeps only the fields that really changed. */
export function diff<T extends object>(before: T, after: Partial<T>) {
  const was: Record<string, unknown> = {};
  const now: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof T & string)[]) {
    if (after[key] === undefined || JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    was[key] = before[key];
    now[key] = after[key];
  }
  return { before: was, after: now, changed: Object.keys(now) };
}
