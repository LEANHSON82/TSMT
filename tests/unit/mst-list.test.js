import { describe, expect, it } from 'vitest';
import { MAX_MST, checkMst, fixText, hasValidCheckDigit, parseMstList } from '@/lib/mst-list';

// Mã tự tạo từ 9 số bất kỳ + số kiểm tra tính theo công thức (trừ ví dụ 0316118784 trong bản giao việc).
const WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];
function make(n) {
  const nine = String(n).padStart(9, '0');
  const check = 10 - ([...nine].reduce((s, d, i) => s + Number(d) * WEIGHTS[i], 0) % 11);
  return check === 10 ? null : nine + check;
}
const many = (count) => {
  const out = [];
  for (let n = 100000000; out.length < count; n += 1) if (make(n)) out.push(make(n));
  return out;
};

describe('số kiểm tra', () => {
  it('nhận mã đúng, kể cả mã bắt đầu bằng 0', () => {
    expect(hasValidCheckDigit('0316118784')).toBe(true);
    expect(hasValidCheckDigit('0316118784-001')).toBe(true);
  });
  it('sai một chữ số bất kỳ đều bị phát hiện', () => {
    const ok = '0316118784';
    for (let i = 0; i < 10; i += 1) {
      for (let d = 0; d < 10; d += 1) {
        if (String(d) === ok[i]) continue;
        const wrong = ok.slice(0, i) + d + ok.slice(i + 1);
        expect(hasValidCheckDigit(wrong), wrong).toBe(false);
      }
    }
  });
  it('tổng chia hết cho 11: không có số thứ 10 nào hợp lệ', () => {
    let nine = 0;
    while (make(nine) !== null || nine === 0) nine += 1;
    const base = String(nine).padStart(9, '0');
    for (let d = 0; d < 10; d += 1) expect(hasValidCheckDigit(base + d)).toBe(false);
  });
});

describe('checkMst', () => {
  it('phân loại từng kiểu sai', () => {
    expect(checkMst('0316118784')).toEqual({ mst: '0316118784' });
    expect(checkMst('0316118784-001')).toEqual({ mst: '0316118784-001' });
    expect(checkMst('0316118785')).toEqual({ reason: 'check_digit' });
    expect(checkMst('0316118784-000')).toEqual({ reason: 'branch_000' });
    expect(checkMst('031611878400')).toEqual({ reason: 'citizen_id' });
    expect(checkMst('12345')).toEqual({ reason: 'format' });
  });
  it('mất số 0 đầu, thiếu gạch chi nhánh: chỉ gợi ý, không tự nhận', () => {
    expect(checkMst('316118784')).toEqual({ reason: 'missing_zero', suggestion: '0316118784' });
    expect(checkMst('0316118784001')).toEqual({
      reason: 'branch_dash',
      suggestion: '0316118784-001',
    });
    expect(checkMst('316118785')).toEqual({ reason: 'format' });
  });
});

