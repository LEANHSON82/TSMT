import { M } from '@/lib/messages';
import { BEEPRO } from '@/lib/site';
import Logo from './Logo';
import { IconChevronRight } from './Icons';

// Quảng bá dịch vụ BeePro (trang là sản phẩm của BeePro): hiện ở chỗ ô banner khi CHƯA có nguồn quảng cáo ngoài
// (xem BANNERS_ON trong AdSlot.jsx) — thay cho khung xám trống — và khối «Dịch vụ BeePro» ở cột phải trang DN.
// Nền vàng nhạt, viền vàng, chữ than, nút than: nhẹ hơn dữ liệu, không lấn nội dung. Logo đặt trên nền sáng.
const link = { href: BEEPRO.url, target: '_blank', rel: 'noopener' };

/** variant="wide": băng ngang (≤ 728px, điện thoại xếp dọc) · "box": ô 300px cho cột phải. */
export function HouseAd({ variant = 'wide', className = '' }) {
  if (variant === 'box') {
    return (
      <a
        {...link}
        className={`relative flex w-full flex-col items-start overflow-hidden rounded-md border border-sun-line bg-sun-soft p-5 text-ink no-underline hover:border-ink hover:text-ink ${className}`}
      >
        <span
          aria-hidden="true"
          className="absolute -top-[84px] -right-[84px] h-[140px] w-[140px] rounded-full border-[24px] border-sun"
        />
        <Logo title={BEEPRO.name} className="relative h-[34px] w-auto" />
        <span className="relative mt-3.5 text-[1.1875rem] leading-[1.625rem] font-semibold">
          {M.brand.houseTitle}
          <br />
          <span className="text-amber-ink">{M.brand.houseAccent}</span>
        </span>
        <span className="relative mt-2 text-sm leading-[1.3125rem] text-ink-2">
          {M.brand.houseBody}
        </span>
        <span className="relative mt-4 inline-flex h-11 items-center rounded-md bg-chrome px-4 text-sm font-semibold text-white">
          {M.brand.ctaButton}
        </span>
      </a>
    );
  }
  return (
    <a
      {...link}
      className={`mx-auto flex w-full max-w-[728px] flex-wrap items-center gap-x-5 gap-y-3 rounded-md border border-sun-line bg-sun-soft px-4 py-3.5 text-ink no-underline hover:border-ink hover:text-ink md:flex-nowrap md:px-6 ${className}`}
    >
      <Logo title={BEEPRO.name} className="h-[30px] w-auto flex-none md:h-[34px]" />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] leading-[1.375rem] font-semibold md:text-[1.0625rem] md:leading-6">
          {M.brand.houseWideTitle}
        </span>
        <span className="block text-[0.8125rem] leading-5 text-ink-2 max-md:hidden">
          {M.brand.houseWideBody}
        </span>
      </span>
      <span className="inline-flex h-11 w-full flex-none items-center justify-center rounded-md bg-chrome px-4 text-sm font-semibold whitespace-nowrap text-white md:w-auto">
        {M.brand.ctaButton}
      </span>
    </a>
  );
}

/** Khối «Dịch vụ BeePro» (cột phải trang DN): danh sách dịch vụ (hotline đã có ở thanh trên và dải mời tư vấn). */
export function ServiceBox({ className = '' }) {
  return (
    <section aria-labelledby="svc-title" className={`panel ${className}`}>
      <h2
        id="svc-title"
        className="flex items-center gap-2.5 border-b border-line px-[18px] py-3.5 text-base leading-6 font-semibold text-title before:h-5 before:w-[5px] before:flex-none before:rounded-sm before:bg-sun"
      >
        {M.brand.servicesTitle}
      </h2>
      <ul>
        {M.brand.serviceList.map((name) => (
          <li key={name} className="border-b border-line-soft last:border-b-0">
            <a
              {...link}
              className="flex min-h-11 items-center justify-between gap-3 px-[18px] py-2 text-sm leading-[1.375rem] text-ink no-underline hover:bg-sun-soft hover:text-ink"
            >
              {name}
              <IconChevronRight size={16} className="flex-none text-[#a08a4e]" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
