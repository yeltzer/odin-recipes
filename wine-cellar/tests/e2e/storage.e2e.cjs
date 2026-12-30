'use strict';
// Location text against the storage map, bottle sizes in view, and advice around New Year.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

const SHOTS = process.env.SHOTS; // a folder to save screenshots in, when wanted
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const W = (o) => ({ type: 'Red', vintage: 2019, producer: 'Duckhorn', sizeMl: 750, quantity: 1, createdAt: '2026-01-01T00:00:00.000Z', drinkFrom: 2022, drinkBy: 2040, windowSource: 'manual', ...o });
const at = (rackId, row, col) => ({ rackId, row, col });
const RACKS = [{ id: 'ra', name: 'Alpha rack', kind: 'rack', rows: 2, cols: 4 }, { id: 'rb', name: 'Beta rack', kind: 'rack', rows: 1, cols: 3 }];

async function start(page, wines, { racks = RACKS, consumed = [], hash = 'cellar' } = {}) {
  await h.openApp(page);
  await page.evaluate(async ([w, r, c]) => {
    const { db } = await import('./js/db.js');
    await db.setSetting('racks', r);
    await db.putMany('wines', w);
    if (c.length) await db.putMany('consumed', c);
  }, [wines, racks, consumed]);
  await h.openApp(page, hash);
  await page.reload();
  await h.waitBooted(page);
}
const slotsOf = async (page, id) => ((await h.dbAll(page, 'wines')).find((w) => w.id === id).slots || []).map((s) => s.rackId);
async function edit(page, id, fields) {
  await page.locator(`#wine-list [data-open="${id}"]`).click();
  await page.locator('#dlg-wine [data-act=edit]').click();
  const f = page.locator('#dlg-wine form');
  for (const [k, v] of Object.entries(fields)) await f.locator(`[name=${k}]`).fill(v);
  return f;
}
const save = (f) => f.getByRole('button', { name: 'Save changes' }).click();
const saidOnSheet = (page, re) => page.locator('#saved-note').filter({ hasText: re }).waitFor();
const close = (page) => page.locator('#dlg-wine [data-close]').click();

test('a changed location moves the bottles on the map; other edits and cancel don’t', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await start(page, [
      W({ id: 'n', name: 'Napa', quantity: 2, location: 'Alpha rack', slots: [at('ra', 0, 0), at('ra', 0, 1)] }),
      W({ id: 's', name: 'Spread', quantity: 2, location: 'Alpha rack', slots: [at('ra', 1, 0), at('rb', 0, 0)] }),
    ]);
    await save(await edit(page, 's', { notes: 'just a note' }));
    await page.locator('#wine-where').waitFor();
    assert.equal(await page.locator('#saved-note').count(), 0);
    assert.deepEqual(await slotsOf(page, 's'), ['ra', 'rb'], 'spread on purpose: left alone');
    await close(page);

    let f = await edit(page, 'n', { location: 'Beta rack' });
    await f.locator('[data-cancel]').click();
    assert.deepEqual(await slotsOf(page, 'n'), ['ra', 'ra'], 'cancel changes nothing');
    await close(page);

    await save(await edit(page, 'n', { location: 'Beta rack' }));
    await saidOnSheet(page, /Saved\. On the map: Beta rack · A2, A3\./);
    assert.match(await page.locator('#wine-where').innerText(), /Beta rack/);
    assert.deepEqual(await slotsOf(page, 'n'), ['rb', 'rb']);
    await shot(page, 'moved');
    await close(page);

    // No room for the other wine: only what fits, and it says so.
    await save(await edit(page, 'n', { location: 'Alpha rack' }));
    await close(page);
    await save(await edit(page, 's', { location: 'Beta rack, top', quantity: '5' }));
    await saidOnSheet(page, /Beta rack had room for only 3 bottles .*; 2 bottles are not placed on the map\./);
    assert.deepEqual(await slotsOf(page, 's'), ['rb', 'rb', 'rb']);
    await close(page);
    await save(await edit(page, 'n', { location: 'Beta rack' }));
    await saidOnSheet(page, /Beta rack is full, so 2 bottles are not placed on the map\./);
    assert.deepEqual(await slotsOf(page, 'n'), []);
    assert.match(await page.locator('#wine-where').innerText(), /not placed/);
    await page.getByRole('button', { name: 'Place in map' }).click();
    await saidOnSheet(page, /Beta rack is full\. Free a slot there, or change the location\./);
    await close(page);

    await save(await edit(page, 's', { location: 'Mum <b>house</b>' }));
    await saidOnSheet(page, /No storage unit is called “Mum <b>house<\/b>”, so 5 bottles are not placed on the map\./);
    await shot(page, 'offsite');
    assert.deepEqual(await slotsOf(page, 's'), []);
    // One more bottle of a wine kept elsewhere stays off the map as well.
    await page.locator('#dlg-wine [data-act=add]').click();
    await h.waitToast(page, /6 in cellar$/);
    assert.deepEqual(await slotsOf(page, 's'), []);
  });
});

