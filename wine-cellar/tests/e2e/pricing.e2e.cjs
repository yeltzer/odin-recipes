'use strict';
// Market prices: shop listings (free, asked once, then automatic), the broad range and Claude's
// estimate as fallbacks, and Claude's paid web search on request. Shops, api.anthropic.com and the
// label reader are all stubbed: nothing here leaves the machine.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => { await h.setup(); png = await h.makeLabelPng('OPUS ONE\n2019'); });
after(h.teardown);

const PADDLE = `export const paddleSupported = () => true; export const stopPaddle = () => {};
export async function paddleRead() { return { lines: globalThis.__LINES.map((text) => ({ text, conf: 0.99, height: 40 })) }; }`;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-expose-headers': '*' };
const LABEL = { producer: 'Château Mock', wine_name: 'Grand Vin', vintage: 2015, wine_type: 'Red', varietal: 'Merlot', appellation: 'Pauillac', region: 'Bordeaux', country: 'France',
  size_ml: 750, drink_from_year: 2025, drink_by_year: 2045, window_notes: '', estimated_value_usd: 180, confidence: 'high' };

/**
 * `shop(q)` → listings [title, price, inStock=true] the first shops have, one each, or 'down'.
 * calls.shops: searches made (once per wine); calls.claude: scans and paid lookups.
 */
function mocks(calls, { shop = () => [], claude = () => [[100]], abroad = () => null } = {}) {
  Object.assign(calls, { shops: [], bodies: [], claude: [], abroad: [], homes: [], rates: 0 });
  return async (ctx) => {
    await ctx.route('**/js/paddle.js', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: PADDLE }));
    const { ABROAD, RATES_URL, SHOPS, MORE_SHOPS, WINERIES, WINERIES_ABROAD } = await import('../../js/shopprices.js');
    await ctx.route(RATES_URL, (r) => { calls.rates++; return r.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(Object.entries({ EUR: 0.8, GBP: 0.8, AUD: 1.6, CAD: 1.6 }).map(([quote, rate]) => ({ quote, rate }))) }); });
    // abroad(q) → [title, price in euros] at the first shop abroad, or null
    await ctx.route((u) => Object.hasOwn(ABROAD, u.host), (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const { q } = JSON.parse(req.postData()).variables;
      const first = new URL(req.url()).host === Object.keys(ABROAD)[0];
      if (first) calls.abroad.push(q);
      const it = first && abroad(q);
      const nodes = it ? [{ title: it[0], handle: 'vino', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: String(it[1]), currencyCode: 'EUR' } }] } }] : [];
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ data: { exact: { nodes }, any: { nodes: [] } } }) });
    });
    // Wineries abroad: Torbreck has its Gask, the others nothing.
    await ctx.route((u) => Object.values(WINERIES_ABROAD).some((l) => Object.hasOwn(l, u.host)), (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const { host } = new URL(req.url());
      calls.homes.push(host);
      const nodes = host === 'torbreck.com' ? [{ title: '2024 The Gask Shiraz', handle: 'gask', vendor: 'Torbreck', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: '80.0', currencyCode: 'AUD' } }] } }] : [];
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ data: { exact: { nodes }, any: { nodes: [] } } }) });
    });
    const { CARRIERS } = await import('../../js/carriers.js');
    const hosts = [...Object.keys(SHOPS), ...Object.keys(MORE_SHOPS), ...Object.keys(WINERIES), ...Object.values(CARRIERS).flatMap(Object.keys)];
    await ctx.route((u) => hosts.includes(u.host), async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const i = hosts.indexOf(new URL(req.url()).host);
      const { q } = JSON.parse(req.postData()).variables;
      if (!i) { calls.shops.push(q); calls.bodies.push(req.postData()); }
      const list = await shop(q);
      if (list === 'down') return route.abort();
      const nodes = list[i] ? [{ title: list[i][0], handle: 'wine', variants: { nodes: [{ title: 'Default Title', availableForSale: list[i][2] !== false, price: { amount: String(list[i][1]), currencyCode: 'USD' } }] } }] : [];
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ data: { exact: { nodes }, any: { nodes: [] } } }) }).catch(() => {});
    });
    await ctx.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const body = JSON.parse(req.postData());
      calls.claude.push(JSON.stringify(body));
      const send = (content, stop_reason) => route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({
        id: 'm', type: 'message', role: 'assistant', model: body.model, content, stop_reason, stop_sequence: null, usage: { input_tokens: 10000, output_tokens: 1000, server_tool_use: { web_search_requests: 1, web_fetch_requests: 0 } } }) }).catch(() => {});
      if (!body.tools?.some((t) => t.name === 'record_market_prices')) return send([{ type: 'text', text: JSON.stringify(LABEL) }], 'end_turn');
      const wine = JSON.parse(body.messages[0].content.match(/<wine>\n([\s\S]*)\n<\/wine>/)[1]);
      const url = (i) => `https://web${i}.example.com/wine`;
      const offers = claude(wine);
      return send([
        { type: 'server_tool_use', id: 's', name: 'web_search', input: { query: 'q' } },
        { type: 'web_search_tool_result', tool_use_id: 's', content: offers.map((_, i) => ({ type: 'web_search_result', url: url(i), title: `Shop ${i}`, page_age: null, encrypted_content: 'x' })) },
        { type: 'tool_use', id: 't', name: 'record_market_prices', input: { summary: 'ok', offers: offers.map(([price, o], i) => ({ url: url(i), seller: `Shop ${i}`, price, currency: 'USD', vintage: Number(wine.vintage) || 0, bottle_ml: wine.bottle_size_ml, ...o })) } },
      ], 'tool_use');
    });
  };
}
const OPUS = ['OPUS ONE', 'Napa Valley', '2019'];
const CAYMUS = ['CAYMUS', 'Special Selection', 'Cabernet Sauvignon', 'Napa Valley', '2017'];
const opusShop = (q) => (/^opus one 2019$/.test(q) ? [['Opus One 2019', 400], ['2019 Opus One [WS96]', 440], ['Opus One 2019 750ml', 420], ['Opus One 2019 1.5L', 900]] : []);
const form = (page) => page.locator('#add-form-host form');
const val = (page, n = 'value') => form(page).locator(`[name=${n}]`).inputValue();
const note = (page) => page.locator('#add-form-host .shop-note');
const ask = (page) => page.locator('#add-form-host [data-shop-ask]');
async function scan(page, lines = OPUS) {
  await page.evaluate((l) => { globalThis.__LINES = l; document.querySelectorAll('#add-form-host p.notice').forEach((n) => { n.hidden = true; }); }, lines);
  await page.locator('#photo-library').setInputFiles(png);
  await page.waitForFunction(() => document.getElementById('scan-progress').hidden && document.querySelector('#add-form-host p.notice:not([hidden])'), null, { timeout: 30000 });
  return page.locator('#add-form-host p.notice').innerText();
}
const setting = (page, key, value) => page.evaluate(async ([k, v]) => { const { db } = await import('./js/db.js'); await db.setSetting(k, v); }, [key, value]);
/** Store wines and settings, then start the app on them. */
async function start(page, wines = [], settings = {}) {
  await h.openApp(page);
  for (const [k, v] of Object.entries(settings)) await setting(page, k, v);
  await page.evaluate(async (list) => { const { db } = await import('./js/db.js'); if (list.length) await db.putMany('wines', list); }, wines.map((w) => ({ type: 'Red', sizeMl: 750, quantity: 1, vintage: 2018, createdAt: '2026-01-01T00:00:00.000Z', ...w })));
  await page.reload();
  await h.waitBooted(page);
}
const stored = async (page, id) => (await h.dbAll(page, 'wines')).find((w) => !id || w.id === id);
const open = async (page, id) => { await h.nav(page, 'cellar'); await page.locator(`#wine-list [data-open="${id}"]`).first().click(); return page.locator('#dlg-wine'); };
const useRef = (page, tier) => page.evaluate(async (t) => {
  const db = await (await import('./js/winedb.js')).loadWineDb();
  for (let i = 0; i < db.n; i++) if (db.entry(i).tier === t) { document.querySelector('#add-form-host form').useEntry(db.entry(i)); return; }
}, tier);
const save = async (page) => {
  await form(page).getByRole('button', { name: 'Add to cellar' }).click();
  await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
};
const T = { timeout: 30000 };

