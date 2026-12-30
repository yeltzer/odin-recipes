'use strict';
// Sheets and Back, unsaved typing, scroll positions, the wine page's action bar.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

const settle = (page) => page.waitForTimeout(150);
const back = async (page) => { await page.evaluate(() => history.back()); await settle(page); };
const openCount = (page) => page.locator('dialog[open]').count();
const hash = (page) => page.evaluate(() => location.hash);
const y = (page) => page.evaluate(() => Math.round(window.scrollY));
const wine = (page) => page.locator('#dlg-wine');
const drink = (page) => page.locator('#dlg-drink');
/** On the cellar list, reached from the dashboard and scrolled down, with sample wines. */
async function onList(page) {
  await h.openApp(page);
  await h.loadSample(page);
  await h.nav(page, 'cellar');
  await page.evaluate(() => window.scrollTo(0, 500));
  return y(page);
}
async function openWine(page, n = 6) { await page.locator('#wine-list [data-open]').nth(n).click(); await wine(page).waitFor(); await settle(page); return y(page); }
/** Back must now show the page before the list. */
async function backLeaves(page) {
  await back(page);
  assert.ok(await page.locator('#view-dashboard').isVisible(), 'one Back goes to the page before');
}

test('Back, Esc, × and a tap outside ask before typing is lost, and keeping it changes nothing', async () => {
  await h.withApp({ mobile: true }, async ({ page, dialogs }) => {
    await onList(page);
    const outside = () => page.touchscreen.tap(195, 12);
    const ways = { Back: () => back(page), Esc: () => page.keyboard.press('Escape'), 'tap outside': outside };

    const at = await openWine(page);
    await wine(page).locator('[data-act=edit]').click();
    const notes = wine(page).locator('textarea[name=notes]');
    await notes.fill('a note I typed');
    for (const [name, close] of Object.entries({ ...ways, 'Esc again': ways.Esc, '×': () => wine(page).locator('[data-close]').click(), Cancel: () => wine(page).locator('[data-cancel]').click() })) {
      const asked = dialogs.log.length;
      dialogs.answers.push(false);
      await close(); await settle(page);
      assert.equal(dialogs.log.length, asked + 1, `${name} asks once`);
      assert.match(dialogs.log.at(-1).message, /Discard the changes/);
      assert.equal(await notes.inputValue(), 'a note I typed', name);
      assert.equal(await hash(page), '#cellar', name);
    }
    await back(page); // agreed this time
    assert.equal(await openCount(page), 0);
    assert.equal(await y(page), at);

    await page.locator('#wine-list [data-dec]:enabled').nth(6).click();
    await drink(page).locator('.star[data-n="4"]').click(); // stars alone count
    for (const [name, close] of Object.entries({ ...ways, Cancel: () => page.locator('#drink-cancel').click() })) {
      const asked = dialogs.log.length;
      dialogs.answers.push(false);
      await close(); await settle(page);
      assert.equal(dialogs.log.length, asked + 1, `${name} asks once`);
      assert.equal(await drink(page).locator('[name=rating]').inputValue(), '4', name);
    }
    // An address typed or a link followed asks too.
    dialogs.answers.push(false);
    await page.evaluate(() => { location.hash = '#history'; }); await settle(page);
    assert.equal(await hash(page), '#cellar');
    assert.ok(await drink(page).isVisible());
    const consumed = (await h.dbAll(page, 'consumed')).length;
    await page.keyboard.press('Escape'); await settle(page);
    assert.equal(await openCount(page), 0);
    assert.equal((await h.dbAll(page, 'consumed')).length, consumed, 'nothing logged');
    await backLeaves(page);
  });
});

test('a sheet with nothing typed closes without a question, and Back stays on the page', async () => {
  await h.withApp({ mobile: true }, async ({ page, dialogs }) => {
    await onList(page);
    const at = await openWine(page);
    assert.ok(at > 200);
    await back(page);
    assert.equal(await openCount(page), 0);
    assert.equal(await y(page), at, 'same place on the page');
    // The edit form and the drink sheet, untouched.
    await openWine(page);
    await wine(page).locator('[data-act=edit]').click(); await settle(page);
    await back(page);
    assert.equal(await openCount(page), 0);
    await openWine(page);
    await wine(page).locator('[data-close]').click(); await settle(page);
    await page.locator('#wine-list [data-dec]:enabled').first().click(); await settle(page);
    await page.touchscreen.tap(195, 12); await settle(page);
    assert.equal(await openCount(page), 0);
    assert.equal(dialogs.log.length, 0);
    assert.ok(await page.locator('#view-cellar').isVisible());
    await backLeaves(page);
  });
});

