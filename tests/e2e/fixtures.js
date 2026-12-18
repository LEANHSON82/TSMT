// Playwright fixtures.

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