test('first scan: asks once, then fills the shops’ price; the next scan needs no question', async () => {
  const calls = {};
  await h.withApp({ ...T, mobile: true, mocks: mocks(calls, { shop: opusShop }) }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    assert.match(await scan(page), /Market price: typically .*US\$[\d,]+/);
    await ask(page).waitFor();
    assert.match(await ask(page).innerText(), /66 US wine shops[\s\S]*free[\s\S]*name and vintage[\s\S]*IP address/);
    assert.equal(calls.shops.length, 0, 'nothing sent before the answer');
    await ask(page).getByRole('button', { name: 'Check shop prices' }).click();
    await note(page).filter({ hasText: 'Middle of 3 shop prices, $400 to $440. Checked today' }).waitFor();
    assert.equal(await val(page), '420');
    assert.equal(await page.locator('#add-form-host .value-ref').isVisible(), false, 'the broad range gives way');
    assert.deepEqual(calls.shops, ['opus one 2019']);
    const o = await h.noHorizontalOverflow(page);
    assert.ok(o.sw <= o.iw);
    await save(page);
    const w = await stored(page);
    assert.deepEqual([w.value, w.valueSource, w.valueSources.length, w.valueCurrency], [420, 'shops', 3, 'USD']);
    await h.nav(page, 'add');
    await scan(page);
    await page.waitForFunction(() => document.querySelector('#add-form-host [name=value]').value === '420');
    assert.equal(await ask(page).count(), 0);
  });
});

