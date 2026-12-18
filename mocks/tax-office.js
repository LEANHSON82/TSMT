// Mock tax-office responses for local development and tests.

const CASES = ['00', '00', '06', '00', '05', '00', '03', 'none', '00', '01', 'HKD', 'error', '99'];

export function mockTaxOffice(mst, index) {
  const kind = CASES[index % CASES.length];
  if (kind === 'error') return null;
  const exists = kind !== 'none';
  const of = (value) => (exists ? value : null);
  return {
    mst: of(mst),
    tennnt: of(`MOCK COMPANY ${index + 1}`),
    dctsdchi: of(`No. ${index + 1} Test Street`),
    dctsxaten: of('Test Ward'),
    dctshuyenten: null,
    dctstinhten: of('Hanoi'),
    tencqt: of('Mock Tax Office'),
    tthai: of(kind === 'HKD' ? '00' : kind),
    loainnt: of(kind === 'HKD' ? 'HKD_CN' : 'KHAC'),
  };
}
