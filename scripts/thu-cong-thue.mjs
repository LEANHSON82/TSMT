// Thử API cổng hoá đơn điện tử bằng token của chính bạn:
//   node scripts/thu-cong-thue.mjs [MST ...]
//   node scripts/thu-cong-thue.mjs --file danh-sach.txt   (mỗi dòng một MST; ghi kết quả ra danh-sach.ket-qua.csv)
// Token gõ ẩn, không lưu, không in ra. Chỉ in tình trạng và thời gian, không in tên hay địa chỉ.
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { createGdtClient } from '../lib/gdt-client.js';
import { checkMst } from '../lib/mst-list.js';
import { describe } from '../lib/tax-status.js';

const args = process.argv.slice(2);
const file = args[0] === '--file' ? args[1] : null;
const given = file ? readFileSync(file, 'utf8').split(/\s+/).filter(Boolean) : args;
const codes = given.length ? given : ['0101248141', '0100109106', '0300588569', '0999999990'];
const wrong = codes.filter((c) => checkMst(c).mst !== c);
if (wrong.length) {
  console.error('MST sai:', wrong.join(', '));
  process.exit(1);
}

process.stdout.write('Dán token rồi Enter (không hiện ra): ');
const rl = createInterface({
  input: process.stdin,
  output: new Writable({ write: (_c, _e, done) => done() }),
  terminal: Boolean(process.stdin.isTTY),
});
const token = await new Promise((done) => rl.question('', done));
rl.close();
console.log();
if (!token.trim()) process.exit(1);

const jwt = token.trim().replace(/^Bearer\s+/i, '');
try {
  const { exp } = JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString());
  if (exp) console.log(`Token còn ${((exp * 1000 - Date.now()) / 3_600_000).toFixed(1)} giờ`);
} catch {
  console.log('Không đọc được hạn của token');
}

const start = performance.now();
const client = createGdtClient({ token: jwt });
const rows = await client.checkAll([...new Set(codes)]);
const seconds = ((performance.now() - start) / 1000).toFixed(1);
if (file) {
  const count = {};
  for (const row of rows) count[describe(row).label] = (count[describe(row).label] ?? 0) + 1;
  for (const [label, n] of Object.entries(count)) console.log(String(n).padStart(4), label);
  const out = file.replace(/\.\w+$/, '') + '.ket-qua.csv';
  const lines = rows.map((r) => `${r.mst},${r.status ?? ''},${describe(r).label}`);
  writeFileSync(out, '\ufeffmst,ma,tinh_trang\n' + lines.join('\n') + '\n', { mode: 0o600 });
  console.log('Đã ghi', out);
} else
  for (const row of rows)
    console.log(row.mst.padEnd(15), (row.status ?? '-').padEnd(4), describe(row).label);
console.log(`${rows.length} mã, ${seconds} giây`);
