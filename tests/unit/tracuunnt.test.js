// tracuunnt client unit tests.

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe as group, expect, it, vi } from 'vitest';
import { PNG } from 'pngjs';
import { createJobs } from '@/lib/mst-jobs';
import { readCaptcha } from '@/lib/tracuunnt-captcha';
import { createTracuunntClient, parsePage, PortalPaused, statusCode } from '@/lib/tracuunnt-client';

const MST = '0316118784';
const tr = (cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
const page = (rows, note = '') => `<div id="resultContainer"><table class="ta_border">
<tr><th>STT</th><th>MST</th><th>T&#234;n ng&#432;&#7901;i n&#7897;p thu&#7871;</th>
<th>Địa chỉ trụ sở/địa chỉ kinh doanh</th><th>Cơ quan thuế quản lý</th><th>Trạng thái MST</th></tr>
${rows.map((r, i) => tr([i + 1, ...r])).join('')}</table>${note}</div>`;
const found = (mst, name = 'CÔNG TY A &amp; B', status = 'NNT đang hoạt động') =>
  page([
    [`${mst}-001`, 'CHI NHÁNH', 'Nơi khác', 'Thuế 2', 'NNT ngừng HĐ'],
    [mst, `<div><b>${name}</b></div>`, 'Số 1, Hà Nội', 'Thuế cơ sở 1', status],
  ]);
const EMPTY = page([], 'Không tìm thấy người nộp thuế nào phù hợp.');
const WRONG = page([], 'Vui lòng nhập đúng mã xác nhận!');

beforeEach(() => vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

group('captcha', () => {
  const image = (name) => readFileSync(`tests/fixtures/tracuunnt/${name}.png`);
  it('reads correctly and returns null when unsure', () => {
    expect(['100', '102', '113', '105'].map((n) => readCaptcha(image(n)))).toEqual([
      'wwecg',
      'mmc8g',
      'y5end',
      null,
    ]);
  });
  it('non-PNG, wrong size or blank image -> null', () => {
    const blank = new PNG({ width: 130, height: 50 });
    blank.data.fill(255);
    expect(readCaptcha(PNG.sync.write(blank))).toBeNull();
    expect(readCaptcha(PNG.sync.write(new PNG({ width: 200, height: 100 })))).toBeNull();
    expect(readCaptcha(Buffer.from('not a PNG'))).toBeNull();
  });
});

group('result page', () => {
  it('picks exact requested code, not branch row', () => {
    expect(parsePage(found(MST), MST)).toEqual({
      kind: 'found',
      row: {
        mst: MST,
        result: 'found',
        status: '00',
        name: 'CÔNG TY A & B',
        address: 'Số 1, Hà Nội',
        taxOffice: 'Thuế cơ sở 1',
      },
    });
    expect(parsePage(found('0101248141'), MST).kind).toBe('other');
  });
  it('household business/individual: strips name and address', () => {
    for (const name of [
      'TRƯƠNG VĂN A',
      'NGUYỄN THỊ CÚC',
      'HỘ KINH DOANH CÔNG TY NHỎ',
      'SO VĂN B',
      'CÔNG TY NHỎ (HỘ KINH DOANH NGUYỄN VĂN A)',
      'VĂN PHÒNG PHẨM VĂN A',
      'VIỆN TÓC VĂN A',
    ]) {
      const { row } = parsePage(found(MST, name), MST);
      expect(row.personal, name).toBe(true);
      expect(JSON.stringify(row)).not.toMatch(/VĂN|THỊ|CÔNG TY|Hà Nội/);
    }
    expect(parsePage(found(MST, 'TRƯỜNG MẦM NON A'), MST).row.name).toBe('TRƯỜNG MẦM NON A');
  });
  it('old personal code returning citizen ID: status only, no name/ID leaked', () => {
    const citizen = ['001099000001', 'CÔNG TY NGUYỄN VĂN A', 'Số 1, Hà Nội', 'Thuế cơ sở 1'];
    const html = page([[...citizen, 'NNT đang hoạt động']]);
    expect(parsePage(html, MST)).toEqual({
      kind: 'found',
      row: { mst: MST, result: 'found', status: '00', taxOffice: 'Thuế cơ sở 1', personal: true },
    });
    const two = (a, b) => parsePage(page([a, b].map((t) => [...citizen, t])), MST).row.status;
    expect(two('NNT đang hoạt động', 'NNT đang hoạt động')).toBe('00');
    expect(two('NNT đã chấm dứt hiệu lực MST', 'NNT đang hoạt động')).toBe('');
  });
  it('wrong captcha, empty and unexpected pages', () => {
    expect([WRONG, EMPTY, '<html>maintenance</html>'].map((h) => parsePage(h, MST).kind)).toEqual([
      'captcha',
      'empty',
      'other',
    ]);
  });
  it('status text -> code', () => {
    expect(
      [
        'NNT đang hoạt động',
        'NNT ngừng HĐ nhưng chưa hoàn thành thủ tục chấm dứt hiệu lực MST',
        'NNT không hoạt động tại địa chỉ đã đăng ký',
        'NNT tạm nghỉ kinh doanh có thời hạn',
        'NNT ngừng hoạt động và đã hoàn thành thủ tục chấm dứt hiệu lực MST',
        'NNT không đang hoạt động',
        'New text',
      ].map(statusCode),
    ).toEqual(['00', '03', '06', '05', '01', '', '']);
  });
});

function portal(posts, { image = () => new Response('img') } = {}) {
  const clock = { t: 0 };
  const calls = [];
  const queue = [...posts];
  const fetch = vi.fn(async (url, init) => {
    const post = init.method === 'POST';
    calls.push({ t: clock.t, post });
    if (post) {
      const next = queue.length > 1 ? queue.shift() : queue[0];
      return next instanceof Response ? next.clone() : new Response(next);
    }
    return url.includes('captcha') ? image() : new Response('form');
  });
  const client = createTracuunntClient({
    fetch,
    read: () => 'abcde',
    now: () => clock.t,
    sleep: async (ms) => {
      clock.t += ms;
    },
  });
  return { client, fetch, calls, clock };
}

group('portal requests', () => {
  it('wrong captcha resubmits same session then fetches new image; form posts 2s apart', async () => {
    const { client, calls } = portal([WRONG, WRONG, found(MST)]);
    expect((await client.check(MST)).name).toBe('CÔNG TY A & B');
    const posts = calls.filter((c) => c.post);
    expect(posts).toHaveLength(3);
    posts.slice(1).forEach((c, i) => expect(c.t - posts[i].t).toBeGreaterThanOrEqual(2000));

    const first = calls[0].t;
    expect(calls.every((c) => !c.post || c.t >= first)).toBe(true);
    expect(calls[1].t - calls[0].t).toBeLessThan(100);
  });
  it('one empty response then data -> found; three empties -> not_found', async () => {
    expect((await portal([EMPTY, EMPTY, found(MST)]).client.check(MST)).result).toBe('found');
    expect((await portal([EMPTY]).client.check(MST)).result).toBe('not_found');
  });
  it('captcha always wrong -> unchecked', async () => {
    expect((await portal([WRONG]).client.check(MST)).result).toBe('unchecked');
  });
  it('captcha from different session node is discarded without posting', async () => {
    const clock = { t: 0 };
    let caps = 0;
    const posts = [];
    const fetch = vi.fn(async (url, init) => {
      if (init.method === 'POST') {
        posts.push(init.headers.Cookie);
        return new Response(found(MST));
      }
      if (url.includes('captcha')) {
        caps += 1;
        const cookie =
          caps === 1 ? 'JSESSIONID=abc:nodeB; Path=/' : 'JSESSIONID=new2:nodeB; Path=/';
        return new Response('img', { headers: { 'set-cookie': cookie } });
      }
      return new Response('form', { headers: { 'set-cookie': 'JSESSIONID=open:nodeA; Path=/' } });
    });
    const client = createTracuunntClient({
      fetch,
      read: () => 'abcde',
      now: () => clock.t,
      sleep: async (ms) => {
        clock.t += ms;
      },
    });
    expect((await client.check(MST)).name).toBe('CÔNG TY A & B');
    expect(caps).toBe(2);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain('JSESSIONID=new2:nodeB');
  });
  it('single 429 waits 20s then retries in fresh session', async () => {
    let n = 0;
    const { client, calls, clock } = portal([found(MST)], {
      image: () => (n++ === 0 ? new Response('', { status: 429 }) : new Response('img')),
    });
    await expect(client.check(MST)).rejects.toMatchObject({ waitMs: 20_000, blocked: true });
    clock.t += 20_000;
    expect((await client.check(MST)).name).toBe('CÔNG TY A & B');
    expect(calls.filter((c) => !c.post)).toHaveLength(4);
  });
  it('429 stops immediately and backoff increases', async () => {
    const { client, fetch } = portal([found(MST)], {
      image: () => new Response('', { status: 429 }),
    });
    const wait = () => client.check(MST).catch((e) => e);
    const first = await wait();
    expect(first).toBeInstanceOf(PortalPaused);
    expect(first.waitMs).toBe(20_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect((await wait()).waitMs).toBe(40_000);
  });
  it('isolated 429s >2 min apart do not stack backoff', async () => {
    const { client, clock } = portal([found(MST)], {
      image: () => new Response('', { status: 429 }),
    });
    expect((await client.check(MST).catch((e) => e)).waitMs).toBe(20_000);
    clock.t += 3 * 60_000;
    expect((await client.check(MST).catch((e) => e)).waitMs).toBe(20_000);
  });
  it('maintenance page pauses without reporting not_found', async () => {
    await expect(portal(['<html>maintenance</html>']).client.check(MST)).rejects.toThrow(
      PortalPaused,
    );
  });
});

group('job queue', () => {
  function setup(check, options) {
    const clock = { t: 0 };
    const jobs = createJobs({
      check,
      now: () => clock.t,
      sleep: async (ms) => {
        clock.t += ms;
        await new Promise((r) => setImmediate(r));
      },
      ...options,
    });
    const done = (id) => vi.waitFor(() => expect(jobs.view(id).pending).toBe(0));
    return { jobs, clock, done };
  }
  const ok = async (mst) => ({ mst, result: 'found', status: '00', checkedAt: 'x' });

  it('returns pending rows first then all results in input order; later hits cache', async () => {
    const check = vi.fn(ok);
    const { jobs, done } = setup(check);
    const first = jobs.add(['a', 'b', 'c']);
    expect(first.rows.map((r) => r.mst)).toEqual(['a', 'b', 'c']);
    expect(first.pending).toBe(3);
    await done(first.job);
    expect(jobs.view(first.job).rows.every((r) => r.result === 'found')).toBe(true);
    expect(jobs.add(['b', 'a']).pending).toBe(0);
    expect(check).toHaveBeenCalledTimes(3);
  });
  it('one code at a time, two lists alternate', async () => {
    const order = [];
    let running = 0;
    const { jobs, done } = setup(async (mst) => {
      running += 1;
      expect(running).toBe(1);
      order.push(mst);
      await new Promise((r) => setImmediate(r));
      running -= 1;
      return ok(mst);
    });
    const long = jobs.add(['a1', 'a2', 'a3', 'a4']);
    await done(jobs.add(['b1']).job);
    await done(long.job);
    expect(order.indexOf('b1')).toBeLessThan(3);
    expect(order).toHaveLength(5);
  });
  it('blocked portal keeps code pending, reports resumeAt and resumes', async () => {
    let blocked = true;
    let release;
    const clockStop = new Promise((r) => (release = r));
    const jobs = createJobs({
      now: () => (blocked ? 0 : 300_000),
      sleep: () => clockStop,
      check: async (mst) => {
        if (blocked) throw new PortalPaused('429', 300_000, { blocked: true });
        return ok(mst);
      },
    });
    const { job } = jobs.add(['a']);
    await vi.waitFor(() => expect(jobs.view(job).resumeAt).toBe('1970-01-01T00:05:00.000Z'));
    expect(jobs.view(job).pending).toBe(1);
    blocked = false;
    release();
    await vi.waitFor(() => expect(jobs.view(job).pending).toBe(0));
  });
  it('one persistent failure still lets other codes finish; failed code becomes unchecked', async () => {
    const check = vi.fn(async (mst) => {
      if (mst === 'hong') throw new PortalPaused('repeated errors', 300_000);
      return ok(mst);
    });
    const { jobs, done } = setup(check);
    const { job } = jobs.add(['hong', 'a', 'b']);
    await done(job);
    expect(jobs.view(job).rows.map((r) => r.result)).toEqual(['unchecked', 'found', 'found']);
    expect(check.mock.calls.filter(([m]) => m === 'hong')).toHaveLength(3);
  });
  it('full queue returns null; unknown job id not visible', () => {
    const { jobs } = setup(() => new Promise(() => {}), { maxWaiting: 2 });
    expect(jobs.add(['a', 'b'])).not.toBeNull();
    expect(jobs.add(['c', 'd'])).toBeNull();
    expect(jobs.view('khong-co')).toBeNull();
  });
  it('abandoned job after 10 min drops pending codes', () => {
    const { jobs, clock } = setup(() => new Promise(() => {}), { maxWaiting: 3 });
    const { job } = jobs.add(['a', 'b', 'c']);
    clock.t = 11 * 60_000;
    expect(jobs.add(['d', 'e', 'f'])).not.toBeNull();

    expect(jobs.view(job).rows.map((r) => r.result)).toEqual(['pending', 'unchecked', 'unchecked']);
  });
});
