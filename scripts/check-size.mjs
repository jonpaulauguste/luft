// Fails the build if the JavaScript needed to open the app grows past its budget.
import { readdir, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 150;
const dist = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', dist), 'utf8');
const atStart = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const all = (await readdir(new URL('assets/', dist)))
  .filter((name) => name.endsWith('.js'))
  .map((name) => `assets/${name}`);

async function kilobytes(names) {
  const files = await Promise.all(names.map((name) => readFile(new URL(name, dist))));
  return files.reduce((sum, file) => sum + gzipSync(file).length, 0) / 1024;
}
const start = await kilobytes(atStart);
const later = await kilobytes(all.filter((name) => !atStart.includes(name)));
console.log(
  `JavaScript: ${start.toFixed(1)} KB compressed at startup, limit ${LIMIT_KB} KB. ` +
    `${later.toFixed(1)} KB more when needed.`,
);
if (atStart.length === 0 || start > LIMIT_KB) process.exit(1);
