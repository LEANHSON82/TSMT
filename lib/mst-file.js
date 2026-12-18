// Đọc file Excel / CSV ngay trên trình duyệt để lấy cột MST. File KHÔNG gửi lên máy chủ; chỉ danh sách mã được gửi đi.
// Kiểm từng mã ở lib/mst-list.js.
import { parseMstList, pickMstCells } from './mst-list.js';

export { pickMstCells };

const found = (cells) => {
  const { codes, errors } = parseMstList(cells);
  return { valid: codes.length, any: codes.length + errors.length };
};

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
// Giới hạn để file lạ hoặc cố ý làm to không treo điện thoại. Bảng 200 nhà cung cấp còn cách rất xa các mức này.
export const MAX_UNZIPPED_BYTES = 80 * 1024 * 1024; // xlsx là file zip: 5 MB có thể giải nén ra hàng trăm MB
export const MAX_ROWS = 20_000;
const MAX_COLUMNS = 100;
const MAX_SHEETS = 20;
export const ACCEPT = '.xlsx,.csv,.txt';

/** code: 'too_big' | 'too_many_rows' | 'old_excel' | 'format' | 'broken' | 'empty' */
class MstFileError extends Error {
  constructor(code) {
    super(code);
    this.name = 'MstFileError';
    this.code = code;
  }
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

/**
 * Tổng dung lượng sau giải nén của file zip, đọc ở mục lục cuối file (không giải nén).
 * Không đọc được mục lục (file hỏng): -1. File ZIP64 (từ 4 GB): Infinity.
 */
export function unzippedSize(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Bản ghi kết thúc mục lục (22 byte + chú thích tối đa 65535 byte) nằm ở cuối file.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i -= 1)
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  if (end < 0) return -1;
  const entries = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  let total = 0;
  for (let n = 0; n < entries; n += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) return -1;
    const size = view.getUint32(at + 24, true);
    if (size === 0xffffffff) return Infinity;
    total += size;
    at +=
      46 +
      view.getUint16(at + 28, true) +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
  return total;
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
    const size = unzippedSize(bytes);
    if (size < 0) throw new MstFileError('broken');
    if (size > MAX_UNZIPPED_BYTES) throw new MstFileError('too_big');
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

  tables = tables.slice(0, MAX_SHEETS);
  if (tables.some((rows) => rows.length > MAX_ROWS)) throw new MstFileError('too_many_rows');
  tables = tables.map((rows) => rows.map((row) => row.slice(0, MAX_COLUMNS)));

  // Nhiều sheet: lấy sheet có nhiều mã nhất.
  const picked = tables
    .map(pickMstCells)
    .map((p) => ({ ...p, ...found(p.cells) }))
    .reduce((a, b) => (!a || b.valid > a.valid || (!a.any && b.any) ? b : a), null);
  if (!picked?.any) throw new MstFileError('empty');
  return { cells: picked.cells, column: picked.column };
}
