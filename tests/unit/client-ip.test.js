import { afterEach, describe, expect, it } from 'vitest';
import { clientIp } from '@/lib/client-ip';

afterEach(() => {
  delete process.env.TRUST_CF_IP;
  delete process.env.E2E_TRUST_TEST_IP;
});

describe('clientIp', () => {
  it('ưu tiên X-Real-IP, rồi phần tử cuối X-Forwarded-For (phần đầu khách tự ghi được)', () => {
    expect(clientIp(new Headers({ 'x-real-ip': '7.7.7.7', 'x-forwarded-for': '1.1.1.1' }))).toBe(
      '7.7.7.7',
    );
    expect(clientIp(new Headers({ 'x-forwarded-for': 'gia-mao, 9.9.9.9' }))).toBe('9.9.9.9');
    expect(clientIp(new Headers())).toBe('');
  });

  it('CF-Connecting-IP chỉ tin khi TRUST_CF_IP=1; X-E2E-IP chỉ tin khi E2E_TRUST_TEST_IP=1', () => {
    const h = new Headers({
      'cf-connecting-ip': '8.8.8.8',
      'x-e2e-ip': 't1',
      'x-real-ip': '7.7.7.7',
    });
    expect(clientIp(h)).toBe('7.7.7.7');
    process.env.TRUST_CF_IP = '1';
    expect(clientIp(h)).toBe('8.8.8.8');
    process.env.E2E_TRUST_TEST_IP = '1';
    expect(clientIp(h)).toBe('t1');
  });
});
