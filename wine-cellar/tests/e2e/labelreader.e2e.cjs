'use strict';
// The on-device label reader (js/paddle.js). Most tests replace that module with a stub that
// returns canned lines, so nothing is downloaded; the fallback tests run the real module
// against a CDN that fails or serves the wrong bytes. E2E_OCR=1 also runs the real engine
// with the real models (~16 MB from jsDelivr).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => {
  await h.setup();
  png = await h.makeLabelPng('CHÂTEAU MARGAUX\nMARGAUX\n2015');
});
after(h.teardown);

// window.__LINES = [[text, conf, height], …] is what the stub "reads"; 'crash' makes it fail.
const PADDLE_STUB = `export const paddleSupported = () => true;
export const stopPaddle = () => { globalThis.__STOPPED = (globalThis.__STOPPED || 0) + 1; };
export async function paddleRead(img, onProgress) {
  globalThis.__IMG = [img.width, img.height, img.data.length];
  onProgress(1, 'loading'); onProgress(0.5, 'recognizing');
  if (globalThis.__LINES === 'crash') throw new Error('out of memory');
  return { lines: globalThis.__LINES.map(([text, conf = 0.99, height = 40]) => ({ text, conf, height })) };
}`;
const stubPaddle = (ctx) => ctx.route('**/js/paddle.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: PADDLE_STUB }));
// Tesseract stand-in for the fallback: always reads window.__TESS.
const stubTesseract = (ctx) => ctx.route('**/vendor/tesseract.js-5.1.1/tesseract.min.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript',
  body: `globalThis.__TESS_LOADED = true; globalThis.Tesseract = { createWorker: async () => ({ setParameters: async () => {},
    recognize: async () => ({ data: { text: globalThis.__TESS || '', confidence: 80 } }), terminate: async () => {} }) };` }));

async function scan(page, lines, timeout = 30000) {
  if (lines !== undefined) await page.evaluate((l) => { globalThis.__LINES = l; }, lines);
  // The last scan's notice stays up while the new photo is resized: hide it, so it isn't taken for the result.
  await page.evaluate(() => document.querySelectorAll('#add-form-host p.notice').forEach((n) => { n.hidden = true; }));
  await page.locator('#photo-library').setInputFiles(png);
  await page.waitForFunction(() => document.getElementById('scan-progress').hidden
    && document.querySelector('#add-form-host p.notice:not([hidden])'), null, { timeout });
  return page.locator('#add-form-host p.notice').innerText();
}
const field = (page, n) => page.locator(`#add-form-host form [name=${n}]`).inputValue();

test('a clear reading with run-together words fills in the wine; Tesseract is never loaded', async () => {
  await h.withApp({ mobile: true, mocks: async (ctx) => { await stubPaddle(ctx); await stubTesseract(ctx); }, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const notice = await scan(page, [['CAYMUS', 1, 90], ['Special Selection'], ['CabernetSauvignon'], ['NAPAVALLEY'], ['2017']]);
    assert.match(notice, /Matched the label to Caymus Vineyards Special Selection Cabernet Sauvignon/);
    assert.equal(await field(page, 'producer'), 'Caymus Vineyards');
    assert.equal(await field(page, 'vintage'), '2017');
    assert.equal(await page.locator('#scan-text').isHidden(), true, 'nothing to double-check');
    const [w, hgt, len] = await page.evaluate(() => globalThis.__IMG);
    assert.ok(Math.max(w, hgt) <= 2048 && len === w * hgt * 4, 'photo size capped');
    assert.equal(await page.evaluate(() => globalThis.__TESS_LOADED), undefined);
  });
});

test('gibberish never reaches producer or name: it is shown as “Text we read”, with the other ways in', async () => {
  await h.withApp({ mobile: true, mocks: stubPaddle, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const notice = await scan(page, [['Qppsen <b>Wrtlk</b>', 0.92, 80], ['Xqv jjrt', 0.7], ['Zinfandel'], ['Lodi'], ['2019']]);
    assert.match(notice, /producer and name are left blank\. Find the wine by name above/);
    assert.match(notice, /Claude can read most labels/);
    assert.equal(await field(page, 'producer'), '');
    assert.equal(await field(page, 'name'), '');
    assert.equal(await field(page, 'vintage'), '2019', 'what was read reliably is kept');
    assert.equal(await field(page, 'appellation'), 'Lodi');
    const text = page.getByRole('region', { name: /Text we read/ });
    assert.match(await text.innerText(), /Qppsen <b>Wrtlk<\/b>/, 'as text, not HTML');
    assert.ok(await page.locator('#scan-help').getByRole('button', { name: 'Find it by name' }).isVisible());
    const o = await h.noHorizontalOverflow(page);
    assert.ok(o.sw <= o.iw, 'fits the phone');
    // The next scan clears it.
    await scan(page, [['OPUS ONE'], ['Napa Valley'], ['2019']]);
    assert.equal(await text.isHidden(), true);
    assert.equal(await field(page, 'producer'), 'Opus One');
  });
});

