// Server-side Cloudflare Turnstile verification.

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export async function turnstileOk(token, ip) {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const key = process.env.TURNSTILE_SECRET_KEY;
  if (!key) {
    const off = process.env.NODE_ENV !== 'production' || process.env.TURNSTILE_OFF === '1';
    if (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || !off) {
      console.error('TURNSTILE_SECRET_KEY missing: rejecting all Turnstile tokens');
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
