// Copies the Stockfish browser build out of node_modules so the app can serve it.
import { copyFile, mkdir } from 'node:fs/promises';

const from = new URL('../node_modules/stockfish/', import.meta.url);
const to = new URL('../public/engine/', import.meta.url);
const files = [
  ['bin/stockfish-19-lite-single.js', 'stockfish-19-lite-single.js'],
  ['bin/stockfish-19-lite-single.wasm', 'stockfish-19-lite-single.wasm'],
];

await mkdir(to, { recursive: true });
await Promise.all(files.map(([src, dest]) => copyFile(new URL(src, from), new URL(dest, to))));
