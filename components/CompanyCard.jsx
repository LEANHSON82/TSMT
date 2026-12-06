import Link from 'next/link';
import { companyPath } from '@/lib/mst';
import { areaAddress, formatDate, shortAddress } from '@/lib/format';
import { M } from '@/lib/messages';
import StatusBadge from './StatusBadge';
import Highlight from './Highlight';

// Doanh nghiệp trong danh sách (spec mục 3.3: tên · MST · địa chỉ rút gọn · người đại diện · ngày hoạt động · tình
// trạng). KHÔNG BAO GIỜ hiện SĐT. Mỗi dạng chỉ đọc theo MỘT hướng:
//
//   Dạng bảng (variant="row" từ 1024px): MỘT hàng ngang, mỗi trường một cột thẳng hàng giữa các dòng (tiêu đề cột ở
//   đầu danh sách — CompanyList). Mắt đọc trái → phải. 1024–1279px bỏ cột Địa chỉ (không thì tên DN chỉ còn ~138px).
//     Tên DN │ Mã số thuế │ Người đại diện │ Địa chỉ │ Ngày hoạt động │ Tình trạng
//
//   Dạng thẻ (điện thoại, máy tính bảng): tên DN rồi 3 dòng CỐ ĐỊNH (gọn, ~3–4 DN mỗi màn hình; mọi thẻ cùng một
//   khuôn, mắt quét dọc được — người đại diện dài thì cắt «…», không đẩy trường khác xuống dòng):
//     CÔNG TY TNHH …
//     MST 0321352228   Đại diện NGÔ MINH CƯỜNG
//     Phường Hiệp Bình, TP Hồ Chí Minh
//     Hoạt động 11/11/2026   ✓ Đang hoạt động
//
// Một bộ phần tử (dl), đổi bố cục bằng CSS grid. Không tải trước trang DN (prefetch={false}). MST nằm trên lớp phủ
// link để vẫn bôi đen / chép được.
// variant: 'row' (CompanyList: bảng ≥ 1024px, thẻ dưới đó) | 'card' (luôn dạng thẻ).
// highlight: từ khoá tìm kiếm để tô sáng trong tên DN, MST, người đại diện.
// showNew: nhãn «MỚI» cho DN thành lập trong 7 ngày (tắt ở khối/trang «DN mới thành lập»).
// showProvince=false: địa chỉ rút gọn chỉ ghi phường/xã (trang theo tỉnh).
const NEW_DAYS = 7;
function isNew(foundedDate) {
  const t = Date.parse(foundedDate || '');
  return Number.isFinite(t) && Date.now() - t < NEW_DAYS * 86400000 && t <= Date.now() + 86400000;
}

/** Cột của dạng bảng — CompanyList dùng cùng giá trị cho hàng tiêu đề cột. */
// MST 120 (đủ MST chi nhánh 14 ký tự), tình trạng 124 (đủ «Ngừng hoạt động»), địa chỉ 226 (đủ «Phường …, TP Hồ Chí
// Minh»). 1024–1279px không có cột Địa chỉ: tên DN ~350px thay vì 138px.
export const TABLE_COLS =
  'lg:grid-cols-[minmax(0,1fr)_120px_minmax(0,150px)_96px_124px] xl:grid-cols-[minmax(0,1fr)_120px_minmax(0,150px)_minmax(0,226px)_96px_124px]';
/** Ô địa chỉ ở hàng tiêu đề cột / nền mờ: ẩn ở 1024–1279px như hàng dữ liệu. */
export const ADDRESS_COL = 'lg:hidden xl:block';

