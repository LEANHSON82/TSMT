// Bot của công cụ tìm kiếm đã xác minh (Googlebot, Bingbot, Cốc Cốc): KHÔNG đếm lượt xem danh sách theo IP
// (lib/list-gate.js) — nếu không, Googlebot quét quá 20 trang / 10 phút sẽ nhận màn hình xác minh kèm noindex và trang
// tỉnh / ngành rơi khỏi chỉ mục (đánh giá kỹ thuật 30/11/2026).
// Xác minh đúng cách Google hướng dẫn: User-Agent chỉ là lời khai → tra ngược DNS của IP phải ra tên miền của hãng, rồi
// tra xuôi tên đó phải ra lại đúng IP. Kết quả nhớ 24 giờ theo IP (âm tính 1 giờ); tra DNS tối đa 1,5 giây, quá thì coi
// như không phải bot (thà đếm nhầm một lượt còn hơn treo trang).
// Chỉ chạy ở máy chủ (node:dns).
import { promises as dns } from 'node:dns';

const BOTS = [
  {
    ua: /Googlebot|Google-InspectionTool|GoogleOther|AdsBot-Google|Mediapartners-Google/i,
    host: /\.(googlebot|google)\.com$/i,
  },
  { ua: /bingbot|BingPreview/i, host: /\.search\.msn\.com$/i },
  { ua: /coccocbot/i, host: /\.coccoc\.com$/i },
];
const DAY = 24 * 3600 * 1000;
const cache = (globalThis.__verifiedBotCache ||= new Map());

/** User-Agent có tự nhận là bot tìm kiếm không (chưa xác minh). */
export function claimsSearchBot(userAgent) {
  return BOTS.some((b) => b.ua.test(userAgent || ''));
}

const withTimeout = (p, ms) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

/** true nếu IP thật sự thuộc bot tìm kiếm mà User-Agent tự nhận. */
export async function isVerifiedSearchBot(ip, userAgent, now = Date.now()) {
  const bot = BOTS.find((b) => b.ua.test(userAgent || ''));
  if (!bot || !ip) return false;
  const hit = cache.get(ip);
  if (hit && hit.until > now) return hit.ok;
  let ok = false;
  try {
    const names = await withTimeout(dns.reverse(ip), 1500);
    const name = names.find((n) => bot.host.test(n));
    if (name) {
      const addrs = await withTimeout(dns.lookup(name, { all: true }), 1500);
      ok = addrs.some((a) => a.address === ip);
    }
  } catch {
    ok = false;
  }
  if (cache.size > 5000) cache.clear();
  cache.set(ip, { ok, until: now + (ok ? DAY : DAY / 24) });
  return ok;
}
