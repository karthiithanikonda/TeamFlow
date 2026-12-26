# Project status

Last update: 26 December 2026

| Word | Meaning |
| --- | --- |
| Verified | Works in the automated browser test or was checked by hand in the running application |
| Tested | Covered by automated unit or integration tests |
| Implemented | Written and type-checked, but not tried with the real outside service |
| Not started | Not done yet |

| Item | Status | How it was checked |
| --- | --- | --- |
| Register, confirm email, log in and out | Verified | Browser test |
| Reset and change password, sessions | Tested | Integration tests |
| Organizations and invitations | Verified | Browser test |
| Roles and permissions | Tested | Unit tests of the full matrix, integration tests |
| Separation of organizations | Tested | Integration tests that try to read and change foreign data |
| Teams | Tested | Integration tests; page opened with demo data |
| Projects and project members | Verified | Browser test |
| Tasks, subtasks, comments, labels | Verified | Browser test for creating and assigning, integration tests for the rest |
| Kanban drag and drop with live update | Verified | Browser test with a real mouse drag and a second person watching |
| Sprints and burndown | Tested | Integration tests; page opened with demo data |
| Project and direct chat | Verified | Browser test with two people |
| Files on the local disk | Tested | Integration tests |
| Notifications | Verified | Browser test |
| Workload and deadline warnings | Tested | Unit and integration tests |
| Analytics, PDF and CSV export | Verified | Browser test for the numbers, integration tests for the files |
| Search, activity history | Tested | Integration tests |
| Super admin area | Tested | Integration tests; page opened with demo data |
| Light and dark theme, phone layout | Verified | Main pages looked at on 390 and 1360 pixels width |
| Assistant with built-in rules | Tested | Integration tests |
| Assistant with an AI service | Implemented | No AI service was connected |
| Redis with BullMQ | Verified | The API ran with Redis and showed the queue as connected |
| Sending emails through SMTP | Implemented | No mail account was connected |
| Files on S3 | Implemented | No S3 storage was connected |
| Docker and Docker Compose | Verified | GitHub Actions built and started the whole setup, and the site and the API answered |
| Continuous integration | Verified | The first run on GitHub Actions passed. See the Actions page for the current result |
| Setup and start on Windows | Verified | Set up and started on a Windows laptop with a private database, and logged in |
| Public deployment | Not started | Needs a decision about the hosting service |
| Load test, outside security review | Not started | |

## Known limits

- The online indicator is exact only with one API process.
- The history of a workspace grows without a limit. There is no archive yet.
- The board loads up to 500 open tasks and the 50 newest finished tasks. Older finished tasks are in the task list.
