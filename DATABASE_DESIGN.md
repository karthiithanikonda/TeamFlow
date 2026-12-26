# Database design

PostgreSQL, managed by Prisma. The schema is `backend/prisma/schema.prisma` and the migrations are in `backend/prisma/migrations`.

```mermaid
erDiagram
  User ||--o{ UserSession : "logs in with"
  User ||--o{ OrganizationMember : has
  Organization ||--o{ OrganizationMember : has
  Organization ||--o{ Invitation : sends
  Organization ||--o{ Team : has
  Team ||--o{ TeamMember : has
  User ||--o{ TeamMember : is
  Organization ||--o{ Project : owns
  Project ||--o{ ProjectMember : has
  User ||--o{ ProjectMember : is
  Project ||--o{ Task : contains
  User |o--o{ Task : "is assigned"
  Task ||--o{ Subtask : has
  Task ||--o{ Comment : has
  Task ||--o{ TaskLabel : has
  Label ||--o{ TaskLabel : marks
  Organization ||--o{ Label : defines
  Project ||--o{ Sprint : plans
  Sprint ||--o{ SprintTask : contains
  Task ||--o{ SprintTask : "is planned in"
  Project |o--o| Conversation : has
  Conversation ||--o{ ConversationMember : has
  Conversation ||--o{ Message : contains
  Message |o--o{ Attachment : has
  Task |o--o{ Attachment : has
  Project |o--o{ Attachment : has
  User ||--o{ Notification : receives
  User ||--o{ NotificationPreference : sets
  Organization |o--o{ ActivityLog : records
```

`PasswordResetToken`, `EmailVerificationToken` and `PlatformSetting` complete the schema.

## Rules inside the database

| Rule | How |
| --- | --- |
| A task belongs to the organization of its project | Composite foreign key `(projectId, organizationId)` |
| A sprint holds only tasks of its own project | Composite foreign keys on `SprintTask` |
| One running sprint per project | Partial unique index |
| Task numbers are unique in a project | Unique `(projectId, number)`, counter raised in the same transaction |
| One direct conversation for two people | Unique `(organizationId, directKey)` |
| No duplicate notification | Unique `(userId, dedupeKey)` |
| History cannot be changed | Trigger on `ActivityLog` |
| Dates and hours make sense | CHECK constraints |

## Choices

- Ids are UUID version 7: hard to guess and still sorted by time.
- Session, invitation and reset tokens are stored only as SHA-256 hashes. Passwords use Argon2id.
- Deleting an account keeps its comments and tasks. The reference to the person becomes empty.
- File contents are not in the database. `Attachment` holds the name, type, size and storage key.
- Indexes follow the queries: tasks by project and status, by assignee, by due date and by completion date.
