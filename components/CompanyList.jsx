import CompanyCard, { ADDRESS_COL, TABLE_COLS } from './CompanyCard';
import { M } from '@/lib/messages';

/**
 * Danh sách DN dạng liệt kê gọn, 20 dòng/trang: một khung trắng, các dòng ngăn nhau bằng vạch mảnh.
 *   ≥ 1024px: bảng — hàng tiêu đề cột MỘT lần ở đầu (Doanh nghiệp · MST · Người đại diện · Địa chỉ · Ngày hoạt
 *            động · Tình trạng), mỗi DN đúng một hàng ngang.
 *   < 1024px: mỗi DN một thẻ, mỗi trường một dòng «Nhãn │ Giá trị» (xem CompanyCard).
 */
export default function CompanyList({
  items,
  highlight,
  showNew = true,
  showProvince = true,
  headingLevel = 2,
  mobileLimit, // số DN hiện sẵn trên điện thoại (phần còn lại «mobile-extra», mở bằng MobileMore)
}) {
  const th = 'text-meta font-semibold whitespace-nowrap text-ink-2';
  return (
    <div className="panel">
      <div
        aria-hidden="true"
        className={`hidden border-b border-line bg-white px-5 py-3 lg:grid lg:gap-x-4 ${TABLE_COLS}`}
      >
        <span className={th}>{M.list.colCompany}</span>
        <span className={th}>{M.company.mst}</span>
        <span className={th}>{M.company.representative}</span>
        <span className={`${th} ${ADDRESS_COL}`}>{M.company.address}</span>
        <span className={th}>{M.company.foundedDate}</span>
        <span className={`${th} text-right`}>{M.company.status}</span>
      </div>
      <ol>
        {items.map((c, i) => (
          <li
            key={c.mst}
            className={`border-b border-line-soft last:border-b-0 ${mobileLimit && i >= mobileLimit ? 'mobile-extra' : ''}`}
          >
            <CompanyCard
              company={c}
              variant="row"
              headingLevel={headingLevel}
              highlight={highlight}
              showNew={showNew}
              showProvince={showProvince}
            />
          </li>
        ))}
      </ol>
    </div>
  );
}
