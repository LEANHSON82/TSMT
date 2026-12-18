// MST list parser unit tests.

import { describe, expect, it } from 'vitest';
import { MAX_MST, checkMst, fixText, hasValidCheckDigit, parseMstList } from '@/lib/mst-list';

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

describe('check digit', () => {
  it('accepts valid codes including leading zero', () => {
    expect(hasValidCheckDigit('0316118784')).toBe(true);
    expect(hasValidCheckDigit('0316118784-001')).toBe(true);
  });
  it('detects any single wrong digit', () => {
    const ok = '0316118784';
    for (let i = 0; i < 10; i += 1) {
      for (let d = 0; d < 10; d += 1) {
        if (String(d) === ok[i]) continue;
        const wrong = ok.slice(0, i) + d + ok.slice(i + 1);
        expect(hasValidCheckDigit(wrong), wrong).toBe(false);
      }
    }
  });
  it('sum divisible by 11: no valid 10th digit', () => {
    let nine = 0;
    while (make(nine) !== null || nine === 0) nine += 1;
    const base = String(nine).padStart(9, '0');
    for (let d = 0; d < 10; d += 1) expect(hasValidCheckDigit(base + d)).toBe(false);
  });
});

describe('checkMst', () => {
  it('classifies each error type', () => {
    expect(checkMst('0316118784')).toEqual({ mst: '0316118784' });
    expect(checkMst('0316118784-001')).toEqual({ mst: '0316118784-001' });
    expect(checkMst('0316118785')).toEqual({ reason: 'check_digit' });
    expect(checkMst('0316118784-000')).toEqual({ reason: 'branch_000' });
    expect(checkMst('031611878400')).toEqual({ reason: 'citizen_id' });
    expect(checkMst('12345')).toEqual({ reason: 'format' });
  });
  it('missing leading zero or branch dash: suggest only, do not auto-accept', () => {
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

  it('all separators, strips spaces inside code, keeps leading zero and input order', () => {
    const r = parseMstList(`0316 118 784\r\n${a}, ${b};${c}\t0316118784 - 001\n\n`);
    expect(r).toEqual({
      codes: ['0316118784', a, b, c, '0316118784-001'],
      errors: [],
      duplicates: 0,
      tooMany: false,
    });
  });
  it('multiple space-separated codes on one line', () => {
    expect(parseMstList(`${a} ${b}  0316118784-001`).codes).toEqual([a, b, '0316118784-001']);
  });
  it('deduplicates and counts duplicates; branch differs from parent', () => {
    const r = parseMstList(`${a}\n${a}\n ${a}\n${a}-001`);
    expect(r.codes).toEqual([a, `${a}-001`]);
    expect(r.duplicates).toBe(2);
  });
  it('pasted Excel table: skips headers, names, addresses, dates; takes codes', () => {
    const r = parseMstList(
      `No.\tName\tMST\tAddress\n1\tCompany A\t0316118784\t12 Nguyen Trai Street\tdate 13/12/2026\n` +
        `Company B\tMST: ${a}\tDistrict 1`,
    );
    expect(r.codes).toEqual(['0316118784', a]);
    expect(r.errors).toEqual([]);
  });
  it('pasted Excel table with phone column: does not treat phones as MST, keeps order', () => {
    const r = parseMstList(
      `Name\tMST\tPhone\nCompany A\t0316118784\t0912345604\nCompany B\t${a}\t0912345678\n${b}`,
    );
    expect(r.codes).toEqual(['0316118784', a, b]);
    expect(r.errors).toEqual([]);

    const noHeader = parseMstList(`A\t0316118784\t0912345604\nB\t${a}\t0912345678`);
    expect(noHeader.codes).toEqual(['0316118784', a]);
  });
  it('short number typed alone still reports an error', () => {
    expect(parseMstList('12345').errors).toEqual([{ input: '12345', reason: 'format' }]);
    expect(parseMstList('12345, 0316118784').errors).toHaveLength(1);
  });
  it('invisible chars, long dashes and Excel-style quotes', () => {
    expect(parseMstList("﻿'0316118784").codes).toEqual(['0316118784']);
    expect(parseMstList('="0316118784"').codes).toEqual(['0316118784']);
    expect(parseMstList('03161­18784–001​').codes).toEqual(['0316118784-001']);
  });
  it('12-digit citizen ID rejected and not echoed back', () => {
    const r = parseMstList('079123456789');
    expect(r.codes).toEqual([]);
    expect(r.errors).toEqual([{ input: '079…89', reason: 'citizen_id' }]);
    for (const text of ['CCCD 079123456789', 'CCCD: 079 123 456 789', 'A\t079123456789\tB']) {
      const out = parseMstList(text);
      expect(out.errors, text).toEqual([{ input: '079…89', reason: 'citizen_id' }]);
    }
  });
  it('typing O instead of zero reports an error', () => {
    expect(parseMstList('O316118784').errors).toHaveLength(1);
  });
  it('repeated invalid code reported once', () => {
    expect(parseMstList('0316118785\n0316118785').errors).toEqual([
      { input: '0316118785', reason: 'check_digit' },
    ]);
  });
  it('Excel cell array: suggests missing leading zero, skips empty cells', () => {
    const r = parseMstList([316118784, a, null, undefined, '', 'Name']);
    expect(r.codes).toEqual([a]);
    expect(r.errors).toEqual([
      { input: '316118784', reason: 'missing_zero', suggestion: '0316118784' },
    ]);
  });
  it('accepts 200 codes, rejects 201 without truncating', () => {
    expect(parseMstList(many(MAX_MST).join('\n')).tooMany).toBe(false);
    const over = parseMstList(many(MAX_MST + 1).join('\n'));
    expect(over.tooMany).toBe(true);
    expect(over.codes).toHaveLength(MAX_MST + 1);
  });
  it('empty input', () => {
    for (const v of ['', null, undefined, [], '  \n ']) {
      expect(parseMstList(v)).toEqual({ codes: [], errors: [], duplicates: 0, tooMany: false });
    }
  });
});

describe('codes coming from Excel/software', () => {
  const reasons = (text) => parseMstList(text).errors.map((e) => e.reason);
  it('3,16E+08 is one truncated cell, not split in two', () => {
    expect(reasons('3,16E+08')).toEqual(['scientific']);
  });
  it('trailing .0 does not add digits', () => {
    expect(parseMstList('316118784.0').errors[0].suggestion).toBe('0316118784');
    expect(parseMstList('0316118784.0').codes).toEqual(['0316118784']);
  });
});

describe('masks potential citizen IDs in error lines', () => {
  const shown = (text) => parseMstList(text).errors.map((e) => e.input);
  it('masks 11+ digit sequences even when spaced', () => {
    expect(shown('079123456789')).toEqual(['079…89']);
    expect(shown('07912345678901').join()).not.toContain('0791234');
    expect(shown('CMND079123456789X').join()).not.toContain('0791234');
  });
  it('invalid branch code shown in full so user can find it', () => {
    expect(shown('0316118785-001')).toEqual(['0316118785-001']);
    expect(shown('316118784-001')).toEqual(['316118784-001']);
  });
});

describe('inline fix suggestions', () => {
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
  it('does not modify existing valid codes', () => {
    expect(fixText('0316118784\n316118784', ['0316118784'])).toBe('0316118784\n0316118784');
  });
});