test('the map never contradicts the location: automatic placement and renamed units', async () => {
  await h.withApp({ mobile: true }, async ({ page, dialogs }) => {
    await start(page, [
      W({ id: 'full', name: 'Filler', quantity: 3, location: 'Beta rack', slots: [at('rb', 0, 0), at('rb', 0, 1), at('rb', 0, 2)] }),
      W({ id: 'b', name: 'Beta wine', location: 'Beta rack' }),
      W({ id: 'x', name: 'Away', location: 'Offsite' }),
      W({ id: 'p', name: 'Plain' }),
    ], { hash: 'cellar/map' });
    dialogs.answers.push(false);
    await page.getByRole('button', { name: 'Place automatically' }).click();
    await h.waitToast(page, /Placed bottles of 1 wine · 1 bottle didn’t fit/);
    assert.match(dialogs.log[0].message, /1 bottle has a location that isn’t one of your storage units: “Offsite”\. Place it on the map anyway\?/);
    assert.deepEqual([await slotsOf(page, 'b'), await slotsOf(page, 'x'), await slotsOf(page, 'p')], [[], [], ['ra']]);

    if (!await page.locator('#map-edit').evaluate((d) => d.open)) await page.locator('#map-edit > summary').click();
    const unit = page.locator('#racks-editor form[data-id="rb"]');
    await unit.locator('[name=name]').fill('Hall fridge');
    await unit.getByRole('button', { name: 'Save' }).click();
    await h.waitToast(page, /Location updated to Hall fridge for 2 wines/);
    assert.deepEqual((await h.dbAll(page, 'wines')).map((w) => [w.id, w.location || '']).sort(), [['b', 'Hall fridge'], ['full', 'Hall fridge'], ['p', ''], ['x', 'Offsite']]);
  });
});

test('undo after a move doesn’t put the bottle back in the old rack', async () => {
  await h.withApp(async ({ page }) => {
    await start(page, [W({ id: 'n', name: 'Napa', quantity: 1, location: 'Beta rack', slots: [at('rb', 0, 0)] })],
      { consumed: [{ id: 'c', wineId: 'n', date: '2026-10-01', qty: 1, reason: 'drank', wineLabel: 'Duckhorn Napa 2019', slots: [at('ra', 0, 0)] }], hash: 'history' });
    await page.locator('[data-undo="c"]').click();
    await h.waitToast(page, /Returned to cellar/);
    assert.deepEqual(await slotsOf(page, 'n'), ['rb']);
  });
});

test('a magnum says so everywhere it could be taken for a bottle', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    const mag = /Magnum \(1\.5 L\)/;
    await start(page, [
      W({ id: 'm', name: 'Howell Mountain', sizeMl: 1500, quantity: 2, location: 'Alpha rack', slots: [at('ra', 0, 0), at('ra', 0, 1)] }),
      W({ id: 'o', name: 'Howell Mountain', quantity: 1, drinkBy: 2023 }),
    ], { consumed: [
      { id: 'old', wineId: 'm', date: '2025-10-01', qty: 1, reason: 'drank', wineLabel: 'Duckhorn Howell Mountain 2019' },
      { id: 'lost', wineId: 'zz', date: '2025-09-01', qty: 1, reason: 'drank', wineLabel: 'Gone wine 2010' },
      { id: 'half', wineId: 'yy', date: '2025-08-01', qty: 1, reason: 'drank', wineLabel: 'Gone sweet wine 2010', sizeMl: 375 },
    ] });
    const row = (id) => page.locator(`#wine-list li[data-id="${id}"]`);
    assert.match(await row('m').innerText(), mag);
    assert.match(await row('m').locator('.qty').getAttribute('aria-label'), mag);
    assert.match(await row('m').locator('[data-drink]').textContent(), mag);
    assert.doesNotMatch(await row('o').innerText(), / ml|\d L\b/);
    await shot(page, 'list');
    await page.locator('#f-search').fill('magnum');
    await page.waitForFunction(() => document.querySelectorAll('#wine-list li[data-id]').length === 1);
    assert.match(await row('m').innerText(), mag);

    await row('m').locator('[data-open]').click();
    assert.match(await page.locator('#dlg-wine .eyebrow').innerText(), /Magnum \(1\.5 L\)/i);
    await shot(page, 'wine');
    await page.locator('#dlg-wine [data-close]').click();
    await row('m').locator('[data-dec]').click();
    assert.match(await page.locator('#drink-wine').innerText(), mag);
    await shot(page, 'drink');
    await page.keyboard.press('Escape');
    await row('m').locator('[data-drink]').click();
    assert.match(await page.locator('#which-wine').innerText(), mag);
    await page.waitForTimeout(400); // a double tap's tail is ignored
    await page.locator('#which-list [data-place]').first().click();
    await h.waitToast(page, /Drank/);
    assert.equal((await h.dbAll(page, 'consumed')).find((c) => c.wineId === 'm' && c.id !== 'old').sizeMl, 1500);

    await h.nav(page, 'dashboard');
    assert.match(await page.locator('.pick-main .row-title').innerText(), mag);
    assert.match(await page.locator('.pick-main [data-drink]').textContent(), mag);

    await page.goto(`${h.baseUrl}/#cellar/map`);
    assert.match(await page.locator('#map-host .rk-slot.is-filled').first().getAttribute('aria-label'), mag);

    await h.nav(page, 'history');
    const texts = await page.locator('.history-item').allInnerTexts();
    assert.equal(texts.filter((t) => mag.test(t)).length, 2, 'the new entry, and an old one whose wine still exists');
    assert.ok(texts.some((t) => /Gone sweet wine 2010 Half bottle \(375 ml\)/.test(t)));
    assert.ok(texts.some((t) => /Gone wine 2010 \(deleted\)/.test(t)), 'size not known: says nothing');
    await shot(page, 'history');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#export-history').click()]);
    const csv = fs.readFileSync(await dl.path(), 'utf8');
    assert.match(csv, /Wine,Size,Type/);
    assert.equal(csv.match(/Magnum \(1\.5 L\)/g).length, 2);
  });
});

