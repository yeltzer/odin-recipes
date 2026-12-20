'use strict';
// Edge cases, scale and known bugs. Tests marked { todo } document open app bugs:
// they run, but a failure doesn't fail the suite. Remove `todo` once fixed.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

const Y = new Date().getFullYear();
const NOW = new Date().toISOString();
let seq = 0;
const W = (o) => ({ id: `edge-${++seq}`, type: 'Red', sizeMl: 750, quantity: 1, createdAt: NOW, updatedAt: NOW, ...o });
const tmpFile = (name, content) => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cellarbook-e2e-')), name);
  fs.writeFileSync(f, content);
  return f;
};
async function restore(page, wines, consumed = []) {
  await h.nav(page, 'settings');
  await page.locator('#import-json').setInputFiles(tmpFile('backup.json', JSON.stringify({ app: 'cellarbook', version: 1, wines, consumed })));
  await h.waitToast(page, /Backup restored/);
  await page.waitForFunction(() => !document.getElementById('view-dashboard').hidden);
}

const EDGE_WINES = () => [
  W({ producer: 'Zero Qty', name: 'Finished', vintage: Y - 5, quantity: 0 }),
  W({ producer: 'NV House', name: 'Brut', type: 'Sparkling', quantity: 3 }),
  W({ producer: '🍷🍇 Émoji Wines 🥂', name: 'Cuvée 🎉', vintage: Y - 2, quantity: 2, location: 'Fridge 🧊' }),
  W({ producer: 'שאטו גולן', name: 'יין אדום', vintage: Y - 4, quantity: 2, location: 'מרתף' }),
  W({ producer: 'مزرعة', name: 'نبيذ أحمر', vintage: Y - 4, quantity: 1 }),
  W({ producer: 'Domaine de la Très Longue Appellation Contrôlée et Protégée', name: 'Cuvée Prestige Réserve Spéciale Vieilles Vignes Hors Classe Grand Cru Monopole', vintage: Y - 6, quantity: 4, location: 'Basement rack A' }),
  W({ producer: '<img src=x onerror="window.__xss=1">', name: '"><script>window.__xss=2</script>', vintage: Y - 1, quantity: 1, location: '<b>bold</b>', notes: '<svg onload="window.__xss=3">' }),
  W({ producer: 'Old', name: 'Ancient', vintage: 1900, quantity: 1 }),
];

test('edge data (0 qty, NV, emoji, RTL, long names, HTML) renders safely everywhere', async () => {
  for (const mobile of [false, true]) {
    await h.withApp({ mobile }, async ({ page }) => {
      await h.openApp(page);
      const wines = EDGE_WINES();
      await restore(page, wines);
      const bottles = wines.reduce((s, w) => s + w.quantity, 0);
      assert.equal(h.num(await h.kpiValue(page, 'Bottles')), bottles);
      const tiles = await h.planCounts(page);
      assert.equal(tiles.reduce((s, t) => s + t.count, 0), bottles);
      await h.nav(page, 'cellar');
      const rows = await h.cellarRows(page);
      assert.equal(rows.length, wines.filter((w) => w.quantity > 0).length, '0-qty wine hidden');
      assert.ok(rows.some((r) => r.title === 'NV House Brut NV'));
      assert.ok(rows.some((r) => r.title.startsWith('🍷🍇 Émoji Wines 🥂 Cuvée 🎉')));
      assert.ok(rows.some((r) => r.title.startsWith('שאטו גולן יין אדום')));
      assert.ok(rows.some((r) => r.title.startsWith('<img src=x')), 'HTML shown as text');
      await page.locator('#f-gone').check();
      assert.ok((await h.cellarRows(page)).some((r) => r.title.startsWith('Zero Qty')));
      await page.locator('#f-search').fill('מרתף');
      assert.equal((await h.cellarRows(page)).length, 1, 'RTL search');
      await page.locator('#f-search').fill('🧊');
      assert.equal((await h.cellarRows(page)).length, 1, 'emoji search');
      await page.locator('#f-search').fill('');
      if (mobile) {
        for (const v of ['dashboard', 'cellar', 'history']) {
          await h.nav(page, v);
          const { sw, iw } = await h.noHorizontalOverflow(page);
          assert.ok(sw <= iw, `${v}: ${sw} > ${iw}`);
        }
        await h.nav(page, 'cellar');
        for (const r of await h.cellarRows(page)) {
          await page.locator(`#wine-list [data-open="${r.id}"]`).click();
          const { sw, iw } = await h.noHorizontalOverflow(page);
          assert.ok(sw <= iw, `detail ${r.title}: ${sw} > ${iw}`);
          await page.keyboard.press('Escape');
          await page.locator('#dlg-wine').waitFor({ state: 'hidden' });
        }
      }
      // Drink the NV wine, check history label
      const nv = (await h.cellarRows(page)).find((r) => r.title === 'NV House Brut NV');
      await page.locator(`#wine-list [data-drink="${nv.id}"]`).click();
      await page.getByRole('button', { name: 'Log it' }).click();
      await h.waitToast(page, /2 left/);
      await h.nav(page, 'history');
      assert.match(await page.locator('#history-list').innerText(), /NV House Brut NV/);
      assert.equal(await page.evaluate(() => window.__xss), undefined, 'no injected script ran');
      assert.equal(await page.locator('main img[src="x"], main script:not([src])').count(), 0);
    });
  }
});

