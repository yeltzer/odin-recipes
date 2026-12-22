'use strict';
// Cellarbook reference table (data/winedb/winedb.json, the real built file, served
// by the test server): matching while typing, the pick list, a scanned label
// (api.anthropic.com mocked), the Settings bulk match, and the provenance badge.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => {
  await h.setup();
  png = await h.makeLabelPng('PENFOLDS\nBin 389\nCabernet Shiraz\n2018');
});
after(h.teardown);

const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS', 'access-control-expose-headers': '*',
};

/** The window the app should show for an entry: computed in the page with the app's own modules. */
async function expectedWindow(page, id, wine) {
  return page.evaluate(async ({ id, wine }) => {
    const { loadWineDb } = await import('./js/winedb.js');
    const { referenceFields } = await import('./js/windows.js');
    const db = await loadWineDb();
    const entry = db.byId(id);
    return entry && referenceFields(entry, wine, new Date());
  }, { id, wine });
}

async function openAdd(page) {
  await h.nav(page, 'add');
  await page.locator('#manual-entry').click();
  return page.locator('#add-form-host form');
}

test('typing a known wine shows the matched chip; it is saved and its badge persists after a reload', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    const form = await openAdd(page);
    await form.locator('[name=producer]').fill('Penfolds');
    await form.locator('[name=name]').fill('Bin 389');
    await form.locator('[name=vintage]').fill('2018');
    const chip = form.locator('.ref-chip');
    await chip.filter({ hasText: 'Matched: Penfolds Bin 389 Cabernet Shiraz' }).waitFor();
    const exp = await expectedWindow(page, 'anz-penfolds-bin-389-cabernet-shiraz', { vintage: 2018, sizeMl: 750 });
    assert.equal(exp.refConf, 'high');
    await chip.filter({ hasText: `Drink ${exp.refFrom}–${exp.refTo}` }).waitFor();
    assert.equal(await chip.getByRole('button', { name: 'Not this wine' }).count(), 1);
    // Blank fields filled from the entry; typed ones untouched.
    assert.equal(await form.locator('[name=country]').inputValue(), 'Australia');
    assert.equal(await form.locator('[name=name]').inputValue(), 'Bin 389');
    // The form's window line and badge use the reference window.
    await form.locator('.window-est').filter({ hasText: `Leave blank to use the reference window: ${exp.refFrom}–${exp.refTo}` }).waitFor();
    assert.equal(await form.locator('.window-prov .win-src').innerText(), 'Cellarbook reference');
    assert.equal(await form.locator('[name=drinkFrom]').getAttribute('placeholder'), String(exp.refFrom));

    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const [w] = await h.dbAll(page, 'wines');
    assert.equal(w.refId, 'anz-penfolds-bin-389-cabernet-shiraz');
    assert.equal(w.refConf, 'high');
    assert.equal(w.windowSource, 'reference');
    assert.equal(w.drinkFrom, '', 'the years are not copied in as a manual window');
    assert.equal(w.refFrom, exp.refFrom);
    assert.equal(w.refTo, exp.refTo);

    // After a reload, the list renders from the cached years without loading the table.
    const dbRequests = [];
    page.on('request', (r) => { if (r.url().includes('winedb.json')) dbRequests.push(r.url()); });
    await page.reload();
    await h.waitBooted(page);
    await h.nav(page, 'cellar');
    const [row] = await h.cellarRows(page);
    assert.match(row.text, new RegExp(`Drink ${exp.refFrom}–${exp.refTo}\\.`));
    assert.doesNotMatch(row.text, /estimated/);
    assert.deepEqual(dbRequests, [], 'list rendered without the reference table');
    await page.locator(`#wine-list [data-open="${w.id}"]`).click();
    const dlg = page.locator('#dlg-wine');
    await dlg.locator('.win-prov .win-src').filter({ hasText: 'Cellarbook reference' }).waitFor();
    assert.match(await dlg.locator('.win-prov').innerText(), /Typical window for this wine, from Cellarbook’s reference table \(Penfolds Bin 389 Cabernet Shiraz\)/);
    // The published-window lookup is still offered, and the match can be undone.
    assert.equal(await dlg.locator('[data-lookup="detail"]').count(), 1);
    assert.equal(await dlg.getByRole('button', { name: 'Remove reference match' }).count(), 1);
  });
});

