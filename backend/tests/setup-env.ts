import 'dotenv/config';
import { tmpdir } from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/teamflow_test';
// An empty value wins over .env, so tests use the in-process queue and need no Redis.
process.env.REDIS_URL = '';
process.env.APP_URL = 'http://localhost:5173';
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.LOG_LEVEL = 'silent';
process.env.EMAIL_DRIVER = 'console';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_DIR = path.join(tmpdir(), 'teamflow-test-storage');
process.env.AUTH_RATE_LIMIT_MAX ??= '100000';
process.env.RATE_LIMIT_MAX ??= '100000';
process.env.AI_BASE_URL = '';
process.env.AI_MODEL = '';
