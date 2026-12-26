import { defineConfig, devices } from '@playwright/test';

const port = 4100;
const baseURL = `http://localhost:${port}`;

/** Builds the web app and lets the API serve it, so the tests run against real, bundled code. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure', ...devices['Desktop Chrome'], viewport: { width: 1360, height: 850 }, launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined } },
  webServer: {
    command: 'npm run build -w frontend -- --outDir dist-e2e --emptyOutDir && npm run db:migrate && npx tsx backend/src/server.ts',
    url: `${baseURL}/health`,
    timeout: 180_000,
    env: {
      NODE_ENV: 'development',
      PORT: String(port),
      APP_URL: baseURL,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/teamflow_test',
      SESSION_SECRET: 'e2e-secret-e2e-secret-e2e-secret-e2e-1234',
      REDIS_URL: process.env.REDIS_URL ?? '',
      EMAIL_DRIVER: 'console',
      STORAGE_DRIVER: 'local',
      STORAGE_DIR: 'test-results/storage',
      AUTH_RATE_LIMIT_MAX: '1000',
      RATE_LIMIT_MAX: '10000',
      LOG_LEVEL: 'warn',
      WEB_DIST: 'frontend/dist-e2e',
      VITE_DEV_INBOX: 'true',
    },
  },
});
