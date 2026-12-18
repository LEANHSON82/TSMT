// Tự lấy token mới khi token cũ hết hạn (401). Tránh gọi đăng nhập nhiều lần cùng lúc.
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
        if (!writeStoredToken(token)) throw new Error('không ghi được tệp token');
        return token;
      } catch (error) {
        log(`Không tự lấy được token cổng thuế mới: ${error.message}`);
        return '';
      } finally {
        pending = null;
      }
    })();
  }
  return pending;
}
