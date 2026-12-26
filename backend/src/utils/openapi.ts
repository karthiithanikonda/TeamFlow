import { z } from 'zod';
import { routeRegistry, type RegisteredRoute } from './http.js';

type JsonSchema = Record<string, unknown> & { properties?: Record<string, unknown>; required?: string[] };

const toSchema = (schema: z.ZodType): JsonSchema => {
  const { $schema: _schema, ...rest } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as JsonSchema & { $schema?: string };
  return rest;
};

const parameters = (schema: z.ZodType | undefined, location: 'path' | 'query') => {
  if (!schema) return [];
  const { properties = {}, required = [] } = toSchema(schema);
  return Object.entries(properties).map(([name, value]) => ({ name, in: location, required: location === 'path' || required.includes(name), schema: value }));
};

const errorResponse = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } });

function requestBody(route: RegisteredRoute) {
  if (route.fileField) {
    return { required: true, content: { 'multipart/form-data': { schema: { type: 'object', properties: { [route.fileField]: { type: 'string', format: 'binary' } }, required: [route.fileField] } } } };
  }
  return route.body ? { required: true, content: { 'application/json': { schema: toSchema(route.body) } } } : undefined;
}

/** Builds the OpenAPI document from the registered routes, so the documentation cannot drift from the code. */
export function buildOpenApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routeRegistry) {
    const path = `/api/v1${route.path}`.replace(/:(\w+)/g, '{$1}');
    const write = route.method !== 'get';
    (paths[path] ??= {})[route.method] = {
      tags: [route.tag],
      summary: route.summary,
      description: `Access: ${route.permission ?? { public: 'Everyone', user: 'Any logged-in user', org: 'Any member of the organization', admin: 'Super administrator' }[route.access]}`,
      security: route.access === 'public' ? [] : [{ session: [], ...(write ? { csrf: [] } : {}) }],
      parameters: [
        ...(route.access === 'org' ? [{ name: 'X-Organization-Id', in: 'header', required: true, schema: { type: 'string', format: 'uuid' } }] : []),
        ...parameters(route.params, 'path'),
        ...parameters(route.query, 'query'),
      ],
      requestBody: requestBody(route),
      responses: {
        [route.status ?? 200]: route.produces
          ? { description: 'File', content: { [route.produces]: { schema: { type: 'string', format: 'binary' } } } }
          : { description: 'Success', content: { 'application/json': { schema: { type: 'object', properties: { data: {} } } } } },
        400: errorResponse('The input is not valid'),
        ...(route.access === 'public' ? {} : { 401: errorResponse('Not logged in'), 403: errorResponse('Not allowed') }),
        ...(route.params ? { 404: errorResponse('Not found, or not visible to this user') } : {}),
        429: errorResponse('Too many requests'),
      },
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: 'TeamFlow API', version: '1.0.0', description: 'Success responses are wrapped in {"data": ...}, errors in {"error": {"code", "message", "details"}}.' },
    components: {
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'tf_session' }, csrf: { type: 'apiKey', in: 'header', name: 'X-CSRF-Token' } },
      schemas: {
        Error: {
          type: 'object',
          properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} }, required: ['code', 'message'] } },
        },
      },
    },
    paths,
  };
}
