'use strict';
// Look up published drinking windows: Claude + server-side web search, with
// api.anthropic.com mocked by page.route. The real API is never called.
//
// The SDK comes from esm.sh, as in photo.e2e.cjs: the real one when esm.sh is
// reachable, otherwise a tiny stub that posts the same request with fetch.
// Force one with E2E_SDK=real or E2E_SDK=stub.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const h = require('./helpers.cjs');

let sdkMode = process.env.E2E_SDK || '';
before(async () => {
  await h.setup();
  if (!sdkMode) {
    try {
      const r = await fetch('https://esm.sh/@anthropic-ai/sdk@1.23.0', { method: 'HEAD', signal: AbortSignal.timeout(5000) });
      sdkMode = r.ok ? 'real' : 'stub';
    } catch { sdkMode = 'stub'; }
  }
});
after(h.teardown);

const STUB_SDK = `
export default class Anthropic {
  constructor({ apiKey }) {
    const post = async ({ betas, ...body }, opts = {}) => {
      const r = await fetch('https://api.anthropic.com/v1/messages?beta=true', {
        method: 'POST', signal: opts.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01',
          'anthropic-beta': (betas || []).join(','), 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify(body),
      });
      if (!r.ok) { const e = new Error(r.status + ' ' + (await r.text())); e.status = r.status; throw e; }
      return r.json();
    };
    this.beta = { messages: { create: post, parse: post } };
  }
}
export const betaJSONSchemaOutputFormat = (schema) => ({ type: 'json_schema', schema });
`;
const CORS = {
  'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS', 'access-control-expose-headers': '*',
};
const Y = new Date().getFullYear();

/** A finished lookup: two searches' results, a citation, and the record_drinking_window call. */
function lookupResponse(model) {
  return {
    id: 'msg_e2e_lookup', type: 'message', role: 'assistant', model, stop_sequence: null, stop_reason: 'tool_use',
    container: null,
    content: [
      { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'Conterno Cascina Francia drinking window' } },
      { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [
        { type: 'web_search_result', url: 'https://critic.example.com/conterno-francia', title: 'Cascina Francia review', page_age: 'March 2, 2024', encrypted_content: 'x' },
        { type: 'web_search_result', url: 'https://merchant.example.org/barolo/francia/', title: 'Barolo Francia at Merchant', page_age: null, encrypted_content: 'x' },
      ] },
      { type: 'text', text: 'Critics agree.', citations: [{ type: 'web_search_result_location', url: 'https://critic.example.com/conterno-francia', title: 'Cascina Francia review', cited_text: 'Drink 2026–2050', encrypted_index: 'x' }] },
      { type: 'tool_use', id: 'toolu_1', name: 'record_drinking_window', input: {
        drink_from_year: Y + 1, drink_by_year: Y + 25, confidence: 'high',
        summary: 'A critic and a merchant agree on this window.',
        sources: [
          { url: 'https://critic.example.com/conterno-francia', title: 'Cascina Francia <b>review</b>', publisher: 'Example Critic', drink_from_year: Y + 1, drink_by_year: Y + 25 },
          { url: 'https://merchant.example.org/barolo/francia', title: 'Merchant listing', publisher: 'Merchant', drink_from_year: 0, drink_by_year: 0 },
          { url: 'https://invented.example.net/not-in-results', title: 'Made up', publisher: 'Nobody', drink_from_year: 1, drink_by_year: 2 },
        ],
      } },
    ],
    usage: { input_tokens: 42000, output_tokens: 3200, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: 1, web_fetch_requests: 0 } },
  };
}

/** Mocks for esm.sh and api.anthropic.com. `hold`: a promise the API waits on before answering. */
function mocks(calls, { status = 200, hold = null } = {}) {
  return async (ctx) => {
    await ctx.route('https://esm.sh/**', async (route) => {
      if (sdkMode === 'real') {
        try { return await route.fulfill({ response: await route.fetch() }); } catch { /* fall through to stub */ }
      }
      return route.fulfill({ status: 200, contentType: 'application/javascript', headers: CORS, body: STUB_SDK });
    });
    await ctx.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
      calls.push({ headers: await req.allHeaders(), body: JSON.parse(req.postData() || '{}') });
      if (hold) await hold;
      try {
        if (status !== 200) {
          return await route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json', 'x-should-retry': 'false' },
            body: JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }) });
        }
        return await route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json', 'request-id': 'req_e2e' },
          body: JSON.stringify(lookupResponse(calls.at(-1).body.model)) });
      } catch { /* the page cancelled the request */ }
    });
  };
}

async function openByProducer(page, producer) {
  const w = (await h.dbAll(page, 'wines')).find((x) => x.producer === producer);
  await h.nav(page, 'cellar');
  await page.locator(`#wine-list [data-open="${w.id}"]`).click();
  await page.locator('#dlg-wine[open]').waitFor();
  return w;
}

