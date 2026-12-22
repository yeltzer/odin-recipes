'use strict';
// Taking a bottle out by photographing it. The on-device reader is a stub returning
// window.__LINES (optionally after window.__GATE), and api.anthropic.com is mocked.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => { await h.setup(); png = await h.makeLabelPng('RIDGE\nMONTE BELLO\n2019'); });
after(h.teardown);

const PADDLE_STUB = `export const paddleSupported = () => true;
export const stopPaddle = () => {};
export async function paddleRead(img, onProgress) {
  globalThis.__READS = (globalThis.__READS || 0) + 1;
  const lines = globalThis.__LINES;
  onProgress(0.5, 'recognizing');
  if (globalThis.__GATE) await globalThis.__GATE;
  return { lines: lines.map((text) => ({ text, conf: 0.99, height: 40 })) };
}`;
const stub = (ctx) => ctx.route('**/js/paddle.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: PADDLE_STUB }));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const claude = (calls, label) => async (ctx) => {
  await stub(ctx);
  await ctx.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    calls.push(1);
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({
      id: 'm', type: 'message', role: 'assistant', model: 'm', stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(label) }],
    }) });
  });
};
const W = (id, producer, name, vintage, quantity = 2, more = {}) => ({ id, producer, name, vintage, quantity, type: 'Red', sizeMl: 750, ...more });
const CELLAR = [
  W('mb18', 'Ridge', 'Monte Bello', 2018), W('mb19', 'Ridge', 'Monte Bello', 2019, 3, { location: 'Rack A' }),
  W('opus', 'Opus One', '', 2017), W('gone', 'Caymus Vineyards', 'Cabernet Sauvignon', 2019, 0),
];
async function open(page, wines = CELLAR, view = 'cellar') {
  await h.openApp(page);
  await page.evaluate(async (ws) => { const { db } = await import('./js/db.js'); await db.putMany('wines', ws); }, wines);
  await page.reload();
  await h.waitBooted(page);
  await h.nav(page, view);
}
const dlg = (page) => page.locator('#dlg-takeout');
const drink = (page) => page.locator('#dlg-drink');
const start = (page) => page.locator('.view:not([hidden]) [data-takeout]').click();
async function photo(page, lines) {
  if (lines) await page.evaluate((l) => { globalThis.__LINES = l; }, lines);
  await page.locator('#takeout-library').setInputFiles(png);
}
const says = (page, re) => page.locator('#takeout-status').filter({ hasText: re }).waitFor();
const qty = async (page, id) => (await h.dbAll(page, 'wines')).find((w) => w.id === id).quantity;
const MB19 = ['RIDGE', 'MONTE BELLO', 'Santa Cruz Mountains', '2019'];

test('a clear label opens the sheet for that bottle; logging takes it out, Undo puts it back', async () => {
  await h.withApp({ mobile: true, mocks: stub, timeout: 30000 }, async ({ page }) => {
    await open(page);
    await start(page);
    await photo(page, MB19);
    await drink(page).waitFor({ state: 'visible' });
    assert.equal(await dlg(page).isVisible(), false);
    assert.match(await page.locator('#drink-wine').innerText(), /Ridge Monte Bello 2019 \(3 in cellar\)/);
    assert.equal(await qty(page, 'mb19'), 3, 'nothing leaves before it is confirmed');
    await page.getByRole('button', { name: 'Log it' }).click();
    await h.waitToast(page, /Monte Bello.*2 left/);
    assert.equal(await qty(page, 'mb19'), 2);
    const [entry] = await h.dbAll(page, 'consumed');
    assert.equal(entry.wineId, 'mb19');
    assert.equal(JSON.stringify([entry, await h.dbAll(page, 'wines')]).includes('data:image'), false, 'the photo isn’t kept');
    await page.locator('#toast button').first().click();
    await h.waitToast(page, /Put back/);
    assert.equal(await qty(page, 'mb19'), 3);
    assert.equal((await h.dbAll(page, 'consumed')).length, 0);
  });
});

test('Cancel changes nothing, and focus returns to the button', async () => {
  await h.withApp({ mocks: stub, timeout: 30000 }, async ({ page }) => {
    await open(page);
    await start(page);
    await photo(page, MB19);
    await drink(page).waitFor({ state: 'visible' });
    await page.locator('#drink-cancel').click();
    await page.waitForFunction(() => document.activeElement?.matches('#view-cellar [data-takeout]'));
    assert.equal(await qty(page, 'mb19'), 3);
    await start(page);
    await page.mouse.click(5, 5);
    await dlg(page).waitFor({ state: 'hidden' });
  });
});

