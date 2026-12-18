# tracuu-dn-web

Frontend website tra cứu thông tin doanh nghiệp Việt Nam theo mã số thuế (MST), kiếm tiền bằng quảng cáo.
Xem thông tin miễn phí; muốn xem **số điện thoại** thì phải xem một video quảng cáo có thưởng.

> Giai đoạn hiện tại: **mockup chạy được trên dữ liệu giả**. Mọi phần cần dịch vụ thật (API Go,
> Google Ad Manager, Cloudflare Turnstile, GA4) đều có lớp giả lập và để sau.

## Chạy thử

Yêu cầu Node 20 LTS trở lên.

```bash
npm install
npm run dev            # http://localhost:3000
```

Chế độ dev cố ý không tối ưu (JS ~1,6 MB/trang, lần đầu mở mỗi trang phải biên dịch) nên **chậm hơn
nhiều so với thật**. Muốn xem đúng tốc độ khi lên server: `npm run preview` (build + chạy production,
JS ~0,4 MB/trang, máy chủ trả trang 5–30 ms).

Không cần file `.env`: thiếu `NEXT_PUBLIC_API_BASE` thì app tự chạy trên mock. Muốn đổi cấu hình thì
sao chép `.env.example` thành `.env.local`.

| Lệnh                              | Việc                                                                                          |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| `npm run dev`                     | chạy dev (Turbopack; `npm run dev:webpack` nếu cần trình biên dịch cũ)                        |
| `npm run preview`                 | build và chạy production (đúng tốc độ thật)                                                   |
| `npm run build && npm start`      | build và chạy production                                                                      |
| `npm run lint` / `npm run format` | ESLint / Prettier                                                                             |
| `npm test`                        | unit test (Vitest): slug, MST, định dạng, analytics, mock API                                 |
| `npm run test:e2e`                | Playwright (tự build + chạy server cổng 3200); lần đầu chạy `npx playwright install chromium` |
| `npm run test:e2e:api`            | cùng bộ test, nhưng app gọi API **ngoài** (`mock:api` đóng vai API Go, cổng 4100)             |
| `npm run mock:gen`                | sinh lại dữ liệu giả trong `mocks/data/`                                                      |
| `npm run mock:api`                | chạy server API giả riêng (cổng 4000), cùng hợp đồng API, dùng thử chế độ API ngoài           |

## Thử luồng xem số điện thoại

Mở một trang DN, ví dụ `/0319786701-cong-ty-tnhh-giai-phap-ky-thuat-pc-viet-nam`, bấm «Xem số điện thoại».
Thêm tham số vào URL để ép từng nhánh ở spec mục 4.2:

| URL               | Nhánh                                                                    |
| ----------------- | ------------------------------------------------------------------------ |
| _(không thêm gì)_ | video giả lập 3 giây → hiện số                                           |
| `?ad=closed`      | đóng video sớm → «Bạn cần xem hết video…» + Xem lại                      |
| `?ad=no_fill`     | không có quảng cáo → quảng cáo dự phòng đếm ngược 5 giây → hiện số       |
| `?ad=blocked`     | trình duyệt chặn quảng cáo → hướng dẫn tắt AdBlock                       |
| `?mock=429`       | vượt giới hạn → khoá nút, «Thử lại sau 5 phút»                           |
| `?mock=410`       | phiên hết hạn → tự tạo phiên mới, không bắt xem lại video                |
| `?mock=500`       | lỗi server sau khi xem xong → «Thử lại» lấy được số, không xem lại video |

### Chạy quảng cáo Google thật (ad unit thử nghiệm)

Chưa có tài khoản Google Ad Manager vẫn xem được quảng cáo mẫu thật của Google (không có doanh thu).
Thêm vào `.env.local` rồi chạy lại `npm run dev`:

```bash
NEXT_PUBLIC_AD_PROVIDER=gpt
NEXT_PUBLIC_GPT_AD_UNIT_PATH=/22639388115/rewarded_web_example   # video có thưởng
NEXT_PUBLIC_GPT_BANNER_PATH=/6355419/Travel/Europe               # banner 300×250 / 728×90
```

