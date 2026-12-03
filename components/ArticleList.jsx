import Link from 'next/link';
import { formatDate } from '@/lib/format';
import { M } from '@/lib/messages';

// Danh sách bài «Tin tức doanh nghiệp» (trang /tin-tuc, khối cuối trang chủ, «Bài khác» dưới bài viết).
// Mỗi bài một ô: nhãn chuyên mục (nền vàng nhạt), tiêu đề (link, cả ô bấm được), mô tả, ngày đăng · thời gian đọc.
// cols: 3 (lưới từ 768px) | 1 (một cột).
export default function ArticleList({ articles, headingLevel = 2, cols = 3 }) {
  const H = `h${headingLevel}`;
  return (
    <ul
      className={`grid grid-cols-1 gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line ${
        // Ít hơn 3 bài: chia đúng số cột (không để ô trống xám).
        cols === 3 ? ['', '', 'md:grid-cols-2', 'md:grid-cols-3'][Math.min(articles.length, 3)] : ''
      }`}
    >
      {articles.map((a) => (
        <li key={a.slug} className="related-row relative flex flex-col bg-white px-5 py-5">
          <span className="self-start rounded bg-sun-soft px-2 text-[0.75rem] leading-[1.125rem] font-semibold text-ink">
            {a.category}
          </span>
          <H className="mt-2.5 text-base leading-6 font-semibold text-pretty text-ink">
            <Link
              href={`/tin-tuc/${a.slug}`}
              prefetch={false}
              className="lnk text-ink after:absolute after:inset-0"
            >
              {a.title}
            </Link>
          </H>
          <p className="mt-1.5 line-clamp-3 text-sm leading-[1.375rem] text-ink-2">
            {a.description}
          </p>
          <p className="mt-auto pt-3 text-[0.8125rem] leading-5 text-muted tabular-nums">
            <time dateTime={a.date}>{formatDate(a.date)}</time> ·{' '}
            {M.news.readMinutes(a.readMinutes)}
          </p>
        </li>
      ))}
    </ul>
  );
}
