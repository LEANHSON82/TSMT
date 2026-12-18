// Trang chi tiết doanh nghiệp /{mst}-{slug} và chi nhánh /{mst}-{sss}-{slug} (spec mục 2, 3.4).
// ISR 24 giờ. /{mst} hoặc slug sai → redirect vĩnh viễn về URL chuẩn.
// MST sai định dạng → 404 luôn, không gọi API. MST không tồn tại → 404.
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import AdSlot from '@/components/AdSlot';
import CompanyInfoTable from '@/components/CompanyInfoTable';
import IndustryTable from '@/components/IndustryTable';
import JsonLd from '@/components/JsonLd';
import PageHero, { PAGE_H1 } from '@/components/PageHero';
import SectionHeader from '@/components/SectionHeader';
import CopyButton from '@/components/CopyButton';
import StatusBadge from '@/components/StatusBadge';
import TrackOnMount from '@/components/TrackOnMount';
import { IconAlert } from '@/components/Icons';
import { getCompany, getRelatedCompanies } from '@/lib/api';
import { areaAddress, formatDate, formatDateTime, invoiceText, truncate } from '@/lib/format';
import { M } from '@/lib/messages';
import { companyPath, parseMstSlug } from '@/lib/mst';
import { SITE_NAME, absoluteUrl } from '@/lib/site';

export const revalidate = 86400;
export const dynamicParams = true;
export async function generateStaticParams() {
  return []; // render khi có lượt truy cập đầu tiên rồi cache (ISR)
}

const loadCompany = cache(async (mst) => getCompany(mst));

async function resolve(params) {
  const { mstSlug } = await params;
  const parsed = parseMstSlug(mstSlug);
  if (!parsed) notFound();
  const company = await loadCompany(parsed.mst);
  if (company) return { parsed, company };
  // Không có chi nhánh này → thử đọc là DN có slug bắt đầu bằng 3 chữ số (lib/mst.js).
  const alt = parsed.alt && (await loadCompany(parsed.alt.mst));
  if (alt && (alt.slug || '') === parsed.alt.slug) return { parsed: parsed.alt, company: alt };
  notFound();
}

/** <title>: «{Tên DN} - MST {mst} | [TênSite]», tối đa 65 ký tự (spec 7.1). */
function pageTitle(c) {
  const suffix = ` - MST ${c.mst} | ${SITE_NAME}`;
  return `${truncate(c.name, Math.max(20, 65 - suffix.length))}${suffix}`;
}

function pageDescription(c) {
  const founded = formatDate(c.founded_date);
  const full = M.company.metaDescription(c, founded, c.address);
  if (full.length <= 155) return full;
  const address = areaAddress(c.address, c.province?.name);
  return truncate(M.company.metaDescription(c, founded, address), 155);
}

export async function generateMetadata({ params }) {
  const { company: c } = await resolve(params);
  const path = companyPath(c);
  return {
    title: { absolute: pageTitle(c) },
    description: pageDescription(c),
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      title: c.name,
      description: pageDescription(c),
      url: path,
      siteName: SITE_NAME,
      locale: 'vi_VN',
      // Khai openGraph ở trang thì Next thay cả khối → ghi lại ảnh chung (app/opengraph-image.png).
      images: [{ url: '/opengraph-image.png', width: 1200, height: 630 }],
    },
  };
}

