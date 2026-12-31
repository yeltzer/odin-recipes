'use strict';
// "Find wine in the reference table" (type-ahead combobox) and what an on-device label
// scan does with the reference table: a clear match, a list to choose from, or an
// honest "couldn't read it" with the other ways in.
//
// These scans use the fallback engine: PaddleOCR is reported as unsupported, and Tesseract is
// replaced by a stub (the vendored tesseract.min.js URL is routed to a few lines that return
// canned text per page-segmentation mode), so nothing is downloaded. labelreader.e2e.cjs
// covers the main engine.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => {
  await h.setup();
  png = await h.makeLabelPng('A LABEL\n2018');
});
after(h.teardown);

// Text the stub "reads" for each Tesseract page-segmentation mode: window.__OCR_TEXT = { 3: '…', 11: '…' }.
const STUB = `globalThis.Tesseract = { createWorker: async () => { let psm = '3'; return {
  setParameters: async (p) => { if (p.tessedit_pageseg_mode) psm = p.tessedit_pageseg_mode; },
  recognize: async () => ({ data: { text: (globalThis.__OCR_TEXT || {})[psm] || '', confidence: 80 } }),
  terminate: async () => {} }; } };`;
const stubOcr = async (ctx) => {
  await ctx.route('**/js/paddle.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript',
    body: 'export const paddleSupported = () => false; export const stopPaddle = () => {}; export const paddleRead = async () => { throw new Error("unsupported"); };' }));
  await ctx.route('**/vendor/tesseract.js-5.1.1/tesseract.min.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: STUB }));
};

async function scan(page, texts) {
  await page.evaluate((t) => { globalThis.__OCR_TEXT = t; }, texts);
  // The last scan's notice stays up while the new photo is resized: hide it, so it isn't taken for the result.
  await page.evaluate(() => document.querySelectorAll('#add-form-host p.notice').forEach((n) => { n.hidden = true; }));
  await page.locator('#photo-library').setInputFiles(png);
  await page.waitForFunction(() => document.getElementById('scan-progress').hidden
    && document.querySelector('#add-form-host p.notice:not([hidden])'), null, { timeout: 30000 });
  return page.locator('#add-form-host p.notice').innerText();
}

test('reference search: type, arrow to a wine, Enter fills the form and its reference match', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const input = page.getByRole('combobox', { name: 'Find wine in the reference table' });
    assert.equal(await input.getAttribute('aria-expanded'), 'false');
    await input.click();
    await input.pressSequentially('duckhorn how');
    const list = page.getByRole('listbox', { name: 'Find wine in the reference table' });
    await list.waitFor();
    assert.equal(await input.getAttribute('aria-expanded'), 'true');
    const first = list.getByRole('option').first();
    await first.filter({ hasText: 'Duckhorn Vineyards Howell Mountain' }).waitFor(); // the list for all of what was typed
    const box = await first.boundingBox();
    assert.ok(box.height >= 44, `option height ${box.height}`);
    assert.match(await page.locator('#ref-search-status').innerText(), /found/);
    await input.press('ArrowDown');
    assert.equal(await input.getAttribute('aria-activedescendant'), await first.getAttribute('id'));
    assert.equal(await first.getAttribute('aria-selected'), 'true');
    await input.press('Enter');
    assert.equal(await input.getAttribute('aria-expanded'), 'false');
    assert.equal(await input.inputValue(), '');
    const form = page.locator('#add-form-host form');
    assert.equal(await form.locator('[name=producer]').inputValue(), 'Duckhorn Vineyards');
    assert.match(await form.locator('[name=name]').inputValue(), /^Howell Mountain/);
    assert.match(await form.locator('.ref-chip').innerText(), /Matched: Duckhorn Vineyards Howell Mountain/);
    assert.equal(await form.locator('[name=appellation]').inputValue(), 'Howell Mountain', 'blank fields filled from the entry');
    assert.match(await page.locator('#ref-search-status').innerText(), /Filled in Duckhorn Vineyards Howell Mountain/);
    await form.locator('[name=vintage]').fill('2018');
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const [w] = await h.dbAll(page, 'wines');
    assert.equal(w.producer, 'Duckhorn Vineyards');
    assert.ok(w.refId, 'saved with its reference match');
  });
});

