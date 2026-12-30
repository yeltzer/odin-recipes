'use strict';
// "Do I have this?": a label or a typed name against the cellar and history, changing nothing.
// The on-device reader is a stub returning window.__LINES; api.anthropic.com is mocked.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => { await h.setup(); png = await h.makeLabelPng('RIDGE\nMONTE BELLO\n2019'); });
after(h.teardown);

const PADDLE = `export const paddleSupported = () => true; export const stopPaddle = () => {};
export async function paddleRead() { globalThis.__READS = (globalThis.__READS || 0) + 1; return { lines: globalThis.__LINES.map((text) => ({ text, conf: 0.99, height: 40 })) }; }`;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
const LABEL = { producer: 'Ridge', wine_name: 'Monte Bello', vintage: 2018, wine_type: 'Red', varietal: 'Cabernet Sauvignon', appellation: 'Santa Cruz Mountains',
  region: 'California', country: 'USA', size_ml: 750, drink_from_year: 2028, drink_by_year: 2045, window_notes: '', estimated_value_usd: 250, confidence: 'high' };
const mocks = (calls = []) => async (ctx) => {
  await ctx.route('**/js/paddle.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: PADDLE }));
  await ctx.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    calls.push(1);
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({
      id: 'm', type: 'message', role: 'assistant', model: 'm', stop_reason: 'end_turn', stop_sequence: null,
      usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify(LABEL) }],
    }) });
  });
};
const W = (id, producer, name, vintage, quantity = 2, more = {}) => ({ id, producer, name, vintage, quantity, type: 'Red', sizeMl: 750, ...more });
const CELLAR = [
  W('mb18', 'Ridge', 'Monte Bello', 2018), W('mb19', 'Ridge', 'Monte Bello', 2019, 3, { location: 'Rack A', bin: 'Row 2' }),
  W('mb19m', 'Ridge', 'Monte Bello', 2019, 1, { sizeMl: 1500 }),
  W('opus', 'Opus One', '', 2017, 0),
];
const HISTORY = [
  { id: 'c1', wineId: 'opus', date: '2024-02-03', qty: 1, reason: 'drank', rating: 4, notes: 'Needs <b>air</b>', occasion: '', wineLabel: 'Opus One 2017', type: 'Red', price: null },
  { id: 'c2', wineId: 'opus', date: '2025-06-01', qty: 1, reason: 'drank', rating: null, notes: '', occasion: '', wineLabel: 'Opus One 2017', type: 'Red', price: null },
];
async function open(page) {
  await h.openApp(page);
  await page.evaluate(async ([ws, cs]) => { const { db } = await import('./js/db.js'); await db.putMany('wines', ws); await db.putMany('consumed', cs); }, [CELLAR, HISTORY]);
  await page.reload();
  await h.waitBooted(page);
  await h.nav(page, 'add');
}
const dlg = (page) => page.locator('#dlg-have');
const start = async (page) => { await page.getByRole('button', { name: 'Do I have this?' }).click(); await dlg(page).waitFor({ state: 'visible' }); };
async function photo(page, lines) {
  await page.evaluate((l) => { globalThis.__LINES = l; }, lines);
  await page.locator('#have-library').setInputFiles(png);
}
const answer = async (page, code) => { await page.locator(`#have-status [data-answer="${code}"]`).waitFor(); return dlg(page).innerText(); };
const snapshot = async (page) => JSON.stringify([await h.dbAll(page, 'wines'), await h.dbAll(page, 'consumed')]);
const T = { timeout: 30000 };

