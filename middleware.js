// Chuẩn hoá URL trước khi vào trang (spec mục 2, 9.2):
//   - Chi tiết DN /{mst} hoặc slug sai, trang ngành slug sai → redirect 301 về URL chuẩn
//     (permanentRedirect trong page/layout chỉ trả 308).
//   - MST / tỉnh / mã ngành sai hoặc không tồn tại, trang danh sách vượt số trang (?page=999)
//     → 404 kèm trang 404 render đầy đủ ở server (notFound() trong page của Next 15.5 trả HTML
//     khung trống, và trang có skeleton thì đã gửi 200 trước khi biết hết trang).
//   - Trang danh sách: ?tinh= không hợp lệ → 301 bỏ tham số đó (tránh cache rác). Việc chuyển
//     ?tinh=&page= vào route nội bộ ISR do rewrites() trong next.config.mjs làm, chạy sau middleware.
// Dữ liệu tra từ API (spec: ưu tiên slug của API), nhớ trong bộ nhớ để không gọi API mỗi lượt xem.
import { NextResponse } from 'next/server';
import { parseMstSlug } from './lib/mst.js';
import { toSlug } from './lib/slug.js';
import { isListPath } from './lib/url.js';
import { NEW_WINDOW_DAYS, daysAgoVN } from './lib/filters.js';
import { MOCK_INTERNAL_HEADER, mockInternalToken } from './lib/mock-internal.js';
import { ROBOTS_LOCKED, lockState } from './lib/site-lock.js';

export const config = {
  runtime: 'nodejs',
  // Mọi đường dẫn (khoá mật khẩu phải phủ cả ảnh, JS, API), trừ tệp xác minh Google Search Console
  // (public/google….html): Google phải đọc được thì mới giữ quyền yêu cầu gỡ trang khỏi kết quả tìm.
  matcher: ['/((?!google[0-9a-f]+\\.html$).*)'],
};

const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || '').replace(/\/$/, '');
const TTL_MS = 60 * 60 * 1000;
const TTL_NOT_FOUND_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 5000;
const cache = new Map(); // khoá → { value, at }

/**
 * Gốc URL để middleware gọi mock trong chính app. Có PORT (máy chủ chạy sau proxy, như Railway) → gọi thẳng
 * 127.0.0.1:PORT: gọi qua tên miền công khai (request.nextUrl.origin) từ trong container bị lỗi, middleware coi là
 * «API lỗi» và cho qua → MST không tồn tại trả 200 thay vì 404, /{mst} không 301 về URL có slug (2026-11-20).
 * Không có PORT (next dev / next start -p trên máy) → dùng origin của request như cũ.
 */
function mockOrigin(origin) {
  return process.env.PORT ? `http://127.0.0.1:${process.env.PORT}` : origin;
}

/**
 * GET {path} từ API (hoặc mock trong app), nhớ kết quả (404 nhớ ngắn hơn).
 * Trả { value, cached }: value là JSON nếu 200, null nếu 404, undefined nếu API lỗi (để trang tự xử lý).
 */
async function apiGet(path, origin, { fresh = false } = {}) {
  const hit = cache.get(path);
  if (!fresh && hit && Date.now() - hit.at < (hit.value === null ? TTL_NOT_FOUND_MS : TTL_MS)) {
    return { value: hit.value, cached: true };
  }
  const url = API_BASE ? `${API_BASE}${path}` : `${mockOrigin(origin)}/api/mock${path}`;
  let value;
  try {
    // Tối đa 3 giây: API chậm thì cho trang tự xử lý (value undefined) thay vì treo mọi lượt xem ở middleware.
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(API_BASE ? {} : { [MOCK_INTERNAL_HEADER]: mockInternalToken() }),
      },
      signal: AbortSignal.timeout(3000),
    });
    if (res.status === 404) value = null;
    else if (res.ok) value = await res.json();
    else return { value: undefined };
  } catch {
    return { value: undefined };
  }
  cache.delete(path);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value);
  cache.set(path, { value, at: Date.now() });
  return { value, cached: false };
}

/**
 * Như apiGet, nhưng nếu kết quả trong cache dẫn tới redirect/404 (isStale) thì hỏi lại API một lần:
 * tránh vòng redirect khi slug vừa đổi, hoặc 404 nhầm DN vừa có.
 */
async function lookup(path, origin, isStale) {
  const r = await apiGet(path, origin);
  if (r.cached && isStale(r.value)) return (await apiGet(path, origin, { fresh: true })).value;
  return r.value;
}

function redirect301(request, pathname) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url, 301);
}

function notFound(request) {
  const res = NextResponse.rewrite(new URL('/khong-tim-thay', request.url), { status: 404 });
  // Trang 404 dựng tĩnh mang cache 1 năm; một MST vừa đăng ký mà bị cache 404 lâu như vậy thì không ai thấy.
  res.headers.set('Cache-Control', 'public, max-age=0, s-maxage=300, must-revalidate');
  return res;
}

