// Run with: node --test wine-cellar/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeRack, sanitizeRacks, sanitizeSlots, slotKey, parseSlotKey, inBounds, letters, rowLabel, colLabel, slotName,
  labelFor, occupancy, conflicts, repairSlots, freeSlots, rackStats, unplacedCount, trimSlotsToQuantity, findWineSlots,
  autoPlace, removeSlotsOnConsume, resizeBlockers, suggestSize, importFromLocationText, isRackId, newRackId,
  slotDescription, defaultReadiness, RACK_LIMITS,
} from '../js/racks.js';

const A = { id: 'rk-a', name: 'Basement A', kind: 'rack', rows: 3, cols: 4 };
const F = { id: 'rk-f', name: 'Fridge', kind: 'fridge', rows: 2, cols: 2 };
const s = (rackId, row, col) => ({ rackId, row, col });
const wine = (id, quantity, slots = [], extra = {}) => ({ id, producer: `P${id}`, name: 'Cuvée', vintage: 2015, type: 'Red', quantity, slots, ...extra });

test('sanitizeRack: clamps sizes, fixes ids, names and kinds', () => {
  const r = sanitizeRack({ id: 'rk-1', name: '  Cellar\u0000 \u202Eone  ', kind: 'fridge', rows: '7', cols: 99.6, extra: 'x' });
  assert.deepEqual(r, { id: 'rk-1', name: 'Cellar one', kind: 'fridge', rows: 7, cols: 60 });
  assert.equal(sanitizeRack({ name: 'x', rows: 0, cols: -5 }).rows, 1);
  assert.equal(sanitizeRack({ name: 'x', rows: 2, cols: 2, kind: 'spaceship' }).kind, 'rack');
  assert.equal(sanitizeRack({ rows: 2, cols: 2, kind: 'box' }).name, 'Box');
  assert.equal(sanitizeRack({ name: 'y'.repeat(200), rows: 1, cols: 1 }).name.length, RACK_LIMITS.name);
  const bad = sanitizeRack({ id: '"><img src=x onerror=alert(1)>', name: 'x', rows: 1, cols: 1 });
  assert.ok(isRackId(bad.id) && bad.id.startsWith('rk-'));
  assert.equal(sanitizeRack({ name: 'x', rows: 'abc', cols: 2 }), null);
  assert.equal(sanitizeRack({ name: 'x', cols: 2 }), null);
  for (const junk of [null, 5, 'rack', [], undefined]) assert.equal(sanitizeRack(junk), null);
  const labels = sanitizeRack({ name: 'x', rows: 2, cols: 2, rowLabels: 'numbers', colLabels: 'letters' });
  assert.equal(labels.rowLabels, 'numbers');
  assert.equal(labels.colLabels, 'letters');
  assert.equal('rowLabels' in sanitizeRack({ name: 'x', rows: 2, cols: 2, rowLabels: 'roman' }), false);
});

test('sanitizeRacks: drops junk, de-duplicates ids, caps count', () => {
  const out = sanitizeRacks([A, { ...A, name: 'Copy' }, null, 'x', { name: 'no size' }, F]);
  assert.equal(out.length, 3);
  assert.equal(new Set(out.map((r) => r.id)).size, 3);
  assert.equal(out[0].id, 'rk-a');
  assert.equal(out[1].name, 'Copy');
  assert.deepEqual(sanitizeRacks('nope'), []);
  assert.deepEqual(sanitizeRacks(null), []);
  const many = Array.from({ length: 150 }, (_, i) => ({ id: `r${i}`, name: `R${i}`, rows: 1, cols: 1 }));
  assert.equal(sanitizeRacks(many).length, RACK_LIMITS.units);
  assert.notEqual(sanitizeRacks([A])[0], A, 'returns copies');
  assert.ok(isRackId(newRackId()));
});

