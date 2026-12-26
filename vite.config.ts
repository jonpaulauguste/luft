import { readFileSync } from 'node:fs';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { chessComRelay } from './server/chesscom-relay.ts';

const { VITE_SUPABASE_URL } = loadEnv('production', import.meta.dirname);

/** Where `scripts/copy-engine.mjs` puts the engine. */
const engine = JSON.parse(
  readFileSync(new URL('node_modules/stockfish/package.json', import.meta.url), 'utf8'),
) as { version: string };

const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  `connect-src 'self' ${VITE_SUPABASE_URL}`,
  "style-src 'self'",
  // The hash allows only `color-scheme:light only`, which chessground puts on its board drawings.
  "style-src-attr 'unsafe-hashes' 'sha256-SyXRxMCl6H7Kgy9uTmu1UZqVBsRmMBF4sHRiTO3FQc0='",
  "img-src 'self' data:",
  "font-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Vite's dev server needs inline scripts, so the policy applies to built pages only. */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'luft:csp',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig({
  base: './',
  plugins: [svelte(), contentSecurityPolicy(), chessComRelay()],
  define: { __ENGINE_VERSION__: JSON.stringify(engine.version) },
  build: { target: 'es2023', assetsInlineLimit: 0 },
  preview: {
    headers: {
      // Browsers ignore frame-ancestors in a meta tag, so it's set here as well.
      'content-security-policy': `${CSP}; frame-ancestors 'none'`,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'cross-origin-opener-policy': 'same-origin',
    },
  },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
