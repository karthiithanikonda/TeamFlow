# Architecture

```mermaid
flowchart LR
  Browser["Web app (React)"] -->|"HTTP /api/v1"| API["API (Express)"]
  Browser <-->|Socket.IO| API
  API --> PG[(PostgreSQL)]
  API -.optional.-> Redis[("Redis: job queue, rate limits, Socket.IO between processes")]
  API --> Files["Files: local folder or S3"]
  API -.optional.-> SMTP[Mail server]
  API -.optional.-> AI["OpenAI-compatible AI service"]
```

## Backend

```text
backend/src
  config/      environment, database, Redis, log
  middleware/  login, organization, CSRF, origin check, rate limits, errors
  modules/     one folder per area: routes (input, access) and service (rules, data)
  services/    shared rules: permissions, project access, audit, notifications, risk, files, email
  jobs/        background work: emails, deadline scan, cleanup
  sockets/     Socket.IO server
  utils/       small helpers
```

A request passes these steps:

1. Rate limit and origin check
2. Session cookie, then CSRF token for requests that change data
3. Membership in the organization named by `X-Organization-Id`
4. Input validation with Zod
5. The service checks the permission, changes the data and writes the history in one transaction
6. Notifications and live events go out after the transaction

`utils/http.ts` registers a route together with its access level, input and description. The OpenAPI document comes from the same registration, so documentation and code stay equal.

## Permissions

`services/permissions.ts` is the only file that says which role may do what. It has no database access, so unit tests cover it completely. `services/access.ts` loads a project or task and answers "not found" when it belongs to someone else.

The web app uses the permission list from the API only to hide buttons. The API checks again every time.

## Real time

After login the browser opens a Socket.IO connection with the same cookie. The server puts it in rooms for the user, the organization and the open project or conversation. Joining a room runs the same access check as the HTTP route. An event says what changed, and the browser loads the new data through the API. So a live event can never show more than the API allows. When access is taken away, the server removes the person from the rooms.

## Background work

With `REDIS_URL`, BullMQ runs emails, the deadline scan and cleanup. Without it, the same functions run inside the API process. Every notification has a unique key in the database, so repeating a job does not repeat the notification.

Results are not cached in Redis. The analytics queries read the database directly, which keeps the numbers current. Add a cache when measurements show a need.

## Frontend

```text
frontend/src
  api/         one HTTP client: cookie, CSRF token, organization, errors
  context/     session, live connection, theme
  components/  ui (buttons, dialogs), common, charts, layout
  pages/       one folder per area, loaded when needed
```

Data from the server lives in TanStack Query. Changes refresh the affected queries by name. Filters are kept in the address, so a filtered list can be shared as a link.

## Several API processes

Set `REDIS_URL`: rate limits, jobs and Socket.IO events are then shared. Use S3 storage instead of a local folder, and sticky sessions in the load balancer for Socket.IO. The online indicator is kept per process, so it is only exact with one process.
