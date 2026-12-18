// Nguồn tình trạng MST. CHỈ dùng ở máy chủ.
//   TAX_SOURCE=mock  dữ liệu giả lập (dev tự bật; giao diện luôn ghi rõ «Dữ liệu giả lập»).
//   TAX_SOURCE=gdt   cổng hoá đơn điện tử, cần GDT_TOKEN (lib/gdt-client.js).
//   TAX_SOURCE=tracuunnt  cổng tra cứu công khai của Cục Thuế, có captcha, chậm → chạy nền (lib/mst-jobs.js).
//   Để trống ở production, hoặc gdt mà thiếu token → mọi mã là «Chưa kiểm tra được».
import { createGdtClient } from './gdt-client.js';
import { readStoredToken } from './gdt-token-store.js';
import { refreshStoredToken } from './gdt-token-refresh.js';
import { createJobs } from './mst-jobs.js';
import { rowFromTaxOffice } from './tax-status.js';
import { createTracuunntClient } from './tracuunnt-client.js';

/** Một client, một hàng đợi cho cả tiến trình (chung cache và giới hạn luồng), sống qua lần nạp lại mã khi dev. */
function gdtClient() {
  return (globalThis.__gdtClient ??= createGdtClient({
    // Đọc lại mỗi lần gọi: cron cập nhật tệp token thì máy chủ dùng ngay, không cần khởi động lại.
    token: () => readStoredToken() || process.env.GDT_TOKEN || '',
    // Gặp 401 thì tự đăng nhập lấy token mới (nếu có tài khoản trong biến môi trường/.env.local).
    refreshToken: async () => {
      if (!process.env.GDT_USERNAME || !process.env.GDT_PASSWORD) return '';
      return refreshStoredToken();
    },
  }));
}

/** Hàng đợi của nguồn chậm (tracuunnt); null nếu nguồn đang dùng trả ngay. */
export function taxJobs(env = process.env) {
  if (taxSource(env) !== 'tracuunnt') return null;
  return (globalThis.__mstJobs ??= createJobs({ check: createTracuunntClient().check }));
}

export function taxSource(env = process.env) {
  if (env.TAX_SOURCE === 'mock') return 'mock';
  if (env.TAX_SOURCE === 'tracuunnt') return 'tracuunnt';
  if (env.TAX_SOURCE === 'gdt') {
    // Ở máy chủ production có thể chỉ còn tệp token do cron ghi (biến môi trường cũ vẫn còn nhưng đọc tệp là mới nhất).
    const hasToken = Boolean(env.GDT_TOKEN) || (env === process.env && Boolean(readStoredToken()));
    return hasToken ? 'gdt' : '';
  }
  return !env.TAX_SOURCE && env.NODE_ENV !== 'production' ? 'mock' : '';
}

/** Nguồn trả ngay. codes: MST đã kiểm hợp lệ. → { rows, mock } */
export async function checkCodes(codes, env = process.env) {
  const source = taxSource(env);
  const checkedAt = new Date().toISOString();
  if (source === 'gdt') return { rows: await gdtClient().checkAll(codes), mock: false };
  if (source !== 'mock')
    return { rows: codes.map((mst) => ({ mst, result: 'unchecked', checkedAt })), mock: false };
  const { mockTaxOffice } = await import('../mocks/tax-office.js');
  const rows = codes.map((mst, i) => rowFromTaxOffice(mst, mockTaxOffice(mst, i), checkedAt));
  return { rows, mock: true };
}