test('a cellar with only finished wines shows zero tiles, not the empty state', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await restore(page, [W({ producer: 'Gone', name: 'A', vintage: Y - 3, quantity: 0 })]);
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), 0);
    const tiles = await h.planCounts(page);
    assert.equal(tiles.length, 5);
    assert.ok(tiles.every((t) => t.count === 0));
    assert.equal(await page.locator('#empty-sample').count(), 0);
  });
});

test('500 wines: import, dashboard and cellar render quickly', async (t) => {
  await h.withApp({ timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    const grapes = ['Cabernet Sauvignon', 'Pinot Noir', 'Riesling', 'Chardonnay', 'Nebbiolo', 'Syrah', 'Tempranillo'];
    let csv = 'Producer,Wine,Vintage,Type,Varietal,Quantity,Location,Price\n';
    let bottles = 0;
    for (let i = 0; i < 500; i++) {
      const q = 1 + (i % 12);
      bottles += q;
      csv += `Producer ${i},Cuvée ${i},${Y - (i % 30)},${i % 5 ? 'Red' : 'White'},${grapes[i % 7]},${q},Rack ${i % 9},${20 + (i % 200)}\n`;
    }
    await h.nav(page, 'settings');
    let t0 = Date.now();
    await page.locator('#import-csv').setInputFiles(tmpFile('500.csv', csv));
    await h.waitToast(page, /Imported 500 wines/);
    await page.waitForFunction(() => document.querySelectorAll('#wine-list li[data-id]').length === 500);
    const importMs = Date.now() - t0;
    t0 = Date.now();
    await h.nav(page, 'dashboard');
    const dashMs = Date.now() - t0;
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), bottles);
    assert.equal((await h.planCounts(page)).reduce((s, x) => s + x.count, 0), bottles);
    t0 = Date.now();
    await h.nav(page, 'cellar');
    const cellarMs = Date.now() - t0;
    t0 = Date.now();
    await page.locator('#f-search').fill('Producer 421');
    const searchMs = Date.now() - t0;
    assert.equal((await h.cellarRows(page)).length, 1);
    await page.locator('#f-search').fill('');
    t0 = Date.now();
    await page.reload();
    await h.waitBooted(page);
    const bootMs = Date.now() - t0;
    t.diagnostic(`500 wines: import ${importMs}ms, dashboard ${dashMs}ms, cellar ${cellarMs}ms, search ${searchMs}ms, reload ${bootMs}ms`);
    // Generous budgets: catch regressions by an order of magnitude, not CI noise.
    assert.ok(dashMs < 3000, `dashboard ${dashMs}ms`);
    assert.ok(cellarMs < 3000, `cellar ${cellarMs}ms`);
    assert.ok(bootMs < 5000, `reload ${bootMs}ms`);
  });
});