test('wine, then edit, then drink: saving and × leave nothing extra to go back through', async () => {
  await h.withApp({ mobile: true }, async ({ page, dialogs }) => {
    await onList(page);
    await openWine(page, 0);
    await wine(page).locator('[data-act=edit]').click();
    await wine(page).locator('[name=location]').fill('Hall');
    await wine(page).getByRole('button', { name: 'Save changes' }).click();
    await wine(page).locator('.facts').waitFor();
    await wine(page).locator('[data-act=drink]').click();
    await h.waitToast(page, /Drank/);
    await page.locator('#toast').getByRole('button', { name: 'Add details' }).click(); await settle(page);
    await back(page); // filled in by the app, not typed: no question
    assert.equal(await openCount(page), 0);
    assert.equal(dialogs.log.length, 0);
    await h.nav(page, 'history');
    await page.locator('#history-list [data-edit]').first().click();
    await drink(page).locator('[name=notes]').fill('lovely');
    dialogs.answers.push(false);
    await back(page);
    assert.equal(dialogs.log.length, 1, 'typing in an entry is asked about');
    assert.equal(await drink(page).locator('[name=notes]').inputValue(), 'lovely');
    await drink(page).getByRole('button', { name: 'Save', exact: true }).click();
    await h.waitToast(page, /Saved/); await settle(page);
    assert.ok((await h.dbAll(page, 'consumed')).some((c) => c.notes === 'lovely'));
    dialogs.log.length = 0;
    await h.nav(page, 'cellar'); await settle(page);
    await openWine(page, 0);
    await wine(page).locator('[data-close]').click(); await settle(page);
    assert.equal(dialogs.log.length, 0, 'saved typing is not asked about');
    await back(page);
    assert.equal(await hash(page), '#history', 'one Back goes to the page before');
  });
});

test('Find in map and links in a sheet take its place in history; a reload leaves no stray entry', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await onList(page);
    await page.evaluate(async () => { const { db } = await import('./js/db.js'); await db.setSetting('racks', [{ id: 'ra', name: 'Rack', kind: 'rack', rows: 6, cols: 6 }]); });
    await page.reload(); await h.waitBooted(page);
    const at = await openWine(page, 4);
    assert.ok(at > 200);
    await wine(page).locator('[data-act=find]').click();
    await page.locator('#map-found:not([hidden])').waitFor(); await settle(page);
    assert.match(await page.evaluate(() => document.activeElement.className), /rk-slot/);
    await back(page);
    assert.ok(await page.locator('#wine-list').isVisible(), 'back to the list');
    assert.equal(await y(page), at, 'where it was left');

    await openWine(page, 4);
    await wine(page).locator('[data-lookup=detail]').click();
    await wine(page).locator('[data-goto-key]').click();
    await page.locator('#view-settings').waitFor(); await settle(page);
    assert.equal(await openCount(page), 0);
    assert.equal(await page.evaluate(() => document.activeElement.id), 's-key');
    await back(page);
    assert.ok(await page.locator('#view-cellar').isVisible());

    await openWine(page, 0);
    await page.reload(); await h.waitBooted(page); await settle(page);
    assert.equal(await openCount(page), 0);
    await backLeaves(page);
  });
});

test('each tab comes back where it was left; a page reached by saving starts at the top', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    const at = await onList(page);
    assert.ok(at > 200, 'the list is long enough to scroll');
    await h.nav(page, 'history');
    assert.equal(await y(page), 0, 'a tab not seen yet starts at the top');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'history-title');
    await h.nav(page, 'cellar');
    assert.equal(await y(page), at);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'cellar-title', 'the heading still gets focus');
    await h.nav(page, 'add');
    await page.locator('#manual-entry').click();
    await page.locator('#add-form-host [name=producer]').fill('Zed Estate');
    await page.locator('#add-form-host [name=vintage]').fill('2019');
    await page.locator('#add-form-host').getByRole('button', { name: 'Add to cellar' }).click();
    await page.locator('#view-cellar').waitFor();
    assert.equal(await y(page), 0);
  });
});

