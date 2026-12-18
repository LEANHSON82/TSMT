'use client';

// Bulk MST input form, job polling and summary.
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { track } from '@/lib/analytics';
import { M } from '@/lib/messages';
import { commonCheckedAt, formatCheckedAt } from '@/lib/mst-export';
import { ACCEPT, readMstFile } from '@/lib/mst-file';
import { MAX_MST, fixText, parseMstList } from '@/lib/mst-list';
import { loadMstResults, removeMstResults, saveMstResults } from '@/lib/mst-results-store';
import { safeSession } from '@/lib/storage';
import { describe } from '@/lib/tax-status';
import { IconAlert, IconClipboard, IconFile, IconUpload } from './Icons';
import MstResults, { GROUPS, TONE } from './MstResults';

const T = M.checker;
const ERRORS_SHOWN = 5;
const POLL_MS = 4000;
const JOB_KEY = 'mst_job';

const ghostBtn =
  'font-head inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-field bg-white px-4 text-body font-semibold text-ink hover:border-ink';
const sunBtn =
  'font-head inline-flex items-center justify-center gap-2 rounded-lg bg-sun text-base font-[700] text-ink hover:bg-cta-hover';

function ListErrors({ errors, onFix }) {
  const [all, setAll] = useState(false);
  const fixable = errors.filter((e) => e.suggestion);
  const shown = all ? errors : errors.slice(0, ERRORS_SHOWN);
  return (
    <section aria-labelledby="mst-errors" className="rounded-lg border border-line bg-page">
      <div className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2">
        <h2 id="mst-errors" className="text-body font-semibold text-danger">
          {T.errorsTitle(errors.length)}
        </h2>
        {fixable.length > 1 && (
          <button
            type="button"
            onClick={() => onFix(fixable.map((e) => e.suggestion))}
            className="lnk-hover inline-flex min-h-11 items-center text-sm font-semibold text-brand underline"
          >
            {T.fixAll(fixable.length)}
          </button>
        )}
      </div>
      <ul>
        {shown.map((e) => (
          <li
            key={`${e.reason}-${e.input}`}
            className="flex flex-wrap items-center gap-x-4 border-t border-line px-4 py-2 text-sm"
          >
            <span className="min-w-[8rem] font-semibold break-all text-ink tabular-nums">
              {e.input}
            </span>
            <span className="text-ink-2">{T.reasons[e.reason]}</span>
            {e.suggestion && (
              <button
                type="button"
                onClick={() => onFix([e.suggestion])}
                className="lnk-hover inline-flex min-h-11 items-center font-semibold text-brand underline"
              >
                {T.fix(e.suggestion)}
              </button>
            )}
          </li>
        ))}
      </ul>
      {shown.length < errors.length && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="inline-flex min-h-11 w-full items-center border-t border-line px-4 text-sm font-semibold text-brand"
        >
          {T.moreErrors(errors.length - shown.length)}
        </button>
      )}
    </section>
  );
}

function trackDone(rows) {
  track('mst_check_done', {
    total: rows.length,
    risk: rows.filter((r) => describe(r).level === 'risk').length,
  });
}

const unfinished = (rows) =>
  rows.map((row) => (row.result === 'pending' ? { ...row, result: 'unchecked' } : row));

function progressText({ rows, job, pending, etaSeconds, resumeAt, lost }) {
  if (lost) return T.lost;
  if (!pending) return job ? T.done(rows.length) : '';
  const done = rows.length - pending;
  return resumeAt
    ? T.paused(done, rows.length, formatCheckedAt(resumeAt).slice(0, 5))
    : T.progress(done, rows.length, Math.max(1, Math.ceil(etaSeconds / 60)));
}

