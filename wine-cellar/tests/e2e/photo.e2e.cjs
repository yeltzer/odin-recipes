'use strict';
// Add-by-photo: reader "off" (photo only) and the Claude reader with api.anthropic.com mocked.
// The real API is never called: every external request not mocked here is aborted and fails the test.
//
// The SDK is the app's vendored copy (vendor/anthropic-sdk-1.23.0), served locally like the
// rest of the app, so the request checked here is the one the real SDK builds.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let png;
before(async () => {
  await h.setup();
  png = await h.makeLabelPng('CHÂTEAU MOCK\nPauillac\n2015');
});
after(h.teardown);

const LABEL = {
  producer: 'Château Mock', wine_name: 'Grand Vin', vintage: 2015, wine_type: 'Red',
  varietal: 'Cabernet Sauvignon, Merlot', appellation: 'Pauillac', region: 'Bordeaux', country: 'France',
  size_ml: 1500, drink_from_year: 2025, drink_by_year: 2045, window_notes: 'Classic Pauillac vintage.',
  estimated_value_usd: 180, confidence: 'high',
};
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS', 'access-control-expose-headers': '*',
};

/** Mocks api.anthropic.com; returns the captured API calls. */
function claudeMocks(calls, { status = 200, label = LABEL } = {}) {
  return async (ctx) => {
    await ctx.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      calls.push({ url: req.url(), headers: await req.allHeaders(), body: JSON.parse(req.postData() || '{}') });
      if (status !== 200) {
        return route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' },
          body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }) });
      }
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json', 'request-id': 'req_e2e_mock' },
        body: JSON.stringify({
          id: 'msg_e2e_mock', type: 'message', role: 'assistant', model: calls.at(-1).body.model,
          content: [{ type: 'text', text: JSON.stringify(label) }],
          stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 120 },
        }),
      });
    });
  };
}

// The first photo sent to Anthropic needs the user's go-ahead (see consent.e2e.cjs).
async function sendToAnthropic(page) {
  const dlg = page.locator('#dlg-consent');
  await dlg.waitFor({ state: 'visible' });
  await dlg.getByRole('button', { name: 'Send to Anthropic' }).click();
}

test('add by photo with reader off attaches the photo', async () => {
  await h.withApp(async ({ page, external }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-reader', 'off');
    await h.nav(page, 'add');
    assert.match(await page.locator('#reader-hint').innerText(), /Label reading is off/);
    await page.locator('#photo-camera').setInputFiles(png);
    await page.locator('#capture-preview img').waitFor();
    assert.match(await page.locator('#capture-preview img').getAttribute('src'), /^data:image\/jpeg;base64,/);
    const form = page.locator('#add-form-host form');
    await form.locator('[name=producer]').fill('Photo Only Estate');
    await form.locator('[name=vintage]').fill('2018');
    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const [w] = await h.dbAll(page, 'wines');
    assert.match(w.photo, /^data:image\/jpeg;base64,/);
    // Downscaled to ≤ 640px for storage
    const dims = await page.evaluate((src) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = src; }), w.photo);
    assert.ok(Math.max(...dims) <= 640, `photo ${dims}`);
    assert.equal(await page.locator(`#wine-list li[data-id="${w.id}"] img.thumb`).count(), 1);
    await page.locator(`#wine-list [data-open="${w.id}"]`).click();
    assert.equal(await page.locator('#dlg-wine img.detail-photo').count(), 1);
    // Capture preview is reset after saving
    await page.keyboard.press('Escape');
    await h.nav(page, 'add');
    assert.equal(await page.locator('#capture-preview img').count(), 0);
    assert.deepEqual(external, []);
  });
});

