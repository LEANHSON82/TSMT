import { describe, expect, it, vi } from 'vitest';

// lib/articles.js import 'server-only' (chặn dùng ở trình duyệt) — trong test Node thì bỏ qua.
vi.mock('server-only', () => ({}));
const { getArticles, getArticle, parseBlocks, parseInline } = await import('../../lib/articles.js');

describe('articles', () => {
  it('đọc các bài trong content/tin-tuc, đủ thông tin, mới nhất trước', () => {
    const list = getArticles();
    expect(list.length).toBeGreaterThanOrEqual(3);
    for (const a of list) {
      expect(a.slug).toMatch(/^[a-z0-9-]+$/);
      expect(a.title.length).toBeLessThanOrEqual(65);
      expect(a.description.length).toBeLessThanOrEqual(155);
      expect(a.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const dates = list.map((a) => a.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(getArticle('khong-co-bai-nay')).toBeNull();
  });

  it('bài hẹn giờ (date tương lai) chưa hiện', async () => {
    const { todayVN } = await import('../../lib/filters.js');
    const today = todayVN();
    for (const a of getArticles()) expect(a.date <= today).toBe(true);
  });

  it('tách khối: tiêu đề, đoạn, danh sách', () => {
    const blocks = parseBlocks('## Mục 1\n\nDòng một\ndòng hai\n\n- a\n- b\n\n1. x\n2. y\n### Nhỏ');
    expect(blocks).toEqual([
      { type: 'h2', text: 'Mục 1' },
      { type: 'p', text: 'Dòng một dòng hai' },
      { type: 'ul', items: ['a', 'b'] },
      { type: 'ol', items: ['x', 'y'] },
      { type: 'h3', text: 'Nhỏ' },
    ]);
  });

  it('chữ đậm và link trong dòng; HTML thô giữ nguyên là chữ', () => {
    expect(parseInline('Xem **đậm** và [trang](/tin-tuc) nhé')).toEqual([
      { t: 'text', text: 'Xem ' },
      { t: 'b', text: 'đậm' },
      { t: 'text', text: ' và ' },
      { t: 'a', text: 'trang', href: '/tin-tuc' },
      { t: 'text', text: ' nhé' },
    ]);
    expect(parseInline('<script>x</script>')).toEqual([{ t: 'text', text: '<script>x</script>' }]);
  });
});