test('“No thanks” is remembered; an unmatched scan claims nothing', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: opusShop }) }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    await scan(page);
    await ask(page).getByRole('button', { name: 'No thanks' }).click();
    await ask(page).waitFor({ state: 'detached' });
    assert.doesNotMatch(await scan(page, ['HALBROOK', 'Old Quarry Block', 'Zinfandel', 'Lodi', '2019']), /Market price/);
    await page.waitForTimeout(1200);
    assert.equal(await ask(page).count(), 0);
    assert.equal(await page.locator('#add-form-host .value-ref').isVisible(), false);
    assert.equal(calls.shops.length, 0);
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-shop-prices').isChecked(), false);
  });
});

test('a typed price is kept, with the shops’ beside it; another vintage drops a price that was filled in', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: opusShop }) }, async ({ page }) => {
    await start(page, [], { shopPrices: 'on' });
    await h.nav(page, 'add');
    await form(page).locator('[name=value]').fill('77');
    await scan(page);
    await note(page).filter({ hasText: 'Shops ask about $420' }).waitFor();
    assert.equal(await val(page), '77');
    await note(page).getByRole('button', { name: 'Use $420' }).click();
    assert.equal(await val(page), '420');
    await form(page).locator('[name=vintage]').fill('2016');
    await note(page).filter({ hasText: 'No current shop listing for this vintage and size' }).waitFor();
    assert.equal(await val(page), '', 'the 2019 price isn’t the 2016’s');
    assert.equal(await page.locator('#add-form-host .value-ref').isVisible(), true, 'the broad range is back');
    await form(page).locator('[name=value]').fill('88');
    await save(page);
    const w = await stored(page);
    assert.deepEqual([w.value, w.valueSource, w.valueSources], [88, undefined, undefined]);
  });
});

test('in another currency the dollar price is shown, not filled or saved', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: opusShop }) }, async ({ page }) => {
    await start(page, [], { shopPrices: 'on', currency: '€' });
    await h.nav(page, 'add');
    await scan(page);
    await note(page).filter({ hasText: /US shops ask about US\$420.*Not converted/ }).waitFor();
    assert.equal(await val(page), '');
    await save(page);
    assert.equal((await stored(page)).valueSource, undefined);
    await h.nav(page, 'settings');
    assert.match(await page.locator('#price-status').innerText(), /shown but not saved while your currency is €/);
  });
});

test('“Use about”: fills, follows the bottle size, goes with the match, saved as a rough figure', async () => {
  await h.withApp({ ...T, mocks: mocks({}) }, async ({ page }) => {
    await start(page, [], { shopPrices: 'off' });
    await h.nav(page, 'add');
    await useRef(page, 'fine');
    const use = page.locator('#add-form-host .value-ref button');
    assert.equal(await use.innerText(), 'Use about $110');
    await use.click();
    assert.equal(await val(page), '110');
    await form(page).locator('[name=sizeMl]').selectOption('1500');
    await page.waitForFunction(() => document.querySelector('#add-form-host [name=value]').value === '220');
    await form(page).getByRole('button', { name: 'Not this wine' }).click();
    assert.equal(await val(page), '', 'gone with the match');
    await useRef(page, 'premium');
    await use.click();
    await form(page).locator('[name=vintage]').fill('2018');
    await save(page);
    assert.equal((await stored(page)).valueSource, 'reference');
    await h.nav(page, 'add');
    await useRef(page, 'icon'); // the top tier has no middle: only the range is given
    assert.match(await page.locator('#add-form-host .value-ref').innerText(), /US\$200 or more/);
    assert.equal(await use.isVisible(), false);
  });
});

test('a Claude scan: its estimate, then the shops’ price in its place', async () => {
  const calls = {};
  let list = [];
  await h.withApp({ ...T, mocks: mocks(calls, { shop: () => list }) }, async ({ page }) => {
    await start(page, [], { shopPrices: 'on', apiKey: 'sk-ant-test' });
    await h.nav(page, 'add');
    const claudeScan = async () => {
      await page.locator('#photo-library').setInputFiles(png);
      const send = page.locator('#dlg-consent').getByRole('button', { name: 'Send to Anthropic' });
      if (calls.claude.length === 0) await send.click();
      await page.locator('#add-form-host p.notice').filter({ hasText: 'Market price: about US$180 (Claude’s estimate)' }).waitFor();
    };
    await claudeScan();
    await note(page).filter({ hasText: 'No current shop listing' }).waitFor();
    assert.equal(await val(page), '180');
    await save(page);
    assert.equal((await stored(page)).valueSource, 'claude');
    list = [['Chateau Mock 2015', 150]];
    await h.nav(page, 'add');
    await claudeScan();
    await page.waitForFunction(() => document.querySelector('#add-form-host [name=value]').value === '150');
    assert.equal(calls.claude.length, 2, 'two scans, no paid price search');
  });
});

