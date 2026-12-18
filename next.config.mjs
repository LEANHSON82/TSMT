// Next.js config: security headers, canonical redirect, legacy route redirect.

const isDev = process.env.NODE_ENV !== 'production';

const csp = [
  "default-src 'self'",
  [
    "script-src 'self' 'unsafe-inline'",
    isDev ? "'unsafe-eval'" : '',
    'https://www.googletagmanager.com',
    'https://challenges.cloudflare.com',
  ]
    .filter(Boolean)
    .join(' '),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "media-src 'self' https:",
  [
    "connect-src 'self'",
    'https://*.google-analytics.com',
    'https://www.googletagmanager.com',
    'https://challenges.cloudflare.com',
  ]
    .filter(Boolean)
    .join(' '),
  'frame-src https://challenges.cloudflare.com',
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

function bareHostRedirect() {
  try {
    const { host, protocol } = new URL(process.env.NEXT_PUBLIC_SITE_URL || '');
    if (!host.startsWith('www.')) return [];
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: host.slice(4) }],
        destination: `${protocol}//${host}/:path*`,
        statusCode: 301,
      },
    ];
  } catch {
    return [];
  }
}

const nextConfig = {
  poweredByHeader: false,

  htmlLimitedBots: /.*/,
  outputFileTracingRoot: import.meta.dirname,
  async redirects() {
    return [...bareHostRedirect(), { source: '/kiem-tra-mst', destination: '/', permanent: true }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },

          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