export default function CompanyCard({
  company: c,
  variant = 'card',
  headingLevel = 3,
  highlight,
  showNew = true,
  showProvince = true,
}) {
  const H = `h${headingLevel}`;
  const href = companyPath(c);
  // Địa chỉ rút gọn 1 dòng (spec 3.3) = phường/xã + tỉnh/thành; trang theo tỉnh: chỉ phường/xã (cả trang cùng tỉnh).
  const area =
    areaAddress(c.address, c.province?.name, { withProvince: showProvince }) ||
    shortAddress(c.address);
  const date = formatDate(c.founded_date);
  const fresh = showNew && isNew(c.founded_date);
  const phone = c.matched === 'phone';
  // Chỉ tô sáng ở trường đã khớp (API trả matched). Không có matched (trang danh sách) → tô như trước.
  const hl = (field) => (!c.matched || c.matched === field ? highlight : undefined);
  const table = variant === 'row';

  // Một trường. Thẻ: cặp «nhãn giá trị» trên một trong 3 dòng cố định (xem đầu file). Bảng (≥ 1024px): ô của cột, nhãn
  // chỉ cho trình đọc màn hình. card: class riêng dạng thẻ; col: vị trí cột dạng bảng.
  const field = (col, card = '', show = 'lg:block') =>
    `inline-flex min-w-0 max-w-full items-baseline gap-x-1.5 ${card} ${
      table ? `${show} lg:row-start-1 ${col}` : ''
    }`;
  const label = `flex-none text-sm leading-[1.375rem] text-muted ${table ? 'lg:sr-only' : ''}`;
  const value = `min-w-0 text-sm leading-[1.375rem] text-ink ${table ? 'lg:truncate' : ''}`;

  return (
    <article
      className={`group relative flex flex-wrap gap-x-4 gap-y-0.5 py-3 ${
        table
          ? `card-row px-4 transition-colors duration-150 md:px-5 lg:grid ${TABLE_COLS} lg:items-center lg:gap-x-4 lg:py-3`
          : ''
      }`}
    >
      <H
        className={`w-full min-w-0 text-base leading-6 font-semibold text-pretty ${
          table
            ? 'lg:col-start-1 lg:row-start-1 lg:flex lg:items-start lg:gap-2 lg:text-[0.9375rem] lg:leading-6'
            : ''
        }`}
      >
        {/* Bảng: tên tối đa 2 dòng, nhãn «Mới» bám cuối dòng 1 (flex) — không rơi xuống dòng riêng làm hàng cao thấp
            khác nhau. */}
        <span className={table ? 'lg:line-clamp-2 lg:min-w-0' : ''}>
          <Link
            href={href}
            prefetch={false}
            className="lnk text-brand after:absolute after:inset-0"
          >
            <Highlight text={c.name} query={hl('name')} />
          </Link>
        </span>
        {fresh && (
          <span
            className={`tag tag-new ml-2 align-[2px] ${table ? 'lg:mt-0.5 lg:ml-0 lg:flex-none' : ''}`}
          >
            {M.list.newBadge}
          </span>
        )}
        {phone && (
          <span
            className={`tag tag-brand ml-2 align-[1px] ${table ? 'lg:mt-0.5 lg:ml-0 lg:flex-none' : ''}`}
          >
            {M.search.matchedPhoneBadge}
          </span>
        )}
      </H>

      <dl className="contents">
        <div className={field('lg:col-start-2')}>
          <dt className={label}>{M.list.mstShort}</dt>
          {/* MST không bao giờ cắt (MST chi nhánh 14 ký tự vừa cột 132px). */}
          <dd className="relative z-10 min-w-0 text-sm leading-[1.375rem] font-semibold whitespace-nowrap text-ink tabular-nums">
            <Highlight text={c.mst} query={hl('mst')} />
          </dd>
        </div>
        <div className={field('lg:col-start-3', 'flex-1')}>
          <dt className={label}>{M.company.repShort}</dt>
          <dd className={`${value} truncate`} title={c.representative || undefined}>
            {c.representative ? (
              <Highlight text={c.representative} query={hl('representative')} />
            ) : (
              <span className="text-muted">—</span>
            )}
          </dd>
        </div>
        {/* Địa chỉ rút gọn một dòng (spec 3.3): phường/xã, tỉnh/thành — phân biệt DN trùng tên (01/12/2026; trước chỉ ghi
            tỉnh/thành). Địa chỉ đầy đủ ở tooltip. */}
        <div className={field('xl:col-start-4', 'basis-full', 'lg:hidden xl:block')}>
          <dt className="sr-only">{M.company.address}</dt>
          <dd className={`${value} text-ink-2`} title={table ? c.address : undefined}>
            {area || <span className="text-muted">—</span>}
          </dd>
        </div>
        <div className={field('lg:col-start-4 xl:col-start-5')}>
          <dt className={label}>{M.list.activeSince}</dt>
          <dd className={`${value} text-ink-2 tabular-nums`}>{date || '—'}</dd>
        </div>
        <div
          className={`${field('lg:col-start-5 xl:col-start-6')} ${table ? 'lg:justify-self-end' : ''}`}
        >
          <dt className="sr-only">{M.company.status}</dt>
          <dd className="min-w-0">
            <StatusBadge status={c.status} plain />
          </dd>
        </div>
      </dl>
    </article>
  );
}
