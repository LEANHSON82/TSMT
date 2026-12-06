// Cổng quảng cáo trước trang «Doanh nghiệp mới thành lập» từ trang 2 (lib/list-gate.js, chủ dự án yêu cầu 25/11/2026;
// trang 1 xem miễn phí từ 29/11/2026).
import { expect, test } from './fixtures';
import { acceptCookies, getListPass } from './helpers';

const PAGE = '/doanh-nghiep-moi-thanh-lap';
const GATED = `${PAGE}?page=2`;
const BUTTON = 'Xem quảng cáo ngắn để mở danh sách'; // tiêu đề khung trên màn hình cổng
const DIALOG = 'Xem video ngắn để mở danh sách?';

/** Vào trang là hộp thoại mời xem tự mở; bấm «Xem». */
async function acceptPrompt(page) {
  const dialog = page.getByRole('dialog', { name: DIALOG });
  await dialog.waitFor();
  await dialog.getByRole('button', { name: 'Xem', exact: true }).click();
}

test('trang 1 xem miễn phí (mọi ?tinh=), không có cổng', async ({ request }) => {
  for (const path of [PAGE, `${PAGE}?tinh=ha-noi`]) {
    const html = await (await request.get(path)).text();
    expect(html, path).toContain('<article');
    expect(html, path).not.toContain(BUTTON);
  }
});

test('chưa có vé: từ trang 2 HTML chỉ có màn hình cổng, không có dữ liệu DN, không cache, noindex', async ({
  request,
}) => {
  for (const path of [GATED, `${PAGE}?page=3`]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()['cache-control'], path).toContain('private');
    expect(res.headers()['x-robots-tag'], path).toBe('noindex');
    const html = await res.text();
    expect(html, path).toContain(BUTTON);
    expect(html, path).not.toContain('<article');
  }
  // Vé giả / sửa chữ ký → vẫn là màn hình cổng.
  const forged = await request.get(GATED, { headers: { cookie: 'list_pass=abc.def' } });
  expect(await forged.text()).toContain(BUTTON);
});

test('tham số lặp / sai dạng → 301 về URL chuẩn, không lách được cổng (?page=1&page=2)', async ({
  request,
}) => {
  const cases = [
    [`${PAGE}?page=1&page=2`, `${PAGE}?page=1`],
    [`${PAGE}?page=02`, `${PAGE}?page=2`],
    [`${PAGE}?page=abc`, PAGE],
    ['/tinh/ha-noi?page=2&page=3', '/tinh/ha-noi?page=2'],
  ];
  for (const [from, to] of cases) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status(), from).toBe(301);
    const loc = new URL(res.headers().location, 'http://x');
    expect(loc.pathname + loc.search, from).toBe(to);
  }
});

test('API cấp vé: thiếu kết quả quảng cáo 400, thiếu token Turnstile 403', async ({ request }) => {
  const bad = await request.post('/api/list-pass', { data: { turnstile_token: 'x' } });
  expect(bad.status()).toBe(400);
  const noToken = await request.post('/api/list-pass', { data: { ad_result: { type: 'mock' } } });
  expect(noToken.status()).toBe(403);
});

test('có vé: thấy danh sách; mỗi vé xem tối đa 40 trang rồi quay lại cổng', async ({ request }) => {
  await getListPass(request);
  const first = await request.get(GATED);
  expect(first.headers()['cache-control']).toContain('private');
  expect(await first.text()).toContain('<article');
  // Mỗi lượt một URL khác (tải lại đúng URL vừa xem trong 60 giây không trừ vé — lib/list-gate.js).
  for (let i = 1; i < 40; i++) expect((await request.get(`${GATED}&r=${i}`)).status()).toBe(200);
  const over = await (await request.get(`${GATED}&r=over`)).text();
  expect(over).not.toContain('<article');
  expect(over).toContain('Bạn đã xem hết 40 trang');
});

