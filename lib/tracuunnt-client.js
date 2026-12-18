// Tra MST trên tracuunnt.gdt.gov.vn (Cục Thuế). CHỈ dùng ở máy chủ. Đo thật 16/12/2026:
//   - Cổng giới hạn theo IP: dưới ~1,5 giây một lần gửi form là 429; lấy hình captcha nhiều lần thật nhanh
//     cũng dễ bị chặn. Lấy hình captcha thì rẻ hơn gửi form → giãn cách lần gửi form, hình nào không đọc chắc
//     thì lấy hình khác, nhưng vẫn nghỉ ngắn giữa các hình.
//   - Gửi form ngay sau khi lấy hình cũng bị 429 → chờ ít nhất 1,5 giây sau hình mới gửi.
//   - 429 thường chỉ kéo vài giây, nhưng gọi lại ngay khi vẫn đang bị chặn thì bị kéo dài thêm. Nghỉ 20 giây
//     rồi tăng dần (40 giây, …, tối đa 5 phút), gọi tiếp từ phiên mới; chạy xong một mã thì đếm lại từ đầu.
//   - Cổng chia từng lệnh gọi qua nhiều node WebSphere sau load balancer. Node nằm ở hậu tố
//     JSESSIONID sau dấu ":". Ảnh captcha chỉ đúng trên node đã vẽ ảnh: nếu node trước và sau khi
//     lấy ảnh khác nhau thì bỏ ảnh đó lấy ảnh khác (cách của dự án Odoo cũ), không gửi form.
//     Gửi lại đúng phiên đã vẽ hình một lần nữa; sai thì lấy hình khác.
//   - Thỉnh thoảng trả bảng trống cho mã có thật → chỉ kết luận «không tồn tại» sau 3 lần đều trống.
//   - Đo 16/12 với bản tối ưu này: 6 mã có thật + 1 mã không tồn tại mất 89,8 giây (~12,8 giây/mã), mã có thật
//     nhanh nhất 1,8–2,4 giây, mã không tồn tại 10–18 giây. Chạy nhiều liên tiếp thì cổng càng hay trả «sai mã»/429. Dù captcha đúng
//     100% thì 200 mã cũng không dưới ~7 phút (mỗi mã một lần gửi, cách nhau 2 giây) → không đạt 15 giây.
import { plain, STATUS_CODES } from './tax-status.js';
import { readCaptcha } from './tracuunnt-captcha.js';

const BASE = 'https://tracuunnt.gdt.gov.vn/tcnnt/';
const PAGE = `${BASE}mstdn.jsp`;
const EMPTY_TO_CONFIRM = 3;
const MAX_PAUSE = 5 * 60_000;

/** Node WebSphere nằm sau dấu ":" cuối của JSESSIONID. */
export function nodeOf(sessionId) {
  const s = String(sessionId ?? '');
  return s.includes(':') ? s.slice(s.lastIndexOf(':') + 1) : '';
}

/** Cổng chặn hoặc hỏng: ngừng cả hàng đợi `waitMs` rồi mới gọi lại. */
export class PortalPaused extends Error {
  constructor(message, waitMs, { blocked = false } = {}) {
    super(message);
    this.waitMs = waitMs;
    this.blocked = blocked; // 429/403: lỗi do lượt gọi, không phải do mã đang tra
  }
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => {
    const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
    if (code) return code <= 0x10ffff ? String.fromCodePoint(code) : '';
    return ENTITIES[name?.toLowerCase()] ?? all;
  });