test('sanitizeSlots: structure only, de-duplicated, capped at quantity', () => {
  const out = sanitizeSlots([s('rk-a', 0, 1), s('rk-a', 0, 1), { rackId: 'rk-a', row: '2', col: 3 }, s('bad id!', 0, 0),
    s('rk-a', -1, 0), s('rk-a', 0, 60), s('rk-a', 1.5, 0), null, 'x', { rackId: 'rk-a', row: 1, col: 1, junk: '<b>' }]);
  assert.deepEqual(out, [s('rk-a', 0, 1), s('rk-a', 2, 3), s('rk-a', 1, 1)]);
  assert.equal(sanitizeSlots([s('a', 0, 0), s('a', 0, 1), s('a', 0, 2)], { quantity: 2 }).length, 2);
  assert.deepEqual(sanitizeSlots([s('a', 0, 0)], { quantity: 0 }), []);
  assert.deepEqual(sanitizeSlots({ length: 1 }), []);
});

test('slot keys round-trip, including ids with colons', () => {
  assert.equal(slotKey('rk-a', 1, 2), 'rk-a:1:2');
  assert.equal(slotKey(s('rk-a', 1, 2)), 'rk-a:1:2');
  assert.deepEqual(parseSlotKey('a:b:3:4'), s('a:b', 3, 4));
  assert.equal(parseSlotKey('nope'), null);
  assert.equal(parseSlotKey(5), null);
});

test('labels: letters for rows, numbers for columns, configurable', () => {
  assert.deepEqual([0, 1, 25, 26, 27, 51, 52, 59].map(letters), ['A', 'B', 'Z', 'AA', 'AB', 'AZ', 'BA', 'BH']);
  assert.equal(rowLabel(A, 1), 'B');
  assert.equal(colLabel(A, 3), '4');
  assert.equal(slotName(A, 1, 3), 'B4');
  assert.equal(labelFor(A, 1, 3), 'Basement A · B4');
  const nums = { ...A, rowLabels: 'numbers' };
  assert.equal(slotName(nums, 1, 3), '2-4', 'two numbers get a separator');
  const flip = { ...A, rowLabels: 'numbers', colLabels: 'letters' };
  assert.equal(slotName(flip, 1, 3), '2D');
  assert.equal(labelFor(null, 0, 0), 'Unit · A1');
});

test('inBounds', () => {
  assert.ok(inBounds(A, 0, 0));
  assert.ok(inBounds(A, 2, 3));
  assert.ok(!inBounds(A, 3, 0));
  assert.ok(!inBounds(A, 0, 4));
  assert.ok(!inBounds(A, -1, 0));
  assert.ok(!inBounds(A, 0.5, 0));
  assert.ok(!inBounds(null, 0, 0));
});

test('occupancy: valid slots only, first claim wins, capped at quantity', () => {
  const w1 = wine('w1', 2, [s('rk-a', 0, 0), s('rk-a', 0, 1), s('rk-a', 0, 2)]); // 3rd slot is excess
  const w2 = wine('w2', 3, [s('rk-a', 0, 1), s('gone', 0, 0), s('rk-a', 9, 9)]); // dup, missing rack, OOB
  const w3 = wine('w3', 0, [s('rk-a', 1, 0)]); // finished wine holds nothing
  const w4 = wine('w4', 1); // no slots
  const occ = occupancy([A, F], [w1, w2, w3, w4, null]);
  assert.deepEqual([...occ.keys()], ['rk-a:0:0', 'rk-a:0:1']);
  assert.equal(occ.get('rk-a:0:1').wine, w1);
  assert.equal(occ.get('rk-a:0:1').index, 1);
  assert.equal(occupancy(null, null).size, 0);
});

test('conflicts reports duplicates, missing units, out of bounds and excess', () => {
  const w1 = wine('w1', 2, [s('rk-a', 0, 0), s('rk-a', 0, 1), s('rk-a', 0, 2)]);
  const w2 = wine('w2', 3, [s('rk-a', 0, 1), s('gone', 0, 0), s('rk-a', 9, 9)]);
  const c = conflicts([A], [w1, w2]);
  assert.deepEqual(c.map((x) => [x.type, x.wine.id, x.index]), [
    ['excess', 'w1', 2], ['duplicate', 'w2', 0], ['missing-rack', 'w2', 1], ['out-of-bounds', 'w2', 2],
  ]);
  assert.equal(c[1].other.wine, w1);
  assert.deepEqual(conflicts([A], [wine('ok', 1, [s('rk-a', 0, 0)])]), []);
});

