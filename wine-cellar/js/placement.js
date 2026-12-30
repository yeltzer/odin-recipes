// Keeps a wine's location text and its place on the storage map telling the
// same story. A location that names a storage unit ("Beta rack", "beta rack,
// row 2") means that unit; any other text ("Mum's house") is only text.
// Pure: runs under Node for the tests (tests/placement.test.mjs).
import { autoPlace, findWineSlots, unplacedCount } from './racks.js';

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** The same location, give or take capitals, accents and spaces. */
export const sameLocation = (a, b) => fold(a) === fold(b);

// What may follow a unit's name and still mean that unit. Not a number, a letter
// or just any word: "Rack 2" is not in "Rack", nor "Cellar rack B" in "Cellar".
const DETAIL = /^(\s*[,;:/·•(|>]| [-–—] | (shel(f|ves)|rows?|slots?|bins?|levels?|sections?|drawers?|columns?|cols?|positions?|spaces?|sides?|top|bottom|middle|left|right|front|back|upper|lower)( |$))/;

/** The units `location` names (more than one only if they share a name), or []. The longest name wins. */
export function unitsNamed(location, racks) {
  const loc = fold(location);
  if (!loc) return [];
  let best = [];
  let len = 0;
  for (const r of Array.isArray(racks) ? racks : []) {
    const name = fold(r.name);
    if (!name || !(loc === name || (loc.startsWith(name) && DETAIL.test(loc.slice(name.length))))) continue;
    if (name.length > len) { best = [r]; len = name.length; } else if (name.length === len) best.push(r);
  }
  return best;
}

/**
 * Free slots for `count` more bottles of `wine` that don't contradict its
 * location: in the unit it names, then units already holding this wine, and
 * nowhere else. Without a unit in the location, anywhere (js/racks.js autoPlace).
 */
export function placeByLocation(wine, racks, occ, count = unplacedCount(wine)) {
  const named = unitsNamed(wine?.location, racks);
  if (!named.length) return autoPlace(wine, racks, occ, count);
  const used = new Set(findWineSlots(wine, racks).map((s) => s.rackId));
  const first = autoPlace(wine, named, occ, count);
  const rest = racks.filter((r) => used.has(r.id) && !named.includes(r));
  return [...first, ...autoPlace(wine, rest, occ, count - first.length)];
}

/** True when a wine is known to be somewhere the map doesn't show: a location that names no unit, and no bottle placed. */
export const storedElsewhere = (wine, racks) => !!fold(wine?.location) && !unitsNamed(wine.location, racks).length
  && !findWineSlots(wine, racks).length;

/**
 * Where the bottles of `wine` (with its new location and count) go after its
 * location was changed from `before`. `occ` is the occupancy without this wine.
 * @returns {{slots: object[], unit: object|null, moved: number, unplaced: number}|null}
 *   null: the change doesn't concern the map (same text or same unit, location
 *   cleared, or no units), so the slots stay as they are. `unit` is the unit now
 *   named; without one every bottle comes off the map. `moved` counts bottles
 *   given a new slot, `unplaced` those left without one.
 */
export function relocate(wine, before, racks, occ) {
  if (!Array.isArray(racks) || !racks.length || sameLocation(before, wine.location) || !fold(wine.location)) return null;
  const to = unitsNamed(wine.location, racks);
  const from = unitsNamed(before, racks);
  if (to.length && to.some((r) => from.includes(r))) return null; // another shelf of the same unit
  const placed = findWineSlots({ ...wine, quantity: 1e6 }, racks);
  // The count may have gone down in the same edit: bottles already in the right unit are the ones left.
  const kept = placed.filter((s) => to.includes(s.rack)).slice(0, Number(wine.quantity) || 0)
    .map(({ rackId, row, col }) => ({ rackId, row, col }));
  const base = { ...wine, slots: kept };
  const added = to.length ? autoPlace(base, to, occ) : [];
  const slots = [...kept, ...added];
  if (!to.length && !placed.length) return null; // nothing on the map to put right
  return { slots, unit: to[0] || null, moved: added.length, unplaced: unplacedCount({ ...wine, slots }) };
}

/**
 * Slots that bottles coming back from the history can retake: still free, and
 * not in a unit the wine has since been moved out of.
 */
export function slotsToRetake(wine, slots, racks, occ) {
  const named = unitsNamed(wine.location, racks);
  const used = new Set(findWineSlots(wine, racks).map((s) => s.rackId));
  if (storedElsewhere(wine, racks) && Number(wine.quantity) > 0) return [];
  return (slots || []).filter((s) => !occ.has(`${s.rackId}:${s.row}:${s.col}`)
    && (!named.length || used.has(s.rackId) || named.some((r) => r.id === s.rackId)));
}

/** After a unit is renamed: copies of the wines whose location named it, now saying the new name. */
export function renameInLocations(wines, racks, id, name) {
  const old = racks.find((r) => r.id === id);
  if (!old || sameLocation(old.name, name)) return [];
  return wines.filter((w) => {
    const units = unitsNamed(w.location, racks);
    // Two units of one name: only the wines actually in this one.
    return units.includes(old) && (units.length === 1 || findWineSlots(w, racks).some((s) => s.rackId === id));
  }).map((w) => {
    const loc = String(w.location).trim();
    // Folding can change the length (accents), so find the end of the old name in the text as typed.
    let end = 1;
    while (end < loc.length && fold(loc.slice(0, end)) !== fold(old.name)) end++;
    while (end < loc.length && /[\u0300-\u036f]/.test(loc[end])) end++;
    return { ...w, location: `${name}${loc.slice(end)}` };
  });
}