test('detail sheet: own price offered old → new; listings, date; edits keep it or make it yours', async () => {
  const calls = {};
  await h.withApp({ ...T, mobile: true, mocks: mocks(calls, { shop: (q) => (/monte bello 2018/.test(q) ? [['Ridge Monte Bello 2018', 240], ['2018 Ridge Monte Bello', 270, false], ['Ridge Monte Bello 2018 750ml', 260]] : []) }) }, async ({ page }) => {
    await start(page, [{ id: 'w1', producer: 'Ridge', name: 'Monte Bello', value: 90, purchasePrice: 777, notes: 'secret', location: 'Rack Z' }]);
    const dlg = await open(page, 'w1');
    const box = dlg.locator('.price-box');
    assert.match(await box.innerText(), /\$90 a bottle[\s\S]*No source recorded/);
    await box.getByRole('button', { name: 'Update market price' }).click();
    await box.getByRole('button', { name: 'Check shop prices' }).click();
    await box.locator('.lookup-window').filter({ hasText: '$90 → $250 a bottle' }).waitFor();
    assert.match(await box.innerText(), /Middle of 2 shop prices, \$240 to \$260/);
    assert.equal((await stored(page, 'w1')).value, 90, 'nothing changes until it is used');
    assert.doesNotMatch(calls.bodies.join(), /secret|777|Rack Z/);
    await box.getByRole('button', { name: 'Replace your price with this' }).click();
    await h.waitToast(page, /Market price updated: \$90 → \$250/);
    assert.match(await box.innerText(), /\$250 a bottle[\s\S]*Checked .*before tax and shipping/);
    await box.locator('.win-sources:not(.price-history) > summary').click();
    const a = box.locator('.win-sources a').first();
    assert.deepEqual([await a.getAttribute('href'), await a.getAttribute('rel')], ['https://flaskfinewines.com/products/wine', 'noopener noreferrer']);
    const o = await h.noHorizontalOverflow(page);
    assert.ok(o.sw <= o.iw);
    const edit = async (name, v) => {
      await dlg.getByRole('button', { name: 'Edit' }).click();
      await dlg.locator(`form [name=${name}]`).fill(v);
      await dlg.getByRole('button', { name: 'Save changes' }).click();
      await dlg.locator('form').waitFor({ state: 'detached' });
      return stored(page, 'w1');
    };
    let w = await edit('notes', 'Decant');
    assert.deepEqual([w.value, w.valueSource, w.valueSources.length], [250, 'shops', 2], 'other edits keep it');
    w = await edit('vintage', '2016');
    assert.deepEqual([w.valueSource, w.valueSources, w.valueCheckedAt], ['shops', undefined, undefined]);
    assert.match(await box.innerText(), /Found before this wine’s details were changed/);
    w = await edit('value', '95');
    assert.deepEqual([w.value, w.valueSource], [95, undefined]);
  });
});

test('no shop has it: Claude’s web search is offered with its cost and runs only when asked', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { claude: () => [[100], [120], [110], [60, { vintage: 2011 }]] }) }, async ({ page }) => {
    await start(page, [{ id: 'w1', producer: 'Ridge', name: 'Monte Bello', value: 90 }], { shopPrices: 'on', apiKey: 'sk-ant-test' });
    const dlg = await open(page, 'w1');
    const panel = dlg.locator('#price-panel-detail');
    await dlg.getByRole('button', { name: 'Update market price' }).click();
    await panel.locator('.lookup-window').filter({ hasText: 'No current price found' }).waitFor();
    assert.match(await panel.innerText(), /None of the \d\d shops[\s\S]*about \$0\.\d\d–\$0\.\d\d, billed to your Anthropic account/);
    assert.equal(calls.claude.length, 0);
    await panel.getByRole('button', { name: 'Search with Claude' }).click();
    await panel.locator('.lookup-window').filter({ hasText: '$90 → $110 a bottle' }).waitFor();
    assert.match(await panel.innerText(), /This lookup cost about \$0\.07/);
    await panel.getByRole('button', { name: 'Replace your price with this' }).click();
    await h.waitToast(page, /Market price updated/);
    assert.equal((await stored(page, 'w1')).valueSource, 'web');
  });
});

test('shops out of reach, or a cancelled check, leave the price alone', async () => {
  let release;
  let hold = null;
  await h.withApp({ ...T, mocks: mocks({}, { shop: async () => { if (hold) await hold; return 'down'; } }), allowConsoleErrors: [/ERR_FAILED/] }, async ({ page }) => {
    await start(page, [{ id: 'w1', producer: 'Ridge', name: 'Monte Bello', value: 90 }], { shopPrices: 'on' });
    const dlg = await open(page, 'w1');
    const panel = dlg.locator('#price-panel-detail');
    const btn = dlg.getByRole('button', { name: 'Update market price' });
    await btn.click();
    await panel.locator('[role=alert]').filter({ hasText: 'None of the wine shops could be reached' }).waitFor();
    hold = new Promise((r) => { release = r; });
    await btn.click();
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await panel.filter({ hasText: 'cancelled' }).waitFor();
    release();
    assert.equal((await stored(page, 'w1')).value, 90);
  });
});

