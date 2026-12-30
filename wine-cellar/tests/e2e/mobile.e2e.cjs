'use strict';
// Phone viewport smoke test and offline (service worker) boot.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

async function assertNoOverflow(page, where) {
  const { sw, iw } = await h.noHorizontalOverflow(page);
  assert.ok(sw <= iw, `${where}: horizontal overflow (scrollWidth ${sw} > innerWidth ${iw})`);
}

test('phone (390x844): every view, sheet and form fits without horizontal scroll', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await assertNoOverflow(page, 'empty dashboard');
    await h.loadSample(page);
    // Bottom tab bar is visible and usable
    for (const v of ['dashboard', 'cellar', 'add', 'history', 'settings']) {
      const tab = page.locator(`.tabs a[data-view="${v}"]`);
      assert.ok(await tab.isVisible(), `tab ${v} visible`);
      await h.nav(page, v);
      await assertNoOverflow(page, v);
      assert.ok(await page.locator(`#view-${v} h1`).isVisible(), `${v} heading`);
    }
    // Long drink plan list + tiles
    await h.nav(page, 'dashboard');
    for (const t of await h.planCounts(page)) {
      await page.locator(`#plan-tiles [data-bucket="${t.key}"]`).click();
      await assertNoOverflow(page, `plan ${t.key}`);
    }
    // Sheets
    await h.nav(page, 'cellar');
    await page.locator('#f-group').check();
    await assertNoOverflow(page, 'cellar grouped');
    const id = (await h.cellarRows(page))[0].id;
    await page.locator(`#wine-list [data-open="${id}"]`).click();
    await page.locator('#dlg-wine').waitFor({ state: 'visible' });
    await assertNoOverflow(page, 'wine detail');
    const dlgBox = await page.locator('#dlg-wine').boundingBox();
    assert.ok(dlgBox.x >= 0 && dlgBox.x + dlgBox.width <= 390 + 0.5, `detail sheet within viewport: ${JSON.stringify(dlgBox)}`);
    await page.locator('#dlg-wine').getByRole('button', { name: 'Edit' }).click();
    await page.locator('#dlg-wine form').waitFor();
    await assertNoOverflow(page, 'edit form');
    await page.locator('#dlg-wine').getByRole('button', { name: 'Close' }).click();
    await page.locator('#dlg-wine').waitFor({ state: 'hidden' });
    await page.locator(`#wine-list [data-drink="${id}"]`).click();
    await page.locator('#dlg-drink').waitFor({ state: 'visible' });
    await assertNoOverflow(page, 'drink sheet');
    const box = await page.locator('#dlg-drink').boundingBox();
    assert.ok(box.x + box.width <= 390 + 0.5);
    // Primary action reachable on a phone
    assert.ok(await page.getByRole('button', { name: 'Log it' }).isVisible());
    await page.locator('#drink-stars [data-n="3"]').tap();
    await page.getByRole('button', { name: 'Log it' }).tap();
    await page.locator('#dlg-drink').waitFor({ state: 'hidden' });
    await h.waitToast(page, /left\./);
    await assertNoOverflow(page, 'toast');
    // Add form
    await h.nav(page, 'add');
    await page.locator('#manual-entry').tap();
    await assertNoOverflow(page, 'add form');
  });
});

test('offline: after the first visit the app boots from the service worker', async () => {
  await h.withApp({
    serviceWorkers: 'allow',
    // The browser itself logs requests that fail while offline.
    allowConsoleErrors: [/ERR_INTERNET_DISCONNECTED|Failed to load resource/],
  }, async ({ page, ctx }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const bottles = h.num(await h.kpiValue(page, 'Bottles'));
    const sw = await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 50));
      const keys = await caches.keys();
      const shell = keys.find((k) => k.startsWith('cellarbook-shell'));
      return { controlled: !!navigator.serviceWorker.controller, shell, cached: shell ? (await (await caches.open(shell)).keys()).length : 0 };
    });
    assert.ok(sw.controlled, 'page is controlled by the service worker');
    assert.ok(sw.shell && sw.cached >= 10, `shell cache populated: ${JSON.stringify(sw)}`);

    await ctx.setOffline(true);
    await page.reload();
    await h.waitBooted(page);
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), bottles, 'data still there offline');
    await h.nav(page, 'cellar');
    assert.ok((await h.cellarRows(page)).length > 0);
    // A brand-new tab opened offline at a deep link also boots
    const p2 = await ctx.newPage();
    await p2.goto(`${h.baseUrl}/#history`);
    await h.waitBooted(p2);
    assert.ok(await p2.locator('#history-list li').count() > 0);
    // Logging a bottle works offline (local only)
    const id = (await h.cellarRows(page))[0].id;
    await page.locator(`#wine-list [data-drink="${id}"]`).click();
    await page.getByRole('button', { name: 'Log it' }).click();
    await h.waitToast(page, /left\./);
    await ctx.setOffline(false);
  });
});

test('phone at 200% text: Undo is on screen, the wine name has room, nothing overflows', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await assertNoOverflow(page, 'dashboard at 200%');
    await page.locator('#plan-list [data-open]').first().click();
    const name = await page.locator('#dlg-wine-title').boundingBox();
    assert.ok(name.width > 180, `name width ${name.width}`);
    const close = await page.locator('#dlg-wine [data-close]').boundingBox();
    assert.ok(close.y < name.y + 60, 'close button stays at the top');
    await page.locator('#dlg-wine [data-close]').click();
    await page.locator('#plan-list [data-drink]').first().click();
    await page.getByRole('button', { name: 'Log it' }).click();
    const undo = page.locator('#toast [data-undo]');
    await undo.waitFor();
    await page.waitForTimeout(300);
    const u = await undo.boundingBox();
    assert.ok(u.x >= 0 && u.x + u.width <= 390 && u.y >= 0 && u.y + u.height <= 844, JSON.stringify(u));
    await undo.click();
    await h.waitToast(page, /Put back/); // the toast before it is still in the page while the undo is saved
    assert.equal((await h.dbAll(page, 'consumed')).length, await page.evaluate(async () => (await import('./js/sample.js')).SAMPLE_CONSUMED((await import('./js/sample.js')).SAMPLE_WINES.map((w, i) => ({ ...w, id: String(i) }))).length));
  });
});

test('date boxes stay in their column and clear of the box beside them', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const check = async (sel) => {
      const r = await page.locator(sel).evaluate((el) => {
        const box = (e) => e.getBoundingClientRect();
        const a = box(el);
        const others = [...el.form.querySelectorAll('input, select, textarea')].filter((e) => e !== el && box(e).width);
        return {
          appearance: getComputedStyle(el).appearance, over: a.right - box(el.closest('label')).right,
          hits: others.filter((e) => { const b = box(e); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map((e) => e.name),
        };
      });
      assert.equal(r.appearance, 'none', 'iPhone Safari sizes a native date box itself');
      assert.ok(r.over <= 0.5, `${sel} is ${r.over}px wider than its column`);
      assert.deepEqual(r.hits, []);
    };
    await h.nav(page, 'add');
    await check('#add-form-host [name=purchaseDate]');
    await h.nav(page, 'cellar');
    await page.locator('#wine-list [data-drink]').first().click();
    await check('#drink-form [name=date]');
  });
});