test('repairSlots un-places offending bottles without mutating input', () => {
  const w1 = wine('w1', 2, [s('rk-a', 0, 0), s('rk-a', 0, 1)]);
  const w2 = wine('w2', 2, [s('rk-a', 0, 1), s('rk-f', 1, 1)]);
  const fixed = repairSlots([A], [w1, w2]); // fridge deleted
  assert.equal(fixed.length, 1);
  assert.equal(fixed[0].id, 'w2');
  assert.deepEqual(fixed[0].slots, []);
  assert.equal(w2.slots.length, 2, 'input untouched');
  assert.equal(unplacedCount(fixed[0]), 2);
  assert.deepEqual(repairSlots([A, F], [w1]), []);
});

test('freeSlots and rackStats', () => {
  const occ = occupancy([F], [wine('w', 2, [s('rk-f', 0, 1), s('rk-f', 1, 0)])]);
  assert.deepEqual(freeSlots(F, occ), [s('rk-f', 0, 0), s('rk-f', 1, 1)]);
  assert.equal(freeSlots(F, null).length, 4);
  assert.deepEqual(freeSlots(null, occ), []);
  assert.deepEqual(rackStats(F, occ), { capacity: 4, used: 2, free: 2 });
  assert.deepEqual(rackStats(A, occ), { capacity: 12, used: 0, free: 12 });
});

test('unplacedCount and trimSlotsToQuantity', () => {
  assert.equal(unplacedCount(wine('w', 5, [s('a', 0, 0), s('a', 0, 1)])), 3);
  assert.equal(unplacedCount(wine('w', 1, [s('a', 0, 0), s('a', 0, 1)])), 0);
  assert.equal(unplacedCount({ quantity: '3' }), 3);
  assert.equal(unplacedCount({ quantity: -2 }), 0);
  assert.equal(unplacedCount(null), 0);
  const w = wine('w', 1, [s('a', 0, 0), s('a', 0, 1)]);
  const t = trimSlotsToQuantity(w);
  assert.deepEqual(t, [s('a', 0, 0)]);
  assert.equal(w.slots.length, 2, 'input untouched');
  assert.deepEqual(trimSlotsToQuantity({ quantity: 0, slots: [s('a', 0, 0)] }), []);
  assert.deepEqual(trimSlotsToQuantity({ quantity: 3 }), []);
});

test('findWineSlots: raw, or resolved with labels in unit order', () => {
  const w = wine('w', 3, [s('rk-f', 1, 0), s('rk-a', 2, 1), s('gone', 0, 0), s('rk-a', 0, 3)]);
  assert.equal(findWineSlots(w).length, 3);
  const found = findWineSlots(w, [A, F]);
  assert.deepEqual(found.map((x) => x.label), ['Basement A · C2', 'Fridge · B1']);
  assert.equal(found[0].rack, A);
  const all = findWineSlots({ ...w, quantity: 4 }, [A, F]);
  assert.deepEqual(all.map((x) => x.label), ['Basement A · A4', 'Basement A · C2', 'Fridge · B1']);
});

