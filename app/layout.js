// Root layout: local fonts, metadata, header/footer, cookie consent and analytics.

import localFont from 'next/font/local';
import './globals.css';
import HeaderBar from '@/components/HeaderBar';
import SiteFooter from '@/components/SiteFooter';
import CookieConsent from '@/components/CookieConsent';
import Analytics from '@/components/Analytics';
import { SITE_NAME, SITE_URL } from '@/lib/site';
import { M } from '@/lib/messages';

const interVi = localFont({
  src: './fonts/inter-vietnamese.woff2',
  weight: '400 600',
  display: 'swap',
  variable: '--font-inter-vi',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
});
const interLatinExt = localFont({
  src: './fonts/inter-latin-ext.woff2',
  weight: '400 600',
  display: 'swap',
  variable: '--font-inter-latin-ext',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});
const interLatin = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '400 600',
  display: 'swap',
  variable: '--font-inter-latin',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});

const montVi = localFont({
  src: './fonts/montserrat-vietnamese.woff2',
  weight: '600 700',
  display: 'swap',
  variable: '--font-mont-vi',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
});
const montLatinExt = localFont({
  src: './fonts/montserrat-latin-ext.woff2',
  weight: '600 700',
  display: 'swap',
  variable: '--font-mont-latin-ext',
  adjustFontFallback: false,
  preload: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF',
    },
  ],
});
const montLatin = localFont({
  src: './fonts/montserrat-latin.woff2',
  weight: '600 700',
  display: 'swap',
  variable: '--font-mont-latin',
  adjustFontFallback: false,
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
});
const fontVars = [interVi, interLatinExt, interLatin, montVi, montLatinExt, montLatin]
  .map((f) => f.variable)
  .join(' ');

export const metadata = {
  metadataBase: new URL(SITE_URL),

  openGraph: { siteName: SITE_NAME, locale: 'vi_VN', type: 'website' },
  title: {
    default: M.site.defaultTitle,
    template: `%s | ${SITE_NAME}`,
  },
  description: M.site.defaultDescription,
  applicationName: SITE_NAME,

  ...(process.env.GOOGLE_SITE_VERIFICATION || process.env.BING_SITE_VERIFICATION
    ? {
        verification: {
          ...(process.env.GOOGLE_SITE_VERIFICATION
            ? { google: process.env.GOOGLE_SITE_VERIFICATION }
            : {}),
          ...(process.env.BING_SITE_VERIFICATION
            ? { other: { 'msvalidate.01': process.env.BING_SITE_VERIFICATION } }
            : {}),
        },
      }
    : {}),
  formatDetection: { telephone: false },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,

  themeColor: '#FFFFFF',
};

const CONSENT_BOOTSTRAP =
  "try{if(localStorage.getItem('cookie_consent'))document.documentElement.setAttribute('data-consent','1')}catch(e){}";

export default function RootLayout({ children }) {
  return (
    <html lang="vi" className={fontVars} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: CONSENT_BOOTSTRAP }} />
      </head>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded focus:bg-brand focus:px-4 focus:py-2 focus:text-white"
        >
          {M.site.skipToContent}
        </a>
        <HeaderBar />
        <div id="main" className="flex flex-1 flex-col">
          {children}
        </div>
        <SiteFooter />
        <CookieConsent />
        <Analytics />
      </body>
    </html>
  );
}
