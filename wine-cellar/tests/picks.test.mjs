import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOODS, pickTonight, pickReason, servingTip, bottlesFor, standardBottles, pickEarly, earlyReason, nothingSuits } from '../js/picks.js';

const now = new Date(2026, 11, 22);
const wine = (id, over = {}) => ({ id, producer: id, name: 'Red', type: 'Red', vintage: 2019, quantity: 1, sizeMl: 750, drinkFrom: 2022, drinkBy: 2032, windowSource: 'manual', ...over });
const ids = (r) => r.map((x) => x.wine.id);

test('a wine past its window comes after every wine still in it, even a classic match', () => {
  const faded = wine('faded', { varietal: 'Cabernet Sauvignon', drinkFrom: 2015, drinkBy: 2021 });
  const ok = wine('ok', { varietal: 'Pinot Noir' });
  assert.deepEqual(ids(pickTonight([faded, ok], { now })), ['ok', 'faded']);
  assert.deepEqual(ids(pickTonight([faded, ok], { now, food: 'red-meat' })), ['ok', 'faded']);
  const [only] = pickTonight([faded], { now });
  assert.match(pickReason(only, { now }), /closed around 2021, so it may be tired\. Have another bottle ready/);
});

test('too young, finished and skipped wines are left out; the wrong style too', () => {
  const list = [wine('young', { drinkFrom: 2040, drinkBy: 2050 }), wine('gone', { quantity: 0 }), wine('skip'), wine('ok')];
  assert.deepEqual(ids(pickTonight(list, { now, skip: new Set(['skip']) })), ['ok']);
  assert.deepEqual(ids(pickTonight(list, { now, food: 'celebrate' })), []);
});

test('for a group, a wine you have enough of comes first, large bottles counted by size', () => {
  assert.deepEqual([1, 2, 4, 6, 8, 12].map(bottlesFor), [1, 1, 2, 3, 4, 5]);
  assert.equal(standardBottles({ quantity: 2, sizeMl: 1500 }), 4);
  const soon = wine('soon', { drinkBy: 2026 });
  const many = wine('many', { quantity: 4 });
  const magnums = wine('magnums', { quantity: 2, sizeMl: 1500 });
  assert.equal(ids(pickTonight([many, soon], { now }))[0], 'soon');
  assert.equal(ids(pickTonight([many, soon], { now, people: 6 }))[0], 'many');
  assert.equal(pickTonight([magnums], { now, people: 8 })[0].enough, true);
  assert.match(pickReason(pickTonight([magnums], { now, people: 8 })[0], { now, people: 8 }), /8 people need about 4 bottles of the usual size; you have 2 of 1500 ml\./);
});

test('serving tips go by style', () => {
  assert.match(servingTip({ type: 'Sparkling' }, now), /3 hours/);
  assert.match(servingTip({ type: 'Red', vintage: 2005 }, now), /sediment/);
  assert.match(servingTip({ type: 'Red', vintage: 2022 }, now), /20 minutes/);
});

test('nothing ready suits: the closest bottle, sooner and plainer before a special one', () => {
  const young = (id, over) => wine(id, { drinkFrom: 2029, drinkBy: 2040, varietal: 'Cabernet Sauvignon', ...over });
  const list = [young('grand', { drinkFrom: 2030, value: 400 }), young('plain'), young('white', { type: 'White' }), young('later', { drinkFrom: 2036 }), young('gone', { quantity: 0 })];
  assert.deepEqual(pickTonight(list, { now, food: 'red-meat' }), []);
  assert.deepEqual(pickEarly(list, { now, food: 'red-meat' }).map((w) => w.id), ['plain', 'grand', 'later']);
  assert.equal(earlyReason(list[1], { now, food: 'red-meat' }), 'A classic match for steak & red meat, but better from 2029. If you open it now, pour it an hour ahead: air softens a young red.');
  const guess = { ...list[1], windowSource: 'claude', varietal: 'Pinot Noir' };
  assert.match(earlyReason(guess, { now, food: 'red-meat' }), /^Its style suits steak & red meat, but better from around 2029\./);
  assert.match(earlyReason(guess, { now }), /^Better from around 2029\./);
  assert.match(earlyReason({ ...guess, type: 'White' }, { now, food: 'fish' }), /half an hour ahead/);
});

test('nothing suits at all: says what kind of wine would', () => {
  assert.deepEqual(pickEarly([wine('red')], { now, food: 'celebrate' }), []);
  assert.match(nothingSuits(0, { food: 'celebrate' }), /^No bottle in your cellar suits a celebration\. Look for a sparkling wine/);
  assert.match(nothingSuits(2, { food: 'fish' }), /^Nothing ready in your cellar suits fish & seafood\. Look for a crisp white/);
  assert.match(nothingSuits(2, {}), /Nothing in your cellar is ready/);
  for (const [food] of FOODS) assert.doesNotMatch(nothingSuits(0, { food }), /undefined/);
});
