// Tự đăng nhập cổng hoá đơn điện tử bằng tài khoản của BeePro để lấy JWT mới. CHỈ dùng ở máy chủ.
// Luồng lấy từ trang đăng nhập: GET /api/captcha → { key, content } (SVG) → đọc captcha →
// POST /api/security-taxpayer/authenticate { username, password, ckey, cvalue } → { token }.
// Không in mật khẩu hay token ra log.
import { randomUUID } from 'node:crypto';
import { readCaptcha } from './hoadondientu-captcha.js';

const BASE = 'https://hoadondientu.gdt.gov.vn';
const CAPTCHA_URL = `${BASE}/api/captcha`;
const AUTH_URL = `${BASE}/api/security-taxpayer/authenticate`;
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const JWT_RE = /^[\w-]+\.[\w-]+\.[\w-]+$/;

function headers(extra = {}) {
  return {
    'User-Agent': UA,
    Accept: 'application/json, text/plain, */*',
    'Accept-Language': 'vi-VN,vi;q=0.9',
    Referer: `${BASE}/`,
    Origin: BASE,
    'request-id': randomUUID(),
    Action: '',
    'End-Point': '/',
    ...extra,
  };
}

/**
 * Đăng nhập → token JWT. Captcha sai thì tự lấy captcha mới thử lại; sai tài khoản/mật khẩu thì dừng ngay
 * để không làm khoá tài khoản.
 */
export async function loginHoadondientu({
  username,
  password,
  fetch = globalThis.fetch,
  solve = readCaptcha,
  maxAttempts = 6,
  timeoutMs = 20_000,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
} = {}) {
  if (!username || !password) throw new Error('Thiếu GDT_USERNAME hoặc GDT_PASSWORD');
  let lastError = 'không rõ';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    let captcha;
    try {
      const res = await fetch(CAPTCHA_URL, {
        headers: headers(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        lastError = `captcha HTTP ${res.status}`;
        await sleep(400 * attempt);
        continue;
      }
      captcha = await res.json();
    } catch (error) {
      lastError = `lỗi lấy captcha: ${error.message}`;
      await sleep(400 * attempt);
      continue;
    }
    if (!captcha?.key || !captcha?.content) {
      lastError = 'captcha thiếu key/nội dung';
      continue;
    }
    const code = await solve(captcha.content);
    if (!code) {
      lastError = 'không đọc được captcha';
      continue;
    }
    let res;
    let body;
    try {
      res = await fetch(AUTH_URL, {
        method: 'POST',
        headers: headers({ 'Content-Type': 'application/json;charset=UTF-8' }),
        body: JSON.stringify({
          username,
          password,
          ckey: captcha.key,
          cvalue: code,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    } catch (error) {
      lastError = `lỗi gọi đăng nhập: ${error.message}`;
      await sleep(400 * attempt);
      continue;
    }
    const token = body?.token;
    if (res.ok && typeof token === 'string' && JWT_RE.test(token)) {
      return { token, attempts: attempt };
    }
    const message = String(body?.message ?? body?.error ?? `HTTP ${res.status}`).slice(0, 200);
    // Cổng trả 401 + "Mã captcha không đúng." khi captcha sai/phiên captcha hỏng → lấy ảnh mới thử lại.
    if (res.status === 401 && /captcha/i.test(message)) {
      lastError = message;
      await sleep(300 * attempt);
      continue;
    }
    // Sai tài khoản/mật khẩu, tài khoản bị khoá…: không thử tiếp để tránh khoá thêm.
    throw new Error(`Đăng nhập cổng hoá đơn điện tử thất bại: ${message}`);
  }
  throw new Error(`Không đăng nhập được sau ${maxAttempts} lần: ${lastError}`);
}