test('the sheet’s range appears once the reference table has loaded', async () => {
  await h.withApp({ ...T, mocks: mocks({}) }, async ({ page }) => {
    await h.openApp(page);
    const e = await page.evaluate(async () => {
      const db = await (await import('./js/winedb.js')).loadWineDb();
      for (let i = 0; i < db.n; i++) if (db.entry(i).tier === 'fine') return { id: db.entry(i).id, producer: db.entry(i).producer, wine: db.entry(i).wine };
      return null;
    });
    await start(page, [{ id: 'w1', producer: e.producer, name: e.wine, refId: e.id, refConf: 'high', refFrom: 2020, refTo: 2035, refPeak: 2027 }]);
    const dlg = await open(page, 'w1');
    await dlg.locator('[data-price-now]').filter({ hasText: 'Typically US$60–$200 a bottle: a broad range' }).waitFor();
  });
});

// A wine in the table of estimates, as it would be in the cellar, and the shops' searches that find it.
const RARE = { id: 'r', producer: 'Woodward Canyon', name: 'Nelms Road Merlot', refId: 'usx-woodward-canyon-nelms-road-merlot', refConf: 'high', refFrom: 2024, refTo: 2030, refPeak: 2026, vintage: 2022, value: '' };
const ALL = { shopPrices: 'on', shopsAbroad: 'on' };
const guess = (dlg) => dlg.locator('.price-guess');

test('no shop lists it: a boxed estimate, named as one, saved nowhere and counted in no total', async () => {
  await h.withApp({ ...T, mocks: mocks({}) }, async ({ page }) => {
    await start(page, [RARE], ALL);
    const dlg = await open(page, 'r');
    assert.equal(await guess(dlg).count(), 0); // not before a check
    await dlg.getByRole('button', { name: 'Update market price' }).click();
    await guess(dlg).waitFor();
    const text = await guess(dlg).innerText();
    assert.match(text, /^Estimate, not a price\s+Perhaps \$15 to \$35 a bottle/);
    assert.match(text, /No shop we asked on [\s\S]*our own guess[\s\S]*isn’t saved/);
    const w = await stored(page, 'r');
    assert.equal(w.value, '');
    assert.ok(w.valueUnlistedAt);
    assert.ok(!/"(?:15|35|25)"|:(?:15|35|25)[,}]/.test(JSON.stringify(w)), 'no figure of the estimate is on the wine');
    await page.reload();
    await h.waitBooted(page);
    await guess(await open(page, 'r')).waitFor();
    await page.locator('#dlg-wine [data-close]').click();
    assert.doesNotMatch(await page.locator('#wine-list').innerText(), /\$|stimate, not/);
    await h.nav(page, 'dashboard');
    assert.match(await page.locator('#view-dashboard').innerText(), /no prices yet/);
  });
});

test('a real price, found, typed or paid, always takes the estimate’s place', async () => {
  let listed = [];
  await h.withApp({ ...T, mocks: mocks({}, { shop: () => listed }) }, async ({ page }) => {
    const today = new Date().toISOString().slice(0, 10);
    const seen = { valueTriedAt: today, valueUnlistedAt: today };
    await start(page, [{ ...RARE, ...seen }, { ...RARE, ...seen, id: 'typed', value: 28 }, { ...RARE, ...seen, id: 'paid', purchasePrice: 21 }, { ...RARE, id: 'unasked' }], { ...ALL, shopPrices: 'off' });
    await guess(await open(page, 'r')).waitFor(); // the table is loaded from here on
    await page.locator('#dlg-wine [data-close]').click();
    for (const id of ['typed', 'paid', 'unasked']) {
      const dlg = await open(page, id);
      await dlg.locator('[data-price-now]').waitFor();
      await page.waitForTimeout(300);
      assert.equal(await guess(dlg).count(), 0, id);
      await dlg.locator('[data-close]').click();
    }
    await setting(page, 'shopPrices', 'on');
    listed = [['Woodward Canyon Nelms Road Merlot 2022', 27]];
    await page.reload();
    await h.waitBooted(page);
    const dlg = await open(page, 'r');
    await guess(dlg).waitFor();
    await dlg.getByRole('button', { name: 'Update market price' }).click();
    await dlg.locator('[data-price-now] strong').filter({ hasText: '$27' }).waitFor();
    assert.equal(await guess(dlg).count(), 0);
    const w = await stored(page, 'r');
    assert.deepEqual([w.value, w.valueSource, w.valueUnlistedAt], [27, 'shops', undefined]);
  });
});

test('listed only in a vintage too far off, or shops down: no estimate', async () => {
  let answer = [['Woodward Canyon Nelms Road Merlot 1994', 120]];
  await h.withApp({ ...T, mocks: mocks({}, { shop: () => answer }), allowConsoleErrors: [/ERR_FAILED/] }, async ({ page }) => {
    await start(page, [RARE], ALL);
    const dlg = await open(page, 'r');
    for (const next of [answer, 'down']) {
      answer = next;
      await dlg.getByRole('button', { name: 'Update market price' }).click();
      await dlg.locator('#price-panel-detail').filter({ hasText: /No current price found|could be reached/ }).waitFor();
      assert.equal(await guess(dlg).count(), 0);
      assert.equal((await stored(page, 'r')).valueUnlistedAt, undefined);
    }
  });
});

