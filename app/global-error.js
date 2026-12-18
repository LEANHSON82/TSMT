'use client';

// Root layout error fallback.
import './globals.css';
import { M } from '@/lib/messages';

export default function GlobalError() {
  return (
    <html lang="vi">
      <body className="bg-page font-sans text-ink antialiased">
        <main className="site-wrap py-16">
          <div className="card mx-auto max-w-[640px] px-6 py-8">
            <p className="text-sm text-muted">{M.site.errorTitle}</p>
            <h1 className="mt-1 text-h1-m font-semibold text-ink md:text-h1">
              {M.site.retryTitle}
            </h1>
            <p className="mt-2 text-body text-ink-2">{M.site.retryBody}</p>
            <a
              href=""
              className="mt-5 inline-flex h-11 items-center rounded-md bg-cta px-6 font-semibold text-ink no-underline hover:bg-cta-hover"
            >
              {M.site.retry}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
