'use strict';
// One-tap "Drank it", editing history entries, and the "How was it?" card.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

const HOUR = 3600000;
const day = (ago = 0) => new Date(Date.now() - ago * 24 * HOUR).toISOString().slice(0, 10); // the tests run in UTC
const W = (id, name, quantity, more = {}) => ({ id, producer: 'Test', name, vintage: 2019, quantity, type: 'Red', sizeMl: 750, drinkFrom: 2020, drinkBy: 2060, ...more });
const E = (id, wineId, more = {}) => ({ id, wineId, date: day(1), qty: 1, reason: 'drank', rating: null, notes: '', occasion: '', wineLabel: `Test ${id}`, type: 'Red', price: null, ...more });
const RACK = { id: 'ra', name: 'Alpha', kind: 'rack', rows: 2, cols: 4 };
const S = (col) => ({ rackId: 'ra', row: 0, col });

async function open(page, wines, consumed = [], view = 'cellar') {
  await h.openApp(page);
  await page.evaluate(async ([w, c, rack]) => {
    const { db } = await import('./js/db.js');
    await db.setSetting('racks', [rack]);
    await db.replaceAll({ wines: w, consumed: c });
  }, [wines, consumed, RACK]);
  await page.reload();
  await h.waitBooted(page);
  await h.nav(page, view);
}
const wineOf = async (page, id) => (await h.dbAll(page, 'wines')).find((w) => w.id === id);
const undo = (page) => page.locator('#toast [data-undo]').click();
const drank = (page, id) => page.locator(`#wine-list [data-drink="${id}"]`).click();

test('one tap logs one bottle drunk today, with no sheet; Undo restores it exactly', async () => {
  await h.withApp(async ({ page }) => {
    const slots = [S(0)];
    await open(page, [W('a', 'Alpha', 1, { slots }), W('b', 'Beta', 3)]);
    await drank(page, 'a');
    await h.waitToast(page, /Drank: Test Alpha\. 0 left\. Freed Alpha · A1/);
    assert.equal(await page.locator('dialog[open]').count(), 0);
    const [c] = await h.dbAll(page, 'consumed');
    assert.deepEqual([c.date, c.qty, c.reason, c.rating, c.slots], [day(), 1, 'drank', null, slots]);
    assert.ok(Math.abs(Date.parse(c.loggedAt) - Date.now()) < 60000);
    await undo(page);
    await h.waitToast(page, /Put back/);
    const w = await wineOf(page, 'a');
    assert.deepEqual([w.quantity, w.slots], [1, slots]);
    assert.equal((await h.dbAll(page, 'consumed')).length, 0);
    // The wine page does the same.
    await page.waitForTimeout(950); // taps closer together than this count as one
    await page.locator('#wine-list [data-open="b"]').click();
    await page.locator('#dlg-wine [data-act="drink"]').click();
    await h.waitToast(page, /Drank: Test Beta\. 2 left/);
    assert.equal(await page.locator('dialog[open]').count(), 0);
  });
});

test('a double tap logs one bottle, also when the first one makes the list move up', async () => {
  await h.withApp(async ({ page }) => {
    await open(page, [W('a', 'Alpha', 1), W('b', 'Beta', 3), W('c', 'Gamma', 3)]);
    const box = await page.locator('#wine-list [data-drink]').first().boundingBox();
    await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(150);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2); // a touch double tap: two single clicks
    await h.waitToast(page, /Drank/);
    await page.waitForTimeout(300);
    assert.equal((await h.dbAll(page, 'consumed')).length, 1);
    // A second bottle a moment later is meant.
    await page.waitForTimeout(700);
    await drank(page, 'b');
    await page.waitForFunction(async () => (await (await import('./js/db.js')).db.all('consumed')).length === 2);
  });
});

test('several places on the map: asks which; the choice is freed; Cancel logs nothing; from the map it knows', async () => {
  await h.withApp(async ({ page }) => {
    const slots = [S(0), S(2)];
    await open(page, [W('a', 'Alpha', 3, { slots })]);
    const which = page.locator('#dlg-which');
    await drank(page, 'a');
    await which.waitFor({ state: 'visible' });
    assert.deepEqual(await which.locator('[data-place]').allInnerTexts(), ['Alpha · A1', 'Alpha · A3', 'One that isn’t on the map']);
    await page.keyboard.press('Escape');
    await which.waitFor({ state: 'hidden' });
    assert.equal((await wineOf(page, 'a')).quantity, 3);

    await page.waitForTimeout(950);
    await drank(page, 'a');
    await page.waitForTimeout(400);
    await which.getByText('Alpha · A1').click();
    await h.waitToast(page, /Freed Alpha · A1/);
    assert.deepEqual((await wineOf(page, 'a')).slots, [S(2)]);
    await undo(page);
    await h.waitToast(page, /Put back/);
    const w = await wineOf(page, 'a');
    assert.deepEqual([w.quantity, w.slots], [3, slots]);

    await page.waitForTimeout(950);
    await page.goto(`${h.baseUrl}/#cellar/map`);
    await page.locator('.rk-slot[data-row="0"][data-col="2"]').first().click();
    await page.locator('#dlg-wine [data-act="drink"]').click();
    await h.waitToast(page, /Freed Alpha · A3/);
    assert.equal(await which.isVisible(), false);
  });
});

