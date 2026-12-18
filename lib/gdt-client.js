// Cổng hoá đơn điện tử của cơ quan thuế, cần token đăng nhập (GDT_TOKEN). CHỈ dùng ở máy chủ.
//   GET /api/category/dsdkts?size=…&search=mst=in=(mã,mã,…) → { datas: [...] }, mã không tồn tại thì không có dòng.
//   Đo 16/12/2026: 100 mã một lệnh chưa tới 1 giây. Cổng chỉ cho khoảng 20 lệnh mỗi 10 giây, hơn là 429 → tra theo lô.
// Trường: ttmst là tình trạng, lnnt là loại hình (cùng cách cổng tự đổi trong mã nguồn trang).
//   - Tối đa 5 lệnh gọi cùng lúc trên toàn tiến trình, cache 24 giờ theo MST.
//   - 401, 403, 429 hoặc lỗi liên tiếp: ngừng gọi một lúc, các mã còn lại là «chưa kiểm tra được».
//   - Mã không có dòng nào: hỏi lại một lần nữa rồi mới kết luận «không tồn tại».
//   - Mỗi lô kèm một mã mẫu chắc chắn tồn tại. Thiếu mã mẫu là API hỏng, không kết luận mã nào «không tồn tại».
import { randomUUID } from 'node:crypto';
import { rowFromTaxOffice } from './tax-status.js';

const API = 'https://hoadondientu.gdt.gov.vn/api/category/dsdkts';
const SAMPLE_MST = '0101248141'; // công ty niêm yết lớn, luôn tồn tại
const BATCH = 100;
const PAGE_SIZE = 200; // dư gấp đôi lô: trả đủ chừng này dòng là có thể bị cắt
const HOUR = 60 * 60 * 1000;
// Loại hình tổ chức (mẫu 01 và 02/ĐK-TCT). Mọi loại khác, kể cả thiếu hoặc lạ, coi là cá nhân: không đưa tên, địa chỉ ra.
const ORGANIZATION_TYPES = ['0100', '0110'];

/** Trường của API mới → trường của API cũ mà rowFromTaxOffice đọc. */
export function toOldShape(d) {
  if (!d || typeof d !== 'object' || !d.mst) return null;
  return {
    mst: d.mst,
    tennnt: d.tenhddt,
    dctsdchi: d.dctsdchi,
    dctsxaten: d.dctstxa || d.dctsxaten,
    dctshuyenten: d.dctsthuyen || d.dctshuyenten,
    dctstinhten: d.dctsttinh || d.dctstinhten,
    tencqt: d.cqtqlyten || d.tencqtqly,
    tthai: d.ttmst,
    tthaiten: d.ttmstten,
    loainnt: ORGANIZATION_TYPES.includes(d.lnnt) ? 'KHAC' : 'HKD_CN',
  };
}

