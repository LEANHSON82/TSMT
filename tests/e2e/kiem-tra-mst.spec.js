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

test('paste list -> fix missing zero -> keeps STT order -> export Excel', async ({ page }) => {
  await page.goto('/');
  const list = codes(13);
  await page
    .getByLabel('Tax code list')
    .fill([...list.slice(0, 12), list[0], list[12].slice(1), '079123456789'].join('\n'));
  await expect(page.getByText('12 valid codes, 1 duplicate removed')).toBeVisible();
  await expect(page.getByText('079…89')).toBeVisible();
  await page.getByRole('button', { name: `Fix to ${list[12]}` }).click();
  await expect(page.getByLabel('Tax code list')).toHaveValue(new RegExp(`\\n${list[12]}\\n`));
  await page.getByRole('button', { name: 'Check 13 codes' }).click();

  await expect(page.getByRole('heading', { name: 'Results for 13 tax codes' })).toBeFocused();
  await expect(page.getByText('Mock data for UI testing')).toBeVisible();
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

  if (page.viewportSize().width >= 1024) {
    await page.getByRole('button', { name: 'Status' }).click();
    await expect(page.locator('tr[data-level]').first()).toHaveAttribute('data-level', 'risk');

    await page.getByRole('button', { name: 'No.' }).click();
    await expect(page.locator('tr[data-level]').first()).toHaveAttribute('data-level', 'normal');
  }

  const found = page.locator('tr[data-level="normal"]').first();
  const detailLink = found.getByRole('link', { name: /^\d{10}$/ });
  await expect(detailLink).toHaveAttribute('href', /^\/mst\/\d{10}$/);
  await expect(page.locator('tr[data-level="unchecked"] a')).toHaveCount(0);
  await found.getByText(/No\. \d+ Test Street/).click();
  await expect(page).toHaveURL(/\/mst\/\d{10}$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('MOCK COMPANY');
  await expect(page.getByText(/No\. \d+ Test Street/)).toBeVisible();
  await page.getByRole('link', { name: /Back to checker/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Results for 13 tax codes' })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Export Excel/ }).click(),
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

test('results filtering, copy codes, accentless search, full export; no extra server call', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await expect(page.locator('[data-header-search]')).toHaveCount(0);
  let calls = 0;
  page.on('request', (r) => (calls += r.url().includes('/api/kiem-tra-mst') ? 1 : 0));
  await page.getByLabel('Tax code list').fill(codes(26).join('\n'));
  await page.getByRole('button', { name: 'Check 26 codes' }).click();
  const rows = page.locator('tr[data-level]');
  await expect(rows).toHaveCount(26);
  await expect(page.getByText(/codes need review$/)).toBeVisible();
  const filters = page.getByRole('group', { name: 'Filter by status' });
  await expect(filters.getByRole('button', { name: 'All 26' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await filters.getByRole('button', { name: 'Risk 8' }).click();
  await expect(filters.getByRole('button', { name: 'Risk 8' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(rows).toHaveCount(8);
  await expect(page.locator('tr[data-level="risk"]')).toHaveCount(8);

  await page.getByRole('button', { name: 'Copy', exact: true }).click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  const risky = await page
    .locator('tr[data-level="risk"] td:nth-child(2)')
    .evaluateAll((cells) => cells.map((c) => c.textContent.trim()));
  expect(copied.split('\n')).toEqual(risky);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Export Excel \(26\)/ }).click(),
  ]);
  const [{ data }] = await readXlsx(new Blob([await readFile(await download.path())]));
  expect(data.filter((r) => /^\d{10}$/.test(r[0]))).toHaveLength(26);

  await filters.getByRole('button', { name: 'All 26' }).click();
  await page.getByLabel('Search results').fill('mock company 16');
  await expect(rows).toHaveCount(1);
  await page.getByLabel('Search results').fill('not found');
  await expect(page.getByText('No matching codes.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filter' }).click();
  await expect(rows).toHaveCount(26);
  expect(calls).toBe(1);
});

test('CSV upload copies the MST column into the input', async ({ page }) => {
  await page.goto('/');
  const [a, b] = codes(2);
  await page.getByTestId('mst-file').setInputFiles({
    name: 'ncc.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`Name;Phone;MST\nA;0901234567;${a}\nB;0912345678;${b}`),
  });
  await expect(page.getByText('Added column "MST" from ncc.csv.')).toBeVisible();
  await expect(page.getByLabel('Tax code list')).toHaveValue(`${a}\n${b}`);
});

test('over 200 codes: shows error and does not send', async ({ page }) => {
  await page.goto('/');
  let sent = false;
  page.on('request', (r) => (sent ||= r.url().includes('/api/kiem-tra-mst')));
  await page.getByLabel('Tax code list').fill(codes(201).join('\n'));
  await expect(page.getByText('Remove 1.')).toBeVisible();
  await page.getByRole('button', { name: 'Check 201 codes' }).click();
  expect(sent).toBe(false);
});

test('no horizontal overflow at 320-1440 px with results', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Tax code list').fill(codes(13).join('\n'));
  await page.getByRole('button', { name: 'Check 13 codes' }).click();
  await expect(page.getByRole('heading', { name: 'Results for 13 tax codes' })).toBeVisible();
  for (const width of [320, 360, 390, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${width}px`).toBeLessThanOrEqual(0);
  }
});

test('API: 200 codes accepted; 201 / invalid / missing token rejected without quota; 6th call 429', async ({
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

test('slow source: reload keeps results and continues polling', async ({ page }) => {
  const list = codes(2);
  const checkedAt = '2026-12-15T03:00:00.000Z';
  const done = { mst: list[0], result: 'found', status: '06', name: 'TEST COMPANY', checkedAt };
  const waiting = { mst: list[1], result: 'pending', checkedAt: null };
  let finished = false;
  await page.route('**/api/kiem-tra-mst*', (route) =>
    route.fulfill({
      json: {
        job: 'job-1',
        rows: [done, finished ? { ...waiting, result: 'not_found', checkedAt } : waiting],
        pending: finished ? 0 : 1,
        etaSeconds: finished ? 0 : 20,
        resumeAt: null,
        mock: false,
      },
    }),
  );
  await page.goto('/');
  await page.getByLabel('Tax code list').fill(list.join('\n'));
  await page.getByRole('button', { name: 'Check 2 codes' }).click();
  await expect(page.getByText('Checked 1/2 codes')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Checked 1/2 codes')).toBeVisible();
  await expect(page.getByLabel('Tax code list')).toHaveValue(list.join('\n'));
  finished = true;
  await expect(page.locator('tr[data-level="risk"]')).toHaveCount(2, { timeout: 10_000 });
  await expect(page.getByText('Checked 1/2 codes')).toBeHidden();
});

test('slow source: server lost the old job then shows empty page normally', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('mst_job', 'missing-job'));
  const asked = page.waitForResponse((r) => r.url().includes('job=missing-job'));
  await page.goto('/');
  expect((await asked).status()).toBe(404);
  await expect(page.getByRole('heading', { name: /^Results/ })).toHaveCount(0);
});

test('editing list after results marks table outdated; clearing list removes results', async ({
  page,
}) => {
  await page.goto('/');
  const [a, b] = codes(2);
  const input = page.getByLabel('Tax code list');
  await input.fill(a);
  await page.getByRole('button', { name: 'Check 1 code' }).click();
  await expect(page.getByRole('heading', { name: 'Results for 1 tax code' })).toBeInViewport();
  await expect(page.getByText('The list above changed.')).toHaveCount(0);
  await expect(input).toBeHidden();
  await page.getByRole('button', { name: 'Edit list' }).click();
  await expect(input).toBeFocused();
  await input.fill(`${a}\n${b}`);
  await expect(page.getByText('The list above changed.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear list' }).click();
  await expect(page.getByRole('heading', { name: /^Results/ })).toHaveCount(0);
  await expect(input).toBeFocused();
});

test('server error blames the server, not the user connection', async ({ page }) => {
  await page.route('**/api/kiem-tra-mst', (route) => route.fulfill({ status: 500, body: 'x' }));
  await page.goto('/');
  await page.getByLabel('Tax code list').fill(codes(1)[0]);
  await page.getByRole('button', { name: 'Check 1 code' }).click();
  await expect(page.getByText('Server error')).toBeVisible();
});

test('old /kiem-tra-mst redirects home; unknown paths return 404 with link back', async ({
  page,
  request,
}) => {
  const old = await request.get('/kiem-tra-mst', { maxRedirects: 0 });
  expect(old.status()).toBe(308);
  expect(old.headers().location).toBe('/');
  await page.goto('/kiem-tra-mst');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bulk tax code checker');

  for (const path of ['/tinh/ha-noi', '/tin-tuc', '/gioi-thieu', '/0316118784']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  await page.goto('/tin-tuc');
  await page.getByRole('link', { name: 'Bulk tax code checker' }).click();
  await expect(page.getByLabel('Tax code list')).toBeVisible();
});

test('paths like /%5Cweb-la.com do not redirect off-site', async ({ request }) => {
  for (const path of ['/%5CEVIL.example', '/%2f%2fEVIL.example', '/%5cEVIL.example/a']) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(404);
  }
});
