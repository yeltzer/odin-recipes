'use strict';
// Consent before a photo goes to Anthropic, the key's storage options, "Erase all data"
// from Settings, keyboard access to the file pickers, and Claude's US-dollar value under
// another currency. api.anthropic.com is mocked; the real API is never called.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => {
  await h.setup();
  png = await h.makeLabelPng('CHÂTEAU CONSENT\nMargaux\n2016');
});
after(h.teardown);

const LABEL = {
  producer: 'Château Consent', wine_name: 'Grand Vin', vintage: 2016, wine_type: 'Red',
  varietal: 'Cabernet Sauvignon', appellation: 'Margaux', region: 'Bordeaux', country: 'France',
  size_ml: 750, drink_from_year: 2026, drink_by_year: 2046, window_notes: 'Mocked.',
  estimated_value_usd: 120, confidence: 'high',
};
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS', 'access-control-expose-headers': '*',
};
const KEY = 'sk-ant-e2e-consent-key';

/** Mocks the Messages API (and keeps the on-device reader's CDN offline). */
function mocks(calls) {
  return async (ctx) => {
    await ctx.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      calls.push({ headers: await req.allHeaders(), body: JSON.parse(req.postData() || '{}') });
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json', 'request-id': 'req_e2e_consent' },
        body: JSON.stringify({
          id: 'msg_e2e_consent', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
          content: [{ type: 'text', text: JSON.stringify(LABEL) }],
          stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 100 },
        }),
      });
    });
    await ctx.route('https://cdn.jsdelivr.net/**', (route) => route.fulfill({ status: 503, body: '' }));
  };
}
const OPTS = (calls) => ({ mocks: mocks(calls), timeout: 30000, allowConsoleErrors: [/status of 503/] });

const settingsRow = async (page, key) => page.evaluate((k) => new Promise((resolve, reject) => {
  const open = indexedDB.open('wine-cellar');
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const req = open.result.transaction('settings').objectStore('settings').get(k);
    req.onsuccess = () => { open.result.close(); resolve(req.result ?? null); };
    req.onerror = () => reject(req.error);
  };
}), key);
const settingValue = async (page, key) => {
  const row = await settingsRow(page, key);
  return (row && typeof row === 'object' && 'value' in row ? row.value : row) ?? '';
};

async function scan(page) {
  await h.nav(page, 'add');
  await page.locator('#photo-library').setInputFiles(png);
}
const notice = (page) => page.locator('#add-form-host p.notice');

test('saving a key alone sends nothing; the first scan asks, and Cancel sends nothing', async () => {
  const calls = [];
  await h.withApp(OPTS(calls), async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-key', KEY);
    assert.equal(calls.length, 0, 'no request when the key is saved');
    assert.match(await page.locator('#claude-consent-text').innerText(), /will ask before it sends/);
    assert.equal(await settingValue(page, 'claudeConsent'), '', 'saving a key is not consent');

    await scan(page); // reader is Auto: a key is set, so Claude would be used
    const dlg = page.locator('#dlg-consent');
    await dlg.waitFor({ state: 'visible' });
    assert.match(await dlg.innerText(), /send this photo to Anthropic/);
    assert.match(await dlg.innerText(), /AI estimates and can be wrong/);
    assert.equal(await page.evaluate(() => document.activeElement.value), 'cancel', 'focus starts on Cancel');
    assert.equal(await dlg.locator('#consent-lookup').isHidden(), true, 'lookup line only when that setting is on');

    await page.keyboard.press('Escape');
    await notice(page).filter({ hasText: /Label not read/ }).waitFor();
    assert.ok(await page.locator('#capture-preview img').count(), 'photo kept');
    assert.equal(calls.length, 0, 'Cancel sends nothing');
    assert.equal(await settingValue(page, 'claudeConsent'), '');
  });
});

test('"Read on this device instead" is one-off; "Send" is remembered until withdrawn', async () => {
  const calls = [];
  await h.withApp(OPTS(calls), async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-key', KEY);

    await scan(page);
    await page.locator('#dlg-consent').getByRole('button', { name: 'Read on this device instead' }).click();
    await notice(page).waitFor();
    assert.equal(calls.length, 0, 'on-device reading only');
    assert.equal(await settingValue(page, 'claudeConsent'), '', 'not remembered');

    await scan(page);
    await page.locator('#dlg-consent').getByRole('button', { name: 'Send to Anthropic' }).click();
    await notice(page).filter({ hasText: /Label read/ }).waitFor();
    assert.equal(calls.length, 1);
    assert.match(await settingValue(page, 'claudeConsent'), /^1\|\d{4}-/);

    await scan(page);
    for (let i = 0; i < 100 && calls.length < 2; i++) await page.waitForTimeout(100);
    assert.equal(calls.length, 2, 'no second question');
    assert.equal(await page.locator('#dlg-consent').isVisible(), false);

    await h.nav(page, 'settings');
    assert.match(await page.locator('#claude-consent-text').innerText(), /You allowed sending label photos/);
    await page.locator('#claude-consent-revoke').click();
    await h.waitToast(page, /ask before sending/);
    assert.equal(await settingValue(page, 'claudeConsent'), '');
    assert.equal(await page.locator('#claude-consent-revoke').isHidden(), true);

    await scan(page);
    await page.locator('#dlg-consent').waitFor({ state: 'visible' });
    await page.locator('#dlg-consent').getByRole('button', { name: 'Cancel' }).click();
    assert.equal(calls.length, 2);

    // Remove key: clears the key and the consent.
    await h.nav(page, 'settings');
    await page.locator('#s-key-remove').click();
    await h.waitToast(page, /Key removed/);
    assert.equal(await settingValue(page, 'apiKey'), '');
    assert.equal(await page.locator('#s-key').inputValue(), '');
  });
});