- `gpt.js` chỉ nạp khi bấm «Xem số điện thoại» hoặc khi ô banner cách màn hình 200px (`components/AdUnit.jsx`).
- Video có thưởng chạy trên điện thoại. Google có thể không hiện trên máy tính; khi đó tự chuyển sang quảng cáo dự phòng 5 giây (spec 5.1).
- Chưa đồng ý cookie quảng cáo thì GPT chạy chế độ `limitedAds`: không cookie, không cá nhân hoá. Đổi lựa chọn sẽ áp ngay cho lần tải quảng cáo sau.
- Ad unit thử nghiệm không có mẫu 300×600, nên ô cột phải trang DN để trống (giữ khung). Ad unit thật sẽ có.
- Khi owner có tài khoản: thay 2 đường dẫn trên bằng ad unit thật và đặt `GOOGLE_AD_PUBLISHER_ID=pub-…` để `/ads.txt` có nội dung. Không phải sửa code.

Số đã mở được nhớ trong `sessionStorage` của tab. Muốn xem lại luồng thì mở tab mới.

## Cấu trúc

```
middleware.js                # 301 slug sai, 404 (đủ HTML) cho MST/tỉnh/ngành/trang không tồn tại
app/                         # Next.js App Router
  page.js                    # trang chủ (ISR 10 phút)
  [mstSlug]/page.js          # chi tiết DN + chi nhánh (ISR 24h)
  tim-kiem/                  # kết quả tìm (SSR, noindex)
  tinh/[slug]/  nganh/[codeSlug]/  doanh-nghiep-moi-thanh-lap/
    page.js  view.js         #   trang 1 (ISR) + phần hiển thị dùng chung
    q/[tinh]/[page]/         #   route nội bộ cho ?tinh=&page= (ISR), xem «Trang danh sách và ISR»
  khong-tim-thay/            # trang 404 tĩnh, middleware rewrite về đây kèm mã 404
  yeu-cau-cap-nhat/          # form yêu cầu ẩn/sửa thông tin
  gioi-thieu/ lien-he/ dieu-khoan/ chinh-sach-bao-mat/
  robots.js  sitemap.xml/  sitemaps/[name]/  not-found.js  error.js
  api/mock/v1/[...path]/     # mock server cho trình duyệt (chỉ dùng khi chưa có API Go)
components/                  # CompanyCard, CompanyInfoTable, PhoneReveal, AdSlot, Pagination, SearchBox, Logo…
hooks/usePhoneUnlock.js      # máy trạng thái luồng xem SĐT
lib/
  api.js                     # chỗ DUY NHẤT gọi API
  ads/                       # AdProvider: mock | fallback | gpt (Google Publisher Tag)
  analytics.js               # track(name, params) — lọc bỏ SĐT/email
  messages.js                # toàn bộ chữ hiển thị
  slug.js mst.js format.js   # có unit test
mocks/
  handlers.js                # MSW handlers theo hợp đồng API (spec mục 6)
  data/*.json                # ~250 DN giả, SĐT giả tách riêng trong phones.json
tests/unit/  tests/e2e/
```

### Chuẩn hoá URL (middleware) và ISR trang danh sách

- `middleware.js` tra API (có cache trong bộ nhớ 1 giờ, 404 nhớ 5 phút, hỏi lại API trước khi redirect/404
  để không lặp redirect khi slug vừa đổi):
  - `/{mst}`, slug sai, `/nganh/{mã}` slug sai → **301** về URL chuẩn, giữ tham số.
  - MST/tỉnh/mã ngành sai hoặc không tồn tại, `?page=` vượt số trang → **404** kèm trang 404 render đủ HTML
    ở server (`app/khong-tim-thay`).
  - `?tinh=` không hợp lệ ở trang ngành/DN mới → 301 bỏ tham số.
- **Trang danh sách và ISR:** trang đọc `searchParams` thì Next buộc render động, nên `rewrites()` trong
  `next.config.mjs` chuyển `?tinh=&page=` (URL người dùng thấy giữ nguyên) vào route nội bộ
  `/…/q/[tinh]/[page]` để vẫn ISR (lượt sau `x-nextjs-cache: HIT`). Truy cập thẳng `/…/q/…` bị 301 về
  URL công khai. Rewrite phải nằm ở `next.config.mjs`: rewrite từ middleware thì Next 15.5 không cache ISR.
- Đổi lại: mỗi DN/tỉnh/ngành tốn một lần gọi API ở middleware cho mỗi lần cache hết hạn (không phải mỗi
  lượt xem).

### Mock API

`mocks/handlers.js` viết bằng MSW theo đúng bản nháp hợp đồng API. Không dùng Service Worker: server
component gọi thẳng handler qua `getResponse()` của MSW, còn trình duyệt gọi `/api/mock/v1/*`.
Hai đường này tách nhau qua subpath import `#mock-fetch` trong `package.json` (điều kiện `react-server`),
nên dữ liệu SĐT giả **không bao giờ** nằm trong bundle trình duyệt.