test('lookup → use window → "Published sources (2)" badge → survives a reload', async () => {
  const calls = [];
  await h.withApp({ mocks: mocks(calls), timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-key', 'sk-ant-test');
    const w0 = await openByProducer(page, 'Giacomo Conterno');
    const dlg = page.locator('#dlg-wine');
    assert.match(await dlg.locator('.win-src').first().innerText(), /Estimated from style/);
    const btn = dlg.getByRole('button', { name: 'Look up published window' });
    assert.match(await btn.getAttribute('title'), /Sends this wine’s producer.*to Anthropic/);
    await btn.click();
    const panel = dlg.locator('#lookup-panel-detail');
    await panel.locator('.lookup-window').filter({ hasText: `Published window: ${Y + 1}–${Y + 25}` }).waitFor();
    assert.match(await panel.innerText(), /High confidence/);
    assert.match(await panel.innerText(), /This lookup cost about \$0\.\d\d \(1 web search\)/);
    // The invented source is gone; markup in a title is shown as text.
    const links = panel.locator('.win-sources a');
    assert.equal(await links.count(), 2);
    assert.match(await links.first().innerText(), /Cascina Francia <b>review<\/b>/);

    // The request the app sent.
    assert.equal(calls.length, 1);
    const { body, headers } = calls[0];
    assert.equal(body.fallbacks, 'default');
    assert.match(headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
    assert.equal(body.tools[0].type, 'web_search_20260318');
    assert.equal(body.tools[1].name, 'record_drinking_window');
    assert.match(body.messages[0].content, /"producer": "Giacomo Conterno"/);
    assert.doesNotMatch(body.messages[0].content, /Basement rack|260/); // no location or price

    await panel.getByRole('button', { name: 'Use this window' }).click();
    await h.waitToast(page, /updated from published sources/);
    const badge = dlg.locator('.win-prov .win-src');
    await badge.filter({ hasText: 'Published sources (2)' }).waitFor();
    assert.equal(await badge.getAttribute('class'), 'win-src win-src--web');
    const a = dlg.locator('.win-sources a').first();
    assert.equal(await a.getAttribute('target'), '_blank');
    assert.equal(await a.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(await a.getAttribute('href'), 'https://critic.example.com/conterno-francia');
    assert.match(await dlg.locator('.win-sources summary').innerText(), /2 sources · checked/);
    assert.match(await dlg.locator('.winbar').getAttribute('aria-label'), new RegExp(`${Y + 1} to ${Y + 25}`));

    const w = (await h.dbAll(page, 'wines')).find((x) => x.id === w0.id);
    assert.deepEqual([w.drinkFrom, w.drinkBy, w.windowSource], [Y + 1, Y + 25, 'web']);
    assert.equal(w.windowSources.length, 2);
    assert.match(w.windowCheckedAt, /^\d{4}-\d\d-\d\d$/);
    assert.match(w.windowNote, /agree/);

    // The list row no longer says (est.).
    await page.keyboard.press('Escape');
    const row = page.locator(`#wine-list li[data-id="${w.id}"]`);
    assert.doesNotMatch(await row.innerText(), /\(est\.\)/);

    await page.reload();
    await h.waitBooted(page);
    await openByProducer(page, 'Giacomo Conterno');
    await dlg.locator('.win-prov .win-src').filter({ hasText: 'Published sources (2)' }).waitFor();

    // Editing the wine without touching the window keeps its sources.
    await dlg.getByRole('button', { name: 'Edit' }).click();
    const form = dlg.locator('form');
    await form.locator('[name=notes]').fill('Decant');
    await form.getByRole('button', { name: 'Save changes' }).click();
    await form.waitFor({ state: 'detached' });
    await dlg.locator('.win-prov .win-src').filter({ hasText: 'Published sources (2)' }).waitFor();
    // Changing a year makes it yours, and the sources go.
    await dlg.getByRole('button', { name: 'Edit' }).click();
    await form.locator('[name=drinkBy]').fill(String(Y + 20));
    await form.getByRole('button', { name: 'Save changes' }).click();
    await form.waitFor({ state: 'detached' });
    await dlg.locator('.win-prov .win-src').filter({ hasText: 'Your window' }).waitFor();
    const w2 = (await h.dbAll(page, 'wines')).find((x) => x.id === w0.id);
    assert.deepEqual([w2.windowSource, w2.windowSources, w2.windowCheckedAt], ['manual', undefined, undefined]);
  });
});

test('a manual window is only replaced by an explicit choice; Keep current leaves it', async () => {
  const calls = [];
  await h.withApp({ mocks: mocks(calls), timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-key', 'sk-ant-test');
    const w0 = await openByProducer(page, 'Château Montrose');
    const dlg = page.locator('#dlg-wine');
    assert.match(await dlg.locator('.win-prov .win-src').innerText(), /Your window/);
    await dlg.getByRole('button', { name: 'Look up published window' }).click();
    const panel = dlg.locator('#lookup-panel-detail');
    await panel.getByRole('button', { name: 'Replace your window with this' }).waitFor();
    await panel.getByRole('button', { name: 'Keep current' }).click();
    assert.equal(await panel.isHidden(), true);
    const w = (await h.dbAll(page, 'wines')).find((x) => x.id === w0.id);
    assert.deepEqual([w.drinkFrom, w.drinkBy, w.windowSource ?? ''], [w0.drinkFrom, w0.drinkBy, w0.windowSource ?? '']);
  });
});

test('the edit form fills the years from a lookup; saving stores the published window', async () => {
  const calls = [];
  await h.withApp({ mocks: mocks(calls), timeout: 30000 }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-key', 'sk-ant-test');
    const w0 = await openByProducer(page, 'Giacomo Conterno');
    const dlg = page.locator('#dlg-wine');
    await dlg.getByRole('button', { name: 'Edit' }).click();
    const form = dlg.locator('form');
    await form.getByRole('button', { name: 'Look up published window' }).click();
    await form.getByRole('button', { name: 'Use this window' }).click();
    assert.equal(await form.locator('[name=drinkFrom]').inputValue(), String(Y + 1));
    assert.equal(await form.locator('[name=drinkBy]').inputValue(), String(Y + 25));
    assert.equal(await form.locator('.window-prov .win-src').innerText(), 'Published sources (2)');
    // Nothing saved until Save.
    assert.equal((await h.dbAll(page, 'wines')).find((x) => x.id === w0.id).windowSource, undefined);
    await form.getByRole('button', { name: 'Save changes' }).click();
    await form.waitFor({ state: 'detached' });
    await dlg.locator('.win-prov .win-src').filter({ hasText: 'Published sources (2)' }).waitFor();
    const w = (await h.dbAll(page, 'wines')).find((x) => x.id === w0.id);
    assert.deepEqual([w.drinkFrom, w.windowSource, w.windowSources.length], [Y + 1, 'web', 2]);
  });
});

test('cancel stops the lookup and changes nothing', async () => {
  const calls = [];
  let release;
  const hold = new Promise((r) => { release = r; });
  await h.withApp({ mocks: mocks(calls, { hold }), timeout: 30000, allowConsoleErrors: [/aborted|cancel/i] }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-key', 'sk-ant-test');
    const w0 = await openByProducer(page, 'Giacomo Conterno');
    const dlg = page.locator('#dlg-wine');
    await dlg.getByRole('button', { name: 'Look up published window' }).click();
    const panel = dlg.locator('#lookup-panel-detail');
    await panel.locator('[role=status]').filter({ hasText: /Searching the web/ }).waitFor();
    assert.equal(await dlg.getByRole('button', { name: 'Look up published window' }).isDisabled(), true);
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await panel.filter({ hasText: 'Lookup cancelled. Your window is unchanged.' }).waitFor();
    release();
    assert.equal(await dlg.getByRole('button', { name: 'Look up published window' }).isDisabled(), false);
    const w = (await h.dbAll(page, 'wines')).find((x) => x.id === w0.id);
    assert.equal(w.windowSource, undefined);
    assert.equal(w.drinkFrom, undefined);
  });
});

