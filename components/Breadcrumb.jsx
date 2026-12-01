import Link from 'next/link';
import { M } from '@/lib/messages';
import { absoluteUrl } from '@/lib/site';
import JsonLd from './JsonLd';

/** items: [{ name, href? }] — phần tử cuối là trang hiện tại. Kèm BreadcrumbList JSON-LD (spec mục 7.1). */
export default function Breadcrumb({ items }) {
  const all = [{ name: M.nav.home, href: '/' }, ...items];
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: all.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.name,
      ...(it.href ? { item: absoluteUrl(it.href) } : {}),
    })),
  };
  return (
    <>
      <nav aria-label={M.nav.breadcrumb} className="min-w-0">
        {/* Luôn một dòng: mục cuối (tên DN dài) cắt bằng «…» — tên đầy đủ đã có ở H1 ngay dưới.
            Không tự có khoảng cách trên/dưới: trang đặt (hệ A: trên 20px, dưới tới H1 16px; điện thoại 12/12). */}
        <ol className="flex items-center gap-x-2 text-sm whitespace-nowrap text-muted">
          {all.map((it, i) => {
            const last = i === all.length - 1;
            return (
              <li
                key={i}
                className={`flex min-w-0 items-center gap-2 ${last ? 'flex-1' : 'max-w-[45%] flex-none'}`}
              >
                {i > 0 && <span aria-hidden="true">›</span>}
                {last || !it.href ? (
                  <span aria-current={last ? 'page' : undefined} className="truncate text-ink-2">
                    {it.name}
                  </span>
                ) : (
                  <Link
                    href={it.href}
                    prefetch={false}
                    className="-my-3 inline-flex min-h-11 min-w-0 items-center no-underline"
                  >
                    <span className="lnk truncate">{it.name}</span>
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
      <JsonLd data={ld} />
    </>
  );
}
