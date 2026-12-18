// Site password lock and noindex headers.

import { NextResponse } from 'next/server';
import { ROBOTS_LOCKED, lockState } from './lib/site-lock.js';

export const config = {
  runtime: 'nodejs',

  matcher: ['/((?!google[0-9a-f]+\\.html$).*)'],
};

export function middleware(request) {
  const { pathname } = request.nextUrl;
  const lock = lockState(request.headers.get('authorization'));
  if (lock === 'denied' || lock === 'unset') return lockedResponse(lock);

  const res = NextResponse.next();
  if (lock === 'ok') {
    res.headers.set('X-Robots-Tag', ROBOTS_LOCKED);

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
  if (lock === 'unset')
    return new NextResponse('The site is temporarily closed.', { status: 503, headers });
  return new NextResponse('This site is locked. Password required.', {
    status: 401,
    headers: { ...headers, 'WWW-Authenticate': 'Basic realm="BeePro", charset="UTF-8"' },
  });
}