test('a producer alone gives a keyboard-accessible pick list', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    const form = await openAdd(page);
    await form.locator('[name=producer]').fill('Penfolds');
    const pick = form.locator('.ref-pick fieldset');
    await pick.waitFor();
    assert.equal(await pick.locator('legend').innerText(), 'Which Penfolds wine is it?');
    const radios = pick.getByRole('radio');
    const n = await radios.count();
    assert.ok(n >= 3 && n <= 9, `${n} options (8 wines at most, plus "None of these")`);
    assert.equal(await pick.getByRole('radio', { name: 'None of these' }).count(), 1);
    assert.equal(await form.locator('.ref-chip').innerText(), '', 'no match chip before a pick');
    // Every option has a label; arrow keys move through them and pick.
    await radios.first().focus();
    await page.keyboard.press('Space');
    const first = await radios.first().getAttribute('value');
    await form.locator('.ref-chip').filter({ hasText: 'Matched: Penfolds' }).waitFor();
    await page.keyboard.press('ArrowDown');
    assert.equal(await radios.nth(1).isChecked(), true);
    await form.locator('.ref-chip').filter({ hasText: 'Matched: Penfolds' }).waitFor();
    assert.notEqual(await radios.nth(1).getAttribute('value'), first);
    // The name field was empty: the picked wine's name fills it.
    assert.notEqual(await form.locator('[name=name]').inputValue(), '');
    await pick.getByRole('radio', { name: 'None of these' }).check();
    await page.waitForFunction(() => document.querySelector('#add-form-host .ref-chip').textContent.trim() === '');
    assert.equal(await form.locator('[name=name]').inputValue(), '', 'the filled-in name is taken back');
  });
});

test('"Not this wine" undoes the match; an unknown wine shows nothing; a manual window is kept', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    let form = await openAdd(page);
    await form.locator('[name=producer]').fill('Zzyzx Imaginary Cellars');
    await form.locator('[name=name]').fill('Moonbeam Reserve');
    await page.waitForTimeout(900); // debounce + table load
    assert.equal(await form.locator('.ref-chip').innerText(), '');
    assert.equal(await form.locator('.ref-pick').isHidden(), true);

    await form.locator('[name=producer]').fill('Penfolds');
    await form.locator('[name=name]').fill('Bin 389');
    const chip = form.locator('.ref-chip');
    await chip.filter({ hasText: 'Matched:' }).waitFor();
    await chip.getByRole('button', { name: 'Not this wine' }).click();
    await chip.filter({ hasText: 'Reference match removed' }).waitFor();
    assert.equal(await form.locator('[name=country]').inputValue(), '', 'filled-in country taken back');
    await form.locator('[name=vintage]').fill('2017');
    await page.waitForTimeout(700);
    assert.doesNotMatch(await chip.innerText(), /Matched/, 'a rejected entry is not offered again');
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    let [w] = await h.dbAll(page, 'wines');
    assert.equal(w.refId, undefined);

    // Manual window: the match is stored but the person's window stays in charge.
    form = await openAdd(page);
    await form.locator('[name=producer]').fill('Penfolds');
    await form.locator('[name=name]').fill('Bin 389');
    await form.locator('[name=vintage]').fill('2016');
    await form.locator('[name=drinkFrom]').fill('2030');
    await form.locator('[name=drinkBy]').fill('2031');
    await form.locator('[name=vintage]').fill('2016'); // re-run the match after the window
    await form.locator('.ref-chip').filter({ hasText: 'your window is kept' }).waitFor();
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.locator('#dup-notice, .dup-notice').first().isVisible().then(async (v) => {
      if (v) await form.getByRole('button', { name: 'Save as a separate entry' }).click();
    });
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    w = (await h.dbAll(page, 'wines')).find((x) => x.vintage === 2016);
    assert.equal(w.windowSource, 'manual');
    assert.equal(w.drinkFrom, 2030);
    assert.equal(w.refId, 'anz-penfolds-bin-389-cabernet-shiraz');
    const row = (await h.cellarRows(page)).find((r) => r.id === w.id);
    assert.match(row.text, /Drink 2030–2031/);
  });
});