const textOf = (html) =>
  decode(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

/** Chữ tình trạng của cổng → mã trong bảng giao việc; chữ lạ → '' (giao diện ghi «Chưa xác định»). */
export function statusCode(text) {
  const s = plain(text);
  const has = (...words) => words.some((w) => s.includes(w));
  if (has('khong hoat dong tai dia chi')) return STATUS_CODES.moved;
  if (has('tam nghi', 'tam ngung')) return STATUS_CODES.suspended;
  if (has('chua hoan thanh', 'chua cham dut')) return STATUS_CODES.stopped;
  if (has('cham dut hieu luc', 'dong mst', 'dong ma so thue')) return STATUS_CODES.closed;
  if (s === 'nnt dang hoat dong' || s.startsWith('nnt dang hoat dong ')) return STATUS_CODES.active;
  return '';
}

// Cổng không nói loại hình. Chỉ hiện tên và địa chỉ khi tên BẮT ĐẦU bằng chữ chỉ tổ chức; còn lại coi như hộ kinh
// doanh, cá nhân. So có dấu: bỏ dấu thì «Trương Văn A» thành «Trường…».
const ORGANIZATION =
  /^(công ty|cong ty|cty|tổng công ty|tập đoàn|ngân hàng|doanh nghiệp|dntn|hợp tác xã|htx|liên hiệp|quỹ|chi nhánh|cn công ty|văn phòng|trường|bệnh viện|trung tâm|viện|hội|liên đoàn|ủy ban|uỷ ban|ubnd|sở|cục|ban quản lý|bảo hiểm|nhà máy|xí nghiệp)(?=[\s-])/;
const PERSONAL = /hộ kinh doanh|\bhkd\b|^văn phòng phẩm|^viện (tóc|nail|spa|thẩm mỹ)/;
const isOrganization = (name) => {
  const s = name.normalize('NFC').toLowerCase().trim();
  return ORGANIZATION.test(s) && !PERSONAL.test(s);
};

/**
 * Trang kết quả → { kind: 'captcha' | 'empty' | 'found' | 'other', row? }.
 * Cổng trả cả chi nhánh: chỉ nhận dòng đúng mã đã hỏi. Riêng cá nhân, hộ kinh doanh: hỏi mã 10 số cũ thì cổng trả
 * một hay nhiều dòng mang số căn cước 12 chữ số → chỉ lấy tình trạng, không đưa tên, địa chỉ, số căn cước ra ngoài.
 * Các dòng đó khác tình trạng nhau → để trống («Chưa xác định»), không đoán.
 */
export function parsePage(html, mst) {
  const start = html.indexOf('id="resultContainer"');
  const table = start < 0 ? null : /<table[\s\S]*?<\/table>/i.exec(html.slice(start));
  const rows = (table?.[0].match(/<tr[\s\S]*?<\/tr>/gi) ?? []).map((tr) =>
    (tr.match(/<t[dh][\s\S]*?<\/t[dh]>/gi) ?? []).map(textOf),
  );
  const head = (rows[0] ?? []).map(plain);
  const col = (...words) => head.findIndex((h) => words.some((w) => h.includes(w)));
  const at = {
    status: col('trang thai', 'ghi chu'),
    office: col('co quan thue'),
    name: col('ten nguoi nop thue'),
    address: col('dia chi'),
    mst: head.findIndex((h) => h === 'mst' || h === 'ma so thue'),
  };
  const body = rows.slice(1).filter((r) => /^(\d{10}(-\d{3})?|\d{12})$/.test(r[at.mst] ?? ''));
  if (body.length) {
    if (Object.values(at).some((i) => i < 0)) return { kind: 'other' }; // cổng đổi cột
    const exact = body.find((cells) => cells[at.mst] === mst);
    const citizen = !exact && body.every((cells) => /^\d{12}$/.test(cells[at.mst]));
    const r = exact ?? (citizen ? body[0] : null);
    if (!r) return { kind: 'other' };
    const mixed = citizen && new Set(body.map((cells) => statusCode(cells[at.status]))).size > 1;
    const status = mixed ? '' : statusCode(r[at.status]);
    if (!status && !mixed) console.warn('tracuunnt: tình trạng lạ:', JSON.stringify(r[at.status]));
    const name = r[at.name];
    const row = { mst, result: 'found', status, taxOffice: r[at.office] };
    return {
      kind: 'found',
      row:
        exact && isOrganization(name)
          ? { ...row, name, address: r[at.address] }
          : { ...row, personal: true },
    };
  }
  const text = plain(textOf(html.replace(/<script[\s\S]*?<\/script>/gi, ' ')));
  if (text.includes('nhap dung ma xac nhan')) return { kind: 'captcha' };
  if (text.includes('khong tim thay')) return { kind: 'empty' };
  return { kind: 'other' };
}

export function createTracuunntClient({
  fetch = globalThis.fetch,
  now = Date.now,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  read = readCaptcha,
  // Cổng đếm lượt theo IP. Đo 16/12: 1,5 giây thì thỉnh thoảng vẫn 429, dưới 1,2 giây thì 429 liên tục.
  postGapMs = 2000,
  // Gửi form ngay sau khi lấy hình captcha (người thật không đọc kịp) cũng bị 429 → chờ ít nhất 1,5 giây.
  captchaDelayMs = 1500,
  // Lấy hình captcha liên tiếp quá nhanh cũng dễ bị cổng chặn → nghỉ ngắn giữa các hình.
  imageGapMs = 250,
  // 429 đầu tiên: nghỉ 20 giây (chờ hàng đợi gọi lại). Vẫn bị thì tăng gấp đôi, tối đa 5 phút.
  cooldownMs = 20_000,
  // Gửi lại cùng mã captcha khi cổng nói sai (cổng chia máy chủ). Đo: có lần sai 1–2 lần rồi đúng.
  retries = 1,
  // Hình captcha gần như miễn phí (không bị đếm lượt) nên cho phép nhiều hình; số lần gửi form mới là thứ đắt.
  maxImages = 80,
  maxPosts = 24,
} = {}) {
  let cookies = new Map();
  let opened = false;
  let nextPost = 0;
  let nextImage = 0;
  let lastGetAt = -Infinity;
  let blocks = 0;
  let lastBlockAt = -Infinity;

  const cookieHeader = () => [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');

  async function raw(url, init = {}, post = false) {
    const image = url.includes('captcha');
    if (post) {
      const wait = Math.max(nextPost, lastGetAt + captchaDelayMs) - now();
      if (wait > 0) await sleep(wait);
    } else if (image) {
      const wait = nextImage - now();
      if (wait > 0) await sleep(wait);
    }
    let res;
    try {
      res = await fetch(url, {
        ...init,
        headers: {
          // Giống trình duyệt thật: cổng/WAF trả captcha dễ qua hơn hẳn khi thiếu Origin, Accept, UA.
          'User-Agent':
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
          Referer: PAGE,
          Origin: 'https://tracuunnt.gdt.gov.vn',
          ...(cookies.size && { Cookie: cookieHeader() }),
          ...init.headers,
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 200) {
        const body = Buffer.from(await res.arrayBuffer());
        for (const line of res.headers.getSetCookie()) {
          const [, name, value] = /^([^=;]+)=([^;]*)/.exec(line) ?? [];
          if (name && name !== 'SCOUTER') cookies.set(name.trim(), value);
        }
        return body;
      }
    } catch {
      return null;
    } finally {
      // Cổng đếm lượt theo IP, chỉ tính lần gửi form; lấy hình captcha không bị đếm.
      if (post) nextPost = now() + postGapMs;
      else lastGetAt = now();
      if (image) nextImage = now() + imageGapMs;
    }
    if (res.status === 429 || res.status === 403) {
      const asked = Number(res.headers.get('retry-after')) * 1000 || 0;
      // Đã lâu không bị chặn thì đếm lại từ đầu: một lần 429 lẻ không làm phạt cả buổi.
      if (now() - lastBlockAt > 2 * 60_000) blocks = 0;
      blocks += 1;
      lastBlockAt = now();
      reset(); // sang phiên mới sau khi cổng mở lại
      const waitMs = Math.max(asked, Math.min(cooldownMs * 2 ** (blocks - 1), MAX_PAUSE));
      throw new PortalPaused(`tracuunnt trả ${res.status}`, waitMs, { blocked: true });
    }
    return null;
  }

  function reset() {
    cookies = new Map();
    opened = false;
  }

  /** → dòng kết quả. Ném PortalPaused khi cổng chặn hoặc lỗi liên tiếp: mã đó để tra lại sau. */
  async function check(mst) {
    let empty = 0;
    let broken = 0;
    let posts = 0;
    const fail = () => {
      broken += 1;
      if (broken >= 4) {
        reset();
        throw new PortalPaused('tracuunnt lỗi liên tiếp', MAX_PAUSE);
      }
    };
    for (let i = 0; i < maxImages; i += 1) {
      if (posts >= maxPosts) break;
      if (!opened) {
        if (!(await raw(PAGE))) {
          fail();
          continue;
        }
        opened = true;
      }
      const nodeBefore = nodeOf(cookies.get('JSESSIONID'));
      const image = await raw(`${BASE}captcha.png?uid=`);
      if (!image) {
        fail();
        continue;
      }
      // Ảnh vẽ trên node khác node đang giữ phiên thì bỏ, lấy ảnh khác (không tốn lượt gửi form).
      const nodeAfter = nodeOf(cookies.get('JSESSIONID'));
      if (nodeBefore && nodeAfter && nodeBefore !== nodeAfter) continue;
      const captcha = read(image);
      if (!captcha) continue; // đọc không chắc: lấy hình khác, không đoán
      // Gửi bằng đúng phiên đã vẽ hình (cổng chia nhiều máy chủ, phiên phải khớp máy đã vẽ).
      const session = new Map(cookies);
      for (let attempt = 0; attempt <= retries; attempt += 1) {
        posts += 1;
        cookies = new Map(session);
        const body = new URLSearchParams({ cm: 'cm', mst, fullname: '', address: '', cmt: '' });
        body.set('captcha', captcha);
        const html = await raw(PAGE, { method: 'POST', body }, true);
        if (!html) {
          fail();
          break;
        }
        const page = parsePage(html.toString('utf8'), mst);
        if (page.kind === 'other') {
          fail();
          break;
        }
        broken = 0;
        if (page.kind === 'captcha') {
          // POST rơi sang node khác thì mã không có cơ hội đúng; lấy ảnh mới ở node hiện tại.
          const submitNode = nodeOf(session.get('JSESSIONID'));
          const nowNode = nodeOf(cookies.get('JSESSIONID'));
          if (submitNode && nowNode && submitNode !== nowNode) break;
          continue;
        }
        blocks = 0;
        const checkedAt = new Date(now()).toISOString();
        if (page.kind === 'found') return { ...page.row, checkedAt };
        empty += 1;
        if (empty >= EMPTY_TO_CONFIRM) return { mst, result: 'not_found', checkedAt };
        break; // đã qua captcha: câu trả lời trống là thật, không gửi lại mã đó
      }
    }
    return { mst, result: 'unchecked', checkedAt: new Date(now()).toISOString() };
  }

  return { check };
}
