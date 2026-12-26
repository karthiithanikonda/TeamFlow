# Development guide

## Prepare

You need Node.js 22.12 or newer and PostgreSQL 15 or newer.

```powershell
npm install
npm run setup
npm run dev
```

`npm run setup` uses the installed PostgreSQL programs to create a private database server in the folder `.data`, on port 5433 or the next free one. It then creates the databases `teamflow` and `teamflow_test`, writes `backend/.env`, creates the tables and adds demo data. It keeps an existing `backend/.env`. `npm run dev` starts this server, and `npm run db:stop` stops it.

To use the PostgreSQL server that already runs on your computer instead, run `npm run setup -- --existing-server`. It asks for the password of the user `postgres`.

| Address | What |
| --- | --- |
| http://localhost:5173 | Web app |
| http://localhost:5173/dev/inbox | Emails that would have been sent |
| http://localhost:4000/api/docs | API documentation |
| http://localhost:4000/health | Health |

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | API and web app with reload |
| `npm run lint`, `npm run typecheck` | Code checks |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | Browser tests |
| `npm run build` | Production build |
| `npm run db:migrate` | Apply migrations |
| `npm run db:migrate:dev -w backend -- --name add_something` | Create a migration after a schema change |
| `npm run db:seed` | Demo data |
| `npm run docs:api` | Write `docs/API_DOCUMENTATION.md` again |
| `npm run admin:create -w backend -- name@example.com` | Make an account super admin |

## Add an API route

1. Add it in `backend/src/modules/<area>/<area>.routes.ts` with its access level, input schema and summary.
2. Put the logic in the service. Load projects and tasks through `requireProject` or `requireTask`.
3. A new permission goes into `services/permissions.ts` and its unit test.
4. Add an integration test, also for a person who must not have access.

## Optional parts

**Redis:** set `REDIS_URL=redis://localhost:6379`.

**Assistant with Ollama:** install [Ollama](https://ollama.com), run `ollama pull llama3.2`, then set `AI_BASE_URL=http://localhost:11434/v1` and `AI_MODEL=llama3.2`.

**Real emails:** set `EMAIL_DRIVER=smtp` and `SMTP_URL`.

## Common problems

| Message | Solution |
| --- | --- |
| PostgreSQL is not running | Only with `--existing-server`: open "Services" in Windows and start `postgresql-x64-...` |
| The TeamFlow database did not start | Read `.data/postgres.log` |
| password authentication failed | Correct the password in `DATABASE_URL` in `backend/.env` |
| Port 5173 is already in use | Another program, or an older TeamFlow window, uses it. Close it |
| EADDRINUSE 4000 | Set another `PORT` in `backend/.env`, and start with `$env:API_URL="http://localhost:4001"; npm run dev` |
