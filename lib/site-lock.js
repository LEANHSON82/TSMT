// Basic-auth site lock helpers.

import { createHash, timingSafeEqual } from 'node:crypto';

export const ROBOTS_LOCKED = 'noindex, nofollow';

const hash = (s) => createHash('sha256').update(s).digest();

function givenLogin(header) {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(header || '');
  if (!m) return null;
  const text = Buffer.from(m[1], 'base64').toString('utf8');
  const colon = text.indexOf(':');
  return colon < 0 ? null : { user: text.slice(0, colon), password: text.slice(colon + 1) };
}

export function lockState(authorization, env = process.env) {
  if (env.SITE_LOCK === 'off') return 'off';
  if (!env.SITE_PASSWORD) return env.NODE_ENV === 'production' ? 'unset' : 'off';
  const given = givenLogin(authorization);
  if (!given) return 'denied';
  const userOk = !env.SITE_USER || timingSafeEqual(hash(given.user), hash(env.SITE_USER));
  const passwordOk = timingSafeEqual(hash(given.password), hash(env.SITE_PASSWORD));
  return userOk && passwordOk ? 'ok' : 'denied';
}
