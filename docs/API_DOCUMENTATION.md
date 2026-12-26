# API documentation

This file is generated from the code with `npm run docs:api`. The same information with full schemas is available while the API runs, at <http://localhost:4000/api/docs>.

## Conventions

- Base path: `/api/v1`. Requests and responses are JSON, except file uploads (`multipart/form-data`) and downloads.
- Success: `{ "data": ... }`. Lists that have pages return `{ "data": { "items", "total", "page", "pageSize" } }`.
- Error: `{ "error": { "code", "message", "details" } }` with status 400, 401, 403, 404, 409, 413, 429 or 500.
- Login: `POST /auth/login` sets an HttpOnly session cookie and returns `csrfToken`. Send it as `X-CSRF-Token` with every POST, PATCH, PUT and DELETE.
- Routes of an organization need the header `X-Organization-Id`. File downloads accept `?organizationId=` instead, so they work as plain links.
- An object of another organization, or one you may not see, always answers 404.
- A `?` after a field name means the field is optional.

## Real-time events (Socket.IO)

The browser connects to `/socket.io` with the same cookie and passes `{ auth: { organizationId } }`.

| Direction | Event | Content |
| --- | --- | --- |
| Client to server | `project:join`, `project:leave`, `conversation:join`, `conversation:leave` | Id of the project or conversation. Joining checks access again. |
| Client to server | `typing` | Conversation id |
| Server to client | `task:changed` | Project id, task id |
| Server to client | `message:new`, `message:updated`, `message:read`, `typing` | Chat |
| Server to client | `notification:new` | Notification for this user |
| Server to client | `presence:list`, `presence` | Who is online |

## Platform administration

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/admin/overview` | Platform numbers and system health | Super administrator |  |
| GET | `/admin/organizations` | All organizations | Super administrator | query: `page`?, `pageSize`?, `search`?, `status`? |
| PATCH | `/admin/organizations/:id` | Suspend or reactivate an organization | Super administrator | `status` |
| GET | `/admin/users` | All accounts | Super administrator | query: `page`?, `pageSize`?, `search`?, `status`? |
| PATCH | `/admin/users/:id` | Disable or enable an account | Super administrator | `status` |
| GET | `/admin/settings` | Platform settings | Super administrator |  |
| PATCH | `/admin/settings` | Change platform settings | Super administrator | `registrationOpen` |

## Assistant

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/ai/status` | Whether an AI provider is configured | Any logged-in user |  |
| POST | `/ai/projects/:id/summary` | Project status report | Project members except viewers |  |
| POST | `/ai/projects/:id/ask` | Ask about a project | Project members except viewers | `question` |
| POST | `/ai/tasks/:id/summary` | Summarize a task discussion | Project members except viewers |  |
| POST | `/ai/tasks/:id/breakdown` | Suggest subtasks. Nothing is saved | Project members except viewers |  |

## Analytics

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/analytics/dashboard` | Main dashboard for the current user | Any member of the organization |  |
| GET | `/analytics/organization` | Organization dashboard | Owner, admin |  |
| GET | `/analytics/projects/:id` | Project dashboard | Project members |  |
| GET | `/analytics/teams/:id` | Team dashboard | Owner, admin, project manager, team leader |  |
| GET | `/analytics/people/:id` | Employee dashboard | The person, owner, admin, project manager, team leader |  |
| GET | `/analytics/workload` | Workload per person | Owner, admin, project manager, team leader | query: `teamId`?, `projectId`? |
| GET | `/analytics/risks` | Tasks that may miss their deadline, with reasons | Any member of the organization | query: `projectId`? |
| GET | `/analytics/export` | Download a report as CSV or PDF | Organization report: owner, admin. Project report: manager, lead, viewer | query: `scope`, `projectId`?, `format`?, `organizationId`? |

## Files

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/attachments` | List files | Files of the projects I can see | query: `page`?, `pageSize`?, `projectId`?, `taskId`?, `search`? |
| POST | `/attachments` | Upload a project document | Project members except viewers | file `file`; query: `projectId` |
| GET | `/attachments/:id/download` | Download or preview a file. The organization may be given as ?organizationId= | People who can see the project or conversation | query: `inline`?, `organizationId`? |
| DELETE | `/attachments/:id` | Delete a file | The uploader, project manager |  |