async function company(request, segment) {
  const parsed = parseMstSlug(segment);
  if (!parsed) return notFound(request); // sai định dạng: 404, không gọi API
  const c = await lookup(
    `/v1/companies/${encodeURIComponent(parsed.mst)}`,
    request.nextUrl.origin,
    (v) => v === null || (v && (v.slug || '') !== parsed.slug),
  );
  if (c === undefined) return NextResponse.next();
  if (c === null) {
    // Không có chi nhánh này → có thể là DN có slug bắt đầu bằng 3 chữ số (lib/mst.js), chỉ nhận khi slug khớp đúng.
    if (parsed.alt) {
      const a = await apiGet(
        `/v1/companies/${encodeURIComponent(parsed.alt.mst)}`,
        request.nextUrl.origin,
      );
      if (a.value && (a.value.slug || '') === parsed.alt.slug) return NextResponse.next();
    }
    return notFound(request);
  }
  const slug = c.slug || '';
  if (parsed.slug !== slug)
    return redirect301(request, slug ? `/${parsed.mst}-${slug}` : `/${parsed.mst}`);
  return NextResponse.next();
}

async function provinceList(origin, slug) {
  const data = await lookup('/v1/provinces', origin, (v) =>
    slug ? !(v?.items || []).some((p) => p.slug === slug) : false,
  );
  return data?.items;
}

