// Run with: node --test wine-cellar/tests/*.test.mjs
// Backups that carry the storage map (racks + wine slots), the slots freed by
// opening a bottle, and the monthly value snapshots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeWine, sanitizeConsumed, sanitizeBackup } from '../js/sanitize.js';
import { removeSlotsOnConsume, occupancy, autoPlace, trimSlotsToQuantity } from '../js/racks.js';
import { takeSnapshot, upsertSnapshot } from '../js/valuehistory.js';

const NOW = '2026-12-20T10:00:00.000Z';
const RACK = { id: 'rk-a', name: 'Basement A', kind: 'rack', rows: 2, cols: 2 };

test('sanitizeWine keeps valid slots, one per bottle, and drops unsafe ones', () => {
  const w = sanitizeWine({
    producer: 'X', quantity: 2,
    slots: [{ rackId: 'rk-a', row: 0, col: 1 }, { rackId: '"><x', row: 0, col: 0 }, { rackId: 'rk-a', row: 1, col: 1 }, { rackId: 'rk-a', row: 2, col: 2 }],
  }, { now: NOW });
  assert.deepEqual(w.slots, [{ rackId: 'rk-a', row: 0, col: 1 }, { rackId: 'rk-a', row: 1, col: 1 }]);
});

test('sanitizeWine drops malformed slot values without failing the wine', () => {
  for (const slots of [[null], [{ rackId: 'rk-a', row: -1, col: 0 }], [{ rackId: 'rk-a', row: '1; DROP', col: 0 }], [{ rackId: 'rk-a', row: 0, col: 1e9 }]]) {
    const w = sanitizeWine({ producer: 'X', quantity: 3, slots }, { now: NOW });
    assert.ok(w);
    assert.equal(w.slots, undefined, JSON.stringify(slots));
  }
  // Not an array: not carried over as an "extra" either.
  assert.equal(sanitizeWine({ producer: 'X', slots: 'rk-a:0:0' }, { now: NOW }).slots, undefined);
  // Duplicates collapse; position strings that are plain integers are accepted.
  const w = sanitizeWine({ producer: 'X', quantity: 5, slots: [{ rackId: 'rk-a', row: '1', col: '0' }, { rackId: 'rk-a', row: 1, col: 0 }] }, { now: NOW });
  assert.deepEqual(w.slots, [{ rackId: 'rk-a', row: 1, col: 0 }]);
});

test('sanitizeConsumed keeps the freed slots (capped at qty) for Undo after a restore', () => {
  const c = sanitizeConsumed({ date: '2026-12-01', wineId: 'w1', qty: 1, slots: [{ rackId: 'rk-a', row: 0, col: 0 }, { rackId: 'rk-a', row: 0, col: 1 }] });
  assert.deepEqual(c.slots, [{ rackId: 'rk-a', row: 0, col: 0 }]);
  assert.equal(sanitizeConsumed({ date: '2026-12-01', slots: [{ rackId: '<img>', row: 0, col: 0 }] }).slots, undefined);
});

test('sanitizeBackup cleans racks and repairs slots against them', () => {
  const out = sanitizeBackup({
    wines: [
      { id: 'w1', producer: 'A', quantity: 2, slots: [{ rackId: 'rk-a', row: 0, col: 0 }, { rackId: 'rk-gone', row: 0, col: 0 }] },
      { id: 'w2', producer: 'B', quantity: 2, slots: [{ rackId: 'rk-a', row: 0, col: 0 }, { rackId: 'rk-a', row: 5, col: 5 }] },
      { id: 'w3', producer: 'C', quantity: 1, slots: [{ rackId: 'rk-a', row: 1, col: 1 }] },
    ],
    racks: [
      { ...RACK, name: '<img src=x onerror=alert(1)>\u202e', extra: 'dropped' },
      { id: 'rk-a', name: 'dup id', rows: 99, cols: 0 },
      { name: 'no size' },
      'junk',
    ],
  }, { now: NOW });
  assert.equal(out.racks.length, 2);
  // Names are kept as text (rendering uses textContent); controls and unknown keys go.
  assert.deepEqual(out.racks[0], { id: 'rk-a', name: '<img src=x onerror=alert(1)>', kind: 'rack', rows: 2, cols: 2 });
  assert.notEqual(out.racks[1].id, 'rk-a');
  assert.equal(out.racks[1].rows, 60);
  assert.equal(out.racks[1].cols, 1);
  const by = Object.fromEntries(out.wines.map((w) => [w.id, w]));
  assert.deepEqual(by.w1.slots, [{ rackId: 'rk-a', row: 0, col: 0 }]); // missing unit dropped
  assert.equal(by.w2.slots, undefined); // duplicate + out of bounds: none left
  assert.deepEqual(by.w3.slots, [{ rackId: 'rk-a', row: 1, col: 1 }]);
});

