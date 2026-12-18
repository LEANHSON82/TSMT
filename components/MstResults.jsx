'use client';

// Sortable results table with filters, copy and Excel export.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { M } from '@/lib/messages';
import { commonCheckedAt, downloadResults, rowValues } from '@/lib/mst-export';
import { describe, filterRows, shortStatus, sortRows } from '@/lib/tax-status';
import { copyText } from '@/lib/copy-text';
import { IconCheck, IconCopy, IconDownload } from './Icons';

const T = M.checker;

export const GROUPS = ['risk', 'attention', 'unknown', 'unchecked', 'pending', 'normal'];
export const TONE = {
  risk: 'text-danger',
  attention: 'text-amber-ink',
  unknown: 'text-ink-2',
  unchecked: 'text-ink-2',
  normal: 'text-ok-strong',
  pending: 'text-muted',
};

const FIND_FROM = 21;

const COL_KEYS = ['stt', 'mst', 'name', 'office', 'checkedAt', 'status'];
const COL_WIDTH = {
  stt: 'w-[3.5rem]',
  mst: 'w-[12rem]',
  name: '',
  office: 'w-[14%]',
  checkedAt: 'w-[8.5rem]',
  status: 'w-[13rem] xl:w-[17rem]',
};
const rowCopy = 'h-8 w-8 justify-center -my-1 text-muted hover:bg-page hover:text-ink';
const groupCopy = 'min-h-9 px-2 text-sm font-semibold text-ink hover:bg-page';

const textKey = (v) => String(v || '').normalize('NFC');

function compareRows(a, b, key, order) {
  switch (key) {
    case 'stt':
      return (order.get(a.mst) || 0) - (order.get(b.mst) || 0);
    case 'mst':
      return a.mst.localeCompare(b.mst, 'vi', { numeric: true });
    case 'name':
      return (
        textKey(a.personal ? T.personal : a.name).localeCompare(
          textKey(b.personal ? T.personal : b.name),
          'vi',
          { numeric: true, sensitivity: 'base' },
        ) ||
        textKey(a.address).localeCompare(textKey(b.address), 'vi', {
          numeric: true,
          sensitivity: 'base',
        })
      );
    case 'office':
      return textKey(a.taxOffice).localeCompare(textKey(b.taxOffice), 'vi', {
        numeric: true,
        sensitivity: 'base',
      });
    case 'checkedAt':
      return (Date.parse(a.checkedAt) || 0) - (Date.parse(b.checkedAt) || 0);
    case 'status':
      return GROUPS.indexOf(describe(a).level) - GROUPS.indexOf(describe(b).level);
    default:
      return 0;
  }
}

function Copy({ text, label, children, className = '' }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button
      type="button"
      aria-label={children ? undefined : label}
      title={children ? undefined : label}
      onClick={async () => setDone(await copyText(text))}
      className={`inline-flex flex-none items-center gap-1.5 rounded-md ${className}`}
    >
      {done ? <IconCheck size={16} className="text-ok-strong" /> : <IconCopy size={16} />}
      {children && <span>{done ? T.copied : children}</span>}
      <span aria-live="polite" className="sr-only">
        {done ? T.copied : ''}
      </span>
    </button>
  );
}

function Row({ row, index, showTime }) {
  const router = useRouter();
  const [mst, name, address, office, status, checkedAt] = rowValues(row);
  const { level } = describe(row);

  const href = row.result === 'found' ? `/mst/${encodeURIComponent(row.mst)}` : null;
  const cell = 'block max-lg:col-start-2 lg:table-cell lg:px-3 lg:py-2.5 lg:align-top';
  function openDetail(e) {
    if (!href) return;

    if (e.target.closest('a, button, input, select, textarea')) return;
    if (window.getSelection()?.toString()) return;
    router.push(href);
  }
  return (
    <tr
      role="row"
      data-level={level}
      onClick={openDetail}
      className={`grid grid-cols-[1.75rem_1fr] gap-x-2 gap-y-0.5 border-t border-line-soft px-4 py-3 text-sm text-ink transition-colors duration-150 hover:bg-page lg:table-row lg:p-0 ${href ? 'cursor-pointer' : ''}`}
    >
      <td
        role="cell"
        className="block pt-px text-muted tabular-nums max-lg:row-span-5 lg:table-cell lg:py-3 lg:pr-2 lg:pl-5 lg:align-top"
      >
        {index}
      </td>
      <td role="cell" className={cell}>
        <span className="inline-flex items-center gap-0.5">
          {href ? (
            <Link
              href={href}
              prefetch={false}
              title={T.detail.open(mst)}
              className="text-body font-semibold whitespace-nowrap text-ink no-underline tabular-nums"
            >
              {mst}
            </Link>
          ) : (
            <span className="text-body font-semibold whitespace-nowrap tabular-nums">{mst}</span>
          )}
          <Copy text={row.mst} label={T.copyMst(row.mst)} className={rowCopy} />
        </span>
      </td>
      <td role="cell" className={`${cell} ${name || address ? '' : 'max-lg:hidden'}`}>
        {name && (
          <span className="flex items-start gap-0.5">
            {href && !row.personal ? (
              <Link href={href} prefetch={false} className="font-semibold text-ink no-underline">
                {name}
              </Link>
            ) : (
              <span className={row.personal ? 'text-muted' : 'font-semibold'}>{name}</span>
            )}
            {!row.personal && (
              <Copy text={row.name} label={T.copyName(row.mst)} className={rowCopy} />
            )}
          </span>
        )}
        {address && <span className="block text-[0.8125rem] text-ink-2">{address}</span>}
      </td>
      <td
        role="cell"
        className={`${cell} text-[0.8125rem] text-ink-2 ${office ? '' : 'max-lg:hidden'}`}
      >
        <span className="text-muted lg:hidden">{T.columns[3]}: </span>
        {office}
      </td>
      {showTime && (
        <td
          role="cell"
          className={`${cell} text-[0.8125rem] text-ink-2 ${checkedAt ? '' : 'max-lg:hidden'}`}
        >
          <span className="text-muted lg:hidden">{T.columns[5]}: </span>
          {checkedAt}
        </td>
      )}
      <td role="cell" title={status} className={`${cell} font-semibold lg:pr-5 ${TONE[level]}`}>
        <span className="text-muted lg:hidden">{T.columns[4]}: </span>
        {shortStatus(row)}
      </td>
    </tr>
  );
}

