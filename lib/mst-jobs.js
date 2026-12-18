// Hàng đợi tra MST chạy nền cho nguồn chậm: một mã mỗi lúc trên toàn máy chủ, các danh sách thay phiên nhau.
// Nằm trong bộ nhớ: khởi động lại máy chủ thì danh sách đang chạy và cache mất.
import { randomUUID } from 'node:crypto';
import { PortalPaused } from './tracuunnt-client.js';

const HOUR = 60 * 60 * 1000;
const MAX_STRIKES = 3; // một mã làm cổng lỗi 3 lần → «Chưa kiểm tra được», không giữ cả hàng đợi

export function createJobs({
  check,
  now = Date.now,
  sleep = (ms) => new Promise((done) => setTimeout(done, ms)),
  maxWaiting = 400,
  abandonMs = 10 * 60_000,
  keepMs = 2 * HOUR,
  cacheMax = 50_000,
}) {
  const jobs = new Map(); // id → { rows: Map(mst → row), waiting: [mst], busy: số mã đang tra, strikes: Map(mst → số lần lỗi), seenAt }
  const cache = new Map(); // mst → { row, until }
  let running = false;
  let pausedUntil = 0;
  let pace = 20_000; // thời gian trung bình mỗi mã, đo dần

  const cached = (mst) => {
    const hit = cache.get(mst);
    return hit && now() < hit.until ? hit.row : null;
  };

  function sweep() {
    for (const [id, job] of jobs) {
      const idle = now() - job.seenAt;
      // Người dùng đóng trang: thôi tra tiếp; kết quả đã có giữ thêm một lúc.
      if (idle > abandonMs && job.waiting.length) {
        const checkedAt = new Date(now()).toISOString();
        for (const mst of job.waiting) job.rows.set(mst, { mst, result: 'unchecked', checkedAt });
        job.waiting = [];
      }
      if (idle > keepMs) jobs.delete(id);
    }
  }

  /** Danh sách kế tiếp còn việc, xoay vòng để danh sách ngắn không phải chờ danh sách 200 mã. */
  function nextJob() {
    for (const [id, job] of jobs)
      if (job.waiting.length) {
        jobs.delete(id);
        jobs.set(id, job);
        return job;
      }
    return null;
  }

  async function work() {
    for (;;) {
      sweep();
      if (![...jobs.values()].some((j) => j.waiting.length)) {
        running = false; // cùng nhịp với lần kiểm tra: danh sách thêm ngay sau đó sẽ tự chạy lại
        return;
      }
      if (now() < pausedUntil) {
        await sleep(Math.min(pausedUntil - now(), 60_000));
        continue;
      }
      const job = nextJob();
      const mst = job.waiting.shift();
      job.busy += 1;
      try {
        const row = cached(mst) ?? (await lookup(job, mst));
        if (row) job.rows.set(mst, row);
      } finally {
        job.busy -= 1;
      }
    }
  }

  /** → dòng kết quả, hoặc null khi mã được trả lại hàng đợi. */
  async function lookup(job, mst) {
    const started = now();
    let row;
    try {
      row = await check(mst);
      pace = pace * 0.8 + (now() - started) * 0.2;
    } catch (error) {
      if (error instanceof PortalPaused) {
        pausedUntil = Math.max(pausedUntil, now() + error.waitMs);
        console.warn(`${error.message}, nghỉ ${Math.round(error.waitMs / 1000)} giây`);
        if (error.blocked) {
          job.waiting.unshift(mst);
          return null;
        }
        const strikes = (job.strikes.get(mst) ?? 0) + 1;
        job.strikes.set(mst, strikes);
        if (strikes < MAX_STRIKES) {
          job.waiting.push(mst); // tra mã khác trước
          return null;
        }
      } else console.error('Tra MST lỗi:', error);
      row = { mst, result: 'unchecked', checkedAt: new Date(now()).toISOString() };
    }
    if (row.result !== 'unchecked') {
      cache.delete(mst);
      if (cache.size >= cacheMax) cache.delete(cache.keys().next().value);
      cache.set(mst, { row, until: now() + 24 * HOUR });
    }
    return row;
  }

  function run() {
    if (running) return;
    running = true;
    void work();
  }

  const waitingTotal = () => [...jobs.values()].reduce((n, j) => n + j.waiting.length, 0);

  function view(id) {
    const job = jobs.get(id);
    if (!job) return null;
    job.seenAt = now();
    const pending = job.waiting.length + job.busy;
    const resumeAt = now() < pausedUntil ? new Date(pausedUntil).toISOString() : null;
    // Các danh sách thay phiên: mỗi danh sách khác chiếm nhiều nhất bằng số mã còn lại của danh sách này.
    const ahead = [...jobs.values()].reduce(
      (n, j) => n + Math.min(j.waiting.length + j.busy, pending),
      0,
    );
    return {
      job: id,
      rows: [...job.rows.values()],
      pending,
      etaSeconds: pending ? Math.ceil((ahead * pace + Math.max(0, pausedUntil - now())) / 1000) : 0,
      resumeAt: pending ? resumeAt : null,
    };
  }

  return {
    view,
    /** → view, hoặc null khi hàng đợi đầy. */
    add(codes) {
      sweep();
      const rows = new Map(
        codes.map((mst) => [mst, cached(mst) ?? { mst, result: 'pending', checkedAt: null }]),
      );
      const waiting = [...rows.values()].filter((r) => r.result === 'pending').map((r) => r.mst);
      if (waitingTotal() + waiting.length > maxWaiting) return null;
      const id = randomUUID();
      jobs.set(id, { rows, waiting, busy: 0, strikes: new Map(), seenAt: now() });
      run();
      return view(id);
    },
  };
}
