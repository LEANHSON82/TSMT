// GDT login unit tests.

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe as group, expect, it, vi } from 'vitest';
import { loginHoadondientu } from '@/lib/gdt-login';
import { readCaptcha } from '@/lib/hoadondientu-captcha';

const fixture = JSON.parse(readFileSync('tests/fixtures/hoadondientu/captcha.json', 'utf8'));

group('GDT portal captcha', () => {
  it('reads 6-character SVG captcha; invalid content -> null', async () => {
    expect(await readCaptcha(fixture.content)).toBe(fixture.expected);
    expect(await readCaptcha('<svg></svg>')).toBeNull();
    expect(await readCaptcha('')).toBeNull();
  });
});

group('automatic token login', () => {
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  const captcha = (key) => Response.json({ key, content: fixture.content });

  it('retries with a fresh captcha after wrong captcha; returns token on success', async () => {
    let n = 0;
    const fetch = vi.fn(async (url) => {
      if (url.endsWith('/api/captcha')) return captcha(`k${++n}`);
      if (n < 3) return Response.json({ message: 'Invalid captcha.' }, { status: 401 });
      return Response.json({ token: 'a.b.c' });
    });
    const solve = vi.fn(async () => `CODE${n}`);
    const result = await loginHoadondientu({
      username: 'u',
      password: 'p',
      fetch,
      solve,
      sleep: async () => {},
    });
    expect(result).toEqual({ token: 'a.b.c', attempts: 3 });
    expect(fetch).toHaveBeenCalledTimes(6);
    const calls = fetch.mock.calls.filter(([url]) => url.endsWith('/authenticate'));
    expect(calls).toHaveLength(3);
    expect(JSON.parse(calls.at(-1)[1].body)).toMatchObject({
      username: 'u',
      password: 'p',
      ckey: 'k3',
    });
  });

  it('stops immediately on wrong username/password without retrying', async () => {
    const fetch = vi.fn(async (url) => {
      if (url.endsWith('/api/captcha')) return captcha('k');
      return Response.json({ message: 'Incorrect username or password.' }, { status: 401 });
    });
    await expect(
      loginHoadondientu({
        username: 'u',
        password: 'p',
        fetch,
        solve: async () => 'ABCDEF',
        sleep: async () => {},
      }),
    ).rejects.toThrow(/login failed/);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
