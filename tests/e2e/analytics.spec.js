// GA4 (spec mục 8.1, 8.3): chỉ nạp sau khi đồng ý cookie. Bản build test dùng NEXT_PUBLIC_GA_ID=G-TEST000000;
// request tới Google bị chặn trong fixtures.js, sự kiện được đọc từ window.dataLayer.
import { expect, test } from './fixtures';

/** Các lệnh gtag('event', ...) đã vào dataLayer của trang. */
function gaEvents(page) {
  return page.evaluate(() =>
    (window.dataLayer || [])
      .map((args) => Array.from(args))
      .filter((a) => a[0] === 'event')
      .map(([, name, params]) => ({ name, params })),
  );
}

test('chưa đồng ý cookie → không tải GA, không gửi sự kiện', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Thông báo cookie' })).toBeVisible();
  await page.waitForLoadState('load');
  await page.waitForTimeout(500);
  expect(context.gaScriptRequests).toHaveLength(0);
  expect(await gaEvents(page)).toHaveLength(0);
});

test('bấm Đồng ý → tải gtag.js với đúng GA ID, sự kiện sau đó vào GA', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page
    .getByRole('region', { name: 'Thông báo cookie' })
    .getByRole('button', { name: 'Đồng ý' })
    .click();
  await expect.poll(() => context.gaScriptRequests.length).toBe(1);
  expect(context.gaScriptRequests[0]).toContain('id=G-TEST000000');
  await expect.poll(async () => (await gaEvents(page)).map((e) => e.name)).toContain('page_view');
});