test('sanitizeBackup without racks returns null and checks slots against the current units', () => {
  const wines = [{ id: 'w1', producer: 'A', quantity: 2, slots: [{ rackId: 'rk-a', row: 1, col: 1 }, { rackId: 'rk-b', row: 0, col: 0 }] }];
  const kept = sanitizeBackup({ wines }, { now: NOW, currentRacks: [RACK] });
  assert.equal(kept.racks, null);
  assert.deepEqual(kept.wines[0].slots, [{ rackId: 'rk-a', row: 1, col: 1 }]);
  const none = sanitizeBackup({ wines }, { now: NOW });
  assert.equal(none.wines[0].slots, undefined);
  assert.deepEqual(none.valueSnapshots, []);
});

test('sanitizeBackup cleans value snapshots and rejects malformed sections', () => {
  assert.deepEqual(
    sanitizeBackup({ wines: [], valueSnapshots: [{ month: '2026-01', value: '5' }, { month: 'x' }] }).valueSnapshots,
    [{ month: '2026-01', date: '2026-01-01', bottles: 0, wines: 0, value: 5, invested: 0 }],
  );
  const s = sanitizeBackup({ wines: [], valueSnapshots: [{ month: '2026-02', value: 1, __proto__: { polluted: 1 }, bottles: -3, invested: 'NaN' }] }).valueSnapshots[0];
  assert.deepEqual(Object.keys(s).sort(), ['bottles', 'date', 'invested', 'month', 'value', 'wines']);
  assert.equal(s.bottles, 0);
  assert.throws(() => sanitizeBackup({ wines: [], racks: { id: 'x' } }), /storage units are malformed/);
  assert.throws(() => sanitizeBackup({ wines: [], valueSnapshots: 'x' }), /value history is malformed/);
});

test('a backup round trip keeps racks, slots, freed slots and snapshots', () => {
  const wine = { id: 'w1', producer: 'A', quantity: 3, slots: [{ rackId: 'rk-a', row: 0, col: 0 }, { rackId: 'rk-a', row: 0, col: 1 }, { rackId: 'rk-a', row: 1, col: 0 }] };
  const { slots, freed } = removeSlotsOnConsume(wine, 1, { prefer: 'unplaced' });
  const opened = { ...wine, quantity: 2, slots };
  const entry = { id: 'c1', wineId: 'w1', date: '2026-12-19', qty: 1, slots: freed };
  const snaps = upsertSnapshot([], takeSnapshot({ wines: [opened] }, new Date(2026, 11, 20)));
  const backup = JSON.parse(JSON.stringify({ app: 'cellarbook', version: 1, wines: [opened], consumed: [entry], racks: [RACK], valueSnapshots: snaps }));
  const out = sanitizeBackup(backup, { now: NOW });
  assert.deepEqual(out.racks, [RACK]);
  assert.deepEqual(out.wines[0].slots, slots);
  assert.deepEqual(out.consumed[0].slots, freed);
  assert.deepEqual(out.valueSnapshots, snaps);
  // Undo after the restore: the freed slot is still free, so it goes back.
  const occ = occupancy(out.racks, out.wines);
  assert.ok(!occ.has(`${freed[0].rackId}:${freed[0].row}:${freed[0].col}`));
});

test('auto-place and trim helpers behave as the app uses them', () => {
  const racks = [RACK];
  const a = { id: 'a', producer: 'A', quantity: 3 };
  const placed = autoPlace(a, racks, occupancy(racks, []), 3);
  assert.equal(placed.length, 3);
  const b = { id: 'b', producer: 'B', quantity: 2 };
  const placedB = autoPlace(b, racks, occupancy(racks, [{ ...a, slots: placed }]), 2);
  assert.equal(placedB.length, 1); // only one slot left in a 2×2 unit
  assert.deepEqual(trimSlotsToQuantity({ quantity: 1, slots: placed }), [placed[0]]);
});

test('quantity is clamped to 0..99999 (a typo becomes the cap, not 1)', () => {
  const q = (quantity) => sanitizeWine({ producer: 'X', quantity }, { now: NOW }).quantity;
  assert.equal(q(1e9), 99999);
  assert.equal(q('3000000'), 99999);
  assert.equal(q(99999), 99999);
  assert.equal(q(-4), 0);
  assert.equal(q('abc'), 1);
  assert.equal(sanitizeBackup({ wines: [{ producer: 'Y', quantity: 1e12 }] }, { now: NOW }).wines[0].quantity, 99999);
});
