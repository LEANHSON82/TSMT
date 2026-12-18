// Footer with copyright and cookie settings link.

import { M } from '@/lib/messages';
import { BEEPRO } from '@/lib/site';
import { CookieSettingsButton } from './CookieConsent';

export default function SiteFooter() {
  const linkCls =
    'inline-flex min-h-11 items-center text-on-dark-muted no-underline hover:text-white md:min-h-8';
  return (
    <footer className="bg-chrome text-[0.8125rem] leading-5 text-on-dark-muted">
      <div className="site-wrap flex flex-wrap items-center gap-x-6 py-2">
        <p className="mr-auto py-1">
          © {new Date().getFullYear()} {BEEPRO.name}
        </p>
        <nav aria-label={M.footer.navLabel} className="flex flex-wrap gap-x-6">
          <CookieSettingsButton className={`${linkCls} cursor-pointer bg-transparent text-left`} />
        </nav>
      </div>
    </footer>
  );
}
