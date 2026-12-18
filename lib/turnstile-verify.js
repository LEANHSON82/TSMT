// Kiểm token Cloudflare Turnstile ở máy chủ (siteverify). Chỉ dùng trong route handler, không import ở client.
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Không có cả site key lẫn secret (dev, mock) → chỉ cần token khác rỗng. Có site key (trình duyệt lấy token thật) mà
 * thiếu TURNSTILE_SECRET_KEY là cấu hình sai → từ chối, không cho qua mọi token.
 */
export async function turnstileOk(token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const key = process.env.TURNSTILE_SECRET_KEY;
  if (!key) {
    if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY) {
      console.error('TURNSTILE_SECRET_KEY chưa đặt: từ chối mọi token Turnstile');
      return false;
    }
    return true;
  }
  try {
    const body = new URLSearchParams({ secret: key, response: token });
    if (ip) body.set('remoteip', ip);
    const res = await fetch(SITEVERIFY, { method: 'POST', body, cache: 'no-store' });
    const data = await res.json();
    return data?.success === true;
  } catch {
    return false;
  }
}
