import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sizeLabel, entrySize } from '../js/sizes.js';
import { slotDescription } from '../js/racks.js';
import { sanitizeConsumed } from '../js/sanitize.js';
import { parseBottleSize } from '../js/csv.js';
import { searchHistory } from '../js/cellarsearch.js';
import { planToEvents } from '../js/ics.js';

test('sizes in words, nothing for an ordinary bottle', () => {
  assert.deepEqual([750, '750', '', null, undefined, 0, -5, 'x'].map(sizeLabel), Array(8).fill(''));
  assert.deepEqual([187, 375, 500, 620, 1000, 1500, '1500', 3000, 6000].map(sizeLabel), ['Quarter bottle (187 ml)', 'Half bottle (375 ml)',
    '500 ml bottle', '620 ml bottle', '1 L bottle', 'Magnum (1.5 L)', 'Magnum (1.5 L)', 'Double magnum (3 L)', 'Imperial (6 L)']);
  // The words in the history CSV read back as the same size.
  for (const ml of [187, 375, 500, 620, 1000, 1500, 3000, 6000]) assert.equal(parseBottleSize(sizeLabel(ml)), ml);
});

test('a history entry: the size logged, else the wine’s, else not known', () => {
  assert.equal(entrySize({ sizeMl: 1500 }, { sizeMl: 750 }), 1500);
  assert.equal(entrySize({}, { sizeMl: 375 }), 375);
  assert.equal(entrySize({}, { sizeMl: '' }), 750);
  assert.equal(entrySize({}, undefined), 0);
});

test('the logged size survives a backup; nonsense and old entries stay without one', () => {
  const base = { id: 'c1', wineId: 'w1', date: '2026-10-01', wineLabel: 'Ridge 2019' };
  assert.equal(sanitizeConsumed({ ...base, sizeMl: 1500 }).sizeMl, 1500);
  assert.equal(sanitizeConsumed({ ...base, sizeMl: '375' }).sizeMl, 375);
  for (const sizeMl of [undefined, '', 'big', {}, null]) assert.ok(!('sizeMl' in sanitizeConsumed({ ...base, sizeMl })), String(sizeMl));
  assert.ok((sanitizeConsumed({ ...base, sizeMl: 9e9 }).sizeMl ?? 0) <= 30000);
});

test('map labels, calendar and history search know the size', () => {
  const w = { id: 'm', producer: 'Ridge', name: 'Monte Bello', vintage: 2019, sizeMl: 1500, quantity: 1, drinkFrom: 2020, drinkBy: 2026 };
  assert.match(slotDescription({ rows: 2, cols: 2 }, 0, 0, { wine: w, index: 0 }), /^A1: Ridge Monte Bello 2019, Magnum \(1\.5 L\)/);
  assert.doesNotMatch(slotDescription({ rows: 2, cols: 2 }, 0, 0, { wine: { ...w, sizeMl: 750 }, index: 0 }), /ml|L\)/);
  assert.match(planToEvents([w], new Date(2026, 11, 20))[0].description, /Monte Bello 2019, Magnum \(1\.5 L\)/);
  const log = [{ id: 'a', wineLabel: 'Ridge', sizeMl: 1500 }, { id: 'b', wineLabel: 'Ridge', wineId: 'm' }, { id: 'c', wineLabel: 'Ridge' }];
  assert.deepEqual(searchHistory(log, 'magnum', [w]).map((c) => c.id), ['a', 'b']);
});
