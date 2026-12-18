// Tax status/export unit tests.

import { afterEach, describe as group, expect, it, vi } from 'vitest';
import readXlsx from 'read-excel-file/universal-single-thread';
import { formatCheckedAt, resultsToXlsx } from '@/lib/mst-export';
import { M } from '@/lib/messages';
import { createLimiter } from '@/lib/rate-limit';
import { checkCodes, taxSource } from '@/lib/tax-source';
import { describe, filterRows, rowFromTaxOffice, sortRows } from '@/lib/tax-status';

const MST = '0316118784';
const AT = '2026-12-14T01:38:00.000Z';
const answer = (extra) => ({
  mst: MST,
  tennnt: 'COMPANY A',
  dctsdchi: 'No. 1',
  dctsxaten: 'Ward B',
  dctshuyenten: null,
  dctstinhten: 'Hanoi',
  tencqt: 'Tax Office 1',
  tthai: '00',
  loainnt: 'KHAC',
  ...extra,
});
const row = (extra) => rowFromTaxOffice(MST, answer(extra), AT);
afterEach(() => vi.restoreAllMocks());

group('tax portal data -> result row', () => {
  it('maps all fields', () => {
    expect(row()).toEqual({
      mst: MST,
      result: 'found',
      status: '00',
      name: 'COMPANY A',
      address: 'No. 1, Ward B, Hanoi',
      taxOffice: 'Tax Office 1',
      checkedAt: AT,
    });
  });
  it('level for each status', () => {
    const level = (tthai) => describe(row({ tthai })).level;
    expect(['00', '05', '03', '06', '01'].map(level)).toEqual([
      'normal',
      'attention',
      'risk',
      'risk',
      'risk',
    ]);
  });
  it('unknown status: Unknown and log warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(describe(row({ tthai: '99' }))).toEqual({ label: 'Unknown', level: 'unknown' });
    expect(describe(row({ tthai: 'constructor' })).level).toBe('unknown');
    expect(warn).toHaveBeenCalledTimes(2);
  });
  it('all fields null -> not found; error or mismatched code -> unchecked', () => {
    const blank = Object.fromEntries(Object.keys(answer()).map((k) => [k, null]));
    expect(rowFromTaxOffice(MST, blank, AT).result).toBe('not_found');
    for (const bad of [null, [], {}, 'x', { status: 404 }, { ...blank, tennnt: 'A' }])
      expect(rowFromTaxOffice(MST, bad, AT).result).toBe('unchecked');
    expect(row({ mst: '0101248141' })).toEqual({ mst: MST, result: 'unchecked', checkedAt: AT });
  });
  it('household business/individual: strips name and address', () => {
    const r = row({ loainnt: 'HKD_CN', tennnt: 'NGUYEN VAN A' });
    expect(r.personal).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/NGUYEN|No\. 1|Ward/);
  });
});

it('problem rows first; same level keeps input order', () => {
  const rows = ['00', '05', '01', '00', '06'].map((status, i) => ({
    mst: i,
    result: 'found',
    status,
  }));
  rows.push({ mst: 5, result: 'unchecked' }, { mst: 6, result: 'not_found' });
  expect(sortRows(rows).map((r) => r.mst)).toEqual([2, 4, 6, 1, 5, 0, 3]);
});

it('filters by level and searches without accents', () => {
  const rows = [
    { mst: '0316118784', result: 'found', status: '00', name: 'CONG TY DAI PHAT' },
    {
      mst: '0101248141',
      result: 'found',
      status: '06',
      name: 'CONG TY AN BINH',
      address: 'No. 1, Hanoi',
    },
    { mst: '0110866338', result: 'not_found' },
  ];
  const pick = (f) => filterRows(rows, f).map((r) => rows.indexOf(r));
  expect(pick({})).toEqual([0, 1, 2]);
  expect(pick({ level: 'risk' })).toEqual([1, 2]);
  expect(pick({ q: ' dai  phat ' })).toEqual([0]);
  expect(pick({ q: 'hanoi' })).toEqual([1]);
  expect(pick({ q: '0316 118' })).toEqual([0]);
  expect(pick({ level: 'risk', q: 'dai phat' })).toEqual([]);
});

it('production without source: all codes unchecked, no mock fallback', async () => {
  const env = { NODE_ENV: 'production' };
  expect(taxSource(env)).toBe('');
  const { rows, mock } = await checkCodes([MST], env);
  expect(mock).toBe(false);
  expect(rows[0].result).toBe('unchecked');
  expect(taxSource({ NODE_ENV: 'development' })).toBe('mock');
});

it('Excel export: tax code as text, keeps leading zero, includes notes', async () => {
  const blob = await resultsToXlsx([row(), row({ loainnt: 'HKD_CN' })], { mock: true });
  const [{ data }] = await readXlsx(blob);
  expect(data[0]).toEqual(M.checker.columns);
  expect(data[1][0]).toBe(MST);
  expect(data[1][5]).toBe('08:38 14/12/2026');
  expect(data[2][1]).toBe(M.checker.personal);
  const all = data.flat();
  expect(all).toContain(M.checker.disclaimer);
  expect(all).toContain(M.checker.mockNotice);
});

it('Vietnam time around midnight', () => {
  expect(formatCheckedAt('2026-12-14T17:05:00Z')).toBe('00:05 15/12/2026');
});

it('rate limiter: blocks after max, refunds, resets after window', () => {
  let t = 0;
  const l = createLimiter({ max: 2, windowMs: 10000, now: () => t });
  expect([l.take('a'), l.take('a')]).toEqual([0, 0]);
  t = 4000;
  expect(l.take('a')).toBe(6);
  expect(l.take('b')).toBe(0);
  l.refund('a');
  expect(l.take('a')).toBe(0);
  t = 14001;
  expect(l.take('a')).toBe(0);
});
