# BeePro - Tax Code Checker

Internal BeePro tool for bulk-checking Vietnamese supplier tax codes (Next.js). Since 18/12/2026 the site has a single page: the tool at `/` (`/kiem-tra-mst` redirects 308 to `/`). Legacy lookup pages and their mock API were removed; old code lives in commit `fc71d1a`.

> Current state: site is password-locked, `noindex`, no sitemap, and no company data.

## Run locally

Requires Node 20+.

```bash
npm install
npm run dev            # http://localhost:3000, no lock
```

For production locally set a password: `SITE_PASSWORD=thu npm run preview`. Other settings: copy `.env.example` to `.env.local`.

| Command                           | Purpose                                           |
| --------------------------------- | ------------------------------------------------- |
| `npm run dev`                     | dev server (Turbopack; `dev:webpack` for webpack) |
| `npm run preview`                 | build and run production                          |
| `npm run lint` / `npm run format` | ESLint / Prettier                                 |
| `npm test`                        | unit tests (Vitest)                               |
| `npm run test:e2e`                | Playwright (builds, port 3200)                    |
| `npm run token`                   | fetch and store a GDT portal token                |

## Site lock

`lib/site-lock.js` is checked in `middleware.js` for every path (pages, assets, API). Browsers use Basic Auth.

| Variable        | Meaning                                                |
| --------------- | ------------------------------------------------------ |
| `SITE_PASSWORD` | Password. Empty in production -> **503**, never public |
| `SITE_USER`     | Username. Empty -> any username is accepted            |
| `SITE_LOCK=off` | Open the site publicly and drop `noindex`              |

- Locked responses include `X-Robots-Tag: noindex, nofollow` and disable proxy caching.
- `public/googlee1c78c3042645cf0.html` stays outside the lock for Search Console verification.
- `robots.txt` does not `Disallow` so Google can see `noindex`.
- **Set `SITE_PASSWORD` on Railway before deploying.**

## Bulk tax code checker (`/`)

Paste a list or upload `.xlsx`, `.csv`, `.txt` (read in the browser; file never leaves the device) -> validate the 10th digit, deduplicate -> `POST /api/kiem-tra-mst` -> sortable results table, detail page, Excel export.

- **Tax source** (`TAX_SOURCE`); the public API from the handover returned 404 on 13/12/2026:
  - `tracuunnt`: Vietnam Tax Department lookup portal, auto-solves captcha, runs in the background and streams results. Slow (~13s/code) and rate-limited per IP; not approved for customers yet.
  - `gdt`: e-invoice portal API (`GDT_TOKEN`), batch 100 codes per request, 24h token. Set `GDT_USERNAME` + `GDT_PASSWORD` server-side and run `node scripts/luu-token.mjs` to auto-login, solve the SVG captcha, and store the token in `.data/gdt-token` and `.env.local`. The server reloads the token file on each call and auto-refreshes on 401 when credentials exist.
  - `mock`: fake data for development/tests. Empty in production -> every code shows "Could not check".
- Cache and queues are in memory (lost on restart). Portal failures never become "not found".
- Non-organization types (`0100`, `0110`) and unknown types show status only, no name/address.
- Pasted Excel tables or uploaded files: the tax code column is detected automatically; phone numbers are not mistaken for tax codes. Files: max 5 MB, 20,000 rows, unzipped xlsx max 80 MB.
- API body limit: 16 KB (including chunked). Missing source in production -> 503 without consuming quota.
- Rate limit: 5 checks/hour/IP (`MST_CHECKS_PER_HOUR`), in memory; no global cap yet.
- Production requires `TURNSTILE_SECRET_KEY`; otherwise every check is rejected. For local preview without Turnstile set `TURNSTILE_OFF=1` (never in public).
- Week 1 acceptance (17/12/2026): 200 real tax codes returned 200 `found` rows in **0.87s** cold; manual comparison of 30 codes across all statuses with `tracuunnt` matched **30/30**.

| File                      | Purpose                                                                      |
| ------------------------- | ---------------------------------------------------------------------------- |
| `lib/mst-file.js`         | Read files and detect the tax code column                                    |
| `lib/mst-list.js`         | Parse, validate and fix tax code lists                                       |
| `lib/tax-status.js`       | Status mapping, levels, sorting; strips names/addresses for personal         |
| `lib/tracuunnt-client.js` | Vietnam Tax Department portal client (`tracuunnt-captcha.js` solves captcha) |
| `lib/mst-jobs.js`         | Background job queue and cache                                               |
| `lib/gdt-client.js`       | GDT e-invoice portal client                                                  |
| `lib/mst-export.js`       | Export `.xlsx` with every cell as text                                       |

## Structure

```
middleware.js       # site lock and noindex headers
app/                # Next.js App Router: home page (tool), detail page, 404, API route
components/         # MstChecker, MstResults, MstDetail, header, footer, cookie consent
lib/                # site lock, IP, Turnstile, tax source, parsers, export, UI copy
mocks/              # mock tax-office responses (TAX_SOURCE=mock)
scripts/            # GDT token helper
tests/unit/  tests/e2e/
```

## Google Search Console

Verified with the HTML file above. Optional meta verification: set `GOOGLE_SITE_VERIFICATION` and/or `BING_SITE_VERIFICATION` and rebuild.
