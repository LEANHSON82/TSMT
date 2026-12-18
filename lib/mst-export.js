// Xuất bảng kết quả ra .xlsx trên trình duyệt. Mọi ô là chữ: MST giữ số 0 đầu, Excel không tự đổi thành số.
import { M } from './messages.js';
import { describe } from './tax-status.js';

const T = M.checker;

// Tạo một lần: dựng lại cho từng dòng thì bảng 200 dòng giật trên điện thoại.
const vnFormat = (options) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', ...options });
const TIME = vnFormat({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DATE = vnFormat({ day: '2-digit', month: '2-digit', year: 'numeric' });

/** «08:38 14/12/2026», giờ Việt Nam. */
export function formatCheckedAt(iso) {
  const at = new Date(iso);
  return `${TIME.format(at)} ${DATE.format(at)}`;
}

/** Các ô của một dòng, đúng thứ tự cột T.columns. */
export function rowValues(row) {
  return [
    row.mst,
    row.personal ? T.personal : row.name || '',
    row.address || '',
    row.taxOffice || '',
    describe(row).label,
    row.checkedAt ? formatCheckedAt(row.checkedAt) : '',
  ];
}

function buildSheet(rows, { mock = false } = {}) {
  const text = (value) => ({ value, type: String, format: '@' });
  const wrapped = (value) => ({ ...text(value), wrap: true, alignVertical: 'top' });
  return [
    T.columns.map((c) => ({ ...text(c), fontWeight: 'bold' })),
    ...rows.map((row) => rowValues(row).map((v) => (v ? wrapped(v) : null))),
    [],
    [text(T.disclaimer)],
    ...(mock ? [[text(T.mockNotice)]] : []),
  ];
}

const WIDTHS = [17, 42, 52, 30, 34, 18];

export async function resultsToXlsx(rows, options) {
  const { default: writeXlsx } = await import('write-excel-file/universal-single-thread');
  return writeXlsx(buildSheet(rows, options), {
    columns: WIDTHS.map((width) => ({ width })),
    stickyRowsCount: 1,
    sheet: T.sheetName,
  }).toBlob();
}

export async function downloadResults(rows, options) {
  const url = URL.createObjectURL(await resultsToXlsx(rows, options));
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  const a = document.createElement('a');
  a.href = url;
  a.download = `kiem-tra-mst-${day}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
