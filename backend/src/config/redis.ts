import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

/**
 * Redis is optional. With REDIS_URL set it backs the job queue and the rate limiter.
 * Without it both run inside the API process, which is fine for one local instance.
 */
export const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: null }) : null;

redis?.on('error', (error) => logger.error({ err: error }, 'Redis connection error'));
