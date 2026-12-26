# Deployment guide

TeamFlow has not been deployed to a public server yet. The steps below are prepared for that.

## What a server needs

- Docker, or Node.js 22.12 or newer
- PostgreSQL 15 or newer
- HTTPS in front of the application
- A mail server account (SMTP)
- Redis when more than one API process runs

## Docker Compose on one server

```bash
cp .env.example .env
docker compose up --build --detach
docker compose ps
```

Settings in `.env` for a real server:

```text
NODE_ENV=production
APP_URL=https://teamflow.example.com
TRUST_PROXY=1
POSTGRES_PASSWORD=...
SESSION_SECRET=...
EMAIL_DRIVER=smtp
SMTP_URL=smtps://user:password@mail.example.com:465
EMAIL_FROM=TeamFlow <no-reply@example.com>
```

Put a proxy with HTTPS, for example Caddy or nginx, in front of port 8080. It must pass WebSocket connections and the `X-Forwarded-For` header. A Caddyfile is enough:

```text
teamflow.example.com {
  reverse_proxy localhost:8080
}
```

The container applies database migrations at every start.

## Hosting service without Compose

Build the `Dockerfile` and set `DATABASE_URL`, `SESSION_SECRET`, `APP_URL`, `NODE_ENV=production`, `TRUST_PROXY=1` and the mail settings. The container listens on port 4000 and serves the web app and the API. On services without a permanent disk, use `STORAGE_DRIVER=s3`.

## First administrator

Register in the app, then run on the server:

```bash
docker compose exec db psql -U teamflow -c "UPDATE \"User\" SET \"platformRole\" = 'SUPER_ADMIN' WHERE email = 'you@example.com'"
```

## Backup

```bash
docker compose exec -T db pg_dump -U teamflow -Fc teamflow > teamflow.dump
docker compose exec -T db pg_restore -U teamflow -d teamflow --clean < teamflow.dump
```

Back up the volume `files` as well. Practice a restore before you need it.

## Before opening it to users

- [ ] HTTPS works and `APP_URL` is exactly the public address
- [ ] New random `SESSION_SECRET` and database password
- [ ] A test email arrives
- [ ] Demo data was not added
- [ ] Backup and restore were tried
- [ ] `/health` is monitored
