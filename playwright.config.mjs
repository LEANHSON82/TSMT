import { defineConfig, devices } from '@playwright/test';

// Hai chế độ:
//   npm run test:e2e      → app chạy mock bên trong (NEXT_PUBLIC_API_BASE trống), cổng 3200
//   npm run test:e2e:api  → app gọi API NGOÀI (scripts/mock-api-server.mjs đóng vai API Go, cổng 4100),
//                           cổng 3300. Cùng bộ test, không sửa code trang: kiểm tiêu chí 9.2.
const API_MODE = process.env.E2E_API === '1';
const PORT = Number(process.env.E2E_PORT || (API_MODE ? 3300 : 3200));
const API_PORT = 4100;
const E2E_PASSWORD = 'mat-khau-e2e';

// GA ID giả để test việc nạp GA4 sau khi đồng ý cookie (request tới Google bị chặn trong tests/e2e/fixtures.js).
const appEnv = {
  ...process.env,
  NEXT_PUBLIC_GA_ID: 'G-TEST000000',
  // Ghi sự kiện analytics vào window.__trackLog để test kiểm (lib/analytics.js).
  NEXT_PUBLIC_TRACK_LOG: '1',
  // Web khoá bằng mật khẩu (lib/site-lock.js): mọi test mang sẵn mật khẩu này (use.httpCredentials).
  SITE_PASSWORD: E2E_PASSWORD,
  SITE_USER: 'beepro',
  SITE_LOCK: '',
  // Công cụ kiểm tra MST chạy dữ liệu giả lập (lib/tax-source.js).
  TAX_SOURCE: 'mock',
  MST_CHECKS_PER_HOUR: '5',
  TURNSTILE_OFF: '1',
  // Mỗi test gửi X-E2E-IP riêng (tests/e2e/fixtures.js) → giới hạn theo IP không cộng dồn giữa các test.
  E2E_TRUST_TEST_IP: '1',
  ...(API_MODE
    ? { NEXT_PUBLIC_API_BASE: `http://localhost:${API_PORT}` }
    : { NEXT_PUBLIC_API_BASE: '' }),
};

const appServer = {
  command: `npm run build && npm run start -- -p ${PORT}`,
  // Tệp xác minh Google nằm ngoài khoá → trả 200 khi máy chủ đã chạy (trang chủ trả 401).
  url: `http://localhost:${PORT}/googlee1c78c3042645cf0.html`,
  env: appEnv,
  reuseExistingServer: !process.env.CI,
  timeout: 240_000,
};

const apiServer = {
  command: 'node scripts/mock-api-server.mjs',
  url: `http://localhost:${API_PORT}/v1/provinces`,
  env: { ...process.env, MOCK_API_PORT: String(API_PORT) },
  reuseExistingServer: !process.env.CI,
  timeout: 30_000,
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
  webServer: API_MODE ? [apiServer, appServer] : appServer,
});
