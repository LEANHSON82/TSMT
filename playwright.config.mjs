// Playwright E2E configuration (mock tax source).

import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT || 3200);
const E2E_PASSWORD = 'mat-khau-e2e';

const appEnv = {
  ...process.env,
  NEXT_PUBLIC_GA_ID: 'G-TEST000000',

  NEXT_PUBLIC_TRACK_LOG: '1',

  SITE_PASSWORD: E2E_PASSWORD,
  SITE_USER: 'beepro',
  SITE_LOCK: '',

  TAX_SOURCE: 'mock',
  MST_CHECKS_PER_HOUR: '5',
  TURNSTILE_OFF: '1',

  E2E_TRUST_TEST_IP: '1',
};

const appServer = {
  command: `npm run build && npm run start -- -p ${PORT}`,

  url: `http://localhost:${PORT}/googlee1c78c3042645cf0.html`,
  env: appEnv,
  reuseExistingServer: !process.env.CI,
  timeout: 240_000,
};

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 45_000,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    httpCredentials: { username: 'beepro', password: E2E_PASSWORD, send: 'always' },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: appServer,
});