test('xem hết quảng cáo → mở đúng trang đang xem (giữ ?page=)', async ({ page }) => {
  await acceptCookies(page);
  await page.goto(`${PAGE}?page=2`);
  await expect(page.locator('article')).toHaveCount(0);
  await acceptPrompt(page);
  await expect(page.getByTestId('mock-video')).toBeVisible();
  await expect(page.locator('article').first()).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\?page=2$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Trang 2');
});

test('đóng quảng cáo sớm → nhắc xem hết, nút «Xem lại»', async ({ page }) => {
  await acceptCookies(page);
  await page.goto(`${GATED}&ad=closed`);
  await acceptPrompt(page);
  await expect(page.getByText('Bạn cần xem hết quảng cáo để mở danh sách.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Xem lại' })).toBeVisible();
  await expect(page.locator('article')).toHaveCount(0);
});

test('robots.txt chặn trang sau cổng; sitemap không còn trang này', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text();
  expect(robots).toContain(`Disallow: ${PAGE}`);
  expect(robots).toContain('Disallow: /mo-khoa');
  const index = await (await request.get('/sitemap.xml')).text();
  for (const loc of index.match(/<loc>[^<]+<\/loc>/g) || []) {
    const url = new URL(loc.slice(5, -6));
    const body = await (await request.get(url.pathname)).text();
    expect(body, url.pathname).not.toContain(`${PAGE}<`);
  }
});

// ---- Đếm lượt xem theo IP + giới hạn độ sâu: mọi trang danh sách (mỗi test một IP riêng, xem fixtures.js) ----

const isList = (html) => html.includes('<article');

test('xem quá 20 trang danh sách trong 10 phút → phải xác minh; xác minh xong xem tiếp', async ({
  request,
}) => {
  const pages = [
    '/tinh/ha-noi',
    '/tinh/ha-noi?page=2',
    '/nganh/4330-hoan-thien-cong-trinh-xay-dung',
  ];
  for (let i = 0; i < 20; i++) {
    const res = await request.get(pages[i % pages.length]);
    expect(isList(await res.text()), `lượt ${i + 1}`).toBe(true);
  }
  const blocked = await request.get('/tinh/ha-noi');
  expect(blocked.status()).toBe(200);
  expect(blocked.headers()['cache-control']).toContain('private');
  const html = await blocked.text();
  expect(isList(html)).toBe(false);
  expect(html).toContain('Xác minh để xem tiếp');
  // Kết quả tìm cũng bị đếm.
  expect(isList(await (await request.get('/tim-kiem?q=cong')).text())).toBe(false);

  const pass = await request.post('/api/list-pass', {
    data: { mode: 'human', turnstile_token: 'e2e' },
  });
  expect(pass.status()).toBe(204);
  expect(isList(await (await request.get('/tinh/ha-noi')).text())).toBe(true);
  // Vé «đã xác minh» không mở được cổng quảng cáo trang DN mới.
  expect(await (await request.get(GATED)).text()).toContain(BUTTON);
});

test('trình duyệt: bấm «Xác minh để xem tiếp» → thấy lại danh sách', async ({ page, request }) => {
  await acceptCookies(page);
  for (let i = 0; i < 20; i++) await request.get(`/tinh/ha-noi?r=${i}`);
  await page.goto('/tinh/ha-noi');
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByRole('button', { name: 'Xác minh để xem tiếp' }).click();
  await expect(page.locator('article').first()).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/\/tinh\/ha-noi$/);
});

