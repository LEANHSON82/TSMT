// Đọc danh sách MST nhà cung cấp người dùng dán vào hoặc lấy từ Excel/CSV, TRƯỚC khi gọi cổng thuế.
// Chạy được cả ở trình duyệt lẫn máy chủ; không gọi mạng.
//
// Chỉ nhận MST 10 số và mã chi nhánh 0316118784-001. Số 12 chữ số là căn cước công dân → từ chối và KHÔNG giữ lại số.
// Không tự đoán: thiếu số 0 đầu (Excel hay làm mất) thì chỉ gợi ý, người dùng tự xác nhận.

export const MAX_MST = 200;

const WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];
const CODE = /^\d{10}(-\d{3})?$/;

/** Số thứ 10 = 10 − (tổng 9 số đầu nhân trọng số, chia 11 lấy dư). Dư 0 thì ra 10: không có MST nào như vậy. */
export function hasValidCheckDigit(mst) {
  if (!/^\d{10}/.test(mst)) return false;
  const sum = WEIGHTS.reduce((total, w, i) => total + w * Number(mst[i]), 0);
  return 10 - (sum % 11) === Number(mst[9]);
}

// Ký tự ẩn khi sao chép từ web / PDF: gạch nối mềm, khoảng trắng rộng 0, BOM.
const INVISIBLE = /[­​-‍⁠﻿]/g;
// – — ‒ ‐ − → «-»
const DASHES = /[‐-―−]/g;
// «3.16E+08»: Excel lưu CSV ở dạng số rút gọn, mã gốc đã mất chữ số.
const SCIENTIFIC = /^\d(\.\d+)?E\+\d+$/i;
const SEPARATORS = /[\t,;|]+/;
// Một hoặc nhiều mã viết liền nhau, cách bằng khoảng trắng: «0316118784 0100109106-001».
const CODES_BY_SPACE = /^\d{10}(-\d{3})?(\s+\d{10}(-\d{3})?)+$/;
// Mã nằm trong câu: «MST: 0316118784», «Công ty A - 0316118784-001». Không lấy một khúc của dãy số dài hơn.
const CODE_IN_TEXT = /(?<![\d-])\d{10}(?:-\d{3})?(?![\d-])/g;

/**
 * Kiểm một mã đã bỏ khoảng trắng. Trả { mst } hoặc { reason, suggestion? }.
 * reason: 'citizen_id' | 'missing_zero' | 'branch_dash' | 'branch_000' | 'check_digit' | 'scientific' | 'format'
 */
export function checkMst(code) {
  if (CODE.test(code)) {
    if (code.endsWith('-000')) return { reason: 'branch_000' };
    return hasValidCheckDigit(code) ? { mst: code } : { reason: 'check_digit' };
  }
  if (/^\d{12}$/.test(code)) return { reason: 'citizen_id' };
  if (SCIENTIFIC.test(code)) return { reason: 'scientific' };
  if (/^\d{13}$/.test(code)) {
    const suggestion = `${code.slice(0, 10)}-${code.slice(10)}`;
    if (checkMst(suggestion).mst) return { reason: 'branch_dash', suggestion };
  }
  if (/^\d{9}(-\d{3})?$/.test(code)) {
    const suggestion = `0${code}`;
    if (checkMst(suggestion).mst) return { reason: 'missing_zero', suggestion };
  }
  return { reason: 'format' };
}

