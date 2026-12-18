'use client';

// Detail view for one checked MST.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { M } from '@/lib/messages';
import { copyText } from '@/lib/copy-text';
import { formatCheckedAt } from '@/lib/mst-export';
import { loadMstResults } from '@/lib/mst-results-store';
import { describe, shortStatus } from '@/lib/tax-status';
import {
  IconCalendar,
  IconCheck,
  IconChevronLeft,
  IconCopy,
  IconLandmark,
  IconMap,
  IconMapPin,
} from './Icons';

const T = M.checker;

const TONE_TEXT = {
  normal: 'text-ok-strong',
  risk: 'text-danger',
  attention: 'text-amber-ink',
  unknown: 'text-ink-2',
  unchecked: 'text-ink-2',
  pending: 'text-muted',
};

const copyLine =
  'lnk-hover inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink';

function CopyButton({ text, label, children, className = '' }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return undefined;
    const timer = setTimeout(() => setDone(false), 1500);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <button
      type="button"
      aria-label={children ? undefined : label}
      title={children ? undefined : label}
      onClick={async () => setDone(await copyText(text))}
      className={className}
    >
      {done ? (
        <IconCheck size={16} className="text-ok-strong" />
      ) : (
        <IconCopy size={16} className="text-muted" />
      )}
      {children && <span>{done ? T.detail.copied : children}</span>}
      <span aria-live="polite" className="sr-only">
        {done ? T.detail.copied : ''}
      </span>
    </button>
  );
}

function InfoRow({ icon: Icon, label, children, action }) {
  return (
    <div className="border-t border-line-soft px-4 py-3 first:border-t-0 md:grid md:grid-cols-[224px_minmax(0,1fr)] md:gap-x-3 md:px-6">
      <dt className="flex items-center gap-2.5 self-start text-sm leading-6 text-ink-2">
        <Icon size={18} className="flex-none text-amber-ink" />
        {label}
      </dt>
      <dd className="mt-0.5 min-w-0 pl-7 text-[0.9375rem] leading-6 break-words text-ink md:mt-0 md:pl-0">
        {children}
        {action && <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1">{action}</div>}
      </dd>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-ink no-underline hover:underline hover:underline-offset-4"
    >
      <IconChevronLeft size={18} />
      {T.detail.back}
    </Link>
  );
}

export default function MstDetail({ mst }) {
  const [state, setState] = useState({ loaded: false, row: null, mock: false });

  useEffect(() => {
    const saved = loadMstResults();
    const row = saved?.rows?.find((r) => r.mst === mst) || null;
    setState({ loaded: true, row, mock: Boolean(saved?.mock) });
  }, [mst]);

  const { loaded, row, mock } = state;

  if (!loaded) {
    return (
      <main className="pb-12 md:pb-16">
        <section className="tool-hero">
          <div className="site-wrap relative max-w-[960px] pt-3 pb-10 md:pt-4 md:pb-12">
            <BackLink />
          </div>
        </section>
        <div className="site-wrap relative z-[2] -mt-6 max-w-[960px] md:-mt-7">
          <p role="status" className="tool-card px-4 py-5 text-body text-muted md:px-6">
            Đang tải thông tin…
          </p>
        </div>
      </main>
    );
  }

  if (!row) {
    return (
      <main className="pb-12 md:pb-16">
        <section className="tool-hero">
          <div className="site-wrap relative max-w-[960px] pt-3 pb-10 md:pt-4 md:pb-12">
            <BackLink />
          </div>
        </section>
        <div className="site-wrap relative z-[2] -mt-6 max-w-[960px] md:-mt-7">
          <section className="tool-card px-4 py-6 md:px-6">
            <h1 className="font-head text-[1.25rem] leading-snug font-[700] text-title md:text-[1.5rem]">
              {T.detail.notFoundTitle(mst)}
            </h1>
            <p className="mt-2 max-w-[680px] text-body text-ink-2">{T.detail.notFoundBody}</p>
          </section>
        </div>
      </main>
    );
  }

  const desc = describe(row);
  const name = row.personal ? T.personal : row.name || '';
  const mapUrl = row.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(row.address)}`
    : '';
  const invoice = [
    name && `Tên đơn vị: ${name}`,
    `Mã số thuế: ${mst}`,
    row.address && `Địa chỉ: ${row.address}`,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <main className="pb-12 md:pb-16">
      <section className="tool-hero">
        <div className="site-wrap relative max-w-[960px] pt-3 pb-[64px] md:pt-4 md:pb-[84px]">
          <BackLink />
          <h1 className="font-head mt-3 text-[1.5rem] leading-tight font-[700] text-balance text-title md:mt-4 md:text-[2rem]">
            {name || `${T.columns[0]} ${mst}`}
          </h1>
        </div>
      </section>

      <div className="site-wrap relative z-[2] -mt-[44px] max-w-[960px] md:-mt-[64px]">
        <section aria-label={T.detail.info} className="tool-card overflow-hidden">
          <div className="border-b border-line-soft px-4 py-4 md:px-6 md:py-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="text-sm text-ink-2">{T.columns[0]}</span>
              <span className="font-head text-[1.25rem] leading-7 font-[700] tracking-[0.01em] text-ink tabular-nums">
                {mst}
              </span>
              <CopyButton
                text={mst}
                label={T.detail.copyMst}
                className={`${copyLine} -my-3 h-11 w-11 justify-center rounded-md hover:bg-page`}
              />
              <span
                title={desc.label}
                className={`text-sm leading-6 font-semibold ${TONE_TEXT[desc.level] || TONE_TEXT.unknown}`}
              >
                {shortStatus(row)}
              </span>
            </div>
          </div>
          <dl className="py-1">
            {row.address && (
              <InfoRow
                icon={IconMapPin}
                label={T.detail.address}
                action={
                  <>
                    <CopyButton
                      text={row.address}
                      label={T.detail.copyAddress}
                      className={copyLine}
                    >
                      {T.detail.copy}
                    </CopyButton>
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lnk-hover inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink no-underline"
                    >
                      <IconMap size={18} className="flex-none text-muted" />
                      {T.detail.viewMap}
                    </a>
                  </>
                }
              >
                {row.address}
              </InfoRow>
            )}
            {row.taxOffice && (
              <InfoRow icon={IconLandmark} label={T.detail.taxOffice}>
                {row.taxOffice}
              </InfoRow>
            )}
            {row.checkedAt && (
              <InfoRow icon={IconCalendar} label={T.detail.checkedAt}>
                <span className="tabular-nums">{formatCheckedAt(row.checkedAt)}</span>
              </InfoRow>
            )}
          </dl>
        </section>

        {!row.personal && name && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <CopyButton
              text={invoice}
              label={T.detail.copyInvoice}
              className="font-head inline-flex min-h-11 items-center gap-2 rounded-lg border border-field bg-white px-4 text-body font-semibold text-ink hover:border-ink"
            >
              {T.detail.copyInvoice}
            </CopyButton>
          </div>
        )}

        {mock && (
          <p className="mt-4 rounded-lg border border-sun-line bg-sun-soft px-4 py-2.5 text-sm font-semibold text-ink">
            {T.mockNotice}
          </p>
        )}
      </div>
    </main>
  );
}
