'use strict';
// Privacy and third-party code: self-hosted fonts and libraries, the privacy policy
// page (also offline), and eraseEverything() in a real browser.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

test('the app loads its font and libraries from its own origin only', async () => {
  await h.withApp(async ({ page, external }) => {
    const requests = [];
    page.on('request', (r) => requests.push(r.url()));
    await h.openApp(page);
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family));
    assert.ok(fonts.includes('Archivo'), `Archivo loaded (${fonts})`);
    assert.ok(requests.some((u) => u.endsWith('/fonts/archivo-latin.woff2')), 'font served locally');
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    assert.match(csp, /font-src 'self';/);
    assert.match(csp, /script-src 'self' 'wasm-unsafe-eval';/);
    assert.doesNotMatch(csp, /googleapis|gstatic|esm\.sh/);
    // The vendored SDK bundle loads under the CSP.
    const sdk = await page.evaluate(async () => {
      const { CLAUDE_SDK_URL } = await import('./js/label.js');
      const m = await import(CLAUDE_SDK_URL);
      return { url: CLAUDE_SDK_URL, ok: typeof m.default === 'function' };
    });
    assert.ok(sdk.ok, 'SDK default export is the client class');
    assert.equal(new URL(sdk.url).origin, new URL(h.baseUrl).origin);
    assert.deepEqual(external, []);
  });
});

test('privacy policy renders, follows the app theme and links back', async () => {
  await h.withApp({ colorScheme: 'light' }, async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-theme', 'dark');
    await page.goto(`${h.baseUrl}/privacy.html`);
    await page.locator('h1', { hasText: 'Privacy policy' }).waitFor();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    for (const id of ['who', 'on-device', 'claude', 'lookup', 'ocr', 'network', 'retention', 'children']) {
      assert.equal(await page.locator(`h2#${id}`).count(), 1, `section ${id}`);
    }
    assert.match(await page.locator('.placeholder').innerText(), /\[CONTACT EMAIL\]/);
    assert.equal(await page.locator('a[href="https://www.anthropic.com/legal/privacy"]').count(), 1);
    await page.getByRole('link', { name: 'Back to the app' }).click();
    await page.waitForFunction(() => !document.getElementById('view-settings')?.hidden);
  });
});

test('privacy policy opens offline once the app has been installed', async () => {
  await h.withApp({
    serviceWorkers: 'allow',
    allowConsoleErrors: [/ERR_INTERNET_DISCONNECTED|Failed to load resource/],
  }, async ({ page, ctx }) => {
    await h.openApp(page);
    const cached = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50));
      const shell = (await caches.keys()).find((k) => k.startsWith('cellarbook-shell'));
      const keys = (await (await caches.open(shell)).keys()).map((r) => new URL(r.url).pathname);
      return keys;
    });
    for (const f of ['/privacy.html', '/css/legal.css', '/css/fonts.css', '/fonts/archivo-latin.woff2', '/js/legal.js']) {
      assert.ok(cached.includes(f), `${f} precached`);
    }
    await ctx.setOffline(true);
    await page.goto(`${h.baseUrl}/privacy.html`);
    await page.locator('h1', { hasText: 'Privacy policy' }).waitFor();
    const font = await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.family === 'Archivo' && f.status === 'loaded'); });
    assert.ok(font, 'font available offline');
    await ctx.setOffline(false);
  });
});

test('eraseEverything removes settings, the OCR cache, app caches and storage keys, and keeps the app shell', async () => {
  await h.withApp({ shortForm: true, serviceWorkers: 'allow' }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-secret');
    const report = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50));
      // What tesseract.js (idb-keyval) leaves behind after a first OCR run.
      await new Promise((resolve, reject) => {
        const r = indexedDB.open('keyval-store');
        r.onupgradeneeded = () => r.result.createObjectStore('keyval');
        r.onsuccess = () => {
          const t = r.result.transaction('keyval', 'readwrite');
          t.objectStore('keyval').put(new Uint8Array(8), './eng.traineddata');
          t.objectStore('keyval').put(new Uint8Array(8), './fra.traineddata');
          t.oncomplete = () => { r.result.close(); resolve(); };
          t.onerror = () => reject(t.error);
        };
        r.onerror = () => reject(r.error);
      });
      await (await caches.open('cellarbook-vendor-1')).put('vendor/x.js', new Response('x'));
      await (await caches.open('cellarbook-ocr-models-1')).put('https://cdn.jsdelivr.net/npm/model.onnx', new Response('x'));
      await (await caches.open('other-app-cache')).put('x', new Response('x'));
      localStorage.setItem('cellarbook.ocrReady', 'eng');
      localStorage.setItem('other-app', 'keep');
      const { eraseEverything } = await import('./js/db.js');
      return eraseEverything();
    });
    assert.deepEqual(report.stores, ['wines', 'consumed', 'settings']);
    assert.deepEqual(report.ocrCache, { entries: 2, database: 'deleted' });
    assert.ok(report.caches.includes('cellarbook-vendor-1'));
    assert.ok(report.caches.includes('cellarbook-ocr-models-1'), 'the label reader’s models');
    assert.deepEqual(report.storageKeys, ['cellarbook.ocrReady']);

    assert.deepEqual(await h.dbAll(page, 'wines'), []);
    assert.deepEqual(await h.dbAll(page, 'consumed'), []);
    assert.deepEqual(await h.dbAll(page, 'settings'), [], 'API key and every other setting removed');
    const after = await page.evaluate(async () => ({
      dbs: (await indexedDB.databases()).map((d) => d.name),
      caches: await caches.keys(),
      other: localStorage.getItem('other-app'),
    }));
    assert.ok(!after.dbs.includes('keyval-store'), 'OCR cache database deleted');
    assert.ok(after.caches.some((k) => k.startsWith('cellarbook-shell-')), 'app shell kept');
    assert.ok(after.caches.includes('other-app-cache'), 'other apps’ caches kept');
    assert.equal(after.other, 'keep');

    // After a reload the app starts empty, with default settings.
    await h.openApp(page, 'dashboard');
    await page.reload();
    await h.waitBooted(page);
    assert.ok(await page.locator('#empty-sample').isVisible());
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-key').inputValue(), '');
  });
});
