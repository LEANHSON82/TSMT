// Reusable error state with retry action.

import { M } from '@/lib/messages';

export default function ErrorState({
  onRetry,
  title = M.site.loadErrorTitle,
  hint = M.site.loadErrorHint,
  as: Tag = 'h2',
}) {
  const page = Tag === 'h1';
  return (
    <div
      role="alert"
      className={`card flex flex-col items-start px-5 py-5 md:px-8 md:py-7 ${page ? 'max-w-[760px]' : ''}`}
    >
      <Tag
        className={`font-semibold text-pretty text-ink ${page ? 'text-h1-m md:text-h1' : 'text-[1.125rem] leading-7'}`}
      >
        {title}
      </Tag>
      <p className="mt-2 max-w-[680px] text-body leading-7 text-pretty text-ink-2">{hint}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 h-11 rounded-lg bg-chrome px-5 text-base font-semibold text-white hover:bg-chrome-2 active:bg-chrome-2"
        >
          {M.site.tryAgain}
        </button>
      )}
    </div>
  );
}
