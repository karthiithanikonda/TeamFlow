import type { Request, Response } from 'express';
import type { OrgRole, PlatformRole } from '../generated/prisma/enums.js';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  platformRole: PlatformRole;
  emailVerified: boolean;
}

export interface UserContext {
  user: AuthUser;
  sessionId: string;
}

/** The caller inside one organization. Every tenant-scoped service takes this as its first argument. */
export interface OrgContext extends UserContext {
  orgId: string;
  orgName: string;
  orgRole: OrgRole;
}

export interface HttpContext<P, Q, B> {
  req: Request;
  res: Response;
  params: P;
  query: Q;
  body: B;
}
