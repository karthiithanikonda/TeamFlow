import 'dotenv/config';
import { z } from 'zod';

const optionalText = z
  .string()
  .optional()
  .transform((value) => (value?.trim() ? value.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_POOL_SIZE: z.coerce.number().int().min(1).default(10),
  REDIS_URL: optionalText,
  /** Public address of the web app. Used for CORS, the origin check and links in emails. */
  APP_URL: z.url().default('http://localhost:5173'),
  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must have at least 32 characters'),
  SESSION_DAYS: z.coerce.number().int().min(1).default(7),
  /** Number of reverse proxies in front of the API, so rate limits see the real client address. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  RATE_LIMIT_MAX: z.coerce.number().int().default(600),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().default(30),
  EMAIL_DRIVER: z.enum(['console', 'smtp']).default('console'),
  EMAIL_FROM: z.string().default('TeamFlow <no-reply@teamflow.local>'),
  SMTP_URL: optionalText,
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  STORAGE_DIR: z.string().default('storage'),
  MAX_UPLOAD_MB: z.coerce.number().min(1).max(100).default(10),
  S3_BUCKET: optionalText,
  S3_REGION: z.string().default('us-east-1'),
  S3_ENDPOINT: optionalText,
  S3_ACCESS_KEY_ID: optionalText,
  S3_SECRET_ACCESS_KEY: optionalText,
  AI_BASE_URL: optionalText,
  AI_API_KEY: optionalText,
  AI_MODEL: optionalText,
  /** Folder with the built web app. When set, the API also serves the site (single-container hosting). */
  WEB_DIST: optionalText,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error(`Invalid configuration. Check backend/.env\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}
if (parsed.data.EMAIL_DRIVER === 'smtp' && !parsed.data.SMTP_URL) {
  console.error('EMAIL_DRIVER=smtp needs SMTP_URL');
  process.exit(1);
}
if (parsed.data.STORAGE_DRIVER === 's3' && !parsed.data.S3_BUCKET) {
  console.error('STORAGE_DRIVER=s3 needs S3_BUCKET');
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
/** Emails are kept in memory for the developer inbox page only outside production. */
export const devInboxEnabled = !isProduction && env.EMAIL_DRIVER === 'console';
