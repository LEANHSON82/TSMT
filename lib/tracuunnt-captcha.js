// Đọc 5 ký tự trên captcha của tracuunnt.gdt.gov.vn. Chuyển từ im_lookup/tools/tracuunnt_glyphs.py (Odoo).
// So cột điểm ảnh với mẫu chữ; không chắc thì trả null để lấy hình khác, không đoán.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';

const WIDTH = 130;
const HEIGHT = 50;
const HALF = 2 ** 25; // cột 50 bit chia đôi: phép bit của JS chỉ có 32 bit

const split = (n) => [n % HALF, Math.floor(n / HALF)];
function popcount(n) {
  n -= (n >> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >> 2) & 0x33333333);
  return (((n + (n >> 4)) & 0x0f0f0f0f) * 0x01010101) >> 24;
}
const ink = ([lo, hi]) => popcount(lo) + popcount(hi);
const diff = (a, b) => popcount(a[0] ^ b[0]) + popcount(a[1] ^ b[1]);

let templates = null;
function loadTemplates() {
  if (!templates) {
    const file = join(process.cwd(), 'lib', 'tracuunnt-glyphs.json');
    const data = JSON.parse(readFileSync(file, 'utf8'));
    templates = {
      maxError: data.max_error,
      bank: Object.entries(data.glyphs).flatMap(([char, all]) =>
        all.map((columns) => ({ char, columns: columns.map(split) })),
      ),
    };
  }
  return templates;
}

function imageColumns(raw) {
  if (!raw?.length || raw.length > 64 * 1024) return null;
  // Đọc kích thước trước khi giải nén: hình lạ không được chiếm bộ nhớ.
  if (raw.length < 24 || raw.readUInt32BE(16) !== WIDTH || raw.readUInt32BE(20) !== HEIGHT)
    return null;
  let data;
  try {
    ({ data } = PNG.sync.read(raw));
  } catch {
    return null;
  }
  const at = (x, y) => (y * WIDTH + x) * 4;
  let min = 255;
  let max = 0;
  for (let i = 3; i < data.length; i += 4) {
    min = Math.min(min, data[i]);
    max = Math.max(max, data[i]);
  }
  const transparent = min !== max;
  return Array.from({ length: WIDTH }, (_, x) => {
    let value = 0;
    for (let y = 0; y < HEIGHT; y += 1) {
      const i = at(x, y);
      const dark = transparent ? data[i + 3] > 127 : data[i] + data[i + 1] + data[i + 2] < 384;
      if (dark) value += 2 ** y;
    }
    return split(value);
  });
}

/** Buffer PNG → 5 ký tự, hoặc null. */
export function readCaptcha(raw) {
  const columns = imageColumns(raw);
  const inks = columns?.map(ink);
  const first = inks?.findIndex(Boolean) ?? -1;
  if (first < 0) return null;
  const last = inks.findLastIndex(Boolean) + 1;
  const { bank, maxError } = loadTemplates();
  const sumInk = (from, to) => inks.slice(from, to).reduce((s, n) => s + n, 0);

  const cache = new Map();
  function choices(x) {
    if (cache.has(x)) return cache.get(x);
    const best = new Map();
    for (const { char, columns: glyph } of bank) {
      const width = glyph.length;
      if (x < 0 || x + width > columns.length) continue;
      let cost = 0;
      // Hai mép có thể chứa nét của chữ bên cạnh đang chồng lên.
      for (let i = 0; i < width; i += 1)
        cost += (i < 2 || i >= width - 2 ? 0.15 : 1) * diff(glyph[i], columns[x + i]);
      const key = char + width;
      if (cost < (best.get(key)?.cost ?? Infinity)) best.set(key, { cost, char, width });
    }
    cache.set(x, [...best.values()]);
    return cache.get(x);
  }

  let states = new Map([[first, { score: 0, text: '' }]]);
  for (let stage = 0; stage < 5; stage += 1) {
    const after = new Map();
    for (const [x, { score, text }] of states)
      for (const { cost, char, width } of choices(x)) {
        if (score + cost > maxError) continue;
        for (let gap = stage < 4 ? -5 : 0; gap <= (stage < 4 ? 3 : 0); gap += 1) {
          const end = x + width + gap;
          if (end <= x || end > last + 4) continue;
          const total = score + cost + (gap > 0 ? sumInk(x + width, end) : 0);
          if (total <= maxError && total < (after.get(end)?.score ?? Infinity))
            after.set(end, { score: total, text: text + char });
        }
      }
    states = after;
  }
  let answer = null;
  for (const [end, { score, text }] of states) {
    if (end < last - 4) continue;
    const total = score + sumInk(end, last);
    if (total <= maxError && total < (answer?.total ?? Infinity)) answer = { total, text };
  }
  return answer?.text ?? null;
}
