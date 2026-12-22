// Market prices found by Claude's web search (js/pricelookup.js), and the fields every price source
// saves. The API is never called: clients are fakes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  lookupPrice, interpretPrice, currencyCode, estimatePriceCost, duePrices, isOwnPrice, priceKey, priceToWineFields, withoutPriceSource, PRICE_TOOL,
} from '../js/pricelookup.js';
import { sanitizeBackup, sanitizeWine } from '../js/sanitize.js';

const TODAY = new Date(2026, 11, 22);
const WINE = { producer: 'Ridge', name: 'Monte Bello', vintage: 2019, sizeMl: 750, notes: 'secret note', purchasePrice: 777, location: 'Rack Z', photo: 'data:image/jpeg;base64,AAAA' };
const URLS = ['https://a.example/ridge', 'https://b.example/ridge/', 'https://c.example/ridge'];
const offer = (url, price, o = {}) => ({ url, seller: 'Shop', price, currency: 'USD', vintage: 2019, bottle_ml: 750, ...o });
const reply = (offers, { stop_reason = 'tool_use', summary = 'Found.' } = {}) => ({
  model: 'claude-opus-5-5', stop_reason,
  content: [
    { type: 'server_tool_use', name: 'web_search', input: { query: 'ridge' } },
    { type: 'web_search_tool_result', content: URLS.map((url) => ({ type: 'web_search_result', url, title: 'Page' })) },
    { type: 'tool_use', name: PRICE_TOOL.name, input: { offers, summary } },
  ],
  usage: { input_tokens: 10000, output_tokens: 1000, server_tool_use: { web_search_requests: 1 } },
});
const run = (offers, wine = WINE, cur = 'USD', o) => interpretPrice([reply(offers, o)], wine, cur, TODAY);

