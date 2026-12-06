// Lịch đăng bài /tin-tuc: liệt kê bài đã đăng, bài hẹn giờ, bản nháp; cảnh báo khi 7 ngày tới chưa có bài nào.
//   npm run articles
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const DIR = path.join(process.cwd(), 'content', 'tin-tuc');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
const plus = (d, n) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};

const rows = readdirSync(DIR)
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const raw = readFileSync(path.join(DIR, f), 'utf8');
    const get = (k) => (new RegExp(`^${k}:\\s*(.*)$`, 'm').exec(raw) || [])[1]?.trim() || '';
    const draft = f.startsWith('_');
    const date = get('date');
    return {
      f,
      date,
      title: get('title'),
      state: draft ? 'nháp' : date <= today ? 'đã đăng' : 'hẹn giờ',
    };
  })
  .sort((a, b) => (a.date < b.date ? -1 : 1));

console.log(`Hôm nay (giờ VN): ${today}\n`);
for (const r of rows)
  console.log(`${r.date || '??????????'}  ${r.state.padEnd(7)}  ${r.title}  (${r.f})`);
const scheduled = rows.filter((r) => r.state === 'hẹn giờ');
const soon = scheduled.filter((r) => r.date <= plus(today, 7));
console.log(
  `\nĐã đăng ${rows.filter((r) => r.state === 'đã đăng').length} · hẹn giờ ${scheduled.length} · nháp ${rows.filter((r) => r.state === 'nháp').length}`,
);
if (scheduled.length) console.log(`Bài hẹn giờ cuối cùng: ${scheduled[scheduled.length - 1].date}`);
if (!soon.length) console.log('CẢNH BÁO: 7 ngày tới chưa có bài nào được hẹn giờ.');