test('Add details: sold several for a price; shown, exported, kept by backup and restore; totals unchanged', async () => {
  await h.withApp(async ({ page }) => {
    await open(page, [W('a', 'Alpha', 5, { purchasePrice: 40, slots: [S(0), S(1)] }), W('b', 'Beta', 1, { purchasePrice: 10 })]);
    await page.locator('#wine-list [data-drink="b"]').click();
    await h.waitToast(page, /Drank/);
    await page.waitForTimeout(950);
    await page.locator('#wine-list [data-drink="a"]').click();
    await page.waitForTimeout(400);
    await page.locator('#dlg-which').getByText('isn’t on the map').click();
    await page.locator('#toast [data-more]').click();
    const f = page.locator('#drink-form');
    assert.equal(await page.locator('#drink-title').innerText(), 'Edit this entry');
    assert.equal(await f.locator('[name=received]').isVisible(), false);
    await f.locator('[name=reason]').selectOption('sold');
    await f.locator('[name=received]').fill('150');
    assert.equal(await f.locator('[name=qty]').getAttribute('max'), '5');
    await f.locator('[name=qty]').fill('4');
    await f.locator('[name=date]').fill(day(2));
    await page.locator('#drink-save').click();
    await h.waitToast(page, /Saved: Test Alpha 2019\. 1 in cellar\. Freed/);
    let w = await wineOf(page, 'a');
    assert.deepEqual([w.quantity, w.slots.length], [1, 1]);

    await h.nav(page, 'history');
    const item = page.locator('#history-list li', { hasText: 'Alpha' });
    assert.match(await item.innerText(), /Sold ×4 for \$150/);
    assert.match(await page.locator('#history-kpis').innerText(), /\$10 paid for it/, 'sales are not part of what was paid for wine drunk');
    const [csv] = await Promise.all([page.waitForEvent('download'), page.locator('#export-history').click()]);
    const text = fs.readFileSync(await csv.path(), 'utf8');
    assert.match(text.split('\n')[0], /Price received \(total\)/);
    assert.match(text, /Alpha.*,150,/);

    const saved = await h.dbAll(page, 'consumed');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cb-hist-')), 'b.json');
    fs.writeFileSync(file, JSON.stringify({ app: 'cellarbook', version: 1, wines: await h.dbAll(page, 'wines'), consumed: saved, racks: [RACK] }));
    await h.nav(page, 'settings');
    await page.locator('#import-json').setInputFiles(file);
    await h.waitToast(page, /restored/);
    assert.deepEqual((await h.dbAll(page, 'consumed')).find((c) => c.reason === 'sold').received, 150);

    // Fewer bottles: they go back, to the positions they came from.
    await h.nav(page, 'history');
    await item.locator('[data-edit]').click();
    await f.locator('[name=qty]').fill('1');
    await f.locator('[name=notes]').fill('<b>kept one</b>');
    await page.locator('#drink-save').click();
    await h.waitToast(page, /4 in cellar/);
    w = await wineOf(page, 'a');
    assert.deepEqual([w.quantity, w.slots.length], [4, 2]);
    assert.match(await item.innerText(), /<b>kept one<\/b>/);
    await item.locator('[data-undo]').click();
    await h.waitToast(page, /Returned to cellar/);
    assert.equal((await wineOf(page, 'a')).quantity, 5);
  });
});

test('editing: Cancel changes nothing; too many bottles is refused; an entry whose wine is gone can be edited', async () => {
  await h.withApp(async ({ page }) => {
    await open(page, [W('a', 'Alpha', 2)], [E('one', 'a', { rating: 4, notes: 'Plum' }), E('orphan', 'zzz', { date: day(3) })], 'history');
    const f = page.locator('#drink-form');
    await page.locator('[data-edit="one"]').click();
    assert.deepEqual([await f.locator('[name=notes]').inputValue(), await f.locator('[name=rating]').inputValue(), await f.locator('[name=date]').inputValue()], ['Plum', '4', day(1)]);
    await f.locator('[name=qty]').fill('4');
    await page.locator('#drink-save').click();
    assert.equal(await page.locator('#dlg-drink').isVisible(), true);
    await page.locator('#drink-cancel').click();
    assert.equal((await wineOf(page, 'a')).quantity, 2);
    await page.locator('[data-edit="orphan"]').click();
    await f.locator('[name=reason]').selectOption('spoiled');
    await page.locator('#drink-save').click();
    await h.waitToast(page, /Saved/);
    const c = (await h.dbAll(page, 'consumed')).find((x) => x.id === 'orphan');
    assert.deepEqual([c.reason, c.qty, c.date], ['spoiled', 1, day(3)]);
    // The sheet is back to normal for a new bottle.
    await h.nav(page, 'cellar');
    await page.locator('#wine-list [data-dec="a"]').click();
    assert.equal(await page.locator('#drink-title').innerText(), 'Open a bottle');
    assert.equal(await f.locator('[name=qty]').getAttribute('max'), '2');
    await page.getByRole('button', { name: 'Log it' }).click();
    await h.waitToast(page, /1 left/);
  });
});

