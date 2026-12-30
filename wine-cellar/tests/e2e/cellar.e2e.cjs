'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

const MONTHS = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const nondecreasing = (a) => a.every((v, i) => i === 0 || a[i - 1] <= v);

async function sampleCellar(page) {
  await h.openApp(page);
  await h.loadSample(page);
  await h.nav(page, 'cellar');
}

test('search, type, readiness and location filters', async () => {
  await h.withApp(async ({ page }) => {
    await sampleCellar(page);
    const sample = await h.sampleInfo(page);
    const all = await h.cellarRows(page);
    assert.equal(all.length, sample.list.filter((w) => w.quantity > 0).length);
    assert.match(await page.locator('#cellar-count').innerText(), new RegExp(`${sample.bottles} bottles`, "i"));

    // Search (case-insensitive, matches producer)
    await page.locator('#f-search').fill('  lytton springs ');
    let rows = await h.cellarRows(page);
    assert.deepEqual(rows.map((r) => r.title), sample.list.filter((w) => w.name === 'Lytton Springs').map((w) => `Ridge Lytton Springs ${w.vintage}`));
    // Search by grape and by region
    await page.locator('#f-search').fill('Nebbiolo');
    rows = await h.cellarRows(page);
    assert.ok(rows.length >= 1 && rows.every((r) => /Nebbiolo/i.test(r.text)));
    await page.locator('#f-search').fill('zzzz-no-match');
    assert.equal((await h.cellarRows(page)).length, 0);
    await page.locator('#wine-list').getByText('No wines match these filters').waitFor();
    await page.locator('#wine-list [data-clear-filters]').click();
    assert.equal(await page.locator('#f-search').inputValue(), '');
    assert.equal((await h.cellarRows(page)).length, all.length);

    // Type
    const wines = await h.dbAll(page, 'wines');
    const typeOf = Object.fromEntries(wines.map((w) => [w.id, w.type]));
    for (const t of ['White', 'Sparkling', 'Red']) {
      await page.locator('#f-type').selectOption(t);
      rows = await h.cellarRows(page);
      assert.equal(rows.length, wines.filter((w) => w.type === t && w.quantity > 0).length, `type ${t}`);
      assert.ok(rows.every((r) => typeOf[r.id] === t));
    }
    await page.locator('#f-type').selectOption('');

    // Readiness: each option shows only rows with the matching badge
    const labels = { past: 'Past window', late: 'Drink soon', peak: 'At peak', ready: 'Ready', approaching: 'Nearly ready', 'too-young': 'Hold' };
    let seen = 0;
    for (const [k, label] of Object.entries(labels)) {
      await page.locator('#f-ready').selectOption(k);
      const badges = await page.$$eval('#wine-list li[data-id] .badge', (bs) => bs.map((b) => b.textContent.trim()));
      assert.ok(badges.every((b) => b === label), `${k}: ${badges}`);
      seen += badges.length;
    }
    assert.equal(seen, all.length, 'readiness options partition the cellar');
    await page.locator('#f-ready').selectOption('drink');
    const drink = await page.$$eval('#wine-list li[data-id] .badge', (bs) => bs.map((b) => b.textContent.trim()));
    assert.ok(drink.length > 0 && drink.every((b) => ['Past window', 'Drink soon', 'At peak', 'Ready'].includes(b)));
    await page.locator('#f-ready').selectOption('');

    // Location: options come from the data; each filters to that location
    const locs = await page.$$eval('#f-loc option', (os) => os.map((o) => o.value).filter(Boolean));
    assert.deepEqual(locs, [...new Set(sample.list.map((w) => w.location).filter(Boolean))].sort());
    let total = 0;
    for (const l of locs) {
      await page.locator('#f-loc').selectOption(l);
      rows = await h.cellarRows(page);
      assert.ok(rows.length > 0 && rows.every((r) => r.text.includes(l)), `location ${l}`);
      total += rows.length;
    }
    assert.equal(total, all.length);
    // Combined filters
    await page.locator('#f-loc').selectOption('Wine fridge');
    await page.locator('#f-type').selectOption('White');
    rows = await h.cellarRows(page);
    assert.equal(rows.length, sample.list.filter((w) => w.location === 'Wine fridge' && w.type === 'White').length);
  });
});

