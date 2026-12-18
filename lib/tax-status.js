// Tax status mapping, sorting and row conversion.

export const STATUS_CODES = {
  active: '00',
  closed: '01',
  stopped: '03',
  suspended: '05',
  moved: '06',
};

const STATUSES = {
  '00': { label: 'Active', level: 'normal' },
  '01': { label: 'Tax code terminated', level: 'risk' },
  '03': { label: 'Ceased operations, tax code not yet closed', level: 'risk' },
  '05': { label: 'Temporarily suspended', level: 'attention' },
  '06': { label: 'Not operating at registered address', level: 'risk' },
};

export function describe(row) {
  if (row.result === 'pending') return { label: 'Pending', level: 'pending' };
  if (row.result === 'unchecked') return { label: 'Could not check', level: 'unchecked' };
  if (row.result === 'not_found') return { label: 'Tax code not found', level: 'risk' };
  return Object.hasOwn(STATUSES, row.status ?? '')
    ? STATUSES[row.status]
    : { label: 'Unknown', level: 'unknown' };
}

const SHORT_STATUSES = {
  '00': 'Active',
  '01': 'Terminated',
  '03': 'Ceased, not closed',
  '05': 'Suspended',
  '06': 'Not at registered address',
};

export function shortStatus(row) {
  if (row.result === 'pending') return 'Pending';
  if (row.result === 'unchecked') return 'Could not check';
  if (row.result === 'not_found') return 'Tax code not found';
  return SHORT_STATUSES[row.status] ?? 'Unknown';
}

const ORDER = ['risk', 'attention', 'unknown', 'unchecked', 'normal', 'pending'];

export function sortRows(rows) {
  return [...rows].sort(
    (a, b) => ORDER.indexOf(describe(a).level) - ORDER.indexOf(describe(b).level),
  );
}

export const plain = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

export function filterRows(rows, { level = 'all', q = '' } = {}) {
  const text = plain(q);
  const code = text.replace(/[\s.]/g, '');
  return rows.filter(
    (row) =>
      (level === 'all' || describe(row).level === level) &&
      (!text ||
        row.mst.includes(code) ||
        [row.name, row.address].some((v) => plain(v || '').includes(text))),
  );
}

export function rowFromTaxOffice(mst, data, checkedAt) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || !('mst' in data))
    return { mst, result: 'unchecked', checkedAt };
  if (!data.mst) {
    const blank = Object.values(data).every((v) => v === null || v === '');
    return { mst, result: blank ? 'not_found' : 'unchecked', checkedAt };
  }
  const digits = (s) => String(s).replace(/\D/g, '');
  if (digits(data.mst) !== digits(mst)) return { mst, result: 'unchecked', checkedAt };
  const status = String(data.tthai ?? '');
  if (!Object.hasOwn(STATUSES, status))
    console.warn(
      'Tax portal returned an unknown status code:',
      JSON.stringify(status.slice(0, 20)),
      String(data.tthaiten ?? '').slice(0, 100),
    );
  const row = { mst, result: 'found', status, taxOffice: data.tencqt || '', checkedAt };
  if (data.loainnt === 'HKD_CN') return { ...row, personal: true };
  return {
    ...row,
    name: data.tennnt || '',
    address: [data.dctsdchi, data.dctsxaten, data.dctshuyenten, data.dctstinhten]
      .filter(Boolean)
      .join(', '),
  };
}
