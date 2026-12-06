// Mục «Tin tức doanh nghiệp» (/tin-tuc): bài viết là file Markdown trong content/tin-tuc/*.md — thêm bài = thêm một
// file rồi đẩy code (không cần CMS, không tốn phí). Chỉ chạy ở máy chủ (đọc file lúc build / ISR).
//
// Đầu mỗi file là khối thông tin giữa hai dòng «---»:
//   ---
//   title: Tiêu đề bài (≤ 65 ký tự cho Google)
//   description: Mô tả 1–2 câu (≤ 155 ký tự, hiện ở kết quả Google)
//   date: 2026-12-01            (ngày đăng, YYYY-MM-DD)
//   updated: 2026-12-05         (không bắt buộc)
//   category: Thuế
//   ---
// Tên file (không đuôi .md) là đường dẫn: content/tin-tuc/ma-so-thue-la-gi.md → /tin-tuc/ma-so-thue-la-gi.
// File bắt đầu bằng «_» là bản nháp, không hiện. Hẹn giờ đăng: đặt date là ngày tương lai → bài ẩn tới đúng ngày đó
// (giờ Việt Nam) rồi tự hiện; trang tin làm mới mỗi giờ (revalidate 3600) nên bài lên trong vòng một giờ đầu ngày.
//
// Nội dung hỗ trợ một phần Markdown đủ cho bài viết: «## » / «### » tiêu đề mục, đoạn văn, danh sách «- » và «1. »,
// **đậm**, [chữ](đường dẫn). Không cho HTML thô (spec 7.4: không dangerouslySetInnerHTML với nội dung) — xem
// components/ArticleBody.jsx.
import 'server-only';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { todayVN } from './filters';
import { cache } from 'react';

const DIR = path.join(process.cwd(), 'content', 'tin-tuc');
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parse(file) {
  const raw = readFileSync(path.join(DIR, file), 'utf8').replace(/\r\n/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
  if (!m) throw new Error(`content/tin-tuc/${file}: thiếu khối --- thông tin bài --- ở đầu file`);
  const meta = {};
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  const slug = file.replace(/\.md$/, '');
  if (!SLUG_RE.test(slug))
    throw new Error(`content/tin-tuc/${file}: tên file chỉ dùng a-z, 0-9 và dấu -`);
  for (const k of ['title', 'description', 'date']) {
    if (!meta[k]) throw new Error(`content/tin-tuc/${file}: thiếu «${k}:»`);
  }
  // So sánh ngày bằng chuỗi (date <= hôm nay) → «2026-12-8» sai dạng sẽ bị ẩn mãi: báo lỗi ngay khi build.
  for (const k of ['date', 'updated']) {
    if (meta[k] && !/^\d{4}-\d{2}-\d{2}$/.test(meta[k]))
      throw new Error(`content/tin-tuc/${file}: «${k}:» phải có dạng YYYY-MM-DD (vd 2026-12-08)`);
  }
  const body = m[2].trim();
  // Ước lượng thời gian đọc: ~200 từ / phút.
  const words = body.split(/\s+/).filter(Boolean).length;
  return {
    slug,
    title: meta.title,
    description: meta.description,
    date: meta.date,
    updated: meta.updated || meta.date,
    category: meta.category || 'Tin tức',
    readMinutes: Math.max(1, Math.round(words / 200)),
    body,
  };
}

/** Mọi bài đã tới ngày đăng (không gồm nháp, bài hẹn giờ), mới nhất trước. */
export const getArticles = cache(function getArticles() {
  const today = todayVN();
  let files = [];
  try {
    files = readdirSync(DIR).filter((f) => f.endsWith('.md') && !f.startsWith('_'));
  } catch {
    return [];
  }
  return files
    .map(parse)
    .filter((a) => a.date <= today)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
});

export function getArticle(slug) {
  return getArticles().find((a) => a.slug === slug) || null;
}

/**
 * Chia nội dung thành khối: { type: 'h2' | 'h3' | 'p' | 'ul' | 'ol', text | items }.
 * Dòng trống ngăn đoạn; dòng liền nhau trong một đoạn được nối bằng khoảng trắng.
 */
export function parseBlocks(body) {
  const blocks = [];
  let para = [];
  let list = null;
  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) {
      flushPara();
      flushList();
      continue;
    }
    let m;
    if ((m = /^(#{2,3})\s+(.*)$/.exec(line))) {
      flushPara();
      flushList();
      blocks.push({ type: m[1].length === 2 ? 'h2' : 'h3', text: m[2] });
    } else if ((m = /^[-*]\s+(.*)$/.exec(line))) {
      flushPara();
      if (!list || list.type !== 'ul') {
        flushList();
        list = { type: 'ul', items: [] };
      }
      list.items.push(m[1]);
    } else if ((m = /^\d+[.)]\s+(.*)$/.exec(line))) {
      flushPara();
      if (!list || list.type !== 'ol') {
        flushList();
        list = { type: 'ol', items: [] };
      }
      list.items.push(m[1]);
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return blocks;
}

/** Chữ trong một dòng → các mảnh { t: 'text' | 'b' | 'a', text, href }. */
export function parseInline(text) {
  const out = [];
  const re = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ t: 'text', text: text.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ t: 'b', text: m[1] });
    else out.push({ t: 'a', text: m[2], href: m[3] });
    last = re.lastIndex;
  }
  if (last < text.length) out.push({ t: 'text', text: text.slice(last) });
  return out;
}

/** Mục lục: các tiêu đề «## » (id dùng cho neo #). */
export function headingId(text, i) {
  return `muc-${i + 1}`;
}