const FOUR = [
  { id: 'old', producer: 'Alpha', name: 'One', value: 50, valueSource: 'shops', valueCheckedAt: '2020-01-01' },
  { id: 'none', producer: 'Beta', name: 'Two', value: '' },
  { id: 'own', producer: 'Gamma', name: 'Three', value: 33 },
  { id: 'gone', producer: 'Delta', name: 'Four', quantity: 0 },
];
const named = (q) => (/alpha/.test(q) ? [['Alpha One 2018', 70]] : /gamma/.test(q) ? [['Gamma Three 2018', 44]] : []);

test('update all: in stock only, own prices only if ticked, each saved', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: named }) }, async ({ page }) => {
    await start(page, FOUR);
    await h.nav(page, 'settings');
    const panel = page.locator('#price-all-panel');
    await page.locator('#price-all').click();
    await panel.getByRole('button', { name: 'Check shop prices' }).click();
    await panel.filter({ hasText: /Check 2 wines in stock.*It’s free/ }).waitFor();
    await panel.getByRole('button', { name: 'Check 2 wines' }).click();
    await panel.filter({ hasText: 'Updated 1 price; no shop listing for 1 wine' }).waitFor();
    assert.deepEqual([...calls.shops].sort(), ['alpha one 2018', 'beta two 2018']);
    assert.equal((await stored(page, 'old')).value, 70);
    assert.equal((await stored(page, 'own')).value, 33);
    await panel.getByRole('button', { name: 'Close' }).click();
    await page.locator('#price-all').click();
    await panel.getByRole('checkbox').check();
    await panel.getByRole('button', { name: 'Check 3 wines' }).click();
    await panel.filter({ hasText: 'Updated 2 prices' }).waitFor();
    assert.deepEqual([(await stored(page, 'own')).value, (await stored(page, 'own')).valueSource], [44, 'shops']);
  });
});

test('automatic updates: only once allowed, only what is due, never your own price, never Claude', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: named }) }, async ({ page }) => {
    await start(page, FOUR, { apiKey: 'sk-ant-test' });
    await page.waitForTimeout(6000); // past the start-up check
    assert.equal(calls.shops.length, 0, 'not before it is allowed');
    await h.nav(page, 'settings');
    await page.locator('#s-shop-prices').check();
    for (let i = 0; i < 40 && (await stored(page, 'old')).value !== 70; i++) await page.waitForTimeout(250);
    await page.locator('#price-status').filter({ hasText: '1 of 2 wines in stock has a shop price' }).waitFor();
    assert.deepEqual(calls.shops, ['beta two 2018', 'alpha one 2018'], 'never checked, then longest ago');
    assert.equal((await stored(page, 'old')).value, 70);
    assert.equal((await stored(page, 'own')).value, 33);
    await page.reload();
    await h.waitBooted(page);
    await page.waitForTimeout(6000);
    assert.equal(calls.shops.length, 2, 'nothing is due for a week');
    assert.equal(calls.claude.length, 0);
    assert.equal(await page.locator('#s-shop-prices').isChecked(), true);
  });
});

test('no shop has this vintage: an estimate from close ones, saved and labelled as that', async () => {
  const calls = {};
  await h.withApp({ ...T, mobile: true, mocks: mocks(calls, { shop: () => [['Ridge Monte Bello 2017', 240], ['Ridge Monte Bello 2019', 260]] }) }, async ({ page }) => {
    await start(page, [{ id: 'w1', producer: 'Ridge', name: 'Monte Bello', vintage: 2018 }]);
    const dlg = await open(page, 'w1');
    const box = dlg.locator('.price-box');
    await box.getByRole('button', { name: 'Update market price' }).click();
    await box.getByRole('button', { name: 'Check shop prices' }).click();
    await h.waitToast(page, /Market price updated: \$250/);
    assert.match(await box.innerText(), /Estimated from the 2017 and 2019 vintages, as no shop lists this one/);
    const w = await stored(page, 'w1');
    assert.deepEqual([w.value, w.valueVintages], [250, [2017, 2019]]);
    const o = await h.noHorizontalOverflow(page);
    assert.ok(o.sw <= o.iw);
  });
});

test('a winery with its own store is asked about its own wine, and named as the source', async () => {
  const calls = {};
  const asked = [];
  await h.withApp({ ...T, mobile: true, mocks: mocks(calls) }, async ({ page, ctx }) => {
    await ctx.route('https://www.beringer.com/**', async (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      asked.push(JSON.parse(route.request().postData()).variables.q);
      return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify({ data: { any: { nodes: [] }, exact: { nodes: [
        { title: '2018 Napa Valley Merlot', handle: 'merlot', vendor: 'BER', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: '40.0', currencyCode: 'USD' } }] } }] } } }) });
    });
    await start(page, [{ id: 'w1', producer: 'Beringer', name: 'Napa Valley Merlot', vintage: 2018 }]);
    const dlg = await open(page, 'w1');
    const box = dlg.locator('.price-box');
    await box.getByRole('button', { name: 'Update market price' }).click();
    await box.getByRole('button', { name: 'Check shop prices' }).click();
    await h.waitToast(page, /Market price updated: \$40/);
    assert.match(await box.innerText(), /The winery’s own price/);
    await box.locator('summary').click();
    assert.match(await box.innerText(), /Beringer \(the winery\)/);
    assert.deepEqual(asked, ['merlot 2018']);
  });
});