test('loading the sample twice asks first', async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const n = (await h.dbAll(page, 'wines')).length;
    await h.nav(page, 'settings');
    dialogs.answers.push(false);
    await page.locator('#load-sample').click();
    await page.waitForTimeout(200);
    assert.equal((await h.dbAll(page, 'wines')).length, n);
    assert.match(dialogs.log.at(-1).message, /Add \d+ sample wines to your existing cellar/);
  });
});

// ---------- Known bugs (todo) ----------

// BUG: buildPlan/scheduleBottles (windows.js) create one Date per bottle, and the cellar's
// "open soonest" sort calls nextOpenDate inside the sort comparator. Render time grows with
// the number of BOTTLES: 1M ≈ 0.9 s, 10M ≈ 8 s, and a typo like 1,000,000,000 runs the tab
// out of memory and crashes it. The wine is saved before the crash, so every later boot
// crashes too: the app is bricked until site data is cleared.
async function addHuge(page, qty) {
  await h.openApp(page);
  await h.nav(page, 'add');
  await page.locator('#manual-entry').click();
  await page.locator('#add-form-host [name=producer]').fill('Typo Estate');
  await page.locator('#add-form-host [name=quantity]').fill(String(qty));
  await page.locator('#add-form-host button[type=submit]').click();
  await page.waitForFunction(() => !document.getElementById('view-cellar').hidden, null, { timeout: 15000 });
}
test('a large bottle count renders fast (cost must not scale with bottles)', { todo: 'BUG: per-bottle scheduling (windows.js scheduleBottles/buildPlan; app.js sort comparator)' }, async () => {
  await h.withApp({ timeout: 20000 }, async ({ page }) => {
    await addHuge(page, 3000000);
    const t0 = Date.now();
    await h.nav(page, 'dashboard');
    const ms = Date.now() - t0;
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), 3e6);
    assert.ok(ms < 1000, `dashboard with one 3,000,000-bottle wine took ${ms}ms`);
  });
});
// Slow (≈1 min while the tab dies), so it only runs with E2E_SLOW=1.
test('an enormous quantity (1e9) does not crash the app',
  process.env.E2E_SLOW ? { todo: 'BUG: tab crashes (out of memory)' } : { skip: 'slow crash repro; set E2E_SLOW=1 (BUG: tab crashes)' },
  async () => {
    await h.withApp({ timeout: 20000 }, async ({ page }) => {
      await addHuge(page, 1000000000);
      await h.nav(page, 'dashboard');
      assert.equal(h.num(await h.kpiValue(page, 'Bottles')), 1e9);
    });
  });

// BUG: dates are stored as local "YYYY-MM-DD" but read back with new Date('YYYY-MM-DD'),
// which is UTC midnight. West of UTC (all of the Americas) every logged date shows one day
// early, a bottle opened on 1 Jan counts toward last year's "Opened in" KPI, and the
// "Bottles opened" chart puts the 1st of a month in the previous month.
// Suspected: app.js renderHistory, fmtDate, openWine mini-history, renderDashboard openedYear, renderCharts.
test('history dates are correct west of UTC', { todo: 'BUG: YYYY-MM-DD parsed as UTC → off by one day in the Americas (app.js)' }, async () => {
  const ctx = await h.browser.newContext({ timezoneId: 'America/Los_Angeles', locale: 'en-US', serviceWorkers: 'block' });
  try {
    await ctx.route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    const page = await ctx.newPage();
    await page.goto(`${h.baseUrl}/#add`);
    await h.waitBooted(page);
    await page.locator('#manual-entry').click();
    await page.locator('#add-form-host [name=producer]').fill('TZ Estate');
    await page.locator('#add-form-host [name=quantity]').fill('3');
    await page.locator('#add-form-host button[type=submit]').click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const id = (await h.cellarRows(page))[0].id;
    await page.locator(`#wine-list [data-drink="${id}"]`).click();
    await page.locator('#drink-form [name=date]').fill(`${Y}-01-01`);
    await page.getByRole('button', { name: 'Log it' }).click();
    await page.locator('#dlg-drink').waitFor({ state: 'hidden' });
    await h.nav(page, 'history');
    const item = await page.locator('#history-list li').first().innerText();
    assert.match(item, new RegExp(`^1\\s+Jan ${Y}`), `history shows ${JSON.stringify(item)}`);
    await h.nav(page, 'dashboard');
    assert.equal(h.num(await h.kpiValue(page, `Opened in ${Y}`)), 1);
  } finally {
    await ctx.close();
  }
});

