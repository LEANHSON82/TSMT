// GDT client unit tests.

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createGdtClient, toOldShape } from '@/lib/gdt-client';
import { taxSource } from '@/lib/tax-source';

const SAMPLE = '0101248141';
const data = (mst, extra) => ({
  mst,
  tenhddt: 'COMPANY A',
  dctsdchi: 'No. 1',
  dctsxaten: 'Ward B',
  dctstinhten: 'Hanoi',
  cqtqlyten: 'Tax Office 1',
  ttmst: '00',
  lnnt: '0100',
  ...extra,
});
const reply = (datas, status = 200, headers = {}) => Response.json({ datas }, { status, headers });
const codes = (n, from = 0) => Array.from({ length: n }, (_, i) => String(1000000000 + from + i));
const asked = (url) => /\((.*)\)/.exec(new URL(url).searchParams.get('search'))[1].split(',');
const results = (rows) => rows.map((r) => r.result);

function setup(answer = (list) => reply(list.map((m) => data(m))), options) {
  const clock = { t: 0 };
  const fetch = vi.fn(async (url, init) => answer(asked(url), init));
  const client = createGdtClient({
    token: 'T',
    fetch,
    now: () => clock.t,
    sleep: async (ms) => void (clock.t += ms),
    ...options,
  });
  return { client, fetch, clock };
}

beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