test('"Only until I close this tab" keeps the key out of the database', async () => {
  const calls = [];
  await h.withApp(OPTS(calls), async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-key', KEY);
    assert.equal(await settingValue(page, 'apiKey'), KEY);
    await h.setSetting(page, '#s-key-storage', 'session');
    assert.equal(await settingValue(page, 'apiKey'), '', 'moved out of IndexedDB');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('cellarbook.apiKey')), KEY);

    await page.reload();
    await h.waitBooted(page);
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-key').inputValue(), KEY, 'still there in this tab');
    await scan(page);
    await page.locator('#dlg-consent').getByRole('button', { name: 'Send to Anthropic' }).click();
    await notice(page).filter({ hasText: /Label read/ }).waitFor();
    const { headers } = calls[0];
    assert.ok(headers['x-api-key'] === KEY || headers.authorization === `Bearer ${KEY}`);

    // A new tab (new session) doesn't have it.
    const other = await page.context().newPage();
    await other.goto(`${h.baseUrl}/#settings`);
    await h.waitBooted(other);
    assert.equal(await other.locator('#s-key').inputValue(), '');
    await other.close();

    await h.setSetting(page, '#s-key-storage', 'device');
    assert.equal(await settingValue(page, 'apiKey'), KEY, 'moved back');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('cellarbook.apiKey')), null);
  });
});

test('Claude’s US-dollar value is not shown under another currency', async () => {
  const calls = [];
  await h.withApp(OPTS(calls), async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-currency', '€');
    await h.setSetting(page, '#s-key', KEY);
    await scan(page);
    await page.locator('#dlg-consent').getByRole('button', { name: 'Send to Anthropic' }).click();
    await notice(page).filter({ hasText: /Label read/ }).waitFor();
    const form = page.locator('#add-form-host form');
    assert.equal(await form.locator('[name=value]').inputValue(), '', 'no US$ figure in a € field');
    assert.match(await form.locator('.value-note').innerText(), /US\$120/);
    assert.equal(await form.locator('[name=producer]').inputValue(), 'Château Consent');
  });
});

test('the photo, CSV and backup pickers are reachable and usable by keyboard', async () => {
  await h.withApp({ mobile: true }, async ({ page }) => {
    // Keep intercepting file choosers, so none is left open to block the next one.
    const chosen = [];
    page.on('filechooser', (fc) => { fc.element().evaluate((e) => e.id).then((id) => chosen.push(id)); });
    await h.openApp(page, 'add');
    for (const [view, name] of [['add', 'Take photo'], ['add', 'Choose photo'], ['settings', 'Import CSV'], ['settings', 'Restore backup']]) {
      await h.nav(page, view);
      const btn = page.getByRole('button', { name, exact: true });
      await btn.focus();
      assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BUTTON', name);
      const box = await btn.boundingBox();
      assert.ok(box.height >= 44 && box.width >= 44, `${name} is a 44px target (${box.width}x${box.height})`);
      const before = chosen.length;
      await page.keyboard.press('Enter');
      for (let i = 0; i < 50 && chosen.length === before; i++) await page.waitForTimeout(100);
      assert.equal(chosen.length, before + 1, `${name} opens a file chooser`);
    }
    // Tab order in Add reaches the photo buttons before "Type it in".
    await h.nav(page, 'add');
    await page.evaluate(() => { const t = document.getElementById('add-title'); t.tabIndex = -1; t.focus(); });
    const order = [];
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => document.activeElement.textContent.trim()));
    }
    const iTake = order.indexOf('Take photo');
    assert.ok(iTake >= 0 && iTake < order.indexOf('Choose photo'), `tab order: ${order}`);
    assert.deepEqual(chosen, ['photo-camera', 'photo-library', 'import-csv', 'import-json']);
  });
});

test('"Erase all data" from Settings removes the cellar, the key and the consent', async () => {
  const calls = [];
  await h.withApp(OPTS(calls), async ({ page, dialogs }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-key', KEY);
    await h.setSetting(page, '#s-theme', 'dark');
    await page.evaluate(() => sessionStorage.setItem('cellarbook.apiKey', 'x'));
    await h.nav(page, 'settings');
    dialogs.answers.push(true);
    await page.locator('#clear-all').click();
    await h.waitToast(page, /All data erased/);
    assert.match(dialogs.log.at(-1).message, /Anthropic API key/);
    assert.equal((await h.dbAll(page, 'wines')).length, 0);
    assert.equal((await h.dbAll(page, 'consumed')).length, 0);
    assert.equal(await settingsRow(page, 'apiKey'), null);
    assert.equal(await settingsRow(page, 'theme'), null);
    assert.equal(await page.evaluate(() => sessionStorage.getItem('cellarbook.apiKey')), null);
    await page.waitForFunction(() => !document.getElementById('view-dashboard').hidden);
    assert.notEqual(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-key').inputValue(), '');
    assert.equal(calls.length, 0);
  });
});
