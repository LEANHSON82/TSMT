// POST /api/kiem-tra-mst { codes: [...], turnstile_token } → { rows, mock }
//   Nguồn chậm (tracuunnt) trả thêm { job, pending, etaSeconds, resumeAt }; hỏi tiếp bằng GET ?job=…
// Kiểm lại toàn bộ ở máy chủ: số mã, dạng mã, số thứ 10, Turnstile, 5 lần/giờ mỗi IP.
import { clientIp } from '@/lib/client-ip';
import { MAX_MST, checkMst } from '@/lib/mst-list';
import { createLimiter } from '@/lib/rate-limit';
import { checkCodes, taxJobs } from '@/lib/tax-source';
import { turnstileOk } from '@/lib/turnstile-verify';

export const dynamic = 'force-dynamic';

const MAX_BODY = 16 * 1024; // 200 mã + token Turnstile (tối đa 2 KB) còn dư
// Bản giao việc: 5 lần/giờ mỗi IP. Đổi bằng MST_CHECKS_PER_HOUR.
const PER_HOUR = Math.floor(Number(process.env.MST_CHECKS_PER_HOUR)) || 5;
const limiter = createLimiter({ max: Math.max(1, PER_HOUR), windowMs: 60 * 60 * 1000 });

const fail = (status, code, extra = {}, headers = {}) =>
  Response.json({ error: { code }, ...extra }, { status, headers });

const ok = (data) => Response.json(data, { headers: { 'Cache-Control': 'no-store' } });

export async function POST(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'too_large');
  const text = await request.text();
  if (text.length > MAX_BODY) return fail(413, 'too_large');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, 'bad_request');
  }
  const given = body?.codes;
  if (!Array.isArray(given) || !given.length) return fail(400, 'bad_request');
  const codes = [...new Set(given)];
  if (codes.length > MAX_MST) return fail(422, 'too_many');
  if (!codes.every((c) => typeof c === 'string' && checkMst(c).mst === c))
    return fail(422, 'invalid_mst');

  const ip = clientIp(request.headers);
  const key = ip || 'unknown';
  // Giữ lượt trước khi hỏi Cloudflare: nhiều yêu cầu cùng lúc không vượt được giới hạn.
  const wait = limiter.take(key);
  if (wait)
    return fail(
      429,
      'rate_limited',
      { retry_after: wait, limit: PER_HOUR },
      { 'Retry-After': String(wait) },
    );
  if (!(await turnstileOk(body.turnstile_token, ip))) {
    limiter.refund(key);
    return fail(403, 'turnstile_invalid');
  }
  const jobs = taxJobs();
  if (jobs) {
    const view = jobs.add(codes);
    if (view) return ok({ ...view, mock: false });
    limiter.refund(key);
    return fail(503, 'busy');
  }
  return ok(await checkCodes(codes));
}

export function GET(request) {
  const id = new URL(request.url).searchParams.get('job') || '';
  const view = taxJobs()?.view(id);
  return view ? ok({ ...view, mock: false }) : fail(404, 'job_not_found');
}
