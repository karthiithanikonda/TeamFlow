import { createServer } from 'node:http';
import { createApp } from './app.js';
import { db } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { redis } from './config/redis.js';
import { startJobs, stopJobs } from './jobs/queue.js';
import { createSocketServer } from './sockets/index.js';

const server = createServer(createApp());
const io = createSocketServer(server);

try {
  await db.$queryRaw`SELECT 1 FROM "User" LIMIT 1`;
} catch (error) {
  logger.fatal({ err: error }, 'The database is not ready. Check DATABASE_URL and run "npm run db:migrate".');
  process.exit(1);
}
await startJobs();
server.listen(env.PORT, () => logger.info(`TeamFlow API is running on http://localhost:${env.PORT} (docs: /api/docs)`));

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, 'Shutting down');
  setTimeout(() => process.exit(1), 10_000).unref();
  await io.close();
  await stopJobs();
  await db.$disconnect();
  redis?.disconnect();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