export default memo(MstResults);

function MstResults({ ref, rows, mock, progress, outdated, level = 'all', onLevel }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState({ key: 'stt', dir: 'asc' });
  const q = useDeferredValue(query);
  const findRef = useRef(null);

  const order = useMemo(() => new Map(rows.map((r, i) => [r.mst, i + 1])), [rows]);
  const sorted = useMemo(() => sortRows(rows), [rows]);
  const filtered = useMemo(() => filterRows(rows, { level, q }), [rows, level, q]);
  const visible = useMemo(() => {
    const dir = sort.dir === 'desc' ? -1 : 1;
    return [...filtered].sort((a, b) => {
      const cmp = compareRows(a, b, sort.key, order);
      if (cmp) return cmp * dir;
      return (order.get(a.mst) || 0) - (order.get(b.mst) || 0);
    });
  }, [filtered, sort, order]);
  const shownCount = visible.length;
  const visibleNames = useMemo(() => visible.filter((r) => r.name && !r.personal), [visible]);

  const sameTime = useMemo(() => Boolean(commonCheckedAt(rows)), [rows]);
  const columns = COL_KEYS.map((key, i) => ({
    key,
    label: T.tableCols[i],
    width: COL_WIDTH[key],
  })).filter((c) => !(sameTime && c.key === 'checkedAt'));

  function toggleSort(key) {
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' },
    );
  }

  async function onExport() {
    if (exporting) return;
    setExporting(true);
    setExportError(false);
    try {
      await downloadResults(sorted, { mock });
      track('mst_export', { total: sorted.length });
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section aria-labelledby="mst-result-title" className="mt-7">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2
          id="mst-result-title"
          ref={ref}
          tabIndex={-1}
          className="mr-auto scroll-mt-32 text-h2-m font-semibold text-title outline-none md:text-h2"
        >
          {T.resultTitle(rows.length)}
        </h2>
        {rows.length >= FIND_FROM && (
          <input
            ref={findRef}
            type="search"
            aria-label={T.findLabel}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={T.findPlaceholder}
            autoComplete="off"
            className="h-11 w-full rounded-lg border border-field bg-white px-3 text-base text-ink placeholder:text-placeholder hover:border-ink-2 sm:w-60 lg:w-72"
          />
        )}
        <button
          type="button"
          onClick={onExport}
          disabled={!rows.length}
          aria-disabled={exporting}
          className="font-head inline-flex h-11 items-center gap-2 rounded-lg border border-field bg-white px-4 text-body font-semibold text-ink hover:border-ink disabled:opacity-70 aria-disabled:opacity-70"
        >
          <IconDownload size={18} />
          {exporting ? T.exporting : T.export(rows.length)}
        </button>
      </div>
      {outdated && (
        <p
          role="status"
          className="mb-3 rounded-lg border border-line bg-white px-4 py-2.5 text-sm text-ink"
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
          className="mb-3 rounded-lg border border-line bg-white px-4 py-2.5 text-sm text-ink"
        >
          {progress}
        </p>
      )}
      <p role="status" className="sr-only">
        {q ? T.shown(shownCount) : ''}
      </p>
      {!visible.length && (
        <div className="panel flex flex-wrap items-center gap-x-4 px-5 py-3 text-body text-ink-2">
          {T.noMatch}
          <button
            type="button"
            onClick={() => {
              setQuery('');
              onLevel?.('all');
              findRef.current?.focus();
            }}
            className="lnk-hover inline-flex min-h-11 items-center font-semibold text-ink"
          >
            {T.clearFilter}
          </button>
        </div>
      )}
      {visible.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-x-1">
          <Copy text={visible.map((r) => r.mst).join('\n')} className={groupCopy}>
            {T.copyCodes}
          </Copy>
          {visibleNames.length > 0 && (
            <Copy text={visibleNames.map((r) => r.name).join('\n')} className={groupCopy}>
              {T.copyNames}
            </Copy>
          )}
        </div>
      )}
      <div className="panel overflow-hidden" hidden={!visible.length}>
        <table
          role="table"
          aria-labelledby="mst-result-title"
          className="block w-full lg:table lg:table-fixed"
        >
          <thead role="rowgroup" className="max-lg:hidden">
            <tr role="row" className="bg-white">
              {columns.map((c) => {
                const active = sort.key === c.key;
                return (
                  <th
                    key={c.key}
                    role="columnheader"
                    scope="col"
                    aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={`px-3 py-2.5 text-left text-meta font-semibold text-ink-2 first:pr-2 first:pl-5 last:pr-5 ${c.width}`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(c.key)}
                      title={`Sắp xếp theo ${c.label}`}
                      className="inline-flex items-center gap-1 text-meta font-semibold text-ink-2 hover:text-ink"
                    >
                      {c.label}
                      <span aria-hidden="true" className={active ? 'text-ink' : 'text-line-strong'}>
                        {active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody role="rowgroup" className="block lg:table-row-group">
            {visible.map((row) => (
              <Row key={row.mst} row={row} index={order.get(row.mst)} showTime={!sameTime} />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
