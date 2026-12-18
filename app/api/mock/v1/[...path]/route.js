// Mock server cho trình duyệt: /api/mock/v1/* → MSW handlers (mocks/handlers.js).
// Chỉ dùng khi NEXT_PUBLIC_API_BASE để trống. Khi có API Go thật, route này không được gọi.
//
// Máy chủ Next gọi thẳng MSW (lib/api.js), không qua route này; trình duyệt chỉ cần vài endpoint (gợi ý khi gõ, danh
// mục ngành, mở SĐT, form ẩn/sửa). Route nằm ngoài middleware (không qua bộ đếm chống crawl), nên (rà soát bảo mật
// 03/12/2026):
//   - chỉ mở các endpoint trình duyệt dùng; danh sách / tìm kiếm / chi tiết DN → 404 (không crawl vòng qua API).
//     Middleware (301/404) gọi được mọi GET nhờ header nội bộ (lib/mock-internal.js), không tính giới hạn;
//   - giới hạn số lần gọi theo IP (cửa sổ cố định, bộ nhớ trong tiến trình);
//   - giới hạn dung lượng body;
//   - mở SĐT, form ẩn/sửa: kiểm token Turnstile với Cloudflare (có TURNSTILE_SECRET_KEY); form kiểm loại file.
import { mockFetch } from '@/mocks/server-fetch';
import { clientIp } from '@/lib/list-gate';
import { turnstileOk } from '@/lib/turnstile-verify';
import { MOCK_INTERNAL_HEADER, mockInternalToken } from '@/lib/mock-internal';
import { timingSafeEqual } from 'node:crypto';

export const dynamic = 'force-dynamic';

const KB = 1024;
// Loại tệp đính kèm form ẩn/sửa (spec 3.6: PDF/ảnh) — cùng danh sách với components/UpdateRequestForm.jsx.
const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
// [mẫu đường dẫn, phương thức, nhóm giới hạn, body tối đa]
const ROUTES = [
  [/^suggest$/, 'GET', 'read', 0],
  [/^industries$/, 'GET', 'read', 0],
  [/^provinces$/, 'GET', 'read', 0],
  [/^phone-unlocks$/, 'POST', 'unlock', 2 * KB],
  [/^phone-unlocks\/[^/]+\/complete$/, 'POST', 'read', 8 * KB],
  [/^update-requests$/, 'POST', 'form', 6 * KB * KB], // file đính kèm tối đa 5 MB (spec 3.6)
];
// Nhóm giới hạn: số lần tối đa trong một cửa sổ (giây) mỗi IP.
const LIMITS = {
  read: { max: 120, windowS: 60 },
  unlock: { max: 20, windowS: 600 },
  form: { max: 10, windowS: 3600 },
};
const MAX_KEYS = 20000;
const hits = new Map(); // `${nhóm}|${ip}` → { count, resetAt }

/** → số giây phải chờ nếu vượt giới hạn, 0 nếu còn lượt. */
function takeQuota(group, ip) {
  const { max, windowS } = LIMITS[group];
  const now = Date.now();
  const key = `${group}|${ip || 'unknown'}`;
  let h = hits.get(key);
  if (!h || h.resetAt <= now) {
    if (hits.size >= MAX_KEYS) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      if (hits.size >= MAX_KEYS) hits.clear();
    }
    h = { count: 0, resetAt: now + windowS * 1000 };
    hits.set(key, h);
  }
  h.count += 1;
  return h.count > max ? Math.ceil((h.resetAt - now) / 1000) : 0;
}

function isInternal(request) {
  const got = Buffer.from(request.headers.get(MOCK_INTERNAL_HEADER) || '');
  const want = Buffer.from(mockInternalToken());
  return got.length === want.length && timingSafeEqual(got, want);
}

const fail = (status, code, message, extra = {}, headers = {}) =>
  Response.json({ error: { code, message }, ...extra }, { status, headers });

async function forward(request, { params }) {
  if (process.env.NEXT_PUBLIC_API_BASE) return fail(404, 'mock_disabled', 'Mock đã tắt');
  const { path } = await params;
  const rel = path.join('/');
  if (request.method === 'GET' && isInternal(request)) {
    const url = new URL(request.url);
    const res = await mockFetch(`/v1/${rel}${url.search}`, {
      method: 'GET',
      headers: request.headers,
    });
    return new Response(res.body, { status: res.status, headers: res.headers });
  }
  const route = ROUTES.find(([re, method]) => re.test(rel) && method === request.method);
  if (!route) return fail(404, 'not_found', 'Không tìm thấy');
  const [, , group, maxBody] = route;

  const ip = clientIp(request.headers);
  const wait = takeQuota(group, ip);
  if (wait) {
    return fail(
      429,
      'rate_limited',
      'Vượt giới hạn',
      { retry_after: wait },
      { 'Retry-After': String(wait) },
    );
  }

  const init = { method: request.method, headers: request.headers };
  if (request.method === 'POST') {
    if (Number(request.headers.get('content-length') || 0) > maxBody) {
      return fail(413, 'too_large', 'Dữ liệu gửi lên quá lớn');
    }
    const buf = await request.arrayBuffer();
    if (buf.byteLength > maxBody) return fail(413, 'too_large', 'Dữ liệu gửi lên quá lớn');
    if (rel.endsWith('/complete')) {
      let token;
      try {
        token = JSON.parse(new TextDecoder().decode(buf))?.turnstile_token;
      } catch {
        return fail(400, 'bad_request', 'Body không hợp lệ');
      }
      if (!(await turnstileOk(token, ip))) {
        return fail(403, 'turnstile_invalid', 'Token xác minh không hợp lệ');
      }
    }
    if (rel === 'update-requests') {
      const form = await new Request(request.url, {
        method: 'POST',
        headers: request.headers,
        body: buf,
      })
        .formData()
        .catch(() => null);
      if (!form) return fail(400, 'bad_request', 'Dữ liệu không hợp lệ');
      if (!(await turnstileOk(form.get('turnstile_token'), ip))) {
        return fail(403, 'turnstile_invalid', 'Token xác minh không hợp lệ');
      }
      const file = form.get('attachment');
      if (file && typeof file === 'object' && !FILE_TYPES.includes(file.type)) {
        return fail(422, 'invalid_file', 'Tệp đính kèm phải là PDF hoặc ảnh');
      }
    }
    init.body = buf;
  }
  const url = new URL(request.url);
  const res = await mockFetch(`/v1/${rel}${url.search}`, init);
  return new Response(res.body, { status: res.status, headers: res.headers });
}

export const GET = forward;
export const POST = forward;
