// Web đang khoá bằng mật khẩu (lib/site-lock.js) và không có sitemap. Không Disallow: chặn crawl thì Google không thấy
// 401 / X-Robots-Tag: noindex, trang đã lỡ lập chỉ mục sẽ nằm lại lâu hơn.
export default function robots() {
  return { rules: [{ userAgent: '*', allow: '/' }] };
}
