// Draws the app icons from the pawn in src/lib/ui/Pawn.svelte: `npm run icons`.
import { chromium } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';

const source = await readFile('src/lib/ui/Pawn.svelte', 'utf8');
const [square, pawn] = [...source.matchAll(/\sd="([^"]+)"/g)].map((match) => match[1]);

/** The logo's tile, with a pawn that takes up this much of its height. */
function tile(share, radius) {
  const scale = (32 * share) / 28;
  const move = `translate(${(16 - 12 * scale).toFixed(3)} ${(16 - 14 * scale).toFixed(3)})`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="${radius}" fill="#ffd02b"/><g transform="${move} scale(${scale.toFixed(4)})"><path fill="#ff7a1a" d="${square}"/><path fill="#1b1033" d="${pawn}"/></g></svg>\n`;
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
const page = await browser.newPage();
async function png(name, size, svg) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
  await page.screenshot({ path: `public/${name}.png`, omitBackground: true });
}
await writeFile('public/icon.svg', tile(0.74, 7));
await png('icon-192', 192, tile(0.74, 7));
await png('icon-512', 512, tile(0.74, 7));
// Phones cut these to their own shape, so the colour goes to the edges.
await png('apple-touch-icon', 180, tile(0.7, 0));
await png('icon-maskable', 512, tile(0.6, 0));
await browser.close();