test('"How was it?": rates the latest bottle with a note, one question at a time', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await open(page, [W('a', 'Alpha', 2)], [E('older', 'a', { date: day(2) }), E('last', 'a', { notes: 'With lamb' })], 'dashboard');
    const card = page.locator('#ask-card');
    await card.waitFor({ state: 'visible' });
    assert.match(await card.innerText(), /How was it\?\s+Test last/);
    await page.locator('#ask-note').fill('Lovely');
    await page.waitForTimeout(50);
    await card.getByRole('button', { name: 'Loved it' }).click();
    await h.waitToast(page, /Saved: 5 stars and your note/);
    assert.equal(await card.isVisible(), false, 'no second question straight away');
    const c = (await h.dbAll(page, 'consumed')).find((x) => x.id === 'last');
    assert.deepEqual([c.rating, c.notes], [5, 'With lamb\nLovely']);
    await page.reload();
    await h.waitBooted(page);
    assert.match(await card.innerText(), /Test older/);
  });
});

test('"How was it?": turned away for good; quiet just after opening; never for sold bottles or samples', async () => {
  await h.withApp(async ({ page }) => {
    await open(page, [W('a', 'Alpha', 2)], [E('older', 'a', { date: day(2) }), E('last', 'a')], 'dashboard');
    const card = page.locator('#ask-card');
    await page.locator('#ask-close').click();
    await card.waitFor({ state: 'hidden' });
    await page.reload();
    await h.waitBooted(page);
    assert.equal(await card.isVisible(), false);
    assert.equal((await h.dbAll(page, 'consumed')).find((x) => x.id === 'last').noAsk, true);

    const at = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
    const shown = async (wines, consumed) => { await open(page, wines, consumed, 'dashboard'); return card.isVisible(); };
    const w = W('a', 'Alpha', 2);
    assert.equal(await shown([w], [E('x', 'a', { loggedAt: at(1), date: day() })]), false);
    assert.equal(await shown([w], [E('x', 'a', { loggedAt: at(5), date: at(5).slice(0, 10) })]), true);
    assert.equal(await shown([w], [E('x', 'a', { reason: 'sold' })]), false);
    assert.equal(await shown([{ ...w, sample: true }], [E('x', 'a')]), false);
    assert.equal(await shown([w], [E('x', 'a', { date: day(9) })]), false);
  });
});

test('large text on a phone: names in History get the full width', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await h.nav(page, 'history');
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      const r = await page.locator('#history-list li').evaluateAll((lis) => lis.map((li) => {
        const box = (s) => li.querySelector(s).getBoundingClientRect();
        const inner = li.getBoundingClientRect().width;
        return { share: box('.h-body').width / inner, buttons: [...li.querySelectorAll('.icon-btn')].every((b) => { const x = b.getBoundingClientRect(); return x.width >= 44 && x.height >= 44; }),
          over: box('.h-date').right - box('.h-acts').left };
      }));
      for (const x of r) assert.ok(x.share > 0.98 && x.buttons && x.over <= 0, `${width}: ${JSON.stringify(x)}`);
      const { sw, iw } = await h.noHorizontalOverflow(page);
      assert.ok(sw <= iw);
    }
  });
});

test('320 wide at 200% text: a long name never pushes Undo or Add details out of sight', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await open(page, [W('a', 'Grande Réserve Particulière des Vieilles Vignes de la Montagne Saint-Estèphe', 3, { slots: [S(0), S(1), S(2)] })]);
    await page.setViewportSize({ width: 320, height: 844 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await drank(page, 'a');
    await page.waitForTimeout(400);
    await page.locator('#dlg-which [data-place]').first().click();
    await page.locator('#toast [data-more]').waitFor();
    await page.waitForTimeout(300);
    const t = await page.locator('#toast').boundingBox();
    for (const s of ['[data-undo]', '[data-more]', '.toast-close']) {
      const b = await page.locator(`#toast ${s}`).boundingBox();
      assert.ok(b.y >= t.y && b.y + b.height <= t.y + t.height + 1 && b.x + b.width <= 320, `${s} ${JSON.stringify([b, t])}`);
    }
  });
});
