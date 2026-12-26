import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { env } from '../config/env.js';
import { redis } from '../config/redis.js';

function limiter(prefix: string, max: number, windowMinutes: number): RateLimitRequestHandler {
  return rateLimit({
    windowMs: windowMinutes * 60_000,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store: redis
      ? new RedisStore({ prefix: `rl:${prefix}:`, sendCommand: (command, ...args) => redis!.call(command, ...args) as never })
      : undefined,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a few minutes and try again.' } });
    },
  });
}

export const apiLimiter = limiter('api', env.RATE_LIMIT_MAX, 1);
/** Login, registration and password recovery. */
export const authLimiter = limiter('auth', env.AUTH_RATE_LIMIT_MAX, 15);
export const uploadLimiter = limiter('upload', 60, 10);
export const aiLimiter = limiter('ai', 30, 10);
