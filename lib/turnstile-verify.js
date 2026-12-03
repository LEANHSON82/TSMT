// Kiểm token Cloudflare Turnstile ở máy chủ (siteverify). Chỉ dùng trong route handler, không import ở client.
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** Không có TURNSTILE_SECRET_KEY (dev, mock) → chỉ cần token khác rỗng. */
export async function turnstileOk(token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const key = process.env.TURNSTILE_SECRET_KEY;
  if (!key) return true;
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
