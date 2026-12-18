'use client';

// Nhập danh sách MST (dán hoặc tải file) → gửi /api/kiem-tra-mst → bảng kết quả.
// Ô nhập là nguồn duy nhất: file tải lên được chép cột MST vào ô này để người dùng xem và sửa được.
import { useEffect, useMemo, useRef, useState } from 'react';
import { track } from '@/lib/analytics';
import { M } from '@/lib/messages';
import { formatCheckedAt } from '@/lib/mst-export';
import { ACCEPT, readMstFile } from '@/lib/mst-file';
import { MAX_MST, fixText, parseMstList } from '@/lib/mst-list';
import { safeSession } from '@/lib/storage';
import { describe } from '@/lib/tax-status';
import { IconAlert, IconUpload } from './Icons';
import MstResults from './MstResults';

const T = M.checker;
const ERRORS_SHOWN = 5;
const POLL_MS = 4000;
const JOB_KEY = 'mst_job'; // lần tra đang chạy, để tải lại trang không mất kết quả

const ghostBtn =
  'inline-flex min-h-11 items-center gap-2 rounded-lg border border-field bg-white px-4 text-body font-semibold text-brand hover:border-brand';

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

// Chỉ gửi số lượng, không gửi MST.
function trackDone(rows) {
  track('mst_check_done', {
    total: rows.length,
    risk: rows.filter((r) => describe(r).level === 'risk').length,
  });
}

/** Mất lần tra đang chạy: mã còn chờ không bao giờ được tra nữa → «Chưa kiểm tra được», không để «Đang chờ» mãi. */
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
  const [fileNote, setFileNote] = useState(null); // { ok, message }
  const [readingFile, setReadingFile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [needTick, setNeedTick] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null); // { rows, mock }
  const fileRef = useRef(null);
  const inputRef = useRef(null);
  const submitRef = useRef(null);
  const resultRef = useRef(null);

  const list = useMemo(() => parseMstList(text), [text]);

  // Vừa bấm kiểm tra xong thì đưa tới kết quả; mở lại lần tra cũ thì giữ nguyên chỗ đang xem.
  const submittedId = result?.submitted ? result.id : null;
  useEffect(() => {
    if (!submittedId) return;
    resultRef.current?.focus({ preventScroll: true });
    resultRef.current?.scrollIntoView({ block: 'start' });
  }, [submittedId]);

  // Sửa ô nhập sau khi đã có kết quả: bảng bên dưới là của danh sách cũ, phải nói rõ.
  const outdated = useMemo(() => {
    if (!result) return false;
    const now = new Set(list.codes);
    return now.size !== result.rows.length || result.rows.some((r) => !now.has(r.mst));
  }, [list, result]);

  // Tải lại trang giữa chừng: mở lại lần tra trước nếu máy chủ còn giữ.
  useEffect(() => {
    const saved = safeSession.get(JOB_KEY);
    if (!saved) return undefined;
    let stopped = false;
    (async () => {
      const res = await fetch(`/api/kiem-tra-mst?job=${encodeURIComponent(saved)}`).catch(
        () => null,
      );
      if (res?.status === 404) safeSession.remove(JOB_KEY);
      const data = res?.ok ? await res.json().catch(() => null) : null;
      if (stopped || !Array.isArray(data?.rows)) return;
      setText((t) => t || data.rows.map((r) => r.mst).join('\n'));
      setResult((r) => r ?? { ...data, id: Date.now() });
    })();
    return () => {
      stopped = true;
    };
  }, []);

  // Nguồn chậm: máy chủ tra dần, hỏi lại tới khi hết mã chờ.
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

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // chọn lại đúng file đó vẫn chạy
    if (!file) return;
    setReadingFile(true);
    setFileNote(null);
    setError('');
    try {
      const { cells, column } = await readMstFile(file);
      setText((t) => [t.trimEnd(), ...cells].filter(Boolean).join('\n'));
      setFileNote({ ok: true, message: T.fileRead(file.name, column) });
    } catch (err) {
      setFileNote({ ok: false, message: T.fileErrors[err?.code] || T.fileErrors.broken });
    } finally {
      setReadingFile(false);
    }
  }

  function clear() {
    setText('');
    setResult(null);
    safeSession.remove(JOB_KEY);
    setFileNote(null);
    setError('');
    inputRef.current?.focus();
  }

  function onFix(suggestions) {
    setText((t) => fixText(t, suggestions));
    setError('');
    submitRef.current?.focus({ preventScroll: true }); // nút vừa bấm biến mất, không để mất vị trí bàn phím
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
  // Chỉ lỗi của chính ô nhập mới tô đỏ ô; lỗi mạng, máy chủ, hết lượt vẫn báo nhưng ô nhập không sai.
  const inputProblem = list.tooMany || error === T.errors.empty;

  return (
    <>
      <form
        noValidate
        onSubmit={onSubmit}
        className="card flex flex-col gap-4 px-4 py-5 md:px-6 md:py-6"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="mst-list" className="text-body font-semibold text-ink">
            {T.listLabel}
          </label>
          <p id="mst-list-hint" className="text-sm text-muted">
            {T.listHint(MAX_MST)}
          </p>
          <textarea
            id="mst-list"
            ref={inputRef}
            rows={8}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError('');
            }}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={inputProblem || undefined}
            aria-describedby={`mst-list-hint mst-list-summary${inputProblem ? ' mst-list-problem' : ''}`}
            className={`w-full rounded-lg border bg-white px-3 py-2.5 text-base leading-6 text-ink tabular-nums ${
              inputProblem ? 'border-danger' : 'border-field hover:border-ink-2'
            }`}
          />
          <p id="mst-list-summary" role="status" className="min-h-[1.375rem] text-sm text-ink-2">
            {text.trim() ? summary.join(', ') : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={readingFile}
            className={ghostBtn}
          >
            <IconUpload size={18} className="flex-none" />
            {readingFile ? T.readingFile : T.chooseFile}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            hidden
            data-testid="mst-file"
            aria-label={T.chooseFile}
            onChange={onFile}
          />
          {text && (
            <button
              type="button"
              onClick={clear}
              disabled={submitting}
              className="lnk-hover inline-flex min-h-11 items-center text-body font-semibold text-brand"
            >
              {T.clear}
            </button>
          )}
        </div>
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
        <button
          ref={submitRef}
          type="submit"
          aria-disabled={submitting || readingFile}
          aria-busy={submitting}
          className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-chrome px-8 text-base font-semibold text-white hover:bg-chrome-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-70 md:w-auto md:self-start"
        >
          {submitting && (
            <span
              aria-hidden="true"
              className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"
            />
          )}
          {submitting ? T.submitting : T.submit(list.codes.length)}
        </button>
        {needTick && (
          <p role="status" className="text-sm text-warn">
            {T.tick}
          </p>
        )}
      </form>

      {result && (
        <MstResults
          key={result.id}
          ref={resultRef}
          rows={result.rows}
          mock={result.mock}
          progress={progressText(result)}
          outdated={outdated}
        />
      )}
    </>
  );
}
