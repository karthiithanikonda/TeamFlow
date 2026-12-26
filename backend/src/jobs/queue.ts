import { Queue, Worker } from 'bullmq';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { redis } from '../config/redis.js';
import { deliverEmail, type EmailMessage } from '../services/email.js';
import { runDeadlineScan } from './deadline-scan.js';
import { runCleanup } from './cleanup.js';

interface JobData {
  email: EmailMessage;
  'deadline-scan': Record<string, never>;
  cleanup: Record<string, never>;
}
type JobName = keyof JobData;

const QUEUE_NAME = `teamflow-${env.NODE_ENV}`;
const HOUR_MS = 3_600_000;

const handlers: { [K in JobName]: (data: JobData[K]) => Promise<unknown> } = {
  email: deliverEmail,
  'deadline-scan': () => runDeadlineScan(),
  cleanup: () => runCleanup(),
};

const queue = redis ? new Queue(QUEUE_NAME, { connection: redis }) : null;
const pending = new Set<Promise<void>>();
let worker: Worker | null = null;
let timers: NodeJS.Timeout[] = [];

async function runLocally<K extends JobName>(name: K, data: JobData[K]) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await handlers[name](data);
      return;
    } catch (error) {
      logger.error({ err: error, job: name, attempt }, 'Background job failed');
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

/** Hands work to BullMQ, or runs it in this process when no Redis is configured. */
export async function enqueue<K extends JobName>(name: K, data: JobData[K]) {
  if (queue) {
    await queue.add(name, data, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
    return;
  }
  const job = runLocally(name, data).finally(() => pending.delete(job));
  pending.add(job);
}

export async function startJobs() {
  if (queue && redis) {
    worker = new Worker(QUEUE_NAME, (job) => handlers[job.name as JobName](job.data), {
      connection: redis.duplicate(),
      concurrency: 5,
    });
    worker.on('failed', (job, error) => logger.error({ err: error, job: job?.name }, 'Background job failed'));
    worker.on('error', (error) => logger.error({ err: error }, 'Job worker error'));
    await queue.upsertJobScheduler('deadline-scan', { every: HOUR_MS }, { name: 'deadline-scan', data: {} });
    await queue.upsertJobScheduler('cleanup', { every: 24 * HOUR_MS }, { name: 'cleanup', data: {} });
  } else {
    timers = [
      setTimeout(() => void enqueue('deadline-scan', {}), 5000),
      setInterval(() => void enqueue('deadline-scan', {}), HOUR_MS),
      setInterval(() => void enqueue('cleanup', {}), 24 * HOUR_MS),
    ];
  }
}

export async function stopJobs() {
  timers.forEach((timer) => clearInterval(timer));
  await worker?.close();
  await queue?.close();
  await Promise.allSettled(pending);
}

export async function queueHealth() {
  if (!queue) return { driver: 'in-process', waiting: 0, failed: 0 };
  const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
  return { driver: 'bullmq', waiting: (counts.waiting ?? 0) + (counts.active ?? 0), failed: counts.failed ?? 0 };
}