test('30 December and 2 January: a rough window gives the same advice on every screen', async () => {
  const kim = W({ id: 'k', producer: 'Kim Crawford', name: 'Sauvignon Blanc', vintage: 2024, type: 'White', drinkFrom: '', drinkBy: '', windowSource: 'reference', refId: 'none-such', refConf: 'high', refFrom: 2024, refTo: 2026, refPeak: 2025 });
  const seen = [];
  for (const now of ['2026-12-30T18:00:00Z', '2027-01-02T18:00:00Z']) {
    await h.withApp({ mobile: true }, async ({ page }) => {
      await page.clock.setFixedTime(new Date(now));
      await start(page, [kim], { racks: [], hash: 'dashboard' });
      await page.locator('[data-food=fish]').click();
      const why = await page.locator('.pick-why').innerText();
      assert.match(why, /ends around 2026, give or take some months\. Best opened soon\./);
      const tiles = (await h.planCounts(page)).filter((t) => t.count).map((t) => t.key);
      const plan = await page.locator('#plan-list .plan-item').innerText();
      await h.nav(page, 'cellar');
      const badge = (await page.locator('#wine-list .badge').innerText()).trim();
      await page.locator('#wine-list [data-open]').click();
      assert.ok(why.includes((await page.locator('#dlg-wine .win-edge').innerText()).trim()), 'the wine page says the same as the pick');
      assert.equal((await page.locator('#dlg-wine .detail-head .badge').innerText()).trim(), badge);
      await shot(page, `newyear-${now.slice(0, 10)}`);
      seen.push({ why, tiles, plan, badge });
    });
  }
  assert.equal(seen[0].badge, 'Drink soon');
  assert.deepEqual(seen[0].tiles, ['thisQ']);
  assert.deepEqual(seen[1], seen[0]);
});

test('nothing ready for the dish: the closest bottle marked not ready, or what to look for', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await start(page, [
      W({ id: 'd', name: 'Howell Mountain Cabernet Sauvignon', drinkFrom: 2098, drinkBy: 2110, location: 'Alpha rack' }),
      W({ id: 'e', name: 'Merlot', drinkFrom: 2099, drinkBy: 2110 }),
      W({ id: 'w', name: 'Chardonnay', type: 'White' }),
    ], { racks: [], hash: 'dashboard' });
    await page.locator('[data-food=red-meat]').click();
    const pick = page.locator('#picks .pick-early');
    assert.match(await pick.innerText(), /not ready yet[\s\S]*Howell Mountain[\s\S]*Hold[\s\S]*A classic match for steak & red meat, but better from 2098\. If you open it now, pour it an hour ahead/);
    for (const b of await pick.locator('.btn').all()) assert.ok((await b.boundingBox()).height >= 44);
    await pick.scrollIntoViewIfNeeded();
    await shot(page, 'early');
    await pick.getByRole('button', { name: 'Not this one' }).click();
    assert.match(await pick.innerText(), /Merlot/);
    assert.equal(await pick.locator('[data-pick-next]').count(), 0);
    await pick.getByRole('button', { name: 'Keep it, show nothing' }).click();
    const none = page.locator('#picks .pick-none');
    assert.match(await none.innerText(), /Nothing ready in your cellar suits steak & red meat\. Look for a firm red/);
    assert.equal(await none.evaluate((e) => e === document.activeElement), true, 'focus isn’t lost');
    await page.locator('[data-food=celebrate]').click();
    assert.match(await none.innerText(), /No bottle in your cellar suits a celebration\. Look for a sparkling wine/);
    await shot(page, 'none');
    await page.locator('[data-food=red-meat]').click();
    assert.match(await pick.innerText(), /Howell/, 'asking again starts over');
    await page.setViewportSize({ width: 320, height: 700 });
    const { sw, iw } = await h.noHorizontalOverflow(page);
    assert.ok(sw <= iw);
    await page.locator('[data-food=fish]').click();
    assert.match(await page.locator('#picks .pick-main').innerText(), /Chardonnay[\s\S]*Drank it/, 'a ready bottle is still a normal pick');
  });
});
