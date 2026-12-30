// Taking bottles out, changing history entries, and "How was it?" (js/history.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { amount, askAbout, bottlePlaces, editEntry, holdsSlot, qtyLimits, returnEntry, takeOut, undoTakeOut } from '../js/history.js';
import { occupancy } from '../js/racks.js';
import { MAX_BOTTLES } from '../js/windows.js';
import { sanitizeBackup, sanitizeConsumed } from '../js/sanitize.js';
import { toCSV, parseCSV, HISTORY_EXPORT_COLUMNS } from '../js/csv.js';

const racks = [{ id: 'ra', name: 'Alpha', kind: 'rack', rows: 2, cols: 4 }];
const S = (col, row = 0) => ({ rackId: 'ra', row, col });
const env = (...wines) => ({ racks, occ: occupancy(racks, wines) });
const wine = (quantity, slots) => ({ id: 'w', producer: 'P', quantity, ...(slots ? { slots } : {}) });
const entry = (more) => ({ id: 'e', wineId: 'w', date: '2026-05-01', qty: 1, reason: 'drank', rating: null, notes: '', ...more });
const cols = (slots) => (slots || []).map((s) => s.col).sort();

test('places: each position, then the bottles without one; a wine that isn’t on the map has none', () => {
  assert.deepEqual(bottlePlaces(wine(3), racks), []);
  assert.deepEqual(bottlePlaces(wine(1, [S(0)]), racks).map((p) => p.label), ['Alpha · A1']);
  const p = bottlePlaces(wine(3, [S(1), S(0)]), racks);
  assert.deepEqual(p.map((x) => x.slot?.col ?? null), [0, 1, null]);
  assert.equal(holdsSlot(wine(1, [S(0)]), S(0)), true);
  assert.equal(holdsSlot(wine(1, [S(0)]), S(1)), false);
  assert.equal(holdsSlot(wine(1, [S(0)]), null), false);
});

test('undo puts stock and positions back exactly, order included', () => {
  const before = wine(4, [S(2), S(0), S(1)]);
  const { wine: after, freed } = takeOut(before, 1, { prefer: S(0) });
  assert.deepEqual([after.quantity, freed], [3, [S(0)]]);
  const back = undoTakeOut({ ...after, notes: 'edited since' }, { before, after, entry: entry({ slots: freed }) }, env(after));
  assert.deepEqual([back.quantity, back.slots, back.notes], [4, before.slots, 'edited since']);
  // Something else changed meanwhile: the bottle is still added to what is there now.
  const later = undoTakeOut({ ...after, quantity: 5 }, { before, after, entry: entry({ slots: freed }) }, env(after));
  assert.deepEqual([later.quantity, cols(later.slots)], [6, [0, 1, 2]]);
  const plain = undoTakeOut(takeOut(wine(1), 1).wine, { before: wine(1), after: wine(0), entry: entry() }, env());
  assert.equal(plain.quantity, 1);
  assert.equal('slots' in plain, false);
});

test('returning: a position taken by another wine, or on a unit that is gone, is not reused', () => {
  const other = { id: 'x', quantity: 1, slots: [S(0)] };
  const w = wine(0, []);
  const back = returnEntry(w, entry({ qty: 3, slots: [S(0), S(1), { rackId: 'gone', row: 0, col: 0 }] }), env(w, other));
  assert.deepEqual([back.quantity, back.slots], [3, [S(1)]]);
});

test('more bottles: taken from stock, never below zero, positions freed and remembered', () => {
  const w = wine(2, [S(0), S(1)]);
  const r = editEntry(entry({ qty: 1, slots: [S(3)] }), w, { qty: 2 }, env(w));
  assert.deepEqual([r.wine.quantity, r.wine.slots.length, r.entry.qty, r.entry.slots.length, r.freed.length], [1, 1, 2, 2, 1]);
  const all = editEntry(entry(), w, { qty: 99 }, env(w));
  assert.deepEqual([all.wine.quantity, all.wine.slots, all.entry.qty], [0, [], 3]);
  assert.equal(w.quantity, 2, 'arguments are left alone');
});