test('a scanned label (Claude, mocked) is matched to the reference table', async () => {
  const label = {
    is_wine_label: true, producer: 'Penfolds', wine_name: 'Bin 389 Cabernet Shiraz', vintage: 2018, wine_type: 'Red',
    varietal: '', appellation: '', region: '', country: '',
    size_ml: 750, drink_from_year: 2022, drink_by_year: 2030, window_notes: 'Claude’s guess.',
    estimated_value_usd: 0, confidence: 'high',
  };
  const mocks = async (ctx) => {
    await ctx.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const body = JSON.parse(req.postData() || '{}');
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json', 'request-id': 'req_e2e_ref' },
        body: JSON.stringify({
          id: 'msg_e2e_ref', type: 'message', role: 'assistant', model: body.model,
          content: [{ type: 'text', text: JSON.stringify(label) }],
          stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 120 },
        }),
      });
    });
  };
  await h.withApp({ mocks, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-reader', 'claude');
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-dummy-key');
    await h.nav(page, 'add');
    await page.locator('#photo-library').setInputFiles(png);
    const consent = page.locator('#dlg-consent');
    await consent.waitFor({ state: 'visible' });
    await consent.getByRole('button', { name: 'Send to Anthropic' }).click();
    const form = page.locator('#add-form-host form');
    await form.locator('.ref-chip').filter({ hasText: 'Matched: Penfolds Bin 389 Cabernet Shiraz' }).waitFor({ timeout: 30000 });
    // Claude's window stays in the inputs; a high-confidence entry outranks it.
    assert.equal(await form.locator('[name=drinkFrom]').inputValue(), '2022');
    assert.equal(await form.locator('.window-prov .win-src').innerText(), 'Cellarbook reference');
    assert.equal(await form.locator('[name=region]').inputValue(), 'South Australia');
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const [w] = await h.dbAll(page, 'wines');
    assert.equal(w.windowSource, 'claude');
    assert.equal(w.refId, 'anz-penfolds-bin-389-cabernet-shiraz');
    const exp = await expectedWindow(page, w.refId, w);
    const row = (await h.cellarRows(page))[0];
    assert.match(row.text, new RegExp(`Drink ${exp.refFrom}–${exp.refTo}\\.`));
  });
});

test('Settings: match the sample cellar, review, apply', async () => {
  await h.withApp({ timeout: 20000 }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    // Every sample wine without a window of its own now matches outright (the pick lists the
    // sample used to get came from false matches: Franzia for "Cascina Francia", Morgan Winery
    // for "Morgon"), so add one whose cuvée the table can't tell: Penfolds has many Shirazes.
    const add = await openAdd(page);
    await add.locator('[name=producer]').fill('Penfolds');
    await add.locator('[name=name]').fill('Shiraz');
    await add.locator('[name=vintage]').fill('2018');
    await add.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const before = await h.dbAll(page, 'wines');
    const own = before.filter((w) => w.drinkFrom !== '' && w.drinkFrom != null).map((w) => w.id);
    assert.ok(own.length >= 3, 'the sample has wines with their own windows');
    await h.nav(page, 'settings');
    await page.locator('#ref-bulk').click();
    const panel = page.locator('#ref-bulk-panel');
    const summary = panel.locator('.ref-bulk-summary');
    await summary.waitFor();
    const m = (await summary.innerText()).match(/^(\d+) wines? matched, (\d+) wines? needs? a pick\.$/);
    assert.ok(m, await summary.innerText());
    const [matched, picks] = [Number(m[1]), Number(m[2])];
    assert.ok(matched >= 3, `${matched} matched`);
    assert.ok(picks >= 1, `${picks} need a pick`);
    assert.equal(await panel.locator('[data-bulk-match]').count(), matched);
    assert.equal(await panel.locator('select[data-bulk-pick]').count(), picks);
    // Nothing is saved before Apply.
    assert.ok((await h.dbAll(page, 'wines')).every((w) => !w.refId));
    // Untick one match; pick the first option for one wine that needs a pick.
    await panel.locator('[data-bulk-match]').first().uncheck();
    await panel.locator('select[data-bulk-pick]').first().selectOption({ index: 1 });
    await panel.getByRole('button', { name: 'Apply' }).click();
    await h.waitToast(page, new RegExp(`Matched ${matched} wines to the reference table`));
    const after = await h.dbAll(page, 'wines');
    const refd = after.filter((w) => w.refId);
    assert.equal(refd.length, matched);
    for (const w of after.filter((x) => own.includes(x.id))) {
      assert.equal(w.refId, undefined, `${w.producer}: own window left alone`);
      assert.notEqual(w.windowSource, 'reference');
    }
    for (const w of refd) {
      assert.equal(w.windowSource, 'reference');
      assert.ok(['high', 'medium', 'low'].includes(w.refConf));
      assert.ok(w.refTo >= w.refFrom);
    }
    // The badge persists across a reload.
    await page.reload();
    await h.waitBooted(page);
    await h.nav(page, 'cellar');
    await page.locator(`#wine-list [data-open="${refd[0].id}"]`).click();
    await page.locator('#dlg-wine .win-prov .win-src').filter({ hasText: 'Cellarbook reference' }).waitFor();
  });
});

