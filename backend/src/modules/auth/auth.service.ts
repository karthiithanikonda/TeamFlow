import { db } from '../../config/db.js';
import { env } from '../../config/env.js';
import { enqueue } from '../../jobs/queue.js';
import { audit } from '../../services/audit.js';
import { orgPermissionsOf } from '../../services/permissions.js';
import { disconnectRoom, rooms } from '../../services/realtime.js';
import type { UserContext } from '../../types/context.js';
import { csrfTokenFor, hashPassword, hashToken, randomToken, verifyPassword } from '../../utils/crypto.js';
import { DAY_MS } from '../../utils/dates.js';
import { AppError, badRequest, conflict, forbidden } from '../../utils/errors.js';
import { registrationOpen } from '../admin/settings.service.js';

const RESET_MINUTES = 30;
const VERIFY_HOURS = 24;
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

/** Compared against when the account does not exist, so both cases take equally long. */
const dummyHash = hashPassword(randomToken());

interface Client {
  userAgent?: string;
  ipAddress?: string;
}

export async function createSession(userId: string, client: Client) {
  const token = randomToken();
  const session = await db.userSession.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      userAgent: client.userAgent?.slice(0, 300),
      ipAddress: client.ipAddress,
      expiresAt: new Date(Date.now() + env.SESSION_DAYS * DAY_MS),
    },
  });
  return { token, sessionId: session.id };
}

export async function sendVerificationEmail(user: { id: string; email: string; name: string }) {
  const token = randomToken();
  await db.$transaction([
    db.emailVerificationToken.deleteMany({ where: { userId: user.id } }),
    db.emailVerificationToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + VERIFY_HOURS * 3_600_000) },
    }),
  ]);
  await enqueue('email', {
    to: user.email,
    subject: 'Confirm your email address',
    text: `Hi ${user.name},\nConfirm this address to start using TeamFlow. The link works for ${VERIFY_HOURS} hours.`,
    link: { label: 'Confirm email', url: `${env.APP_URL}/verify-email?token=${token}` },
  });
}

export async function register(input: { name: string; email: string; password: string }, client: Client) {
  const invited = await db.invitation.findFirst({ where: { email: input.email, status: 'PENDING', expiresAt: { gt: new Date() } } });
  if (!invited && !(await registrationOpen())) throw forbidden('New registrations are closed right now.', 'REGISTRATION_CLOSED');
  if (await db.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw conflict('An account with this email already exists. Log in instead.', 'EMAIL_TAKEN');
  }
  const user = await db.user.create({ data: { name: input.name, email: input.email, passwordHash: await hashPassword(input.password) } });
  await sendVerificationEmail(user);
  return createSession(user.id, client);
}

export async function login(input: { email: string; password: string }, client: Client) {
  const wrong = new AppError(401, 'BAD_CREDENTIALS', 'The email or password is not correct.');
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (!user) {
    await verifyPassword(await dummyHash, input.password);
    throw wrong;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(429, 'ACCOUNT_LOCKED', `Too many wrong passwords. Try again in ${LOCK_MINUTES} minutes or reset your password.`);
  }
  if (!(await verifyPassword(user.passwordHash, input.password))) {
    const { failedLoginCount } = await db.user.update({ where: { id: user.id }, data: { failedLoginCount: { increment: 1 } } });
    if (failedLoginCount >= MAX_FAILED_LOGINS) {
      await db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } });
    }
    throw wrong;
  }
  if (user.status !== 'ACTIVE') throw forbidden('This account has been disabled.', 'ACCOUNT_DISABLED');
  await db.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  return createSession(user.id, client);
}

export async function revokeSessions(userId: string, options: { except?: string; only?: string } = {}) {
  const sessions = await db.userSession.findMany({
    where: { userId, id: options.only ?? (options.except ? { not: options.except } : undefined) },
    select: { id: true },
  });
  await db.userSession.deleteMany({ where: { id: { in: sessions.map((session) => session.id) } } });
  // An open live connection must not outlive the session it was opened with.
  for (const session of sessions) disconnectRoom(rooms.session(session.id));
  return sessions.length;
}

/** Always answers the same way, so nobody can use it to find out who has an account. */
export async function forgotPassword(email: string) {
  const user = await db.user.findUnique({ where: { email } });
  if (!user || user.status !== 'ACTIVE') return;
  const token = randomToken();
  await db.$transaction([
    db.passwordResetToken.deleteMany({ where: { userId: user.id } }),
    db.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) },
    }),
  ]);
  await enqueue('email', {
    to: user.email,
    subject: 'Reset your password',
    text: `Hi ${user.name},\nUse this link to choose a new password. It works for ${RESET_MINUTES} minutes. If you did not ask for it, ignore this email.`,
    link: { label: 'Choose a new password', url: `${env.APP_URL}/reset-password?token=${token}` },
  });
}

export async function resetPassword(token: string, password: string) {
  const passwordHash = await hashPassword(password);
  const userId = await db.$transaction(async (tx) => {
    const record = await tx.passwordResetToken.findUnique({ where: { tokenHash: hashToken(token) } });
    // The conditional update makes the token single-use even when two requests race.
    const { count } = await tx.passwordResetToken.updateMany({
      where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (!record || count === 0) throw badRequest('This link is invalid or has expired. Ask for a new one.', 'BAD_TOKEN');
    await tx.user.update({ where: { id: record.userId }, data: { passwordHash, failedLoginCount: 0, lockedUntil: null } });
    await audit({ actorId: record.userId, action: 'user.password_reset', entityType: 'User', entityId: record.userId }, tx);
    return record.userId;
  });
  await revokeSessions(userId);
}

export async function verifyEmail(token: string) {
  await db.$transaction(async (tx) => {
    const record = await tx.emailVerificationToken.findUnique({ where: { tokenHash: hashToken(token) } });
    const { count } = await tx.emailVerificationToken.updateMany({
      where: { tokenHash: hashToken(token), usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (!record || count === 0) throw badRequest('This link is invalid or has expired. Ask for a new one.', 'BAD_TOKEN');
    await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
  });
}

export async function changePassword(ctx: UserContext, currentPassword: string, newPassword: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: ctx.user.id } });
  if (!(await verifyPassword(user.passwordHash, currentPassword))) throw badRequest('Your current password is not correct.', 'BAD_PASSWORD');
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await audit({ actorId: user.id, action: 'user.password_changed', entityType: 'User', entityId: user.id });
  await revokeSessions(user.id, { except: ctx.sessionId });
}

/** Everything the web app needs at start: the person, their organizations and the CSRF token. */
export async function describeSession(userId: string, sessionId: string) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      memberships: {
        orderBy: { joinedAt: 'asc' },
        include: { organization: { select: { id: true, name: true, slug: true, status: true, logoKey: true } } },
      },
    },
  });
  return {
    csrfToken: csrfTokenFor(sessionId),
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      jobTitle: user.jobTitle,
      phone: user.phone,
      bio: user.bio,
      hasAvatar: Boolean(user.avatarKey),
      platformRole: user.platformRole,
      emailVerified: Boolean(user.emailVerifiedAt),
    },
    organizations: user.memberships.map(({ organization, role }) => ({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      status: organization.status,
      hasLogo: Boolean(organization.logoKey),
      role,
      permissions: orgPermissionsOf(role),
    })),
  };
}
