// Lấy token cổng hoá đơn điện tử, lưu vào .data/gdt-token và .env.local (không commit):
//   node scripts/luu-token.mjs
// Có GDT_USERNAME + GDT_PASSWORD trong .env.local / biến môi trường → tự đăng nhập (đọc captcha SVG).
// Không có tài khoản → hỏi dán token như cũ. Không in mật khẩu hay token ra màn hình.
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { loginHoadondientu } from '../lib/gdt-login.js';
import { tokenFile, writeStoredToken } from '../lib/gdt-token-store.js';

const FILE = new URL('../.env.local', import.meta.url);
const JWT_RE = /^[\w-]+\.[\w-]+\.[\w-]+$/;

const content = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
const current = Object.fromEntries(
  content
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('#') && line.includes('='))
    .map((line) => {
      const i = line.indexOf('=');
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
);

let token = '';
const username = process.env.GDT_USERNAME || current.GDT_USERNAME;
const password = process.env.GDT_PASSWORD || current.GDT_PASSWORD;
if (username && password) {
  try {
    const result = await loginHoadondientu({ username, password });
    token = result.token;
    console.log(`Đã tự đăng nhập lấy token mới (${result.attempts} lần thử).`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
} else {
  process.stdout.write(
    'Không có GDT_USERNAME/GDT_PASSWORD — dán token rồi Enter (không hiện ra): ',
  );
  const rl = createInterface({
    input: process.stdin,
    output: new Writable({ write: (_c, _e, done) => done() }),
    terminal: Boolean(process.stdin.isTTY),
  });
  const answer = await new Promise((done) => rl.question('', done));
  rl.close();
  console.log();
  token = answer.trim().replace(/^Bearer\s+/i, '');
}

if (!JWT_RE.test(token)) {
  console.error('Không giống token. Thử lại.');
  process.exit(1);
}
if (!writeStoredToken(token)) {
  console.error(`Không ghi được tệp token (${tokenFile()}).`);
  process.exit(1);
}
const keep = content
  .split('\n')
  .filter((line) => !/^(GDT_TOKEN|TAX_SOURCE)=/.test(line))
  .join('\n')
  .trimEnd();
writeFileSync(FILE, `${keep}${keep ? '\n' : ''}TAX_SOURCE=gdt\nGDT_TOKEN=${token}\n`.trimStart(), {
  mode: 0o600,
});
chmodSync(FILE, 0o600);
console.log(`Đã lưu token vào ${tokenFile()} và .env.local`);
