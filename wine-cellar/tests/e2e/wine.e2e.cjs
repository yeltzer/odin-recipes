'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

const Y = new Date().getFullYear();

async function addManual(page, fields) {
  await h.nav(page, 'add');
  await page.locator('#manual-entry').click();
  const form = page.locator('#add-form-host form');
  for (const [k, v] of Object.entries(fields)) {
    const el = form.locator(`[name="${k}"]`);
    if ((await el.evaluate((e) => e.tagName)) === 'SELECT') await el.selectOption(String(v));
    else await el.fill(String(v));
  }
  return form;
}

test('manual add shows the window estimate and saves to the cellar', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    const form = await addManual(page, { producer: 'E2E Estate', name: 'Barolo Riserva', vintage: Y - 5, varietal: 'Nebbiolo', appellation: 'Barolo', region: 'Piedmont', country: 'Italy', quantity: 3, location: 'Rack Z', purchasePrice: 80 });
    const est = form.locator('.window-est');
    await page.waitForTimeout(400); // estimate refresh is debounced
    await est.filter({ hasText: /Leave blank to use our estimate: \d{4}–\d{4}/ }).waitFor();
    const [, from, to] = (await est.innerText()).match(/(\d{4})–(\d{4})/).map(Number);
    assert.ok(from >= Y - 5 && to > from, `estimate ${from}–${to}`);
    assert.equal(await form.locator('[name=drinkFrom]').getAttribute('placeholder'), String(from));
    // Typing a manual window switches the hint to "Use estimate"
    await form.locator('[name=drinkFrom]').fill(String(Y));
    await form.locator('[name=drinkBy]').fill(String(Y + 3));
    await est.filter({ hasText: 'Use estimate' }).waitFor();
    await est.getByRole('button', { name: 'Use estimate' }).click();
    assert.equal(await form.locator('[name=drinkFrom]').inputValue(), '');
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    await h.waitToast(page, /Added E2E Estate Barolo Riserva/);
    const rows = await h.cellarRows(page);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].qty, 3);
    assert.match(rows[0].text, new RegExp(`Drink ${from}–${to} \\(estimated\\)`));
    assert.match(rows[0].text, /Rack Z/);
    const [w] = await h.dbAll(page, 'wines');
    assert.equal(w.vintage, Y - 5);
    assert.equal(w.purchasePrice, 80);
    assert.equal(w.windowSource, '');
    // The next visit to Add starts with a fresh form
    await h.nav(page, 'add');
    assert.equal(await page.locator('#add-form-host [name=producer]').inputValue(), '');
  });
});

test('manual window, NV wines, validation and duplicate merge', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    let form = await addManual(page, {});
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await h.waitToast(page, /Add a producer or wine name/);
    assert.equal(await page.locator('#toast').getAttribute('class').then((c) => /error/.test(c)), true);

    form = await addManual(page, { producer: 'Bollinger', name: 'Special Cuvée', type: 'Sparkling', quantity: 2, drinkFrom: Y, drinkBy: Y + 2 });
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    let rows = await h.cellarRows(page);
    assert.match(rows[0].title, /Bollinger Special Cuvée NV$/);
    assert.match(rows[0].text, new RegExp(`Drink ${Y}–${Y + 2}(?! \\(est)`));
    assert.equal((await h.dbAll(page, 'wines'))[0].windowSource, 'manual');

    // Same wine again → duplicate notice → merge
    form = await addManual(page, { producer: 'bollinger ', name: 'Special Cuvee', type: 'Sparkling', quantity: 3 });
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    const dup = form.locator('.dup-notice');
    await dup.waitFor({ state: 'visible' });
    assert.match(await dup.innerText(), /You already have/);
    await dup.getByRole('button', { name: /Add 3 bottles to it/ }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    rows = await h.cellarRows(page);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].qty, 5);

    // ...or save as a separate entry
    form = await addManual(page, { producer: 'Bollinger', name: 'Special Cuvée', type: 'Sparkling', quantity: 1 });
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await form.locator('.dup-notice').getByRole('button', { name: 'Save as a separate entry' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    assert.equal((await h.cellarRows(page)).length, 2);
  });
});

