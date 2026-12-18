// Đọc file Excel / CSV ngay trên trình duyệt để lấy cột MST. File KHÔNG gửi lên máy chủ; chỉ danh sách mã được gửi đi.
// Kiểm từng mã ở lib/mst-list.js.
import { parseMstList } from './mst-list.js';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const ACCEPT = '.xlsx,.csv,.txt';

/** code: 'too_big' | 'old_excel' | 'format' | 'broken' | 'empty' */
class MstFileError extends Error {
  constructor(code) {
    super(code);
    this.name = 'MstFileError';
    this.code = code;
  }
}

const HEADER_ROWS = 30; // bảng kê hoá đơn có vài dòng tiêu đề trước hàng tên cột
const plain = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const IS_MST_HEADER = /\bmst\b|ma so thue|\bma thue\b|\btax ?(code|id)\b/;
// Bảng kê có cả hai bên: cần nhà cung cấp, tức bên bán.
const SELLER = /\bban\b|nha cung cap|\bncc\b|xuat hang|seller|supplier|vendor/;
const BUYER = /\bmua\b|nhan hang|khach hang|buyer|customer/;

const cellText = (cell) =>
  cell == null || cell instanceof Date ? '' : String(cell).replace(/\s+/g, ' ').trim();

const found = (cells) => {
  const { codes, errors } = parseMstList(cells);
  return { valid: codes.length, any: codes.length + errors.length };
};

/**
 * Chọn cột MST trong bảng: theo tên cột trước, không có thì cột có nhiều mã hợp lệ nhất.
 * → { cells: [chuỗi], column: tên cột hoặc '' }
 */
export function pickMstCells(rows) {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const columnCells = (c, from = 0) =>
    rows
      .slice(from)
      .map((row) => cellText(row[c]))
      .filter(Boolean);

  let named = null; // cột có tên «MST» nhưng chưa thấy mã đúng: có thể chỉ là dòng tiêu đề bảng
  for (let r = 0; r < Math.min(rows.length, HEADER_ROWS); r += 1) {
    const headers = rows[r]
      .map((cell, c) => ({ c, label: cellText(cell), key: plain(cellText(cell)) }))
      .filter((h) => IS_MST_HEADER.test(h.key) && h.label.length <= 60 && !/\d{9}/.test(h.label));
    const best = headers.find((h) => SELLER.test(h.key)) || headers.find((h) => !BUYER.test(h.key));
    const header = best || headers[0];
    if (header) {
      const cells = columnCells(header.c, r + 1);
      const { valid, any } = found(cells);
      if (valid) return { cells, column: header.label };
      if (any) named ??= { cells, column: header.label };
    }
  }

  let best = { valid: 0, cells: null };
  for (let c = 0; c < width; c += 1) {
    const cells = columnCells(c);
    const { valid } = found(cells);
    if (valid > best.valid) best = { valid, cells };
  }
  if (best.cells) return { cells: best.cells, column: '' };
  if (named) return named;
  // Không cột nào có mã đúng: giữ cả dòng (cách bằng tab) để phần kiểm mã báo lỗi từng mã.
  return { cells: rows.map((row) => row.map(cellText).join('\t')), column: '' };
}

/** CSV có dấu nháy kép; tự nhận dấu phân cách «,» «;» hoặc tab. */
export function parseCsv(text) {
  const firstLines = text
    .split(/\r?\n/, 20)
    .join('\n')
    .replace(/"[^"]*"/g, '');
  const count = (d) => firstLines.split(d).length;
  const delimiter = ['\t', ';', ','].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

function decodeText(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1258').decode(bytes); // CSV lưu từ Excel tiếng Việt đời cũ
  }
}

/** → { cells, column }. Nhận loại file theo nội dung, không theo đuôi tên. */
export async function readMstFile(file) {
  if (file.size > MAX_FILE_BYTES) throw new MstFileError('too_big');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length) throw new MstFileError('empty');
  const starts = (...magic) => magic.every((b, i) => bytes[i] === b);

  let tables;
  if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new MstFileError('old_excel'); // .xls, hoặc .xlsx đặt mật khẩu
  if (starts(0x50, 0x4b)) {
    try {
      const { default: readXlsx } = await import('read-excel-file/universal-single-thread');
      tables = (await readXlsx(new Blob([bytes]))).map((s) => s.data);
    } catch {
      throw new MstFileError('broken');
    }
  } else {
    const text = decodeText(bytes);
    if (/^\s*<|^%PDF/.test(text) || text.includes('\0')) throw new MstFileError('format');
    tables = [parseCsv(text)];
  }

  // Nhiều sheet: lấy sheet có nhiều mã nhất.
  const picked = tables
    .map(pickMstCells)
    .map((p) => ({ ...p, ...found(p.cells) }))
    .reduce((a, b) => (!a || b.valid > a.valid || (!a.any && b.any) ? b : a), null);
  if (!picked?.any) throw new MstFileError('empty');
  return { cells: picked.cells, column: picked.column };
}
