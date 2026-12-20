'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

async function qtyOf(page, id) {
  const wines = await h.dbAll(page, 'wines');
  return Number(wines.find((w) => w.id === id).quantity);
}

/** First cellar row with at least `min` bottles. */
async function pickRow(page, min = 2) {
  await h.nav(page, 'cellar');
  const rows = await h.cellarRows(page);
  const row = rows.find((r) => r.qty >= min);
  assert.ok(row, `a wine with >= ${min} bottles`);
  return row;
}

test('open a bottle with rating + notes: quantity drops, history logged, Undo restores', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const before = (await h.dbAll(page, 'consumed')).length;
    const bottlesBefore = h.num(await h.kpiValue(page, 'Bottles'));
    const row = await pickRow(page);

    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    const dlg = page.locator('#dlg-drink');
    await dlg.waitFor({ state: 'visible' });
    assert.match(await page.locator('#drink-wine').innerText(), new RegExp(`${row.qty} in cellar`));
    // Date defaults to today and qty to 1
    assert.equal(await page.locator('#drink-form [name=qty]').inputValue(), '1');
    assert.match(await page.locator('#drink-form [name=date]').inputValue(), /^\d{4}-\d{2}-\d{2}$/);
    await page.locator('#drink-stars [data-n="4"]').click();
    assert.equal(await page.locator('#drink-form [name=rating]').inputValue(), '4');
    assert.equal(await page.locator('#drink-stars [aria-checked="true"]').getAttribute('data-n'), '4');
    await page.locator('#drink-form [name=occasion]').fill('E2E dinner');
    await page.locator('#drink-form [name=notes]').fill('Cassis, cedar, long finish — e2e');
    await page.getByRole('button', { name: 'Log it' }).click();
    await dlg.waitFor({ state: 'hidden' });

    await h.waitToast(page, /left\./);
    assert.equal(await qtyOf(page, row.id), row.qty - 1);
    const rowsAfter = await h.cellarRows(page);
    assert.equal(rowsAfter.find((r) => r.id === row.id).qty, row.qty - 1, 'row quantity updated in place');
    const consumed = await h.dbAll(page, 'consumed');
    assert.equal(consumed.length, before + 1);
    const entry = consumed.find((c) => c.notes === 'Cassis, cedar, long finish — e2e');
    assert.ok(entry, 'history entry saved');
    assert.equal(entry.rating, 4);
    assert.equal(entry.wineId, row.id);
    assert.equal(entry.occasion, 'E2E dinner');
    assert.equal(entry.reason, 'drank');

    // Undo from the toast
    await page.locator('#toast').getByRole('button', { name: 'Undo' }).click();
    await h.waitToast(page, /Put back/);
    assert.equal(await qtyOf(page, row.id), row.qty);
    assert.equal((await h.dbAll(page, 'consumed')).length, before);
    await h.nav(page, 'dashboard');
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), bottlesBefore);
  });
});

test('history shows the entry with notes and stars; ↩ returns it to the cellar', async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const row = await pickRow(page);
    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    await page.locator('#drink-form [name=reason]').selectOption('gifted');
    await page.locator('#drink-form [name=qty]').fill('2');
    await page.locator('#drink-stars [data-n="5"]').click();
    await page.locator('#drink-form [name=notes]').fill('Gift to neighbours');
    await page.getByRole('button', { name: 'Log it' }).click();
    await h.waitToast(page, /Gifted 2 bottles/);
    assert.equal(await qtyOf(page, row.id), row.qty - 2);

    await h.nav(page, 'history');
    const item = page.locator('#history-list li', { hasText: 'Gift to neighbours' });
    await item.waitFor();
    assert.match(await item.innerText(), /Gifted ×2/);
    assert.equal(await item.locator('[role=img][aria-label="5 of 5 stars"]').count(), 1);
    dialogs.answers.push(true);
    await item.locator('[data-undo]').click();
    await h.waitToast(page, /Returned to cellar/);
    assert.equal(await qtyOf(page, row.id), row.qty);
    assert.equal(await page.locator('#history-list li', { hasText: 'Gift to neighbours' }).count(), 0);
    assert.equal(dialogs.log.at(-1).type, 'confirm');
  });
});

