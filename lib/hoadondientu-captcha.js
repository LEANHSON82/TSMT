// Đọc captcha SVG của cổng hoá đơn điện tử (hoadondientu.gdt.gov.vn). CHỈ dùng ở máy chủ.
// Captcha gồm 6 ký tự, mỗi ký tự là một <path> tô màu; hai path nét mảnh là nhiễu.
// Cắt từng ký tự, chuẩn hoá về ảnh xám 20×20 rồi so với bộ mẫu đã chụp.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const W = 20;

let templates = null;
function loadTemplates() {
  if (!templates) {
    const file = join(process.cwd(), 'lib', 'hoadondientu-glyphs.json');
    const data = JSON.parse(readFileSync(file, 'utf8'));
    templates = Object.entries(data.glyphs).flatMap(([char, all]) =>
      all.map((b64) => ({ char, pixels: Buffer.from(b64, 'base64') })),
    );
  }
  return templates;
}

function bbox(d) {
  const nums = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < nums.length; i += 2) {
    x0 = Math.min(x0, nums[i]);
    x1 = Math.max(x1, nums[i]);
    y0 = Math.min(y0, nums[i + 1]);
    y1 = Math.max(y1, nums[i + 1]);
  }
  return [x0, x1, y0, y1];
}

function glyphPaths(content) {
  const paths = [...content.matchAll(/<path[^>]*>/g)]
    .map((m) => m[0])
    .filter((p) => !/fill\s*=\s*["']none["']/i.test(p));
  if (paths.length !== 6) return null;
  const withD = paths
    .map((p) => ({ d: /d\s*=\s*"([^"]+)"/.exec(p)?.[1] }))
    .filter((p) => p.d)
    .map((p) => ({ ...p, box: bbox(p.d) }));
  if (withD.length !== 6) return null;
  withD.sort((a, b) => a.box[0] - b.box[0]);
  return withD.map((p) => p.d);
}

async function renderGlyph(d) {
  const [x0, x1, y0, y1] = bbox(d);
  const w = x1 - x0;
  const h = y1 - y0;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  const size = Math.max(w, h) + 8;
  const vx = x0 - (size - w) / 2;
  const vy = y0 - (size - h) / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" ` +
    `viewBox="${vx} ${vy} ${size} ${size}">` +
    `<rect x="${vx}" y="${vy}" width="${size}" height="${size}" fill="white"/>` +
    `<path d="${d}" fill="black"/></svg>`;
  try {
    const { data } = await sharp(Buffer.from(svg))
      .greyscale()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (data.length !== W * W) return null;
    const ink = Buffer.alloc(W * W);
    for (let i = 0; i < ink.length; i += 1) ink[i] = 255 - data[i];
    return ink;
  } catch {
    return null;
  }
}

/** Nội dung SVG captcha → chuỗi 6 ký tự, hoặc null nếu không đọc được. */
export async function readCaptcha(content) {
  if (typeof content !== 'string' || content.length < 50 || content.length > 100_000) return null;
  const paths = glyphPaths(content);
  if (!paths) return null;
  const bank = loadTemplates();
  let text = '';
  for (const d of paths) {
    const bmp = await renderGlyph(d);
    if (!bmp) return null;
    let best = null;
    for (const { char, pixels } of bank) {
      let sum = 0;
      for (let i = 0; i < bmp.length; i += 1) sum += Math.abs(bmp[i] - pixels[i]);
      const cost = sum / bmp.length;
      if (!best || cost < best.cost) best = { char, cost };
    }
    if (!best || best.cost > 90) return null;
    text += best.char;
  }
  return text;
}
