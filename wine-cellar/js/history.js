// Bottles leaving the cellar and the history entries they leave behind: taking
// bottles out, putting them back, changing an entry later, and which bottle to
// ask "How was it?" about.
// Pure: nothing is stored here and no argument is changed. Tested in tests/history.test.mjs.
import { MAX_BOTTLES, parseLocalDate } from './windows.js';
import { sameLocation, slotsToRetake } from './placement.js';
import { findWineSlots, inBounds, removeSlotsOnConsume, slotKey, trimSlotsToQuantity } from './racks.js';

const count = (v) => Math.max(0, Math.floor(Number(v)) || 0);
const entryQty = (entry) => Math.max(1, count(entry?.qty));
const sameSlots = (a, b) => JSON.stringify((a || []).map((s) => slotKey(s))) === JSON.stringify((b || []).map((s) => slotKey(s)));

/** An amount typed or stored: a number of 0 or more, else null. */
export const amount = (v) => (v !== '' && v != null && Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null);

/**
 * Where the next bottle could come from: each mapped position, then the bottles that have none.
 * [{ slot, label }], with slot null for "not on the map". More than one means: ask.
 */
export function bottlePlaces(wine, racks) {
  const placed = findWineSlots(wine, racks);
  const loose = count(wine?.quantity) - placed.length;
  const out = placed.map(({ rackId, row, col, label }) => ({ slot: { rackId, row, col }, label }));
  if (placed.length && loose > 0) out.push({ slot: null, label: 'One that isn’t on the map' });
  return out;
}

/** Is a bottle of this wine still in that position? */
export const holdsSlot = (wine, slot) => !!slot && trimSlotsToQuantity(wine).some((s) => slotKey(s) === slotKey(slot));

/**
 * `n` bottles out of `wine`. `prefer` is the position the first one came from, if known.
 * Returns { wine, freed }: the wine with fewer bottles, and the positions left empty.
 */
export function takeOut(wine, n, { prefer = null, now = new Date().toISOString() } = {}) {
  const qty = Math.min(count(n), count(wine.quantity));
  const { slots, freed } = removeSlotsOnConsume(wine, qty, { prefer: prefer || 'unplaced' });
  const next = { ...wine, quantity: count(wine.quantity) - qty, updatedAt: now };
  if (wine.slots) next.slots = slots;
  return { wine: next, freed };
}

/**
 * `n` bottles back into `wine`, into the first of `slots` that still exist and are free.
 * Returns { wine, used }: the positions taken again. Bottles without one stay unplaced.
 */
function putBack(wine, n, slots, { racks, occ, now }) {
  const byId = new Map((racks || []).map((r) => [r.id, r]));
  const used = slotsToRetake(wine, slots, racks || [], occ).filter((s) => inBounds(byId.get(s.rackId), s.row, s.col)).slice(0, n); // never in a unit it has been moved out of
  const next = { ...wine, quantity: Math.min(MAX_BOTTLES, count(wine.quantity) + n), updatedAt: now };
  if (used.length) next.slots = [...trimSlotsToQuantity(wine), ...used.map((s) => ({ ...s }))];
  return { wine: next, used };
}

/** The wine with all of a history entry's bottles back (`occ` from occupancy() in racks.js). */
export const returnEntry = (wine, entry, { racks, occ, now = new Date().toISOString() }) => putBack(wine, entryQty(entry), entry.slots, { racks, occ, now }).wine;

/**
 * Undo straight after taking bottles out: `before` and `after` are the wine around it, `current`
 * is the wine now. If nothing touched its bottles since, they go back exactly as they were.
 */
export function undoTakeOut(current, { before, after, entry }, env) {
  if (count(current.quantity) !== count(after.quantity) || !sameSlots(current.slots, after.slots)
    || !sameLocation(current.location, before.location)
    || (entry.slots || []).some((s) => env.occ.has(slotKey(s)))) return returnEntry(current, entry, env);
  const next = { ...current, quantity: before.quantity, updatedAt: env.now || new Date().toISOString() };
  if (before.slots) next.slots = before.slots; else delete next.slots;
  return next;
}

/** The smallest and largest number of bottles an entry can be changed to. `wine` is null once it has been deleted. */
export function qtyLimits(entry, wine) {
  const had = entryQty(entry);
  if (!wine) return { min: 1, max: Math.max(MAX_BOTTLES, had) };
  const stock = count(wine.quantity);
  return { min: Math.max(1, had - Math.max(0, MAX_BOTTLES - stock)), max: had + stock };
}

/**
 * Change a history entry. `changes` holds any of date, reason, rating, notes, occasion, received
 * and qty. More bottles come out of stock, fewer go back into it, within qtyLimits.
 * Returns { entry, wine, freed, back }: `wine` is null when stock doesn't change, `freed` the
 * positions emptied and `back` the ones filled again.
 */
export function editEntry(entry, wine, changes, { racks, occ, now = new Date().toISOString() }) {
  const had = entryQty(entry);
  const { min, max } = qtyLimits(entry, wine);
  const { qty: wanted = had, received, ...rest } = changes;
  const qty = Math.min(max, Math.max(min, count(wanted) || had));
  const next = { ...entry, ...rest, qty };
  delete next.received;
  const got = amount('received' in changes ? received : entry.received);
  if (next.reason === 'sold' && got !== null) next.received = got;
  let out = null;
  let freed = [];
  let back = [];
  if (wine && qty > had) {
    ({ wine: out, freed } = takeOut(wine, qty - had, { now }));
    if (freed.length) next.slots = [...(entry.slots || []), ...freed];
  } else if (wine && qty < had) {
    ({ wine: out, used: back } = putBack(wine, had - qty, entry.slots, { racks, occ, now }));
    const taken = new Set(back.map((s) => slotKey(s)));
    const left = (entry.slots || []).filter((s) => !taken.has(slotKey(s))).slice(0, qty);
    if (left.length) next.slots = left; else delete next.slots;
  }
  return { entry: next, wine: out, freed, back };
}

// ---------- "How was it?" ----------

/** What each answer on the card means in stars (1 to 5). */
export const ANSWERS = [['loved', 'Loved it', 5], ['fine', 'It was fine', 3], ['notforme', 'Not for me', 1]];
const ASK_AFTER = 3 * 3600000; // not while it is still being drunk
const ASK_DAYS = 7;

/**
 * The entry to ask about, or null: the latest bottle drunk in the last week that has no rating.
 * Waits some hours after it was logged. Turning one away (`noAsk`) also settles everything
 * drunk before it, so questions never pile up. `skip(entry)` leaves out sample wines.
 */
export function askAbout(consumed, { now = new Date(), skip = () => false } = {}) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const list = [];
  for (const c of consumed) {
    if ((c.reason || 'drank') !== 'drank' || Number(c.rating) > 0) continue;
    const day = parseLocalDate(c.date);
    const ago = day ? Math.round((today - day) / 86400000) : -1;
    if (ago < 0 || ago > ASK_DAYS || skip(c)) continue;
    const logged = Date.parse(c.loggedAt) || 0; // missing on entries from before it was kept
    list.push({ c, ago, logged, due: logged ? now - logged >= ASK_AFTER : ago > 0 });
  }
  list.sort((a, b) => a.ago - b.ago || b.logged - a.logged);
  const first = list.find((x) => x.due || x.c.noAsk);
  return first && !first.c.noAsk ? first.c : null;
}
