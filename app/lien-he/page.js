import Link from 'next/link';
import StaticPage from '@/components/StaticPage';
import { BEEPRO } from '@/lib/site';
import { M } from '@/lib/messages';

// Thông tin liên hệ lấy từ pháp nhân BeePro (lib/site.js), cùng nguồn với chân trang.
const ADS_EMAIL = process.env.NEXT_PUBLIC_ADS_EMAIL || '';

export const metadata = { ...M.staticPage.meta.contact, alternates: { canonical: '/lien-he' } };

export default function ContactPage() {
  return (
    <StaticPage
      title="Liên hệ"
      sections={[
        {
          id: 'thong-tin',
          title: BEEPRO.legalName,
          body: (
            <ul>
              <li>
                {M.brand.headOffice}: {BEEPRO.address}
              </li>
              <li>
                {M.brand.offices}: {BEEPRO.offices}
              </li>
              <li>
                {M.brand.hotline}: <a href={BEEPRO.hotlineHref}>{BEEPRO.hotline}</a>
              </li>
              <li>
                {M.brand.email}: <a href={`mailto:${BEEPRO.email}`}>{BEEPRO.email}</a>
              </li>
              {ADS_EMAIL && (
                <li>
                  {M.staticPage.adsEmail}: <a href={`mailto:${ADS_EMAIL}`}>{ADS_EMAIL}</a>
                </li>
              )}
              <li>
                Website:{' '}
                <a href={BEEPRO.url} target="_blank" rel="noopener">
                  beepro.vn
                </a>
              </li>
            </ul>
          ),
        },
        {
          id: 'an-sua',
          title: 'Ẩn hoặc sửa thông tin doanh nghiệp',
          body: (
            <p>
              Chủ doanh nghiệp gửi yêu cầu qua{' '}
              <Link href="/yeu-cau-cap-nhat">form yêu cầu ẩn/sửa thông tin</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
