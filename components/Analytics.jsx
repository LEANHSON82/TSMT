'use client';

// Nạp GA4 sau khi người dùng đồng ý cookie thống kê (banner CookieConsent phát sự kiện
// "cookie-consent-change"). Không có NEXT_PUBLIC_GA_ID thì không làm gì.
// page_view gửi tay mỗi lần đổi trang, URL đã che SĐT/email trong tham số (lib/analytics.js).
import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { syncAnalyticsConsent, trackPageView } from '@/lib/analytics';

function PageViews() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const first = useRef(true);
  useEffect(() => {
    // Lần đầu: syncAnalyticsConsent() đã gửi page_view khi nạp GA.
    if (first.current) {
      first.current = false;
      return;
    }
    // Đợi trang mới đặt document.title.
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
