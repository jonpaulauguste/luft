// Fails the build if the JavaScript needed to open the app grows past its budget.
import { readdir, readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 150;
const assets = new URL('../dist/assets/', import.meta.url);
const scripts = (await readdir(assets)).filter((name) => name.endsWith('.js'));
const sizes = await Promise.all(
  scripts.map(async (name) => gzipSync(await readFile(new URL(name, assets))).length),
);
const total = sizes.reduce((sum, size) => sum + size, 0) / 1024;
console.log(`JavaScript: ${total.toFixed(1)} KB compressed, limit ${LIMIT_KB} KB`);
if (scripts.length === 0 || total > LIMIT_KB) process.exit(1);