test('an API error is shown in the panel and changes nothing', async () => {
  const calls = [];
  await h.withApp({ mocks: mocks(calls, { status: 529 }), timeout: 30000, allowConsoleErrors: [/status of 529/] }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await h.setSetting(page, '#s-key', 'sk-ant-test');
    const w0 = await openByProducer(page, 'Giacomo Conterno');
    const dlg = page.locator('#dlg-wine');
    await dlg.getByRole('button', { name: 'Look up published window' }).click();
    const alert = dlg.locator('#lookup-panel-detail [role=alert]');
    await alert.waitFor();
    assert.match(await alert.innerText(), /Couldn’t look up a published window: Claude is overloaded/);
    const w = (await h.dbAll(page, 'wines')).find((x) => x.id === w0.id);
    assert.equal(w.windowSource, undefined);
  });
});

test('no API key: explains and links to Settings; nothing is sent', async () => {
  const calls = [];
  await h.withApp({ mocks: mocks(calls) }, async ({ page }) => {
    await h.openApp(page);
    await h.loadSample(page);
    await openByProducer(page, 'Giacomo Conterno');
    const dlg = page.locator('#dlg-wine');
    await dlg.getByRole('button', { name: 'Look up published window' }).click();
    const alert = dlg.locator('#lookup-panel-detail [role=alert]');
    assert.match(await alert.innerText(), /needs an Anthropic API key/);
    await alert.getByRole('link', { name: 'Add your key in Settings' }).click();
    await page.waitForFunction(() => !document.getElementById('view-settings').hidden);
    assert.equal(calls.length, 0);
  });
});

test('settings: the after-scan lookup is off by default and explains what it sends', async () => {
  await h.withApp(async ({ page }) => {
    await h.openApp(page);
    await h.nav(page, 'settings');
    const box = page.locator('#s-lookup-after-scan');
    assert.equal(await box.isChecked(), false);
    assert.match(await page.locator('#s-lookup-note').innerText(), /send the wine’s producer.*to Anthropic.*costs about \$0\.\d\d–\$0\.\d\d/s);
    await box.check();
    await h.waitToast(page, /Saved/);
    await page.reload();
    await h.waitBooted(page);
    await h.nav(page, 'settings');
    assert.equal(await page.locator('#s-lookup-after-scan').isChecked(), true);
  });
});
