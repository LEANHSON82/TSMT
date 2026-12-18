import Link from 'next/link';
import { formatDate, formatMoney, formatMoneyWords, isPostMergerAddress } from '@/lib/format';
import { M } from '@/lib/messages';
import CopyButton from './CopyButton';
import PhoneReveal from './PhoneReveal';
import { companyPath } from '@/lib/mst';
import {
  IconBanknote,
  IconBuilding,
  IconCalendar,
  IconChevronRight,
  IconLandmark,
  IconLayers,
  IconMail,
  IconMap,
  IconMapPin,
  IconPhone,
  IconUser,
} from './Icons';

const IconArrow = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className="flex-none transition-transform duration-150 group-hover:translate-x-0.5"
  >
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

// Hành động của một ô (Sao chép, Xem bản đồ, Đại diện của N DN): chữ xanh đậm 14px + icon, ở chân ô. Vùng bấm 44px
// bằng py-3 + margin âm -my-3 → không làm ô cao thêm.
const ACT =
  'lnk-hover group inline-flex items-center gap-1.5 py-3 -my-3 text-sm leading-5 font-semibold text-brand no-underline';
const COPY_FIX = '-my-3! py-3 leading-5';

// Thông tin DN (spec mục 3.4 — đúng thứ tự trường, mỗi trường có icon; trường trống thì ẩn): MỘT bảng nhãn trái (icon +
// nhãn) – giá trị phải, kẻ ngang mảnh, đọc thẳng một cột như bảng của masothue (trước là 8 ô rời, mắt phải nhảy chéo).
// Hành động (Sao chép, Xem bản đồ…) nằm ngay dưới giá trị, căn cùng mép với giá trị. Điện thoại: nhãn trên, giá trị
// dưới (thụt bằng icon). MST và tình trạng nằm ở đầu khung, ngay dưới tên DN (app/[mstSlug]/page.js).
function Row({ icon: Icon, label, children, action }) {
  return (
    <div className="border-t border-line-soft px-4 py-3 first:border-t-0 md:grid md:grid-cols-[224px_minmax(0,1fr)] md:gap-x-3 md:px-6">
      <dt className="flex items-center gap-2.5 self-start text-sm leading-6 text-ink-2">
        {Icon && <Icon size={18} className="flex-none text-[#a08a4e]" />}
        {label}
      </dt>
      <dd className="mt-0.5 min-w-0 pl-7 text-[0.9375rem] leading-6 break-words text-ink md:mt-0 md:pl-0">
        {children}
        {action && <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1">{action}</div>}
      </dd>
    </div>
  );
}

export default function CompanyInfoTable({ company: c, parent }) {
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.address || '')}`;
  const repHref = `/tim-kiem?q=${encodeURIComponent(c.representative || '')}`;
  return (
    <dl>
      {c.parent_mst && (
        <Row icon={IconBuilding} label={M.company.parent}>
          <Link
            href={parent ? companyPath(parent) : `/${c.parent_mst}`}
            className="inline-flex items-center gap-1 font-semibold no-underline"
          >
            <span className="lnk">{parent?.name || c.parent_mst}</span>
            <IconChevronRight size={16} strokeWidth={2.2} className="flex-none text-muted" />
          </Link>
          {/* Dòng riêng: «· MST …» bị đẩy xuống dòng thì dấu «·» đứng đầu dòng. */}
          <span className="block text-sm text-muted">
            MST <span className="tabular-nums">{c.parent_mst}</span>
          </span>
        </Row>
      )}

      {c.address && (
        <Row
          icon={IconMapPin}
          label={M.company.address}
          action={
            // Sao chép nhanh địa chỉ (dán vào hoá đơn, hợp đồng) + mở bản đồ.
            <>
              <CopyButton
                text={c.address}
                label={M.company.copyAddress}
                variant="text"
                className={COPY_FIX}
              />
              <a href={mapUrl} target="_blank" rel="noopener noreferrer" className={ACT}>
                <IconMap size={18} className="flex-none" />
                {M.company.viewMap}
              </a>
            </>
          }
        >
          {c.address}
          {/* Địa chỉ đã theo phường/xã, tỉnh mới (01/07/2025) → ghi rõ, người đọc khỏi đối chiếu địa chỉ cũ. */}
          {isPostMergerAddress(c.address, c.province?.name) && (
            <span className="text-sm whitespace-nowrap text-muted"> ({M.company.afterMerger})</span>
          )}
        </Row>
      )}

      {c.representative && (
        <Row
          icon={IconUser}
          label={M.company.representative}
          action={
            // Người này (cùng họ tên) đại diện thêm DN khác: link xem tất cả (API trả representative_company_count).
            c.representative_company_count > 1 ? (
              <Link
                href={`${repHref}&theo=dai-dien`}
                prefetch={false}
                rel="nofollow"
                className={ACT}
              >
                {M.company.repCompanies(c.representative_company_count)}
                <IconArrow />
              </Link>
            ) : null
          }
        >
          {/* Vùng bấm 44px (spec 7.3) bằng padding + margin âm — dòng không cao thêm. */}
          <Link
            href={repHref}
            prefetch={false}
            rel="nofollow"
            className="-my-2.5 inline-flex items-center gap-1 py-2.5 font-semibold text-brand no-underline"
          >
            <span className="lnk">{c.representative}</span>
            {/* Dấu «›»: cho biết đây là link (không gạch chân; điện thoại không có rê chuột). */}
            <IconChevronRight size={16} strokeWidth={2.2} className="flex-none text-muted" />
          </Link>
        </Row>
      )}

      <Row icon={IconPhone} label={M.company.phone}>
        <PhoneReveal
          mst={c.mst}
          hasPhone={c.has_phone}
          phoneHidden={c.phone_hidden}
          masked={c.phone_masked}
        />
      </Row>

      {/* Email: chờ owner chốt có áp luồng quảng cáo giống SĐT hay không (spec mục 9.4). */}
      {c.email && (
        <Row
          icon={IconMail}
          label={M.company.email}
          action={
            <CopyButton
              text={c.email}
              label={M.company.copyEmail}
              variant="text"
              className={COPY_FIX}
            />
          }
        >
          <a href={`mailto:${c.email}`} className="-my-3 inline-block py-3 break-all no-underline">
            <span className="lnk">{c.email}</span>
          </a>
        </Row>
      )}
      {c.founded_date && (
        <Row icon={IconCalendar} label={M.company.foundedDate}>
          <span className="tabular-nums">{formatDate(c.founded_date)}</span>
        </Row>
      )}
      {c.tax_office && (
        <Row icon={IconLandmark} label={M.company.taxOffice}>
          {c.tax_office}
        </Row>
      )}
      {c.business_type && (
        <Row icon={IconLayers} label={M.company.businessType}>
          {c.business_type}
        </Row>
      )}
      {c.capital ? (
        <Row icon={IconBanknote} label={M.company.capital}>
          <span className="tabular-nums">{formatMoney(c.capital)}</span>{' '}
          <span className="text-sm text-muted">({formatMoneyWords(c.capital)})</span>
        </Row>
      ) : null}
    </dl>
  );
}
