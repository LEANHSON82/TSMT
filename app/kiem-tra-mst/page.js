// Công cụ kiểm tra MST nhà cung cấp hàng loạt (bản giao việc 13/12/2026, tuần 1).
import MstChecker from '@/components/MstChecker';
import PageHero, { PAGE_H1 } from '@/components/PageHero';
import { M } from '@/lib/messages';

export const metadata = {
  title: M.checker.title,
  description: M.checker.metaDescription,
  alternates: { canonical: '/kiem-tra-mst' },
};

export default function CheckMstPage() {
  return (
    <main className="pb-12 md:pb-16">
      <PageHero breadcrumb={[{ name: M.checker.nav }]}>
        <h1 className={PAGE_H1}>{M.checker.title}</h1>
      </PageHero>
      <div className="site-wrap mt-4 md:mt-5">
        <MstChecker />
      </div>
    </main>
  );
}