// Bác báo 28/11: «click bộ lọc ra cái xác minh». Nguyên nhân: trình duyệt tải trước ngầm link tới trang danh sách
// (bảng ngành nghề trang DN, menu, gợi ý tìm kiếm), mỗi lần tải trước bị đếm một lượt → xem vài DN là vượt ngưỡng.
test('xem trang DN, trang chủ, rê chuột gợi ý không bị đếm lượt danh sách', async ({
  page,
  request,
}) => {
  await acceptCookies(page);
  // Trang DN có 14 mã ngành (14 link /nganh/…), trang chủ, gợi ý «ha noi» (có dòng tỉnh Hà Nội).
  for (const path of [
    '/0328624790-cong-ty-tnhh-mot-thanh-vien-noi-that-kim-ngan-ho-chi-minh',
    '/2835267211-cong-ty-tnhh-mot-thanh-vien-thuong-mai-dich-vu-phu-quy-khanh-hoa',
    '/0319786701-cong-ty-tnhh-giai-phap-ky-thuat-pc-viet-nam',
    '/',
  ]) {
    await page.goto(path);
    await page.mouse.wheel(0, 4000);
    await page.waitForTimeout(800);
  }
  const box = page.locator('input[role="combobox"]:visible').first();
  await box.click();
  await box.pressSequentially('ha noi', { delay: 30 });
  const options = page.getByRole('option');
  await options.first().waitFor();
  for (let i = 0, n = await options.count(); i < n; i++) {
    await options.nth(i).hover();
    await page.keyboard.press('ArrowDown');
  }
  await page.waitForTimeout(800);
  // Chưa mở trang danh sách nào → còn đủ 20 lượt.
  for (let i = 1; i <= 20; i++) {
    expect(isList(await (await request.get('/tinh/ha-noi')).text()), `lượt ${i}`).toBe(true);
  }
});

test('tải lại đúng trang vừa xem (F5, Back/Forward) không bị tính thêm lượt', async ({
  request,
}) => {
  for (let i = 0; i < 30; i++) {
    const html = await (await request.get('/tinh/ha-noi')).text();
    expect(isList(html), `lượt ${i + 1}`).toBe(true);
  }
});

test('quá 150 trang trong 10 phút → 429 «Tạm dừng xem danh sách», có vé cũng vậy', async ({
  request,
}) => {
  await request.post('/api/list-pass', { data: { mode: 'human', turnstile_token: 'e2e' } });
  let res;
  for (let i = 0; i < 151; i++) res = await request.get(`/tinh/ha-noi?r=${i}`);
  expect(res.status()).toBe(429);
  expect(Number(res.headers()['retry-after'])).toBeGreaterThan(0);
  const html = await res.text();
  expect(html).toContain('Tạm dừng xem danh sách');
  expect(isList(html)).toBe(false);
});

test('trang lớn hơn 25 → màn hình «chỉ xem được 25 trang đầu», không có dữ liệu', async ({
  request,
}) => {
  // Kết quả tìm nhiều trang (không kiểm số trang ở middleware) → màn hình giới hạn độ sâu.
  const res = await request.get('/tim-kiem?q=cong&page=99');
  const html = await res.text();
  expect(html).toContain('Chỉ xem được 25 trang đầu');
  expect(isList(html)).toBe(false);
  expect(res.headers()['x-robots-tag']).toBe('noindex');
});

test('trang không tồn tại (vượt số trang) → 404 thật, không phải màn hình giới hạn kèm 200', async ({
  request,
}) => {
  for (const path of ['/tinh/ha-noi?page=26', `${PAGE}?page=30`]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
});

test('«Để sau» đóng hộp thoại, còn khung «Xem quảng cáo» trên bảng mờ (dòng giả, không có DN thật)', async ({
  page,
}) => {
  await acceptCookies(page);
  await page.goto(GATED);
  const dialog = page.getByRole('dialog', { name: DIALOG });
  await dialog.getByRole('button', { name: 'Để sau' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Xem quảng cáo', exact: true })).toBeVisible();
  await expect(page.locator('[data-gate-backdrop]')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('article')).toHaveCount(0);
  await page.getByRole('button', { name: 'Xem quảng cáo', exact: true }).click();
  await expect(page.getByTestId('mock-video')).toBeVisible();
});

test('chưa chọn cookie: hộp thoại mời xem quảng cáo chờ, chọn xong mới mở (không đè banner cookie)', async ({
  page,
}) => {
  await page.goto(GATED);
  await expect(page.locator('[data-cookie-banner]')).toBeVisible();
  await expect(page.getByRole('dialog', { name: DIALOG })).toHaveCount(0);
  await page.locator('[data-cookie-banner]').getByRole('button', { name: 'Đồng ý' }).click();
  await expect(page.getByRole('dialog', { name: DIALOG })).toBeVisible();
});
