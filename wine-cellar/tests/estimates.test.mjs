import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ESTIMATES, UNLISTED_DAYS, estimateFor } from '../js/estimates.js';
import { PRICE_FIELDS, withoutListing } from '../js/pricelookup.js';
import { cleanWineFields } from '../js/sanitize.js';
import { listsWine, shopPrice, ABROAD, RATES_URL, SHOPS, MORE_SHOPS } from '../js/shopprices.js';
import { parseWineDb } from '../js/winedb.js';

const db = parseWineDb(JSON.parse(await readFile(new URL('../data/winedb/winedb.json', import.meta.url), 'utf8')));
const byId = new Map(Array.from({ length: db.n }, (_, i) => [db.entry(i).id, db.entry(i)]));
const NOW = new Date('2026-12-24T12:00:00');
const entry = byId.get('usx-woodward-canyon-nelms-road-merlot');
const wine = (more = {}) => ({ refId: entry.id, producer: entry.producer, name: entry.wine, vintage: 2022, sizeMl: 750, value: '', valueUnlistedAt: '2026-12-20', ...more });

test('the table: known wines, sensible ranges, each shown for its own wine', () => {
  assert.ok(ESTIMATES.size > 1000);
  for (const [id, [low, high, from]] of ESTIMATES) {
    const e = byId.get(id);
    assert.ok(e, id);
    assert.ok(low >= 3 && high > low && high <= low * 4.5 && from >= 2, id);
    assert.deepEqual(estimateFor({ refId: id, producer: e.producer, name: e.wine, valueUnlistedAt: '2026-12-20' }, e, NOW), { low, high, from }, id);
  }
});

test('a wine with any price is never estimated', () => {
  assert.ok(estimateFor(wine(), entry, NOW));
  for (const p of [{ value: 30 }, { value: '30' }, { value: 0.5 }, { value: 30, valueSource: 'shops' }, { value: 30, valueSource: 'reference' }, { purchasePrice: 22 }]) {
    assert.equal(estimateFor(wine(p), entry, NOW), null, JSON.stringify(p));
  }
});

test('nor one without a recent check that found no listing, of another size, age or name', () => {
  const old = new Date(NOW - (UNLISTED_DAYS + 2) * 86_400_000).toISOString().slice(0, 10);
  for (const p of [{ valueUnlistedAt: undefined }, { valueUnlistedAt: old }, { valueUnlistedAt: 'x' }, { valueUnlistedAt: undefined, valueTriedAt: '2026-12-20' },
    { sizeMl: 1500 }, { sizeMl: 375 }, { vintage: 2005 }, { refId: 'other' }, { producer: 'Someone Else' }, { name: `${entry.wine} Library Reserve` }, { name: '' }]) {
    assert.equal(estimateFor(wine(p), entry, NOW), null, JSON.stringify(p));
  }
  assert.equal(estimateFor(wine(), null, NOW), null);
  assert.equal(estimateFor(wine(), entry, NOW, new Map()), null);
});

test('what a check leaves on the wine: a note that nobody lists it, never a figure', () => {
  const none = { price: null, listed: false, unlisted: true };
  const w = withoutListing({ id: 'a', value: '' }, none, '2026-12-24');
  assert.deepEqual(w, { id: 'a', value: '', valueTriedAt: '2026-12-24', valueUnlistedAt: '2026-12-24' });
  assert.equal(withoutListing({ value: 40 }, none, '2026-12-24').valueUnlistedAt, undefined);
  // Not everyone answered: proves nothing either way. Listed somewhere, if only in another vintage: taken back.
  assert.equal(withoutListing(w, { price: null, listed: false, unlisted: false }, '2026-12-25').valueUnlistedAt, '2026-12-24');
  assert.equal(withoutListing(w, { price: null, listed: true, unlisted: false }, '2026-12-25').valueUnlistedAt, undefined);
  assert.equal(withoutListing(w, { price: 50, listed: true, unlisted: false }, '2026-12-25').valueUnlistedAt, undefined);
  assert.ok(PRICE_FIELDS.includes('valueUnlistedAt')); // so it goes whenever a price arrives
  assert.equal(cleanWineFields({ valueUnlistedAt: '2026-12-24' }).valueUnlistedAt, '2026-12-24');
  assert.equal(cleanWineFields({ value: 10, valueUnlistedAt: '2026-12-24' }).valueUnlistedAt, undefined);
  assert.equal(cleanWineFields({ valueUnlistedAt: 'soon' }).valueUnlistedAt, undefined);
});

const NOBODY = { producer: 'Zyxton Cellars', name: 'Quillfeather', type: 'Red', vintage: 2021, sizeMl: 750 };
const reply = (nodes) => ({ ok: true, status: 200, json: async () => ({ data: { exact: { nodes }, any: { nodes: [] } } }) });
const listing = (title, price) => ({ title, handle: 'x', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: String(price), currencyCode: 'USD' } }] } });
const RATES = [...new Set(['EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'ZAR', 'CHF', 'SGD', 'HKD', 'JPY', ...Object.values(ABROAD).flat().filter((x) => /^[A-Z]{3}$/.test(x))])].map((quote) => ({ date: '2026-12-24', base: 'USD', quote, rate: 1 }));
const check = (answer, opts = {}) => shopPrice(NOBODY, { fetch: async (url) => (String(url) === RATES_URL ? { ok: true, status: 200, json: async () => RATES } : answer(new URL(url).host)), carriers: async () => [], abroad: true, ...opts });

test('“no shop lists it” needs everyone asked, nearly all answering, and no listing in any vintage', async () => {
  const none = await check(() => reply([]));
  assert.equal(none.price, null);
  assert.equal(none.unlisted, true);
  assert.equal((await check(() => reply([]), { abroad: false })).unlisted, false);
  const down = Object.keys(SHOPS).slice(0, 8);
  assert.equal((await check((h) => { if (down.includes(h)) throw new Error('down'); return reply([]); })).unlisted, false);
  const far = Object.keys(MORE_SHOPS).slice(0, 8);
  assert.equal((await check((h) => { if (far.includes(h)) throw new Error('down'); return reply([]); })).unlisted, false);
  // A shop known to stock the producer didn't answer.
  assert.equal((await check((h) => { if (h === 'stocks.example.com') throw new Error('down'); return reply([]); }, { carriers: async () => [{ host: 'stocks.example.com', name: 'Stocks', place: '' }] })).unlisted, false);
  const ancient = await check((h) => reply(h === Object.keys(SHOPS)[0] ? [listing('Zyxton Cellars Quillfeather 1988', 300)] : []));
  assert.equal(ancient.price, null);
  assert.equal(ancient.listed, true);
  assert.equal(ancient.unlisted, false);
  const priced = await check((h) => reply(h === Object.keys(SHOPS)[0] ? [listing('Zyxton Cellars Quillfeather 2021', 60)] : []));
  assert.equal(priced.price, 60);
  assert.equal(priced.unlisted, false);
  assert.equal(listsWine(NOBODY, [{ shop: 'a', title: 'Zyxton Cellars Quillfeather 1988', variant: '', price: 300 }]), true);
  assert.equal(listsWine(NOBODY, [{ shop: 'a', title: 'Zyxton Cellars Quillfeather 2021 1.5L', variant: '', price: 130 }]), true);
  assert.equal(listsWine(NOBODY, [{ shop: 'a', title: 'Zyxton Cellars Moonraker 2021', variant: '', price: 30 }]), false);
});
