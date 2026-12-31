// Offline support.
// - App shell (same-origin files): network-first, so updates show up on the
//   next load, falling back to the cache offline or on a very slow network.
// - Vendored libraries (vendor/: the OCR engine and the Anthropic SDK): cache-first
//   in their own cache, filled the first time they're used. Their paths carry
//   their version, so a cached copy never goes stale, and the cache survives
//   VERSION bumps (the label reader's engine is ~11 MB, 3 MB compressed).
// - The label reader's models (~16 MB, from jsDelivr): not handled here. js/paddle.js
//   downloads them on the first scan, checks them and keeps them in MODEL_CACHE,
//   which updates leave alone.
// - The reference table (data/winedb/winedb.json, ~0.5–1.5 MB): not precached,
//   since it's only needed once a wine is scanned or typed. The first use
//   caches it in its own cache; later uses get the cached copy at once while
//   a fresh copy is fetched in the background for next time. The cache name
//   carries no VERSION, so app updates keep it; change DATA_CACHE's number
//   only to throw it away.
// - Everything else (the Anthropic API, the OCR models and language data on jsDelivr, POSTs,
//   range requests) goes straight to the network untouched.
// The fonts are self-hosted (fonts/) and part of the shell.
// Bump VERSION whenever SHELL changes; bump VENDOR_CACHE's number if a vendored
// file changes without its path changing. Only caches with our own prefix are
// ever deleted: on a shared origin (e.g. GitHub Pages) other apps' caches live
// next to ours. js/db.js eraseEverything() deletes every cache but the shell.
const VERSION = 'v32';
const PREFIX = 'cellarbook-';
const SHELL_CACHE = `${PREFIX}shell-${VERSION}`;
const VENDOR_CACHE = `${PREFIX}vendor-1`;
const DATA_CACHE = `${PREFIX}data-1`;
const MODEL_CACHE = `${PREFIX}ocr-models-1`; // js/paddle.js
const WINEDB_PATH = new URL('./data/winedb/winedb.json', self.location.href).pathname;
const SHELL = [
  './', './index.html', './privacy.html', './css/styles.css', './css/fonts.css', './css/legal.css', './manifest.webmanifest',
  './fonts/archivo-latin.woff2', './fonts/archivo-latin-ext.woff2', './fonts/archivo-vietnamese.woff2',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png',
  './js/app.js', './js/db.js', './js/windows.js', './js/label.js', './js/labeltext.js', './js/paddle.js', './js/paddle-core.js', './js/paddle-worker.js', './js/charts.js', './js/csv.js', './js/sample.js',
  './js/sanitize.js', './js/estimates.js', './js/winedb.js', './js/refsearch.js', './js/racks.js', './js/ics.js', './js/valuehistory.js', './js/lookup.js', './js/backup.js', './js/cellarmatch.js', './js/cellarsearch.js', './js/suggest.js', './js/picks.js', './js/history.js', './js/sheets.js', './js/sizes.js', './js/placement.js', './js/shopprices.js', './js/carriers.js', './js/pricelookup.js', './js/pricehistory.js', './js/legal.js', './css/racks.css', './css/features.css',
];
// Vendored files we may cache; anything else under vendor/ is left out (and
// pruned from the vendor cache when a new version activates).
const VENDOR = [
  './vendor/onnxruntime-web-1.18.0/ort.wasm-core.min.js',
  './vendor/onnxruntime-web-1.18.0/ort-wasm-simd.wasm',
  './vendor/tesseract.js-5.1.1/tesseract.min.js',
  './vendor/tesseract.js-5.1.1/worker.min.js',
  './vendor/tesseract.js-core-5.1.1/tesseract-core-lstm.wasm.js',
  './vendor/tesseract.js-core-5.1.1/tesseract-core-simd-lstm.wasm.js',
  './vendor/anthropic-sdk-1.23.0/sdk.bundle.mjs',
  './vendor/anthropic-sdk-1.23.0/json-schema.bundle.mjs',
];
const VENDOR_URLS = new Set(VENDOR.map((u) => new URL(u, self.location.href).href));
const NAV_TIMEOUT_MS = 4000;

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
    const keep = new Set([SHELL_CACHE, VENDOR_CACHE, DATA_CACHE, MODEL_CACHE]);
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith(PREFIX) && !keep.has(k)).map((k) => caches.delete(k)));
    const vendor = await caches.open(VENDOR_CACHE);
    await Promise.all((await vendor.keys()).filter((r) => !VENDOR_URLS.has(r.url)).map((r) => vendor.delete(r)));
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
  const cache = await caches.open(VENDOR_CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const res = await fetch(event.request);
  if (res.status === 200 && res.type === 'basic' && !res.redirected) {
    event.waitUntil(cache.put(event.request, res.clone()).catch(() => {}));
  }
  return res;
}

/** Cached copy straight away (refreshed in the background), else the network. */
async function cacheFirstRevalidate(event, name) {
  const cache = await caches.open(name);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  const network = fetch(event.request).then((res) => {
    if (res.status === 200 && res.type === 'basic' && !res.redirected) {
      const saved = cache.put(event.request, res.clone()).catch(() => {});
      try { event.waitUntil(saved); } catch { /* event already finished */ }
    }
    return res;
  });
  if (cached) {
    event.waitUntil(network.then(() => {}, () => {}));
    return cached;
  }
  return network;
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
    if (VENDOR_URLS.has(url.origin + url.pathname)) e.respondWith(cacheFirst(e).catch(() => Response.error()));
    else if (url.pathname === WINEDB_PATH) e.respondWith(cacheFirstRevalidate(e, DATA_CACHE).catch(() => Response.error()));
    else e.respondWith(networkFirst(e));
  }
  // Anything else: not intercepted (Anthropic API, OCR models and language data on jsDelivr, ...).
});