test('listings that name no vintage: a rough estimate, saved and labelled as that', async () => {
  const calls = {};
  const year = new Date().getFullYear() - 4;
  await h.withApp({ ...T, mobile: true, mocks: mocks(calls, { shop: () => [['Ridge Three Valleys', 28], ['Ridge Three Valleys 750ml', 32]] }) }, async ({ page }) => {
    await start(page, [{ id: 'w1', producer: 'Ridge', name: 'Three Valleys', vintage: year }]);
    const dlg = await open(page, 'w1');
    const box = dlg.locator('.price-box');
    await box.getByRole('button', { name: 'Update market price' }).click();
    await box.getByRole('button', { name: 'Check shop prices' }).click();
    await h.waitToast(page, /Market price updated: \$30/);
    assert.match(await box.innerText(), /A rough estimate: these listings don’t say which vintage they sell/);
    const w = await stored(page, 'w1');
    assert.deepEqual([w.value, w.valueUndated, w.valueVintages], [30, true, undefined]);
  });
});

const G = { id: 'g', producer: 'Passopisciaro', name: 'Contrada G', vintage: 2018, region: 'Sicily', country: 'Italy' };
const abroadG = (q) => (/passopisciaro/.test(q) ? ['Passopisciaro Contrada G 2018', 40] : null);
test('shops abroad: not asked until allowed; then only for what US shops lack, in dollars and labelled', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: opusShop, abroad: abroadG }) }, async ({ page }) => {
    await start(page, [G], { shopPrices: 'on' }); // allowed when only US shops were asked
    const dlg = await open(page, 'g');
    await dlg.getByRole('button', { name: 'Update market price' }).click();
    await dlg.getByText('No current price found').waitFor();
    assert.deepEqual([calls.abroad.length, calls.rates], [0, 0]);
    await dlg.getByRole('button', { name: 'Ask shops abroad' }).click();
    await dlg.getByText('No US shop we check lists it, so this is what shops abroad ask, converted to dollars.').waitFor();
    assert.match(await dlg.innerText(), /\$50[\s\S]*before shipping/);
    assert.match(await dlg.locator('.win-sources').last().innerText(), /listing/);
    const w = await stored(page, 'g');
    assert.deepEqual([w.value, w.valueAbroad, w.valueSources[0].publisher], [50, true, 'Xtrawine (Italy)']);
    assert.equal(calls.rates, 1);
  });
});
test('shops abroad: ticking the setting prices what is left; off with the shops', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: opusShop, abroad: abroadG }) }, async ({ page }) => {
    const today = await (async () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
    await start(page, [{ ...G, valueTriedAt: today }, { id: 'mine', producer: 'Passopisciaro', name: 'Contrada R', value: 77 }], { shopPrices: 'on' });
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-shops-abroad').isChecked(), false);
    await page.locator('#s-shops-abroad').check();
    await page.waitForFunction(async () => { const { db } = await import('./js/db.js'); return (await db.get('wines', 'g')).value === 50; });
    assert.equal((await stored(page, 'mine')).value, 77);
    await page.locator('#s-shop-prices').uncheck();
    await page.waitForFunction(() => { const a = document.getElementById('s-shops-abroad'); return !a.checked && a.disabled; });
  });
});

test('a winery abroad: asked last, about its own wine, and named as whose price it is', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls, { shop: opusShop, abroad: abroadG }) }, async ({ page }) => {
    await start(page, [G, { id: 't', producer: 'Torbreck', name: 'The Gask', varietal: 'Shiraz', vintage: 2024, region: 'Barossa Valley', country: 'Australia', type: 'red' }], { shopPrices: 'on', shopsAbroad: 'on' });
    const dlg = await open(page, 't');
    await dlg.getByRole('button', { name: 'Update market price' }).click();
    await dlg.getByText('this is what the winery asks in its own country, converted to dollars. It usually costs more in the US.').waitFor();
    assert.match(await dlg.innerText(), /\$50/);
    const w = await stored(page, 't');
    assert.deepEqual([w.value, w.valueAbroad, w.valueSources[0].publisher], [50, true, 'Torbreck (the winery)']);
    assert.deepEqual([...new Set(calls.homes)], ['torbreck.com']);
  });
});
test('a price from vintages far away says it is only a rough guide', async () => {
  const calls = {};
  const shop = (q) => (/lewis/.test(q) ? [['Lewis Cellars The Big Blend 2022', 73]] : []);
  await h.withApp({ ...T, mocks: mocks(calls, { shop }) }, async ({ page }) => {
    const w = { producer: 'Lewis Cellars', name: 'The Big Blend', region: 'Napa Valley', country: 'USA', type: 'red' };
    await start(page, [{ ...w, id: 'far', vintage: 2012 }, { ...w, id: 'near', vintage: 2018 }], { shopPrices: 'on' });
    for (const [id, rough] of [['far', true], ['near', false]]) {
      const dlg = await open(page, id);
      await dlg.getByRole('button', { name: 'Update market price' }).click();
      await dlg.getByText('Estimated from the 2022 vintage').first().waitFor();
      assert.equal(/only a rough guide/.test(await dlg.innerText()), rough);
      await page.keyboard.press('Escape');
    }
  });
});

