// Client for tracuunnt.gdt.gov.vn with captcha handling and throttling.

import { plain, STATUS_CODES } from './tax-status.js';
import { readCaptcha } from './tracuunnt-captcha.js';

const BASE = 'https://tracuunnt.gdt.gov.vn/tcnnt/';
const PAGE = `${BASE}mstdn.jsp`;
const EMPTY_TO_CONFIRM = 3;
const MAX_PAUSE = 5 * 60_000;

export function nodeOf(sessionId) {
  const s = String(sessionId ?? '');
  return s.includes(':') ? s.slice(s.lastIndexOf(':') + 1) : '';
}

export class PortalPaused extends Error {
  constructor(message, waitMs, { blocked = false } = {}) {
    super(message);
    this.waitMs = waitMs;
    this.blocked = blocked;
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

const ORGANIZATION =
  /^(công ty|cong ty|cty|tổng công ty|tập đoàn|ngân hàng|doanh nghiệp|dntn|hợp tác xã|htx|liên hiệp|quỹ|chi nhánh|cn công ty|văn phòng|trường|bệnh viện|trung tâm|viện|hội|liên đoàn|ủy ban|uỷ ban|ubnd|sở|cục|ban quản lý|bảo hiểm|nhà máy|xí nghiệp)(?=[\s-])/;
const PERSONAL = /hộ kinh doanh|\bhkd\b|^văn phòng phẩm|^viện (tóc|nail|spa|thẩm mỹ)/;
const isOrganization = (name) => {
  const s = name.normalize('NFC').toLowerCase().trim();
  return ORGANIZATION.test(s) && !PERSONAL.test(s);
};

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
    if (Object.values(at).some((i) => i < 0)) return { kind: 'other' };
    const exact = body.find((cells) => cells[at.mst] === mst);
    const citizen = !exact && body.every((cells) => /^\d{12}$/.test(cells[at.mst]));
    const r = exact ?? (citizen ? body[0] : null);
    if (!r) return { kind: 'other' };
    const mixed = citizen && new Set(body.map((cells) => statusCode(cells[at.status]))).size > 1;
    const status = mixed ? '' : statusCode(r[at.status]);
    if (!status && !mixed) console.warn('tracuunnt: unknown status:', JSON.stringify(r[at.status]));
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

  postGapMs = 2000,

  captchaDelayMs = 1500,

  imageGapMs = 250,

  cooldownMs = 20_000,

  retries = 1,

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
      if (post) nextPost = now() + postGapMs;
      else lastGetAt = now();
      if (image) nextImage = now() + imageGapMs;
    }
    if (res.status === 429 || res.status === 403) {
      const asked = Number(res.headers.get('retry-after')) * 1000 || 0;

      if (now() - lastBlockAt > 2 * 60_000) blocks = 0;
      blocks += 1;
      lastBlockAt = now();
      reset();
      const waitMs = Math.max(asked, Math.min(cooldownMs * 2 ** (blocks - 1), MAX_PAUSE));
      throw new PortalPaused(`tracuunnt returned ${res.status}`, waitMs, { blocked: true });
    }
    return null;
  }

  function reset() {
    cookies = new Map();
    opened = false;
  }

  async function check(mst) {
    let empty = 0;
    let broken = 0;
    let posts = 0;
    const fail = () => {
      broken += 1;
      if (broken >= 4) {
        reset();
        throw new PortalPaused('tracuunnt repeated errors', MAX_PAUSE);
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

      const nodeAfter = nodeOf(cookies.get('JSESSIONID'));
      if (nodeBefore && nodeAfter && nodeBefore !== nodeAfter) continue;
      const captcha = read(image);
      if (!captcha) continue;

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
        break;
      }
    }
    return { mst, result: 'unchecked', checkedAt: new Date(now()).toISOString() };
  }

  return { check };
}
