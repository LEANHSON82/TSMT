/**
 * IP người dùng. Chỉ tin header do proxy của mình đặt, không tin header khách tự gửi:
 *   - TRUST_CF_IP=1 (domain đi qua Cloudflare): CF-Connecting-IP.
 *   - Còn lại (Railway): X-Real-IP do proxy Railway đặt; không có thì phần tử CUỐI của X-Forwarded-For (phần proxy
 *     nối thêm — phần đầu khách tự ghi được).
 *   - E2E_TRUST_TEST_IP=1 (chỉ bộ test e2e): X-E2E-IP, để mỗi test một IP riêng.
 */
export function clientIp(headers) {
  if (process.env.E2E_TRUST_TEST_IP === '1' && headers.get('x-e2e-ip')) {
    return headers.get('x-e2e-ip');
  }
  if (process.env.TRUST_CF_IP === '1' && headers.get('cf-connecting-ip')) {
    return headers.get('cf-connecting-ip').trim();
  }
  const real = (headers.get('x-real-ip') || '').trim();
  if (real) return real;
  const xff = (headers.get('x-forwarded-for') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return xff[xff.length - 1] || '';
}
