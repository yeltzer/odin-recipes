'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

test('boots empty, then sample cellar fills KPIs and the 5 plan tiles', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    assert.equal(await page.locator('#kpis .kpi').count(), 4);
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), 0);
    assert.equal(await page.locator('#plan-tiles [data-bucket]').count(), 0);
    await page.locator('#plan-list').getByText('Your cellar is empty').waitFor();
    assert.ok(await page.locator('#empty-sample').isVisible());

    await h.loadSample(page);
    const sample = await h.sampleInfo(page);
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), sample.bottles);
    const sub = await page.locator('#kpis .kpi', { hasText: 'Bottles' }).first().locator('.kpi-sub').innerText();
    assert.match(sub, new RegExp(`^${sample.wines} wines$`));
    const est = h.num(await h.kpiValue(page, 'Estimated value'));
    assert.ok(est > 0, 'estimated value > 0');
    const ready = h.num(await h.kpiValue(page, 'Ready to drink'));
    assert.ok(ready > 0 && ready <= sample.bottles);

    const tiles = await h.planCounts(page);
    assert.deepEqual(tiles.map((t) => t.key), ['overdue', 'thisQ', 'nextQ', 'year', 'later']);
    assert.equal(tiles.reduce((s, t) => s + t.count, 0), sample.bottles, 'plan tile counts sum to total bottles');
    assert.equal(tiles.filter((t) => t.selected).length, 1, 'exactly one tile selected');
    // Default tile: "Past window" if it has bottles (they need opening now), else
    // "This quarter", else the first tile with bottles.
    const by = Object.fromEntries(tiles.map((t) => [t.key, t.count]));
    const expected = by.overdue ? 'overdue' : by.thisQ ? 'thisQ' : tiles.find((t) => t.count > 0).key;
    assert.equal(tiles.find((t) => t.selected).key, expected);
    // The sample is designed so the dashboard has something to show in several buckets.
    assert.ok(tiles.filter((t) => t.count > 0).length >= 3, `buckets with bottles: ${JSON.stringify(tiles)}`);
    // Charts & picks rendered
    assert.ok(await page.locator('#picks [data-open]').count() > 0, 'tonight picks');
    assert.ok(await page.locator('#chart-mix').innerText(), 'mix chart has content');
    assert.ok(await page.locator('#chart-timeline svg, #chart-timeline [role=img]').count() > 0, 'timeline chart');
  });
});

test('plan tiles switch the list (mouse and arrow keys)', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const tiles = await h.planCounts(page);
    for (const t of tiles) {
      await page.locator(`#plan-tiles [data-bucket="${t.key}"]`).click();
      const now = await h.planCounts(page);
      assert.deepEqual(now.filter((x) => x.selected).map((x) => x.key), [t.key]);
      assert.equal(await page.locator('#plan-list').getAttribute('aria-labelledby'), `plan-tab-${t.key}`);
      const items = page.locator('#plan-list li[data-id]');
      if (t.count === 0) {
        assert.equal(await items.count(), 0);
        assert.ok((await page.locator('#plan-list').innerText()).trim().length > 0, 'empty hint shown');
      } else {
        assert.ok(await items.count() > 0, `${t.key} has items`);
        // "N of M" per item adds up to the tile count
        const sum = await page.$$eval('#plan-list .plan-qty strong', (els) => els.reduce((s, e) => s + Number(e.textContent.replace(/[^0-9]/g, '')), 0));
        assert.equal(sum, t.count, `${t.key} items add up to the tile count`);
        assert.equal(await page.locator('#plan-list [data-drink]').count(), await items.count());
      }
    }
    // Keyboard: focus first tile, ArrowRight moves selection + focus, End goes last, wraps.
    await page.locator('#plan-tiles [data-bucket="overdue"]').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.bucket), 'thisQ');
    assert.equal(await page.locator('#plan-tiles [data-bucket="thisQ"]').getAttribute('aria-selected'), 'true');
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.bucket), 'later');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.bucket), 'overdue');
  });
});

test('food chips change tonight\'s picks; chart tables toggle', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const chips = await page.$$eval('#food-chips [data-food]', (cs) => cs.map((c) => c.dataset.food));
    assert.ok(chips.length >= 5);
    for (const f of chips) {
      await page.locator(`#food-chips [data-food="${f}"]`).click();
      assert.equal(await page.locator(`#food-chips [data-food="${f}"]`).getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('#food-chips [aria-pressed="true"]').count(), 1);
      const n = await page.locator('#picks li:not(.pick-more)').count();
      assert.ok(n >= 1 && n <= 4, `picks for ${f}: ${n}`);
    }
    // Celebration → only sparkling wines
    await page.locator('#food-chips [data-food="celebrate"]').click();
    const picks = await page.$$eval('#picks [data-open]', (bs) => bs.map((b) => b.dataset.open));
    const wines = await h.dbAll(page, 'wines');
    for (const id of picks) assert.equal(wines.find((w) => w.id === id).type, 'Sparkling');

    const toggle = page.locator('[data-toggle-table="timeline"]');
    assert.equal(await page.locator('#table-timeline').isHidden(), true);
    await toggle.click();
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.ok(await page.locator('#table-timeline table').isVisible());
    await toggle.click();
    assert.equal(await page.locator('#table-timeline').isHidden(), true);
  });
});

test('back/forward navigation switches views and closes open sheets', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'cellar');
    await h.nav(page, 'history');
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    await page.locator('#wine-list [data-open]').first().click();
    await page.locator('#dlg-wine[open]').waitFor();
    await page.evaluate(() => history.back());
    await page.waitForFunction(() => !document.querySelector('dialog[open]'));
    assert.ok(await page.locator('#view-cellar').isVisible(), 'back closes the sheet and stays on the page');
    await page.goBack();
    await page.waitForFunction(() => !document.getElementById('view-dashboard').hidden);
    await page.goForward();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    assert.equal(await page.locator('.tabs a[aria-current="page"]').getAttribute('data-view'), 'cellar');
    // Unknown hash falls back to the dashboard
    await page.evaluate(() => { location.hash = '#nope'; });
    await page.waitForFunction(() => !document.getElementById('view-dashboard').hidden);
  });
});

test("tonight: one bottle, not a faded one; Not this one moves on; a group is told how many bottles", async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const main = page.locator('#picks .pick-main');
    assert.equal(await page.locator('#picks .pick:visible').count(), 1);
    assert.doesNotMatch(await main.innerText(), /may be tired/);
    const first = await main.getAttribute('data-id');
    await main.getByRole('button', { name: 'Not this one' }).click();
    assert.notEqual(await main.getAttribute('data-id'), first);
    await page.locator('#pick-people').selectOption('6');
    assert.equal(await main.getByText(/6 people need about 3 bottles; you have \d+/).count(), 1);
    await page.locator('[data-pick-more]').click();
    assert.equal(await page.locator('#picks .pick:visible').count(), 4);
    // The pick comes before the plan on the page.
    const y = async (s) => (await page.locator(s).boundingBox()).y;
    assert.ok(await y('#pick-title') < await y('#plan-title'));
    await main.getByRole('button', { name: /Open this one/ }).click();
    await page.locator('#dlg-drink').waitFor({ state: 'visible' });
  });
});
