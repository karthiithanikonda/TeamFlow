# Security

## Protection in place

| Risk | Protection |
| --- | --- |
| Stolen passwords | Argon2id hashes. Failed logins lock the account for a while and are rate limited |
| Stolen sessions | Random token in an HttpOnly, SameSite cookie, stored only as a hash. Secure and `__Host-` prefix over HTTPS. Changing the password ends other sessions |
| Requests from other websites (CSRF) | Token header for every change, plus an origin check |
| Reading data of another company | Membership check on every request, organization filter in every query, composite foreign keys, "not found" for foreign ids |
| Missing permission | One central permission file, checked in the services |
| Injected SQL | Prisma with parameters. No SQL is built from user text |
| Injected scripts (XSS) | React escapes output. Content Security Policy without inline scripts |
| Dangerous uploads | Size limit, type check by content, random storage names, downloads as attachments, access check for every file |
| Finding out who has an account | Login and password reset give the same answer for unknown addresses |
| Too many requests | Rate limits per address, stricter for login |
| Leaking details | Unknown errors return a general message. Logs contain no passwords, cookies or tokens |
| Untrusted text sent to the assistant | It has no tools and cannot change data. A person accepts each suggestion |

## Secrets

Secrets belong in `backend/.env` or in the settings of the hosting service. Both `.env` files are ignored by Git. If a secret was ever committed, replace it. Deleting the file is not enough, because Git keeps the history.

## Known limits

- No two-factor login yet.
- Uploaded files are not scanned for viruses.
- PostgreSQL row-level security is not used. Separation relies on the application checks and the keys described above.
- No outside security review has been done.

## Report a problem

Use "Report a vulnerability" on the Security page of the GitHub repository, or write to the owner of the repository. Please do not open a public issue.
