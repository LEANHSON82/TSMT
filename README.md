# BeePro – kiểm tra mã số thuế

Frontend Next.js mang thương hiệu BeePro. Từ 14/12/2026 dự án **dừng hướng web tra cứu kiếm tiền bằng quảng cáo** và
chuyển sang công cụ kiểm tra mã số thuế nhà cung cấp hàng loạt. Giao diện và phần khung được giữ lại để dùng tiếp.

> Hiện tại: web **khoá bằng mật khẩu**, `noindex`, không có sitemap, không có dữ liệu công ty. Quảng cáo, video mở số
> điện thoại, trang `/mo-khoa` và lớp chống crawl đã gỡ (code cũ xem ở commit `5351b8c`).

## Chạy thử

Yêu cầu Node 20 trở lên.

```bash
npm install
npm run dev            # http://localhost:3000, không khoá
```

Chạy production trên máy phải đặt mật khẩu: `SITE_PASSWORD=thu npm run preview`.
Cấu hình khác: sao chép `.env.example` thành `.env.local`.

| Lệnh                              | Việc                                                                             |
| --------------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`                     | chạy dev (Turbopack; `npm run dev:webpack` nếu cần trình biên dịch cũ)           |
| `npm run preview`                 | build và chạy production                                                         |
| `npm run lint` / `npm run format` | ESLint / Prettier                                                                |
| `npm test`                        | unit test (Vitest)                                                               |
| `npm run test:e2e`                | Playwright (tự build, cổng 3200); lần đầu chạy `npx playwright install chromium` |
| `npm run test:e2e:api`            | cùng bộ test, app gọi API ngoài (`mock:api`, cổng 4100)                          |
| `npm run articles`                | lịch đăng bài tin tức                                                            |

## Khoá web

`lib/site-lock.js`, kiểm ở `middleware.js` cho mọi đường dẫn (trang, ảnh, JS, API). Trình duyệt hỏi tên đăng nhập và mật
khẩu.

| Biến            | Ý nghĩa                                                                    |
| --------------- | -------------------------------------------------------------------------- |
| `SITE_PASSWORD` | Mật khẩu. Production để trống thì web trả **503**, không tự mở công khai   |
| `SITE_USER`     | Tên đăng nhập. Để trống thì gõ gì cũng được                                |
| `SITE_LOCK=off` | Mở web công khai, bỏ luôn `noindex`. Chỉ đặt khi công cụ được phép công bố |

- Mọi phản hồi khi khoá có `X-Robots-Tag: noindex, nofollow` và không cho proxy cache.
- Tệp `public/googlee1c78c3042645cf0.html` nằm ngoài khoá, để giữ quyền trong Google Search Console và yêu cầu gỡ trang.
- `robots.txt` không `Disallow`: chặn crawl thì Google không thấy `noindex`, trang đã lập chỉ mục sẽ nằm lại lâu hơn.
- **Khi deploy: đặt `SITE_PASSWORD` trên Railway trước khi đẩy code.**

## Cấu trúc

```
middleware.js       # khoá web, rồi 301 / 404 theo URL
app/                # Next.js App Router: trang chủ, tin tức, trang tĩnh, các trang danh sách (đang rỗng)
components/         # giao diện dùng chung
lib/
  site-lock.js      # khoá mật khẩu
  client-ip.js      # IP người dùng sau proxy (giới hạn theo IP)
  turnstile*.js     # Cloudflare Turnstile: phía trình duyệt và kiểm ở máy chủ
  api.js            # chỗ DUY NHẤT gọi API tra cứu cũ
  messages.js       # chữ hiển thị
mocks/              # API giả: chỉ còn danh mục tỉnh, ngành; không có công ty
content/tin-tuc/    # bài viết Markdown
tests/unit/  tests/e2e/
```

## Chuẩn hoá URL (middleware) và ISR trang danh sách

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
là đường dẫn bài; file bắt đầu bằng `_` là bản nháp. Trang có JSON-LD Article, canonical, mục lục (≥ 3 mục); trang chủ hiện 3 bài mới nhất. Mã: `lib/articles.js`, `components/ArticleBody.jsx`, `app/tin-tuc/`.

**Đăng đều đặn:** viết trước nhiều bài, đặt `date` là ngày muốn đăng (bài ẩn tới đúng ngày, giờ Việt Nam, rồi tự hiện
trong vòng một giờ; trang chủ, `/tin-tuc` tự cập nhật). Nhịp hiện tại: **2 bài/tuần, thứ Hai và thứ Năm**.
`npm run articles` in lịch: bài đã đăng, bài hẹn giờ, nháp, và cảnh báo khi 7 ngày tới chưa có bài nào. Bài viết về thuế,
pháp lý nên được kế toán BeePro duyệt trước khi đẩy lên.

## Google Search Console

Đã xác minh bằng tệp HTML nói trên. Có thể dùng thêm thẻ meta: đặt `GOOGLE_SITE_VERIFICATION` và/hoặc
`BING_SITE_VERIFICATION` rồi build lại.