test('the detail sheet matches an existing wine', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.nav(page, 'cellar');
    const w = (await h.dbAll(page, 'wines')).find((x) => x.producer === 'Cloudy Bay');
    await page.locator(`#wine-list [data-open="${w.id}"]`).click();
    const dlg = page.locator('#dlg-wine');
    assert.match(await dlg.locator('.win-prov .win-src').innerText(), /Estimated from style/);
    await dlg.getByRole('button', { name: 'Match to reference' }).click();
    await dlg.locator('#ref-panel-detail').filter({ hasText: 'Matched: Cloudy Bay Sauvignon Blanc' }).waitFor();
    await dlg.getByRole('button', { name: 'Use this match' }).click();
    await h.waitToast(page, /Matched to Cloudy Bay Sauvignon Blanc/);
    await dlg.locator('.win-prov .win-src').filter({ hasText: 'Cellarbook reference' }).waitFor();
    assert.equal(await dlg.getByRole('button', { name: 'Match to reference' }).count(), 0);
    await dlg.getByRole('button', { name: 'Remove reference match' }).click();
    await h.waitToast(page, /Reference match removed/);
    await dlg.locator('.win-prov .win-src').filter({ hasText: 'Estimated from style' }).waitFor();
  });
});

test('the first match does not block typing', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    const form = await openAdd(page);
    await page.evaluate(() => {
      window.__longTasks = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longTasks.push(e.duration); }).observe({ type: 'longtask' });
    });
    await form.locator('[name=producer]').click();
    const t0 = Date.now();
    await page.keyboard.type('Penfolds Bin 389', { delay: 40 });
    const typing = Date.now() - t0;
    assert.equal(await form.locator('[name=producer]').inputValue(), 'Penfolds Bin 389');
    await form.locator('.ref-chip').filter({ hasText: 'Matched: Penfolds Bin 389' }).waitFor();
    const longest = Math.max(0, ...(await page.evaluate(() => window.__longTasks)));
    assert.ok(typing < 16 * 40 + 1500, `typing took ${typing} ms`);
    assert.ok(longest < 400, `longest main-thread task ${Math.round(longest)} ms`);
  });
});

test('editing the vintage before the table has loaded stores the window for the new vintage', async () => {
  await h.withApp({ timeout: 20000 }, async ({ page, ctx }) => {
    await h.openApp(page);
    const form = await openAdd(page);
    await form.locator('[name=producer]').fill('Penfolds');
    await form.locator('[name=name]').fill('Grange');
    await form.locator('[name=vintage]').fill('2018');
    await form.locator('.ref-chip').filter({ hasText: 'Matched: Penfolds Grange' }).waitFor();
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    let [w] = await h.dbAll(page, 'wines');
    // A fresh page (table not loaded) on a slow network: change the vintage and save at once.
    await ctx.route('**/winedb.json', async (r) => { await new Promise((s) => { setTimeout(s, 1500); }); await r.continue(); });
    await page.reload();
    await h.waitBooted(page);
    await h.nav(page, 'cellar');
    await page.locator(`#wine-list [data-open="${w.id}"]`).click();
    await page.locator('#dlg-wine').getByRole('button', { name: 'Edit' }).click();
    const edit = page.locator('#dlg-wine form');
    await edit.locator('[name=vintage]').fill('1990');
    await edit.getByRole('button', { name: /Save/ }).click();
    await page.waitForFunction(() => !document.querySelector('#dlg-wine form'), null, { timeout: 15000 });
    [w] = await h.dbAll(page, 'wines');
    const exp = await expectedWindow(page, w.refId, w);
    assert.equal(w.vintage, 1990);
    assert.equal(w.refFrom, exp.refFrom, 'cached window is for the new vintage');
    assert.equal(w.refTo, exp.refTo);
    assert.ok(w.refFrom < 2018, `${w.refFrom}`);
  });
});

