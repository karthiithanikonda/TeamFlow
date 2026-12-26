# TeamFlow

[![CI](https://github.com/karthiithanikonda/TeamFlow/actions/workflows/ci.yml/badge.svg)](https://github.com/karthiithanikonda/TeamFlow/actions)

Project management and real-time team collaboration for companies, in one web application.

![TeamFlow dashboard](docs/screenshots/dashboard.png)

## The problem

Teams often keep tasks in one app, chat in another, files in a third and reports in a spreadsheet. Nobody sees the whole picture, and late work is noticed too late. TeamFlow keeps projects, tasks, deadlines, files and conversations of a company together, and shows early which deadline is at risk and why.

## Features

- **Companies and roles:** each company has its own private workspace. Six roles: super admin, owner or admin, project manager, team leader, employee and viewer.
- **Projects and tasks:** priorities, deadlines, subtasks, labels, comments, mentions, files and history.
- **Kanban board:** drag and drop by mouse, touch or keyboard. Everybody sees a move at once.
- **Sprints:** backlog, sprint planning, burndown chart and sprint report.
- **Messages:** project chat and direct chat with typing and read indicators, files and unread counts.
- **Workload and deadline warnings:** calculated from estimates, capacity and dates, always with a reason.
- **Notifications:** in the app and by email, with settings per event.
- **Analytics:** for the organization, a team, a project or yourself. Export as PDF or CSV.
- **Assistant:** suggests subtasks, summaries and next steps. It works with any OpenAI-compatible service, including a free local Ollama. Without one it uses simple built-in rules and says so.
- **Administration:** platform overview, organizations and accounts for the super admin.
- Light and dark theme, and layouts for phone, tablet and desktop.

| Analytics | Chat |
| --- | --- |
| ![Analytics](docs/screenshots/analytics.png) | ![Chat](docs/screenshots/chat.png) |

![Project in the dark theme](docs/screenshots/project-dark.png)

## Technology

| Part | Used |
| --- | --- |
| Web app | React 19, TypeScript, Vite, Tailwind CSS, Radix UI, TanStack Query, React Hook Form, Zod, dnd-kit, Recharts |
| API | Node.js, Express 5, TypeScript, Zod, OpenAPI |
| Real time | Socket.IO |
| Data | PostgreSQL with Prisma. Redis and BullMQ are optional |
| Tests | Vitest, Supertest, Testing Library, Playwright |
| Operations | Docker, Docker Compose, GitHub Actions |

## Start on Windows

1. Install [Node.js](https://nodejs.org) 22.12 or newer and [PostgreSQL](https://www.postgresql.org/download/windows/) 15 or newer. 
2. Download this repository.
3. Double-click `Start_TeamFlow.bat`. The first time it installs packages, creates a private database for TeamFlow and adds demo data. Other databases on the computer are not touched.
4. Open <http://localhost:5173>.

The same steps in PowerShell, or on macOS and Linux:

```powershell
git clone https://github.com/karthiithanikonda/TeamFlow.git
cd TeamFlow
npm install
npm run setup
npm run dev
```

### Demo accounts

These accounts exist only in the demo data on your own computer. The password of all of them is `TeamFlow-demo-1`.

| Email | Role |
| --- | --- |
| asha@demo.teamflow.local | Owner |
| priya@demo.teamflow.local | Project manager |
| rahul@demo.teamflow.local | Team leader |
| arjun@demo.teamflow.local | Employee |
| victor@demo.teamflow.local | Viewer |
| super@demo.teamflow.local | Super admin |

Emails are not really sent during development. Read them at <http://localhost:5173/dev/inbox>.

## Start with Docker

```powershell
Copy-Item .env.example .env
# Open .env and fill in POSTGRES_PASSWORD and SESSION_SECRET
docker compose up --build
```

Open <http://localhost:8080>.

## Tests

```powershell
npm run lint
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
```

See the [testing guide](TESTING_GUIDE.md) for the test database.

## How it is built

The browser talks to one Express API over HTTP and Socket.IO. The API is a modular monolith: each area, such as tasks or messaging, has its own module with routes and a service. All access rules live in one place, and every query is limited to one organization. More in [ARCHITECTURE.md](ARCHITECTURE.md).

## Documentation

[Overview](PROJECT_OVERVIEW.md) · [Requirements](REQUIREMENTS.md) · [Architecture](ARCHITECTURE.md) · [Database](DATABASE_DESIGN.md) · [API](docs/API_DOCUMENTATION.md) · [Security](SECURITY.md) · [Development](DEVELOPMENT_GUIDE.md) · [Deployment](DEPLOYMENT_GUIDE.md) · [Testing](TESTING_GUIDE.md) · [Status](PROJECT_STATUS.md) · [Contributing](CONTRIBUTING.md)

## Future improvements

- Two-factor login and single sign-on
- Calendar synchronisation with Google and Outlook
- Mobile apps with push notifications
- Database row-level security as a second barrier between companies
- Time tracking with a timer, and custom task fields
