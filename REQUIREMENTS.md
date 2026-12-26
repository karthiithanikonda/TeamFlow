# Requirements

## Functional

| Area | Requirement |
| --- | --- |
| Accounts | Register, confirm the email, log in and out, reset and change the password, see and end sessions |
| Organizations | Create a workspace, invite people, set roles and weekly hours, remove members, belong to several organizations |
| Teams | Create teams, choose a lead, manage members |
| Projects | Create, edit, archive and delete; members with project roles; progress; files; activity |
| Tasks | Create, edit, assign, delete; status, priority, dates, hours, labels, subtasks, comments, mentions, files |
| Board | Five columns, drag and drop, order inside a column, filters, live updates |
| Sprints | Backlog, plan, start and complete a sprint, burndown, report. One running sprint per project |
| Messages | Project and direct chat, files, edit and delete, typing, read state, unread count |
| Notifications | In the app and by email, settings per type, no duplicates |
| Workload | Open hours and tasks compared with weekly capacity |
| Deadline risk | Overdue, blocked, too little time left; every warning gives its reason |
| Analytics | Organization, team, project and person; PDF and CSV export |
| Search | Projects, tasks and people the user may see |
| Assistant | Subtask, summary and next-step suggestions that a person accepts or ignores |
| Administration | Platform numbers, health, organizations, accounts, open or closed registration |

## Rules

- An assignee cannot mark their own task as done. They send it to review, and a manager or lead approves it.
- Nobody gives out a role above their own. Only an owner changes an owner, and the last owner cannot leave.
- A task of an archived or completed project needs a reopened project first.
- History entries cannot be changed or deleted.

## Non-functional

- **Privacy:** data of one organization is never visible to another. A foreign id answers "not found".
- **Security:** see [SECURITY.md](SECURITY.md).
- **Usability:** works from 360 pixels width, with the keyboard, and in light and dark theme.
- **Speed:** lists are paged and the columns used for filtering have indexes. No load test has been done yet.
- **Operation:** starts with one command, stops cleanly, reports its health at `/health`.
