// Tên site và domain chưa chốt (spec mục 9.4) — đổi qua biến môi trường.
export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || 'BeePro';
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
);

export function absoluteUrl(path = '/') {
  return `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
}

// Trang là một sản phẩm của BeePro (chủ dự án chốt 29/11/2026). Thông tin pháp nhân lấy từ chân trang beepro.vn —
// đổi ở đây là đổi mọi nơi (thanh trên cùng, chân trang, khối dịch vụ, quảng cáo nhà).
export const BEEPRO = {
  name: 'BeePro',
  slogan: 'Đồng hành tận tâm!',
  url: 'https://beepro.vn',
  legalName: 'CÔNG TY TNHH DỊCH VỤ KẾ TOÁN QUỐC TẾ BEE PRO',
  taxCode: '0110866338',
  address: 'Tầng 12A, Toà nhà Việt Tower, Số 1 Thái Hà, Phường Đống Đa, TP. Hà Nội',
  offices: 'Hà Nội · TP. Hồ Chí Minh · Đà Nẵng · Hải Phòng',
  hotline: '1800 0020',
  hotlineHref: 'tel:18000020',
  email: 'hotro@beepro.vn',
};
