// Kiểm token Cloudflare Turnstile ở máy chủ (siteverify). Chỉ dùng trong route handler, không import ở client.
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Thiếu TURNSTILE_SECRET_KEY: dev, hoặc TURNSTILE_OFF=1 (chạy thử, web còn khoá mật khẩu) thì chỉ cần token khác rỗng;
 * còn lại, hoặc đã có site key, là cấu hình sai → từ chối, không cho qua mọi token.
 */
export async function turnstileOk(token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const key = process.env.TURNSTILE_SECRET_KEY;
  if (!key) {
    const off = process.env.NODE_ENV !== 'production' || process.env.TURNSTILE_OFF === '1';
    if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || !off) {
      console.error('TURNSTILE_SECRET_KEY chưa đặt: từ chối mọi token Turnstile');
      return false;
    }
    return true;
  }
  try {
    const body = new URLSearchParams({ secret: key, response: token });
    if (ip) body.set('remoteip', ip);
    const res = await fetch(SITEVERIFY, {
      method: 'POST',
      body,
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    const data = await res.json();
    return data?.success === true;
  } catch {
    return false;
  }
}
