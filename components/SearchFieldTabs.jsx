import Link from 'next/link';
import { M } from '@/lib/messages';
import { formatNumber } from '@/lib/format';

// Tab «Tìm theo» trên trang kết quả: Tất cả · Tên DN · Người đại diện · MST/SĐT, kèm số kết quả từng mục
// (khi API trả counts). Mục không có kết quả thì ẩn (trừ «Tất cả» và mục đang chọn). Điện thoại dùng nhãn
// ngắn để cả dải tab vừa màn hình. Là link thường (giữ trên URL, Back được).
export const FIELD_TABS = [
  { value: '', field: undefined, countKey: 'all', label: 'fieldAll' },
  { value: 'ten', field: 'name', countKey: 'name', label: 'fieldName', short: 'fieldNameShort' },
  {
    value: 'dai-dien',
    field: 'representative',
    countKey: 'representative',
    label: 'fieldRepresentative',
    short: 'fieldRepresentativeShort',
  },
  { value: 'so', field: 'number', countKey: 'number', label: 'fieldNumber' },
];

export default function SearchFieldTabs({ active, counts, hrefFor }) {
  // Đang ở «Tất cả» mà mọi kết quả chỉ khớp một mục (vd. chỉ Tên DN): hai tab cùng số → thừa, ẩn cả dải tab.
  const withResults = FIELD_TABS.filter((t) => t.value && counts?.[t.countKey] > 0);
  if (!active && counts && withResults.length <= 1) return null;
  return (
    <nav aria-label={M.search.fieldTabs} className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <ul className="flex min-w-max border-b border-line">
        {FIELD_TABS.map((t, i) => {
          const n = counts?.[t.countKey];
          const current = t.value === active;
          if (n === 0 && !current && t.value) return null;
          const inner = (
            <>
              {t.short ? (
                <>
                  <span className="sm:hidden">{M.search[t.short]}</span>
                  <span className="max-sm:hidden">{M.search[t.label]}</span>
                </>
              ) : (
                M.search[t.label]
              )}
              {n != null && (
                <span
                  className={`rounded-xs px-1.5 text-meta tabular-nums ${current ? 'bg-brand-50 text-brand-hover' : 'bg-line-soft text-muted'}`}
                >
                  {formatNumber(n)}
                </span>
              )}
            </>
          );
          // Vùng bấm = cả ô (đệm 12px hai bên, cao 44px); vạch xanh chỉ dưới chữ + số. Tab đầu không đệm
          // trái → chữ thẳng mép khung như H1 và bảng.
          const cls = `-mb-px flex min-h-11 items-stretch text-body font-semibold whitespace-nowrap no-underline ${
            i === 0 ? 'pr-3' : 'px-3'
          }`;
          const label = (on) => (
            <span
              className={`inline-flex items-center gap-1.5 border-b-2 ${on ? 'border-brand' : 'border-transparent'}`}
            >
              {inner}
            </span>
          );
          return (
            <li key={t.countKey}>
              {current ? (
                <span aria-current="page" className={`${cls} text-brand`}>
                  {label(true)}
                </span>
              ) : (
                <Link
                  href={hrefFor(t.value)}
                  prefetch={false}
                  className={`${cls} text-ink-2 hover:text-brand`}
                >
                  {label(false)}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
