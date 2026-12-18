// File sitemap con: pages.xml (trang chủ, danh sách, trang tĩnh) và companies-{n}.xml (lastmod = updated_at).
import { getIndustries, getProvinces, getSitemapCompanies } from '@/lib/api';
import { getArticles } from '@/lib/articles';
import { POPULAR_INDUSTRIES } from '@/lib/popular-industries';
import { toSlug } from '@/lib/slug';
import { absoluteUrl } from '@/lib/site';
import { urlSet, xmlResponse } from '@/lib/sitemap';
import { companyPath } from '@/lib/mst';

export const revalidate = 3600;
// Route có tham số động mặc định render mỗi lượt (mỗi lần Google đọc = một lần gọi API 50.000 dòng): ép ISR,
// sinh từng file khi có người đọc lần đầu rồi giữ 1 giờ.
export const dynamic = 'force-static';
export function generateStaticParams() {
  return [];
}

export async function GET(_request, { params }) {
  const { name } = await params;

  if (name === 'pages.xml') {
    // Lỗi API tỉnh → ném lỗi: ISR giữ bản cũ, không cache 1 giờ một sitemap thiếu hết trang tỉnh. Danh mục ngành
    // chưa có (API chưa làm /v1/industries) thì dùng ngành phổ biến như trước.
    const [provinces, industries] = await Promise.all([
      getProvinces(),
      getIndustries().catch(() => []),
    ]);
    // Mọi ngành trong danh mục (lỗi thì dùng danh sách ngành phổ biến); bỏ tỉnh chưa có DN (trang noindex).
    const industryPaths = industries.length
      ? industries.map((i) => `/nganh/${i.code}-${i.slug || toSlug(i.name)}`)
      : POPULAR_INDUSTRIES.map((n) => n.href);
    const paths = [
      '/',
      ...provinces.filter((p) => p.company_count !== 0).map((p) => `/tinh/${p.slug}`),
      ...industryPaths,
      '/gioi-thieu',
      '/lien-he',
      '/dieu-khoan',
      '/chinh-sach-bao-mat',
      '/yeu-cau-cap-nhat',
      '/tin-tuc',
    ];
    const articles = getArticles().map((a) => ({
      loc: absoluteUrl(`/tin-tuc/${a.slug}`),
      lastmod: a.updated,
    }));
    return xmlResponse(urlSet([...paths.map((p) => ({ loc: absoluteUrl(p) })), ...articles]));
  }

  const m = /^companies-(\d+)\.xml$/.exec(name);
  if (!m) return new Response('Not found', { status: 404 });
  const data = await getSitemapCompanies(Number(m[1]));
  if (!data?.items?.length) return new Response('Not found', { status: 404 });
  return xmlResponse(
    urlSet(data.items.map((c) => ({ loc: absoluteUrl(companyPath(c)), lastmod: c.updated_at }))),
  );
}
