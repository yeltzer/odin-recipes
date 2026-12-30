import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unitsNamed, placeByLocation, relocate, slotsToRetake, renameInLocations, storedElsewhere } from '../js/placement.js';
import { occupancy } from '../js/racks.js';

const A = { id: 'ra', name: 'Alpha rack', kind: 'rack', rows: 2, cols: 2 };
const B = { id: 'rb', name: 'Beta rack', kind: 'rack', rows: 1, cols: 3 };
const racks = [A, B];
const at = (rackId, row, col) => ({ rackId, row, col });
const names = (loc, rs = racks) => unitsNamed(loc, rs).map((r) => r.name);
const units = (slots) => slots.map((s) => s.rackId);

test('a location names a unit exactly, or with a detail after it', () => {
  for (const l of ['Beta rack', '  beta  RACK ', 'Béta rack', 'Beta rack, row 2', 'Beta rack shelf 3', 'Beta rack - left', 'Beta rack (top)']) assert.deepEqual(names(l), ['Beta rack'], l);
  for (const l of ['', null, 'Beta', 'Beta racks', 'Beta rack 2', 'Beta rack B', 'Beta rack annex', 'Next to Beta rack', 'Offsite']) assert.deepEqual(names(l), [], String(l));
  const near = [{ id: '1', name: 'Cellar' }, { id: '2', name: 'Cellar rack' }, { id: '3', name: 'Rack 1' }];
  assert.deepEqual(names('Cellar rack, A', near), ['Cellar rack']);
  assert.deepEqual(names('Cellar bench', near), []);
  assert.deepEqual(names('Rack 10', near), []);
});

const wine = (over = {}) => ({ id: 'w', quantity: 2, location: 'Beta rack', slots: [at('ra', 0, 0), at('ra', 0, 1)], ...over });
const free = new Map();

test('a new location moves every bottle to free slots of that unit', () => {
  const other = { id: 'o', quantity: 1, slots: [at('rb', 0, 0)] };
  const m = relocate(wine(), 'Alpha rack', racks, occupancy(racks, [other]));
  assert.deepEqual(m.slots, [at('rb', 0, 1), at('rb', 0, 2)]);
  assert.deepEqual([m.unit.id, m.moved, m.unplaced], ['rb', 2, 0]);
  // Loose bottles go along, and one already there keeps its slot.
  const spread = relocate(wine({ quantity: 3, slots: [at('ra', 0, 0), at('rb', 0, 2)] }), 'Alpha rack', racks, free);
  assert.deepEqual(spread.slots, [at('rb', 0, 2), at('rb', 0, 0), at('rb', 0, 1)]);
  // Fewer bottles in the same edit.
  assert.deepEqual(relocate(wine({ quantity: 1, slots: [at('ra', 0, 0), at('rb', 0, 2)] }), 'Alpha rack', racks, free).slots, [at('rb', 0, 2)]);
});

test('no room, or no such unit: off the old rack, never a false position', () => {
  const full = occupancy(racks, [{ id: 'o', quantity: 3, slots: [at('rb', 0, 0), at('rb', 0, 1), at('rb', 0, 2)] }]);
  assert.deepEqual(relocate(wine(), 'Alpha rack', racks, full), { slots: [], unit: B, moved: 0, unplaced: 2 });
  const tight = occupancy(racks, [{ id: 'o', quantity: 2, slots: [at('rb', 0, 0), at('rb', 0, 1)] }]);
  const part = relocate(wine(), 'Alpha rack', racks, tight);
  assert.deepEqual([part.slots, part.unplaced], [[at('rb', 0, 2)], 1]);
  assert.deepEqual(relocate(wine({ location: 'Offsite' }), 'Alpha rack', racks, free), { slots: [], unit: null, moved: 0, unplaced: 2 });
});

test('nothing moves unless the location really changed to somewhere else', () => {
  const spread = { slots: [at('ra', 0, 0), at('rb', 0, 0)] };
  assert.equal(relocate(wine({ ...spread, location: 'Alpha rack' }), 'Alpha rack', racks, free), null);
  assert.equal(relocate(wine({ ...spread, location: 'alpha  RACK' }), 'Alpha rack', racks, free), null);
  assert.equal(relocate(wine({ ...spread, location: 'Alpha rack, top' }), 'Alpha rack', racks, free), null);
  assert.equal(relocate(wine({ location: '' }), 'Alpha rack', racks, free), null, 'cleared: says nothing about where');
  assert.equal(relocate(wine(), 'Alpha rack', [], free), null);
  assert.equal(relocate(wine({ location: 'Offsite', slots: undefined }), 'Home', racks, free), null);
});

test('automatic placement never contradicts a location that names a unit', () => {
  assert.deepEqual(units(placeByLocation({ quantity: 5, location: 'Beta rack' }, racks, free, 5)), ['rb', 'rb', 'rb']);
  // A wine already spread over both may use both, the named one first.
  assert.deepEqual(units(placeByLocation({ quantity: 6, location: 'Beta rack', slots: [at('ra', 0, 0)] }, racks, free, 5)), ['rb', 'rb', 'rb', 'ra', 'ra']);
  assert.deepEqual(units(placeByLocation({ quantity: 5 }, racks, free, 5)), ['ra', 'ra', 'ra', 'ra', 'rb']);
  assert.ok(storedElsewhere({ quantity: 2, location: 'Offsite' }, racks));
  assert.ok(!storedElsewhere({ quantity: 2, location: '' }, racks));
  assert.ok(!storedElsewhere(wine({ location: 'Home' }), racks));
});

test('an undone bottle doesn’t go back to a unit the wine has left', () => {
  const s = [at('ra', 0, 1)];
  assert.deepEqual(slotsToRetake(wine({ quantity: 1, location: 'Alpha rack', slots: [] }), s, racks, free), s);
  assert.deepEqual(slotsToRetake(wine({ quantity: 1, slots: [at('rb', 0, 0)] }), s, racks, free), []);
  assert.deepEqual(slotsToRetake(wine({ quantity: 1, slots: [at('ra', 0, 0)] }), s, racks, free), s, 'spread over both on purpose');
  assert.deepEqual(slotsToRetake(wine({ quantity: 1, location: 'Offsite', slots: [] }), s, racks, free), []);
  assert.deepEqual(slotsToRetake(wine({ quantity: 0, location: 'Home', slots: [] }), s, racks, free), s);
  assert.deepEqual(slotsToRetake(wine({ quantity: 0, location: '', slots: [] }), s, racks, new Map([['ra:0:1', {}]])), []);
});

test('renaming a unit renames it in the locations that named it', () => {
  const ws = [wine({ id: '1', location: 'Alpha rack' }), wine({ id: '2', location: 'álpha rack, row 2' }), wine({ id: '3' }), wine({ id: '4', location: 'Alpha racks' })];
  assert.deepEqual(renameInLocations(ws, racks, 'ra', 'Hall').map((w) => [w.id, w.location]), [['1', 'Hall'], ['2', 'Hall, row 2']]);
  assert.deepEqual(renameInLocations(ws, racks, 'ra', 'Alpha Rack'), []);
  const twins = [A, { ...B, name: 'Alpha rack' }];
  assert.deepEqual(renameInLocations([wine({ location: 'Alpha rack', slots: [at('rb', 0, 0)] })], twins, 'ra', 'Hall'), []);
});
