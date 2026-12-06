import Image from 'next/image';
import Link from 'next/link';
import AdSlot from '@/components/AdSlot';
import ArticleList from '@/components/ArticleList';
import { getArticles } from '@/lib/articles';
import CompanyList from '@/components/CompanyList';
import MobileMore from '@/components/MobileMore';
import JsonLd from '@/components/JsonLd';
import SearchBox from '@/components/SearchBox';
import { AdvancedSearchLink } from '@/components/HeaderBar';
import SectionHeader from '@/components/SectionHeader';
import { USING_MOCK, getProvinces, listCompanies, searchCompanies } from '@/lib/api';
import { POPULAR_INDUSTRIES } from '@/lib/popular-industries';
import { sortProvinces } from '@/lib/province-order';
import { daysAgoVN } from '@/lib/filters';
import { formatNumber } from '@/lib/format';
import { SITE_NAME, absoluteUrl } from '@/lib/site';
import { M, NEW_WINDOW_DAYS } from '@/lib/messages';
import watermark from '@/components/brand/beepro-watermark.svg';

// ISR, làm mới 10 phút (spec mục 2).
export const revalidate = 600;

export const metadata = {
  alternates: { canonical: '/' },
};

export default async function HomePage() {
  // Lỗi API thì ném lỗi: Next giữ bản trang chủ cũ đã cache thay vì cache 10 phút một trang trống.
  const [latest, provinces] = await Promise.all([
    listCompanies({ sort: 'founded_desc', page: 1 }),
    getProvinces(),
  ]);
  const newest = (latest.items || []).slice(0, 20);
  // Số DN mới (hoạt động trong 30 ngày gần nhất) cho tiêu đề khối; không lấy được thì ẩn con số.
  const newTotal = await searchCompanies({ foundedFrom: daysAgoVN(NEW_WINDOW_DAYS) })
    .then((d) => d.total ?? null)
    .catch(() => null);

  // Hà Nội, TP Hồ Chí Minh đầu tiên; còn lại A–Z (bỏ tiền tố «TP» khi so) — lib/province-order.js.
  const sorted = sortProvinces(provinces);
  const totalCompanies = provinces.reduce((sum, p) => sum + (p.company_count || 0), 0);
  const latestNews = getArticles().slice(0, 3);
  const topProvinces = [...provinces]
    .filter((p) => p.company_count)
    .sort((a, b) => b.company_count - a.company_count)
    .slice(0, 4);

  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SITE_NAME,
          url: absoluteUrl('/'),
          potentialAction: {
            '@type': 'SearchAction',
            target: `${absoluteUrl('/tim-kiem')}?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        }}
      />
      {/* Mọi trang có BreadcrumbList (spec mục 7.1); trang chủ chỉ có một mục. */}
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: M.nav.home, item: absoluteUrl('/') },
          ],
        }}
      />
      {/* Thứ tự đúng spec 3.1: ô tìm → DN mới thành lập (mục 4) → ô quảng cáo (mục 6) → tỉnh/thành (mục 5) → ngành
          nghề. */}
      <main className="flex w-full flex-col">
        {/* Hero: mảng vàng thương hiệu nối liền dải vàng của header (ô tìm của header ẩn cho tới khi ô tìm lớn này
            cuộn khuất — data-hero-search). Chữ than trên vàng (8,3:1), căn trái cùng mép với logo và nội dung bên dưới.
            Hình con ong chìm (cắt từ logo gốc) chỉ hiện từ 1024px, nằm bên phải, không đè lên chữ. */}
        <section aria-labelledby="home-title" className="hero-sun relative z-20 bg-sun">
          {/* Hình ong nằm trong lớp riêng có overflow-hidden: khung hero KHÔNG được cắt (danh sách gợi ý của ô tìm
              phải tràn ra dưới mép hero). */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden max-lg:hidden"
          >
            <Image
              src={watermark}
              alt=""
              unoptimized
              className="absolute top-0 right-[max(-30px,calc(50%-640px))] w-[360px] opacity-25 select-none"
            />
          </div>
          <div className="site-wrap relative pt-6 pb-7 md:pt-10 md:pb-11">
            <h1
              id="home-title"
              className="text-[1.5625rem] leading-8 tracking-[-0.02em] text-pretty text-ink md:text-[2.5rem] md:leading-[3rem]"
            >
              {M.home.title}
            </h1>
            {/* Số DN chỉ hiện khi chạy dữ liệu thật: vài trăm DN giả trông như bản demo. */}
            {!USING_MOCK && provinces.length > 0 && (
              <p className="mt-2 text-[0.9375rem] leading-6 text-ink tabular-nums md:text-[1.0625rem] md:leading-[1.625rem]">
                {formatNumber(totalCompanies)} {M.home.statCompanies} · {provinces.length}{' '}
                {M.nav.provinces.toLowerCase()}
              </p>
            )}
            <div data-hero-search className="mt-5 max-w-[820px] md:mt-6">
              <SearchBox size="lg" autoFocusDesktop />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm text-ink">
              <span className="font-semibold">{M.home.quick}</span>
              {/* Tỉnh nhiều doanh nghiệp nhất (trước: 3 tỉnh đầu bảng chữ cái — An Giang trông như chọn ngẫu nhiên). */}
              {topProvinces.map((p, i) => (
                <Link
                  key={p.code}
                  href={`/tinh/${p.slug}`}
                  prefetch={false}
                  className={`hit-44 inline-flex min-h-8 items-center rounded-md bg-white/60 px-3 text-ink no-underline hover:bg-white hover:text-ink ${i >= 3 ? 'max-md:hidden' : ''}`}
                >
                  {p.name}
                </Link>
              ))}
              <AdvancedSearchLink className="ml-1 text-sm text-ink hover:text-chrome-2" />
            </div>
          </div>
        </section>

        {/* Phần dưới hero: cùng khung .site-wrap với header/hero → mép trái mọi khối x=120 ở 1440. Nhịp dọc: đầu trang
            48 (điện thoại 32), giữa các khối 48 (điện thoại 40). */}
        <div className="site-wrap flex flex-col gap-9 pt-7 pb-12 md:gap-10 md:pt-9 md:pb-16">
          {/* Khối DN mới (spec 3.1 mục 4: 20 DN mới nhất, thẻ DN mục 3.3; không phân trang, không link «Xem tất cả»):
              tiêu đề căn trái, dòng tóm tắt. */}
          <section aria-labelledby="new-title">
            <h2 id="new-title" className="block-title mb-1!">
              {M.home.newTitle}
            </h2>
            {/* Dòng tóm tắt dưới tiêu đề. Không có link «Xem tất cả» sang danh sách phân trang (chủ dự án yêu cầu
                25/11/2026: trang chủ không dẫn vào phân trang; trang DN mới vẫn vào được từ menu header). */}
            {newest.length > 0 && newTotal != null && (
              <p className="mb-3 text-sm leading-11 text-ink-2 md:mb-4 md:text-[0.9375rem]">
                <span className="font-semibold text-title tabular-nums">
                  {formatNumber(newTotal)}
                </span>{' '}
                {M.home.newCount}
              </p>
            )}
            {newest.length === 0 && <HomeEmpty text={M.home.emptyNew} />}
            {/* Cùng kiểu danh sách với trang DN mới / tỉnh / ngành: máy tính mỗi DN một hàng ngang (bảng), điện thoại
                mỗi DN một thẻ «Nhãn │ Giá trị». Không chèn quảng cáo (ô quảng cáo trang chủ nằm giữa các khối). */}
            {newest.length > 0 && (
              <MobileMore moreLabel={M.home.moreNew(Math.max(0, newest.length - 8))}>
                <CompanyList
                  items={newest}
                  ads={false}
                  headingLevel={3}
                  showNew={false}
                  mobileLimit={8}
                />
              </MobileMore>
            )}
          </section>

          {/* Ô quảng cáo giữa khối DN mới và khối tỉnh/thành (spec 3.1 mục 6, 5.4). */}
          <AdSlot slotId="home-mid" />

          {/* Tỉnh/thành, ngành nghề nằm cuối trang (chủ dự án yêu cầu 24/11/2026): trên nền trang, tiêu đề và chữ
              trong ô căn giữa. */}
          <section aria-labelledby="prov-title">
            <h2 id="prov-title" className="block-title">
              {M.home.provincesTitle}
            </h2>
            {sorted.length === 0 && <HomeEmpty text={M.home.emptyProvinces} />}
            {sorted.length > 0 && (
              <MobileMore moreLabel={M.home.moreProvinces(sorted.length)}>
                <ul className="browse-grid is-dense">
                  {sorted.map((p, i) => (
                    // Tỉnh nào cũng là link (tỉnh chưa có DN mở trang báo «chưa có doanh nghiệp»), không có ô xám.
                    <li key={p.code} className={`min-w-0 ${i >= 12 ? 'mobile-extra' : ''}`}>
                      <Link
                        href={`/tinh/${p.slug}`}
                        prefetch={false}
                        className={`browse-tile is-row ${p.company_count ? '' : 'is-zero'}`}
                      >
                        <span className="browse-name">{p.name}</span>
                        <span className="browse-count">
                          {formatNumber(p.company_count || 0)}
                          <span className="sr-only">{M.home.companiesSr}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </MobileMore>
            )}
          </section>

          {/* Ngành nghề: tên gọn (tên VSIC đầy đủ ở tooltip và trên trang ngành) để mọi ô hiện đủ chữ. */}
          <section aria-labelledby="ind-title">
            <h2 id="ind-title" className="block-title">
              {M.home.industriesTitle}
            </h2>
            <MobileMore moreLabel={M.home.moreIndustries}>
              <ul className="browse-grid">
                {POPULAR_INDUSTRIES.map((n, i) => (
                  <li key={n.code} className={`min-w-0 ${i >= 8 ? 'mobile-extra' : ''}`}>
                    <Link href={n.href} prefetch={false} className="browse-tile" title={n.name}>
                      <span className="browse-name">{n.short || n.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </MobileMore>
          </section>

          {/* Tin tức doanh nghiệp: 3 bài mới nhất (sau các khối của spec 3.1). */}
          {latestNews.length > 0 && (
            <section aria-labelledby="news-title">
              <div className="mb-4 flex items-center justify-between gap-4 md:mb-5">
                <h2 id="news-title" className="block-title mb-0!">
                  {M.news.homeTitle}
                </h2>
                <Link
                  href="/tin-tuc"
                  prefetch={false}
                  className="lnk-hover hit-44 inline-flex items-center text-sm font-semibold whitespace-nowrap text-ink no-underline"
                >
                  {M.news.viewAll} ›
                </Link>
              </div>
              <ArticleList articles={latestNews} headingLevel={3} />
            </section>
          )}
        </div>
      </main>
    </>
  );
}

// Khối trống khi API lỗi: câu thông báo + link tải lại (trang chủ là ISR — lần sau tải sẽ lấy bản mới).
function HomeEmpty({ text }) {
  return (
    <p className="flex flex-wrap items-center gap-x-4 px-4 py-4 text-body text-ink-2 md:px-[22px]">
      {text}
      <a href="" className="inline-flex min-h-11 items-center font-semibold">
        {M.home.retry}
      </a>
    </p>
  );
}