/** Tách một ô / một đoạn giữa hai dấu phân cách thành các mã ứng viên. */
function candidates(piece) {
  const text = piece
    .trim()
    .replace(/^['"=]+|['"]+$/g, '') // Excel: '0316118784 hoặc ="0316118784"
    .replace(/^(\d{8,10})\.0+$/, '$1'); // phần mềm xuất số: 316118784.0
  if (text.length > 100_000) return [text.slice(0, 40)]; // dán nhầm cả tệp vào một dòng: báo sai dạng, không treo trang
  if (!/\d/.test(text)) return []; // tên công ty, tiêu đề cột
  if (SCIENTIFIC.test(text)) return [text];
  if (CODES_BY_SPACE.test(text)) return text.split(/\s+/);
  const compact = text.replace(/[\s.]/g, '');
  if (/^[\d-]+$/.test(compact)) return [compact];
  const inText = text.match(CODE_IN_TEXT);
  if (inText) return inText;
  const citizenId = compact.match(/(?<!\d)\d{12}(?!\d)/);
  if (citizenId) return [citizenId[0]]; // «CCCD 079…»: chỉ lấy số, để phía dưới che đi
  // Còn lại: chữ lẫn số. Đủ dài như MST thì báo lỗi (gõ nhầm chữ O thành số 0…), ngắn hơn là địa chỉ, ngày tháng.
  return compact.replace(/\D/g, '').length >= 9 ? [compact] : [];
}

/** Các mã ứng viên trong một dòng. Dòng dán từ bảng Excel (cách bằng tab) đã có mã: bỏ cột số ngắn như STT, số lượng. */
function candidatesInLine(line) {
  const found = line.split(SEPARATORS).flatMap(candidates);
  const isLong = (code) => SCIENTIFIC.test(code) || code.replace(/\D/g, '').length >= 9;
  return line.includes('\t') && found.some(isLong) ? found.filter(isLong) : found;
}

/** Thay ngay trong ô nhập các mã thiếu số 0 / thiếu gạch bằng mã gợi ý. Mã có thể đang viết cách, có chấm hoặc nháy. */
export function fixText(text, suggestions) {
  const gap = '[ \\t.\\u00a0\\u00ad\\u200b-\\u200d\\u2060\\ufeff]*';
  return suggestions.reduce((out, code) => {
    const [main, branch] = code.split('-');
    const loose = (digits) => [...digits].join(gap);
    const typed = [loose(main.slice(1)) + (branch ? `${gap}[-‐-―−]${gap}${loose(branch)}` : '')];
    if (branch) typed.push(loose(main + branch));
    return out.replace(new RegExp(`(?<!\\d)(?:${typed.join('|')})(?!\\d)`, 'g'), code);
  }, text);
}

/** Dãy từ 11 chữ số trở lên (kể cả có gạch, khoảng trắng xen giữa) có thể là căn cước: không hiện lại. */
const maskLongNumbers = (code) =>
  code.replace(/\d(?:[\s-]*\d){10,}/g, (n) => `${n.slice(0, 3)}…${n.slice(-2)}`);

/**
 * Đọc danh sách. input: chuỗi dán vào, nội dung CSV, hoặc mảng ô (chuỗi / số) lấy từ Excel.
 * Trả:
 *   codes      MST hợp lệ, không trùng, giữ thứ tự nhập
 *   errors     [{ input, reason, suggestion? }], mỗi mã sai một dòng (không trùng)
 *   duplicates số lần nhập trùng đã bỏ
 *   tooMany    true khi quá MAX_MST mã: KHÔNG tự cắt bớt, giao diện phải báo người dùng
 */
export function parseMstList(input) {
  const cells = Array.isArray(input) ? input : pastedCells(String(input ?? ''));
  const codes = new Set();
  const errors = new Map();
  let duplicates = 0;
  for (const cell of cells) {
    const text = String(cell ?? '')
      .normalize('NFC')
      .replace(INVISIBLE, '')
      .replace(DASHES, '-')
      .replace(/(?<!\d)(\d),(\d+E\+\d+)/gi, '$1.$2'); // Excel tiếng Việt: 3,16E+08
    for (const line of text.split(/[\r\n]+/)) {
      for (const code of candidatesInLine(line)) {
        const { mst, reason, suggestion } = checkMst(code);
        if (mst) {
          if (codes.has(mst)) duplicates += 1;
          codes.add(mst);
        } else if (!errors.has(code)) {
          const shown = (CODE.test(code) || suggestion ? code : maskLongNumbers(code)).slice(0, 40);
          errors.set(code, { input: shown, reason, ...(suggestion ? { suggestion } : {}) });
        }
      }
    }
  }
  return {
    codes: [...codes],
    errors: [...errors.values()],
    duplicates,
    tooMany: codes.size > MAX_MST,
  };
}

/**
 * Chuỗi dán vào. Bảng chép từ Excel (từ 2 dòng có tab trở lên, mọi dòng cùng số cột): chỉ lấy cột MST như khi đọc file,
 * để cột điện thoại, số tài khoản… không bị hiểu thành MST (khoảng 1/11 số điện thoại qua được số kiểm tra).
 * Dòng không có tab, hoặc chữ gõ tay có tab lệch cột: giữ nguyên như trước. Giữ thứ tự dòng.
 */
function pastedCells(text) {
  const lines = text.split(/\r?\n/);
  const rows = lines.filter((line) => line.includes('\t')).map((line) => line.split('\t'));
  if (rows.length < 2 || rows.some((row) => row.length !== rows[0].length)) return [text];
  const pick = pickColumn(rows);
  if (!pick) return [text];
  let r = -1;
  return lines.map((line) => {
    if (!line.includes('\t')) return line;
    r += 1;
    return r >= pick.from ? cellText(rows[r][pick.c]) : '';
  });
}

const HEADER_ROWS = 30; // bảng kê hoá đơn có vài dòng tiêu đề trước hàng tên cột
const plainText = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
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

const count = (cells) => {
  const { codes, errors } = parseMstList(cells);
  return { valid: codes.length, invalid: errors.length };
};

/**
 * Chọn cột MST trong bảng (file Excel/CSV hoặc bảng dán vào).
 *   1. Có cột tên «MST», «Mã số thuế»… thì lấy cột đó, kể cả khi mọi mã trong cột đều sai: báo lỗi từng mã
 *      (thường là Excel làm mất số 0 đầu), KHÔNG nhảy sang cột khác như cột điện thoại.
 *   2. Không có tên cột: cột nhiều mã hợp lệ nhất; bằng nhau thì cột ít mã sai hơn (cột điện thoại có nhiều số sai).
 * → { c: chỉ số cột, from: dòng bắt đầu lấy, column: tên cột hoặc '' }, hoặc null khi không cột nào có mã.
 */
function pickColumn(rows) {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const columnCells = (c, from = 0) =>
    rows
      .slice(from)
      .map((row) => cellText(row[c]))
      .filter(Boolean);

  let named = null; // cột có tên «MST» nhưng chưa thấy mã đúng: có thể chỉ là dòng tiêu đề bảng
  for (let r = 0; r < Math.min(rows.length, HEADER_ROWS); r += 1) {
    const headers = rows[r]
      .map((cell, c) => ({ c, label: cellText(cell), key: plainText(cellText(cell)) }))
      .filter((h) => IS_MST_HEADER.test(h.key) && h.label.length <= 60 && !/\d{9}/.test(h.label));
    const best = headers.find((h) => SELLER.test(h.key)) || headers.find((h) => !BUYER.test(h.key));
    const header = best || headers[0];
    if (header) {
      const { valid, invalid } = count(columnCells(header.c, r + 1));
      const pick = { c: header.c, from: r + 1, column: header.label };
      if (valid) return pick;
      if (invalid) named ??= pick;
    }
  }
  if (named) return named;

  let best = null;
  for (let c = 0; c < width; c += 1) {
    const { valid, invalid } = count(columnCells(c));
    if (valid && (!best || valid > best.valid || (valid === best.valid && invalid < best.invalid)))
      best = { c, from: 0, column: '', valid, invalid };
  }
  return best && { c: best.c, from: 0, column: '' };
}

/** → { cells: [chuỗi], column: tên cột hoặc '' } */
export function pickMstCells(rows) {
  const pick = pickColumn(rows);
  if (pick)
    return {
      cells: rows
        .slice(pick.from)
        .map((row) => cellText(row[pick.c]))
        .filter(Boolean),
      column: pick.column,
    };
  // Không cột nào có mã đúng: giữ cả dòng (cách bằng tab) để phần kiểm mã báo lỗi từng mã.
  return { cells: rows.map((row) => row.map(cellText).join('\t')), column: '' };
}