### Chuyển sang API Go

Đặt `NEXT_PUBLIC_API_BASE=https://api.<domain>` rồi build lại, không phải sửa code trang. Khi đó route
`/api/mock/*` tự tắt và CSP `connect-src` tự thêm domain API.

Đã kiểm bằng `npm run test:e2e:api`: `scripts/mock-api-server.mjs` chạy thành một tiến trình riêng (giống API Go),
app build với `NEXT_PUBLIC_API_BASE=http://localhost:4100`, toàn bộ 52 test e2e vẫn xanh.

Yêu cầu với API Go (xem `scripts/mock-api-server.mjs`):

- Bật CORS cho domain web (trình duyệt gọi thẳng `/v1/suggest`, `/v1/phone-unlocks*`, `/v1/update-requests`), cho phép header `Content-Type`, expose `Retry-After`.
- Bản staging nên hỗ trợ header `X-Mock-Scenario: 429|410|500` để QA ép nhánh lỗi; web gửi header này khi build với `NEXT_PUBLIC_MOCK_SCENARIOS=1`. Production **không** đặt biến này.
- **Bảo mật phía API** (rà soát 06/12/2026, `.design/review-1206/security.md`; mock trong app chỉ làm được một phần):
  - `POST /v1/phone-unlocks/{id}/complete`: máy chủ phải tự xác minh quảng cáo đã xem xong (vd. Google Ad Manager
    server-side verification); hiện chỉ cần token Turnstile + `ad_result` do trình duyệt tự khai là lấy được số.
  - Kiểm token Turnstile ở máy chủ cho mở SĐT và `POST /v1/update-requests` (kiểm cả `hostname`), kiểm loại và dung lượng
    tệp đính kèm (PDF/ảnh ≤ 5 MB) theo nội dung tệp, không chỉ theo `Content-Type`.
  - Giới hạn tần suất `/v1/suggest` theo IP: tìm theo SĐT đủ số cho biết số đó của DN nào (tra ngược).
  - Giới hạn kích thước body mọi endpoint POST.
  - Trả `409` khi DN không có / đã ẩn SĐT, `404` khi DN không còn: giao diện hiện «Doanh nghiệp đã yêu cầu ẩn» /
    «Chưa có thông tin» thay vì nút «Thử lại».

### Đề xuất API tìm kiếm (gửi team Go)

Hợp đồng ở spec mục 6 là bản nháp. Frontend đã làm theo bản mở rộng dưới đây; bộ tìm mẫu ở
`mocks/search.js` (có unit test `tests/unit/search.test.js`) mô tả đúng hành vi mong muốn. API chưa hỗ trợ
thì trang vẫn chạy (không có `matched` → mọi gợi ý vào nhóm «Doanh nghiệp»; không có `counts` → tab không
hiện số).

- `GET /v1/suggest?q=` → mỗi dòng thêm `representative`, `status` ({code, label}: ô gợi ý ghi «Đã đóng MST» / «Ngừng hoạt động») và `matched`
  (`name` | `representative` | `mst` | `phone`) để ô gợi ý chia nhóm và ghi rõ khớp ở đâu.
- `GET /v1/search` nhận thêm `field=name|representative|number`, `sort=founded_desc|founded_asc` (bỏ
  trống = phù hợp nhất), `industry=`; mỗi DN thêm `matched`; thêm `counts: {all, name, representative,
number}` (tính sau bộ lọc tỉnh/tình trạng/ngành, trước `field`).
- **Một người đại diện nhiều DN:** `GET /v1/suggest` thêm `people: [{name, company_count, company: {mst, name, slug}}]`
  (người đại diện khớp từ khoá, gộp theo họ tên, `company_count` = tổng số DN có người đại diện trùng tên);
  `GET /v1/search` thêm `people: [{name, count}]` (gộp theo họ tên trong kết quả sau bộ lọc);
  `GET /v1/companies/{mst}` thêm `representative_company_count`. Không có mã định danh cá nhân công khai nên
  giao diện luôn ghi «gộp theo họ tên — có thể gồm nhiều người trùng tên». Thiếu các trường này thì giao diện
  quay về cách cũ (mỗi DN một dòng gợi ý, không có khung người đại diện).
