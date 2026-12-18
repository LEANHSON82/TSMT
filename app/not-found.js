// 404 page.

import Link from 'next/link';
import { M } from '@/lib/messages';

export const metadata = {
  title: M.notFound.title,
};

export default function NotFound() {
  return (
    <main className="site-wrap flex flex-1 flex-col items-start py-16 md:py-24">
      <p className="text-sm font-semibold text-muted">{M.notFound.code}</p>
      <h1 className="font-head mt-2 text-[1.5rem] font-[700] text-title md:text-[2rem]">
        {M.notFound.title}
      </h1>
      <Link
        href="/"
        className="font-head mt-6 inline-flex h-11 items-center rounded-lg bg-sun px-5 font-[700] text-ink no-underline hover:bg-cta-hover"
      >
        {M.checker.title}
      </Link>
    </main>
  );
}
