import Link from 'next/link';
import { M } from '@/lib/messages';
import { BEEPRO } from '@/lib/site';
import Logo from './Logo';
import { IconPhone } from './Icons';
import { CookieSettingsButton } from './CookieConsent';

const LOOKUP = [
  ['/#prov-title', M.brand.byProvince],
  ['/#ind-title', M.brand.byIndustry],
  ['/doanh-nghiep-moi-thanh-lap', M.brand.newCompanies],
];
const INFO = [
  ['/gioi-thieu', M.footer.about],
  ['/lien-he', M.footer.contact],
  ['/yeu-cau-cap-nhat', M.nav.updateRequest],
  ['/dieu-khoan', M.footer.terms],
  ['/chinh-sach-bao-mat', M.footer.privacy],
];

// Chân trang BeePro (spec mục 3: link trang tĩnh + «Yêu cầu ẩn/sửa thông tin»), ba tầng:
//   1. Dải vàng mời tư vấn: câu mời + hotline + nút than (chữ than trên vàng, không dùng chữ trắng).
//   2. Nền trắng: logo BeePro đủ slogan (logo chỉ đặt trên nền trắng) · pháp nhân, MST, trụ sở, văn phòng, hotline ·
//      hai cột link.
//   3. Dải than: © + câu «dữ liệu tổng hợp từ nguồn công khai».
// Trang tự đệm đáy (pb-12 / md:pb-16) trước footer.
export default function SiteFooter() {
  // Vùng bấm 44px trên điện thoại (spec 7.3); máy tính gọn hơn.
  const linkCls =
    'hit-44 inline-flex min-h-11 items-center text-sm text-ink no-underline hover:text-brand md:min-h-8';
  return (
    <footer>
      <section aria-label={M.brand.ctaButton} className="bg-sun text-ink">
        <div className="site-wrap flex flex-col items-start gap-4 py-6 md:flex-row md:items-center md:justify-between md:gap-6 md:py-7">
          <div>
            <p className="text-[1.1875rem] leading-[1.625rem] font-semibold text-pretty md:text-[1.375rem] md:leading-[1.875rem]">
              {M.brand.ctaTitle}
            </p>
            <p className="mt-0.5 text-[0.9375rem] leading-6">{M.brand.ctaBody}</p>
          </div>
          <div className="flex w-full flex-none flex-col items-start gap-3 md:w-auto md:flex-row md:items-center md:gap-5">
            <a
              href={BEEPRO.hotlineHref}
              className="inline-flex min-h-11 items-center gap-2.5 text-[1.625rem] leading-8 font-semibold text-ink no-underline tabular-nums hover:text-chrome-2"
            >
              <IconPhone size={24} />
              {BEEPRO.hotline}
            </a>
            <a
              href={BEEPRO.url}
              target="_blank"
              rel="noopener"
              className="press inline-flex h-12 w-full items-center justify-center rounded-md bg-chrome px-5 text-[0.9375rem] font-semibold whitespace-nowrap text-white no-underline hover:bg-chrome-2 hover:text-white md:w-auto"
            >
              {M.brand.ctaButton}
            </a>
          </div>
        </div>
      </section>

      <div className="border-t border-line bg-white">
        <div className="site-wrap grid grid-cols-2 gap-x-4 gap-y-6 pt-7 pb-6 md:grid-cols-[170px_minmax(0,1fr)_220px_210px] md:gap-x-12 md:pt-9 md:pb-8">
          <a
            href={BEEPRO.url}
            target="_blank"
            rel="noopener"
            aria-label={`${BEEPRO.name} – ${BEEPRO.slogan}`}
            className="col-span-2 self-start md:col-span-1"
          >
            <Logo variant="slogan" title={BEEPRO.name} className="h-[88px] w-auto md:h-[120px]" />
          </a>
          <div className="col-span-2 text-sm leading-[1.4375rem] text-ink-2 md:col-span-1">
            <p className="font-semibold text-ink">{BEEPRO.legalName}</p>
            <p>
              {M.brand.taxCode}: <span className="tabular-nums">{BEEPRO.taxCode}</span>
            </p>
            <p>
              {M.brand.headOffice}: {BEEPRO.address}
            </p>
            <p>
              {M.brand.offices}: {BEEPRO.offices}
            </p>
            <p>
              {M.brand.hotline}:{' '}
              <a href={BEEPRO.hotlineHref} className="font-semibold text-ink no-underline">
                {BEEPRO.hotline}
              </a>{' '}
              · {M.brand.email}:{' '}
              <a href={`mailto:${BEEPRO.email}`} className="text-ink no-underline">
                {BEEPRO.email}
              </a>
            </p>
          </div>
          <nav aria-label={M.brand.lookupTitle}>
            <p className="mb-1 text-sm font-semibold text-ink">{M.brand.lookupTitle}</p>
            <ul>
              {LOOKUP.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} prefetch={false} className={linkCls}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label={M.footer.navLabel}>
            <p className="mb-1 text-sm font-semibold text-ink">{M.brand.infoTitle}</p>
            <ul>
              {INFO.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} prefetch={false} className={linkCls}>
                    {label}
                  </Link>
                </li>
              ))}
              <li>
                <CookieSettingsButton
                  className={`${linkCls} cursor-pointer bg-transparent text-left`}
                />
              </li>
            </ul>
          </nav>
        </div>
      </div>

      <div className="bg-chrome text-[0.8125rem] leading-5 text-[#b9b4aa]">
        <div className="site-wrap flex flex-col gap-1 py-3 md:flex-row md:items-center md:justify-between md:gap-4">
          <p>
            © {new Date().getFullYear()} {BEEPRO.name}. {M.brand.disclaimer}
          </p>
          <a
            href={BEEPRO.url}
            target="_blank"
            rel="noopener"
            className="text-white no-underline hover:text-sun"
          >
            beepro.vn
          </a>
        </div>
      </div>
    </footer>
  );
}
