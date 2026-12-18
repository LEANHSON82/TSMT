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
  tennnt: 'CÔNG TY A',
  dctsdchi: 'Số 1',
  dctsxaten: 'Phường B',
  dctshuyenten: null,
  dctstinhten: 'Hà Nội',
  tencqt: 'Thuế cơ sở 1',
  tthai: '00',
  loainnt: 'KHAC',
  ...extra,
});
const row = (extra) => rowFromTaxOffice(MST, answer(extra), AT);
afterEach(() => vi.restoreAllMocks());

group('dữ liệu cổng thuế → dòng kết quả', () => {
  it('đủ trường', () => {
    expect(row()).toEqual({
      mst: MST,
      result: 'found',
      status: '00',
      name: 'CÔNG TY A',
      address: 'Số 1, Phường B, Hà Nội',
      taxOffice: 'Thuế cơ sở 1',
      checkedAt: AT,
    });
  });
  it('mức của từng tình trạng', () => {
    const level = (tthai) => describe(row({ tthai })).level;
    expect(['00', '05', '03', '06', '01'].map(level)).toEqual([
      'normal',
      'attention',
      'risk',
      'risk',
      'risk',
    ]);
  });
  it('mã tình trạng lạ: «Chưa xác định» và ghi log', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(describe(row({ tthai: '99' }))).toEqual({ label: 'Chưa xác định', level: 'unknown' });
    expect(describe(row({ tthai: 'constructor' })).level).toBe('unknown');
    expect(warn).toHaveBeenCalledTimes(2);
  });
  it('mọi trường null → không tồn tại; lỗi hoặc trả mã khác → chưa kiểm tra được', () => {
    const blank = Object.fromEntries(Object.keys(answer()).map((k) => [k, null]));
    expect(rowFromTaxOffice(MST, blank, AT).result).toBe('not_found');
    for (const bad of [null, [], {}, 'x', { status: 404 }, { ...blank, tennnt: 'A' }])
      expect(rowFromTaxOffice(MST, bad, AT).result).toBe('unchecked');
    expect(row({ mst: '0101248141' })).toEqual({ mst: MST, result: 'unchecked', checkedAt: AT });
  });
  it('hộ kinh doanh, cá nhân: không mang theo tên và địa chỉ', () => {
    const r = row({ loainnt: 'HKD_CN', tennnt: 'NGUYỄN VĂN A' });
    expect(r.personal).toBe(true);
    expect(JSON.stringify(r)).not.toMatch(/NGUYỄN|Số 1|Phường/);
  });
});

it('dòng có vấn đề lên đầu, cùng mức giữ thứ tự nhập', () => {
  const rows = ['00', '05', '01', '00', '06'].map((status, i) => ({
    mst: i,
    result: 'found',
    status,
  }));
  rows.push({ mst: 5, result: 'unchecked' }, { mst: 6, result: 'not_found' });
  expect(sortRows(rows).map((r) => r.mst)).toEqual([2, 4, 6, 1, 5, 0, 3]);
});

it('lọc theo mức và tìm theo MST, tên không dấu', () => {
  const rows = [
    { mst: '0316118784', result: 'found', status: '00', name: 'CÔNG TY ĐẠI PHÁT' },
    {
      mst: '0101248141',
      result: 'found',
      status: '06',
      name: 'CÔNG TY AN BÌNH',
      address: 'Số 1, Hà Nội',
    },
    { mst: '0110866338', result: 'not_found' },
  ];
  const pick = (f) => filterRows(rows, f).map((r) => rows.indexOf(r));
  expect(pick({})).toEqual([0, 1, 2]);
  expect(pick({ level: 'risk' })).toEqual([1, 2]);
  expect(pick({ q: ' dai  phat ' })).toEqual([0]);
  expect(pick({ q: 'ha noi' })).toEqual([1]);
  expect(pick({ q: '0316 118' })).toEqual([0]);
  expect(pick({ level: 'risk', q: 'đại phát' })).toEqual([]);
});

it('production không đặt nguồn: mọi mã «chưa kiểm tra được», không tự dùng dữ liệu giả', async () => {
  const env = { NODE_ENV: 'production' };
  expect(taxSource(env)).toBe('');
  const { rows, mock } = await checkCodes([MST], env);
  expect(mock).toBe(false);
  expect(rows[0].result).toBe('unchecked');
  expect(taxSource({ NODE_ENV: 'development' })).toBe('mock');
});

it('xuất Excel: MST là chữ, giữ số 0 đầu, có ghi chú và cảnh báo dữ liệu giả', async () => {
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

it('giờ Việt Nam, qua nửa đêm', () => {
  expect(formatCheckedAt('2026-12-14T17:05:00Z')).toBe('00:05 15/12/2026');
});

it('giới hạn lượt: chặn sau max, trả lượt, hết cửa sổ thì mở lại', () => {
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
