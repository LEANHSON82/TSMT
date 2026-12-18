// Cổng thuế giả: cùng dạng dữ liệu với API thật, lần lượt đi qua mọi trường hợp. Tên, địa chỉ đều là giả.
const CASES = ['00', '00', '06', '00', '05', '00', '03', 'none', '00', '01', 'HKD', 'error', '99'];

/** null = cổng lỗi. */
export function mockTaxOffice(mst, index) {
  const kind = CASES[index % CASES.length];
  if (kind === 'error') return null;
  const exists = kind !== 'none';
  const of = (value) => (exists ? value : null);
  return {
    mst: of(mst),
    tennnt: of(`CÔNG TY GIẢ LẬP SỐ ${index + 1}`),
    dctsdchi: of(`Số ${index + 1} Đường Giả Lập`),
    dctsxaten: of('Phường Thử Nghiệm'),
    dctshuyenten: null,
    dctstinhten: of('Thành phố Hà Nội'),
    tencqt: of('Thuế cơ sở giả lập'),
    tthai: of(kind === 'HKD' ? '00' : kind),
    loainnt: of(kind === 'HKD' ? 'HKD_CN' : 'KHAC'),
  };
}