- **Lọc nâng cao** (trang `/tim-kiem`): `province=01,79` và `industry=6201,4330` nhận nhiều mã cách nhau dấu
  phẩy; `founded_from=YYYY-MM-DD` chỉ lấy DN thành lập từ ngày đó; `q` được để trống (duyệt toàn bộ DN, có hoặc không có bộ lọc)
  (khi đó sắp `founded_desc`, không có `counts`). Thêm `GET /v1/industries` → `{items: [{code, name, slug}]}`
  (danh mục VSIC cấp 4) cho ô chọn ngành; chưa có thì giao diện dùng 15 ngành phổ biến.
- Xếp hạng: khớp nguyên chữ trước khớp phần đầu; gõ có dấu thì đúng dấu xếp trên; mọi từ khoá khớp trong
  cùng một trường; khớp tên DN xếp trên khớp người đại diện khi điểm bằng nhau; bỏ qua cụm chữ chung
  («công ty», «TNHH», «cổ phần»…). Gợi ý (đang gõ) cho khớp phần đầu từ cuối; trang kết quả có kết quả
  khớp nguyên chữ thì bỏ kết quả chỉ khớp phần đầu.
- **Bắt buộc:** không tìm theo SĐT của DN đã ẩn hoặc không công khai SĐT; chỉ tìm theo SĐT khi gõ đủ số (không khớp
  một phần, chống dò số); không bao giờ trả SĐT trong kết quả tìm.
- Từ khoá 10 số có thể là MST hoặc SĐT di động: ô tìm vào thẳng trang DN khi gợi ý có đúng MST đó, còn lại sang
  `/tim-kiem?q=`; trang này tra `GET /v1/companies/{mst}` trước, có DN thì chuyển sang trang DN, không thì tìm như SĐT.
- Gợi ý < 150 ms trên ~1 triệu DN, có bỏ dấu tiếng Việt và chịu gõ sai → nên dùng Meilisearch / Typesense,
  hoặc Postgres `unaccent` + `pg_trgm`.

## Chống crawl trang danh sách

Theo yêu cầu chủ dự án (25/11/2026). Ba lớp, kiểm ở `middleware.js`, cấu hình trong `lib/list-gate.js`:

| Lớp              | Áp cho                                                        | Hành vi                                                                                                            |
| ---------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Cổng quảng cáo   | `/doanh-nghiep-moi-thanh-lap` từ `?page=2` (trang 1 miễn phí) | Phải xem một quảng cáo + qua Turnstile mới thấy danh sách. Vé 30 phút, 40 trang                                    |
| Đếm lượt theo IP | Mọi danh sách: DN mới, `/tinh/*`, `/nganh/*`, `/tim-kiem`     | Quá **20** trang / 10 phút → xác minh Turnstile (vé 30 phút, 60 trang). Quá **150** → 429 «Tạm dừng xem danh sách» |
| Giới hạn độ sâu  | Mọi danh sách                                                 | Chỉ lật tới trang **25**; sâu hơn → màn hình «dùng bộ lọc»                                                         |

- Bị chặn thì `middleware.js` rewrite sang `app/mo-khoa` (URL giữ nguyên, HTML không có dữ liệu DN, `noindex`,
  `Cache-Control: private, no-store`). Màn hình cổng: `components/ListGate.jsx` → `POST /api/list-pass` cấp vé (cookie
  HttpOnly ký HMAC). Đã xem xong quảng cáo thì lỗi phía mình không bắt xem lại.
- Bot tìm kiếm đã xác minh (Googlebot, Bingbot, Cốc Cốc — tra ngược + tra xuôi DNS như Google hướng dẫn, `lib/verified-bot.js`)
  không bị đếm lượt hay chặn, để trang tỉnh / ngành luôn được lập chỉ mục. User-Agent giả bot từ IP thường vẫn bị đếm.
- Trang vượt số trang thật (`?page=` lớn hơn tổng) trả 404; màn hình «chỉ xem 25 trang đầu» chỉ cho trang có tồn tại.
- Mỗi IP xin tối đa 12 vé/giờ. Mọi link tới trang danh sách (phân trang, bảng ngành nghề trang DN, menu, thẻ bộ lọc, gợi ý
  tìm kiếm) đều không tải trước: mỗi lần tải trước bị tính một lượt, middleware không phân biệt được với lượt xem thật.
  Link mới tới trang danh sách phải có `prefetch={false}` (`isListPath` trong `lib/url.js`; test e2e trong `list-gate.spec.js`).
- IP lấy từ `X-Real-IP` (proxy Railway), không có thì phần tử cuối `X-Forwarded-For`. Đưa domain qua Cloudflare thì đặt
  `TRUST_CF_IP=1` để dùng `CF-Connecting-IP`. Không biết IP thì không đếm (tránh chặn nhầm mọi người).
