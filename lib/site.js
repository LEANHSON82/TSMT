// Site identity from environment.

export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || 'BeePro';
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(
  /\/$/,
  '',
);

export const BEEPRO = { name: 'BeePro' };
