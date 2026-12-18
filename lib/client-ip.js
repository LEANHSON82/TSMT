/**
 * IP người dùng. Chỉ tin header do proxy của mình đặt, không tin header khách tự gửi:
 *   - TRUST_CF_IP=1 (domain đi qua Cloudflare): CF-Connecting-IP. Phải gỡ tên miền *.up.railway.app: gọi thẳng vào đó
 *     thì khách tự ghi được header này và lách giới hạn.
 *   - Còn lại (Railway): X-Real-IP do proxy Railway đặt; không có thì phần tử CUỐI của X-Forwarded-For (phần proxy
 *     nối thêm — phần đầu khách tự ghi được).
 *   - E2E_TRUST_TEST_IP=1 (chỉ bộ test e2e): X-E2E-IP, để mỗi test một IP riêng.
 * IPv6 gộp theo /64: một thuê bao có sẵn cả dải địa chỉ, đếm từng địa chỉ thì giới hạn vô nghĩa.
 */
export function clientIp(headers) {
  return groupIpv6(clientAddress(headers));
}

/** Địa chỉ gốc, chưa gộp IPv6 (gửi cho Cloudflare Turnstile: «remoteip» phải là một địa chỉ, không phải dải /64). */
export function clientAddress(headers) {
  return rawIp(headers);
}

function groupIpv6(ip) {
  const s = ip.toLowerCase().split('%')[0];
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (v4) return v4[1];
  if (!s.includes(':')) return ip;
  const [head, tail] = s.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array(zeros).fill('0'), ...right].slice(0, 4);
  return `${groups.map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

function rawIp(headers) {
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