- Bộ đếm nằm trong bộ nhớ máy chủ (một instance Railway); chạy nhiều instance thì chuyển sang Redis hoặc để API Go làm.
- Trang DN mới bỏ khỏi sitemap, `Disallow` trong robots.txt, `noindex`.
- **Biến môi trường trên Railway:** `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` (thiếu secret thì máy chủ nhận
  mọi token), `LIST_GATE_SECRET` (`openssl rand -hex 32`). Đổi ngưỡng không cần sửa code: `LIST_THROTTLE_SOFT`,
  `LIST_THROTTLE_HARD`, `LIST_GATE_PER_IP`.
- Hạn chế: kết quả quảng cáo không xác minh được ở máy chủ (như luồng SĐT, spec 4.3 — việc của BE); trang chi tiết DN và
  sitemap vẫn mở cho Google (spec bắt buộc). Lớp mạnh nhất nên thêm: đưa domain qua Cloudflare (Bot Fight Mode, giới hạn
  tần suất).

## Tin tức doanh nghiệp (/tin-tuc)

Bài viết là file Markdown trong `content/tin-tuc/` (không cần CMS): thêm bài = thêm một file `ten-bai.md` rồi đẩy code,
Railway tự build. Đầu file:

```
---
title: Tiêu đề (≤ 65 ký tự)
description: Mô tả 1–2 câu cho Google (≤ 155 ký tự)
date: 2026-12-01
updated: 2026-12-05   # không bắt buộc
category: Thuế
---
```

Nội dung hỗ trợ `## ` / `### ` tiêu đề mục, đoạn văn, danh sách `- ` / `1. `, `**đậm**`, `[chữ](/duong-dan)`. Tên file
là đường dẫn bài; file bắt đầu bằng `_` là bản nháp. Trang có JSON-LD Article, canonical, mục lục (≥ 3 mục), có trong
`/sitemaps/pages.xml`; trang chủ hiện 3 bài mới nhất. Mã: `lib/articles.js`, `components/ArticleBody.jsx`, `app/tin-tuc/`.

**Đăng đều đặn:** viết trước nhiều bài, đặt `date` là ngày muốn đăng (bài ẩn tới đúng ngày, giờ Việt Nam, rồi tự hiện
trong vòng một giờ; trang chủ, `/tin-tuc`, sitemap tự cập nhật). Nhịp hiện tại: **2 bài/tuần, thứ Hai và thứ Năm**.
`npm run articles` in lịch: bài đã đăng, bài hẹn giờ, nháp, và cảnh báo khi 7 ngày tới chưa có bài nào. Bài viết về thuế,
pháp lý nên được kế toán BeePro duyệt trước khi đẩy lên.

## Google Search Console, Bing

Xác minh bằng thẻ HTML: đặt `GOOGLE_SITE_VERIFICATION` (mã trong `content="…"` Google đưa) và/hoặc `BING_SITE_VERIFICATION`
trên Railway rồi build lại — `app/layout.js` tự thêm thẻ meta. Sau khi xác minh, gửi `https://<domain>/sitemap.xml` trong
Search Console.

## Đã làm theo spec

- **Trang:** đủ các trang ở mục 2. Header dính đầu trang: logo, ô tìm (gọn hơn ô tìm lớn trang chủ từ khi thu thấp header 01/12/2026; trang chủ chỉ hiện khi cuộn qua ô lớn), menu Tỉnh/thành · Ngành nghề · DN mới (≥ 768px; nhỏ hơn dùng nút ☰). Hàng 2 header: ô tìm + «Lọc nâng cao» (điện thoại: nút biểu tượng cạnh nút Tìm). Có footer và banner cookie.
- **Thương hiệu BeePro** (chủ dự án chốt 29/11/2026: trang là một sản phẩm của BeePro). Logo là ảnh cắt từ file gốc của bộ
  nhận diện (`components/brand/`, `components/Logo.jsx`) — không vẽ lại, chỉ đặt trên nền trắng/kem. Thông tin pháp nhân,
  hotline: `BEEPRO` trong `lib/site.js`. Tên site mặc định `BeePro` (`NEXT_PUBLIC_SITE_NAME`). Favicon `app/icon.svg`.
