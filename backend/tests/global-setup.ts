import 'dotenv/config';
import { execSync } from 'node:child_process';

/** Applies the real migrations to the test database, so the tests also prove that the migrations work. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/teamflow_test';
  if (!new URL(url).pathname.includes('test')) throw new Error('The name of the test database must contain "test", because its data is erased.');
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
}
