import { Router, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import { requireOrg, requireSuperAdmin, requireUser } from '../middleware/auth.js';
import type { HttpContext, OrgContext, UserContext } from '../types/context.js';

export type Access = 'public' | 'user' | 'org' | 'admin';

type ContextFor<A extends Access> = A extends 'public' ? unknown : A extends 'org' ? { ctx: OrgContext } : { ctx: UserContext };
type Out<S> = S extends z.ZodType ? z.output<S> : undefined;

export interface RouteSpec<A extends Access, P, Q, B> {
  summary: string;
  /** Who may call it, in words. Shown in the API documentation. */
  permission?: string;
  access: A;
  params?: P;
  query?: Q;
  body?: B;
  status?: number;
  /** Extra middleware, for example rate limits or multipart parsing. */
  use?: RequestHandler[];
  /** Name of the file field for multipart uploads. */
  fileField?: string;
  /** Content type when the route sends a file instead of JSON. */
  produces?: string;
}

export interface RegisteredRoute extends RouteSpec<Access, z.ZodType, z.ZodType, z.ZodType> {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  tag: string;
}

/** Every route registers itself here, and the OpenAPI document is generated from it. */
export const routeRegistry: RegisteredRoute[] = [];

/** Returned by handlers that already wrote the response, such as downloads. */
export const RESPONSE_SENT = Symbol('response-sent');

const guards: Record<Access, RequestHandler[]> = {
  public: [],
  user: [requireUser],
  org: [requireUser, requireOrg],
  admin: [requireUser, requireSuperAdmin],
};

/**
 * Groups the routes of one module. Declaring access, validation and documentation in one
 * place means a route cannot be added without saying who may call it.
 */
export function apiModule(basePath: string, tag: string) {
  const router = Router();

  const add =
    (method: RegisteredRoute['method']) =>
    <
      A extends Access,
      P extends z.ZodType | undefined = undefined,
      Q extends z.ZodType | undefined = undefined,
      B extends z.ZodType | undefined = undefined,
    >(
      path: string,
      spec: RouteSpec<A, P, Q, B>,
      handler: (input: HttpContext<Out<P>, Out<Q>, Out<B>> & ContextFor<A>) => Promise<unknown>,
    ) => {
      routeRegistry.push({ ...(spec as unknown as RegisteredRoute), method, path: `${basePath}${path === '/' ? '' : path}`, tag });
      router[method](path, ...guards[spec.access], ...(spec.use ?? []), async (req: Request, res: Response) => {
        const input = {
          req,
          res,
          params: spec.params ? spec.params.parse(req.params) : undefined,
          query: spec.query ? spec.query.parse(req.query) : undefined,
          body: spec.body ? spec.body.parse(req.body ?? {}) : undefined,
          ctx: req.auth,
        };
        const data = await handler(input as never);
        if (data === RESPONSE_SENT) return;
        res.status(spec.status ?? 200).json({ data: data ?? null });
      });
    };

  return { basePath, router, get: add('get'), post: add('post'), patch: add('patch'), put: add('put'), delete: add('delete') };
}

export const idParam = z.object({ id: z.uuid() });
