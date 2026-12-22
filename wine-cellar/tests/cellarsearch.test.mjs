import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchWines, searchHistory, plain } from '../js/cellarsearch.js';

const wines = [
  { id: 'a', producer: 'Château Montrose', name: 'Saint-Estèphe', vintage: 2010, type: 'Red', location: 'Basement rack A', bin: 'Row 2', quantity: 2 },
  { id: 'b', producer: 'Stag’s Leap Wine Cellars', name: 'Artemis', vintage: 2019, type: 'Red', region: 'Napa Valley', sizeMl: 1500, quantity: 1 },
  { id: 'c', producer: 'Bollinger', name: 'Special Cuvée', type: 'Sparkling', notes: 'From Priya', quantity: 1 },
];
const consumed = [{ id: '1', wineId: 'a', wineLabel: 'Château Montrose 2010', occasion: 'Dinner with Sam', notes: 'Great with lamb', date: '2025-12-24', reason: 'drank' },
  { id: '2', wineId: 'x', wineLabel: 'Old thing 1999', date: '2024-01-02', reason: 'gifted' }];
const w = (q) => searchWines(wines, q, consumed).map((x) => x.id).join('');

test('words in any order, without accents or apostrophes, partly typed', () => {
  assert.equal(w('2010 montrose chateau'), 'a');
  assert.equal(w('stags leap'), 'b');
  assert.equal(w("Stag's arte"), 'b');
  assert.equal(w('cuvee boll'), 'c');
  assert.equal(w('estephe'), 'a');
  assert.equal(w(''), 'abc');
  assert.equal(w('montrose 2019'), '');
});
test('bin, size, non-vintage, notes and what was written on opening', () => {
  assert.equal(w('row 2 basement'), 'a');
  assert.equal(w('magnum'), 'b');
  assert.equal(w('1.5l'), 'b');
  assert.equal(w('1500'), 'b');
  assert.equal(w('nv'), 'c');
  assert.equal(w('priya'), 'c');
  assert.equal(w('lamb sam'), 'a');
});
test('emoji and other scripts are searchable', () => {
  const list = [{ id: 'a', name: 'Cellar 🧊' }, { id: 'b', name: 'מרתף' }];
  assert.deepEqual(searchWines(list, '🧊').map((x) => x.id), ['a']);
  assert.deepEqual(searchWines(list, 'מרתף').map((x) => x.id), ['b']);
});
test('short words match only the start of a word', () => {
  assert.equal(w('ont'), '');
  assert.equal(plain('Saint-Estèphe, 1.5 L'), 'saint estephe 1.5 l');
});
test('history: guest, food, year, deleted wines', () => {
  const h = (q) => searchHistory(consumed, q, wines).map((c) => c.id).join('');
  assert.equal(h('sam montrose'), '1');
  assert.equal(h('lamb'), '1');
  assert.equal(h('1999'), '2');
  assert.equal(h('gifted'), '2');
  assert.equal(h('zzz'), '');
});