// BUG: no cross-tab sync. Each tab keeps its own in-memory copy and writes whole records,
// so a stale tab silently overwrites changes made in another tab (lost update).
// Suspected: app.js changeQty / drink dialog close handler write state copies (db.put of a stale object);
// no 'storage'/BroadcastChannel/visibilitychange refresh.
test('two tabs: a stale tab does not overwrite the other tab\'s changes', { todo: 'BUG: lost update across tabs (app.js changeQty/db.put of stale state)' }, async () => {
  await h.withApp(async ({ page, ctx }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'cellar');
    const b = await ctx.newPage();
    await b.goto(`${h.baseUrl}/#cellar`);
    await h.waitBooted(b);
    const row = (await h.cellarRows(page)).find((r) => r.qty >= 3);
    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    await page.getByRole('button', { name: 'Log it' }).click();
    await h.waitToast(page, /left\./); // tab A: qty - 1
    await b.locator(`#wine-list [data-inc="${row.id}"]`).click();
    await h.waitToast(b, /in cellar/); // tab B (stale): qty + 1
    const w = (await h.dbAll(page, 'wines')).find((x) => x.id === row.id);
    assert.equal(Number(w.quantity), row.qty, 'net change should be 0 (−1 in A, +1 in B)');
  });
});

// BUG (low): on desktop, very long text pushes the layout wider than the window.
// - #f-loc <select> grows to fit its longest location name (cellar view scrolls sideways).
// - The detail sheet's facts <dd> don't wrap long unbroken values (sheet scrolls sideways).
// Suspected: css/styles.css (.filters select needs max-width/min-width:0; .facts dd needs overflow-wrap:anywhere).
test('desktop: very long location/text does not cause horizontal overflow', { todo: 'BUG: long location widens #f-loc and detail facts (styles.css)' }, async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await restore(page, [W({ producer: 'Long', name: 'Location', vintage: Y - 3, quantity: 1, location: 'Loc'.repeat(80), region: 'R'.repeat(200) })]);
    await h.nav(page, 'cellar');
    let { sw, iw } = await h.noHorizontalOverflow(page);
    assert.ok(sw <= iw, `cellar ${sw} > ${iw}`);
    await page.locator('#wine-list [data-open]').first().click();
    const d = await page.locator('#dlg-wine').evaluate((el) => [el.scrollWidth, el.clientWidth]);
    assert.ok(d[0] <= d[1], `detail sheet ${d[0]} > ${d[1]}`);
    ({ sw, iw } = await h.noHorizontalOverflow(page));
    assert.ok(sw <= iw);
  });
});

// BUG (low): restoring a backup doesn't validate records (js/sanitize.js exists but isn't used
// by the restore path): a fractional quantity shows "2.5 bottles" and a string "abc" quantity
// becomes NaN in places. Suspected: app.js #import-json handler.
test('restore validates quantities in a backup', { todo: 'BUG: JSON restore not sanitized (app.js import-json)' }, async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await restore(page, [
      W({ producer: 'Frac', name: 'A', vintage: Y - 3, quantity: 2.5 }),
      W({ producer: 'Neg', name: 'B', vintage: Y - 3, quantity: -3 }),
      W({ producer: 'Str', name: 'C', vintage: Y - 3, quantity: '4' }),
    ]);
    const v = await h.kpiValue(page, 'Bottles');
    assert.match(v, /^\d[\d,]*$/, `integer bottle count, got ${v}`);
    assert.ok([6, 7].includes(h.num(v)), `bottles ${v}`);
  });
});
