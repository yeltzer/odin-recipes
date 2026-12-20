'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const h = require('./helpers.cjs');

before(h.setup);
after(h.teardown);

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cellarbook-e2e-'));
const KEYS = ['producer', 'name', 'vintage', 'type', 'varietal', 'appellation', 'region', 'country', 'sizeMl', 'quantity', 'location', 'bin', 'purchasePrice', 'value', 'drinkFrom', 'drinkBy', 'score'];
const comparable = (ws) => ws.map((w) => Object.fromEntries(KEYS.map((k) => [k, w[k] === undefined || w[k] === null ? '' : String(w[k])])))
  .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

async function download(page, sel) {
  await h.nav(page, 'settings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator(sel).click()]);
  const file = path.join(tmp(), dl.suggestedFilename());
  await dl.saveAs(file);
  return { file, name: dl.suggestedFilename() };
}
async function eraseAll(page, dialogs) {
  await h.nav(page, 'settings');
  dialogs.answers.push(true);
  await page.locator('#clear-all').click();
  await h.waitToast(page, /All data erased/);
  assert.equal((await h.dbAll(page, 'wines')).length, 0);
  assert.equal((await h.dbAll(page, 'consumed')).length, 0);
}

test('CSV export → erase → import round-trips the cellar', async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const before = await h.dbAll(page, 'wines');
    const { file, name } = await download(page, '#export-csv');
    assert.match(name, /^cellar-\d{4}-\d{2}-\d{2}\.csv$/);
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text.replace(/^\uFEFF/, '').split(/\r?\n/)[0], /^Producer,Wine,Vintage/);
    assert.ok(text.includes('Château Montrose'), 'UTF-8 preserved');

    await eraseAll(page, dialogs);
    await h.nav(page, 'settings');
    await page.locator('#import-csv').setInputFiles(file);
    await h.waitToast(page, new RegExp(`Imported ${before.length} wines`));
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const after = await h.dbAll(page, 'wines');
    assert.equal(after.length, before.length);
    assert.deepEqual(comparable(after), comparable(before));
    assert.equal((await h.cellarRows(page)).length, before.filter((w) => w.quantity > 0).length);
  });
});

test('CSV import rejects a file with no wines', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    const f = path.join(tmp(), 'empty.csv');
    fs.writeFileSync(f, 'just some text\n');
    await h.nav(page, 'settings');
    await page.locator('#import-csv').setInputFiles(f);
    await h.waitToast(page, /No wines found/);
    assert.equal((await h.dbAll(page, 'wines')).length, 0);
  });
});

test('JSON backup → erase all → restore gives the same cellar and history', async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const bottles = h.num(await h.kpiValue(page, 'Bottles'));
    const wines = await h.dbAll(page, 'wines');
    const consumed = await h.dbAll(page, 'consumed');
    const { file, name } = await download(page, '#export-json');
    assert.match(name, /^cellar-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.equal(data.app, 'cellarbook');
    assert.equal(data.wines.length, wines.length);

    await eraseAll(page, dialogs);
    await h.nav(page, 'dashboard');
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), 0);

    await h.nav(page, 'settings');
    dialogs.answers.push(true);
    await page.locator('#import-json').setInputFiles(file);
    await h.waitToast(page, /Backup restored/);
    await page.waitForFunction(() => !document.getElementById('view-dashboard').hidden);
    assert.equal(h.num(await h.kpiValue(page, 'Bottles')), bottles);
    // Restore may normalise records (e.g. add photo: null), so compare what matters.
    const pick = (keys) => (a) => a.map((x) => Object.fromEntries(keys.map((k) => [k, x[k] === undefined || x[k] === null ? '' : String(x[k])])))
      .sort((x, y) => x.id.localeCompare(y.id));
    const wineKeys = ['id', ...KEYS, 'notes', 'purchaseDate', 'windowNote', 'createdAt'];
    const histKeys = ['id', 'wineId', 'date', 'qty', 'reason', 'rating', 'notes', 'occasion', 'wineLabel'];
    assert.deepEqual(pick(wineKeys)(await h.dbAll(page, 'wines')), pick(wineKeys)(wines));
    assert.deepEqual(pick(histKeys)(await h.dbAll(page, 'consumed')), pick(histKeys)(consumed));
    assert.match(dialogs.log.at(-1).message, new RegExp(`Replace your cellar with ${wines.length} wines`));
  });
});

