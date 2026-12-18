'use client';

// GA4 loader and SPA page-view tracking after cookie consent.
import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { syncAnalyticsConsent, trackPageView } from '@/lib/analytics';

function PageViews() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    const t = setTimeout(trackPageView, 0);
    return () => clearTimeout(t);
  }, [pathname, search]);
  return null;
}

export default function Analytics() {
  useEffect(() => {
    syncAnalyticsConsent();
    window.addEventListener('cookie-consent-change', syncAnalyticsConsent);
    return () => window.removeEventListener('cookie-consent-change', syncAnalyticsConsent);
  }, []);
  if (!process.env.NEXT_PUBLIC_GA_ID) return null;
  return (
    <Suspense fallback={null}>
      <PageViews />
    </Suspense>
  );
}
