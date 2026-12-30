import test from 'node:test';
import assert from 'node:assert/strict';
import { recordPrice, pricesOf, priceTrend, priceSourceText, parsePrice, cleanPriceHistory, comparable, MAX_PRICES } from '../js/pricehistory.js';
import { sanitizeWine, sanitizeBackup } from '../js/sanitize.js';
import { priceToWineFields, withoutPriceSource } from '../js/pricelookup.js';
import { AT_WINERY } from '../js/shopprices.js';

const wine = (o = {}) => ({ id: 'w', producer: 'Ridge', name: 'Monte Bello', vintage: 2015, sizeMl: 750, quantity: 1, ...o });
const src = (publisher = 'Shop') => [{ title: 't', url: 'https://a.example/x', publisher }];
const shop = (w, price, checkedAt, more = {}) => {
  const next = { ...withoutPriceSource(w), ...priceToWineFields({ price, checkedAt, currency: 'USD', sources: src(), ...more }, more.source || 'shops') };
  return recordPrice(next, w, { today: checkedAt, currency: 'USD' });
};
const own = (w, value, today, more = {}) => recordPrice({ ...withoutPriceSource(w), value, ...more }, w, { today, currency: 'USD' });
const save = (w, more) => recordPrice({ ...w, ...more }, w, { today: '2026-12-30', currency: 'USD' });

test('shop prices: the same one only lasts longer, a new one is added, and the rise is stated', () => {
  let w = shop(wine(), 210, '2026-03-01');
  w = shop(w, 210, '2026-03-08');
  w = shop(w, 210, '2026-03-15');
  assert.deepEqual(w.priceHistory, ['2026-03-01/2026-03-15 210 USD shops']);
  w = shop(w, 260, '2026-12-30');
  assert.deepEqual(w.priceHistory, ['2026-03-01/2026-03-15 210 USD shops', '2026-12-30 260 USD shops']);
  const t = priceTrend(pricesOf(w));
  assert.deepEqual([t.first.price, t.first.from, t.last.price], [210, '2026-03-01', 260]);
});

test('an existing wine starts with the price and date it has', () => {
  const old = wine({ value: 200, valueSource: 'shops', valueCheckedAt: '2026-05-01', valueCurrency: 'USD' });
  assert.equal(pricesOf(old).length, 1);
  assert.deepEqual(shop(old, 230, '2026-06-01').priceHistory, ['2026-05-01 200 USD shops', '2026-06-01 230 USD shops']);
  const typed = wine({ value: '50' });
  assert.equal(save(typed, { notes: 'x' }).priceHistory, undefined, 'an unrelated edit gives it no made-up date');
  assert.deepEqual(own(typed, 60, '2026-06-01').priceHistory, ['? 50 USD own', '2026-06-01 60 USD own']);
});

test('a change of source or basis is never a rise or fall', () => {
  const first = shop(wine(), 210, '2026-03-01');
  for (const [more, text] of [
    [{ vintages: [2018, 2020] }, 'US shops, for the 2018 and 2020, not this vintage'],
    [{ undated: true }, 'US shops, vintage not stated'],
    [{ abroad: true }, 'Shops abroad, converted, this vintage'],
    [{ bottle: 1500 }, 'US shops, this vintage, sold as 1500 ml'],
    [{ soldOut: true }, 'US shops, this vintage, sold out, last asking price'],
    [{ sources: src(`Ridge${AT_WINERY}`) }, 'The winery’s own price, this vintage'],
    [{ source: 'web' }, 'Web search, this vintage'],
  ]) {
    const w = shop(first, 260, '2026-04-01', more);
    const list = pricesOf(w);
    assert.equal(list.length, 2);
    assert.equal(comparable(list[0], list[1]), false, text);
    assert.equal(priceTrend(list).first, undefined, text);
    assert.equal(priceSourceText(list[1]), text);
    // Back to the first kind: compared with that one, not with what came between.
    assert.equal(priceTrend(pricesOf(shop(w, 220, '2026-05-01'))).first.price, 210);
    // The same number on another basis is still another price.
    assert.equal(pricesOf(shop(first, 210, '2026-04-01', more)).length, 2);
  }
  const claude = (v) => ({ value: v, valueSource: 'claude' });
  const c = recordPrice(wine(claude(40)), null, { today: '2026-01-01', currency: 'USD' });
  assert.deepEqual(c.priceHistory, ['2026-01-01 40 USD claude']);
  assert.equal(priceTrend(pricesOf(save(c, claude(60)))).first, undefined, 'two of Claude’s estimates aren’t a market move');
  const eur = recordPrice({ ...own(wine(), 50, '2026-01-01'), value: 60 }, own(wine(), 50, '2026-01-01'), { today: '2026-02-01', currency: 'EUR' });
  assert.equal(priceTrend(pricesOf(eur, 'EUR')).first, undefined, 'nor is another currency');
});