function pageParam(request) {
  const n = Number.parseInt(request.nextUrl.searchParams.get('page'), 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * Tham số lặp hoặc sai dạng (?page=1&page=2, ?page=02, ?page=abc) → 301 về URL chuẩn. middleware đọc giá trị đầu,
 * rewrites() trong next.config.mjs đọc giá trị cuối: không chuẩn hoá thì ?page=1&page=2 được kiểm như trang 1
 * nhưng hiện dữ liệu trang 2 (lách 404 vượt số trang).
 */
function canonicalListQuery(request) {
  const sp = request.nextUrl.searchParams;
  const url = request.nextUrl.clone();
  let changed = false;
  for (const key of new Set(sp.keys())) {
    const all = sp.getAll(key);
    if (all.length > 1) {
      url.searchParams.set(key, all[0]);
      changed = true;
    }
  }
  const page = url.searchParams.get('page');
  if (page !== null && !/^[1-9]\d{0,5}$/.test(page)) {
    const n = Number.parseInt(page, 10);
    if (Number.isFinite(n) && n > 1 && n < 1e6) url.searchParams.set('page', String(n));
    else url.searchParams.delete('page');
    changed = true;
  }
  return changed ? NextResponse.redirect(url, 301) : null;
}

/** ?tinh= có nhưng không hợp lệ → 301 về URL bỏ tham số đó. */
function dropProvinceParam(request) {
  const url = request.nextUrl.clone();
  url.searchParams.delete('tinh');
  return NextResponse.redirect(url, 301);
}

/** ?page=N (N > 1) mà API trả danh sách rỗng → vượt số trang. Cùng tham số trang danh sách gọi. */
async function pageOutOfRange(request, filters, path = '/v1/companies') {
  const page = pageParam(request);
  if (!(page > 1)) return false;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) qs.set(k, v);
  qs.set('sort', 'founded_desc');
  qs.set('page', String(page));
  const isEmpty = (v) => Boolean(v && Array.isArray(v.items) && v.items.length === 0);
  return isEmpty(await lookup(`${path}?${qs}`, request.nextUrl.origin, isEmpty));
}

/** Tỉnh của tham số ?tinh=: { code, slug }; undefined nếu không có tham số hoặc API lỗi; null nếu sai. */
async function provinceFilter(request) {
  const slug = request.nextUrl.searchParams.get('tinh');
  if (!slug) return undefined;
  const items = await provinceList(request.nextUrl.origin, slug);
  if (!items) return undefined;
  return items.find((p) => p.slug === slug) || null;
}

async function province(request, slug) {
  const items = await provinceList(request.nextUrl.origin, slug);
  if (!items) return NextResponse.next();
  const p = items.find((x) => x.slug === slug);
  if (!p) return notFound(request);
  if (await pageOutOfRange(request, { province: p.code })) return notFound(request);
  return NextResponse.next();
}

async function newCompanies(request) {
  const prov = await provinceFilter(request);
  if (prov === null) return dropProvinceParam(request);
  // Trang DN mới chỉ gồm DN hoạt động trong 30 ngày gần nhất (app/doanh-nghiep-moi-thanh-lap/view.js) → đếm trang
  // bằng đúng truy vấn đó.
  if (
    await pageOutOfRange(
      request,
      { province: prov?.code, founded_from: daysAgoVN(NEW_WINDOW_DAYS) },
      '/v1/search',
    )
  )
    return notFound(request);
  return NextResponse.next();
}

async function industry(request, codeSlug) {
  const m = /^(\d{4})(?:-([a-z0-9-]+))?$/.exec(codeSlug);
  if (!m) return notFound(request);
  const given = m[2] || '';
  const ind = await lookup(
    `/v1/industries/${m[1]}`,
    request.nextUrl.origin,
    (v) => v === null || (v && (v.slug || toSlug(v.name)) !== given),
  );
  if (ind === undefined) return NextResponse.next();
  if (ind === null) return notFound(request);
  const slug = ind.slug || toSlug(ind.name);
  if (given !== slug) return redirect301(request, `/nganh/${m[1]}-${slug}`);
  const prov = await provinceFilter(request);
  if (prov === null) return dropProvinceParam(request);
  if (await pageOutOfRange(request, { industry: m[1], province: prov?.code })) {
    return notFound(request);
  }
  return NextResponse.next();
}

/** Trang / tệp có sẵn một đoạn, không phải đường dẫn trang DN. */
const FIXED_SEGMENT =
  /^(_next|api|kiem-tra-mst$|tinh|nganh|tim-kiem|doanh-nghiep-moi-thanh-lap|yeu-cau-cap-nhat|tin-tuc|gioi-thieu|lien-he|dieu-khoan|chinh-sach-bao-mat|robots\.txt|icon|favicon|opengraph-image|twitter-image|apple-icon)/;

export async function middleware(request) {
  const { pathname } = request.nextUrl;
  // middleware gọi mock trong chính app (apiGet): lượt gọi nội bộ, không có mật khẩu của người dùng.
  const internal =
    pathname.startsWith('/api/mock/') &&
    request.headers.get(MOCK_INTERNAL_HEADER) === mockInternalToken();
  const lock = internal ? 'off' : lockState(request.headers.get('authorization'));
  if (lock === 'denied' || lock === 'unset') return lockedResponse(lock);

  const res = /^\/(_next|api)\//.test(pathname) ? NextResponse.next() : await route(request);
  if (lock === 'ok') {
    res.headers.set('X-Robots-Tag', ROBOTS_LOCKED);
    // Trang đã mở khoá không được nằm lại ở proxy / CDN. Tệp tĩnh /_next có tên theo nội dung: giữ cache trình duyệt.
    if (!pathname.startsWith('/_next/')) res.headers.set('Cache-Control', 'private, no-store');
  }
  return res;
}

function lockedResponse(lock) {
  const headers = {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': ROBOTS_LOCKED,
  };
  if (lock === 'unset') return new NextResponse('Web đang tạm đóng.', { status: 503, headers });
  return new NextResponse('Web đang khoá. Cần mật khẩu để xem.', {
    status: 401,
    headers: { ...headers, 'WWW-Authenticate': 'Basic realm="BeePro", charset="UTF-8"' },
  });
}

async function route(request) {
  let path;
  try {
    path = decodeURIComponent(request.nextUrl.pathname);
  } catch {
    return notFound(request);
  }
  // «/%5Cweb-la.com», «/%2F%2Fweb-la.com»: chuyển hướng theo đường dẫn này là đưa khách sang web khác.
  if (/\\|\/\//.test(path)) return notFound(request);
  // URL có chữ hoa → 301 về chữ thường (slug, tỉnh, ngành đều là chữ thường).
  if (path !== path.toLowerCase()) {
    const url = request.nextUrl.clone();
    url.pathname = path.toLowerCase();
    return NextResponse.redirect(url, 301);
  }
  const parts = path.split('/').filter(Boolean);

  if (parts.length === 1 && parts[0] === 'khong-tim-thay') return notFound(request);

  // Một đoạn có dấu chấm: /{mst}-{slug}.html → 301 bỏ đuôi (rồi chuẩn hoá tiếp); còn lại → 404.
  if (parts.length === 1 && parts[0].includes('.') && !FIXED_SEGMENT.test(parts[0])) {
    const stem = parts[0].replace(/\.(html?|php|aspx?)$/, '');
    if (stem !== parts[0] && parseMstSlug(stem)) return redirect301(request, `/${stem}`);
    return notFound(request);
  }

  // Truy cập thẳng route nội bộ → 301 về URL công khai (tránh trùng nội dung).
  const qi = parts.indexOf('q');
  if (qi > 0 && ['tinh', 'nganh', 'doanh-nghiep-moi-thanh-lap'].includes(parts[0])) {
    const base = `/${parts.slice(0, qi).join('/')}`;
    const rest = parts.slice(qi + 1);
    const tinh = rest.length === 2 && rest[0] !== '_' ? rest[0] : '';
    const page = rest[rest.length - 1];
    const url = request.nextUrl.clone();
    url.pathname = base;
    url.search = '';
    if (tinh) url.searchParams.set('tinh', tinh);
    if (Number(page) > 1) url.searchParams.set('page', page);
    return NextResponse.redirect(url, 301);
  }

  if (isListPath(path)) {
    const fixed = canonicalListQuery(request);
    if (fixed) return fixed;
  }
  if (parts.length === 1 && parts[0] === 'tim-kiem') return NextResponse.next();
  if (parts.length === 2 && parts[0] === 'tinh') return province(request, parts[1]);
  if (parts.length === 2 && parts[0] === 'nganh') return industry(request, parts[1]);
  if (parts.length === 1 && parts[0] === 'doanh-nghiep-moi-thanh-lap') return newCompanies(request);
  if (parts.length === 1 && !FIXED_SEGMENT.test(parts[0])) return company(request, parts[0]);
  return NextResponse.next();
}
