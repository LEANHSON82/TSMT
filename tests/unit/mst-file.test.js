import { describe, expect, it } from 'vitest';
import writeXlsx from 'write-excel-file/universal-single-thread';
import {
  MAX_FILE_BYTES,
  MAX_ROWS,
  parseCsv,
  pickMstCells,
  readMstFile,
  unzippedSize,
} from '@/lib/mst-file';
import { parseMstList } from '@/lib/mst-list';

const A = '0316118784';
const B = '0101248141';
const codes = async (file) => parseMstList((await readMstFile(file)).cells).codes;
const xlsx = (...args) => writeXlsx(...args).toBlob();
const bytes = (...b) => new Blob([new Uint8Array(b)]);

describe('chọn cột MST', () => {
  it('dòng tên bảng có chữ «mã số thuế»: vẫn tìm tới hàng tên cột', () => {
    const r = pickMstCells([
      ['DANH SÁCH MÃ SỐ THUẾ'],
      ['Điện thoại', 'MST'],
      ['0901234567', A],
      ['0912345678', B],
    ]);
    expect(r).toEqual({ cells: [A, B], column: 'MST' });
  });
  it('theo tên cột, bỏ số điện thoại ở cột khác', () => {
    const r = pickMstCells([
      ['BẢNG KÊ NHÀ CUNG CẤP'],
      ['STT', 'Tên', 'Điện thoại', 'Mã số thuế'],
      [1, 'Cty A', '0901234567', A],
      [2, 'Cty B', '0912345678', B],
    ]);
    expect(r).toEqual({ cells: [A, B], column: 'Mã số thuế' });
  });
  it('bảng kê có cả bên mua và bên bán: lấy bên bán', () => {
    const r = pickMstCells([
      ['MST người mua', 'MST người bán'],
      [A, B],
    ]);
    expect(r).toEqual({ cells: [B], column: 'MST người bán' });
  });
  it('không có tên cột: lấy cột nhiều mã hợp lệ nhất', () => {
    expect(
      pickMstCells([
        ['Cty A', '0901234567', A],
        ['Cty B', '', B],
      ]).cells,
    ).toEqual([A, B]);
  });
  it('cột tên «MST» mà mọi mã đều sai: vẫn lấy cột đó để báo lỗi, không nhảy sang cột điện thoại', () => {
    const r = pickMstCells([
      ['Tên', 'MST', 'Điện thoại'],
      ['A', '316118784', '0912345604'], // Excel làm mất số 0 đầu; 0912345604 qua được số kiểm tra
      ['B', '101248141', '0912345611'],
    ]);
    expect(r).toEqual({ cells: ['316118784', '101248141'], column: 'MST' });
  });
  it('không có tên cột, hai cột cùng số mã đúng: chọn cột ít mã sai hơn', () => {
    const r = pickMstCells([
      ['0912345604', A],
      ['0912345611', B],
      ['0912345678', ''],
    ]);
    expect(r.cells).toEqual([A, B]);
  });
  it('dòng «MST: …» của công ty mình ở đầu file không bị hiểu là tên cột', () => {
    const r = pickMstCells([['MST: 0110866338'], ['Tên', 'MST'], ['A', A], ['B', B]]);
    expect(r.cells).toEqual([A, B]);
  });
});

describe('CSV', () => {
  it('dấu nháy, dấu phẩy và xuống dòng trong ô', () => {
    expect(parseCsv('a,"b, ""c""\nd",e\r\n1,2,3')).toEqual([
      ['a', 'b, "c"\nd', 'e'],
      ['1', '2', '3'],
    ]);
  });
  it('phân cách «;», UTF-8 có BOM', async () => {
    expect(await codes(new Blob([`﻿Tên;MST\nCty A;${A}\nCty B;${B}`]))).toEqual([A, B]);
  });
  it('UTF-16 (Excel «Unicode Text»)', async () => {
    const buf = Buffer.from(`﻿Tên\tMST\r\nCty A\t${A}\r\n`, 'utf16le');
    expect(await codes(new Blob([buf]))).toEqual([A]);
  });
  it('mã bị Excel đổi thành 3.16E+08 thì báo, không bỏ qua', async () => {
    const { cells } = await readMstFile(new Blob([`Tên,MST\nA,${A}\nB,3.16E+08`]));
    expect(parseMstList(cells).errors).toEqual([{ input: '3.16E+08', reason: 'scientific' }]);
  });
});

describe('Excel', () => {
  it('ô chữ giữ số 0 đầu; ô số mất số 0 đầu thì gợi ý', async () => {
    const file = await xlsx([
      ['Tên', 'MST'],
      ['A', B],
      ['B', 316118784],
    ]);
    const { cells, column } = await readMstFile(file);
    expect(column).toBe('MST');
    const r = parseMstList(cells);
    expect(r.codes).toEqual([B]);
    expect(r.errors).toEqual([{ input: '316118784', reason: 'missing_zero', suggestion: A }]);
  });
  it('nhiều sheet: lấy sheet có nhiều mã nhất', async () => {
    const file = await xlsx([
      { sheet: 'Bìa', data: [['Ghi chú', 'không có mã']] },
      { sheet: 'NCC', data: [['MST'], [A], [B]] },
    ]);
    expect(await codes(file)).toEqual([A, B]);
  });
});

it('file không đọc được: báo đúng lý do', async () => {
  const code = (file) => readMstFile(file).then(null, (e) => e.code);
  expect(await code(bytes(0xd0, 0xcf, 0x11, 0xe0, 1))).toBe('old_excel');
  expect(await code(bytes(0x50, 0x4b, 3, 4, 9, 9))).toBe('broken');
  expect(await code(new Blob(['%PDF-1.7']))).toBe('format');
  expect(await code(new Blob(['<html><table>']))).toBe('format');
  expect(await code(new Blob(['']))).toBe('empty');
  expect(await code(new Blob(['Tên,Ghi chú\nA,B']))).toBe('empty');
  expect(await code({ size: MAX_FILE_BYTES + 1 })).toBe('too_big');
});

describe('giới hạn kích thước', () => {
  it('đọc được dung lượng sau giải nén của file xlsx', async () => {
    const file = await xlsx([[{ value: 'MST' }], [{ value: A }]], { sheet: 'Sheet1' });
    const size = unzippedSize(new Uint8Array(await file.arrayBuffer()));
    expect(size).toBeGreaterThan(1000);
    expect(size).toBeLessThan(100_000);
    expect(unzippedSize(new Uint8Array([0x50, 0x4b, 1, 2]))).toBe(-1);
  });
  it('file xlsx giải nén ra quá lớn → báo file quá lớn, không mở', async () => {
    // Mục lục zip giả: một tệp 100 MB sau giải nén.
    const zip = new Uint8Array(46 + 22);
    const v = new DataView(zip.buffer);
    zip.set([0x50, 0x4b]);
    v.setUint32(0, 0x02014b50, true);
    v.setUint32(24, 100 * 1024 * 1024, true);
    v.setUint32(46, 0x06054b50, true);
    v.setUint16(46 + 10, 1, true);
    v.setUint32(46 + 16, 0, true);
    await expect(readMstFile(new Blob([zip]))).rejects.toMatchObject({ code: 'too_big' });
  });
  it('quá số dòng → báo, không treo', async () => {
    const csv = `MST\n${`${A}\n`.repeat(MAX_ROWS + 1)}`;
    await expect(readMstFile(new Blob([csv]))).rejects.toMatchObject({ code: 'too_many_rows' });
  });
});
