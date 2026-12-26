import type { Request, Response } from 'express';
import { db } from '../../config/db.js';
import { env, isProduction } from '../../config/env.js';
import { SESSION_COOKIE } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rate-limit.js';
import { hashToken } from '../../utils/crypto.js';
import { DAY_MS } from '../../utils/dates.js';
import { conflict } from '../../utils/errors.js';
import { apiModule, idParam } from '../../utils/http.js';
import { changePasswordBody, forgotBody, loginBody, registerBody, resetBody, verifyBody } from './auth.schemas.js';
import * as auth from './auth.service.js';

export const authModule = apiModule('/auth', 'Authentication');

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: isProduction && env.APP_URL.startsWith('https:'),
  path: '/',
};
const clientOf = (req: Request) => ({ userAgent: req.get('user-agent'), ipAddress: req.ip });

async function startSession(req: Request, res: Response, created: { token: string; sessionId: string }) {
  // Never keep an older session alive behind a new login (session fixation).
  const previous = req.cookies?.[SESSION_COOKIE];
  if (previous) await db.userSession.deleteMany({ where: { tokenHash: hashToken(previous) } });
  res.cookie(SESSION_COOKIE, created.token, { ...cookieOptions, maxAge: env.SESSION_DAYS * DAY_MS });
  const session = await db.userSession.findUniqueOrThrow({ where: { id: created.sessionId } });
  return auth.describeSession(session.userId, session.id);
}

authModule.post(
  '/register',
  { access: 'public', use: [authLimiter], body: registerBody, status: 201, summary: 'Create an account and log in' },
  async ({ req, res, body }) => startSession(req, res, await auth.register(body, clientOf(req))),
);

authModule.post('/login', { access: 'public', use: [authLimiter], body: loginBody, summary: 'Log in' }, async ({ req, res, body }) =>
  startSession(req, res, await auth.login(body, clientOf(req))),
);

authModule.post('/logout', { access: 'user', summary: 'Log out of this device' }, async ({ res, ctx }) => {
  await auth.revokeSessions(ctx.user.id, { only: ctx.sessionId });
  res.clearCookie(SESSION_COOKIE, cookieOptions);
});

authModule.get('/me', { access: 'user', summary: 'Current user, organizations and CSRF token' }, async ({ res, ctx }) => {
  res.setHeader('Cache-Control', 'no-store');
  return auth.describeSession(ctx.user.id, ctx.sessionId);
});

authModule.post(
  '/forgot-password',
  { access: 'public', use: [authLimiter], body: forgotBody, summary: 'Email a password reset link' },
  async ({ body }) => {
    await auth.forgotPassword(body.email);
    return { message: 'If an account exists for this address, an email is on its way.' };
  },
);

authModule.post(
  '/reset-password',
  { access: 'public', use: [authLimiter], body: resetBody, summary: 'Set a new password with a reset token' },
  ({ body }) => auth.resetPassword(body.token, body.password),
);

authModule.post(
  '/verify-email',
  { access: 'public', use: [authLimiter], body: verifyBody, summary: 'Confirm an email address with a token' },
  ({ body }) => auth.verifyEmail(body.token),
);

authModule.post('/resend-verification', { access: 'user', use: [authLimiter], summary: 'Send the confirmation email again' }, async ({ ctx }) => {
  if (ctx.user.emailVerified) throw conflict('Your email is already confirmed.', 'ALREADY_VERIFIED');
  await auth.sendVerificationEmail(ctx.user);
});

authModule.post(
  '/change-password',
  { access: 'user', use: [authLimiter], body: changePasswordBody, summary: 'Change the password and log out other devices' },
  ({ ctx, body }) => auth.changePassword(ctx, body.currentPassword, body.newPassword),
);

authModule.get('/sessions', { access: 'user', summary: 'Devices that are logged in' }, async ({ ctx }) => {
  const sessions = await db.userSession.findMany({
    where: { userId: ctx.user.id, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: 'desc' },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, lastSeenAt: true },
  });
  return sessions.map((session) => ({ ...session, current: session.id === ctx.sessionId }));
});

authModule.delete('/sessions/:id', { access: 'user', params: idParam, summary: 'Log out one device' }, async ({ ctx, params }) => ({
  revoked: await auth.revokeSessions(ctx.user.id, { only: params.id }),
}));

authModule.delete('/sessions', { access: 'user', summary: 'Log out all other devices' }, async ({ ctx }) => ({
  revoked: await auth.revokeSessions(ctx.user.id, { except: ctx.sessionId }),
}));