## Activity history

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/activity` | Activity history | Owners and admins see everything, others the projects they belong to | query: `page`?, `pageSize`?, `projectId`?, `actorId`?, `entityType`?, `from`?, `to`? |

## Authentication

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | Create an account and log in | Everyone | `name`, `email`, `password` |
| POST | `/auth/login` | Log in | Everyone | `email`, `password` |
| POST | `/auth/logout` | Log out of this device | Any logged-in user |  |
| GET | `/auth/me` | Current user, organizations and CSRF token | Any logged-in user |  |
| POST | `/auth/forgot-password` | Email a password reset link | Everyone | `email` |
| POST | `/auth/reset-password` | Set a new password with a reset token | Everyone | `token`, `password` |
| POST | `/auth/verify-email` | Confirm an email address with a token | Everyone | `token` |
| POST | `/auth/resend-verification` | Send the confirmation email again | Any logged-in user |  |
| POST | `/auth/change-password` | Change the password and log out other devices | Any logged-in user | `currentPassword`, `newPassword` |
| GET | `/auth/sessions` | Devices that are logged in | Any logged-in user |  |
| DELETE | `/auth/sessions/:id` | Log out one device | Any logged-in user |  |
| DELETE | `/auth/sessions` | Log out all other devices | Any logged-in user |  |

## Tasks

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| PATCH | `/comments/:id` | Edit a comment | The author | `body` |
| DELETE | `/comments/:id` | Delete a comment | The author, project manager |  |
| POST | `/tasks` | Create a task | Project manager, project lead | `title`, `description`?, `priority`?, `assigneeId`?, `startDate`?, `dueDate`?, `estimatedHours`?, `actualHours`?, `labelIds`?, `projectId`, `status`?, `sprintId`? |
| GET | `/tasks` | Search, filter and sort tasks | Tasks of the projects I can see | query: `page`?, `pageSize`?, `projectId`?, `sprintId`?, `backlog`?, `search`?, `status`?, `priority`?, `assigneeId`?, `labelId`?, `overdue`?, `dueFrom`?, `dueTo`?, `sort`?, `order`? |
| GET | `/tasks/board` | Kanban board of a project | Project members | query: `projectId`, `sprintId`?, `assigneeId`? |
| GET | `/tasks/:id` | Task details | Project members |  |
| PATCH | `/tasks/:id` | Edit or reassign a task | Project manager, project lead. The assignee may log hours | `title`?, `description`?, `priority`?, `assigneeId`?, `startDate`?, `dueDate`?, `estimatedHours`?, `actualHours`?, `labelIds`? |
| PATCH | `/tasks/:id/status` | Move a task to another column or position | Managers and leads: any change. Assignee: everything except Done | `status`, `beforeTaskId`?, `blockedReason`? |
| DELETE | `/tasks/:id` | Delete a task | Project manager |  |
| POST | `/tasks/:id/subtasks` | Add subtasks | Managers, leads, assignee | `titles` |
| PATCH | `/tasks/:id/subtasks/:subtaskId` | Edit or tick a subtask | Managers, leads, assignee | `title`?, `isDone`? |
| DELETE | `/tasks/:id/subtasks/:subtaskId` | Delete a subtask | Managers, leads, assignee |  |
| GET | `/tasks/:id/comments` | Task discussion | Project members |  |
| POST | `/tasks/:id/comments` | Add a comment and mention people | Project members except viewers | `body`, `mentionIds`? |
| POST | `/tasks/:id/attachments` | Attach a file | Project members except viewers | file `file` |
| GET | `/tasks/:id/history` | Change history of a task | Project members |  |

## Development

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/dev/emails` | Development inbox. Does not exist in production | Everyone |  |

## Invitations

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| POST | `/invitations/preview` | Show what an invitation is for | Everyone | `token` |
| POST | `/invitations/accept` | Join the organization | The invited email address | `token` |

## Labels

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/labels` | Labels of the workspace | Any member of the organization |  |
| POST | `/labels` | Create a label | Owner, admin, project manager, team leader | `name`, `color` |
| PATCH | `/labels/:id` | Edit a label | Owner, admin, project manager, team leader | `name`?, `color`? |
| DELETE | `/labels/:id` | Delete a label | Owner, admin, project manager, team leader |  |

## Messaging

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/conversations` | My conversations with unread counts | Any member of the organization |  |
| POST | `/conversations/direct` | Open a one-to-one conversation | Everyone except viewers | `userId` |
| GET | `/conversations/:id/messages` | Message history | People in the conversation | query: `before`?, `limit`? |
| POST | `/conversations/:id/messages` | Send a message | People in the conversation except viewers | `body` |
| POST | `/conversations/:id/files` | Send a file, with optional text in the field "body" | People in the conversation except viewers | file `file` |
| POST | `/conversations/:id/read` | Mark a conversation as read | People in the conversation |  |
| PATCH | `/messages/:id` | Edit a message | The sender, within one hour | `body` |
| DELETE | `/messages/:id` | Delete a message | The sender, project manager |  |