test('wine detail: open, edit, save, +1, cancel delete, delete', async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'cellar');
    const rows = await h.cellarRows(page);
    const target = rows[0];
    const dlg = page.locator('#dlg-wine');

    await page.locator(`#wine-list [data-open="${target.id}"]`).click();
    await dlg.waitFor({ state: 'visible' });
    const title = await page.locator('#dlg-wine-title').innerText();
    assert.ok(target.title.startsWith(title), `${target.title} / ${title}`);
    assert.ok(await dlg.locator('.winbar[role=img]').count(), 'window timeline');
    assert.ok(await dlg.locator('dl.facts dt').count() >= 3, 'facts');

    // +1 bottle stays in the sheet
    await dlg.getByRole('button', { name: '+1 bottle' }).click();
    await dlg.getByText(`${target.qty + 1} in cellar`, { exact: false }).waitFor();

    // Edit → change name + location → save → detail shows new values
    await dlg.getByRole('button', { name: 'Edit' }).click();
    const form = dlg.locator('form');
    await form.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.name), 'producer');
    // Cancel returns to the detail without saving
    await form.locator('[name=name]').fill('Should not save');
    await form.getByRole('button', { name: 'Cancel' }).click();
    await dlg.locator('#dlg-wine-title').filter({ hasText: title }).waitFor();
    await dlg.getByRole('button', { name: 'Edit' }).click();
    await form.locator('[name=name]').fill('Edited Cuvée');
    await form.locator('[name=location]').fill('Edited Rack');
    await form.locator('[name=notes]').fill('edited <b>notes</b>');
    await form.getByRole('button', { name: 'Save changes' }).click();
    await dlg.locator('#dlg-wine-title').filter({ hasText: 'Edited Cuvée' }).waitFor();
    assert.match(await dlg.innerText(), /Edited Rack/);
    assert.equal(await dlg.locator('.notes').innerText(), 'edited <b>notes</b>', 'notes are escaped, not HTML');
    const saved = (await h.dbAll(page, 'wines')).find((w) => w.id === target.id);
    assert.equal(saved.name, 'Edited Cuvée');
    assert.equal(saved.quantity, target.qty + 1);
    await dlg.getByRole('button', { name: 'Close' }).click();
    await dlg.waitFor({ state: 'hidden' });
    assert.ok((await h.cellarRows(page)).find((r) => r.id === target.id).title.includes('Edited Cuvée'), 'row re-rendered');

    // Delete: dismiss confirm keeps it; accept removes it
    await page.locator(`#wine-list [data-open="${target.id}"]`).click();
    dialogs.answers.push(false);
    await dlg.getByRole('button', { name: 'Delete' }).click();
    assert.ok(await dlg.isVisible());
    assert.equal((await h.dbAll(page, 'wines')).some((w) => w.id === target.id), true);
    dialogs.answers.push(true);
    await dlg.getByRole('button', { name: 'Delete' }).click();
    await dlg.waitFor({ state: 'hidden' });
    await h.waitToast(page, /Deleted/);
    assert.equal((await h.dbAll(page, 'wines')).some((w) => w.id === target.id), false);
    assert.equal((await h.cellarRows(page)).some((r) => r.id === target.id), false);
    assert.match(dialogs.log.at(-1).message, /can’t be undone/);
  });
});

test('deleting a wine removes its history entries too', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const consumed = await h.dbAll(page, 'consumed');
    const wineId = consumed[0].wineId;
    const n = consumed.filter((c) => c.wineId === wineId).length;
    await h.nav(page, 'cellar');
    await page.locator('#f-gone').check();
    await page.locator(`#wine-list [data-open="${wineId}"]`).click();
    assert.ok(await page.locator('#dlg-wine .mini-history li').count() >= n);
    await page.locator('#dlg-wine').getByRole('button', { name: 'Delete' }).click();
    await page.locator('#dlg-wine').waitFor({ state: 'hidden' });
    assert.equal((await h.dbAll(page, 'consumed')).filter((c) => c.wineId === wineId).length, 0);
    assert.equal((await h.dbAll(page, 'consumed')).length, consumed.length - n);
  });
});

// Regression: Esc closed the edit sheet and threw away unsaved edits. The dialog's
// 'cancel' event now asks first when the form has changes.
test('Esc in the edit form does not silently discard typed changes', async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'cellar');
    const id = (await h.cellarRows(page))[0].id;
    await page.locator(`#wine-list [data-open="${id}"]`).click();
    await page.locator('#dlg-wine').getByRole('button', { name: 'Edit' }).click();
    await page.locator('#dlg-wine [name=notes]').fill('a long tasting note I typed');
    dialogs.answers.push(false); // if the app asks "discard changes?", say no
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const open = await page.locator('#dlg-wine').evaluate((d) => d.open);
    assert.ok(open || dialogs.log.length > 0, 'edits were discarded without a prompt');
  });
});

