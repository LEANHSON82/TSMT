import Link from 'next/link';
import { headingId, parseBlocks, parseInline } from '@/lib/articles';

// Nội dung bài viết (Markdown rút gọn, lib/articles.js) → phần tử React. Không dùng dangerouslySetInnerHTML (spec 7.4):
// chữ luôn được React thoát ký tự; link chỉ nhận đường dẫn nội bộ «/…» hoặc http(s) — «javascript:» … thành chữ thường.
function Inline({ text }) {
  return parseInline(text).map((part, i) => {
    if (part.t === 'b') return <strong key={i}>{part.text}</strong>;
    if (part.t === 'a') {
      if (part.href.startsWith('/')) {
        return (
          <Link key={i} href={part.href} prefetch={false}>
            {part.text}
          </Link>
        );
      }
      if (/^https?:\/\//.test(part.href)) {
        return (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer">
            {part.text}
          </a>
        );
      }
      return <span key={i}>{part.text}</span>;
    }
    return <span key={i}>{part.text}</span>;
  });
}

/** Danh sách tiêu đề mục («## ») cho mục lục. */
export function articleToc(body) {
  return parseBlocks(body)
    .filter((b) => b.type === 'h2')
    .map((b, i) => ({ id: headingId(b.text, i), title: b.text }));
}

export default function ArticleBody({ body }) {
  let h2 = 0;
  return (
    <div className="article-body">
      {parseBlocks(body).map((b, i) => {
        if (b.type === 'h2') {
          const id = headingId(b.text, h2++);
          return (
            <h2 key={i} id={id}>
              <Inline text={b.text} />
            </h2>
          );
        }
        if (b.type === 'h3')
          return (
            <h3 key={i}>
              <Inline text={b.text} />
            </h3>
          );
        if (b.type === 'ul' || b.type === 'ol') {
          const L = b.type;
          return (
            <L key={i}>
              {b.items.map((it, j) => (
                <li key={j}>
                  <Inline text={it} />
                </li>
              ))}
            </L>
          );
        }
        return (
          <p key={i}>
            <Inline text={b.text} />
          </p>
        );
      })}
    </div>
  );
}
