// Bài viết /tin-tuc/{slug}: tiêu đề, chuyên mục, ngày đăng / cập nhật, nội dung, mục lục (cột phải từ 1280px),
// ô quảng cáo sau nội dung, «Bài khác». JSON-LD Article + BreadcrumbList (spec 7.1). Dựng sẵn lúc build.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import AdSlot from '@/components/AdSlot';
import ArticleBody, { articleToc } from '@/components/ArticleBody';
import ArticleList from '@/components/ArticleList';
import JsonLd from '@/components/JsonLd';
import PageHero, { PAGE_H1 } from '@/components/PageHero';
import SectionHeader from '@/components/SectionHeader';
import { getArticle, getArticles } from '@/lib/articles';
import { formatDate, truncate } from '@/lib/format';
import { M } from '@/lib/messages';
import { BEEPRO, SITE_NAME, absoluteUrl } from '@/lib/site';

export const revalidate = 3600;

export function generateStaticParams() {
  return getArticles().map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) return {};
  const url = `/tin-tuc/${a.slug}`;
  return {
    title: truncate(a.title, 65 - ` | ${SITE_NAME}`.length),
    description: truncate(a.description, 155),
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      url,
      title: a.title,
      description: a.description,
      siteName: SITE_NAME,
      locale: 'vi_VN',
      publishedTime: a.date,
      modifiedTime: a.updated,
    },
  };
}

export default async function ArticlePage({ params }) {
  const { slug } = await params;
  const a = getArticle(slug);
  if (!a) notFound();
  const toc = articleToc(a.body);
  const others = getArticles()
    .filter((x) => x.slug !== a.slug)
    .slice(0, 3);
  const url = absoluteUrl(`/tin-tuc/${a.slug}`);
  return (
    <main className="pb-12 md:pb-16">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: a.title,
          description: a.description,
          datePublished: a.date,
          dateModified: a.updated,
          inLanguage: 'vi',
          mainEntityOfPage: url,
          author: { '@type': 'Organization', name: BEEPRO.name, url: BEEPRO.url },
          publisher: { '@type': 'Organization', name: SITE_NAME, url: absoluteUrl('/') },
        }}
      />
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: M.nav.home, item: absoluteUrl('/') },
            { '@type': 'ListItem', position: 2, name: M.news.title, item: absoluteUrl('/tin-tuc') },
            { '@type': 'ListItem', position: 3, name: a.title, item: url },
          ],
        }}
      />
      <PageHero breadcrumb={[{ name: M.news.title, href: '/tin-tuc' }, { name: a.title }]} />
      <div className={`site-wrap mt-3 md:mt-4 ${toc.length > 2 ? 'rail-grid' : ''}`}>
        <article className="panel min-w-0 px-5 py-6 md:px-10 md:py-9">
          <span className="rounded bg-sun-soft px-2 py-0.5 text-[0.8125rem] leading-5 font-semibold text-ink">
            {a.category}
          </span>
          <h1 className={`${PAGE_H1} mt-3`}>{a.title}</h1>
          <p className="mt-2 text-sm text-muted tabular-nums">
            <time dateTime={a.date}>{M.news.published(formatDate(a.date))}</time>
            {a.updated !== a.date && (
              <>
                {' · '}
                <time dateTime={a.updated}>{M.news.updated(formatDate(a.updated))}</time>
              </>
            )}
            {' · '}
            {M.news.readMinutes(a.readMinutes)}
          </p>
          <p className="mt-5 max-w-[680px] text-[1.0625rem] leading-7 text-ink">{a.description}</p>
          <ArticleBody body={a.body} />
          <p className="mt-8 max-w-[680px] border-t border-line pt-4 text-sm text-muted">
            {M.news.disclaimer}{' '}
            <Link href="/" prefetch={false}>
              {M.news.lookupCta}
            </Link>
          </p>
        </article>

        {toc.length > 2 && (
          <aside className="hidden xl:block">
            <nav aria-label={M.news.toc} className="panel sticky top-[88px]">
              <p className="border-b border-line px-[18px] py-3 text-sm font-semibold text-ink">
                {M.news.toc}
              </p>
              <ol>
                {toc.map((t, i) => (
                  <li key={t.id} className="border-b border-line-soft last:border-b-0">
                    <a
                      href={`#${t.id}`}
                      className="flex gap-2 px-[18px] py-2.5 text-sm leading-[1.375rem] text-ink no-underline hover:bg-sun-soft"
                    >
                      <span className="w-4 flex-none text-muted tabular-nums">{i + 1}.</span>
                      {t.title}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>
        )}
      </div>

      <div className="site-wrap">
        <AdSlot slotId="article-below" className="mt-6 md:mt-8" />
        {others.length > 0 && (
          <section aria-labelledby="more-news" className="mt-6 md:mt-8">
            <SectionHeader
              tab={false}
              id="more-news"
              title={M.news.more}
              action={{ href: '/tin-tuc', label: M.news.viewAll, shortLabel: M.news.viewAll }}
            />
            <ArticleList articles={others} headingLevel={3} />
          </section>
        )}
      </div>
    </main>
  );
}