- **Giao diện «BeePro»** (spec không quy định bảng màu; theo BrandGuidelines.pdf của BeePro): vàng `#FEBA0F` cho mảng lớn
  (dải ô tìm của header, hero trang chủ, dải mời tư vấn, nút «Xem số điện thoại»), cam `#FC7612` chỉ làm điểm nhấn, chữ than
  `#2B2B2B`, nền kem ấm, một font Inter với 2 độ đậm 400/600 (đổi từ Montserrat 03/12/2026, spec 7.2) (token trong `app/globals.css`). Quy tắc: chữ trên vàng luôn
  là than (trắng trên vàng chỉ 1,7:1); link chữ than, không gạch chân, rê chuột nền vàng nhạt (`.lnk`; chủ dự án 29/11/2026 — không còn xanh dương), vàng không bao giờ là màu chữ; bảng và danh sách luôn trên nền trắng.
  - Header: hàng trắng (logo + menu) → dải vàng chứa ô tìm (phần dính khi cuộn); bỏ thanh than trên cùng 01/12/2026. Trang chủ:
    dải vàng trống nối liền hero vàng, ô tìm của header hiện khi ô tìm lớn cuộn khuất.
  - Trang DN: một khung trắng — tên DN, MST, tình trạng ở đầu khung; bảng thông tin nhãn trái (có icon) – giá trị phải.
  - Chưa có nguồn quảng cáo ngoài (`BANNERS_ON` sai) thì ô banner hiện băng giới thiệu dịch vụ BeePro
    (`components/BeeProPromo.jsx`) thay cho khung xám. Cột phải trang DN chỉ có ô quảng cáo 300×600 (bỏ khối «Dịch vụ BeePro» 01/12/2026).
  - Chân trang: dải vàng mời tư vấn → logo + pháp nhân, trụ sở, văn phòng, hotline → dải than ©.
  - Thẻ DN ghi địa chỉ rút gọn: phường/xã, tỉnh/thành (trang theo tỉnh chỉ ghi phường/xã) — `areaAddress` trong `lib/format.js`.
  - Nhãn «Mới» cho DN thành lập trong 7 ngày (tắt ở khối/trang DN mới thành lập).
  - Trang chủ: ô tìm → khối DN mới (20 DN, không phân trang) → ô quảng cáo → khối tỉnh/thành (34 tỉnh A–Z) → khối ngành nghề, đúng thứ tự spec 3.1.
- **Chuyển động** (CSS thuần, không thư viện; chỉ transform/opacity nên CLS 0; tắt hết khi máy bật «giảm chuyển động»):
  - Khối/thẻ nằm dưới màn hình đầu trượt lên khi cuộn tới (`.reveal`, CSS scroll-driven animation — trình duyệt chưa hỗ trợ thì hiện bình thường). Không làm mờ để chữ luôn đủ tương phản.
  - Thẻ DN trong danh sách nhấc nhẹ khi rê chuột; mũi tên «Xem tất cả» trượt; gợi ý tìm kiếm hiện lần lượt.
  - Số điện thoại «chạy số» rồi dừng ở số thật sau khi xem quảng cáo (`components/RollingNumber.jsx`); khôi phục từ sessionStorage thì không chạy.
  - Chuyển trang: nội dung trang mới hiện mờ dần + trượt lên 6px (0,22 s; không chạy ở lần tải đầu). Trang DN chưa có trong bộ đệm hiện khung chờ (`app/[mstSlug]/loading.js`); gợi ý tìm kiếm đang chọn được tải trước.
  - Header có bóng đổ khi cuộn khỏi đầu trang (scroll-driven); viền focus khép vào nút; ô form báo lỗi rung nhẹ khi bấm gửi.
- **SEO bổ sung:** URL viết hoa → 301 chữ thường; `/{mst}-{slug}.html` → 301; đường dẫn có dấu chấm khác → 404 thật; «DN mới» lọc tỉnh canonical về `/tinh/{slug}`; ngành × tỉnh không có DN → noindex; trang 2+ có «– Trang N» trong H1; Open Graph cho mọi trang, ảnh `app/opengraph-image.png` (1200×630 — **đổi tên site thì chụp lại ảnh này**).
- **Tìm kiếm:** gợi ý chia nhóm Doanh nghiệp / Người đại diện / Tỉnh/thành (ghi rõ khớp ở đâu, khớp SĐT không hiện số) + dòng «Xem tất cả kết quả»; trạng thái đang tải / không có gợi ý. Trang kết quả có tab «Tìm theo» kèm số đếm; lọc nâng cao chọn nhiều tỉnh/thành và nhiều ngành (ô tích có tìm nhanh, bấm «Áp dụng»), «Thành lập trong» 7 ngày → 3 năm, tình trạng, sắp xếp; lọc được cả khi không có từ khoá. Trang tỉnh / ngành / DN mới giữ một giá trị như spec, có link «Lọc nâng cao» sang `/tim-kiem`; thẻ bộ lọc bỏ được từng cái, gợi ý «Lọc tại [tỉnh]» khi từ khoá có tên tỉnh. Tô sáng từng từ khoá ở đầu chữ (không phân biệt hoa/thường, dấu — `lib/highlight.js`).
- **Chi tiết DN:**
  - Bảng thông tin ẩn dòng trống, ngành nghề thu gọn khi quá 10 ngành, khối DN cùng ngành.
  - Banner dưới bảng thông tin và cột phải dính khi cuộn.
  - Trang chi nhánh có nhãn «Chi nhánh» và dòng «Đơn vị chủ quản».
