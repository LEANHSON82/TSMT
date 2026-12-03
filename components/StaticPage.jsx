import PageHero, { PAGE_H1 } from './PageHero';
import { M } from '@/lib/messages';

const SHOW_DRAFT_NOTE = process.env.NEXT_PUBLIC_SHOW_DRAFT_NOTE === '1';

/**
 * Mẫu trang tĩnh. sections: [{ id, title, body: ReactNode }]
 * Nội dung chính thức do owner gửi sau (spec mục 2) — hiện là BẢN NHÁP.
 *
 * Văn bản trong một khung, dòng chữ giới hạn ~75 ký tự (680px ở cỡ 16) cho dễ đọc; các mục ngăn bằng kẻ mảnh.
 */
const MEASURE = 'max-w-[680px]';

export default function StaticPage({ title, intro, sections }) {
  const hasHeader = Boolean(SHOW_DRAFT_NOTE || intro);
  return (
    <main className="pb-12 md:pb-16">
      <PageHero breadcrumb={[{ name: title }]}>
        <h1 className={PAGE_H1}>{title}</h1>
      </PageHero>
      <div className="site-wrap rail-grid mt-5 md:mt-8">
        <article className="card min-w-0 px-5 py-6 md:px-10 md:py-9">
          {hasHeader && (
            <header className={`flex flex-col gap-2 ${MEASURE}`}>
              {/* Ghi chú bản nháp: chỉ hiện ở môi trường duyệt nội dung (NEXT_PUBLIC_SHOW_DRAFT_NOTE=1). */}
              {SHOW_DRAFT_NOTE && (
                <p className="rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
                  {M.staticPage.draftNote}
                </p>
              )}
              {intro && <p className="text-body leading-7 text-ink-2">{intro}</p>}
            </header>
          )}
          <div
            className={`${MEASURE} ${hasHeader ? 'mt-5 border-t border-line md:mt-8' : ''} [&>section:first-child]:pt-0`}
          >
            {sections.map((s) => (
              <section
                key={s.id}
                id={s.id}
                aria-labelledby={`${s.id}-t`}
                className="border-b border-line py-6 last:border-b-0"
              >
                <h2
                  id={`${s.id}-t`}
                  className="text-h2-m font-semibold text-pretty text-ink md:text-h2"
                >
                  {s.title}
                </h2>
                <div className="mt-3 flex flex-col gap-3 text-body leading-7 text-ink [&_li]:pl-1 [&_ul]:flex [&_ul]:list-disc [&_ul]:flex-col [&_ul]:gap-1 [&_ul]:pl-5">
                  {s.body}
                </div>
              </section>
            ))}
          </div>
        </article>
      </div>
    </main>
  );
}
