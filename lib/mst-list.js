// Parse, validate and fix MST lists.

export const MAX_MST = 200;

const WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];
const CODE = /^\d{10}(-\d{3})?$/;

export function hasValidCheckDigit(mst) {
  if (!/^\d{10}/.test(mst)) return false;
  const sum = WEIGHTS.reduce((total, w, i) => total + w * Number(mst[i]), 0);
  return 10 - (sum % 11) === Number(mst[9]);
}

const INVISIBLE = /[­​-‍⁠﻿]/g;

const DASHES = /[‐-―−]/g;

const SCIENTIFIC = /^\d(\.\d+)?E\+\d+$/i;
const SEPARATORS = /[\t,;|]+/;

const CODES_BY_SPACE = /^\d{10}(-\d{3})?(\s+\d{10}(-\d{3})?)+$/;

const CODE_IN_TEXT = /(?<![\d-])\d{10}(?:-\d{3})?(?![\d-])/g;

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

function candidates(piece) {
  const text = piece
    .trim()
    .replace(/^['"=]+|['"]+$/g, '')
    .replace(/^(\d{8,10})\.0+$/, '$1');
  if (text.length > 100_000) return [text.slice(0, 40)];
  if (!/\d/.test(text)) return [];
  if (SCIENTIFIC.test(text)) return [text];
  if (CODES_BY_SPACE.test(text)) return text.split(/\s+/);
  const compact = text.replace(/[\s.]/g, '');
  if (/^[\d-]+$/.test(compact)) return [compact];
  const inText = text.match(CODE_IN_TEXT);
  if (inText) return inText;
  const citizenId = compact.match(/(?<!\d)\d{12}(?!\d)/);
  if (citizenId) return [citizenId[0]];

  return compact.replace(/\D/g, '').length >= 9 ? [compact] : [];
}

function candidatesInLine(line) {
  const found = line.split(SEPARATORS).flatMap(candidates);
  const isLong = (code) => SCIENTIFIC.test(code) || code.replace(/\D/g, '').length >= 9;
  return line.includes('\t') && found.some(isLong) ? found.filter(isLong) : found;
}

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

const maskLongNumbers = (code) =>
  code.replace(/\d(?:[\s-]*\d){10,}/g, (n) => `${n.slice(0, 3)}…${n.slice(-2)}`);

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
      .replace(/(?<!\d)(\d),(\d+E\+\d+)/gi, '$1.$2');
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

const HEADER_ROWS = 30;
const plainText = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
const IS_MST_HEADER = /\bmst\b|ma so thue|\bma thue\b|\btax ?(code|id)\b/;

const SELLER = /\bban\b|nha cung cap|\bncc\b|xuat hang|seller|supplier|vendor/;
const BUYER = /\bmua\b|nhan hang|khach hang|buyer|customer/;

const cellText = (cell) =>
  cell == null || cell instanceof Date ? '' : String(cell).replace(/\s+/g, ' ').trim();

const count = (cells) => {
  const { codes, errors } = parseMstList(cells);
  return { valid: codes.length, invalid: errors.length };
};

function pickColumn(rows) {
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  const columnCells = (c, from = 0) =>
    rows
      .slice(from)
      .map((row) => cellText(row[c]))
      .filter(Boolean);

  let named = null;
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

  return { cells: rows.map((row) => row.map(cellText).join('\t')), column: '' };
}
