import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const A = '0316118784';

async function route(env = {}) {
  vi.resetModules();
  vi.stubEnv('TAX_SOURCE', 'mock');
  vi.stubEnv('TURNSTILE_SECRET_KEY', '');
  for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
  return import('@/app/api/kiem-tra-mst/route.js');
}

const post = (body, headers = {}) =>
  new Request('http://localhost/api/kiem-tra-mst', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-real-ip': '1.2.3.4', ...headers },
    body,
    duplex: 'half',
  });

const json = (codes) => JSON.stringify({ codes, turnstile_token: 'ok' });

beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('body gửi kiểu chunked, không có Content-Length, quá 16 KB → 413, không đọc hết', async () => {
  const { POST } = await route();
  let sent = 0;
  const stream = new ReadableStream({
    pull(controller) {
      sent += 1;
      if (sent > 1000) return controller.close(); // 1000 × 4 KB = 4 MB nếu đọc hết
      controller.enqueue(new Uint8Array(4096).fill(32));
    },
  });
  const res = await POST(post(stream));
  expect(res.status).toBe(413);
  expect(sent).toBeLessThan(20);
});

it('production chưa có nguồn dữ liệu → 503, không trừ lượt', async () => {
  const { POST } = await route({
    TAX_SOURCE: '',
    NODE_ENV: 'production',
    MST_CHECKS_PER_HOUR: '1',
  });
  for (let i = 0; i < 3; i += 1) {
    const res = await POST(post(json([A])));
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe('unavailable');
  }
});

it('gửi IP gốc cho Turnstile, không gửi dải IPv6 /64', async () => {
  const fetch = vi.fn(async () => Response.json({ success: true }));
  vi.stubGlobal('fetch', fetch);
  const { POST } = await route({ TURNSTILE_SECRET_KEY: 'secret' });
  const res = await POST(post(json([A]), { 'x-real-ip': '2001:db8:1:2:3:4:5:6' }));
  expect(res.status).toBe(200);
  const sent = new URLSearchParams(String(fetch.mock.calls[0][1].body));
  expect(sent.get('remoteip')).toBe('2001:db8:1:2:3:4:5:6');
});