- **SĐT:**
  - Không có trong HTML hay API chi tiết, chỉ render sau khi xem xong quảng cáo.
  - Không có trong title, meta, JSON-LD hay analytics.
- **Danh sách:**
  - 20 dòng mỗi trang, banner sau dòng 5 và dòng 15, phân trang số.
  - Bộ lọc gắn vào URL.
  - Đủ 3 trạng thái: skeleton, rỗng, lỗi kèm nút Thử lại.
- **SEO:**
  - title ≤ 65 ký tự, description ≤ 155 ký tự, canonical.
  - JSON-LD Organization (không có telephone) và BreadcrumbList.
  - Sitemap index (50.000 URL mỗi file), robots.txt.
- **Bảo mật:** CSP, `nosniff`, `Referrer-Policy`. `dangerouslySetInnerHTML` chỉ dùng cho JSON-LD và một đoạn script hằng số trong `app/layout.js` (đọc lựa chọn cookie để ẩn banner trước lần vẽ đầu), không bao giờ với dữ liệu từ API.
- **Analytics:** GA4 chỉ nạp khi có `NEXT_PUBLIC_GA_ID` **và** người dùng đồng ý cookie thống kê, tải sau khi trang hiển thị; rút lại đồng ý thì tắt gửi.
  `page_view` gửi tay mỗi lần đổi trang (`components/Analytics.jsx`) với URL đã che tham số giống SĐT/email (`?q=redacted`).
  Trong GA4 nên tắt «Đo lường nâng cao → Lượt xem trang → Thay đổi trang dựa trên sự kiện lịch sử trình duyệt» để không
  đếm trùng và không có `page_view` mang URL chưa che. Đủ 11 sự kiện mục 8.1, có test e2e kiểm tham số và không chứa SĐT/email.
- **Trợ năng:**
  - Ô tìm kiếm theo mẫu combobox; modal giữ focus, đóng bằng Esc, có `aria-modal`.
  - Vùng bấm ≥ 44px, viền focus rõ. Không có thanh cuộn ngang ở 360px.

## Để sau (cần dịch vụ thật hoặc owner chốt)

- [ ] Nối API Go thật
- [ ] Google Ad Manager: code xong và đã chạy thử với ad unit thử nghiệm (video có thưởng, banner, `/ads.txt`, CSP). Cần owner mở tài khoản, tạo ad unit, đưa `NEXT_PUBLIC_GPT_AD_UNIT_PATH`, `NEXT_PUBLIC_GPT_BANNER_PATH`, `GOOGLE_AD_PUBLISHER_ID`.
- [x] Cloudflare Turnstile: chạy thật trên Railway (`NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`), máy chủ kiểm
      token ở `lib/turnstile-verify.js`. Không đặt cả hai (dev) → token giả; có site key mà thiếu secret → từ chối mọi token.
- [x] GA4: đang chạy (03/12/2026) — thuộc tính «BeePro tra cứu doanh nghiệp», luồng «Website BeePro», `NEXT_PUBLIC_GA_ID=G-BSE1T0GSX3` trên Railway; chỉ gửi sau khi người dùng đồng ý cookie thống kê.
- [ ] Google Search Console: tệp xác minh `public/googlee1c78c3042645cf0.html` đã lên web (03/12/2026). Còn: bấm «Xác minh» trong Search Console, rồi gửi `sitemap.xml`.
- [ ] Nội dung chính thức của các trang tĩnh (owner gửi, luật sư duyệt)
- [ ] Đo lại Lighthouse/PageSpeed Insights trên môi trường thật (đã đo trên máy local, xem bên dưới)
- [ ] Kiểm tra sitemap bằng Google Search Console khi có domain thật

