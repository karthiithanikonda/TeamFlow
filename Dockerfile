# One image: the API also serves the built web app.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/prisma.config.ts backend/
COPY backend/prisma backend/prisma
COPY frontend/package.json frontend/
RUN npm ci
COPY backend backend
COPY frontend frontend
ARG VITE_DEV_INBOX=
RUN npm run build

# Installs without --omit=dev for one reason: the Prisma command line applies the migrations at start.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production WEB_DIST=/app/frontend/dist STORAGE_DIR=/data/files
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /data/files && chown -R node:node /data
USER node
WORKDIR /app/backend
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s CMD node -e "fetch('http://localhost:4000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/src/server.js"]
