/** Bỏ banner cookie để không che nút. */
export async function acceptCookies(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem('cookie_consent', JSON.stringify({ necessary: true, analytics: true }));
    } catch {
      /* ignore */
    }
  });
}
