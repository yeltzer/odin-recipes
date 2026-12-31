'use strict';
// Choosing a wine replaces what was typed; suggestions from the person's own cellar.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);
const val = (form, k) => form.locator(`[name=${k}]`).inputValue();
const addForm = async (page) => { await h.openApp(page); await h.nav(page, 'add'); return page.locator('#add-form-host form'); };
/** Two of the person's own wines, one of them finished. */
const seedOwn = (page) => page.evaluate(async () => {
  const { db } = await import('./js/db.js');
  const base = { type: 'White', sizeMl: 750, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  await db.put('wines', { ...base, id: 'own-1', producer: 'Zebulon Cellars', name: 'Tin Roof Blanc', vintage: 2020, quantity: 2, varietal: 'Roussanne', appellation: 'Fiddletown', region: 'Sierra Foothills', country: 'USA' });
  await db.put('wines', { ...base, id: 'own-2', producer: 'Zebulon Cellars', name: 'Old Gate', vintage: 2015, quantity: 0, type: 'Red' });
});

test('search: a chosen wine replaces what was typed; "Not this wine" brings it back', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    const form = await addForm(page);
    await form.locator('[name=producer]').fill('Duckhorn');
    await form.locator('[name=name]').fill('howel mtn cab 2019');
    await form.locator('[name=quantity]').fill('3');
    await form.locator('[name=location]').fill('Rack B');
    await form.locator('[name=appellation]').fill('Sonoma');
    await form.locator('[name=notes]').fill('gift');
    await page.locator('#ref-search-input').fill('duckhorn howell');
    await page.locator('#ref-search-list [role=option]').first().click();
    assert.equal(await val(form, 'producer'), 'Duckhorn Vineyards');
    assert.match(await val(form, 'name'), /^Howell Mountain/);
    assert.equal(await val(form, 'vintage'), '2019', 'the year typed with the name is kept');
    assert.equal(await val(form, 'appellation'), 'Howell Mountain', 'a typed detail of another wine gives way');
    assert.deepEqual([await val(form, 'quantity'), await val(form, 'location'), await val(form, 'notes')], ['3', 'Rack B', 'gift']);
    await form.locator('[name=quantity]').fill('4');
    await form.getByRole('button', { name: 'Not this wine' }).click();
    assert.deepEqual([await val(form, 'producer'), await val(form, 'name'), await val(form, 'vintage'), await val(form, 'appellation'), await val(form, 'quantity')],
      ['Duckhorn', 'howel mtn cab 2019', '', 'Sonoma', '4']);
  });
});

test('the list under the form: the chosen wine’s name replaces a half-typed one', async () => {
  await h.withApp(async ({ page }) => {
    const form = await addForm(page);
    await form.locator('[name=producer]').fill('Penfolds');
    await form.locator('[name=name]').fill('bin');
    const radios = form.locator('.ref-pick').getByRole('radio');
    await radios.first().waitFor();
    const label = await form.locator('.ref-pick .ref-opt-name').first().innerText();
    await radios.first().check();
    assert.ok(label.includes(await val(form, 'name')) && (await val(form, 'name')) !== 'bin', `${label} / ${await val(form, 'name')}`);
    await page.waitForTimeout(500);
    assert.notEqual(await val(form, 'name'), 'bin', 'and stays');
    await form.locator('.ref-pick').getByRole('radio', { name: 'None of these' }).check();
    assert.equal(await val(form, 'name'), 'bin');
  });
});

test('typing suggests wines from the cellar, finished ones too; choosing one fills the form', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await seedOwn(page);
    const form = await addForm(page);
    const producer = form.getByRole('combobox', { name: 'Producer' });
    await producer.pressSequentially('zeb');
    const opts = form.getByRole('listbox', { name: 'From your cellar' }).getByRole('option');
    await opts.first().waitFor();
    const text = await opts.allInnerTexts();
    assert.match(text[0], /Zebulon Cellars\s+2 wines in your cellar/);
    assert.match(text.join('|'), /Tin Roof Blanc\s+2 in your cellar · 2020/);
    assert.match(text.join('|'), /Old Gate\s+You’ve had this · 2015/);
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    for (const o of await opts.all()) assert.ok((await o.boundingBox()).height >= 44);
    // The producer alone, then only its wines under the wine field.
    await producer.press('ArrowDown');
    await producer.press('Enter');
    assert.equal(await val(form, 'producer'), 'Zebulon Cellars');
    assert.equal(await page.evaluate(() => document.activeElement.name), 'name');
    await page.keyboard.type('ti');
    assert.equal(await opts.count(), 1);
    await opts.first().click();
    assert.deepEqual([await val(form, 'name'), await val(form, 'type'), await val(form, 'varietal'), await val(form, 'appellation'), await val(form, 'vintage')],
      ['Tin Roof Blanc', 'White', 'Roussanne', 'Fiddletown', '']);
    assert.equal(await opts.count(), 0);
    // The search box offers them as well, first.
    await page.locator('#ref-search-input').fill('zebulon gate 2018');
    const o = page.locator('#ref-search-list [role=option]').first();
    await o.waitFor();
    assert.match(await o.innerText(), /Old Gate/);
    await o.click();
    assert.deepEqual([await val(form, 'name'), await val(form, 'vintage'), await val(form, 'type')], ['Old Gate', '2018', 'Red']);
  });
});

test('the edit form: suggestions close with Escape without closing the sheet, and a wine never suggests itself', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await seedOwn(page);
    await h.openApp(page);
    await h.nav(page, 'cellar');
    await page.locator('.wine-row[data-id="own-1"] .row-main').click();
    await page.locator('#dlg-wine [data-act="edit"]').click();
    const form = page.locator('#dlg-wine form');
    await form.locator('[name=name]').fill('ol');
    const list = form.locator('.combo-list:not([hidden])');
    assert.match(await list.innerText(), /Old Gate/);
    await page.keyboard.press('Escape');
    assert.equal(await list.count(), 0);
    assert.equal(await page.locator('#dlg-wine[open]').count(), 1);
    await form.locator('[name=name]').fill('tin');
    assert.equal(await list.count(), 0);
  });
});