test('a clearly read wine that isn’t in the table keeps the label’s own words', async () => {
  await h.withApp({ mocks: stubPaddle, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const notice = await scan(page, [['HALBROOK', 0.99, 90], ['Old Quarry Block'], ['Zinfandel'], ['Lodi'], ['2019']]);
    assert.match(notice, /isn’t in the reference table/);
    assert.equal(await field(page, 'producer'), 'Halbrook');
    assert.equal(await field(page, 'name'), 'Old Quarry Block');
    assert.ok(await page.locator('#scan-text').isVisible());
  });
});

test('if the reader crashes, it is stopped and Tesseract takes over', async () => {
  await h.withApp({ mocks: async (ctx) => { await stubPaddle(ctx); await stubTesseract(ctx); }, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    await page.evaluate(() => { globalThis.__TESS = 'OPUS ONE\nNapa Valley\n2019'; });
    assert.match(await scan(page, 'crash'), /Matched the label to Opus One/);
    assert.ok(await page.evaluate(() => globalThis.__STOPPED) >= 1, 'freed before Tesseract starts');
  });
});

for (const [what, reply] of [['can’t be downloaded', { status: 503, body: '' }], ['are not the expected bytes', { status: 200, headers: { 'access-control-allow-origin': '*' }, body: Buffer.alloc(4973761, 7) }]]) {
  test(`if the models ${what}, nothing is cached and Tesseract takes over`, async () => {
    const asked = [];
    await h.withApp({
      mocks: async (ctx) => { await stubTesseract(ctx); await ctx.route('https://cdn.jsdelivr.net/**', (r) => { asked.push(r.request().url()); return r.fulfill(reply); }); },
      timeout: 30000, allowConsoleErrors: [/status of 503/, /CORS/, /ERR_FAILED/],
    }, async ({ page }) => {
      await h.openApp(page);
      await h.nav(page, 'add');
      await page.evaluate(() => { globalThis.__TESS = 'OPUS ONE\nNapa Valley\n2019'; });
      assert.match(await scan(page), /Matched the label to Opus One/);
      assert.equal(asked.length, 1, 'stops at the first bad file');
      assert.match(asked[0], /^https:\/\/cdn\.jsdelivr\.net\/npm\/@arcships\/light-ocr-model-ppocrv6-small@0\.3\.4\//);
      const cached = await page.evaluate(async () => (await (await caches.open('cellarbook-ocr-models-1')).keys()).length);
      assert.equal(cached, 0);
    });
  });
}

test('the real engine reads a label, works offline afterwards, and is erased', { skip: !process.env.E2E_OCR && 'set E2E_OCR=1 (downloads ~16 MB)' }, async () => {
  // E2E_OCR_DIR: a folder holding the package's bundle/ files, to test without the network.
  const dir = process.env.E2E_OCR_DIR;
  let hits = 0;
  await h.withApp({
    serviceWorkers: 'allow', timeout: 120000,
    mocks: (ctx) => ctx.route('https://cdn.jsdelivr.net/**', (r) => {
      hits++;
      if (!dir) return r.continue();
      return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, path: `${dir}/${r.request().url().split('/bundle/')[1]}` });
    }),
  }, async ({ page, ctx }) => {
    await h.openApp(page);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await h.openApp(page);
    await h.nav(page, 'add');
    assert.match(await scan(page, undefined, 120000), /Matched the label to Château Margaux/);
    assert.equal(hits, 3);
    // Offline, from a fresh page: engine and models come from the caches.
    await page.waitForTimeout(500);
    await ctx.setOffline(true);
    await h.openApp(page);
    await h.nav(page, 'add');
    assert.match(await scan(page, undefined, 120000), /Matched the label to Château Margaux/);
    assert.equal(hits, 3, 'nothing downloaded again');
    await ctx.setOffline(false);
    const report = await page.evaluate(async () => (await import('./js/db.js')).eraseEverything());
    assert.ok(report.caches.includes('cellarbook-ocr-models-1') && report.caches.includes('cellarbook-vendor-1'));
  });
});