test('price history: update all, the wine sheet and typing each add to it; it survives a clear and a restore', async () => {
  const calls = {};
  let price = 210;
  const shop = () => [['Alpha One 2018', price], ['2018 Alpha One', price]];
  const history = async (page) => (await stored(page, 'a')).priceHistory;
  await h.withApp({ ...T, mobile: true, mocks: mocks(calls, { shop }) }, async ({ page }) => {
    await start(page, [{ id: 'a', producer: 'Alpha', name: 'One', value: 180, valueSource: 'shops', valueCheckedAt: '2026-03-01', valueTriedAt: '2099-01-01', valueCurrency: 'USD' }], { shopPrices: 'on' });
    let dlg = await open(page, 'a');
    assert.equal(await dlg.locator('.price-history').count(), 0, 'one price is no history');
    await dlg.getByRole('button', { name: 'Update market price' }).click();
    await dlg.locator('.price-trend').waitFor();
    assert.match(await dlg.locator('.price-trend').innerText(), /^\$180 → \$210 since (March 2026|Mar 1, 2026) \(up 17%\)$/);
    await dlg.locator('.price-history summary').click();
    assert.equal(await dlg.locator('.price-history li').count(), 2);
    assert.match(await dlg.locator('.price-history li').last().innerText(), /\$180 Mar 1, 2026[\s\S]*US shops, this vintage/);
    const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
    assert.deepEqual(await history(page), ['2026-03-01 180 USD shops', `${today} 210 USD shops`]);
    assert.equal(await dlg.evaluate((d) => d.scrollWidth <= d.clientWidth), true);
    if (process.env.SHOTS) { await dlg.locator('.price-history').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/history.png` }); }
    await dlg.locator('[data-close]').click();

    price = 260;
    await h.nav(page, 'settings');
    await page.locator('#price-all').click();
    await page.locator('#price-all-panel [data-go]').click();
    await page.locator('#price-all-panel').filter({ hasText: 'Updated 1 price' }).waitFor();
    assert.deepEqual((await history(page)).length, 3);

    const edit = async (name, value) => {
      dlg = await open(page, 'a');
      await dlg.locator('[data-act=edit]').click();
      await dlg.locator(`form [name=${name}]`).fill(value);
      await dlg.locator('form button[type=submit]').click();
      await dlg.locator('.price-box').waitFor();
    };
    const close = () => dlg.locator('[data-close]').click();
    await edit('value', '300');
    assert.match(await dlg.locator('.price-trend').innerText(), /Was \$260, but that was another kind of price/);
    await close();
    await edit('value', '');
    assert.equal(await dlg.locator('.price-trend').count(), 0);
    assert.match(await dlg.locator('.price-history summary').innerText(), /Earlier prices \(4\)/);
    await close();
    const kept = await history(page);
    assert.equal(kept.length, 4);

    await h.nav(page, 'settings');
    const file = await page.evaluate(async () => { const { db } = await import('./js/db.js'); return JSON.stringify({ app: 'cellarbook', version: 1, wines: await db.all('wines'), consumed: [] }); });
    await page.locator('#import-json').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(file) });
    await h.waitToast(page, /Backup restored/);
    assert.deepEqual(await history(page), kept);

    await edit('vintage', '2017');
    assert.equal(await history(page), undefined, 'another vintage starts afresh');
    await dlg.locator('#saved-note').filter({ hasText: 'price history starts afresh' }).waitFor(); // in the sheet: a toast would be behind it
  });
});

test('price history: imports and new wines start one; the broad range doesn’t', async () => {
  const calls = {};
  await h.withApp({ ...T, mocks: mocks(calls) }, async ({ page }) => {
    await start(page, [], { shopPrices: 'off' });
    await h.nav(page, 'settings');
    await page.locator('#import-csv').setInputFiles({ name: 'c.csv', mimeType: 'text/csv', buffer: Buffer.from('Producer,Wine,Vintage,Value\nQzx Alpha,One,2018,50\nQzx Beta,Two,2018,\n') });
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden, null, { timeout: 30000 });
    const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
    const all = await h.dbAll(page, 'wines');
    assert.deepEqual(all.find((w) => w.producer === 'Qzx Alpha').priceHistory, [`${today} 50 USD own`]);
    assert.equal(all.find((w) => w.producer === 'Qzx Beta').priceHistory, undefined);
    await h.nav(page, 'add');
    await useRef(page, 'fine');
    await form(page).locator('[name=vintage]').fill('2018');
    await page.locator('#add-form-host .value-ref button').click();
    await save(page);
    const ref = (await h.dbAll(page, 'wines')).find((w) => w.valueSource === 'reference');
    assert.ok(ref.value > 0);
    assert.equal(ref.priceHistory, undefined);
  });
});
