// Opens Luft from this device, so it starts at once and works offline. Only Luft's own files are kept
// here: games come from chess.com's relay and syncing goes elsewhere, and neither is touched.
const CACHE = 'luft-1';
const SCOPE = new URL(self.registration.scope).pathname;
/** Named after their contents or version, so a copy is never out of date. */
const FIXED = /^(assets|engine)\//;
/** The same name can get new contents. The copy is used, and replaced for next time. */
const DATA = /^(book\.json|masters\/|theory\/|icon|apple-touch-icon|manifest)/;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  const tidy = async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
    // The page that brought us here loaded before we could keep it.
    const html = await (await fetchAndKeep(SCOPE)).text();
    const files = html.match(/assets\/[\w.-]+/g) ?? [];
    await Promise.all(files.map((name) => fetchAndKeep(SCOPE + name)));
  };
  event.waitUntil(tidy().catch(() => undefined));
});

/** Servers add `Vary: Origin`, which would hide a copy from the page's own scripts. */
const kept = (request) => caches.match(request, { ignoreVary: true });
const usable = (response) => response.ok && response.type === 'basic';

async function fetchAndKeep(request, key = request) {
  const response = await fetch(request);
  if (usable(response)) {
    const cache = await caches.open(CACHE);
    await cache.put(key, response.clone());
  }
  return response;
}

/** Drops files that only an older version of Luft used. */
async function dropUnused(html) {
  const cache = await caches.open(CACHE);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname.slice(SCOPE.length);
    if (/^assets\/.*\.(js|css)$/.test(path) && !html.includes(path)) {
      await cache.delete(request);
    }
  }
}

/** Always the newest page if there's a connection, so an update is never held back. */
async function page(event) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(event.request);
    if (usable(response)) {
      const copy = response.clone();
      const keep = async () => {
        const [before, html] = [await (await cache.match(SCOPE))?.text(), await copy.text()];
        if (before === html) return;
        await cache.put(SCOPE, new Response(html, { headers: copy.headers }));
        await dropUnused(html);
      };
      event.waitUntil(keep());
    }
    return response;
  } catch (error) {
    const copy = await kept(SCOPE);
    if (copy) return copy;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  const path = url.pathname.slice(SCOPE.length);
  if (request.mode === 'navigate' && (path === '' || path === 'index.html')) {
    event.respondWith(page(event));
  } else if (FIXED.test(path)) {
    event.respondWith(kept(request).then((copy) => copy ?? fetchAndKeep(request)));
  } else if (DATA.test(path)) {
    const fresh = fetchAndKeep(request);
    // Without a connection the copy will do.
    event.waitUntil(fresh.catch(() => undefined));
    event.respondWith(kept(request).then((copy) => copy ?? fresh));
  }
});
