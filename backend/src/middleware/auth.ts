import type { RequestHandler } from 'express';
import { db } from '../config/db.js';
import { env, isProduction } from '../config/env.js';
import type { OrgContext, UserContext } from '../types/context.js';
import { csrfTokenFor, hashToken, safeEqual } from '../utils/crypto.js';
import { AppError, forbidden, unauthorized } from '../utils/errors.js';

declare module 'express-serve-static-core' {
  interface Request {
    auth?: UserContext & Partial<OrgContext>;
  }
}

/** The __Host- prefix makes browsers insist on Secure, no Domain and Path=/. It only works over HTTPS. */
export const SESSION_COOKIE = isProduction && env.APP_URL.startsWith('https:') ? '__Host-tf_session' : 'tf_session';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const LAST_SEEN_INTERVAL_MS = 5 * 60_000;

/** Looks up a session cookie value. Shared by the REST API and the Socket.IO handshake. */
export async function findSession(token: string | undefined): Promise<UserContext | null> {
  if (!token) return null;
  const session = await db.userSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: { select: { id: true, email: true, name: true, platformRole: true, status: true, emailVerifiedAt: true } } },
  });
  if (!session || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') return null;
  if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
    await db.userSession.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
  }
  const { id, email, name, platformRole, emailVerifiedAt } = session.user;
  return { sessionId: session.id, user: { id, email, name, platformRole, emailVerified: emailVerifiedAt !== null } };
}

/** First CSRF layer: a browser always sends Origin on cross-site writes, and ours must match. */
export const checkOrigin: RequestHandler = (req, _res, next) => {
  const origin = req.get('origin');
  if (!SAFE_METHODS.has(req.method) && origin && origin !== new URL(env.APP_URL).origin) {
    throw forbidden('This request came from another site.', 'BAD_ORIGIN');
  }
  next();
};

export const requireUser: RequestHandler = async (req, _res, next) => {
  const auth = await findSession(req.cookies?.[SESSION_COOKIE]);
  if (!auth) throw unauthorized();
  // Second CSRF layer: writes must carry a token that only our own pages can read.
  if (!SAFE_METHODS.has(req.method) && !safeEqual(req.get('x-csrf-token') ?? '', csrfTokenFor(auth.sessionId))) {
    throw forbidden('Your session changed. Reload the page and try again.', 'BAD_CSRF_TOKEN');
  }
  req.auth = auth;
  next();
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Loads the caller's membership of one organization, or refuses. */
export async function loadOrgContext(auth: UserContext, orgId: string | undefined): Promise<OrgContext> {
  if (!orgId || !UUID.test(orgId)) throw new AppError(400, 'ORG_REQUIRED', 'Choose an organization first.');
  const membership = await db.organizationMember.findUnique({
    where: { organizationId_userId: { organizationId: orgId, userId: auth.user.id } },
    include: { organization: { select: { name: true, status: true } } },
  });
  if (!membership) throw forbidden('You are not a member of this organization.', 'NOT_A_MEMBER');
  if (membership.organization.status === 'SUSPENDED') {
    throw forbidden('This organization is suspended. Contact the platform administrator.', 'ORG_SUSPENDED');
  }
  return { ...auth, orgId, orgName: membership.organization.name, orgRole: membership.role };
}

/** Tenant boundary. The organization comes from the X-Organization-Id header, or from ?organizationId= on download links. */
export const requireOrg: RequestHandler = async (req, _res, next) => {
  const fromQuery = req.method === 'GET' && typeof req.query.organizationId === 'string' ? req.query.organizationId : undefined;
  req.auth = await loadOrgContext(req.auth!, req.get('x-organization-id') ?? fromQuery);
  next();
};

export const requireSuperAdmin: RequestHandler = (req, _res, next) => {
  if (req.auth?.user.platformRole !== 'SUPER_ADMIN') throw forbidden();
  next();
};
