// Khoá cho lượt gọi nội bộ middleware → /api/mock (chỉ khi chạy mock). Route mock chỉ mở vài endpoint cho trình duyệt;
// middleware cần thêm chi tiết DN, danh sách, ngành để 301/404 nên gửi kèm header này để được đi qua.
// Giá trị: SHA-256 của LIST_GATE_SECRET (không gửi khoá gốc); không đặt biến → chuỗi ngẫu nhiên chung trong tiến trình.
import { createHash, randomBytes } from 'node:crypto';

export const MOCK_INTERNAL_HEADER = 'x-mock-internal';

const KEY = Symbol.for('tracuu.mockInternalToken');

export function mockInternalToken() {
  if (!globalThis[KEY]) {
    const secret = process.env.LIST_GATE_SECRET || randomBytes(32).toString('hex');
    globalThis[KEY] = createHash('sha256').update(`mock-internal:${secret}`).digest('hex');
  }
  return globalThis[KEY];
}