test('reference search: Escape closes then clears; unknown text says so; tapping an option on a phone', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const input = page.locator('#ref-search-input');
    await input.fill('zzqxv');
    await page.locator('#ref-search-status').filter({ hasText: /No wine in the reference table matches/ }).waitFor();
    assert.equal(await page.locator('#ref-search-list').isHidden(), true);
    await input.fill('opus');
    const opt = page.locator('#ref-search-list [role=option]').first();
    await opt.waitFor();
    await input.press('Escape');
    assert.equal(await page.locator('#ref-search-list').isHidden(), true);
    assert.equal(await input.inputValue(), 'opus');
    await input.press('Escape');
    assert.equal(await input.inputValue(), '');
    await input.fill('opus one');
    await opt.waitFor();
    assert.ok(await h.noHorizontalOverflow(page), 'list fits the phone screen');
    await opt.tap();
    assert.equal(await page.locator('#add-form-host [name=producer]').inputValue(), 'Opus One');
    assert.match(await page.locator('#add-form-host .ref-chip').innerText(), /Matched: Opus One/);
  });
});

test('label scan: garbled reading that clearly names a wine fills it in from the table', async () => {
  await h.withApp({ mocks: stubOcr, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const notice = await scan(page, { 3: 'Duekhorn\nClineya ZA\nHOWELL MOUNTAIN\nCabernet Sauvignon\nO) Tapa OValley\n2018' });
    assert.match(notice, /Matched the label to Duckhorn Vineyards Howell Mountain Cabernet Sauvignon in the reference table/);
    const form = page.locator('#add-form-host form');
    assert.equal(await form.locator('[name=producer]').inputValue(), 'Duckhorn Vineyards', 'the table’s spelling, not “Duekhorn”');
    assert.equal(await form.locator('[name=name]').inputValue(), 'Howell Mountain Cabernet Sauvignon');
    assert.equal(await form.locator('[name=vintage]').inputValue(), '2018');
    assert.match(await form.locator('.ref-chip').innerText(), /Matched: Duckhorn Vineyards Howell Mountain/);
    assert.equal(await page.locator('#scan-help').isHidden(), true);
  });
});

test('label scan: a producer but not which wine offers a list; choosing one fixes the names', async () => {
  await h.withApp({ mocks: stubOcr, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const notice = await scan(page, { 3: 'CAYMUS\nCabernet Sauvignon\nNAPA VALLEY\n2017' });
    assert.match(notice, /Is it one of the wines listed/);
    const form = page.locator('#add-form-host form');
    const pick = form.getByRole('group', { name: /Is it one of these\? \(from the label text\)/ });
    await pick.waitFor();
    await pick.getByRole('radio', { name: /Special Selection/ }).check();
    assert.equal(await form.locator('[name=producer]').inputValue(), 'Caymus Vineyards');
    assert.match(await form.locator('[name=name]').inputValue(), /^Special Selection/);
    assert.match(await form.locator('.ref-chip').innerText(), /Matched: Caymus Vineyards Special Selection/);
  });
});

test('label scan that reads nothing says so and offers Find it by name (and Claude, with a key)', async () => {
  await h.withApp({ mocks: stubOcr, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'add');
    const notice = await scan(page, {});
    assert.match(notice, /Couldn’t read this label\. On-device text recognition often can’t read script or decorative lettering/);
    assert.match(notice, /add an Anthropic API key in Settings/);
    const help = page.locator('#scan-help');
    assert.equal(await help.getByRole('button', { name: 'Read with Claude instead' }).count(), 0, 'no key, no Claude button');
    await help.getByRole('button', { name: 'Find it by name' }).click();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'ref-search-input');
    // Choosing from the search hides the prompt.
    await page.locator('#ref-search-input').fill('opus one');
    await page.locator('#ref-search-list [role=option]').first().click();
    assert.equal(await help.isHidden(), true);

    // With a key (reader set to on-device), Claude is offered for this photo.
    await h.setSetting(page, '#s-reader', 'ocr');
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-not-used');
    await h.nav(page, 'add');
    await scan(page, { 3: 'Ww Pes ne\nEz 44 A Ua' });
    assert.equal(await help.getByRole('button', { name: 'Read with Claude instead' }).count(), 1);
  });
});
