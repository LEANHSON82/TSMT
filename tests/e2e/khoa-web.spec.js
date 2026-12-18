// Khoá web bằng mật khẩu + noindex (lib/site-lock.js) và những thứ đã gỡ ngày 14/12/2026.
import { expect, test } from './fixtures';

const PATHS = [
  '/',
  '/tinh/ha-noi',
  '/tin-tuc',
  '/robots.txt',
  '/sitemap.xml',
  '/opengraph-image.png',
  '/api/mock/v1/provinces',
  '/khong-ton-tai',
];

test('không có / sai mật khẩu → 401 + noindex, không lộ nội dung', async ({
  playwright,
  baseURL,
}) => {
  for (const httpCredentials of [
    undefined,
    { username: 'beepro', password: 'sai', send: 'always' },
  ]) {
    const anon = await playwright.request.newContext({ baseURL, httpCredentials });
    for (const path of PATHS) {
      const res = await anon.get(path);
      expect(res.status(), path).toBe(401);
      expect(res.headers()['www-authenticate'], path).toContain('Basic');
      expect(res.headers()['x-robots-tag'], path).toContain('noindex');
      expect(await res.text(), path).not.toContain('<html');
    }
    // Giả header nội bộ của middleware không vượt được khoá.
    const fake = await anon.get('/api/mock/v1/provinces', { headers: { 'x-mock-internal': 'x' } });
    expect(fake.status()).toBe(401);
    // Giả header vượt middleware (CVE-2025-29927).
    const bypass = await anon.get('/', {
      headers: { 'x-middleware-subrequest': Array(5).fill('middleware').join(':') },
    });
    expect(bypass.status()).toBe(401);
    await anon.dispose();
  }
});

test('tệp xác minh Google Search Console đọc được không cần mật khẩu', async ({
  playwright,
  baseURL,
}) => {
  const anon = await playwright.request.newContext({ baseURL });
  const res = await anon.get('/googlee1c78c3042645cf0.html');
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('google-site-verification');
  await anon.dispose();
});

test('đúng mật khẩu → xem được, mọi phản hồi vẫn noindex và không cache ở proxy', async ({
  request,
}) => {
  for (const path of ['/', '/tinh/ha-noi', '/tin-tuc', '/khong-ton-tai']) {
    const res = await request.get(path);
    expect([200, 404], path).toContain(res.status());
    expect(res.headers()['x-robots-tag'], path).toContain('noindex');
    expect(res.headers()['cache-control'], path).toContain('no-store');
  }
});

test('đã gỡ: sitemap, ads.txt, /mo-khoa, cấp vé, mở SĐT, trang công ty mẫu', async ({
  request,
}) => {
  for (const path of [
    '/sitemap.xml',
    '/sitemaps/pages.xml',
    '/sitemaps/companies-1.xml',
    '/ads.txt',
    '/mo-khoa',
    '/2507041926-cong-ty-co-phan-phan-mem-song-hong',
  ]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  expect((await request.post('/api/list-pass', { data: {} })).status()).toBe(404);
  expect((await request.post('/api/mock/v1/phone-unlocks', { data: {} })).status()).toBe(404);
  expect(await (await request.get('/robots.txt')).text()).not.toContain('Sitemap');
});

test('giao diện chạy bình thường sau khi đăng nhập: không lỗi tải tệp, không còn quảng cáo / nút xem số', async ({
  page,
}) => {
  const failed = [];
  page.on('response', (r) => {
    if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
  });
  for (const path of ['/', '/tinh/ha-noi', '/tin-tuc/cach-tra-cuu-thong-tin-doanh-nghiep']) {
    await page.goto(path, { waitUntil: 'networkidle' });
    await expect(page.locator('[data-ad-slot]')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/Xem số điện thoại|video quảng cáo/);
  }
  expect(failed).toEqual([]);
});
