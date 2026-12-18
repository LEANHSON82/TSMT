// Home page: bulk MST checker.

import MstChecker from '@/components/MstChecker';
import { M } from '@/lib/messages';

export const metadata = {
  title: { absolute: M.checker.title },
  description: M.checker.metaDescription,
  alternates: { canonical: '/' },
};

export default function CheckMstPage() {
  return (
    <main>
      <section className="tool-hero">
        <div className="site-wrap relative max-w-[960px] pt-6 pb-[84px] text-center md:pt-10 md:pb-[120px]">
          <h1 className="font-head mt-3 text-[1.5rem] leading-tight font-[700] text-balance text-title md:mt-4 md:text-[2.375rem]">
            {M.checker.title}
          </h1>
        </div>
      </section>
      <MstChecker />
    </main>
  );
}