test('Claude reader (mocked API) prefills the form from the label', async (t) => {
  const calls = [];
  await h.withApp({ mocks: claudeMocks(calls), timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-reader', 'claude');
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-dummy-key');
    await h.nav(page, 'add');
    assert.match(await page.locator('#reader-hint').innerText(), /Claude will read the label/);
    await page.locator('#photo-library').setInputFiles(png);
    await sendToAnthropic(page);
    const notice = page.locator('#add-form-host p.notice');
    await notice.waitFor({ timeout: 30000 });
    assert.match(await notice.innerText(), /Label read/);

    assert.equal(calls.length, 1, 'one API call');
    const { headers, body } = calls[0];
    // The key travels as x-api-key or (newer SDKs) Authorization: Bearer.
    assert.ok(headers['x-api-key'] === 'sk-ant-e2e-dummy-key' || headers.authorization === 'Bearer sk-ant-e2e-dummy-key', 'API key sent');
    assert.equal(headers['anthropic-dangerous-direct-browser-access'], 'true');
    assert.equal(body.model, 'claude-opus-5-5');
    const content = body.messages[0].content;
    const img = content.find((c) => c.type === 'image');
    assert.equal(img.source.media_type, 'image/jpeg');
    assert.ok(img.source.data.length > 1000, 'image sent as base64');
    assert.equal(body.output_config.format.type, 'json_schema');
    assert.ok(body.output_config.format.schema.required.includes('drink_by_year'));

    const form = page.locator('#add-form-host form');
    const val = (n) => form.locator(`[name=${n}]`).inputValue();
    assert.equal(await val('producer'), 'Château Mock');
    assert.equal(await val('name'), 'Grand Vin');
    assert.equal(await val('vintage'), '2015');
    assert.equal(await val('type'), 'Red');
    assert.equal(await val('varietal'), 'Cabernet Sauvignon, Merlot');
    assert.equal(await val('appellation'), 'Pauillac');
    assert.equal(await val('region'), 'Bordeaux');
    assert.equal(await val('country'), 'France');
    assert.equal(await val('sizeMl'), '1500');
    assert.equal(await val('drinkFrom'), '2025');
    assert.equal(await val('drinkBy'), '2045');
    assert.equal(await val('value'), '180');
    await form.locator('.window-est').filter({ hasText: 'Classic Pauillac vintage.' }).waitFor();
    assert.ok(await page.locator('#capture-preview img').count(), 'photo preview');

    await form.getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const [w] = await h.dbAll(page, 'wines');
    assert.equal(w.windowSource, 'claude');
    assert.equal(w.windowNote, 'Classic Pauillac vintage.');
    assert.match(w.photo, /^data:image\/jpeg/);
    assert.equal(w.confidence, undefined, 'confidence is not stored');
  });
});

test('Claude reader: low confidence and API errors fall back to the form', async () => {
  const calls = [];
  await h.withApp({ mocks: claudeMocks(calls, { label: { ...LABEL, confidence: 'low', vintage: 0, drink_from_year: 0, drink_by_year: 0, estimated_value_usd: 0 } }), timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-reader', 'claude');
    await h.setSetting(page, '#s-key', 'sk-ant-e2e-dummy-key');
    await h.nav(page, 'add');
    await page.locator('#photo-library').setInputFiles(png);
    await sendToAnthropic(page);
    const notice = page.locator('#add-form-host p.notice');
    await notice.waitFor({ timeout: 30000 });
    assert.match(await notice.innerText(), /Low confidence/);
    const form = page.locator('#add-form-host form');
    assert.equal(await form.locator('[name=vintage]').inputValue(), '', 'vintage 0 → NV');
    assert.equal(await form.locator('[name=drinkFrom]').inputValue(), '', 'no window → estimate');
    assert.equal(await form.locator('[name=value]').inputValue(), '');
  });

  await h.withApp({
    mocks: async (ctx) => {
      await claudeMocks([], { status: 401 })(ctx);
      // After an auth error the app may fall back to on-device OCR; keep its CDN offline.
      await ctx.route('https://cdn.jsdelivr.net/**', (route) => route.fulfill({ status: 503, body: '' }));
    },
    timeout: 30000,
    // The browser logs the failed 401 fetch (and the unavailable OCR engine) itself.
    allowConsoleErrors: [/status of 401/, /status of 503/],
  }, async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-reader', 'claude');
    await h.setSetting(page, '#s-key', 'sk-ant-bad');
    await h.nav(page, 'add');
    await page.locator('#photo-library').setInputFiles(png);
    await sendToAnthropic(page);
    const notice = page.locator('#add-form-host p.notice');
    await notice.waitFor({ timeout: 30000 });
    assert.match(await notice.innerText(), /Couldn’t read the label|Used on-device reading instead/);
    assert.ok(await page.locator('#capture-preview img').count(), 'photo is kept');
    await page.locator('#add-form-host [name=producer]').fill('Typed After Error');
    await page.locator('#add-form-host [name=vintage]').fill('2018');
    await page.locator('#add-form-host').getByRole('button', { name: 'Add to cellar' }).click();
    await page.waitForFunction(() => !document.getElementById('view-cellar').hidden);
    const [w] = await h.dbAll(page, 'wines');
    assert.match(w.photo, /^data:image\/jpeg/, 'photo saved even though reading failed');
  });
});

test('"Claude" reader without a key falls back to on-device hint (no API call)', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.setSetting(page, '#s-reader', 'claude');
    await h.nav(page, 'add');
    assert.match(await page.locator('#reader-hint').innerText(), /On-device text recognition/);
  });
});