test('the middle of the verified offers, with low, high and sources', () => {
  const r = run([offer(URLS[0], 200), offer(URLS[1], 260), offer(URLS[2], 230)]);
  assert.deepEqual([r.price, r.low, r.high, r.currency, r.checkedAt], [230, 200, 260, 'USD', '2026-12-22']);
  assert.deepEqual(r.sources.map((s) => s.price), [200, 260, 230]);
  assert.ok(Math.abs(r.cost.usd - (0.01 + 0.04 + 0.02)) < 1e-9);
});
test('an offer whose page the search didn’t return is dropped, and so is a nonsense price', () => {
  const r = run([offer('https://invented.example/x', 5), offer(URLS[0], 0), offer(URLS[1], -3), offer(URLS[2], 'x')]);
  assert.equal(r.price, null);
  assert.deepEqual(r.sources, []);
});
test('another vintage or size is reported, never used as the price', () => {
  const r = run([offer(URLS[0], 90, { vintage: 2016 }), offer(URLS[1], 500, { bottle_ml: 1500 }), offer(URLS[2], 80, { vintage: 0 })]);
  assert.equal(r.price, null);
  assert.deepEqual(r.other.map((o) => [o.vintage, o.sizeMl, o.price]), [[2016, 750, 90], [2019, 1500, 500], [0, 750, 80]]);
  assert.equal(run([offer(URLS[0], 45, { vintage: 0 })], { ...WINE, vintage: '' }).price, 45, 'a non-vintage wine');
});
test('currencies are never mixed; the one asked for wins, else it is named', () => {
  assert.equal(run([offer(URLS[0], 200), offer(URLS[1], 150, { currency: 'GBP' })]).price, 200);
  const r = run([offer(URLS[0], 200)], WINE, 'EUR');
  assert.deepEqual([r.price, r.currency], [200, 'USD']);
});
test('refused, cut-off and off-schema answers are errors, not prices', () => {
  assert.throws(() => run([], WINE, 'USD', { stop_reason: 'refusal' }), { code: 'refusal' });
  for (const stop_reason of ['max_tokens', 'schema_enforcement_failed']) assert.throws(() => run([offer(URLS[0], 200)], WINE, 'USD', { stop_reason }), { code: 'parse' });
});
test('the request: wine details only, few searches, low effort; a paused turn is resumed', async () => {
  const sent = [];
  const script = [{ stop_reason: 'pause_turn', content: reply([]).content.slice(0, 2), usage: {} }, reply([offer(URLS[0], 210)])];
  const client = { beta: { messages: { create: async (p) => { sent.push(p); return script[sent.length - 1]; } } } };
  const r = await lookupPrice(WINE, { client, currency: 'USD', today: TODAY });
  assert.equal(r.price, 210);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].tools[0].max_uses, 2);
  assert.equal(sent[0].output_config.effort, 'low');
  const text = JSON.stringify(sent[0].messages);
  assert.match(text, /Monte Bello/);
  assert.match(text, /in USD/);
  assert.doesNotMatch(text, /secret|777|Rack Z|base64/);
  await assert.rejects(lookupPrice(WINE, {}), { code: 'auth', message: /market prices/ });
});
test('currency symbols: only unambiguous ones', () => {
  assert.deepEqual(['$', '€', '£', 'chf', 'A$', '¥', 'kr', '', 'xyz'].map(currencyCode), ['USD', 'EUR', 'GBP', 'CHF', 'AUD', '', '', '', '']);
});
test('cost follows the model', () => {
  const one = estimatePriceCost(1, 'claude-opus-5-5');
  assert.ok(one.low > 0.03 && one.high < 0.25 && one.low < one.high);
  assert.ok(estimatePriceCost(1, 'claude-haiku-5-5').high < one.high);
});
test('what is due: in stock, not the person’s own price, about weekly, longest unchecked first', () => {
  const w = (id, o) => ({ id, producer: 'P', quantity: 1, value: 10, valueSource: 'shops', ...o });
  const list = [w('recent', { valueCheckedAt: '2026-12-17' }), w('old', { valueCheckedAt: '2026-12-01' }), w('older', { valueCheckedAt: '2026-01-01' }),
    w('never', { value: '', valueSource: undefined }), w('own', { valueSource: undefined }), w('gone', { quantity: 0 }),
    w('nothing found lately', { valueCheckedAt: '2026-01-01', valueTriedAt: '2026-12-20' })];
  assert.deepEqual(duePrices(list, TODAY).map((x) => x.id), ['never', 'older', 'old']);
  assert.ok(isOwnPrice(list[4]) && !isOwnPrice(list[3]) && !isOwnPrice(list[0]));
});
test('price records survive a backup; anything unsafe or unknown makes the price the person’s own', () => {
  for (const source of ['web', 'shops']) {
    const w = { ...WINE, id: 'w1', quantity: 1, ...priceToWineFields({ ...run([offer(URLS[0], 200)]), soldOut: true }, source) };
    const [back] = sanitizeBackup(JSON.parse(JSON.stringify({ wines: [w], consumed: [] }))).wines;
    for (const k of ['value', 'valueSource', 'valueCheckedAt', 'valueTriedAt', 'valueCurrency', 'valueSources', 'valueSoldOut']) assert.deepEqual(back[k], w[k], k);
    const bad = sanitizeWine({ ...w, valueSources: [{ url: 'javascript:alert(1)', price: 1 }], valueCurrency: '<b>', valueCheckedAt: 'x', valueSoldOut: 'yes' });
    assert.deepEqual([bad.valueSources, bad.valueCurrency, bad.valueCheckedAt, bad.valueSoldOut], [undefined, undefined, undefined, undefined]);
    const odd = sanitizeWine({ ...w, valueSource: '<img>' });
    assert.ok(isOwnPrice(odd) && !('valueSources' in odd));
    assert.ok(isOwnPrice(withoutPriceSource(w)));
  }
  assert.notEqual(priceKey(WINE), priceKey({ ...WINE, vintage: 2018 }));
  assert.equal(priceKey(WINE), priceKey({ ...WINE, vintage: '2019', sizeMl: '' }));
});
