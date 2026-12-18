// Select tax source (mock, tracuunnt, gdt) and run checks.

import { createGdtClient } from './gdt-client.js';
import { readStoredToken } from './gdt-token-store.js';
import { refreshStoredToken } from './gdt-token-refresh.js';
import { createJobs } from './mst-jobs.js';
import { rowFromTaxOffice } from './tax-status.js';
import { createTracuunntClient } from './tracuunnt-client.js';

function gdtClient() {
  return (globalThis.__gdtClient ??= createGdtClient({
    token: () => readStoredToken() || process.env.GDT_TOKEN || '',

    refreshToken: async () => {
      if (!process.env.GDT_USERNAME || !process.env.GDT_PASSWORD) return '';
      return refreshStoredToken();
    },
  }));
}

export function taxJobs(env = process.env) {
  if (taxSource(env) !== 'tracuunnt') return null;
  return (globalThis.__mstJobs ??= createJobs({ check: createTracuunntClient().check }));
}

export function taxSource(env = process.env) {
  if (env.TAX_SOURCE === 'mock') return 'mock';
  if (env.TAX_SOURCE === 'tracuunnt') return 'tracuunnt';
  if (env.TAX_SOURCE === 'gdt') {
    const hasToken = Boolean(env.GDT_TOKEN) || (env === process.env && Boolean(readStoredToken()));
    return hasToken ? 'gdt' : '';
  }
  return !env.TAX_SOURCE && env.NODE_ENV !== 'production' ? 'mock' : '';
}

export async function checkCodes(codes, env = process.env) {
  const source = taxSource(env);
  const checkedAt = new Date().toISOString();
  if (source === 'gdt') return { rows: await gdtClient().checkAll(codes), mock: false };
  if (source !== 'mock')
    return { rows: codes.map((mst) => ({ mst, result: 'unchecked', checkedAt })), mock: false };
  const { mockTaxOffice } = await import('../mocks/tax-office.js');
  const rows = codes.map((mst, i) => rowFromTaxOffice(mst, mockTaxOffice(mst, i), checkedAt));
  return { rows, mock: true };
}
