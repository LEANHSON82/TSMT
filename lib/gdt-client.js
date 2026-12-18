// Client for the GDT e-invoice tax-status API (token, batching, cache, rate limits).

import { randomUUID } from 'node:crypto';
import { rowFromTaxOffice } from './tax-status.js';

const API = 'https://hoadondientu.gdt.gov.vn/api/category/dsdkts';
const SAMPLE_MST = '0101248141';
const BATCH = 100;
const PAGE_SIZE = 200;
const HOUR = 60 * 60 * 1000;

const ORGANIZATION_TYPES = ['0100', '0110'];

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

function retryAfterMs(value, at) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - at;
  return Number.isFinite(ms) ? Math.max(0, ms) : 0;
}

export function createGdtClient({
  token,
  refreshToken = null,
  fetch = globalThis.fetch,
  now = Date.now,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  maxParallel = 5,
  perWindow = 20,
  windowMs = 11_500,
  timeoutMs = 6000,
  deadlineMs = 30_000,
  cacheMax = 50_000,
}) {
  const cache = new Map();
  const waiting = [];
  const starts = [];
  let running = 0;
  let pausedUntil = 0;
  let pauses = 0;
  let failures = 0;
  let rejectedToken = null;
  const currentToken = () => (typeof token === 'function' ? token() : token);

  async function slot(job) {
    if (running >= maxParallel) await new Promise((go) => waiting.push(go));
    else running += 1;
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  }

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
    const again = now() < pausedUntil;
    if (again && now() + askedMs <= pausedUntil) return;
    const wait = again ? askedMs : Math.max(askedMs, Math.min(60_000 * 2 ** pauses, HOUR));
    if (!again) pauses += 1;
    failures = 0;
    pausedUntil = now() + wait;
    console.warn(`Tax portal: ${reason}; pausing for ${Math.round(wait / 1000)}s`);
  }

  function resumeIfNewToken() {
    if (rejectedToken === null || rejectedToken === currentToken()) return;
    rejectedToken = null;
    pausedUntil = 0;
    pauses = 0;
  }

  function failed() {
    failures += 1;
    if (failures >= 5) pause('5 consecutive failures');
    return null;
  }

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
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 200) list = (await res.json())?.datas;
    } catch {
      return failed();
    }
    if (res.status === 401) {
      if (used !== currentToken()) return null;
      if (refreshToken && !refreshed) {
        let fresh = '';
        try {
          fresh = await refreshToken();
        } catch (error) {
          console.warn(`Could not refresh token: ${error.message}`);
        }
        if (fresh && fresh !== used) {
          rejectedToken = null;
          pausedUntil = 0;
          pauses = 0;

          if (now() > deadline || !(await pace(deadline))) return null;
          return call(codes, deadline, true);
        }
      }
      if (now() >= pausedUntil) rejectedToken = used;
      pause('expired or invalid token (401), login required');
      return null;
    }
    if (res.status === 403 || res.status === 429) {
      rejectedToken = null;
      pause(`rejected (${res.status})`, retryAfterMs(res.headers.get('retry-after'), now()));
      return null;
    }
    if (res.status !== 200) return failed();
    const found = new Map(
      (Array.isArray(list) ? list : []).filter((d) => d?.mst).map((d) => [d.mst, d]),
    );
    const asked = new Set([SAMPLE_MST, ...codes]);
    const strange = [...found.keys()].some((mst) => !asked.has(mst));
    if (!found.has(SAMPLE_MST) || strange || list.length >= PAGE_SIZE) {
      pause('missing sample code, unexpected code or truncated response; API may have changed');
      return null;
    }
    failures = 0;
    if (now() >= pausedUntil) pauses = 0;
    return found;
  }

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