## Notifications

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/notifications` | My notifications | Any logged-in user | query: `page`?, `pageSize`?, `unread`? |
| GET | `/notifications/unread-count` | Number of unread notifications | Any logged-in user |  |
| POST | `/notifications/read-all` | Mark all as read | Any logged-in user |  |
| POST | `/notifications/:id/read` | Mark one as read | Any logged-in user |  |
| PATCH | `/notifications/:id` | Mark one as read or unread | Any logged-in user | `read` |

## Organizations

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| POST | `/organizations` | Create an organization | Any user with a confirmed email | `name`, `description`?, `website`?, `industry`? |
| GET | `/organizations` | Organizations I belong to | Any logged-in user |  |
| GET | `/organizations/:id` | Organization details | Members |  |
| PATCH | `/organizations/:id` | Update details and workspace settings | Owner, admin | `name`?, `description`?, `website`?, `industry`?, `timezone`?, `managersCanCreateProjects`?, `deadlineWarningDays`? |
| PUT | `/organizations/:id/logo` | Upload the logo | Owner, admin | file `file` |
| GET | `/organizations/:id/logo` | Logo image | Members |  |
| GET | `/organizations/:id/members` | Employee directory | Members | query: `page`?, `pageSize`?, `search`?, `role`?, `availability`?, `teamId`? |
| PATCH | `/organizations/:id/members/:userId` | Change role, availability or weekly capacity | Owner, admin. Everyone may change their own availability | `role`?, `availability`?, `weeklyCapacityHours`? |
| DELETE | `/organizations/:id/members/:userId` | Remove a member or leave | Owner, admin. Everyone may leave |  |
| GET | `/organizations/:id/invitations` | Open invitations | Owner, admin |  |
| POST | `/organizations/:id/invitations` | Invite someone by email | Owner, admin | `email`, `role`? |
| DELETE | `/organizations/:id/invitations/:invitationId` | Cancel an invitation | Owner, admin |  |

## Projects

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| POST | `/projects` | Create a project | Owner, admin, project manager (if the workspace allows it) | `name`, `key`?, `description`?, `status`?, `priority`?, `managerId`?, `startDate`?, `dueDate`? |
| GET | `/projects` | List projects | Owners and admins see all projects, others see the projects they belong to | query: `page`?, `pageSize`?, `search`?, `status`?, `priority`?, `includeArchived`?, `sort`?, `order`? |
| GET | `/projects/:id` | Project details and my permissions | Project members |  |
| PATCH | `/projects/:id` | Edit, archive or change the status of a project | Project manager | `name`?, `key`?, `description`?, `status`?, `priority`?, `managerId`?, `startDate`?, `dueDate`? |
| DELETE | `/projects/:id` | Delete a project and everything in it | Project manager | `confirmName` |
| GET | `/projects/:id/members` | Project members | Project members |  |
| PUT | `/projects/:id/members/:userId` | Add a member or change their role | Project manager | `role`? |
| DELETE | `/projects/:id/members/:userId` | Remove a member | Project manager. Everyone may leave |  |

## Search

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/search` | Search projects, tasks, people, teams, comments and files | Results are limited to what I can open | query: `page`?, `pageSize`?, `q`, `type`?, `sort`? |

## Sprints

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/sprints` | Sprints of a project | Project members | query: `projectId` |
| POST | `/sprints` | Plan a sprint | Project manager | `name`, `goal`?, `startDate`, `endDate`, `projectId` |
| GET | `/sprints/:id/report` | Sprint report with burndown | Project members |  |
| PATCH | `/sprints/:id` | Edit a sprint | Project manager | `name`?, `goal`?, `startDate`?, `endDate`? |
| DELETE | `/sprints/:id` | Delete a sprint that has not started | Project manager |  |
| POST | `/sprints/:id/start` | Start a sprint | Project manager |  |
| POST | `/sprints/:id/complete` | Complete a sprint and move unfinished tasks | Project manager | `moveToSprintId`? |
| POST | `/sprints/:id/tasks` | Add tasks to a sprint | Project manager | `taskIds` |
| DELETE | `/sprints/:id/tasks/:taskId` | Remove a task from a sprint | Project manager |  |

## Teams

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| GET | `/teams` | All teams | Any member of the organization |  |
| GET | `/teams/:id` | One team | Any member of the organization |  |
| POST | `/teams` | Create a team | Owner, admin | `name`, `description`?, `leadId`? |
| PATCH | `/teams/:id` | Edit a team | Owner, admin | `name`?, `description`?, `leadId`? |
| DELETE | `/teams/:id` | Delete a team | Owner, admin |  |
| POST | `/teams/:id/members` | Add a team member | Owner, admin, leader of the team | `userId` |
| DELETE | `/teams/:id/members/:userId` | Remove a team member | Owner, admin, leader of the team |  |

## Users

| Method | Path | What it does | Who | Input |
| --- | --- | --- | --- | --- |
| PATCH | `/users/me` | Update my profile | Any logged-in user | `name`?, `jobTitle`?, `phone`?, `bio`? |
| PUT | `/users/me/avatar` | Upload my profile picture | Any logged-in user | file `file` |
| DELETE | `/users/me/avatar` | Remove my profile picture | Any logged-in user |  |
| GET | `/users/:id/avatar` | Profile picture | People who share an organization |  |
| GET | `/users/me/notification-preferences` | My notification preferences | Any logged-in user |  |
| PUT | `/users/me/notification-preferences` | Change one notification preference | Any logged-in user | `type`, `inApp`, `email` |
