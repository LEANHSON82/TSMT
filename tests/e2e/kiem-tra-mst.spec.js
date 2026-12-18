// Bulk MST checker E2E tests.

import { readFile } from 'node:fs/promises';
import readXlsx from 'read-excel-file/universal-single-thread';
import { expect, test } from './fixtures';
import { acceptCookies } from './helpers';

const WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];
function codes(count) {
  const out = [];
  for (let n = 30000000; out.length < count; n += 1) {
    const nine = String(n).padStart(9, '0');
    const check = 10 - ([...nine].reduce((s, d, i) => s + d * WEIGHTS[i], 0) % 11);
    if (check < 10) out.push(nine + check);
  }
  return out;
}
const post = (request, data) => request.post('/api/kiem-tra-mst', { data });

test.beforeEach(async ({ page }) => acceptCookies(page));

test('dán danh sách → sửa mã thiếu số 0 → kết quả giữ thứ tự STT → xuất Excel', async ({
  page,
}) => {
  await page.goto('/');
  const list = codes(13);
  await page
    .getByLabel('Danh sách mã số thuế')
    .fill([...list.slice(0, 12), list[0], list[12].slice(1), '079123456789'].join('\n'));
  await expect(page.getByText('12 mã hợp lệ, đã bỏ 1 mã trùng')).toBeVisible();
  await expect(page.getByText('079…89')).toBeVisible();
  await page.getByRole('button', { name: `Sửa thành ${list[12]}` }).click();
  await expect(page.getByLabel('Danh sách mã số thuế')).toHaveValue(
    new RegExp(`\\n${list[12]}\\n`),
  );
  await page.getByRole('button', { name: 'Kiểm tra 13 mã' }).click();

  await expect(page.getByRole('heading', { name: 'Kết quả 13 mã số thuế' })).toBeFocused();
  await expect(page.getByText('Dữ liệu giả lập để thử giao diện')).toBeVisible();
  const levels = await page
    .locator('tr[data-level]')
    .evaluateAll((rows) => rows.map((r) => r.dataset.level));

  expect(levels).toEqual([
    'normal',
    'normal',
    'risk',
    'normal',
    'attention',
    'normal',
    'risk',
    'risk',
    'normal',
    'risk',
    'normal',
    'unchecked',
    'unknown',
  ]);

  await page.getByRole('button', { name: 'Tình trạng' }).click();
  await expect(page.locator('tr[data-level]').first()).toHaveAttribute('data-level', 'risk');

  await page.getByRole('button', { name: 'STT' }).click();
  await expect(page.locator('tr[data-level]').first()).toHaveAttribute('data-level', 'normal');

  const found = page.locator('tr[data-level="normal"]').first();
  const detailLink = found.getByRole('link', { name: /^\d{10}$/ });
  await expect(detailLink).toHaveAttribute('href', /^\/mst\/\d{10}$/);
  await expect(page.locator('tr[data-level="unchecked"] a')).toHaveCount(0);
  await found.getByText(/Số \d+ Đường Giả Lập/).click();
  await expect(page).toHaveURL(/\/mst\/\d{10}$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('CÔNG TY GIẢ LẬP');
  await expect(page.getByText(/Số \d+ Đường Giả Lập/)).toBeVisible();
  await page.getByRole('link', { name: /Quay lại kiểm tra MST/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Kết quả 13 mã số thuế' })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Xuất Excel' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^kiem-tra-mst-\d{4}-\d\d-\d\d\.xlsx$/);
  const [{ data }] = await readXlsx(new Blob([await readFile(await download.path())]));
  expect(
    data
      .slice(1, 14)
      .map((r) => r[0])
      .sort(),
  ).toEqual([...list].sort());
});

test('kết quả nhóm theo tình trạng: lọc theo mức, sao chép mã, tìm không dấu, xuất đủ; không gọi lại máy chủ', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page.locator('[data-header-search]')).toHaveCount(0);
  let calls = 0;
  page.on('request', (r) => (calls += r.url().includes('/api/kiem-tra-mst') ? 1 : 0));
  await page.getByLabel('Danh sách mã số thuế').fill(codes(26).join('\n'));
  await page.getByRole('button', { name: 'Kiểm tra 26 mã' }).click();
  const rows = page.locator('tr[data-level]');
  await expect(rows).toHaveCount(26);
  await expect(page.getByText(/mã cần xem lại$/)).toBeVisible();
  const filters = page.getByRole('group', { name: 'Lọc theo tình trạng' });
  await expect(filters.getByRole('button', { name: 'Tất cả 26' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await filters.getByRole('button', { name: 'Rủi ro 8' }).click();
  await expect(filters.getByRole('button', { name: 'Rủi ro 8' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(rows).toHaveCount(8);
  await expect(page.locator('tr[data-level="risk"]')).toHaveCount(8);

  await page.getByRole('button', { name: 'Sao chép', exact: true }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const risky = await page
    .locator('tr[data-level="risk"] td:nth-child(2)')
    .evaluateAll((cells) => cells.map((c) => c.textContent.trim()));
  expect(copied.split('\n')).toEqual(risky);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Xuất Excel 26 mã' }).click(),
  ]);
  const [{ data }] = await readXlsx(new Blob([await readFile(await download.path())]));
  expect(data.filter((r) => /^\d{10}$/.test(r[0]))).toHaveLength(26);

  await filters.getByRole('button', { name: 'Tất cả 26' }).click();
  await page.getByLabel('Tìm trong kết quả').fill('gia lap so 16');
  await expect(rows).toHaveCount(1);
  await page.getByLabel('Tìm trong kết quả').fill('khong co');
  await expect(page.getByText('Không có mã nào khớp.')).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ lọc' }).click();
  await expect(rows).toHaveCount(26);
  expect(calls).toBe(1);
});

test('tải file CSV: chép đúng cột MST vào ô nhập', async ({ page }) => {
  await page.goto('/');
  const [a, b] = codes(2);
  await page.getByTestId('mst-file').setInputFiles({
    name: 'ncc.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`Tên;Điện thoại;MST\nA;0901234567;${a}\nB;0912345678;${b}`),
  });
  await expect(page.getByText('Đã thêm cột «MST» trong file ncc.csv.')).toBeVisible();
  await expect(page.getByLabel('Danh sách mã số thuế')).toHaveValue(`${a}\n${b}`);
});

test('quá 200 mã: báo lỗi, không gửi', async ({ page }) => {
  await page.goto('/');
  let sent = false;
  page.on('request', (r) => (sent ||= r.url().includes('/api/kiem-tra-mst')));
  await page.getByLabel('Danh sách mã số thuế').fill(codes(201).join('\n'));
  await expect(page.getByText('Bạn bớt 1 mã.')).toBeVisible();
  await page.getByRole('button', { name: 'Kiểm tra 201 mã' }).click();
  expect(sent).toBe(false);
});

test('không cuộn ngang ở 320–1440 px, kể cả khi có kết quả', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Danh sách mã số thuế').fill(codes(13).join('\n'));
  await page.getByRole('button', { name: 'Kiểm tra 13 mã' }).click();
  await expect(page.getByRole('heading', { name: 'Kết quả 13 mã số thuế' })).toBeVisible();
  for (const width of [320, 360, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${width}px`).toBeLessThanOrEqual(0);
  }
});

test('API: 200 mã được, 201 / mã sai / thiếu token bị từ chối và không tính lượt; lần thứ 6 trả 429', async ({
  request,
}) => {
  const many = codes(201);
  const turnstile_token = 'x';
  expect((await post(request, { codes: many, turnstile_token })).status()).toBe(422);
  expect((await post(request, { codes: ['0316118785'], turnstile_token })).status()).toBe(422);
  expect((await post(request, { codes: [] })).status()).toBe(400);
  expect((await post(request, { codes: [many[0]] })).status()).toBe(403);
  const ok = await post(request, { codes: many.slice(0, 200), turnstile_token });
  expect((await ok.json()).rows).toHaveLength(200);
  for (let i = 0; i < 4; i += 1)
    expect((await post(request, { codes: [many[0]], turnstile_token })).status()).toBe(200);
  const blocked = await post(request, { codes: [many[0]], turnstile_token });
  expect(blocked.status()).toBe(429);
  expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(3000);
});

test('nguồn chậm: tải lại trang giữa chừng vẫn thấy kết quả và tra tiếp', async ({ page }) => {
  const list = codes(2);
  const checkedAt = '2026-12-15T03:00:00.000Z';
  const done = { mst: list[0], result: 'found', status: '06', name: 'CÔNG TY THỬ', checkedAt };
  const waiting = { mst: list[1], result: 'pending', checkedAt: null };
  let finished = false;
  await page.route('**/api/kiem-tra-mst*', (route) =>
    route.fulfill({
      json: {
        job: 'lan-tra-1',
        rows: [done, finished ? { ...waiting, result: 'not_found', checkedAt } : waiting],
        pending: finished ? 0 : 1,
        etaSeconds: finished ? 0 : 20,
        resumeAt: null,
        mock: false,
      },
    }),
  );
  await page.goto('/');
  await page.getByLabel('Danh sách mã số thuế').fill(list.join('\n'));
  await page.getByRole('button', { name: 'Kiểm tra 2 mã' }).click();
  await expect(page.getByText('Đã tra 1/2 mã')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Đã tra 1/2 mã')).toBeVisible();
  await expect(page.getByLabel('Danh sách mã số thuế')).toHaveValue(list.join('\n'));
  finished = true;
  await expect(page.locator('tr[data-level="risk"]')).toHaveCount(2, { timeout: 10_000 });
  await expect(page.getByText('Đã tra 1/2 mã')).toBeHidden();
});

test('nguồn chậm: máy chủ không còn giữ lần tra cũ thì mở trang trống như thường', async ({
  page,
}) => {
  await page.addInitScript(() => sessionStorage.setItem('mst_job', 'khong-con'));
  const asked = page.waitForResponse((r) => r.url().includes('job=khong-con'));
  await page.goto('/');
  expect((await asked).status()).toBe(404);
  await expect(page.getByRole('heading', { name: /^Kết quả/ })).toHaveCount(0);
});

test('sửa danh sách sau khi có kết quả thì báo bảng đã cũ; xoá danh sách thì bỏ luôn kết quả', async ({
  page,
}) => {
  await page.goto('/');
  const [a, b] = codes(2);
  const input = page.getByLabel('Danh sách mã số thuế');
  await input.fill(a);
  await page.getByRole('button', { name: 'Kiểm tra 1 mã' }).click();
  await expect(page.getByRole('heading', { name: 'Kết quả 1 mã số thuế' })).toBeInViewport();
  await expect(page.getByText('Danh sách ở trên đã đổi.')).toHaveCount(0);
  await expect(input).toBeHidden();
  await page.getByRole('button', { name: 'Sửa danh sách' }).click();
  await expect(input).toBeFocused();
  await input.fill(`${a}\n${b}`);
  await expect(page.getByText('Danh sách ở trên đã đổi.')).toBeVisible();
  await page.getByRole('button', { name: 'Xoá danh sách' }).click();
  await expect(page.getByRole('heading', { name: /^Kết quả/ })).toHaveCount(0);
  await expect(input).toBeFocused();
});

test('máy chủ lỗi thì nói máy chủ lỗi, không đổ cho mạng của khách', async ({ page }) => {
  await page.route('**/api/kiem-tra-mst', (route) => route.fulfill({ status: 500, body: 'x' }));
  await page.goto('/');
  await page.getByLabel('Danh sách mã số thuế').fill(codes(1)[0]);
  await page.getByRole('button', { name: 'Kiểm tra 1 mã' }).click();
  await expect(page.getByText('Máy chủ đang lỗi')).toBeVisible();
});

test('đường dẫn cũ /kiem-tra-mst chuyển về trang chủ; đường dẫn lạ trả 404 có lối về công cụ', async ({
  page,
  request,
}) => {
  const old = await request.get('/kiem-tra-mst', { maxRedirects: 0 });
  expect(old.status()).toBe(308);
  expect(old.headers().location).toBe('/');
  await page.goto('/kiem-tra-mst');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Kiểm tra mã số thuế hàng loạt');

  for (const path of ['/tinh/ha-noi', '/tin-tuc', '/gioi-thieu', '/0316118784']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  await page.goto('/tin-tuc');
  await page.getByRole('link', { name: 'Kiểm tra mã số thuế hàng loạt' }).click();
  await expect(page.getByLabel('Danh sách mã số thuế')).toBeVisible();
});

test('đường dẫn kiểu /%5Cweb-la.com không chuyển khách sang web khác', async ({ request }) => {
  for (const path of ['/%5CEVIL.example', '/%2f%2fEVIL.example', '/%5cEVIL.example/a']) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(404);
  }
});