test('group by location shows headed groups with correct totals', async () => {
  await h.withApp(async ({ page }) => {
    await sampleCellar(page);
    const sample = await h.sampleInfo(page);
    await page.locator('#f-group').check();
    const heads = await page.$$eval('#wine-list .group-head h2', (hs) => hs.map((x) => x.innerText));
    const locs = [...new Set(sample.list.map((w) => w.location || 'No location'))];
    assert.equal(heads.length, locs.length);
    for (const l of locs) {
      const head = heads.find((x) => x.startsWith(l));
      assert.ok(head, `group ${l}`);
      const n = sample.list.filter((w) => (w.location || 'No location') === l).reduce((s, w) => s + w.quantity, 0);
      assert.match(head, new RegExp(`${n} bottles?`));
    }
  });
});

test('every sort option produces a sane order', async () => {
  await h.withApp(async ({ page }) => {
    await sampleCellar(page);
    // Add one wine now so "recently added" has a clear winner.
    await page.locator('a.btn-primary[href="#add"]').click();
    await page.locator('#add-form-host [name=producer]').fill('Zzz Newest Producer');
    await page.locator('#add-form-host [name=vintage]').fill('2019');
    await page.locator('#add-form-host button[type=submit]').click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);

    const wines = await h.dbAll(page, 'wines');
    const byId = Object.fromEntries(wines.map((w) => [w.id, w]));
    const options = await page.$$eval('#f-sort option', (os) => os.map((o) => o.value));
    assert.deepEqual(options, ['urgency', 'drinkBy', 'producer', 'vintage', 'value', 'added']);
    for (const opt of options) {
      await page.locator('#f-sort').selectOption(opt);
      const rows = await h.cellarRows(page);
      assert.equal(rows.length, wines.filter((w) => w.quantity > 0).length, `${opt}: all rows`);
      if (opt === 'urgency') {
        const dates = rows.map((r) => { const m = r.text.match(/Next bottle by (\w{3}) (\d{4})/); return m ? Number(m[2]) * 12 + MONTHS[m[1]] : Infinity; });
        assert.ok(nondecreasing(dates), `urgency: ${dates}`);
      } else if (opt === 'drinkBy') {
        const ends = rows.map((r) => Number(r.text.match(/Drink (\d{4})–(\d{4})/)[2]));
        assert.ok(nondecreasing(ends), `drinkBy: ${ends}`);
      } else if (opt === 'producer') {
        const titles = rows.map((r) => r.title.replace(/\s+(NV|\d{4})$/, '').toLowerCase());
        assert.ok(nondecreasing(titles), `producer: ${titles}`);
        assert.equal(rows.at(-1).title.startsWith('Zzz Newest Producer'), true);
      } else if (opt === 'vintage') {
        const v = rows.map((r) => { const m = r.title.match(/ (NV|\d{4})(?= (?:Magnum|Half bottle) \(|$)/); return m[1] === 'NV' ? 9999 : Number(m[1]); });
        assert.ok(nondecreasing(v), `vintage: ${v}`);
      } else if (opt === 'value') {
        const vals = rows.map((r) => -(Number(byId[r.id].value) || Number(byId[r.id].purchasePrice) || 0));
        assert.ok(nondecreasing(vals), `value: ${vals}`);
      } else if (opt === 'added') {
        assert.ok(rows[0].title.startsWith('Zzz Newest Producer'), `added: first is ${rows[0].title}`);
      }
    }
  });
});

test('search: words in any order with a total; finished wines offered; history search', async () => {
  await h.withApp(async ({ page }) => {
    await sampleCellar(page);
    const total = page.locator('#list-total');
    assert.ok(await total.isHidden());
    await page.locator('#f-search').fill('estephe montrose chateau');
    assert.equal((await h.cellarRows(page)).length, 1);
    assert.match(await total.innerText(), /^\d+ bottles? of 1 wine shown, worth about \$[\d,]+\.$/);
    const { id } = (await h.cellarRows(page))[0];
    await page.evaluate(async (wid) => {
      const { db } = await import('./js/db.js');
      await db.put('wines', { ...(await db.get('wines', wid)), quantity: 0 });
    }, id);
    await page.reload();
    await h.waitBooted(page);
    await page.locator('#f-search').fill('estephe montrose');
    await page.getByText('1 finished wine matches.').waitFor();
    await page.locator('[data-show-gone]').click();
    assert.equal((await h.cellarRows(page)).length, 1);

    await h.nav(page, 'history');
    const all = await page.locator('#history-list li').count();
    await page.locator('#h-search').fill('chicken tuesday');
    await page.locator('#history-found').filter({ hasText: '1 bottle found.' }).waitFor();
    assert.equal(await page.locator('#history-list li').count(), 1);
    await page.locator('#h-search').fill('');
    await page.waitForFunction((n) => document.querySelectorAll('#history-list li').length === n, all);
  });
});
