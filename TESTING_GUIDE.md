# Testing guide

| Level | Where | What |
| --- | --- | --- |
| Unit | `backend/tests/unit`, `frontend/src/**/*.test.ts(x)` | Permission matrix, risk and workload rules, dates, formats, dialogs |
| Integration | `backend/tests/integration` | Real API with a real PostgreSQL database: login, roles, separation of companies, projects, tasks, sprints, chat, files, live events, rate limits |
| Browser | `e2e` | Production build in Chromium: from registration to analytics with three people at once |

## Test database

The tests erase the data of the database they use, so it must be a separate one. Its name must contain `test`, otherwise they refuse to start. `npm run setup` creates `teamflow_test` and writes `TEST_DATABASE_URL` to `backend/.env`.

## Run

```powershell
npm test
npm run test:unit -w backend

npx playwright install chromium
# Copy the value of TEST_DATABASE_URL from backend/.env
$env:TEST_DATABASE_URL="postgresql://..."
npm run test:e2e
```

Do not run `npm test` and `npm run test:e2e` at the same time. They share the test database.

The browser tests build the web app and start their own server on port 4100. For a failed test, `test-results` contains a screenshot and a trace that opens with `npx playwright show-trace`.

GitHub Actions runs all levels, and also builds and starts the Docker setup, for every push to `main`.
