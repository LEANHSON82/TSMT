// Read/write the local GDT token file.

import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const TOKEN_RE = /^[\w-]+\.[\w-]+\.[\w-]+$/;

export function tokenFile() {
  return process.env.GDT_TOKEN_FILE
    ? resolve(process.env.GDT_TOKEN_FILE)
    : join(process.cwd(), '.data', 'gdt-token');
}

export function readStoredToken() {
  try {
    const token = readFileSync(tokenFile(), 'utf8').trim();
    return TOKEN_RE.test(token) ? token : '';
  } catch {
    return '';
  }
}

export function writeStoredToken(token) {
  const value = String(token ?? '').trim();
  if (!TOKEN_RE.test(value)) return false;
  const file = tokenFile();
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(tmp, `${value}\n`, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}
