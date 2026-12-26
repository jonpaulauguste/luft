// Copies the Stockfish browser build out of node_modules so the app can serve it. The folder is named
// after the version, so browsers can keep the files for good.
import { copyFile, mkdir, readFile, rm } from 'node:fs/promises';

const from = new URL('../node_modules/stockfish/', import.meta.url);
const { version } = JSON.parse(await readFile(new URL('package.json', from), 'utf8'));
const to = new URL(`../public/engine/${version}/`, import.meta.url);
const files = ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm'];

await rm(new URL('../public/engine/', import.meta.url), { recursive: true, force: true });
await mkdir(to, { recursive: true });
await Promise.all(files.map((name) => copyFile(new URL(`bin/${name}`, from), new URL(name, to))));