test('autoPlace fills row-major and respects preferences', () => {
  const other = wine('o', 2, [s('rk-a', 0, 0), s('rk-a', 0, 2)]);
  const occ = occupancy([A, F], [other]);
  const w = wine('w', 3);
  assert.deepEqual(autoPlace(w, [A, F], occ), [s('rk-a', 0, 1), s('rk-a', 0, 3), s('rk-a', 1, 0)]);
  assert.deepEqual(autoPlace(w, [A, F], occ, 2, { preferRackId: 'rk-f' }), [s('rk-f', 0, 0), s('rk-f', 0, 1)]);
  // Overflow into the next unit, and stop when everything is full.
  assert.equal(autoPlace(w, [F, A], occ, 6).filter((x) => x.rackId === 'rk-a').length, 2);
  assert.equal(autoPlace(w, [A, F], occ, 100).length, 12 + 4 - 2);
  // Units the wine already uses come first, then a unit named like its location.
  const inFridge = wine('w2', 3, [s('rk-f', 1, 1)]);
  assert.deepEqual(autoPlace(inFridge, [A, F], occupancy([A, F], [other, inFridge])), [s('rk-f', 0, 0), s('rk-f', 0, 1)]);
  assert.equal(autoPlace(wine('w3', 1, [], { location: ' fridge ' }), [A, F], occ)[0].rackId, 'rk-f');
  // Never returns a slot the wine already holds (even if occ is stale).
  const stale = wine('w4', 2, [s('rk-a', 0, 1)]);
  assert.deepEqual(autoPlace(stale, [A], occ, 1), [s('rk-a', 0, 3)]);
  // Nothing to do.
  assert.deepEqual(autoPlace(wine('full', 1, [s('rk-a', 2, 2)]), [A], occ), []);
  assert.deepEqual(autoPlace(w, [], occ), []);
  assert.deepEqual(autoPlace(w, [A], occ, 0), []);
  assert.equal(other.slots.length, 2, 'pure');
});

test('removeSlotsOnConsume: unplaced first by default, or a chosen slot', () => {
  const w = wine('w', 4, [s('a', 0, 0), s('a', 0, 1), s('a', 0, 2)]); // 1 unplaced
  let r = removeSlotsOnConsume(w, 1);
  assert.deepEqual(r.freed, [], 'the loose bottle goes first');
  assert.equal(r.slots.length, 3);
  r = removeSlotsOnConsume(w, 2);
  assert.deepEqual(r.freed, [s('a', 0, 2)]);
  assert.deepEqual(r.slots, [s('a', 0, 0), s('a', 0, 1)]);
  r = removeSlotsOnConsume(w, 1, { prefer: 'last' });
  assert.deepEqual(r.freed, [s('a', 0, 2)]);
  r = removeSlotsOnConsume(w, 2, { prefer: 'first' });
  assert.deepEqual(r.freed, [s('a', 0, 0), s('a', 0, 1)]);
  r = removeSlotsOnConsume(w, 1, { prefer: s('a', 0, 1) });
  assert.deepEqual(r.freed, [s('a', 0, 1)]);
  assert.deepEqual(r.slots, [s('a', 0, 0), s('a', 0, 2)]);
  r = removeSlotsOnConsume(w, 3, { prefer: s('a', 0, 1) }); // tapped one, then loose, then last
  assert.deepEqual(r.freed, [s('a', 0, 1), s('a', 0, 2)]);
  assert.deepEqual(r.slots, [s('a', 0, 0)]);
  r = removeSlotsOnConsume(w, 99); // clamps to quantity
  assert.equal(r.slots.length, 0);
  assert.equal(r.freed.length, 3);
  r = removeSlotsOnConsume(w, 1, { prefer: s('zz', 5, 5) }); // unknown slot: falls back to loose bottle
  assert.deepEqual(r.freed, []);
  assert.equal(w.slots.length, 3, 'input untouched');
  // Quantity equals slots: always frees one.
  assert.equal(removeSlotsOnConsume(wine('x', 1, [s('a', 1, 1)]), 1).freed.length, 1);
  assert.deepEqual(removeSlotsOnConsume(wine('x', 2), 1), { slots: [], freed: [] });
});

test('resizeBlockers names the bottles that would be cut off', () => {
  const w1 = wine('w1', 2, [s('rk-a', 2, 0), s('rk-a', 0, 3)]);
  const w2 = wine('w2', 1, [s('rk-a', 0, 0)]);
  const occ = occupancy([A], [w1, w2]);
  assert.deepEqual(resizeBlockers(A, 3, 4, occ), []);
  assert.deepEqual(resizeBlockers(A, 5, 6, occ), []);
  const b = resizeBlockers(A, 2, 3, occ);
  assert.deepEqual(b.map((x) => [x.wine.id, x.label]), [['w1', 'Basement A · A4'], ['w1', 'Basement A · C1']]);
  assert.deepEqual(resizeBlockers(F, 1, 1, occ), []);
});

