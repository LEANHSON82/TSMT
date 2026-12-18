// Header with BeePro logo link.

import Link from 'next/link';
import { M } from '@/lib/messages';
import { BEEPRO, SITE_NAME } from '@/lib/site';
import Logo from './Logo';

export default function HeaderBar() {
  return (
    <header className="border-b border-line bg-white">
      <div className="site-wrap flex h-[54px] items-center md:h-[60px]">
        <Link
          href="/"
          aria-label={`${SITE_NAME} – ${M.nav.home}`}
          className="flex flex-none items-center no-underline"
        >
          <Logo title={BEEPRO.name} priority className="h-[34px] w-auto md:h-[40px]" />
        </Link>
      </div>
    </header>
  );
}