export default async function CompanyPage({ params }) {
  const { parsed, company: c } = await resolve(params);
  const canonical = companyPath(c);
  if (parsed.slug !== (c.slug || '')) permanentRedirect(canonical);

  const [related, parent] = await Promise.all([
    getRelatedCompanies(c.mst, 10),
    c.parent_mst ? loadCompany(c.parent_mst).catch(() => null) : null,
  ]);

  // JSON-LD Organization — KHÔNG có telephone (spec mục 7.1).
  const orgLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: c.name,
    ...(c.name_en || c.name_short
      ? { alternateName: [c.name_en, c.name_short].filter(Boolean) }
      : {}),
    taxID: c.mst,
    ...(c.address
      ? {
          address: {
            '@type': 'PostalAddress',
            streetAddress: c.address,
            addressRegion: c.province?.name,
            addressCountry: 'VN',
          },
        }
      : {}),
    ...(c.founded_date ? { foundingDate: c.founded_date } : {}),
    url: absoluteUrl(canonical),
    ...(parent
      ? { parentOrganization: { '@type': 'Organization', name: parent.name, taxID: parent.mst } }
      : {}),
  };

  return (
    // <main> bọc toàn bộ nội dung (H1, bảng thông tin…) — landmark «nội dung chính» không bỏ sót phần quan trọng nhất.
    <main className="pb-12 md:pb-16">
      <JsonLd data={orgLd} />
      <TrackOnMount name="view_company" params={{ mst: c.mst, province: c.province?.slug }} />

      {/* Spec 3.4, đúng thứ tự: tên DN (H1 + tên quốc tế / viết tắt + tình trạng) → khung «Thông tin doanh
          nghiệp» (bảng thông tin) rộng hết khung → quảng cáo dưới bảng → cột chính (ngành nghề + dòng cập
          nhật, DN cùng ngành) cạnh cột phải 300×600. Cột phải bắt đầu dưới bảng thông tin để ô quảng cáo không nằm
          sát nút «Xem số điện thoại». */}
      {/* Đầu trang: breadcrumb. Tên DN, MST, tình trạng nằm ở đầu khung «Thông tin doanh nghiệp» bên dưới. */}
      <PageHero
        className="pb-0! md:pb-0!"
        breadcrumb={[
          ...(c.province ? [{ name: c.province.name, href: `/tinh/${c.province.slug}` }] : []),
          { name: c.name },
        ]}
      />

      {/* DN ngừng hoạt động / đã đóng MST: cảnh báo rõ ngay dưới tên (kế toán không xuất hoá đơn nhầm). Nhãn tình trạng
          vẫn xám theo spec 3.3; khung cảnh báo là thông báo riêng. */}
      {c.status && c.status.code !== 'active' && (
        <div className="site-wrap">
          <p
            role="note"
            className={`mt-1 flex items-start gap-2.5 rounded-lg border px-4 py-3 text-[0.9375rem] leading-6 ${
              c.status.code === 'closed'
                ? 'border-[#fecdca] bg-[#fef3f2] text-[#b42318]'
                : 'border-[#fedf89] bg-[#fffaeb] text-[#93370d]'
            }`}
          >
            <IconAlert size={20} className="mt-0.5 flex-none" />
            <span>
              <strong className="font-semibold">{M.company.statusWarnTitle(c.status.code)}</strong>{' '}
              {c.status.code === 'closed'
                ? M.company.statusWarnClosed
                : M.company.statusWarnSuspended}
            </span>
          </p>
        </div>
      )}

      <div className="site-wrap">
        {/* Một khung trắng như tờ hồ sơ: đầu khung là tên DN (H1) + mã số thuế (nút sao chép) + tình trạng — ba thứ
            người tra cần nhất; dưới là bảng thông tin nhãn trái – giá trị phải. */}
        <section aria-labelledby="info-title" className="panel mt-3 md:mt-4">
          <div className="border-b border-line px-4 pt-4 pb-4 md:px-6 md:pt-5">
            <h1 className={PAGE_H1}>{c.name}</h1>
            {/* Dòng phụ dưới H1 (spec 3.4 mục 2): tên quốc tế, tên viết tắt. */}
            {(c.name_en || c.name_short) && (
              <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-0.5 text-sm leading-[1.375rem] text-ink-2">
                {c.name_en && (
                  <div className="min-w-0">
                    <dt className="sr-only">{M.company.nameEn}</dt>
                    <dd className="break-words">{c.name_en}</dd>
                  </div>
                )}
                {c.name_short && c.name_short !== c.name_en && (
                  <div className="min-w-0">
                    <dt className="sr-only">{M.company.nameShort}</dt>
                    <dd className="break-words">{c.name_short}</dd>
                  </div>
                )}
              </dl>
            )}
            <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="text-sm text-ink-2" aria-hidden="true">
                {M.company.mst}
              </span>
              <span className="text-[1.25rem] leading-7 font-bold tracking-[0.01em] text-ink tabular-nums">
                <span className="sr-only">{M.company.mst}: </span>
                {c.mst}
              </span>
              <CopyButton
                text={c.mst}
                label={M.company.copyMst}
                variant="text"
                className="-my-3! py-3 leading-5"
              />
              {c.status && (
                <span>
                  <span className="sr-only">{M.company.status}: </span>
                  <StatusBadge status={c.status} />
                </span>
              )}
            </p>
            {/* Tên + MST + địa chỉ một lần bấm, dán thẳng vào phần mềm hoá đơn (việc kế toán tra MST hay làm nhất). */}
            <CopyButton
              text={invoiceText(c)}
              label={M.company.copyInvoice}
              variant="outline"
              className="mt-3"
            />
          </div>
          <h2 id="info-title" className="sr-only">
            {M.company.info}
          </h2>
          <CompanyInfoTable company={c} parent={parent} />
        </section>

        <AdSlot slotId="detail-below-info" className="mt-5 md:mt-6" />

        {/* Khối sau: tiêu đề đặt ngoài khung (như «Officers» của BizLookup), khung trắng bên dưới. */}
        <div className="rail-grid-lg mt-6 md:mt-8">
          <div className="flex min-w-0 flex-col gap-6 md:gap-8">
            {c.industries?.length > 0 ? (
              <section aria-labelledby="ind-title">
                <div className="panel">
                  <SectionHeader
                    id="ind-title"
                    title={M.company.industries}
                    meta={M.company.industryCount(c.industries.length)}
                  />
                  <IndustryTable industries={c.industries} />
                  <UpdatedLine c={c} />
                </div>
              </section>
            ) : (
              <div className="card">
                <UpdatedLine c={c} first />
              </div>
            )}
            {/* Nằm trong cột chính, dưới ngành nghề (trước đây rộng hết khung bên dưới → cột chính ngắn hơn cột quảng cáo,
                    để trống ~600px bên trái ô 300×600 — đánh giá 30/11/2026). */}
            {related.length > 0 && (
              <section aria-labelledby="rel-title">
                {/* Mỗi DN một hàng ngang (không nhãn, xem RelatedRow). Chỉ hiện RELATED_SHOWN DN; còn nữa thì nút sang trang tỉnh. */}
                <div className="panel">
                  <SectionHeader id="rel-title" title={M.company.related(c.province?.name || '')} />
                  <ul>
                    {related.slice(0, RELATED_SHOWN).map((r) => (
                      <RelatedRow key={r.mst} r={r} />
                    ))}
                  </ul>
                </div>
                {related.length > RELATED_SHOWN && c.province?.slug && (
                  <p className="mt-3">
                    <Link
                      href={`/tinh/${c.province.slug}`}
                      prefetch={false}
                      className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-line-strong bg-white px-4 text-sm font-semibold text-brand no-underline hover:border-brand"
                    >
                      {M.company.relatedMore(c.province.name)} <span aria-hidden="true">→</span>
                    </Link>
                  </p>
                )}
              </section>
            )}
          </div>

          {/* Cột phải (từ 1024px): ô quảng cáo 300×600 dính khi cuộn (chưa có quảng cáo ngoài thì là ô giới thiệu BeePro).
              Bỏ khối «Dịch vụ BeePro» (01/12/2026): một trang mời tư vấn 3 lần trông như trang bán dịch vụ. */}
          <AdSlot slotId="detail-rail" variant="rail" className="self-stretch" />
        </div>
      </div>
    </main>
  );
}