test('suggestSize fits every bottle within the limits', () => {
  for (const n of [1, 2, 5, 12, 13, 50, 144, 500, 720, 721, 3600]) {
    const { rows, cols } = suggestSize(n);
    assert.ok(rows * cols >= n, `${n} fits`);
    assert.ok(rows >= 1 && rows <= 60 && cols >= 1 && cols <= 60, `${n} in bounds`);
  }
  assert.deepEqual(suggestSize(0), { rows: 1, cols: 1 });
  assert.deepEqual(suggestSize(12), { rows: 3, cols: 4 });
  const huge = suggestSize(99999);
  assert.deepEqual(huge, { rows: 60, cols: 60 });
});

test('importFromLocationText suggests one unit per location and places bottles', () => {
  const wines = [
    wine('w1', 3, [], { location: 'Basement rack A', bin: 'Row 2' }),
    wine('w2', 2, [], { location: 'basement rack a ', bin: 'Row 1' }),
    wine('w3', 4, [], { location: 'Kitchen fridge' }),
    wine('w4', 1, [], { location: '' }),
    wine('w5', 0, [], { location: 'Gone shelf' }),
    wine('w6', 2, [s('x', 0, 0)], { location: 'Already placed' }),
    wine('w7', 1, [], { location: 'Wine case <b>' }),
  ];
  const { racks, placements, unplaced, skippedNoLocation } = importFromLocationText(wines);
  assert.deepEqual(racks.map((r) => [r.name, r.kind, r.rows * r.cols >= 1]), [
    ['Basement rack A', 'rack', true], ['Kitchen fridge', 'fridge', true], ['Wine case <b>', 'box', true],
  ]);
  const basement = racks[0];
  assert.ok(basement.rows * basement.cols >= 5);
  assert.equal(unplaced, 0);
  assert.equal(skippedNoLocation, 1);
  // Bin "Row 1" sorts before "Row 2", so w2 takes the first slots.
  assert.deepEqual(placements.get('w2'), [s(basement.id, 0, 0), s(basement.id, 0, 1)]);
  assert.equal(placements.get('w1').length, 3);
  assert.equal(placements.get('w3').length, 4);
  assert.ok(!placements.has('w5') && !placements.has('w6'));
  // Applying the suggestion gives no conflicts.
  const applied = wines.map((w) => (placements.has(w.id) ? { ...w, slots: placements.get(w.id) } : w)).filter((w) => w.id !== 'w6');
  assert.deepEqual(conflicts(racks, applied), []);
  // Skips names already used by existing units, and keeps ids unique.
  const again = importFromLocationText(wines, { existing: [{ ...basement }] });
  assert.deepEqual(again.racks.map((r) => r.name), ['Kitchen fridge', 'Wine case <b>']);
  assert.ok(!again.racks.some((r) => r.id === basement.id));
  assert.deepEqual(importFromLocationText(null).racks, []);
});

test('slotDescription and default readiness', () => {
  const w = { id: 'm', producer: 'Château Montrose', vintage: 2010, type: 'Red', quantity: 1 };
  assert.equal(slotDescription(A, 1, 3, null), 'B4: empty');
  assert.equal(slotDescription(A, 1, 3, { wine: w, index: 0 }, { key: 'ready', label: 'Ready' }), 'B4: Château Montrose 2010, ready');
  assert.equal(slotDescription(A, 0, 0, { wine: { quantity: 1 }, index: 0 }, null), 'A1: Untitled wine NV');
  const r = defaultReadiness({ producer: 'X', type: 'Red', vintage: 1990, quantity: 1 }, new Date('2026-12-20'));
  assert.equal(r.key, 'past');
  assert.equal(r.label, 'Past window');
});