it('200 codes in 2 requests, each with sample code, token and request-id; keeps input order', async () => {
  const { client, fetch } = setup((list) =>
    reply([...list].reverse().map((m) => data(m, { ttmst: '06' }))),
  );
  const list = codes(200);
  const rows = await client.checkAll(list);
  expect(rows.map((r) => r.mst)).toEqual(list);
  expect(rows[0]).toMatchObject({
    result: 'found',
    status: '06',
    name: 'COMPANY A',
    address: 'No. 1, Ward B, Hanoi',
    taxOffice: 'Tax Office 1',
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls.every(([url]) => asked(url)[0] === SAMPLE)).toBe(true);
  const headers = fetch.mock.calls.map(([, init]) => init.headers);
  expect(headers[0].Authorization).toBe('Bearer T');
  expect(new Set(headers.map((h) => h['request-id'])).size).toBe(2);
});

it('household business/individual: strips name and address', async () => {
  expect(toOldShape(data('1', { lnnt: '0310' })).loainnt).toBe('HKD_CN');
  const { client } = setup((list) =>
    reply(list.map((m) => data(m, { lnnt: '0900', tenhddt: 'NGUYEN VAN A' }))),
  );
  const [row] = await client.checkAll(['0316118784']);
  expect(row.personal).toBe(true);
  expect(JSON.stringify(row)).not.toMatch(/NGUYEN|No\. 1/);
});

it('missing requested code while sample present -> not_found; asking sample itself works', async () => {
  const { client } = setup((list) =>
    reply(list.filter((m) => m !== '1000000001').map((m) => data(m))),
  );
  expect(results(await client.checkAll([...codes(3), SAMPLE]))).toEqual([
    'found',
    'not_found',
    'found',
    'found',
  ]);
});

it.each([
  ['empty list', () => reply([])],
  ['missing sample code', (list) => reply(list.filter((m) => m !== SAMPLE).map((m) => data(m)))],
  ['unexpected format', () => Response.json({ khac: 1 })],
  ['truncated page', () => reply([SAMPLE, ...codes(99, 500)].map((m) => data(m)))],
  ['API removed (404)', () => reply([], 404)],
])('%s -> unchecked, never reported as not found', async (_name, answer) => {
  const { client } = setup(answer);
  expect(results(await client.checkAll(codes(2)))).toEqual(['unchecked', 'unchecked']);
});

it.each([401, 403, 429])(
  'HTTP %i -> stops calling, codes unchecked, retries after cooldown',
  async (status) => {
    let bad = true;
    const { client, fetch, clock } = setup((list) =>
      bad ? reply([], status) : reply(list.map((m) => data(m))),
    );
    expect(new Set(results(await client.checkAll(codes(500))))).toEqual(new Set(['unchecked']));
    const calls = fetch.mock.calls.length;
    expect(calls).toBeLessThanOrEqual(5);
    bad = false;
    clock.t = 30_000;
    await client.checkAll(codes(1));
    expect(fetch).toHaveBeenCalledTimes(calls);
    clock.t = 61_000;
    expect(results(await client.checkAll(codes(1)))).toEqual(['found']);
  },
);

it('respects Retry-After longer than own backoff', async () => {
  let first = true;
  const { client, clock } = setup((list) => {
    if (!first) return reply(list.map((m) => data(m)));
    first = false;
    return reply([], 429, { 'Retry-After': '600' });
  });
  await client.checkAll(codes(1));
  clock.t = 500_000;
  expect(results(await client.checkAll(codes(1)))).toEqual(['unchecked']);
  clock.t = 601_000;
  expect(results(await client.checkAll(codes(1)))).toEqual(['found']);
});

it('portal timeout once: retries; repeated timeout: unchecked and not cached', async () => {
  let fails = 1;
  const { client, fetch } = setup((list) => {
    if (fails-- > 0) throw new Error('timeout');
    return reply(list.map((m) => data(m)));
  });
  expect(results(await client.checkAll(codes(2)))).toEqual(['found', 'found']);
  expect(fetch).toHaveBeenCalledTimes(2);
  fails = 2;
  expect(results(await client.checkAll(codes(1, 10)))).toEqual(['unchecked']);
  expect(results(await client.checkAll(codes(1, 10)))).toEqual(['found']);
});

it('24h cache keeps checkedAt; only queries uncached codes', async () => {
  const { client, fetch, clock } = setup();
  const [first] = await client.checkAll(codes(1));
  clock.t = 23 * 3_600_000;
  const rows = await client.checkAll(codes(2));
  expect(rows[0].checkedAt).toBe(first.checkedAt);
  expect(asked(fetch.mock.calls[1][0])).toEqual([SAMPLE, codes(1, 1)[0]]);
  clock.t = 25 * 3_600_000;
  await client.checkAll(codes(1));
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('max 5 concurrent requests even with two lists in parallel', async () => {
  let now = 0;
  let peak = 0;
  const { client } = setup(async (list) => {
    peak = Math.max(peak, (now += 1));
    await new Promise((r) => setTimeout(r, 2));
    now -= 1;
    return reply(list.map((m) => data(m)));
  });
  await Promise.all([client.checkAll(codes(400)), client.checkAll(codes(400, 400))]);
  expect(peak).toBe(5);
});

it('rate pacing: max 20 requests per 10s; waiting past deadline -> unchecked', async () => {
  const at = [];
  const answer = (list) => reply(list.map((m) => data(m)));
  const slow = setup((list) => (at.push(slow.clock.t), answer(list)), { deadlineMs: Infinity });
  await slow.client.checkAll(codes(4500));
  expect(at).toHaveLength(45);
  for (let i = 20; i < at.length; i += 1) expect(at[i] - at[i - 20]).toBeGreaterThan(10_000);
  const short = setup(answer, { deadlineMs: 5000 });
  const got = results(await short.client.checkAll(codes(2100)));
  expect(got.filter((r) => r === 'found')).toHaveLength(2000);
  expect(got.at(-1)).toBe('unchecked');
});

it('expired token: new token retries immediately and keeps cache', async () => {
  let token = 'new';
  const { client, fetch } = setup(
    (list, init) =>
      init.headers.Authorization === 'Bearer cu' ? reply([], 401) : reply(list.map((m) => data(m))),
    { token: () => token },
  );
  const [a, b] = codes(2);
  expect(results(await client.checkAll([a]))).toEqual(['found']);
  token = 'cu';
  expect(results(await client.checkAll([a, b]))).toEqual(['found', 'unchecked']);
  token = 'moi2';
  expect(results(await client.checkAll([b]))).toEqual(['found']);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('401 with successful token refresh retries immediately without unchecked', async () => {
  let token = 'cu';
  let refreshed = 0;
  const { client, fetch } = setup(
    (list, init) =>
      init.headers.Authorization === 'Bearer cu' ? reply([], 401) : reply(list.map((m) => data(m))),
    {
      token: () => token,
      refreshToken: async () => {
        refreshed += 1;
        token = 'moi';
        return token;
      },
    },
  );
  expect(results(await client.checkAll(codes(2)))).toEqual(['found', 'found']);
  expect(refreshed).toBe(1);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('retry after token refresh still respects portal pacing', async () => {
  let token = 'cu';
  const at = [];
  const { client, clock } = setup(
    (list, init) => {
      at.push(clock.t);
      return init.headers.Authorization === 'Bearer cu'
        ? reply([], 401)
        : reply(list.map((m) => data(m)));
    },
    {
      token: () => token,
      refreshToken: async () => (token = 'moi'),
      perWindow: 1,
      windowMs: 1000,
    },
  );
  expect(results(await client.checkAll(codes(2)))).toEqual(['found', 'found']);
  expect(at).toEqual([0, 1000]);
});

it('TAX_SOURCE=gdt without token: no source', () => {
  expect(taxSource({ TAX_SOURCE: 'gdt' })).toBe('');
  expect(taxSource({ TAX_SOURCE: 'gdt', GDT_TOKEN: 'x' })).toBe('gdt');
});

it('missing/unknown organization type treated as personal, hides name', async () => {
  for (const lnnt of [undefined, null, '', '0999', 100])
    expect(toOldShape(data('1', { lnnt })).loainnt, String(lnnt)).toBe('HKD_CN');
  expect(toOldShape(data('1', { lnnt: '0110' })).loainnt).toBe('KHAC');
});

it('missing row: retries once; uses row if returned second time', async () => {
  const [a, b] = codes(2);
  let first = true;
  const { client, fetch } = setup((list) => {
    const out = reply(list.filter((m) => !first || m !== b).map((m) => data(m)));
    first = false;
    return out;
  });
  expect(results(await client.checkAll([a, b]))).toEqual(['found', 'found']);
  expect(asked(fetch.mock.calls[1][0])).toEqual([SAMPLE, b]);
});

it('retry fails: missing code is unchecked, not not_found', async () => {
  const [a, b] = codes(2);
  let calls = 0;
  const { client } = setup((list) =>
    (calls += 1) === 1 ? reply(list.filter((m) => m !== b).map((m) => data(m))) : reply([], 500),
  );
  expect(results(await client.checkAll([a, b]))).toEqual(['found', 'unchecked']);
});

it('portal returns a different code: no conclusion', async () => {
  const { client } = setup((list) =>
    reply([...list.slice(0, 1), '0999999999'].map((m) => data(m))),
  );
  expect(results(await client.checkAll(codes(1)))).toEqual(['unchecked']);
});

it('HTTP-date Retry-After; changing token during pause does not bypass it', async () => {
  let token = 'old';
  const until = new Date(20 * 60_000).toUTCString();
  const { client, fetch, clock } = setup(() => reply([], 429, { 'retry-after': until }), {
    token: () => token,
  });
  await client.checkAll(codes(1));
  const before = fetch.mock.calls.length;
  token = 'new';
  clock.t = 19 * 60_000;
  await client.checkAll(codes(1));
  expect(fetch).toHaveBeenCalledTimes(before);
  clock.t = 21 * 60_000;
  await client.checkAll(codes(1));
  expect(fetch.mock.calls.length).toBeGreaterThan(before);
});