test('the broad range and wines without a price add nothing', () => {
  assert.equal(recordPrice(wine({ value: 110, valueSource: 'reference' }), null, { today: '2026-01-01' }).priceHistory, undefined);
  assert.equal(recordPrice(wine({ value: '', valueUnlistedAt: '2026-01-01' }), null, { today: '2026-01-01' }).priceHistory, undefined);
  const w = shop(wine(), 210, '2026-03-01');
  assert.deepEqual(recordPrice({ ...withoutPriceSource(w), value: 110, valueSource: 'reference' }, w, { today: '2026-04-01' }).priceHistory, w.priceHistory);
});

test('clearing the price keeps the history; another vintage, size or wine starts afresh', () => {
  const w = own(shop(wine(), 210, '2026-03-01'), 250, '2026-04-01');
  const cleared = own(w, '', '2026-05-01');
  assert.deepEqual(cleared.priceHistory, w.priceHistory);
  assert.deepEqual(own(wine({ value: 50 }), '', '2026-05-01').priceHistory, ['? 50 USD own'], 'even one never written down before');
  assert.equal(own(cleared, 300, '2026-06-01').priceHistory.length, 3);
  for (const more of [{ vintage: 2016 }, { sizeMl: 1500 }, { name: 'Lytton Springs' }]) {
    assert.deepEqual(own(w, 300, '2026-06-01', more).priceHistory, ['2026-06-01 300 USD own']);
    // The old shop price is kept on the wine undated, as no longer known to be its own: not a price of the new one.
    assert.equal(recordPrice({ ...withoutPriceSource(w), ...more, value: 210, valueSource: 'shops' }, w, { today: '2026-06-01' }).priceHistory, undefined);
  }
  assert.equal(own(w, 300, '2026-06-01', { producer: 'RIDGE', name: 'Monte  Bello,' }).priceHistory.length, 3, 'spelling alone changes nothing');
});

test('typed twice in a day: the second is a correction', () => {
  const w = own(own(wine(), 21, '2026-06-01'), 210, '2026-06-01');
  assert.deepEqual(w.priceHistory, ['2026-06-01 210 USD own']);
  const back = own(own(own(wine(), 50, '2026-01-01'), 60, '2026-06-01'), 50, '2026-06-01');
  assert.deepEqual(back.priceHistory, ['2026-01-01/2026-06-01 50 USD own']);
});

test('capped: the first and newest stay, and 500 full histories stay small', () => {
  let w = wine();
  for (let i = 0; i < 200; i++) w = shop(w, 100 + i, new Date(Date.UTC(2020, 0, 1 + i * 7)).toISOString().slice(0, 10), { vintages: [2018, 2020] });
  const list = pricesOf(w);
  assert.equal(list.length, MAX_PRICES);
  assert.equal(list[0].price, 100);
  assert.deepEqual(list.slice(-12).map((p) => p.price), Array.from({ length: 12 }, (_, i) => 288 + i));
  assert.ok(list[3].price < 200 && list[9].price > 200, 'the years between are still there');
  const long = Array(MAX_PRICES).fill('2026-03-01/2026-12-30 210.55 USD shops y2018+2020');
  const bytes = 500 * JSON.stringify({ priceHistory: long }, null, 1).length;
  assert.ok(bytes < 750_000, `${bytes}`);
});

test('backups: valid lines survive, junk goes, and older backups load', () => {
  const w = own(shop(wine(), 210, '2026-03-01'), 250, '2026-04-01');
  const back = sanitizeBackup(JSON.parse(JSON.stringify({ wines: [w, wine({ id: 'old', value: 5 })] }))).wines;
  assert.deepEqual(back[0].priceHistory, w.priceHistory);
  assert.equal('priceHistory' in back[1], false);
  assert.deepEqual(sanitizeWine(own(w, '', '2026-05-01')).priceHistory, w.priceHistory, 'with no price now, too');
  const bad = ['2026-02-31 5 USD shops', '2026-01-01 5 USD <img>', 'x', 7, null, '2026-01-01 0 USD own', '2026-01-01 5 USD reference', ['2026-01-01 5 USD own'], '2026-01-01 5 USD shops <b>'];
  assert.deepEqual(cleanPriceHistory([...bad, '2026-01-01 5 USD own']), ['2026-01-01 5 USD own']);
  assert.equal(cleanPriceHistory(Array(5000).fill('2026-01-01 5 USD own')).length, MAX_PRICES);
  assert.deepEqual([cleanPriceHistory('x'), cleanPriceHistory({}), cleanPriceHistory()], [[], [], []]);
  assert.deepEqual(parsePrice('2026-01-01 5 USD shops evil,abroad').basis, ['abroad']);
});
