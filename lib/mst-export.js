// Format and export results to Excel.

import { M } from './messages.js';
import { describe } from './tax-status.js';

const T = M.checker;

const vnFormat = (options) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', ...options });
const TIME = vnFormat({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const DATE = vnFormat({ day: '2-digit', month: '2-digit', year: 'numeric' });

export function formatCheckedAt(iso) {
  const at = new Date(iso);
  return `${TIME.format(at)} ${DATE.format(at)}`;
}

export function commonCheckedAt(rows) {
  const times = new Set(rows.map((r) => (r.checkedAt ? formatCheckedAt(r.checkedAt) : '')));
  return times.size === 1 ? [...times][0] : '';
}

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