// Dòng «Cập nhật lần cuối … · Yêu cầu ẩn/sửa thông tin» (spec 3.4 mục 5) ở chân khung ngành nghề.
function UpdatedLine({ c, first = false }) {
  return (
    <p
      className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-0 px-4 py-1.5 text-meta text-muted md:px-[22px] ${first ? '' : 'border-t border-line-soft'}`}
    >
      <span className="tabular-nums">
        {M.company.updatedAt}: {formatDateTime(c.updated_at)}
      </span>
      <Link
        href={`/yeu-cau-cap-nhat?mst=${encodeURIComponent(c.mst)}`}
        className="lnk-hover inline-flex min-h-11 items-center font-semibold no-underline"
      >
        {M.company.requestUpdate} ›
      </Link>
    </p>
  );
}

const RELATED_SHOWN = 5;

/**
 * Một DN trong khối «cùng ngành tại tỉnh», mọi thông tin trên MỘT hàng ngang, không ghi nhãn (tiết kiệm chỗ):
 *   ≥ 1024px: các cột tên · MST · người đại diện · tỉnh/thành · ngày hoạt động · tình trạng.
 *   < 1024px: tên một dòng, rồi các giá trị nối nhau bằng «·». Cả hàng bấm được (lớp phủ của link tên). Đủ trường
 *   thẻ DN (spec 3.3).
 */
function RelatedRow({ r }) {
  return (
    <li className="related-row relative border-b border-line-soft px-4 py-2.5 transition-colors duration-150 last:border-b-0 md:px-5">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5 text-sm leading-6 text-ink-2 xl:grid xl:grid-cols-[minmax(0,1fr)_112px_minmax(0,150px)_92px_124px] xl:gap-x-4">
        <h3 className="w-full min-w-0 text-base font-semibold text-pretty xl:line-clamp-2 xl:w-auto xl:text-[0.9375rem] xl:leading-6">
          <Link
            href={companyPath(r)}
            prefetch={false}
            title={r.name}
            className="lnk text-brand after:absolute after:inset-0"
          >
            {r.name}
          </Link>
        </h3>
        <span className="font-semibold text-ink tabular-nums">{r.mst}</span>
        {r.representative && (
          // Dưới 1280px: tên người dài thì cắt «…» thay vì đẩy ngày / tình trạng xuống dòng — mọi hàng cùng khuôn.
          <span className="min-w-0 flex-1 truncate xl:flex-none" title={r.representative}>
            {r.representative}
          </span>
        )}
        <span className="tabular-nums">{formatDate(r.founded_date) || '—'}</span>
        <span className="xl:justify-self-end">
          <StatusBadge status={r.status} plain />
        </span>
      </div>
    </li>
  );
}
