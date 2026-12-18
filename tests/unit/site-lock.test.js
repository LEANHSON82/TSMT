// Site lock unit tests.

import { describe, expect, it } from 'vitest';
import { lockState } from '@/lib/site-lock';

const basic = (user, pass) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
const env = { NODE_ENV: 'production', SITE_PASSWORD: 'mật:khẩu' };

describe('lockState', () => {
  it('đúng mật khẩu → ok, tên đăng nhập gõ gì cũng được, mật khẩu có dấu và dấu hai chấm', () => {
    expect(lockState(basic('beepro', 'mật:khẩu'), env)).toBe('ok');
    expect(lockState(basic('', 'mật:khẩu'), env)).toBe('ok');
  });
  it('có SITE_USER → phải đúng cả tên đăng nhập', () => {
    const withUser = { ...env, SITE_USER: 'nguoi-xem' };
    expect(lockState(basic('nguoi-xem', 'mật:khẩu'), withUser)).toBe('ok');
    expect(lockState(basic('khac', 'mật:khẩu'), withUser)).toBe('denied');
    expect(lockState(basic('', 'mật:khẩu'), withUser)).toBe('denied');
    expect(lockState(basic('nguoi-xem', 'sai'), withUser)).toBe('denied');
  });
  it('thiếu, sai hoặc header hỏng → denied', () => {
    for (const h of [null, '', 'Bearer x', 'Basic !!!', 'Basic YWJj', basic('beepro', 'sai')]) {
      expect(lockState(h, env), String(h)).toBe('denied');
    }
  });
  it('production quên đặt mật khẩu → đóng web, không tự mở', () => {
    expect(lockState(null, { NODE_ENV: 'production' })).toBe('unset');
    expect(lockState(null, { NODE_ENV: 'production', SITE_PASSWORD: '' })).toBe('unset');
  });
  it('dev không đặt gì, hoặc SITE_LOCK=off → không khoá', () => {
    expect(lockState(null, { NODE_ENV: 'development' })).toBe('off');
    expect(lockState(null, { ...env, SITE_LOCK: 'off' })).toBe('off');
  });
});