test('fewer bottles: back into stock and their positions, never above the cap, never fewer than one', () => {
  const w = wine(1, [S(0)]);
  const e = entry({ qty: 3, slots: [S(1), S(2)] });
  const r = editEntry(e, w, { qty: 2 }, env(w));
  assert.deepEqual([r.wine.quantity, cols(r.wine.slots), r.entry.qty, cols(r.entry.slots)], [2, [0, 1], 2, [2]]);
  const zero = editEntry(e, w, { qty: 0 }, env(w));
  assert.equal(zero.wine, null, '0 is not a number of bottles: left as it was');
  const one = editEntry(e, w, { qty: 1 }, env(w));
  assert.deepEqual([one.wine.quantity, one.entry.qty, 'slots' in one.entry], [3, 1, false]);
  // The position was filled since: the bottle comes back without one.
  const other = { id: 'x', quantity: 1, slots: [S(1)] };
  const taken = editEntry(entry({ qty: 2, slots: [S(1)] }), w, { qty: 1 }, env(w, other));
  assert.deepEqual([taken.wine.quantity, taken.wine.slots], [2, [S(0)]]);
  const full = wine(MAX_BOTTLES - 1);
  assert.deepEqual(qtyLimits(e, full), { min: 2, max: MAX_BOTTLES + 2 });
  assert.equal(editEntry(e, full, { qty: 1 }, env(full)).wine.quantity, MAX_BOTTLES);
  // The total is the same whichever way it is changed, and back again.
  const again = editEntry(r.entry, r.wine, { qty: 3 }, env(r.wine));
  assert.equal(again.wine.quantity + again.entry.qty, w.quantity + e.qty);
});

test('other changes leave stock alone; a deleted wine’s entry can still be changed', () => {
  const w = wine(2);
  const r = editEntry(entry(), w, { reason: 'gifted', rating: 4, notes: 'n', date: '2026-04-01' }, env(w));
  assert.equal(r.wine, null);
  assert.deepEqual([r.entry.reason, r.entry.rating, r.entry.notes, r.entry.date, r.entry.id], ['gifted', 4, 'n', '2026-04-01', 'e']);
  const gone = editEntry(entry(), null, { qty: 4 }, env());
  assert.deepEqual([gone.wine, gone.entry.qty], [null, 4]);
});

test('price received: only on a sale, through edits, backup and CSV', () => {
  const w = wine(2);
  const sold = editEntry(entry(), w, { reason: 'sold', received: '120.5' }, env(w)).entry;
  assert.equal(sold.received, 120.5);
  assert.equal(editEntry(sold, w, { notes: 'x' }, env(w)).entry.received, 120.5);
  assert.equal('received' in editEntry(sold, w, { received: '' }, env(w)).entry, false);
  assert.equal('received' in editEntry(sold, w, { reason: 'drank' }, env(w)).entry, false);
  assert.deepEqual(['', null, '-1', 'abc', '0'].map(amount), [null, null, null, null, 0]);
  const full = { ...sold, loggedAt: '2026-05-01T18:00:00.000Z', noAsk: true };
  const [c] = sanitizeBackup(JSON.parse(JSON.stringify({ wines: [w], consumed: [full] }))).consumed;
  assert.deepEqual([c.received, c.loggedAt, c.noAsk], [120.5, '2026-05-01T18:00:00.000Z', true]);
  const bad = sanitizeConsumed({ ...full, received: '<b>', loggedAt: 'soon', noAsk: 'yes' });
  assert.deepEqual(['received' in bad, 'loggedAt' in bad, 'noAsk' in bad], [false, false, false]);
  assert.equal('received' in sanitizeConsumed({ ...full, reason: 'drank' }), false);
  const [head, row] = parseCSV(toCSV([c], HISTORY_EXPORT_COLUMNS));
  assert.equal(row[head.indexOf('Price received (total)')], '120.5');
});

test('"How was it?": the latest unrated bottle, hours after it was logged', () => {
  const now = new Date(2026, 4, 10, 21, 0);
  const hoursAgo = (n) => new Date(now - n * 3600000).toISOString();
  const ask = (list, opts) => askAbout(list, { now, ...opts })?.id ?? null;
  const E = (id, date, more) => entry({ id, date, ...more });
  assert.equal(ask([]), null);
  assert.equal(ask([E('a', '2026-05-10', { loggedAt: hoursAgo(1) })]), null, 'still being drunk');
  assert.equal(ask([E('a', '2026-05-10', { loggedAt: hoursAgo(4) })]), 'a');
  assert.equal(ask([E('a', '2026-05-10')]), null, 'no time kept: from the next day');
  assert.equal(ask([E('a', '2026-05-09')]), 'a');
  assert.equal(ask([E('a', '2026-05-03')]), 'a');
  assert.equal(ask([E('a', '2026-05-02')]), null, 'too long ago');
  assert.equal(ask([E('a', '2026-05-11')]), null, 'in the future');
  assert.equal(ask([E('a', '2026-05-09', { rating: 3 })]), null);
  for (const reason of ['gifted', 'sold', 'spoiled']) assert.equal(ask([E('a', '2026-05-09', { reason })]), null);
  assert.equal(ask([E('a', '2026-05-08'), E('b', '2026-05-09')]), 'b');
  assert.equal(ask([E('a', '2026-05-08'), E('b', '2026-05-09', { noAsk: true })]), null, 'turned away: older ones don’t follow');
  assert.equal(ask([E('a', '2026-05-08', { noAsk: true }), E('b', '2026-05-09')]), 'b');
  assert.equal(ask([E('a', '2026-05-09')], { skip: () => true }), null);
});