export default function MstChecker() {
  const [text, setText] = useState('');
  const [fileNote, setFileNote] = useState(null);
  const [readingFile, setReadingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [needTick, setNeedTick] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [level, setLevel] = useState('all');
  const [tab, setTab] = useState('paste');
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef(null);
  const inputRef = useRef(null);
  const submitRef = useRef(null);
  const resultRef = useRef(null);

  const list = useMemo(() => parseMstList(text), [text]);

  const submittedId = result?.submitted ? result.id : null;
  useEffect(() => {
    if (!submittedId) return;
    resultRef.current?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView({ block: 'start' });
  }, [submittedId]);

  const outdated = useMemo(() => {
    if (!result) return false;
    const now = new Set(list.codes);
    return now.size !== result.rows.length || result.rows.some((r) => !now.has(r.mst));
  }, [list, result]);

  useEffect(() => {
    if (result?.rows) saveMstResults(result.rows, result.mock);
  }, [result]);

  useEffect(() => {
    const saved = safeSession.get(JOB_KEY);
    const savedResults = loadMstResults();
    const restoreSaved = () => {
      if (!savedResults?.rows?.length) return;
      setText((t) => t || savedResults.rows.map((r) => r.mst).join('\n'));
      setResult(
        (r) =>
          r ?? {
            rows: savedResults.rows.map((row) =>
              row.result === 'pending' ? { ...row, result: 'unchecked' } : row,
            ),
            mock: Boolean(savedResults.mock),
            id: Date.now(),
          },
      );
    };
    if (!saved) {
      restoreSaved();
      return undefined;
    }
    let stopped = false;
    (async () => {
      const res = await fetch(`/api/kiem-tra-mst?job=${encodeURIComponent(saved)}`).catch(
        () => null,
      );
      if (res?.status === 404) {
        safeSession.remove(JOB_KEY);
        restoreSaved();
        return;
      }
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (stopped || !Array.isArray(data?.rows)) return;
      setText((t) => t || data.rows.map((r) => r.mst).join('\n'));
      setResult((r) => r ?? { ...data, id: Date.now() });
    })();
    return () => {
      stopped = true;
    };
  }, []);

  const job = result?.pending ? result.job : null;
  useEffect(() => {
    if (!job) return undefined;
    let stopped = false;
    let misses = 0;
    let timer;
    async function poll() {
      const res = await fetch(`/api/kiem-tra-mst?job=${job}`).catch(() => null);
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (stopped) return;
      misses = data ? 0 : misses + 1;
      const lost = res?.status === 404 || misses >= 15;
      if (data || lost)
        setResult((r) =>
          r?.job !== job
            ? r
            : data
              ? { ...r, ...data }
              : { ...r, pending: 0, lost, rows: unfinished(r.rows) },
        );
      if (data && !data.pending) trackDone(data.rows);
      else if (!lost) timer = setTimeout(poll, POLL_MS);
    }
    timer = setTimeout(poll, POLL_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [job]);

  async function readFile(file) {
    if (!file || readingFile) return;
    setReadingFile(true);
    setFileNote(null);
    setError('');
    try {
      const { cells, column } = await readMstFile(file);
      setText((t) => [t.trimEnd(), ...cells].filter(Boolean).join('\n'));
      setFileNote({ ok: true, message: T.fileRead(file.name, column) });
      setTab('paste');
    } catch (err) {
      setFileNote({ ok: false, message: T.fileErrors[err?.code] || T.fileErrors.broken });
    } finally {
      setReadingFile(false);
    }
  }

  function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    readFile(file);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    readFile(e.dataTransfer.files?.[0]);
  }

  function edit() {
    flushSync(() => {
      setEditing(true);
      setTab('paste');
    });
    inputRef.current?.focus();
  }

  function clear() {
    setText('');
    setResult(null);
    setEditing(false);
    setLevel('all');
    setTab('paste');
    safeSession.remove(JOB_KEY);
    removeMstResults();
    setFileNote(null);
    setError('');
    inputRef.current?.focus();
  }

  function onFix(suggestions) {
    setText((t) => fixText(t, suggestions));
    setError('');
    submitRef.current?.focus({ preventScroll: true });
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (submitting || readingFile) return;
    setError('');
    if (!list.codes.length) {
      setError(T.errors.empty);
      inputRef.current?.focus();
      return;
    }
    if (list.tooMany) {
      inputRef.current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const { getTurnstileToken } = await import('@/lib/turnstile');
      const token = await getTurnstileToken({ onInteractive: () => setNeedTick(true) })
        .catch(() => null)
        .finally(() => setNeedTick(false));
      if (!token) {
        setError(T.errors.turnstile);
        return;
      }
      const res = await fetch('/api/kiem-tra-mst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codes: list.codes, turnstile_token: token }),
      });
      const data = await res.json().catch(() => null);
      if (res.status === 429)
        setError(T.errors.rate(Math.ceil((data?.retry_after || 3600) / 60), data?.limit || 5));
      else if (res.status === 403) setError(T.errors.turnstile);
      else if (res.status === 503)
        setError(data?.error?.code === 'unavailable' ? T.errors.unavailable : T.errors.busy);
      else if (!res.ok || !Array.isArray(data?.rows)) setError(T.errors.server);
      else {
        setResult({ ...data, id: Date.now(), submitted: true });
        setEditing(false);
        setLevel('all');
        if (data.job) safeSession.set(JOB_KEY, data.job);
        else safeSession.remove(JOB_KEY);
        if (!data.pending) trackDone(data.rows);
      }
    } catch {
      setError(T.errors.network);
    } finally {
      setSubmitting(false);
    }
  }

  const summary = [
    T.valid(list.codes.length),
    list.duplicates > 0 && T.duplicates(list.duplicates),
  ].filter(Boolean);
  const problem = list.tooMany ? T.tooMany(list.codes.length, MAX_MST) : error;

  const inputProblem = list.tooMany || error === T.errors.empty;

  const collapsed = Boolean(result) && !editing;
  const time = result ? commonCheckedAt(result.rows) : '';
  const doneSub = [
    time && T.doneAt(time),
    list.errors.length > 0 && T.doneSkipped(list.errors.length),
  ]
    .filter(Boolean)
    .join(' · ');

  const tally = result
    ? GROUPS.map((l) => [l, result.rows.filter((r) => describe(r).level === l).length]).filter(
        ([, n]) => n,
      )
    : [];

  const shownLevel = tally.some(([l]) => l === level) ? level : 'all';
  const review = tally
    .filter(([l]) => !['normal', 'pending'].includes(l))
    .reduce((n, [, c]) => n + c, 0);
  const tabCls = (on) =>
    `font-head -mb-px inline-flex h-[54px] items-center gap-2 border-b-[3px] text-[0.9375rem] font-semibold whitespace-nowrap ${
      on ? 'border-sun text-ink' : 'border-transparent text-muted hover:text-ink'
    }`;

  return (
    <>
      <div className="site-wrap relative z-[2] -mt-[60px] max-w-[960px] md:-mt-[92px]">
        {collapsed && (
          <div className="tool-card px-4 py-4 md:px-6 md:py-[18px]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <div className="min-w-0">
                <p className="font-head text-[1.125rem] leading-snug font-[700] text-title">
                  {result.pending
                    ? T.checkingTitle(result.rows.length)
                    : T.doneTitle(result.rows.length)}
                  {!result.pending && (
                    <>
                      <span className="max-sm:hidden"> · </span>
                      <span className={`max-sm:block ${review ? 'text-danger' : 'text-ok-strong'}`}>
                        {review ? T.needReview(review) : T.noneToReview}
                      </span>
                    </>
                  )}
                </p>
                {doneSub && <p className="text-sm text-muted">{doneSub}</p>}
              </div>
              <div className="flex w-full gap-2.5 md:ml-auto md:w-auto">
                <button
                  type="button"
                  onClick={edit}
                  className={`${ghostBtn} min-w-0 flex-1 px-2 whitespace-nowrap max-[359px]:text-sm md:flex-none md:px-4`}
                >
                  {T.editList}
                </button>
                <button
                  type="button"
                  onClick={clear}
                  className={`${sunBtn} h-11 min-w-0 flex-1 px-2 whitespace-nowrap max-[359px]:text-sm md:flex-none md:px-5`}
                >
                  {T.newList}
                </button>
              </div>
            </div>
            {tally.length > 1 && (
              <div
                role="group"
                aria-label={T.filterLabel}

                className="mt-3 grid grid-cols-2 gap-1.5 border-t border-line-soft pt-3 md:-mb-2 md:flex md:flex-wrap md:gap-x-5 md:gap-y-0 md:pt-1"
              >
                {[['all', result.rows.length], ...tally].map(([l, n]) => (
                  <button
                    key={l}
                    type="button"
                    aria-pressed={shownLevel === l}
                    onClick={() => setLevel(l)}

                    className={`${l === 'all' && tally.length % 2 === 0 ? 'col-span-2' : ''} flex min-h-11 items-center justify-between gap-2 rounded-md px-3 text-left text-sm leading-tight md:inline-flex md:justify-start md:gap-1.5 md:rounded-none md:px-1 md:text-body ${
                      shownLevel === l
                        ? 'bg-sun-soft font-semibold text-ink md:bg-transparent md:shadow-[inset_0_-3px_0_var(--color-sun)]'
                        : 'bg-page text-ink-2 hover:text-ink md:bg-transparent md:hover:shadow-[inset_0_-3px_0_var(--color-line)]'
                    }`}
                  >
                    {l === 'all' ? T.allLevels : T.levels[l]}
                    <b className={`font-semibold tabular-nums ${TONE[l] ?? 'text-ink'}`}>{n}</b>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <form noValidate onSubmit={onSubmit} hidden={collapsed} className="tool-card">
          <div
            role="tablist"
            aria-label={T.inputWay}
            className="flex gap-6 border-b border-line px-4 md:gap-7 md:px-6"
          >
            <button
              type="button"
              role="tab"
              id="mst-tab-paste"
              aria-selected={tab === 'paste'}
              aria-controls="mst-panel"
              onClick={() => setTab('paste')}
              className={tabCls(tab === 'paste')}
            >
              <IconClipboard size={18} />
              {T.tabPaste}
            </button>
            <button
              type="button"
              role="tab"
              id="mst-tab-file"
              aria-selected={tab === 'file'}
              aria-controls="mst-panel"
              onClick={() => setTab('file')}
              className={tabCls(tab === 'file')}
            >
              <IconFile size={18} />
              {T.tabFile}
              <span className="max-sm:hidden">{T.tabFileLong}</span>
            </button>
          </div>

          <div
            id="mst-panel"
            role="tabpanel"
            aria-labelledby={tab === 'paste' ? 'mst-tab-paste' : 'mst-tab-file'}
            className="flex flex-col gap-4 p-4 md:p-6"
          >
            <div hidden={tab !== 'paste'}>
              <label htmlFor="mst-list" className="sr-only">
                {T.listLabel}
              </label>
              <textarea
                id="mst-list"
                ref={inputRef}
                rows={8}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError('');
                }}
                placeholder={T.placeholder}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={inputProblem || undefined}
                aria-describedby={`mst-list-summary${inputProblem ? ' mst-list-problem' : ''}`}
                className={`block w-full rounded-[10px] border bg-white px-3.5 py-3 text-base leading-[1.6] text-ink tabular-nums placeholder:text-placeholder ${
                  inputProblem ? 'border-danger' : 'border-field hover:border-ink-2'
                }`}
              />
              <div
                className={`mt-1 flex items-center justify-between gap-4 ${text ? 'min-h-11' : ''}`}
              >
                <p id="mst-list-summary" role="status" className="text-sm text-ink-2">
                  {text.trim() ? summary.join(', ') : ''}
                </p>
                {text && (
                  <button
                    type="button"
                    onClick={clear}
                    disabled={submitting}
                    className="lnk-hover inline-flex min-h-11 flex-none items-center text-sm font-semibold text-ink"
                  >
                    {T.clear}
                  </button>
                )}
              </div>
            </div>

            <div
              hidden={tab !== 'file'}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`flex min-h-[200px] flex-col items-center justify-center gap-2 rounded-[10px] border-2 border-dashed p-4 text-center ${
                dragging ? 'border-ink bg-sun-soft' : 'border-sun-line bg-sun-soft/60'
              }`}
            >
              <IconUpload size={30} className="text-amber-ink" />
              <p className="font-head text-base font-[700] text-ink">{T.dropTitle}</p>
              <p className="text-sm text-muted">{T.dropHint}</p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={readingFile}
                className={`${ghostBtn} mt-1.5 border-ink`}
              >
                {readingFile ? T.readingFile : T.chooseFile}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPT}
              hidden
              data-testid="mst-file"
              aria-label={T.chooseFile}
              onChange={onFile}
            />

            {fileNote && (
              <p
                role={fileNote.ok ? 'status' : 'alert'}
                className={`text-sm break-words ${fileNote.ok ? 'text-ink-2' : 'font-semibold text-danger'}`}
              >
                {fileNote.message}
              </p>
            )}

            {list.errors.length > 0 && <ListErrors errors={list.errors} onFix={onFix} />}

            {problem && (
              <p
                id="mst-list-problem"
                role="alert"
                className="flex items-start gap-1.5 text-sm font-semibold text-danger"
              >
                <IconAlert size={16} className="mt-0.5 flex-none" />
                {problem}
              </p>
            )}

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <button
                ref={submitRef}
                type="submit"
                aria-disabled={submitting || readingFile}
                aria-busy={submitting}
                className={`${sunBtn} h-12 w-full px-7 aria-disabled:cursor-not-allowed aria-disabled:opacity-70 sm:ml-auto sm:w-auto`}
              >
                {submitting && (
                  <span
                    aria-hidden="true"
                    className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-ink/30 border-t-ink"
                  />
                )}
                {submitting ? T.submitting : T.submit(list.codes.length)}
              </button>
            </div>
            {needTick && (
              <p role="status" className="text-sm text-warn">
                {T.tick}
              </p>
            )}
          </div>
        </form>
      </div>

      {result && (
        <div className="site-wrap pb-12 md:pb-16">
          <MstResults
            key={result.id}
            ref={resultRef}
            rows={result.rows}
            mock={result.mock}
            progress={progressText(result)}
            outdated={outdated}
            level={shownLevel}
            onLevel={setLevel}
          />
        </div>
      )}
    </>
  );
}
