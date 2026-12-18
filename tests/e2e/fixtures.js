// Fixture dùng chung cho mọi test e2e: chặn request tới Google Analytics / Tag Manager
// (bản build test có NEXT_PUBLIC_GA_ID giả) để test không phụ thuộc mạng ngoài.
// Mọi URL gtag.js bị chặn được ghi vào context.gaScriptRequests.
// Mỗi test một «IP» riêng (header X-E2E-IP, máy chủ test chỉ tin header này khi E2E_TRUST_TEST_IP=1) để giới hạn số
// lần gọi theo IP không cộng dồn giữa các test.
import { randomUUID } from 'node:crypto';
import { expect, test as base } from '@playwright/test';

const GOOGLE = /^https:\/\/(www\.googletagmanager\.com|[^/]*google-analytics\.com)\//;

export const test = base.extend({
  testIp: async ({}, provide) => provide(`e2e-${randomUUID()}`),
  context: async ({ context, testIp }, provide) => {
    await context.setExtraHTTPHeaders({ 'x-e2e-ip': testIp });
    context.gaScriptRequests = [];
    await context.route(GOOGLE, (route) => {
      const url = route.request().url();
      if (url.includes('/gtag/js')) context.gaScriptRequests.push(url);
      return route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: '/* gtag stub */',
      });
    });
    await provide(context);
  },
  request: async ({ playwright, baseURL, httpCredentials, testIp }, provide) => {
    const request = await playwright.request.newContext({
      baseURL,
      httpCredentials,
      extraHTTPHeaders: { 'x-e2e-ip': testIp },
    });
    await provide(request);
    await request.dispose();
  },
});

export { expect };
