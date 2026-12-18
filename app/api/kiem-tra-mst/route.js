// /api/kiem-tra-mst: validate input, apply rate limit/Turnstile and query the tax source.

import { clientAddress, clientIp } from '@/lib/client-ip';
import { MAX_MST, checkMst } from '@/lib/mst-list';
import { createLimiter } from '@/lib/rate-limit';
import { checkCodes, taxJobs, taxSource } from '@/lib/tax-source';
import { turnstileOk } from '@/lib/turnstile-verify';

export const dynamic = 'force-dynamic';

const MAX_BODY = 16 * 1024;

const PER_HOUR = Math.floor(Number(process.env.MST_CHECKS_PER_HOUR)) || 5;
const limiter = createLimiter({ max: Math.max(1, PER_HOUR), windowMs: 60 * 60 * 1000 });

const fail = (status, code, extra = {}, headers = {}) =>
  Response.json({ error: { code }, ...extra }, { status, headers });

const ok = (data) => Response.json(data, { headers: { 'Cache-Control': 'no-store' } });

async function readBody(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export async function POST(request) {
  if (!taxSource()) return fail(503, 'unavailable');
  const text = await readBody(request);
  if (text === null) return fail(413, 'too_large');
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

  const wait = limiter.take(key);
  if (wait)
    return fail(
      429,
      'rate_limited',
      { retry_after: wait, limit: PER_HOUR },
      { 'Retry-After': String(wait) },
    );
  if (!(await turnstileOk(body.turnstile_token, clientAddress(request.headers)))) {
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
