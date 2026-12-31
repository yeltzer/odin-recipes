import test from 'node:test';
import assert from 'node:assert/strict';
import { cellarWines, splitYear, suggestWines } from '../js/suggest.js';

const W = (producer, name, vintage, quantity = 1, more = {}) => ({ producer, name, vintage, quantity, createdAt: `2026-01-0${quantity + 1}`, ...more });
const items = cellarWines([
  W('Duckhorn Vineyards', 'Howell Mountain Cabernet Sauvignon', 2019, 2), W('Duckhorn Vineyards', 'Howell Mountain Cabernet Sauvignon', 2021, 1),
  W('Duckhorn Vineyards', 'Monitor Ledge Vineyard', 2021), W('Château Montrose', '', 2010, 0), W('Ridge', 'Monte Bello', 2015, 0), W('Ridge', 'Geyserville', 2020),
  W('', '', 2020),
]);
const names = (list) => list.map((i) => (i.kind === 'producer' ? `${i.producer} (${i.count})` : `${i.wine.producer} ${i.wine.name}`.trim()));

test('one item a wine, with its bottles and years', () => {
  assert.equal(items.length, 5);
  const h = items.find((i) => /Howell/.test(i.wine.name));
  assert.deepEqual([h.bottles, h.years, h.wine.vintage], [3, [2021, 2019], 2019]);
});

test('typing the producer: the producer first when it has several wines, then the wines', () => {
  assert.deepEqual(names(suggestWines(items, 'd', { field: 'producer' })), ['Duckhorn Vineyards (2)', 'Duckhorn Vineyards Howell Mountain Cabernet Sauvignon', 'Duckhorn Vineyards Monitor Ledge Vineyard']);
  assert.deepEqual(names(suggestWines(items, 'chateau mon', { field: 'producer' })), ['Château Montrose']);
  assert.deepEqual(names(suggestWines(items, 'howell', { field: 'producer' })), ['Duckhorn Vineyards Howell Mountain Cabernet Sauvignon']);
  assert.ok(!names(suggestWines(items, 'Duckhorn Vineyards', { field: 'producer' })).includes('Duckhorn Vineyards (2)'), 'already typed in full');
});

test('typing the wine: only that producer’s; finished wines count too', () => {
  assert.deepEqual(names(suggestWines(items, 'mon', { field: 'name', producer: 'ridge' })), ['Ridge Monte Bello']);
  assert.deepEqual(names(suggestWines(items, 'mon', { field: 'name' })), ['Duckhorn Vineyards Monitor Ledge Vineyard', 'Ridge Monte Bello', 'Château Montrose']);
  assert.deepEqual(names(suggestWines(items, 'mon', { field: 'name', producer: 'Opus' })), []);
});

test('nothing typed or nothing alike offers nothing; a year is set apart', () => {
  assert.deepEqual(suggestWines(items, ' '), []);
  assert.deepEqual(suggestWines(items, 'zzz'), []);
  assert.deepEqual(names(suggestWines(items, 'ridge monte 2019')), ['Ridge Monte Bello']);
  assert.deepEqual(splitYear('Howell Mountain 2019'), { year: 2019, text: 'Howell Mountain' });
  assert.deepEqual(splitYear('Bin 389'), { year: null, text: 'Bin 389' });
  assert.deepEqual(splitYear('Cuvée 2099', 2027), { year: null, text: 'Cuvée 2099' });
});