describe('parseMstList', () => {
  const [a, b, c] = many(3);

  it('mọi kiểu phân cách, bỏ khoảng trắng trong mã, giữ số 0 đầu và thứ tự nhập', () => {
    const r = parseMstList(`0316 118 784\r\n${a}, ${b};${c}\t0316118784 - 001\n\n`);
    expect(r).toEqual({
      codes: ['0316118784', a, b, c, '0316118784-001'],
      errors: [],
      duplicates: 0,
      tooMany: false,
    });
  });
  it('nhiều mã trên một dòng cách bằng dấu cách', () => {
    expect(parseMstList(`${a} ${b}  0316118784-001`).codes).toEqual([a, b, '0316118784-001']);
  });
  it('bỏ trùng và đếm số lần trùng; chi nhánh không trùng với công ty mẹ', () => {
    const r = parseMstList(`${a}\n${a}\n ${a}\n${a}-001`);
    expect(r.codes).toEqual([a, `${a}-001`]);
    expect(r.duplicates).toBe(2);
  });
  it('dán cả bảng Excel: bỏ qua tiêu đề, tên, địa chỉ, ngày; lấy mã', () => {
    const r = parseMstList(
      `STT\tTên\tMST\tĐịa chỉ\n1\tCông ty A\t0316118784\tSố 12 Nguyễn Trãi\tngày 13/12/2026\n` +
        `Cty B\tMST: ${a}\tQuận 1`,
    );
    expect(r.codes).toEqual(['0316118784', a]);
    expect(r.errors).toEqual([]); // cột STT không thành lỗi
  });
  it('dán bảng Excel có cột điện thoại: không nhận số điện thoại thành MST, giữ thứ tự', () => {
    // 0912345604 là số điện thoại nhưng qua được số kiểm tra
    const r = parseMstList(
      `Tên\tMST\tĐiện thoại\nCông ty A\t0316118784\t0912345604\nCông ty B\t${a}\t0912345678\n${b}`,
    );
    expect(r.codes).toEqual(['0316118784', a, b]);
    expect(r.errors).toEqual([]);
    // Không có tên cột: lấy cột nhiều mã đúng nhất
    const noHeader = parseMstList(`A\t0316118784\t0912345604\nB\t${a}\t0912345678`);
    expect(noHeader.codes).toEqual(['0316118784', a]);
  });
  it('số ngắn gõ riêng thì vẫn báo lỗi', () => {
    expect(parseMstList('12345').errors).toEqual([{ input: '12345', reason: 'format' }]);
    expect(parseMstList('12345, 0316118784').errors).toHaveLength(1);
  });
  it('ký tự ẩn, gạch dài, dấu nháy kiểu Excel', () => {
    expect(parseMstList("﻿'0316118784").codes).toEqual(['0316118784']);
    expect(parseMstList('="0316118784"').codes).toEqual(['0316118784']);
    expect(parseMstList('03161­18784–001​').codes).toEqual(['0316118784-001']);
  });
  it('căn cước 12 số bị từ chối và không trả lại nguyên số', () => {
    const r = parseMstList('079123456789');
    expect(r.codes).toEqual([]);
    expect(r.errors).toEqual([{ input: '079…89', reason: 'citizen_id' }]);
    for (const text of ['CCCD 079123456789', 'CCCD: 079 123 456 789', 'A\t079123456789\tB']) {
      const out = parseMstList(text);
      expect(out.errors, text).toEqual([{ input: '079…89', reason: 'citizen_id' }]);
    }
  });
  it('gõ nhầm chữ O thành số 0 thì báo lỗi, không bỏ qua im lặng', () => {
    expect(parseMstList('O316118784').errors).toHaveLength(1);
  });
  it('mã sai lặp lại chỉ báo một lần', () => {
    expect(parseMstList('0316118785\n0316118785').errors).toEqual([
      { input: '0316118785', reason: 'check_digit' },
    ]);
  });
  it('mảng ô từ Excel: số bị mất 0 đầu thì gợi ý, ô trống bỏ qua', () => {
    const r = parseMstList([316118784, a, null, undefined, '', 'Tên']);
    expect(r.codes).toEqual([a]);
    expect(r.errors).toEqual([
      { input: '316118784', reason: 'missing_zero', suggestion: '0316118784' },
    ]);
  });
  it('đúng 200 mã thì nhận, 201 mã thì báo quá giới hạn và không tự cắt', () => {
    expect(parseMstList(many(MAX_MST).join('\n')).tooMany).toBe(false);
    const over = parseMstList(many(MAX_MST + 1).join('\n'));
    expect(over.tooMany).toBe(true);
    expect(over.codes).toHaveLength(MAX_MST + 1);
  });
  it('rỗng', () => {
    for (const v of ['', null, undefined, [], '  \n ']) {
      expect(parseMstList(v)).toEqual({ codes: [], errors: [], duplicates: 0, tooMany: false });
    }
  });
});

describe('số lấy từ Excel và phần mềm', () => {
  const reasons = (text) => parseMstList(text).errors.map((e) => e.reason);
  it('3,16E+08 là một ô đã mất số, không tách thành hai', () => {
    expect(reasons('3,16E+08')).toEqual(['scientific']);
  });
  it('đuôi .0 không làm thừa chữ số', () => {
    expect(parseMstList('316118784.0').errors[0].suggestion).toBe('0316118784');
    expect(parseMstList('0316118784.0').codes).toEqual(['0316118784']);
  });
});

describe('che số có thể là căn cước trong dòng lỗi', () => {
  const shown = (text) => parseMstList(text).errors.map((e) => e.input);
  it('dãy 11 số trở lên thì che, kể cả viết cách', () => {
    expect(shown('079123456789')).toEqual(['079…89']);
    expect(shown('07912345678901').join()).not.toContain('0791234');
    expect(shown('CMND079123456789X').join()).not.toContain('0791234');
  });
  it('mã chi nhánh sai vẫn hiện đủ để người dùng tìm ra', () => {
    expect(shown('0316118785-001')).toEqual(['0316118785-001']);
    expect(shown('316118784-001')).toEqual(['316118784-001']);
  });
});

describe('sửa ngay trong ô nhập', () => {
  it.each([
    ['316118784', '0316118784'],
    ["A\t'316.118.784\nB", '0316118784'],
    ['316 118 784', '0316118784'],
    ['316118784–001', '0316118784-001'],
    ['0316118784001', '0316118784-001'],
  ])('%j', (text, code) => {
    const [{ suggestion }] = parseMstList(text).errors;
    expect(suggestion).toBe(code);
    const fixed = parseMstList(fixText(text, [suggestion]));
    expect(fixed).toMatchObject({ codes: [code], errors: [] });
  });
  it('không đụng vào mã đúng đang có', () => {
    expect(fixText('0316118784\n316118784', ['0316118784'])).toBe('0316118784\n0316118784');
  });
});