test('the List/Map switch shows which is on', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page, 'cellar');
    const bg = (id) => page.locator(id).evaluate((e) => getComputedStyle(e).backgroundColor);
    const [on, off] = [await bg('#view-toggle-list'), await bg('#view-toggle-map')];
    assert.notEqual(on, off);
    await page.locator('#view-toggle-map').click();
    await page.locator('#cellar-map').waitFor();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400); // the button's own colour fade
    assert.deepEqual([await bg('#view-toggle-list'), await bg('#view-toggle-map')], [off, on]);
  });
});

test('wine page: the main actions stay in view under the content, and scroll with it when text is large', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'cellar');
    for (const [width, height] of [[390, 844], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await openWine(page, 0);
      const box = (s) => wine(page).locator(s).boundingBox();
      for (const act of ['drink', 'edit', 'add']) {
        const b = await box(`[data-act=${act}]`);
        assert.ok(b.y > height * 0.75 && b.y + b.height <= height && b.x >= 0 && b.x + b.width <= width && b.height >= 44, `${act} at ${width}: ${JSON.stringify(b)}`);
      }
      // Everything else ends above the bar, focused controls included.
      await wine(page).locator('[data-act=delete]').focus();
      const [del, bar] = [await box('[data-act=delete]'), await box('.sheet-actions')];
      assert.ok(del.y + del.height <= bar.y, 'a focused control is not behind the bar');
      const top = await wine(page).locator('.sheet-scroll').evaluate((e) => e.scrollTop);
      assert.ok(top > 0);
      const count = Number(await wine(page).locator('.detail-head strong').innerText());
      await wine(page).locator('[data-act=add]').click();
      await wine(page).locator('.detail-head strong').filter({ hasText: String(count + 1) }).waitFor();
      assert.ok(Math.abs(await wine(page).locator('.sheet-scroll').evaluate((e) => e.scrollTop) - top) < 3, '+1 bottle keeps the place');
      await wine(page).locator('[data-close]').click(); await settle(page);
    }
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await openWine(page, 0);
    assert.ok(await wine(page).evaluate((d) => d.classList.contains('bar-scrolls') && d.scrollHeight > d.clientHeight && d.scrollWidth <= d.clientWidth));
    await wine(page).locator('[data-act=edit]').click();
    await wine(page).locator('form').waitFor();
    assert.equal(await wine(page).evaluate((d) => d.classList.contains('has-bar')), false);
  });
});

test('“Which bottle came out?” closes with Back, logging nothing; “Skip to content” stays on the page', async () => {
  await h.withApp({ mobile: true }, async ({ page, dialogs }) => {
    await onList(page);
    await page.evaluate(async () => {
      const { db } = await import('./js/db.js');
      await db.setSetting('racks', [{ id: 'ra', name: 'Rack', kind: 'rack', rows: 2, cols: 4 }]);
      await db.putMany('wines', [{ id: 'two', producer: 'Aaa', name: 'Two places', type: 'Red', vintage: 2020, quantity: 2, sizeMl: 750, createdAt: new Date().toISOString(),
        slots: [{ rackId: 'ra', row: 0, col: 0 }, { rackId: 'ra', row: 1, col: 1 }] }]);
    });
    await page.reload(); await h.waitBooted(page);
    const logged = (await h.dbAll(page, 'consumed')).length;
    await page.locator('#wine-list [data-drink="two"]').click();
    await page.locator('#dlg-which').waitFor(); await settle(page);
    await back(page);
    assert.equal(await openCount(page), 0);
    assert.equal(await hash(page), '#cellar');
    assert.equal((await h.dbAll(page, 'consumed')).length, logged);
    assert.equal(dialogs.log.length, 0);
    await page.locator('.skip-link').focus();
    await page.keyboard.press('Enter');
    assert.equal(await hash(page), '#cellar');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), await page.locator('#view-cellar h1').innerText());
  });
});
