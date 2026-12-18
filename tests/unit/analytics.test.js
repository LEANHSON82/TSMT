// Analytics unit tests.

import { describe, expect, it } from 'vitest';
import { cleanLocation, sanitizeParams } from '@/lib/analytics';

describe('sanitizeParams', () => {
  it('drops values that look like phone numbers or emails', () => {
    expect(sanitizeParams({ q: '0916 123 456', e: 'a@b.vn', ok: 'xay dung', count: 3 })).toEqual({
      ok: 'xay dung',
      count: 3,
    });
  });
  it('keeps tax code in mst key', () => {
    expect(sanitizeParams({ mst: '0319786701', ad_type: 'mock' })).toEqual({
      mst: '0319786701',
      ad_type: 'mock',
    });
  });
});

describe('cleanLocation', () => {
  it('redacts phone/email in query params, keeps tax code path', () => {
    expect(cleanLocation('https://x.vn/tim-kiem?q=0912+345+678&tinh=ha-noi#a')).toBe(
      'https://x.vn/tim-kiem?q=redacted&tinh=ha-noi',
    );
    expect(cleanLocation('https://x.vn/tim-kiem?q=a%40b.vn')).toBe(
      'https://x.vn/tim-kiem?q=redacted',
    );
    expect(cleanLocation('https://x.vn/0319786701-cong-ty')).toBe(
      'https://x.vn/0319786701-cong-ty',
    );
  });
});
