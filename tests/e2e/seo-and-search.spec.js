// Giao diện, SEO khi web không còn dữ liệu công ty mẫu (xoá 14/12/2026). Khoá web: khoa-web.spec.js.
import { expect, test } from './fixtures';
import { acceptCookies } from './helpers';

const ARTICLE = '/tin-tuc/ma-so-thue-doanh-nghiep-la-gi';

test.beforeEach(async ({ page }) => acceptCookies(page));

test('ô tìm ở trang chủ tự focus trên máy tính, không tự focus trên điện thoại (spec 3.1)', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const box = page.locator('[data-hero-search] input');
  if (isMobile) await expect(box).not.toBeFocused();
  else await expect(box).toBeFocused();
});

test('trang chủ có BreadcrumbList JSON-LD (spec 7.1)', async ({ request }) => {
  const html = await (await request.get('/')).text();
  expect(html).toContain('"@type":"BreadcrumbList"');
});

test('form yêu cầu: báo lỗi ngay khi nhập, gửi xong có mã yêu cầu', async ({ page }) => {
  await page.goto('/yeu-cau-cap-nhat?mst=0319786701');
  await expect(page.getByLabel('Mã số thuế *')).toHaveValue('0319786701');
  await page.getByLabel(/Email liên hệ/).fill('sai-email');
  await page.getByLabel(/Email liên hệ/).blur();
  await expect(page.getByText('Email không hợp lệ.')).toBeVisible();
  await page.getByLabel(/Loại yêu cầu/).selectOption('hide_phone');
  await page.getByLabel(/Họ tên người gửi/).fill('Nguyễn Văn A');
  await page.getByLabel(/Email liên hệ/).fill('a@example.com');
  await page.getByLabel(/Nội dung/).fill('Đề nghị ẩn số điện thoại của công ty.');
  await page.getByRole('button', { name: 'Gửi yêu cầu' }).click();
  await expect(page.getByTestId('request-code')).toHaveText(/^YC-2026-\d{6}$/);
});

test('chạy đúng ở 360, 768, 1280 px: không có thanh cuộn ngang', async ({ page }) => {
  for (const width of [360, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of [
      '/',
      ARTICLE,
      '/tim-kiem?q=cong%20ty',
      '/tinh/ha-noi',
      '/yeu-cau-cap-nhat',
    ]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `${path} @ ${width}px`).toBeLessThanOrEqual(0);
    }
  }
});

test('header dính đầu trang: ô tìm luôn trong màn hình (trang chủ: hiện khi cuộn qua ô tìm lớn)', async ({
  page,
  isMobile,
}) => {
  await page.goto('/');
  const headerSearch = page.locator('[data-header-search]:visible');
  await expect(headerSearch).toBeHidden(); // ô tìm lớn ở hero đang hiện
  // Máy tính: ô tìm lớn tự focus sau khi trang tải (spec 3.1) và kéo trang về đầu — chờ xong rồi mới cuộn.
  if (!isMobile) await expect(page.locator('[data-hero-search] input')).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(headerSearch).toBeVisible();

  await page.goto(ARTICLE);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(headerSearch).toBeVisible();
  const box = await headerSearch.locator('input').boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeLessThan(64);
});

test('ô tìm: không có gợi ý thì báo ngay dưới ô, Enter vẫn tìm được', async ({ page }) => {
  await page.goto('/');
  const box = page.locator('[data-hero-search] input');
  await box.fill('zzzzqq');
  await expect(page.getByText('Không có gợi ý cho “zzzzqq”').first()).toBeVisible();
  await box.press('Enter');
  await expect(page).toHaveURL(/\/tim-kiem\?q=zzzzqq/);
});

test('header đánh dấu trang đang xem (aria-current)', async ({ page, isMobile }) => {
  await page.goto('/doanh-nghiep-moi-thanh-lap');
  if (isMobile) await page.getByRole('button', { name: 'Mở menu' }).click();
  await expect(
    // Máy tính 1280: «Doanh nghiệp mới thành lập»; menu điện thoại: «Doanh nghiệp mới thành lập».
    page
      .getByRole('link', { name: /^(DN|Doanh nghiệp) mới( thành lập)?$/ })
      .locator('visible=true'),
  ).toHaveAttribute('aria-current', 'page');
});

test('gõ vào ô tìm trên nav không làm trang tự cuộn (header dính)', async ({ page, isMobile }) => {
  await page.goto('/');
  // Máy tính: ô tìm lớn tự focus sau khi trang tải (spec 3.1) — chờ xong rồi mới cuộn.
  if (!isMobile) await expect(page.locator('[data-hero-search] input')).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 900));
  const headerInput = page.locator('[data-header-search]:visible input');
  await expect(headerInput).toBeVisible();
  const before = await page.evaluate(() => window.scrollY);
  await headerInput.click();
  await page.keyboard.type('xay dung');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
});

// Đánh giá 29–30/11/2026: bấm Tìm khi ô trống không có phản hồi (điện thoại: focus làm mất câu nhắc).
test('bấm Tìm khi ô trống → hiện câu nhắc nhập gì', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-hero-search] button[type=submit]').click();
  await expect(page.locator('[data-hero-search] p', { hasText: 'rồi bấm Tìm kiếm' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
});

test('tin tức: danh sách, bài viết có JSON-LD Article và canonical, bài sai đường dẫn 404', async ({
  page,
  request,
}) => {
  await page.goto('/tin-tuc');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tin tức doanh nghiệp');
  await page
    .getByRole('link', { name: /Mã số thuế doanh nghiệp là gì/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/tin-tuc\/ma-so-thue-doanh-nghiep-la-gi$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Mã số thuế doanh nghiệp');
  const html = await (await request.get('/tin-tuc/ma-so-thue-doanh-nghiep-la-gi')).text();
  expect(html).toContain('"@type":"Article"');
  expect(html).toContain('<link rel="canonical"');
  expect((await request.get('/tin-tuc/khong-co-bai-nay')).status()).toBe(404);
});

test('đường dẫn không tồn tại → 404 có đủ HTML; ngành sai slug, URL viết hoa → 301', async ({
  request,
}) => {
  for (const path of ['/0000000000', '/abc', '/tinh/khong-co', '/nganh/9999-abc']) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
    expect(await res.text(), path).toContain('Lỗi 404');
  }
  for (const [path, target] of [
    ['/nganh/4330', '/nganh/4330-hoan-thien-cong-trinh-xay-dung'],
    ['/Tin-Tuc', '/tin-tuc'],
    ['/tinh/ha-noi?page=1&page=2', '/tinh/ha-noi?page=1'],
  ]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(301);
    const loc = new URL(res.headers().location, 'http://x');
    expect(loc.pathname + loc.search).toBe(target);
  }
});

test('trang danh sách không có dữ liệu → báo chưa có doanh nghiệp, không lỗi', async ({ page }) => {
  for (const path of ['/tinh/ha-noi', '/doanh-nghiep-moi-thanh-lap', '/tim-kiem?q=cong%20ty']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main article')).toHaveCount(0);
  }
});
