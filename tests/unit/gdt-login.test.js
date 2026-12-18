import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe as group, expect, it, vi } from 'vitest';
import { loginHoadondientu } from '@/lib/gdt-login';
import { readCaptcha } from '@/lib/hoadondientu-captcha';

const fixture = JSON.parse(readFileSync('tests/fixtures/hoadondientu/captcha.json', 'utf8'));

group('captcha cổng hoá đơn điện tử', () => {
  it('đọc đúng captcha SVG 6 ký tự; nội dung lạ → null', async () => {
    expect(await readCaptcha(fixture.content)).toBe(fixture.expected);
    expect(await readCaptcha('<svg></svg>')).toBeNull();
    expect(await readCaptcha('')).toBeNull();
  });
});

group('tự đăng nhập lấy token', () => {
  beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  const captcha = (key) => Response.json({ key, content: fixture.content });

  it('captcha sai thì tự lấy captcha mới thử lại; trả token khi đúng', async () => {
    let n = 0;
    const fetch = vi.fn(async (url) => {
      if (url.endsWith('/api/captcha')) return captcha(`k${++n}`);
      if (n < 3) return Response.json({ message: 'Mã captcha không đúng.' }, { status: 401 });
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

  it('sai tài khoản/mật khẩu thì dừng ngay, không thử lại nhiều lần', async () => {
    const fetch = vi.fn(async (url) => {
      if (url.endsWith('/api/captcha')) return captcha('k');
      return Response.json({ message: 'Tên đăng nhập hoặc mật khẩu không đúng.' }, { status: 401 });
    });
    await expect(
      loginHoadondientu({
        username: 'u',
        password: 'p',
        fetch,
        solve: async () => 'ABCDEF',
        sleep: async () => {},
      }),
    ).rejects.toThrow(/thất bại/);
    expect(fetch).toHaveBeenCalledTimes(2); // 1 lấy captcha + 1 lần gửi
  });
});
