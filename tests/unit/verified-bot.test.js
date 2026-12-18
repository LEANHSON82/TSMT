import { describe, expect, it } from 'vitest';
import { claimsSearchBot, isVerifiedSearchBot } from '../../lib/verified-bot.js';

describe('verified-bot', () => {
  it('nhận ra User-Agent tự khai là bot tìm kiếm', () => {
    expect(
      claimsSearchBot('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'),
    ).toBe(true);
    expect(claimsSearchBot('Mozilla/5.0 (compatible; bingbot/2.0)')).toBe(true);
    expect(claimsSearchBot('Mozilla/5.0 (Windows NT 10.0) Chrome/130')).toBe(false);
  });

  it('User-Agent giả Googlebot từ IP thường không được coi là bot', async () => {
    // 127.0.0.1 tra ngược không ra *.googlebot.com.
    expect(await isVerifiedSearchBot('127.0.0.1', 'Googlebot/2.1')).toBe(false);
    expect(await isVerifiedSearchBot('', 'Googlebot/2.1')).toBe(false);
    expect(await isVerifiedSearchBot('127.0.0.2', 'Mozilla/5.0')).toBe(false);
  });
});
