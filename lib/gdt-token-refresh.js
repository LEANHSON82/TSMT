// Refresh and persist the GDT token.

import { loginHoadondientu } from './gdt-login.js';
import { writeStoredToken } from './gdt-token-store.js';

let pending = null;

export async function refreshStoredToken({
  username = process.env.GDT_USERNAME,
  password = process.env.GDT_PASSWORD,
  log = console.warn,
} = {}) {
  if (!username || !password) return '';
  if (!pending) {
    pending = (async () => {
      try {
        const { token } = await loginHoadondientu({ username, password });
        if (!writeStoredToken(token)) throw new Error('could not write token file');
        return token;
      } catch (error) {
        log(`Could not refresh GDT token: ${error.message}`);
        return '';
      } finally {
        pending = null;
      }
    })();
  }
  return pending;
}
