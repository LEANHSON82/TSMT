'use client';

// Bảng kết quả kiểm tra MST. ≥ 1024px: bảng 6 cột. Nhỏ hơn: mỗi MST một khối, MST và tình trạng ở đầu.
// Cùng một <table> cho cả hai (chỉ đổi display), nên phải ghi role: đổi display làm mất ngữ nghĩa bảng ở vài trình duyệt.
import { memo, useDeferredValue, useMemo, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { M } from '@/lib/messages';
import { downloadResults, rowValues } from '@/lib/mst-export';
import { describe, filterRows, sortRows } from '@/lib/tax-status';

const T = M.checker;
const LEVELS = ['risk', 'attention', 'unknown', 'unchecked', 'normal', 'pending'];
const TONE = {
  risk: 'font-semibold text-danger',
  attention: 'font-semibold text-amber-ink',
  unknown: 'font-semibold text-off',
  unchecked: 'font-semibold text-off',
  normal: 'text-ok-strong',
  pending: 'text-muted',
};
// Ít dòng thì nhìn là thấy, không cần ô tìm.
const FIND_FROM = 21;
const WIDTHS = ['w-[11rem]', 'w-[21%]', '', 'w-[16%]', 'w-[17%]', 'w-[7rem]'];

function Row({ row }) {
  const [mst, name, address, office, status, checkedAt] = rowValues(row);
  const { level } = describe(row);
  const cell = 'block lg:table-cell lg:px-3 lg:py-3 lg:align-top';
  // Dòng phụ trên điện thoại: nhãn đứng trước giá trị; ô rỗng thì ẩn cả dòng.
  const field = (value) => `${cell} ${value ? '' : 'max-lg:hidden'}`;
  const label = (i) => <span className="text-muted lg:hidden">{T.columns[i]}: </span>;
  return (
    <tr
      role="row"
      data-level={level}
      className="flex flex-col gap-1 border-b border-line-soft px-4 py-3.5 text-sm text-ink last:border-b-0 lg:table-row lg:p-0"
    >
      <td
        role="cell"
        className={`${cell} text-body font-semibold whitespace-nowrap tabular-nums lg:pl-5`}
      >
        {mst}
      </td>
      <td
        role="cell"
        className={`${field(name)} max-lg:order-2 ${row.personal ? 'text-muted' : 'font-semibold'}`}
      >
        {name}
      </td>
      <td role="cell" className={`${field(address)} text-ink-2 max-lg:order-3`}>
        {address}
      </td>
      <td role="cell" className={`${field(office)} text-ink-2 max-lg:order-4`}>
        {label(3)}
        {office}
      </td>
      <td role="cell" className={`${cell} max-lg:order-1 ${TONE[level]}`}>
        {status}
      </td>
      <td role="cell" className={`${field(checkedAt)} text-ink-2 max-lg:order-5 lg:pr-5`}>
        {label(5)}
        {checkedAt}
      </td>
    </tr>
  );
}

// memo: gõ ở ô nhập danh sách không vẽ lại bảng.
export default memo(MstResults);

function MstResults({ ref, rows, mock, progress, outdated }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [picked, setPicked] = useState('all');
  const filterRef = useRef(null);
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query);
  const counts = LEVELS.map((l) => [l, rows.filter((r) => describe(r).level === l).length]).filter(
    ([, n]) => n,
  );
  // Mức đang lọc không còn dòng nào (mã chờ đã tra xong) thì trở về «Tất cả».
  const level = counts.some(([l]) => l === picked) ? picked : 'all';
  // Còn mã đang chờ thì giữ thứ tự nhập, không để dòng nhảy chỗ mỗi lần có kết quả mới.
  const sorted = useMemo(
    () => (rows.some((r) => r.result === 'pending') ? rows : sortRows(rows)),
    [rows],
  );
  const shown = useMemo(() => filterRows(sorted, { level, q }), [sorted, level, q]);

  async function onExport() {
    if (exporting) return;
    setExporting(true);
    setExportError(false);
    try {
      await downloadResults(shown, { mock });
      track('mst_export', { total: shown.length });
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section aria-labelledby="mst-result-title" className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2
          id="mst-result-title"
          ref={ref}
          tabIndex={-1}
          className="scroll-mt-32 text-h2-m font-semibold text-title outline-none md:text-h2"
        >
          {T.resultTitle(rows.length)}
        </h2>
        <button
          type="button"
          onClick={onExport}
          disabled={!shown.length}
          aria-disabled={exporting}
          className="inline-flex min-h-11 items-center rounded-lg border border-field bg-white px-4 text-body font-semibold text-brand hover:border-brand disabled:opacity-70 aria-disabled:opacity-70"
        >
          {exporting ? T.exporting : T.export(shown.length)}
        </button>
      </div>
      <p className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-body">
        {counts.map(([l, n]) => (
          <span key={l} className={TONE[l]}>
            {T.levels[l]}: {n}
          </span>
        ))}
      </p>
      {outdated && (
        <p
          role="status"
          className="mb-3 rounded-lg border border-line bg-page px-4 py-2.5 text-sm text-ink"
        >
          {T.outdated}
        </p>
      )}
      {exportError && (
        <p role="alert" className="mb-3 text-sm font-semibold text-danger">
          {T.exportError}
        </p>
      )}
      {mock && (
        <p className="mb-3 rounded-lg border border-sun-line bg-sun-soft px-4 py-2.5 text-sm font-semibold text-ink">
          {T.mockNotice}
        </p>
      )}
      {progress && (
        <p
          role="status"
          className="mb-3 rounded-lg border border-line bg-page px-4 py-2.5 text-sm text-ink"
        >
          {progress}
        </p>
      )}
      <div className="mb-3 flex flex-col gap-3 sm:flex-row">
        <select
          ref={filterRef}
          aria-label={T.filterLabel}
          value={level}
          onChange={(e) => setPicked(e.target.value)}
          className="select-chevron h-11 w-full cursor-pointer rounded-lg border border-field bg-white px-3 text-base text-ink hover:border-ink-2 sm:w-64"
        >
          {[['all', rows.length], ...counts].map(([l, n]) => (
            <option key={l} value={l}>
              {T.levels[l]} ({n})
            </option>
          ))}
        </select>
        {rows.length >= FIND_FROM && (
          <input
            type="search"
            aria-label={T.findLabel}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={T.findPlaceholder}
            autoComplete="off"
            className="h-11 w-full rounded-lg border border-field bg-white px-3 text-base text-ink hover:border-ink-2 sm:w-80"
          />
        )}
      </div>
      <p role="status" className="sr-only">
        {shown.length < rows.length ? T.shown(shown.length) : ''}
      </p>
      {!shown.length && (
        <div className="panel flex flex-wrap items-center gap-x-4 px-5 py-3 text-body text-ink-2">
          {T.noMatch}
          <button
            type="button"
            onClick={() => {
              setPicked('all');
              setQuery('');
              filterRef.current?.focus();
            }}
            className="lnk-hover inline-flex min-h-11 items-center font-semibold text-brand"
          >
            {T.clearFilter}
          </button>
        </div>
      )}
      <div className="panel" hidden={!shown.length}>
        <table
          role="table"
          aria-labelledby="mst-result-title"
          className="block w-full lg:table lg:table-fixed"
        >
          <thead role="rowgroup" className="max-lg:sr-only">
            <tr role="row" className="border-b border-line">
              {T.columns.map((c, i) => (
                <th
                  key={c}
                  role="columnheader"
                  scope="col"
                  className={`px-3 py-3 text-left text-meta font-semibold text-ink-2 first:pl-5 last:pr-5 ${WIDTHS[i]}`}
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block lg:table-row-group">
            {shown.map((row) => (
              <Row key={row.mst} row={row} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted">{T.disclaimer}</p>
    </section>
  );
}