test('Esc, Cancel and backdrop close the drink dialog without logging', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const row = await pickRow(page);
    const before = (await h.dbAll(page, 'consumed')).length;
    const dlg = page.locator('#dlg-drink');

    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    await dlg.waitFor({ state: 'visible' });
    await page.locator('#drink-form [name=notes]').fill('should not be saved');
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'hidden' });

    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    await dlg.waitFor({ state: 'visible' });
    // Re-opening resets the form
    assert.equal(await page.locator('#drink-form [name=notes]').inputValue(), '');
    await page.locator('#drink-cancel').click();
    await dlg.waitFor({ state: 'hidden' });

    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    await dlg.waitFor({ state: 'visible' });
    await page.mouse.click(5, 5); // outside the sheet
    await dlg.waitFor({ state: 'hidden' });

    await page.waitForTimeout(150);
    assert.equal(await qtyOf(page, row.id), row.qty);
    assert.equal((await h.dbAll(page, 'consumed')).length, before);
  });
});

test('+ adds a bottle, − opens the drink dialog; last bottle → finished', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'cellar');
    const rows = await h.cellarRows(page);
    const one = rows.find((r) => r.qty === 1);
    assert.ok(one, 'a wine with a single bottle');

    await page.locator(`#wine-list [data-inc="${one.id}"]`).click();
    await h.waitToast(page, /2 in cellar/);
    assert.equal(await qtyOf(page, one.id), 2);
    assert.equal((await h.cellarRows(page)).find((r) => r.id === one.id).qty, 2);

    // − logs a bottle out via the dialog (so history stays complete)
    await page.locator(`#wine-list [data-dec="${one.id}"]`).click();
    await page.locator('#dlg-drink').waitFor({ state: 'visible' });
    await page.locator('#drink-form [name=qty]').fill('2');
    await page.getByRole('button', { name: 'Log it' }).click();
    await h.waitToast(page, /0 left/);
    assert.equal(await qtyOf(page, one.id), 0);
    // Finished wines are hidden unless "Show finished"
    assert.equal((await h.cellarRows(page)).some((r) => r.id === one.id), false);
    await page.locator('#f-gone').check();
    const gone = page.locator(`#wine-list li[data-id="${one.id}"]`);
    await gone.waitFor();
    assert.match(await gone.innerText(), /Finished/);
    assert.equal(await gone.locator('[data-drink]').isDisabled(), true);
    assert.equal(await gone.locator('[data-dec]').isDisabled(), true);
  });
});

test('quantity in the dialog is capped at bottles in cellar', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const row = await pickRow(page, 2);
    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    assert.equal(await page.locator('#drink-form [name=qty]').getAttribute('max'), String(row.qty));
    // Typing more than in stock: the browser blocks submit (max constraint), nothing logged.
    await page.locator('#drink-form [name=qty]').fill(String(row.qty + 5));
    await page.getByRole('button', { name: 'Log it' }).click();
    assert.ok(await page.locator('#dlg-drink').isVisible(), 'dialog stays open on invalid qty');
    await page.locator('#drink-cancel').click();
    assert.equal(await qtyOf(page, row.id), row.qty);
  });
});

// BUG: on desktop a double click on "Open" opens the drink sheet and the second click
// lands on the ::backdrop, so the sheet closes at once (setupDialogs → onBackdrop in app.js).
test('double click on Open leaves the drink dialog open', { todo: 'BUG: second click hits the backdrop and closes the sheet' }, async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const row = await pickRow(page, 3);
    await page.locator(`#wine-list [data-drink="${row.id}"]`).dblclick();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#dlg-drink').evaluate((d) => d.open), true);
  });
});

test('double click on "Log it" logs exactly one bottle', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const row = await pickRow(page, 3);
    const before = (await h.dbAll(page, 'consumed')).length;
    await page.locator(`#wine-list [data-drink="${row.id}"]`).click();
    await page.locator('#dlg-drink').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Log it' }).dblclick();
    await page.locator('#dlg-drink').waitFor({ state: 'hidden' });
    await page.waitForTimeout(300);
    assert.equal(await qtyOf(page, row.id), row.qty - 1);
    assert.equal((await h.dbAll(page, 'consumed')).length, before + 1);
  });
});
