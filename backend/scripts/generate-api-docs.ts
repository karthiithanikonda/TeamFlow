/** Writes docs/API_DOCUMENTATION.md from the registered routes. */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import '../src/modules/index.js';
import { routeRegistry } from '../src/utils/http.js';

const who = { public: 'Everyone', user: 'Any logged-in user', org: 'Any member of the organization', admin: 'Super administrator' };
const fields = (schema?: z.ZodType) => {
  if (!schema) return '';
  const { properties = {}, required = [] } = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as { properties?: object; required?: string[] };
  return Object.keys(properties).map((name) => `\`${name}\`${required.includes(name) ? '' : '?'}`).join(', ');
};

const intro = `# API documentation

This file is generated from the code with \`npm run docs:api\`. The same information with full schemas is available while the API runs, at <http://localhost:4000/api/docs>.

## Conventions

- Base path: \`/api/v1\`. Requests and responses are JSON, except file uploads (\`multipart/form-data\`) and downloads.
- Success: \`{ "data": ... }\`. Lists that have pages return \`{ "data": { "items", "total", "page", "pageSize" } }\`.
- Error: \`{ "error": { "code", "message", "details" } }\` with status 400, 401, 403, 404, 409, 413, 429 or 500.
- Login: \`POST /auth/login\` sets an HttpOnly session cookie and returns \`csrfToken\`. Send it as \`X-CSRF-Token\` with every POST, PATCH, PUT and DELETE.
- Routes of an organization need the header \`X-Organization-Id\`. File downloads accept \`?organizationId=\` instead, so they work as plain links.
- An object of another organization, or one you may not see, always answers 404.
- A \`?\` after a field name means the field is optional.

## Real-time events (Socket.IO)

The browser connects to \`/socket.io\` with the same cookie and passes \`{ auth: { organizationId } }\`.

| Direction | Event | Content |
| --- | --- | --- |
| Client to server | \`project:join\`, \`project:leave\`, \`conversation:join\`, \`conversation:leave\` | Id of the project or conversation. Joining checks access again. |
| Client to server | \`typing\` | Conversation id |
| Server to client | \`task:changed\` | Project id, task id |
| Server to client | \`message:new\`, \`message:updated\`, \`message:read\`, \`typing\` | Chat |
| Server to client | \`notification:new\` | Notification for this user |
| Server to client | \`presence:list\`, \`presence\` | Who is online |
`;

const tags = [...new Set(routeRegistry.map(({ tag }) => tag))];
const sections = tags.map((tag) => {
  const rows = routeRegistry.filter((route) => route.tag === tag).map((route) => {
    const input = [route.fileField && `file \`${route.fileField}\``, fields(route.body), fields(route.query) && `query: ${fields(route.query)}`].filter(Boolean).join('; ');
    return `| ${route.method.toUpperCase()} | \`${route.path}\` | ${route.summary} | ${route.permission ?? who[route.access]} | ${input} |`;
  });
  return `## ${tag}\n\n| Method | Path | What it does | Who | Input |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`;
});
const target = path.resolve(import.meta.dirname, '../../docs/API_DOCUMENTATION.md');
writeFileSync(target, [intro, ...sections].join('\n'));
console.log(`Wrote ${routeRegistry.length} routes to ${target}`);
process.exit(0);
