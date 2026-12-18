// Fetch and store a GDT portal token in .data/gdt-token and .env.local.

import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { loginHoadondientu } from '../lib/gdt-login.js';
import { tokenFile, writeStoredToken } from '../lib/gdt-token-store.js';

const FILE = new URL('../.env.local', import.meta.url);
const JWT_RE = /^[\w-]+\.[\w-]+\.[\w-]+$/;

const content = existsSync(FILE) ? readFileSync(FILE, 'utf8') : '';
const current = Object.fromEntries(
  content
    .split('\n')
    .filter((line) => line.trim() && !line.trim().startsWith('#') && line.includes('='))
    .map((line) => {
      const i = line.indexOf('=');
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }),
);

let token = '';
const username = process.env.GDT_USERNAME || current.GDT_USERNAME;
const password = process.env.GDT_PASSWORD || current.GDT_PASSWORD;
if (username && password) {
  try {
    const result = await loginHoadondientu({ username, password });
    token = result.token;
    console.log(`Logged in and got a new token (${result.attempts} attempts).`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
} else {
  process.stdout.write('No GDT_USERNAME/GDT_PASSWORD; paste token and press Enter (hidden): ');
  const rl = createInterface({
    input: process.stdin,
    output: new Writable({ write: (_c, _e, done) => done() }),
    terminal: Boolean(process.stdin.isTTY),
  });
  const answer = await new Promise((done) => rl.question('', done));
  rl.close();
  console.log();
  token = answer.trim().replace(/^Bearer\s+/i, '');
}

if (!JWT_RE.test(token)) {
  console.error('Invalid token. Try again.');
  process.exit(1);
}
if (!writeStoredToken(token)) {
  console.error(`Could not write token file (${tokenFile()}).`);
  process.exit(1);
}
const keep = content
  .split('\n')
  .filter((line) => !/^(GDT_TOKEN|TAX_SOURCE)=/.test(line))
  .join('\n')
  .trimEnd();
writeFileSync(FILE, `${keep}${keep ? '\n' : ''}TAX_SOURCE=gdt\nGDT_TOKEN=${token}\n`.trimStart(), {
  mode: 0o600,
});
chmodSync(FILE, 0o600);
console.log(`Saved token to ${tokenFile()} and .env.local`);
