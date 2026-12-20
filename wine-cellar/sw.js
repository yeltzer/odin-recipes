// Offline support.
// - App shell (same-origin files): network-first, so updates show up on the
//   next load, falling back to the cache offline or on a very slow network.
// - Google Fonts: cache-first in a separate runtime cache.
// - Everything else (the Anthropic API, the SDK and OCR engine on CDNs, POSTs,
//   range requests) goes straight to the network untouched.
// Bump VERSION whenever SHELL changes. Only caches with our own prefix are
// ever deleted: on a shared origin (e.g. GitHub Pages) other apps' caches live
// next to ours.
const VERSION = 'v4';
const PREFIX = 'cellarbook-';
const SHELL_CACHE = `${PREFIX}shell-${VERSION}`;
const RUNTIME_CACHE = `${PREFIX}runtime-${VERSION}`;
const SHELL = [
  './', './index.html', './css/styles.css', './manifest.webmanifest',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/db.js', './js/windows.js', './js/label.js', './js/charts.js', './js/csv.js', './js/sample.js',
  './js/sanitize.js', './js/racks.js', './js/ics.js', './js/valuehistory.js', './js/lookup.js', './css/racks.css', './css/features.css',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const NAV_TIMEOUT_MS = 4000;
const RUNTIME_MAX_ENTRIES = 30;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // cache: 'reload' skips the HTTP cache so a new version never installs stale files.
    await cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, RUNTIME_CACHE]);
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && !keep.has(k)).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
});

function timeout(ms) {
  return new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));
}

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map((k) => cache.delete(k)));
}

async function networkFirst(event) {
  const req = event.request;
  const isNav = req.mode === 'navigate';
  const cache = await caches.open(SHELL_CACHE);
  const network = (async () => {
    const preload = isNav ? await event.preloadResponse : undefined;
    const res = preload || (await fetch(req));
    // Only cache complete, same-origin, successful responses (no opaque,
    // redirected or partial ones).
    if (res.status === 200 && res.type === 'basic' && !res.redirected) {
      const saved = cache.put(req, res.clone()).catch(() => {});
      try { event.waitUntil(saved); } catch { /* event already finished */ }
    }
    return res;
  })();
  // Keep the worker alive until the network answers, even if the cache won the race.
  event.waitUntil(network.then(() => {}, () => {}));
  try {
    // A hanging network on a navigation shouldn't keep the app from opening.
    return await (isNav ? Promise.race([network, timeout(NAV_TIMEOUT_MS)]) : network);
  } catch {
    const cached = await cache.match(req, { ignoreSearch: isNav })
      || (isNav ? await cache.match('./index.html') || await cache.match('./') : undefined);
    if (cached) return cached;
    if (isNav) return network.catch(() => offlinePage());
    return Response.error();
  }
}

async function cacheFirst(event) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const res = await fetch(event.request);
  // Fonts CSS is requested without CORS (opaque, status 0): its size can't be
  // checked, so only store CORS/basic successes.
  if (res.ok && (res.type === 'cors' || res.type === 'basic')) {
    event.waitUntil(cache.put(event.request, res.clone()).then(() => trimCache(RUNTIME_CACHE, RUNTIME_MAX_ENTRIES)).catch(() => {}));
  }
  return res;
}

function offlinePage() {
  return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Offline</title>'
    + '<p style="font-family:system-ui;padding:2rem">Cellarbook is offline and hasn’t been cached yet. Connect once to install it.</p>', {
    status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (url.origin === self.location.origin) {
    // Stay inside our scope; leave sibling apps on a shared origin alone.
    if (!url.href.startsWith(self.registration.scope)) return;
    e.respondWith(networkFirst(e));
  } else if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(cacheFirst(e).catch(() => Response.error()));
  }
  // Anything else: not intercepted (Anthropic API, esm.sh, jsDelivr, ...).
});