test('a label in a shop: how many, where, sizes and other years; opens the wine; changes nothing', async () => {
  await h.withApp({ ...T, mobile: true, mocks: mocks() }, async ({ page, dialogs }) => {
    await open(page);
    const was = await snapshot(page);
    await start(page);
    await photo(page, ['RIDGE', 'MONTE BELLO', 'Santa Cruz Mountains', '2019']);
    const text = await answer(page, 'have');
    assert.match(text, /Yes, you have 4 bottles of this wine, in 2 sizes[\s\S]*2 bottles of other years/);
    assert.match(text, /3 in cellar · Rack A, Row 2/);
    assert.match(text, /Magnum \(1\.5 L\)/);
    assert.equal(await dlg(page).locator('[data-id=mb19] .badge').count(), 1);
    assert.equal(await dlg(page).evaluate((d) => d.scrollWidth <= d.clientWidth), true);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/have-yes.png` });
    await dlg(page).locator('[data-id=mb19]').click();
    assert.match(await page.locator('#dlg-wine-title').innerText(), /Monte Bello/);
    await page.locator('#dlg-wine [data-close]').click();
    await page.waitForFunction(() => document.activeElement?.id === 'have-open');
    assert.equal(await snapshot(page), was);
    assert.equal(await page.locator('#capture-preview img').count(), 0, 'the photo isn’t kept');
    assert.deepEqual(dialogs.log, []);
  });
});

test('finished wines show the last rating and note; another year and unreadable labels say so', async () => {
  await h.withApp({ ...T, mocks: mocks() }, async ({ page }) => {
    await open(page);
    await start(page);
    await photo(page, ['OPUS ONE', 'Napa Valley', '2017']);
    const text = await answer(page, 'finished');
    assert.match(text, /None left of the 2017[\s\S]*Last opened Jun 1, 2025[\s\S]*Needs <b>air<\/b>/);
    assert.equal(await dlg(page).locator('[data-id=opus] .stars-ro, [data-id=opus] [aria-label*="4"], [data-id=opus] .sr-only').count() > 0, true, 'its rating');
    await photo(page, ['OPUS ONE', 'Napa Valley', '2012']);
    assert.match(await answer(page, 'otherYear'), /Not the 2012/);
    await photo(page, ['Xq', 'zzv']);
    assert.match(await answer(page, 'unread'), /this isn’t a no/);
    assert.equal(await dlg(page).locator('[data-id]').count(), 0);
  });
});

test('by name, then on to adding it: the form, and the label read, are filled in', async () => {
  await h.withApp({ ...T, mocks: mocks() }, async ({ page }) => {
    await open(page);
    await start(page);
    const box = dlg(page).getByLabel('Or type its name');
    await box.fill('ridge monte bello 2020');
    assert.match(await answer(page, 'otherYear'), /Not the 2020, but you have 6 bottles/);
    await box.fill('duckhorn howell');
    await answer(page, 'none');
    await dlg(page).getByRole('button', { name: 'Add this wine' }).click();
    assert.equal(await page.locator('#ref-search-input').inputValue(), 'duckhorn howell');
    await page.locator('#ref-search-list [role=option]').first().waitFor();
    await page.locator('#ref-search-input').press('Escape');
    await start(page);
    assert.equal(await box.inputValue(), '');
    await photo(page, ['OPUS ONE', 'Napa Valley', '2012']);
    await answer(page, 'otherYear');
    await dlg(page).getByRole('button', { name: 'Add this wine' }).click();
    await page.waitForFunction(() => /Opus One/.test(document.querySelector('#add-form-host [name=producer]').value));
    assert.equal(await page.locator('#add-form-host [name=vintage]').inputValue(), '2012');
    assert.equal(await page.locator('#capture-preview img').count(), 1);
    assert.equal(await page.evaluate(() => globalThis.__READS), 1, 'not read a second time');
  });
});

test('Claude reads only once allowed before: otherwise this device does, without a question', async () => {
  const calls = [];
  await h.withApp({ ...T, mocks: mocks(calls) }, async ({ page }) => {
    await open(page);
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-dummy-key');
    await h.nav(page, 'add');
    await start(page);
    await photo(page, ['RIDGE', 'MONTE BELLO', 'Santa Cruz Mountains', '2019']);
    await answer(page, 'have');
    assert.equal(calls.length, 0);
    assert.equal(await page.locator('#dlg-consent').isVisible(), false);
    await page.evaluate(async () => { const { db } = await import('./js/db.js'); await db.setSetting('claudeConsent', `1|${new Date().toISOString()}`); });
    await page.reload();
    await h.waitBooted(page);
    await start(page);
    await photo(page, []);
    assert.match(await answer(page, 'have'), /Label read as: Ridge.* 2018/);
    assert.equal(calls.length, 1);
    await dlg(page).getByRole('button', { name: 'Add this wine' }).click();
    await page.waitForFunction(() => document.querySelector('#add-form-host [name=value]').value === '250');
    assert.equal(calls.length, 1, 'not paid for twice');
  });
});
