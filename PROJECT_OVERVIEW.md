# Project overview

TeamFlow is a multi-tenant web application in which companies plan projects, assign work, talk about it and see how it is going.

## Who uses it

| Role | What they do |
| --- | --- |
| Super admin | Runs the platform: sees organizations and accounts, can suspend them. Cannot read the content of a workspace. |
| Owner, admin | Manage the company workspace: people, roles, teams, settings and all projects |
| Project manager | Creates projects, plans sprints, assigns and approves tasks |
| Team leader | Leads work inside projects, reviews tasks, manages the members of their own team |
| Employee | Works on assigned tasks, updates their status, comments, chats and uploads files |
| Viewer | Reads the projects they were added to, for example a client |

## A typical path

1. An owner registers and creates the organization.
2. They invite colleagues by email. Each person accepts and gets the chosen role.
3. A project manager creates a project, adds members and creates tasks.
4. Developers move their tasks on the board. A manager or lead approves finished work.
5. Everybody discusses in the project chat and gets notifications.
6. Managers watch deadline warnings, workload and analytics.

The browser test in `e2e/workflow.spec.ts` follows this path.

## Decisions

- **One application instead of many services.** One team can understand, run and deploy it. The modules are separate enough to split later.
- **PostgreSQL is the only required service.** Redis is optional, so the project starts easily on a laptop.
- **Suggestions, not automation.** Workload and deadline warnings explain their reason and never change a task. They do not rate people.
- **The assistant is optional.** Every feature works without it.