test('unsure: lists the vintages, or the one with another vintage, and the person picks', async () => {
  await h.withApp({ mocks: stub, timeout: 30000 }, async ({ page }) => {
    await open(page);
    await start(page);
    await photo(page, MB19.slice(0, 3));
    await says(page, /Which bottle/);
    assert.equal(await dlg(page).locator('[data-id]').count(), 2);
    await photo(page, ['OPUS ONE', 'Napa Valley', '2012']);
    const opus = dlg(page).locator('[data-id=opus]');
    await opus.waitFor();
    assert.match(await opus.innerText(), /2017[\s\S]*different vintage/i);
    assert.equal(await drink(page).isVisible(), false);
    await opus.click();
    await drink(page).waitFor({ state: 'visible' });
    assert.match(await page.locator('#drink-wine').innerText(), /Opus One/);
  });
});

test('no match (finished bottles included) says so; Find it lands in the search box, from any view', async () => {
  await h.withApp({ mocks: stub, timeout: 30000 }, async ({ page }) => {
    await open(page, CELLAR, 'add');
    const find = async () => {
      await dlg(page).getByRole('button', { name: 'Find it in my cellar' }).click();
      await page.waitForFunction(() => document.activeElement?.id === 'f-search' && document.activeElement.offsetParent);
    };
    await start(page);
    await photo(page, ['CAYMUS', 'Cabernet Sauvignon', 'Napa Valley', '2019']);
    await says(page, /Couldn’t match/);
    assert.equal(await dlg(page).locator('[data-id]').count(), 0);
    await find();
    await page.evaluate(() => { location.hash = '#cellar/map'; });
    await page.waitForFunction(() => document.querySelector('#view-toggle-map').getAttribute('aria-current'));
    await start(page);
    await find();
    await start(page);
    await find();
  });
});

test('an empty cellar has nothing to take out', async () => {
  await h.withApp({ mocks: stub }, async ({ page }) => {
    await open(page, [CELLAR[3]]);
    await start(page);
    await h.waitToast(page, /nothing to take out/);
    assert.equal(await dlg(page).isVisible(), false);
  });
});

test('closing mid-read opens nothing later; a second photo wins', async () => {
  await h.withApp({ mocks: stub, timeout: 30000 }, async ({ page }) => {
    await open(page);
    const gate = () => page.evaluate(() => { globalThis.__GATE = new Promise((r) => { globalThis.__GO = r; }); });
    const release = () => page.evaluate(() => { const go = globalThis.__GO; globalThis.__GATE = null; go(); });
    const reads = (n) => page.waitForFunction((k) => globalThis.__READS === k, n);
    await gate();
    await start(page);
    await photo(page, MB19);
    await reads(1);
    await page.locator('#takeout-cancel').click();
    await release();
    await page.waitForTimeout(400);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    await gate();
    await start(page);
    await photo(page, MB19);
    await reads(2);
    await photo(page, ['OPUS ONE', 'Napa Valley', '2017']);
    await page.waitForTimeout(300);
    await release();
    await drink(page).waitFor({ state: 'visible' });
    assert.match(await page.locator('#drink-wine').innerText(), /Opus One/);
  });
});

test('an Add form in progress is left alone; with reading off, the photo is still read on this device', async () => {
  await h.withApp({ mocks: stub, timeout: 30000 }, async ({ page }) => {
    await open(page);
    await h.setSetting(page, '#s-reader', 'off');
    await h.nav(page, 'add');
    await page.locator('#add-form-host [name=producer]').fill('Half Typed');
    await start(page);
    await photo(page, MB19);
    await drink(page).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Log it' }).click();
    await h.waitToast(page, /2 left/);
    assert.equal(await page.locator('#add-form-host [name=producer]').inputValue(), 'Half Typed');
    assert.equal(await page.locator('#capture-preview img').count(), 0);
  });
});

test('with Claude: asks first; Cancel sends nothing, on-device and Send both work', async () => {
  const calls = [];
  const label = { producer: 'Ridge', wine_name: 'Monte Bello', vintage: 2018, wine_type: 'Red', varietal: 'Cabernet Sauvignon', appellation: 'Santa Cruz Mountains',
    region: 'California', country: 'USA', size_ml: 750, drink_from_year: 2028, drink_by_year: 2045, window_notes: '', estimated_value_usd: 250, confidence: 'high' };
  await h.withApp({ mocks: claude(calls, label), timeout: 30000 }, async ({ page }) => {
    await open(page);
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-dummy-key');
    await h.nav(page, 'cellar');
    const consent = page.locator('#dlg-consent');
    await start(page);
    await photo(page, MB19);
    await consent.getByRole('button', { name: 'Cancel' }).click();
    await says(page, /Label not read/);
    await photo(page);
    await consent.getByRole('button', { name: /on this device/ }).click();
    await drink(page).waitFor({ state: 'visible' });
    assert.match(await page.locator('#drink-wine').innerText(), /2019/);
    await page.locator('#drink-cancel').click();
    assert.equal(calls.length, 0);
    await start(page);
    await photo(page);
    await consent.getByRole('button', { name: 'Send to Anthropic' }).click();
    await drink(page).waitFor({ state: 'visible' });
    assert.match(await page.locator('#drink-wine').innerText(), /2018/, 'as Claude read it');
    assert.equal(calls.length, 1);
  });
});
