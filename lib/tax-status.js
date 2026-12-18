// Tình trạng MST theo mã «tthai» của cổng thuế → chữ hiển thị và mức (bảng trong bản giao việc 13/12/2026).
// Một dòng kết quả: { mst, result, status?, name?, address?, taxOffice?, personal?, checkedAt }
//   result: 'found' | 'not_found' | 'unchecked' (cổng lỗi, bị chặn, hết giờ…) | 'pending' (đang chờ tra)

export const STATUS_CODES = {
  active: '00',
  closed: '01',
  stopped: '03',
  suspended: '05',
  moved: '06',
};

const STATUSES = {
  '00': { label: 'Đang hoạt động', level: 'normal' },
  '01': { label: 'Đã chấm dứt hiệu lực MST', level: 'risk' },
  '03': { label: 'Ngừng hoạt động, chưa hoàn thành thủ tục chấm dứt MST', level: 'risk' },
  '05': { label: 'Tạm ngừng kinh doanh có thời hạn', level: 'attention' },
  '06': { label: 'Không hoạt động tại địa chỉ đã đăng ký', level: 'risk' },
};

/** { label, level }; level: 'risk' | 'attention' | 'unknown' | 'unchecked' | 'normal' | 'pending' */
export function describe(row) {
  if (row.result === 'pending') return { label: 'Đang chờ', level: 'pending' };
  if (row.result === 'unchecked') return { label: 'Chưa kiểm tra được', level: 'unchecked' };
  if (row.result === 'not_found') return { label: 'Không tìm thấy MST', level: 'risk' };
  return Object.hasOwn(STATUSES, row.status ?? '')
    ? STATUSES[row.status]
    : { label: 'Chưa xác định', level: 'unknown' };
}

const ORDER = ['risk', 'attention', 'unknown', 'unchecked', 'normal', 'pending'];

/** Dòng có vấn đề lên đầu; cùng mức thì giữ thứ tự người dùng nhập. */
export function sortRows(rows) {
  return [...rows].sort(
    (a, b) => ORDER.indexOf(describe(a).level) - ORDER.indexOf(describe(b).level),
  );
}

export const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Lọc theo mức («all» = mọi mức) và theo MST, tên hoặc địa chỉ, không phân biệt dấu và chữ hoa. */
export function filterRows(rows, { level = 'all', q = '' } = {}) {
  const text = plain(q);
  const code = text.replace(/[\s.]/g, '');
  return rows.filter(
    (row) =>
      (level === 'all' || describe(row).level === level) &&
      (!text ||
        row.mst.includes(code) ||
        [row.name, row.address].some((v) => plain(v || '').includes(text))),
  );
}

/**
 * Dữ liệu cổng thuế trả về (HTTP 200) → dòng kết quả.
 * Mọi trường null = MST không tồn tại. Trả mã khác mã đã hỏi → coi như chưa kiểm tra được, không gán nhầm công ty.
 * Hộ kinh doanh, cá nhân (loainnt = HKD_CN): bỏ tên và địa chỉ ngay ở máy chủ.
 */
export function rowFromTaxOffice(mst, data, checkedAt) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !('mst' in data))
    return { mst, result: 'unchecked', checkedAt };
  if (!data.mst) {
    const blank = Object.values(data).every((v) => v === null || v === '');
    return { mst, result: blank ? 'not_found' : 'unchecked', checkedAt };
  }
  const digits = (s) => String(s).replace(/\D/g, '');
  if (digits(data.mst) !== digits(mst)) return { mst, result: 'unchecked', checkedAt };
  const status = String(data.tthai ?? '');
  if (!Object.hasOwn(STATUSES, status))
    console.warn(
      'Cổng thuế trả mã tình trạng lạ:',
      JSON.stringify(status.slice(0, 20)),
      String(data.tthaiten ?? '').slice(0, 100), // chữ của cổng, để bổ sung bảng sau
    );
  const row = { mst, result: 'found', status, taxOffice: data.tencqt || '', checkedAt };
  if (data.loainnt === 'HKD_CN') return { ...row, personal: true };
  return {
    ...row,
    name: data.tennnt || '',
    address: [data.dctsdchi, data.dctsxaten, data.dctshuyenten, data.dctstinhten]
      .filter(Boolean)
      .join(', '),
  };
}