const CAYMUS = [['CAYMUS', 1, 90], ['Special Selection'], ['CabernetSauvignon'], ['NAPAVALLEY'], ['2017']];
const OPUS = [['OPUS ONE', 1, 90], ['NAPA VALLEY'], ['RED WINE'], ['2019']];
const LOOSEN = [['Dr. Loosen', 1, 90], ['Wehlener Sonnenuhr'], ['Riesling Spätlese'], ['Mosel']];
const withStub = (fn) => h.withApp({ mobile: true, mocks: async (ctx) => { await stubPaddle(ctx); await stubTesseract(ctx); }, timeout: 30000 }, async ({ page }) => {
  await h.openApp(page);
  await h.nav(page, 'add');
  await fn(page);
});

test('scanning another bottle replaces the last wine\u2019s details', () => withStub(async (page) => {
  await scan(page, CAYMUS);
  assert.equal(await field(page, 'producer'), 'Caymus Vineyards');
  // A correction to what was scanned belongs to that wine; quantity and notes are the person's own.
  await page.locator('#add-form-host [name=vintage]').fill('2016');
  await page.locator('#add-form-host [name=quantity]').fill('3');
  await scan(page, OPUS);
  assert.equal(await field(page, 'producer'), 'Opus One');
  assert.doesNotMatch(await field(page, 'name'), /Special Selection/);
  assert.equal(await field(page, 'vintage'), '2019');
  assert.equal(await field(page, 'quantity'), '3', 'typed quantity kept');
  assert.match(await page.locator('#add-form-host .ref-chip').innerText(), /Opus One/);
  // No year on this one, and it is white: nothing of the last wine may linger.
  await scan(page, LOOSEN);
  assert.equal(await field(page, 'producer'), 'Dr. Loosen');
  assert.equal(await field(page, 'vintage'), '');
  assert.equal(await field(page, 'type'), 'White');
  assert.doesNotMatch(await field(page, 'region') + await field(page, 'appellation') + await field(page, 'country'), /Napa|USA/);
}));

test('a wine found by name is replaced by scanning a different bottle', () => withStub(async (page) => {
  await page.locator('#ref-search-input').fill('caymus special');
  await page.locator('#ref-search-list [role=option]').first().click();
  assert.equal(await field(page, 'producer'), 'Caymus Vineyards');
  await scan(page, OPUS);
  assert.equal(await field(page, 'producer'), 'Opus One');
}));

test('the same wine again keeps its details and takes the new year; an unreadable photo keeps them and says so', () => withStub(async (page) => {
  await scan(page, CAYMUS);
  await scan(page, [...CAYMUS.slice(0, 4), ['2018']]);
  assert.equal(await field(page, 'producer'), 'Caymus Vineyards');
  assert.equal(await field(page, 'vintage'), '2018');
  const notice = await scan(page, []);
  assert.equal(await field(page, 'producer'), 'Caymus Vineyards');
  assert.match(notice, /still from the last photo/);
}));

test('what was typed before any scan is kept', () => withStub(async (page) => {
  await page.locator('#add-form-host [name=vintage]').fill('2012');
  await scan(page, CAYMUS);
  assert.equal(await field(page, 'vintage'), '2012');
  await scan(page, OPUS);
  assert.equal(await field(page, 'producer'), 'Opus One');
  assert.equal(await field(page, 'vintage'), '2012');
}));

test('two photos in quick succession: the last one wins', () => withStub(async (page) => {
  await page.evaluate((l) => { globalThis.__LINES = l; }, CAYMUS);
  await page.locator('#photo-library').setInputFiles(png);
  await page.waitForFunction(() => !document.getElementById('scan-progress').hidden || document.querySelector('#add-form-host [name=producer]')?.value);
  await scan(page, OPUS);
  await page.waitForFunction(() => document.querySelector('#add-form-host [name=producer]')?.value === 'Opus One', null, { timeout: 15000 });
}));