/** Retry-After: số giây hoặc ngày giờ → ms phải chờ. */
function retryAfterMs(value, at) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - at;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export function createGdtClient({
  token, // chuỗi, hoặc hàm trả về token hiện tại (đổi token không mất cache)
  refreshToken = null, // hàm async lấy token mới (login); trả token mới hoặc ''
  fetch = globalThis.fetch,
  now = Date.now,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  maxParallel = 5,
  perWindow = 20,
  windowMs = 11_500, // dư 1,5 giây vì lệnh gọi tới cổng nhanh chậm khác nhau
  timeoutMs = 6000,
  deadlineMs = 30_000,
  cacheMax = 50_000,
}) {
  const cache = new Map(); // mst → { row, until }
  const waiting = [];
  const starts = []; // lúc bắt đầu các lệnh gọi trong cửa sổ hiện tại
  let running = 0;
  let pausedUntil = 0;
  let pauses = 0;
  let failures = 0;
  let rejectedToken = null; // token bị 401; có token khác thì gọi lại ngay
  const currentToken = () => (typeof token === 'function' ? token() : token);

  async function slot(job) {
    if (running >= maxParallel) await new Promise((go) => waiting.push(go));
    else running += 1;
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next)
        next(); // chuyển thẳng chỗ cho người kế tiếp
      else running -= 1;
    }
  }

  /** Tới lượt gọi theo nhịp của cổng → true; phải chờ quá thời hạn → false. */
  async function pace(deadline) {
    for (;;) {
      while (starts.length && now() - starts[0] >= windowMs) starts.shift();
      if (starts.length < perWindow) break;
      const turn = starts[0] + windowMs;
      if (turn > deadline) return false;
      await sleep(turn - now());
    }
    starts.push(now());
    return true;
  }

  function pause(reason, askedMs = 0) {
    const again = now() < pausedUntil; // các lệnh đang bay cùng lúc chỉ tính một lần, trừ khi cổng bảo chờ lâu hơn
    if (again && now() + askedMs <= pausedUntil) return;
    const wait = again ? askedMs : Math.max(askedMs, Math.min(60_000 * 2 ** pauses, HOUR));
    if (!again) pauses += 1;
    failures = 0;
    pausedUntil = now() + wait;
    console.warn(`Cổng thuế: ${reason}, ngừng gọi ${Math.round(wait / 1000)} giây`);
  }

  function resumeIfNewToken() {
    if (rejectedToken === null || rejectedToken === currentToken()) return;
    rejectedToken = null;
    pausedUntil = 0;
    pauses = 0;
  }

  function failed() {
    failures += 1;
    if (failures >= 5) pause('lỗi 5 lần liên tiếp');
    return null;
  }

  /** Một lệnh gọi cho cả lô → Map(mst → dữ liệu), hoặc null khi cổng lỗi. */
  async function call(codes, deadline, refreshed = false) {
    const used = currentToken();
    const search = `mst=in=(${[...new Set([SAMPLE_MST, ...codes])].join(',')})`;
    let res;
    let list;
    try {
      res = await fetch(`${API}?size=${PAGE_SIZE}&search=${encodeURIComponent(search)}`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${used}`,
          Referer: 'https://hoadondientu.gdt.gov.vn/',
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
          'request-id': randomUUID(),
        },
        redirect: 'manual', // không mang token sang địa chỉ khác
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 200) list = (await res.json())?.datas;
    } catch {
      return failed();
    }
    if (res.status === 401) {
      if (used !== currentToken()) return null; // token vừa được thay trong lúc gọi
      if (refreshToken && !refreshed) {
        // Token hết hạn: tự đăng nhập lấy token mới rồi gọi lại lô này ngay, người dùng không thấy gián đoạn.
        let fresh = '';
        try {
          fresh = await refreshToken();
        } catch (error) {
          console.warn(`Không tự lấy được token mới: ${error.message}`);
        }
        if (fresh && fresh !== used) {
          rejectedToken = null;
          pausedUntil = 0;
          pauses = 0;
          // Lần gọi lại cũng phải theo nhịp của cổng và hạn chót, như mọi lệnh khác.
          if (now() > deadline || !(await pace(deadline))) return null;
          return call(codes, deadline, true);
        }
      }
      if (now() >= pausedUntil) rejectedToken = used;
      pause('token hết hạn hoặc sai (401), cần đăng nhập lại');
      return null;
    }
    if (res.status === 403 || res.status === 429) {
      rejectedToken = null; // cổng bắt nghỉ thì đổi token cũng không gọi sớm hơn
      pause(`bị từ chối (${res.status})`, retryAfterMs(res.headers.get('retry-after'), now()));
      return null;
    }
    if (res.status !== 200) return failed();
    const found = new Map(
      (Array.isArray(list) ? list : []).filter((d) => d?.mst).map((d) => [d.mst, d]),
    );
    const asked = new Set([SAMPLE_MST, ...codes]);
    const strange = [...found.keys()].some((mst) => !asked.has(mst));
    if (!found.has(SAMPLE_MST) || strange || list.length >= PAGE_SIZE) {
      pause('kết quả thiếu mã mẫu, có mã lạ hoặc bị cắt, API có thể đã đổi');
      return null;
    }
    failures = 0;
    if (now() >= pausedUntil) pauses = 0; // lệnh bay từ trước khi bị chặn không tính là đã thông
    return found;
  }

  /** Tra một lô, cổng lỗi lẻ thì thử lại một lần → [dòng kết quả]. */
  async function checkBatch(codes, deadline) {
    return slot(async () => {
      const ask = async (list) => {
        for (let tries = 0; tries < 2; tries += 1) {
          if (now() < pausedUntil || now() > deadline || !(await pace(deadline))) return null;
          if (now() < pausedUntil) return null;
          const got = await call(list, deadline);
          if (got) return got;
        }
        return null;
      };
      const found = await ask(codes);
      const missing = found ? codes.filter((mst) => !found.has(mst)) : [];
      const second = missing.length ? await ask(missing) : null;
      for (const [mst, d] of second ?? []) found.set(mst, d);
      const checkedAt = new Date(now()).toISOString();
      return codes.map((mst) => {
        if (!found?.has(mst) && !second) return { mst, result: 'unchecked', checkedAt };
        const row = found.has(mst)
          ? rowFromTaxOffice(mst, toOldShape(found.get(mst)), checkedAt)
          : { mst, result: 'not_found', checkedAt };
        if (row.result !== 'unchecked') {
          cache.delete(mst);
          if (cache.size >= cacheMax) cache.delete(cache.keys().next().value);
          cache.set(mst, { row, until: now() + 24 * HOUR });
        }
        return row;
      });
    });
  }

  return {
    /** → các dòng kết quả, đúng thứ tự codes. */
    async checkAll(codes) {
      resumeIfNewToken();
      const deadline = now() + deadlineMs;
      const rows = new Map();
      const ask = [];
      for (const mst of new Set(codes)) {
        const hit = cache.get(mst);
        if (hit && now() < hit.until) rows.set(mst, hit.row);
        else ask.push(mst);
      }
      const batches = [];
      for (let i = 0; i < ask.length; i += BATCH) batches.push(ask.slice(i, i + BATCH));
      const done = await Promise.all(batches.map((batch) => checkBatch(batch, deadline)));
      for (const row of done.flat()) rows.set(row.mst, row);
      return codes.map((mst) => rows.get(mst));
    },
  };
}
