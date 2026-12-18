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
  it('đọc đúng, không chắc thì null', () => {
    expect(['100', '102', '113', '105'].map((n) => readCaptcha(image(n)))).toEqual([
      'wwecg',
      'mmc8g',
      'y5end',
      null,
    ]);
  });
  it('không phải PNG, sai cỡ, hình trống → null', () => {
    const blank = new PNG({ width: 130, height: 50 });
    blank.data.fill(255);
    expect(readCaptcha(PNG.sync.write(blank))).toBeNull();
    expect(readCaptcha(PNG.sync.write(new PNG({ width: 200, height: 100 })))).toBeNull();
    expect(readCaptcha(Buffer.from('not a PNG'))).toBeNull();
  });
});

group('trang kết quả', () => {
  it('lấy đúng dòng của mã đã hỏi, không lấy chi nhánh', () => {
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
  it('hộ kinh doanh, cá nhân: không mang theo tên và địa chỉ', () => {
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
  it('mã cũ của cá nhân, cổng trả số căn cước: chỉ lấy tình trạng, không lộ tên và số căn cước', () => {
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
  it('sai captcha, trống, trang lạ', () => {
    expect([WRONG, EMPTY, '<html>bảo trì</html>'].map((h) => parsePage(h, MST).kind)).toEqual([
      'captcha',
      'empty',
      'other',
    ]);
  });
  it('chữ tình trạng → mã', () => {
    expect(
      [
        'NNT đang hoạt động',
        'NNT ngừng HĐ nhưng chưa hoàn thành thủ tục chấm dứt hiệu lực MST',
        'NNT không hoạt động tại địa chỉ đã đăng ký',
        'NNT tạm nghỉ kinh doanh có thời hạn',
        'NNT ngừng hoạt động và đã hoàn thành thủ tục chấm dứt hiệu lực MST',
        'NNT không đang hoạt động',
        'Chữ mới',
      ].map(statusCode),
    ).toEqual(['00', '03', '06', '05', '01', '', '']);
  });
});

/** posts: trang trả cho từng lần gửi form, hết thì lặp trang cuối. */
function portal(posts, { image = () => new Response('img') } = {}) {
  const clock = { t: 0 };
  const calls = []; // { t, post }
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

group('gọi cổng', () => {
  it('sai captcha thì gửi lại đúng phiên, rồi lấy hình khác; chỉ lần gửi form cách nhau 2 giây', async () => {
    const { client, calls } = portal([WRONG, WRONG, found(MST)]);
    expect((await client.check(MST)).name).toBe('CÔNG TY A & B');
    const posts = calls.filter((c) => c.post);
    expect(posts).toHaveLength(3); // gửi, gửi lại, gửi sau khi lấy hình mới
    posts.slice(1).forEach((c, i) => expect(c.t - posts[i].t).toBeGreaterThanOrEqual(2000));
    // Hình captcha lấy liền nhau: đọc không chắc thì lấy hình khác ngay, không chờ.
    const first = calls[0].t;
    expect(calls.every((c) => !c.post || c.t >= first)).toBe(true);
    expect(calls[1].t - calls[0].t).toBeLessThan(100);
  });
  it('trống một lần rồi có dữ liệu → có dữ liệu; trống ba lần → không tồn tại', async () => {
    expect((await portal([EMPTY, EMPTY, found(MST)]).client.check(MST)).result).toBe('found');
    expect((await portal([EMPTY]).client.check(MST)).result).toBe('not_found');
  });
  it('captcha sai mãi → chưa kiểm tra được', async () => {
    expect((await portal([WRONG]).client.check(MST)).result).toBe('unchecked');
  });
  it('ảnh captcha lấy qua node khác node giữ phiên thì bỏ, lấy ảnh khác không gửi form', async () => {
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
    expect(caps).toBe(2); // ảnh đầu đổi node A→B bị bỏ; ảnh sau B→B được dùng
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain('JSESSIONID=new2:nodeB');
  });
  it('429 một lần → nghỉ 20 giây rồi tra lại từ phiên mới, xong việc', async () => {
    let n = 0;
    const { client, calls, clock } = portal([found(MST)], {
      image: () => (n++ === 0 ? new Response('', { status: 429 }) : new Response('img')),
    });
    await expect(client.check(MST)).rejects.toMatchObject({ waitMs: 20_000, blocked: true });
    clock.t += 20_000;
    expect((await client.check(MST)).name).toBe('CÔNG TY A & B');
    expect(calls.filter((c) => !c.post)).toHaveLength(4); // trang, hình 429, mở lại, hình mới
  });
  it('429 → dừng ngay, nghỉ ngắn rồi tăng dần, lần sau lâu hơn', async () => {
    const { client, fetch } = portal([found(MST)], {
      image: () => new Response('', { status: 429 }),
    });
    const wait = () => client.check(MST).catch((e) => e);
    const first = await wait();
    expect(first).toBeInstanceOf(PortalPaused);
    expect(first.waitMs).toBe(20_000);
    expect(fetch).toHaveBeenCalledTimes(2); // trang + lấy hình
    expect((await wait()).waitMs).toBe(40_000);
  });
  it('429 lẻ cách nhau hơn 2 phút thì không cộng dồn lâu hơn', async () => {
    const { client, clock } = portal([found(MST)], {
      image: () => new Response('', { status: 429 }),
    });
    expect((await client.check(MST).catch((e) => e)).waitMs).toBe(20_000);
    clock.t += 3 * 60_000;
    expect((await client.check(MST).catch((e) => e)).waitMs).toBe(20_000);
  });
  it('cổng bảo trì → tạm dừng, không báo «không tồn tại»', async () => {
    await expect(portal(['<html>bảo trì</html>']).client.check(MST)).rejects.toThrow(PortalPaused);
  });
});

group('hàng đợi', () => {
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

  it('trả ngay các dòng chờ, rồi đủ kết quả theo thứ tự nhập; lần sau lấy từ cache', async () => {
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
  it('một mã mỗi lúc, hai danh sách thay phiên', async () => {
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
  it('cổng chặn: giữ mã đó, báo giờ tra lại, tự tra tiếp', async () => {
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
  it('một mã làm cổng lỗi mãi: các mã khác vẫn xong, mã đó thành «chưa kiểm tra được»', async () => {
    const check = vi.fn(async (mst) => {
      if (mst === 'hong') throw new PortalPaused('lỗi liên tiếp', 300_000);
      return ok(mst);
    });
    const { jobs, done } = setup(check);
    const { job } = jobs.add(['hong', 'a', 'b']);
    await done(job);
    expect(jobs.view(job).rows.map((r) => r.result)).toEqual(['unchecked', 'found', 'found']);
    expect(check.mock.calls.filter(([m]) => m === 'hong')).toHaveLength(3);
  });
  it('hàng đợi đầy → null; mã lạ của danh sách khác không xem được', () => {
    const { jobs } = setup(() => new Promise(() => {}), { maxWaiting: 2 });
    expect(jobs.add(['a', 'b'])).not.toBeNull();
    expect(jobs.add(['c', 'd'])).toBeNull(); // «a» đang tra, «b» đang chờ
    expect(jobs.view('khong-co')).toBeNull();
  });
  it('đóng trang quá 10 phút: bỏ các mã còn chờ', () => {
    const { jobs, clock } = setup(() => new Promise(() => {}), { maxWaiting: 3 });
    const { job } = jobs.add(['a', 'b', 'c']);
    clock.t = 11 * 60_000;
    expect(jobs.add(['d', 'e', 'f'])).not.toBeNull();
    // Mở lại trang: mã đã bỏ là «chưa kiểm tra được», không treo «Đang chờ» mãi.
    expect(jobs.view(job).rows.map((r) => r.result)).toEqual(['pending', 'unchecked', 'unchecked']);
  });
});