test('a medium-confidence match keeps Claude’s window and says so', async () => {
  const label = {
    is_wine_label: true, producer: 'Château Pichon Baron', wine_name: 'Les Griffons de Pichon Baron', vintage: 2018, wine_type: 'Red',
    varietal: '', appellation: '', region: '', country: '', size_ml: 750, drink_from_year: 2024, drink_by_year: 2030,
    window_notes: 'Claude’s guess.', estimated_value_usd: 0, confidence: 'high',
  };
  const mocks = async (ctx) => {
    await ctx.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      const body = JSON.parse(req.postData() || '{}');
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json', 'request-id': 'req_e2e_ref2' },
        body: JSON.stringify({
          id: 'msg_e2e_ref2', type: 'message', role: 'assistant', model: body.model,
          content: [{ type: 'text', text: JSON.stringify(label) }],
          stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 120 },
        }),
      });
    });
  };
  await h.withApp({ mocks, timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-reader', 'claude');
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-dummy-key');
    await h.nav(page, 'add');
    await page.locator('#photo-library').setInputFiles(png);
    await page.locator('#dlg-consent').getByRole('button', { name: 'Send to Anthropic' }).click();
    const form = page.locator('#add-form-host form');
    const chip = form.locator('.ref-chip');
    await chip.filter({ hasText: 'Matched: Château Pichon Baron Les Griffons de Pichon Baron' }).waitFor({ timeout: 30000 });
    assert.match(await chip.innerText(), /Claude’s estimate is kept/);
    assert.doesNotMatch(await chip.innerText(), /your window/);
    assert.equal(await form.locator('.window-prov .win-src').innerText(), "Claude's estimate");
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const [w] = await h.dbAll(page, 'wines');
    assert.equal(w.windowSource, 'claude');
    assert.equal(w.refConf, 'medium');
    assert.match((await h.cellarRows(page))[0].text, /Drink 2024–2030/);
    // The detail sheet's match says the same.
    await h.nav(page, 'cellar');
    await page.locator(`#wine-list [data-open="${w.id}"]`).click();
    const dlg = page.locator('#dlg-wine');
    await dlg.getByRole('button', { name: 'Remove reference match' }).click();
    await h.waitToast(page, /Reference match removed/);
    await dlg.getByRole('button', { name: 'Match to reference' }).click();
    await dlg.locator('#ref-panel-detail').filter({ hasText: 'Claude’s estimate is kept' }).waitFor();
  });
});

test('phone: tap targets and the screen-reader note for the pick list', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    await h.openApp(page);
    const form = await openAdd(page);
    await form.locator('[name=producer]').fill('Penfolds');
    await form.locator('.ref-pick fieldset').waitFor();
    assert.equal(await form.locator('.ref-pick-status').getAttribute('role'), 'status');
    assert.match(await form.locator('.ref-pick-status').textContent(), /^8 Penfolds wines found\. Choose one in the list below/);
    for (const opt of await form.locator('.ref-pick .ref-opt').all()) {
      assert.ok((await opt.boundingBox()).height >= 44, 'pick option at least 44px tall');
    }
    await form.locator('[name=name]').fill('Bin 389');
    const undo = form.locator('.ref-chip').getByRole('button', { name: 'Not this wine' });
    await undo.waitFor();
    const box = await undo.boundingBox();
    assert.ok(box.height >= 44 && box.width >= 44, `Not this wine is ${box.width}×${box.height}`);
    assert.equal(await form.locator('.ref-pick-status').textContent(), '', 'note cleared with the list');
    const { sw, iw } = await h.noHorizontalOverflow(page);
    assert.ok(sw <= iw, `no horizontal overflow (${sw} > ${iw})`);
  });
});

test('the reference table fails to load, then loads on retry; an empty cellar says so', async () => {
  await h.withApp({ allowConsoleErrors: [/Failed to load resource/] }, async ({ page, ctx }) => {
    let fail = true;
    await ctx.route('**/winedb.json', (r) => (fail ? r.fulfill({ status: 503, body: 'down' }) : r.continue()));
    await h.openApp(page);
    await h.nav(page, 'settings');
    await page.locator('#ref-bulk').click();
    const panel = page.locator('#ref-bulk-panel');
    await panel.getByRole('alert').filter({ hasText: 'Couldn’t load the reference table' }).waitFor();
    assert.equal(await page.locator('#ref-bulk').isDisabled(), false);
    fail = false;
    await page.locator('#ref-bulk').click();
    await panel.locator('.ref-bulk-summary').filter({ hasText: 'Your cellar is empty' }).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.className), 'ref-bulk-summary');
  });
});
