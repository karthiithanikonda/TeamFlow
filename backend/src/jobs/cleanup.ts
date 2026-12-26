import { db } from '../config/db.js';

/** Removes expired sessions and used or expired one-time tokens. */
export async function runCleanup(now = new Date()) {
  const expired = { OR: [{ expiresAt: { lt: now } }, { usedAt: { not: null } }] };
  await db.userSession.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.passwordResetToken.deleteMany({ where: expired });
  await db.emailVerificationToken.deleteMany({ where: expired });
}
