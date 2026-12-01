// Tin tức doanh nghiệp /tin-tuc — danh sách bài (file Markdown trong content/tin-tuc, lib/articles.js). Trang tĩnh, dựng
// lại mỗi giờ.
import ArticleList from '@/components/ArticleList';
import JsonLd from '@/components/JsonLd';
import PageHero, { PAGE_H1 } from '@/components/PageHero';
import { EmptyState } from '@/components/States';
import { getArticles } from '@/lib/articles';
import { M } from '@/lib/messages';
import { absoluteUrl } from '@/lib/site';

export const revalidate = 3600;

export const metadata = {
  title: M.news.title,
  description: M.news.metaDescription,
  alternates: { canonical: '/tin-tuc' },
};

export default function NewsPage() {
  const articles = getArticles();
  return (
    <main className="pb-12 md:pb-16">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: M.nav.home, item: absoluteUrl('/') },
            { '@type': 'ListItem', position: 2, name: M.news.title, item: absoluteUrl('/tin-tuc') },
          ],
        }}
      />
      <PageHero breadcrumb={[{ name: M.news.title }]}>
        <h1 className={PAGE_H1}>{M.news.title}</h1>
        <p className="mt-2 max-w-[760px] text-sm text-ink-2 md:text-[0.9375rem]">{M.news.lead}</p>
      </PageHero>
      <div className="site-wrap">
        {articles.length ? (
          <ArticleList articles={articles} />
        ) : (
          <EmptyState title={M.news.empty} />
        )}
      </div>
    </main>
  );
}
