// Khoá cho lượt gọi nội bộ middleware → /api/mock (chỉ khi chạy mock). Route mock chỉ mở vài endpoint cho trình duyệt;
// middleware cần thêm chi tiết DN, danh sách, ngành để 301/404 nên gửi kèm header này để được đi qua.
// Giá trị: chuỗi ngẫu nhiên chung trong tiến trình (globalThis: middleware và route là hai bundle khác nhau).
import { randomBytes } from 'node:crypto';

export const MOCK_INTERNAL_HEADER = 'x-mock-internal';

const KEY = Symbol.for('tracuu.mockInternalToken');

export function mockInternalToken() {
  if (!globalThis[KEY]) {
    globalThis[KEY] = randomBytes(32).toString('hex');
  }
  return globalThis[KEY];
}