test('restore: cancel keeps data; a non-backup file is refused', async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const n = (await h.dbAll(page, 'wines')).length;
    const { file } = await download(page, '#export-json');
    dialogs.answers.push(false);
    await page.locator('#import-json').setInputFiles(file);
    await page.waitForTimeout(200);
    assert.equal((await h.dbAll(page, 'wines')).length, n);

    const bad = path.join(tmp(), 'bad.json');
    fs.writeFileSync(bad, JSON.stringify({ hello: 'world' }));
    await page.locator('#import-json').setInputFiles(bad);
    await h.waitToast(page, /Couldn’t restore: Not a Cellarbook backup/);
    const broken = path.join(tmp(), 'broken.json');
    fs.writeFileSync(broken, '{not json');
    await page.locator('#import-json').setInputFiles(broken);
    await h.waitToast(page, /Couldn’t restore/);
    assert.equal((await h.dbAll(page, 'wines')).length, n);
  });
});

test('settings persist across reload; currency is used in money values', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-currency', '€');
    await h.setSetting(page, '#s-theme', 'dark');
    await h.setSetting(page, '#s-reader', 'off');
    await h.setSetting(page, '#s-model', 'claude-test-model');
    await page.reload();
    await h.waitBooted(page);
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-currency').inputValue(), '€');
    assert.equal(await page.locator('#s-theme').inputValue(), 'dark');
    assert.equal(await page.locator('#s-reader').inputValue(), 'off');
    assert.equal(await page.locator('#s-model').inputValue(), 'claude-test-model');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await h.nav(page, 'dashboard');
    assert.match(await h.kpiValue(page, 'Estimated value'), /^€[\d,]+$/);
    // API key field is a password input and persists too
    await h.setSetting(page, '#s-key', 'sk-ant-persist');
    await page.reload();
    await h.waitBooted(page);
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-key').getAttribute('type'), 'password');
    assert.equal(await page.locator('#s-key').inputValue(), 'sk-ant-persist');
  });
});

function luminance(rgb) {
  const [r, g, b] = rgb.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

test('dark theme renders dark (explicit setting and system preference)', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const light = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.ok(luminance(light) > 0.6, `light bg ${light}`);
    await h.setSetting(page, '#s-theme', 'dark');
    await h.nav(page, 'dashboard');
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const fg = await page.evaluate(() => getComputedStyle(document.body).color);
    assert.ok(luminance(bg) < 0.2, `dark bg ${bg}`);
    assert.ok(luminance(fg) > 0.6, `light text ${fg}`);
    assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), '#141010');
    // Light override wins over a dark system preference
    await h.setSetting(page, '#s-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    // Computed body colour can lag a frame after the theme attribute flips, so poll.
    await page.waitForFunction(() => {
      const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.6;
    });
  });
  await h.withApp({ colorScheme: 'dark' }, async ({ page }) => {
    await h.openApp(page);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    assert.ok(luminance(bg) < 0.2, `system dark bg ${bg}`);
  });
});

// BUG (low/medium): importing the same CSV twice silently doubles the cellar. Manual add
// detects duplicates, but CSV import appends every row as a new wine without asking.
// Suspected: app.js #import-csv handler (no findDuplicate / merge prompt).
test('re-importing the same CSV does not silently duplicate every wine', { todo: 'BUG: CSV import has no duplicate detection (app.js import-csv)' }, async () => {
  await h.withApp(async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    const n = (await h.dbAll(page, 'wines')).length;
    const { file } = await download(page, '#export-csv');
    const before = dialogs.log.length;
    await page.locator('#import-csv').setInputFiles(file);
    await page.waitForTimeout(800);
    const after = (await h.dbAll(page, 'wines')).length;
    assert.ok(after === n || dialogs.log.length > before, `wines ${n} → ${after} with no prompt`);
  });
});
