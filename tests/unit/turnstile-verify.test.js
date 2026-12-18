// Turnstile verification unit tests.

import { afterEach, expect, it, vi } from 'vitest';
import { turnstileOk } from '@/lib/turnstile-verify';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const env = (values) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const k of ['TURNSTILE_SECRET_KEY', 'NEXT_PUBLIC_TURNSTILE_SITE_KEY', 'TURNSTILE_OFF'])
    vi.stubEnv(k, values[k] ?? '');
  vi.stubEnv('NODE_ENV', values.NODE_ENV ?? 'production');
};

it('production without secret: rejects unless TURNSTILE_OFF=1', async () => {
  env({});
  expect(await turnstileOk('x', '1.1.1.1')).toBe(false);
  env({ TURNSTILE_OFF: '1' });
  expect(await turnstileOk('x', '1.1.1.1')).toBe(true);
  expect(await turnstileOk('', '1.1.1.1')).toBe(false);
  env({ TURNSTILE_OFF: '1', NEXT_PUBLIC_TURNSTILE_SITE_KEY: 'k' });
  expect(await turnstileOk('x', '1.1.1.1')).toBe(false);
});

it('Cloudflare timeout or error: rejects with timeout signal', async () => {
  env({ TURNSTILE_SECRET_KEY: 's' });
  const fetch = vi.fn(async () => Promise.reject(new Error('timeout')));
  vi.stubGlobal('fetch', fetch);
  expect(await turnstileOk('x', '1.1.1.1')).toBe(false);
  expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});