test('a second purchase: what would be lost is said, a separate entry suggested; History shows what was paid', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    const save = async (v) => { const f = await addManual(page, v); await f.getByRole('button', { name: 'Add to cellar' }).click(); return f; };
    await save({ producer: 'Ridge', name: 'Monte Bello', vintage: 2016, quantity: 3, purchasePrice: 100, value: 250, location: 'Home', purchaseDate: '2023-04-01' });
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);

    // Only the date differs: adding is still the suggestion, but it says the date is lost.
    let form = await save({ producer: 'Ridge', name: 'Monte Bello', vintage: 2016, quantity: 1, purchasePrice: 100, location: 'Home', purchaseDate: '2024-04-01' });
    let dup = form.locator('.dup-notice');
    await dup.waitFor({ state: 'visible' });
    assert.match(await dup.innerText(), /different purchase date\. Adding to the entry you have won’t keep that/);
    assert.match(await dup.locator('.btn-primary').innerText(), /Add 1 bottle to it/);

    form = await save({ producer: 'Ridge', name: 'Monte Bello', vintage: 2016, quantity: 6, purchasePrice: 220, location: 'Offsite', purchaseDate: '2025-04-01' });
    dup = form.locator('.dup-notice');
    await dup.waitFor({ state: 'visible' });
    assert.match(await dup.innerText(), /different price \(\$220, not \$100\), location and purchase date/);
    await dup.locator('.btn-primary').filter({ hasText: 'Save as a separate entry' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const wines = await h.dbAll(page, 'wines');
    assert.deepEqual(wines.map((w) => [w.quantity, w.purchasePrice, w.location]).sort((a, b) => a[0] - b[0]), [[3, 100, 'Home'], [6, 220, 'Offsite']]);

    // More of the second purchase goes to the second entry.
    form = await save({ producer: 'Ridge', name: 'Monte Bello', vintage: 2016, quantity: 1, purchasePrice: 220, location: 'Offsite', purchaseDate: '2025-04-01' });
    dup = form.locator('.dup-notice');
    await dup.waitFor({ state: 'visible' });
    assert.match(await dup.innerText(), /6 in cellar, Offsite/);
    assert.doesNotMatch(await dup.innerText(), /different/);
    await dup.getByRole('button', { name: /Add 1 bottle to it/ }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);

    // Opening one: $100 was paid, whatever it is worth now.
    await page.locator('.wine-row', { hasText: 'Home' }).locator('[data-drink]').first().click();
    await page.getByRole('button', { name: 'Log it' }).click();
    await page.waitForTimeout(300);
    const [c] = await h.dbAll(page, 'consumed');
    assert.deepEqual([c.paid, c.price], [100, 250]);
    await h.nav(page, 'history');
    assert.match(await page.locator('#history-kpis').innerText(), /\$100 paid for it/);
  });
});

test('no year: asked once before saving; sparkling wine and "NV" in the name are not asked', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    const ask = (f) => f.locator('.dup-notice');
    const form = await addManual(page, { producer: 'Smith Family', name: 'Backyard Red' });
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await ask(form).waitFor({ state: 'visible' });
    assert.match(await ask(form).innerText(), /Which year is it\?/);
    assert.equal((await h.dbAll(page, 'wines')).length, 0);
    await ask(form).getByRole('button', { name: 'Add the year' }).click();
    assert.equal(await page.evaluate(() => document.activeElement.name), 'vintage');
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await ask(form).getByRole('button', { name: 'It has no year' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    assert.equal((await h.dbAll(page, 'wines')).length, 1);
    const nv = await addManual(page, { producer: 'Smith Family', name: 'House White NV' });
    await nv.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    assert.equal((await h.dbAll(page, 'wines')).length, 2);
  });
});

test('short form: a wine and a year are enough; "Save and add next" keeps place and date', async () => {
  await h.withApp({ shortForm: true, mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const form = page.locator('#add-form-host form');
    assert.ok(await form.locator('[name=purchasePrice]').isHidden());
    await form.locator('summary').click();
    await form.locator('[name=purchaseDate]').fill('2025-03-04');
    await form.locator('summary').click();
    await page.locator('#ref-search-input').fill('kim crawford sauvignon blanc');
    await page.locator('#ref-search-list li').first().click();
    await form.locator('[name=vintage]').fill('2024');
    await form.locator('[name=location]').fill('Kitchen');
    await form.locator('.more-sum').filter({ hasText: /Drink 20\d\d–20\d\d/ }).waitFor();
    await form.getByRole('button', { name: 'Save and add next' }).click();
    await h.waitToast(page, /Added Kim Crawford Sauvignon Blanc\. Ready for the next one/);
    assert.ok(await page.locator('#view-add').isVisible());
    assert.equal(await form.locator('[name=producer]').inputValue(), '');
    assert.equal(await form.locator('[name=location]').inputValue(), 'Kitchen');
    assert.equal(await form.locator('[name=purchaseDate]').inputValue(), '2025-03-04');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'ref-search-input');

    // The year question comes up here too, and the answer still leads to the next bottle.
    await form.locator('[name=producer]').fill('Smith Family');
    await form.getByRole('button', { name: 'Save and add next' }).click();
    await form.getByRole('button', { name: 'It has no year' }).click();
    await h.waitToast(page, /Added Smith Family\. Ready/);
    const wines = await h.dbAll(page, 'wines');
    assert.deepEqual(wines.map((w) => [w.location, w.purchaseDate]), [['Kitchen', '2025-03-04'], ['Kitchen', '2025-03-04']]);

    // A problem inside the closed part opens it.
    await form.locator('[name=producer]').fill('Third');
    await form.locator('[name=vintage]').fill('2020');
    await form.locator('[name=drinkBy]').evaluate((e) => { e.value = '99999'; });
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    assert.ok(await form.locator('[name=drinkBy]').isVisible());
    assert.equal((await h.dbAll(page, 'wines')).length, 2);
  });
});
