// Site lock unit tests.

import { describe, expect, it } from 'vitest';
import { lockState } from '@/lib/site-lock';

const basic = (user, pass) => `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`;
const env = { NODE_ENV: 'production', SITE_PASSWORD: 'pass:word' };

describe('lockState', () => {
  it('correct password -> ok; username ignored; password supports punctuation and colon', () => {
    expect(lockState(basic('beepro', 'pass:word'), env)).toBe('ok');
    expect(lockState(basic('', 'pass:word'), env)).toBe('ok');
  });
  it('with SITE_USER, username must match', () => {
    const withUser = { ...env, SITE_USER: 'viewer' };
    expect(lockState(basic('viewer', 'pass:word'), withUser)).toBe('ok');
    expect(lockState(basic('other', 'pass:word'), withUser)).toBe('denied');
    expect(lockState(basic('', 'pass:word'), withUser)).toBe('denied');
    expect(lockState(basic('viewer', 'sai'), withUser)).toBe('denied');
  });
  it('missing, wrong or malformed header -> denied', () => {
    for (const h of [null, '', 'Bearer x', 'Basic !!!', 'Basic YWJj', basic('beepro', 'wrong')]) {
      expect(lockState(h, env), String(h)).toBe('denied');
    }
  });
  it('production without password -> locked/unset', () => {
    expect(lockState(null, { NODE_ENV: 'production' })).toBe('unset');
    expect(lockState(null, { NODE_ENV: 'production', SITE_PASSWORD: '' })).toBe('unset');
  });
  it('dev with no config, or SITE_LOCK=off -> unlocked', () => {
    expect(lockState(null, { NODE_ENV: 'development' })).toBe('off');
    expect(lockState(null, { ...env, SITE_LOCK: 'off' })).toBe('off');
  });
});