## Lighthouse (đo trên máy local, mobile, throttling mô phỏng)

| Trang        | Performance | Accessibility | Best practices | SEO | LCP   | CLS |
| ------------ | ----------- | ------------- | -------------- | --- | ----- | --- |
| Chi tiết DN  | 96          | 100           | 100            | 100 | 1,1 s | 0   |
| Trang chủ    | 92          | 97            | 100            | 100 | 1,1 s | 0   |
| DN theo tỉnh | 95          | 100           | 100            | 100 | 1,1 s | 0   |
| Kết quả tìm  | 86          | 100           | 100            | 69¹ | 1,2 s | 0   |

Đo 30/11/2026 (Lighthouse 13, bản build production trên máy, giao diện BeePro).

¹ `/tim-kiem` cố ý để `noindex` theo spec mục 2 nên Lighthouse trừ điểm SEO.

Tiêu chí 9.2 (≥ 90 và CLS < 0,1) đạt. LCP mô phỏng dao động quanh mốc 2,5 s của mục 7.2: trình duyệt
thực tế vẽ LCP ngay lúc FCP (~0,25 s trên localhost), con số 2,2–2,8 s là do Lighthouse cộng cả JS/font tải
trước mốc đó khi giả lập 4G chậm. Cần đo lại bằng PageSpeed Insights khi có domain thật.

## Điểm lệch so với spec, cần chú/BE quyết

Các lệch trước đây (308 thay 301, trang danh sách không ISR, `?page=999` trả 200, HTML trang 404 trống)
đã sửa bằng middleware + rewrite ở trên. Còn lại:

1. **LCP mô phỏng 2,2–2,8 s** quanh mốc 2,5 s của mục 7.2 (xem mục Lighthouse). Cần đo trên môi trường thật.
2. **Nội dung nháp 4 trang tĩnh** nằm ngay trong file trang, không gom vào `lib/messages.js`: đây là văn bản
   sẽ được thay bằng bản owner gửi/luật sư duyệt, không phải chữ giao diện. Mọi chữ giao diện khác đã ở
   `lib/messages.js`.
3. **Header dính đầu trang** (ô tìm luôn trong màn hình) là thêm ngoài spec, không trái spec.
4. **Trang chủ không có link «Xem tất cả»** ở khối DN mới (spec 3.1 mục 4 có): chủ dự án yêu cầu trang chủ không dẫn vào
   danh sách phân trang. Trang DN mới vẫn vào được từ menu header.
5. **Trang DN mới thành lập từ trang 2 sau cổng quảng cáo** (trang 1 xem miễn phí, ISR, từ 29/11/2026; spec mục 2: ISR, được lập chỉ mục; 5.3: không chặn cả trang): theo yêu
   cầu chủ dự án để chống crawl. Trang bị `noindex`, bỏ khỏi sitemap, chặn trong robots.txt; không còn ISR dùng chung
   cho mọi người (mỗi lượt xem đi qua kiểm vé).
6. **Giới hạn 25 trang mỗi danh sách, đếm lượt xem theo IP** (spec chỉ nói phân trang số): chống crawl theo yêu cầu chủ dự án.
7. **Quy trình:** spec yêu cầu pull request < 400 dòng kèm ảnh chụp; mockup này đang là các commit trên nhánh làm việc,
   đẩy thẳng lên repo deploy.
8. **Khối «DN cùng ngành» hiện 5 dòng** (spec 3.4: 10) kèm link xem thêm sang trang ngành × tỉnh: theo chủ dự án.

## Câu hỏi mở cho owner (spec mục 9.4, cộng thêm)

- Tên site và domain? Hiện dùng tên `BeePro` (đổi bằng `NEXT_PUBLIC_SITE_NAME`); domain vẫn tạm.
- Menu «Ngành nghề»: chỉ cần dropdown ngành phổ biến (`lib/popular-industries.js`, đang tạm), hay làm trang `/nganh` đầy đủ, khi đó BE cần thêm `GET /v1/industries`?
- Đã mở SĐT thì giữ bao lâu? Hiện: trong tab (sessionStorage).
- Email có phải xem quảng cáo như SĐT không? Hiện: hiện thẳng.
- Người dùng bật AdBlock: chặn mở SĐT (hiện tại) hay cho xem sau quảng cáo dự phòng?
- Quảng cáo dự phòng đếm ngược 5 giây có đủ không?
- Ai mở Google Ad Manager và khi nào xong?
