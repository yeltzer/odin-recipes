// Storage map: racks, fridges, shelves and boxes drawn as a 2D grid of slots,
// so you can see where each bottle sits and find one quickly (in the spirit of
// InVintory's "VinLocate" and VinoCell's cellar map, but flat and simple).
//
// Data model
// - Storage units live in ONE settings value (key RACKS_SETTING = 'racks'):
//     [{ id, name, kind: 'rack'|'fridge'|'shelf'|'box', rows, cols,
//        rowLabels?: 'letters'|'numbers', colLabels?: 'letters'|'numbers' }]
//   Rows default to letters (A, B, …) and columns to numbers (1, 2, …).
// - Each wine may carry `slots: [{ rackId, row, col }]`, one entry per physical
//   bottle (row/col are 0-based). `slots.length < quantity` means some bottles
//   are not placed yet; entries beyond `quantity` are ignored (and trimmed by
//   trimSlotsToQuantity).
//
// Everything above the "DOM" section is pure (no DOM, no storage) and unit
// tested under Node. The DOM renderers only touch `document` when called, and
// never inject user text as HTML: names and labels go in via textContent or
// attributes set with setAttribute.
import { WINE_TYPES, normalizeType, readiness, READINESS_LABELS } from './windows.js';
import { sizeLabel } from './sizes.js';

export const RACKS_SETTING = 'racks';
export const RACK_KINDS = ['rack', 'fridge', 'shelf', 'box'];
export const KIND_LABELS = { rack: 'Rack', fridge: 'Fridge', shelf: 'Shelf', box: 'Box' };
export const LABEL_STYLES = ['letters', 'numbers'];
export const RACK_LIMITS = { minDim: 1, maxDim: 60, name: 60, units: 100 };

const ID_RE = /^[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,99}$/;
// C0/C1 controls (tabs and newlines included: names are single-line) and bidi overrides.
const CONTROL_RE = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

export const isRackId = (v) => typeof v === 'string' && ID_RE.test(v);

export function newRackId() {
  const r = globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().slice(0, 13)
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return `rk-${r}`;
}

function cleanName(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  let s = String(v).replace(CONTROL_RE, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > RACK_LIMITS.name) s = s.slice(0, RACK_LIMITS.name).trim();
  return s;
}

function cleanDim(v) {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  if (!Number.isFinite(n)) return null;
  return Math.min(RACK_LIMITS.maxDim, Math.max(RACK_LIMITS.minDim, Math.round(n)));
}

const toInt = (v) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN;
  return Number.isInteger(n) ? n : null;
};

/**
 * Clean one storage unit. Returns a new object or null if it isn't one.
 * Bad ids (or ids already in `seen`) are replaced; dimensions are clamped to
 * 1..60; a blank name becomes e.g. "Rack". Unknown fields are dropped.
 */
export function sanitizeRack(src, { seen } = {}) {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return null;
  const rows = cleanDim(src.rows);
  const cols = cleanDim(src.cols);
  if (rows == null || cols == null) return null;
  const kind = RACK_KINDS.includes(src.kind) ? src.kind : 'rack';
  let id = isRackId(src.id) ? src.id : '';
  while (!id || seen?.has(id)) id = newRackId();
  seen?.add(id);
  const rack = { id, name: cleanName(src.name) || KIND_LABELS[kind], kind, rows, cols };
  if (LABEL_STYLES.includes(src.rowLabels)) rack.rowLabels = src.rowLabels;
  if (LABEL_STYLES.includes(src.colLabels)) rack.colLabels = src.colLabels;
  return rack;
}

/** Clean a whole racks array (e.g. the settings value or a backup). Never throws. */
export function sanitizeRacks(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const r of list) {
    if (out.length >= RACK_LIMITS.units) break;
    const c = sanitizeRack(r, { seen });
    if (c) out.push(c);
  }
  return out;
}

/**
 * Structural clean-up of a wine's `slots` (no knowledge of racks needed, so it
 * can run inside sanitizeWine): keeps { rackId, row, col } with a safe id and
 * integer 0..59 coordinates, drops duplicates, and caps the length at
 * `quantity` when given. Returns [] for anything that isn't an array.
 */
export function sanitizeSlots(slots, { quantity } = {}) {
  if (!Array.isArray(slots)) return [];
  const max = Number.isFinite(Number(quantity)) ? Math.max(0, Math.floor(Number(quantity))) : 10000;
  const seen = new Set();
  const out = [];
  for (const s of slots) {
    if (out.length >= max) break;
    if (!s || typeof s !== 'object') continue;
    const row = toInt(s.row);
    const col = toInt(s.col);
    if (!isRackId(s.rackId) || row == null || col == null) continue;
    if (row < 0 || col < 0 || row >= RACK_LIMITS.maxDim || col >= RACK_LIMITS.maxDim) continue;
    const k = slotKey(s.rackId, row, col);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ rackId: s.rackId, row, col });
  }
  return out;
}

// ---------- Keys and labels ----------

/** "rackId:row:col". Accepts (rackId, row, col) or ({ rackId, row, col }). */
export function slotKey(rackId, row, col) {
  if (rackId && typeof rackId === 'object') return `${rackId.rackId}:${rackId.row}:${rackId.col}`;
  return `${rackId}:${row}:${col}`;
}

/** Inverse of slotKey (rack ids may contain ':'), or null. */
export function parseSlotKey(key) {
  const m = typeof key === 'string' && key.match(/^(.+):(\d+):(\d+)$/);
  return m ? { rackId: m[1], row: Number(m[2]), col: Number(m[3]) } : null;
}

export const inBounds = (rack, row, col) => !!rack && Number.isInteger(row) && Number.isInteger(col)
  && row >= 0 && col >= 0 && row < rack.rows && col < rack.cols;

/** 0 → "A", 25 → "Z", 26 → "AA", 59 → "BH". */
export function letters(i) {
  let n = Math.floor(i) + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export const rowLabel = (rack, row) => ((rack?.rowLabels || 'letters') === 'letters' ? letters(row) : String(row + 1));
export const colLabel = (rack, col) => ((rack?.colLabels || 'numbers') === 'letters' ? letters(col) : String(col + 1));

/** Short position within a unit: "B4" (or "2-4" when both axes are numbers). */
export function slotName(rack, row, col) {
  const r = rowLabel(rack, row);
  const c = colLabel(rack, col);
  return /\d$/.test(r) && /^\d/.test(c) ? `${r}-${c}` : `${r}${c}`;
}

/** "Basement A · B4". */
export function labelFor(rack, row, col) {
  return `${rack?.name || 'Unit'} · ${slotName(rack, row, col)}`;
}

// ---------- Occupancy ----------

const qtyOf = (w) => {
  const n = Math.floor(Number(w?.quantity));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const slotsOf = (w) => (Array.isArray(w?.slots) ? w.slots : []);
const rackMap = (racks) => new Map((Array.isArray(racks) ? racks : []).map((r) => [r.id, r]));

/**
 * Map slotKey → { wine, index } for every bottle that sits in a valid slot.
 * Only the first `quantity` entries of a wine's slots count. If two bottles
 * claim the same slot, the first wine (in `wines` order) keeps it; see conflicts().
 */
export function occupancy(racks, wines) {
  const byId = rackMap(racks);
  const occ = new Map();
  for (const wine of Array.isArray(wines) ? wines : []) {
    const slots = slotsOf(wine);
    const n = Math.min(slots.length, qtyOf(wine));
    for (let index = 0; index < n; index++) {
      const s = slots[index];
      if (!s || !inBounds(byId.get(s.rackId), s.row, s.col)) continue;
      const k = slotKey(s);
      if (!occ.has(k)) occ.set(k, { wine, index });
    }
  }
  return occ;
}

/**
 * Everything wrong with the slot assignments, as a list of
 * { type, wine, index, slot, other? } where type is
 *   'duplicate'     another bottle (other = { wine, index }) already holds the slot
 *   'missing-rack'  the unit no longer exists
 *   'out-of-bounds' the unit is smaller than the slot's position
 *   'excess'        more slots than bottles (index >= quantity)
 */
export function conflicts(racks, wines) {
  const byId = rackMap(racks);
  const first = new Map();
  const out = [];
  for (const wine of Array.isArray(wines) ? wines : []) {
    const slots = slotsOf(wine);
    const q = qtyOf(wine);
    slots.forEach((slot, index) => {
      if (index >= q) { out.push({ type: 'excess', wine, index, slot }); return; }
      const rack = byId.get(slot?.rackId);
      if (!rack) { out.push({ type: 'missing-rack', wine, index, slot }); return; }
      if (!inBounds(rack, slot.row, slot.col)) { out.push({ type: 'out-of-bounds', wine, index, slot }); return; }
      const k = slotKey(slot);
      if (first.has(k)) out.push({ type: 'duplicate', wine, index, slot, other: first.get(k) });
      else first.set(k, { wine, index });
    });
  }
  return out;
}

/**
 * Fix every conflict by un-placing the offending bottles (they stay in the
 * cellar, just without a slot). Pure: returns copies of only the wines that
 * changed, e.g. after deleting a unit or restoring a backup.
 */
export function repairSlots(racks, wines) {
  const bad = new Map();
  for (const c of conflicts(racks, wines)) {
    if (!bad.has(c.wine)) bad.set(c.wine, new Set());
    bad.get(c.wine).add(c.index);
  }
  return [...bad].map(([wine, drop]) => ({ ...wine, slots: slotsOf(wine).filter((_, i) => !drop.has(i)) }));
}

/** Free slots of one unit, row-major: [{ rackId, row, col }]. */
export function freeSlots(rack, occ) {
  const out = [];
  if (!rack) return out;
  for (let row = 0; row < rack.rows; row++) {
    for (let col = 0; col < rack.cols; col++) {
      if (!occ?.has(slotKey(rack.id, row, col))) out.push({ rackId: rack.id, row, col });
    }
  }
  return out;
}

/** { capacity, used, free } for one unit. */
export function rackStats(rack, occ) {
  const capacity = rack ? rack.rows * rack.cols : 0;
  let used = 0;
  if (rack && occ) for (const k of occ.keys()) if (parseSlotKey(k)?.rackId === rack.id) used++;
  return { capacity, used, free: capacity - used };
}

/** Bottles of this wine in the cellar that have no slot. */
export function unplacedCount(wine) {
  return Math.max(0, qtyOf(wine) - slotsOf(wine).length);
}

/** The wine's slots, cut to its quantity (drops from the end). Returns a new array. */
export function trimSlotsToQuantity(wine) {
  return slotsOf(wine).slice(0, qtyOf(wine)).map((s) => ({ ...s }));
}

/**
 * Where this wine's bottles are. Without racks: the raw slots (up to quantity).
 * With racks: only valid ones, each with its { rack, label }, sorted by unit
 * order then row-major.
 */
export function findWineSlots(wine, racks) {
  const slots = slotsOf(wine).slice(0, qtyOf(wine));
  if (!racks) return slots.map((s) => ({ ...s }));
  const list = Array.isArray(racks) ? racks : [];
  const order = new Map(list.map((r, i) => [r.id, i]));
  const byId = rackMap(list);
  return slots
    .filter((s) => s && inBounds(byId.get(s.rackId), s.row, s.col))
    .map((s) => {
      const rack = byId.get(s.rackId);
      return { rackId: s.rackId, row: s.row, col: s.col, rack, label: labelFor(rack, s.row, s.col) };
    })
    .sort((a, b) => order.get(a.rackId) - order.get(b.rackId) || a.row - b.row || a.col - b.col);
}

const fold = (s) => String(s ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/**
 * Choose free slots for `count` bottles of `wine` (default: its unplaced
 * bottles). Units are tried in this order: `preferRackId`; units the wine
 * already uses; a unit whose name matches the wine's `location`; then the rest
 * in list order. Within a unit, slots fill row-major. Pure: returns the new
 * slots only (possibly fewer than asked, if space runs out) and changes nothing;
 * append them with `wine.slots = [...(wine.slots || []), ...placed]`.
 * Pass `occ` from occupancy(); to place several wines in a row, add each
 * result to occ (or rebuild it) before the next call.
 */
export function autoPlace(wine, racks, occ, count = unplacedCount(wine), { preferRackId } = {}) {
  const list = Array.isArray(racks) ? racks : [];
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (!n || !list.length) return [];
  const used = new Set(slotsOf(wine).map((s) => s?.rackId));
  const loc = fold(wine?.location);
  const rank = (r) => (r.id === preferRackId ? 0 : used.has(r.id) ? 1 : loc && fold(r.name) === loc ? 2 : 3);
  const ordered = list.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).map((x) => x.r);
  const taken = new Set(slotsOf(wine).map((s) => s && slotKey(s)));
  const out = [];
  for (const rack of ordered) {
    for (const s of freeSlots(rack, occ)) {
      if (taken.has(slotKey(s))) continue;
      out.push(s);
      if (out.length === n) return out;
    }
  }
  return out;
}

/**
 * Which slots free up when `n` bottles are opened. `wine.quantity` is the count
 * BEFORE opening. `prefer`:
 *   - a slot { rackId, row, col }: that bottle goes first (e.g. tapped on the map);
 *   - 'unplaced' (default): bottles without a slot go first, then the last slots;
 *   - 'last' / 'first': take placed bottles from the end / start of the list
 *     first, then unplaced ones.
 * Returns { slots, freed }: the wine's remaining slots (new array) and the
 * slots that became empty. Set `wine.slots = slots` when you lower quantity.
 */
export function removeSlotsOnConsume(wine, n = 1, { prefer = 'unplaced' } = {}) {
  let slots = trimSlotsToQuantity(wine);
  let left = Math.max(0, Math.min(Math.floor(Number(n) || 0), qtyOf(wine)));
  const freed = [];
  if (prefer && typeof prefer === 'object') {
    const i = slots.findIndex((s) => s.rackId === prefer.rackId && s.row === prefer.row && s.col === prefer.col);
    if (i >= 0 && left > 0) { freed.push(slots[i]); slots.splice(i, 1); left--; }
  }
  let unplaced = qtyOf(wine) - freed.length - slots.length;
  if (prefer === 'unplaced' || (prefer && typeof prefer === 'object')) {
    const fromLoose = Math.min(left, unplaced);
    left -= fromLoose;
    unplaced -= fromLoose;
  }
  while (left > 0 && slots.length) {
    freed.push(prefer === 'first' ? slots.shift() : slots.pop());
    left--;
  }
  return { slots, freed };
}

/**
 * Slots that would fall outside `rack` if it were resized to rows × cols:
 * [{ wine, index, slot, label }]. Empty means the resize is safe.
 */
export function resizeBlockers(rack, rows, cols, occ) {
  const out = [];
  if (!rack || !occ) return out;
  for (const [k, v] of occ) {
    const s = parseSlotKey(k);
    if (!s || s.rackId !== rack.id) continue;
    if (s.row >= rows || s.col >= cols) out.push({ ...v, slot: s, label: labelFor(rack, s.row, s.col) });
  }
  return out.sort((a, b) => a.slot.row - b.slot.row || a.slot.col - b.slot.col);
}

function guessKind(name) {
  const s = fold(name);
  if (/fridge|cooler|cabinet|chiller|eurocave|liebherr|refrig|frigo|kuhl/.test(s)) return 'fridge';
  if (/\bbox|case|crate|carton|\bowc\b|kiste/.test(s)) return 'box';
  if (/shelf|shelves|cupboard|pantry|regal/.test(s)) return 'shelf';
  return 'rack';
}

/** Size a new unit for n bottles: about square, at most 12 wide unless it must be wider. */
export function suggestSize(n) {
  const k = Math.max(1, Math.floor(Number(n) || 0));
  const max = RACK_LIMITS.maxDim;
  let cols = Math.min(12, Math.ceil(Math.sqrt(k)));
  if (Math.ceil(k / cols) > max) cols = Math.min(max, Math.ceil(k / max));
  const rows = Math.min(max, Math.ceil(k / cols));
  return { rows: Math.max(1, rows), cols: Math.max(1, cols) };
}

const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });

/**
 * Migration helper (run on request, never automatically): suggest one unit per
 * distinct free-text `location` among wines in the cellar, sized to fit its
 * bottles, and a placement for every bottle (grouped by `bin`, then wine).
 * Locations that match the name of a unit in `existing` are skipped, as are
 * wines that already have slots.
 * Returns { racks, placements: Map wineId → slots, unplaced, skippedNoLocation }.
 */
export function importFromLocationText(wines, { existing = [] } = {}) {
  const have = new Set((Array.isArray(existing) ? existing : []).map((r) => fold(r.name)));
  const groups = new Map();
  let skippedNoLocation = 0;
  for (const w of Array.isArray(wines) ? wines : []) {
    const q = qtyOf(w);
    if (!q || slotsOf(w).length) continue;
    const name = cleanName(w.location);
    if (!name) { skippedNoLocation += q; continue; }
    const key = fold(name);
    if (have.has(key)) continue;
    if (!groups.has(key)) groups.set(key, { name, wines: [] });
    groups.get(key).wines.push(w);
  }
  const racks = [];
  const placements = new Map();
  let unplaced = 0;
  const seen = new Set((Array.isArray(existing) ? existing : []).map((r) => r.id));
  for (const { name, wines: ws } of [...groups.values()].sort((a, b) => natural(a.name, b.name))) {
    if (racks.length + (existing?.length || 0) >= RACK_LIMITS.units) {
      unplaced += ws.reduce((s, w) => s + qtyOf(w), 0);
      continue;
    }
    const total = ws.reduce((s, w) => s + qtyOf(w), 0);
    const rack = sanitizeRack({ name, kind: guessKind(name), ...suggestSize(total) }, { seen });
    racks.push(rack);
    const free = freeSlots(rack, null);
    ws.sort((a, b) => natural(a.bin || '\uffff', b.bin || '\uffff') || natural(a.producer || '', b.producer || ''));
    for (const w of ws) {
      const q = qtyOf(w);
      const got = free.splice(0, q);
      unplaced += q - got.length;
      if (got.length) placements.set(w.id, got);
    }
  }
  return { racks, placements, unplaced, skippedNoLocation };
}

// ---------- Readiness and type for display ----------

const TYPE_INDEX = (t) => {
  const i = WINE_TYPES.indexOf(WINE_TYPES.includes(t) ? t : normalizeType(t) || 'Red');
  return i < 0 ? 1 : i + 1;
};

/** Default readiness for a slot: { key, label } using the app's drinking windows. */
export function defaultReadiness(wine, today = new Date()) {
  try {
    const key = readiness(wine, today);
    return { key, label: READINESS_LABELS[key] || key };
  } catch {
    return null;
  }
}

const wineName = (w) => {
  const t = [w?.producer, w?.name].filter(Boolean).join(' ') || 'Untitled wine';
  return [`${t} ${w?.vintage ? w.vintage : 'NV'}`, sizeLabel(w?.sizeMl)].filter(Boolean).join(', ');
};

/** Accessible description of one slot: "B4: Château Montrose 2010, ready" / "B4: empty". */
export function slotDescription(rack, row, col, entry, ready) {
  const pos = slotName(rack, row, col);
  if (!entry) return `${pos}: empty`;
  return `${pos}: ${wineName(entry.wine)}${ready?.label ? `, ${ready.label.toLowerCase()}` : ''}`;
}

// ---------- DOM ----------
// Nothing below runs at import time.

const SVG_NS = 'http://www.w3.org/2000/svg';
// Same glyphs as the app's readiness badges, so the marker is a shape, not just a colour.
const READY_PATHS = {
  past: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-2h2zm0-4h-2V7h2z',
  late: 'M6 2h12v6l-4 4 4 4v6H6v-6l4-4-4-4zm2 2v3.2l4 4 4-4V4zm4 8.8-4 4V20h8v-3.2z',
  peak: 'M12 2l3 6.9 7.5.6-5.7 4.9 1.8 7.3L12 17.8 5.4 21.7l1.8-7.3L1.5 9.5 9 8.9z',
  ready: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
  approaching: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7z',
  'too-young': 'M6 4h4v16H6zm8 0h4v16h-4z',
};

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function readyIcon(key) {
  const d = READY_PATHS[key];
  if (!d) return null;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', d);
  svg.append(p);
  return svg;
}

/**
 * Draw one unit as a grid of slot buttons.
 * Options:
 *   highlightWineId  wine whose bottles are outlined (and others dimmed)
 *   onSlotClick(info) info = { rack, row, col, key, label, entry: {wine,index}|null, button }
 *   readinessOf(wine) → { key, label } | null   (default: drinking-window readiness)
 *   showLegend       append a legend for types/readiness present (default false)
 *   dimAll           dim every bottle even if the highlighted wine isn't in this unit
 *                    (renderStorageMap sets it when the wine is in another unit)
 * Returns { root, focusSlot(row, col), destroy() }. Replaces the container's content.
 */
export function renderRack(container, rack, occ, opts = {}) {
  const { highlightWineId = null, onSlotClick = null, readinessOf = defaultReadiness, showLegend = false } = opts;
  const map = occ || new Map();
  const root = el('figure', 'rk');
  root.dataset.kind = rack.kind || 'rack';
  const stats = rackStats(rack, map);
  const cap = el('figcaption', 'rk-cap');
  const title = el('span', 'rk-name', rack.name);
  const meta = el('span', 'rk-meta', `${KIND_LABELS[rack.kind] || 'Rack'} · ${stats.used} of ${stats.capacity} filled`);
  cap.append(title, meta);
  root.append(cap);

  const scroll = el('div', 'rk-scroll');
  const grid = el('div', 'rk-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', `${rack.name}: ${rack.rows} rows by ${rack.cols} columns, ${stats.used} bottles. Arrow keys move between slots.`);
  grid.style.setProperty('--rk-cols', String(rack.cols));

  // Column headers
  grid.append(el('span', 'rk-corner'));
  for (let c = 0; c < rack.cols; c++) {
    const h = el('span', 'rk-head rk-colhead', colLabel(rack, c));
    h.setAttribute('aria-hidden', 'true');
    grid.append(h);
  }

  const buttons = [];
  const seenTypes = new Set();
  const seenReady = new Map();
  let firstHighlight = null;
  let firstFilled = null;
  for (let r = 0; r < rack.rows; r++) {
    const h = el('span', 'rk-head rk-rowhead', rowLabel(rack, r));
    h.setAttribute('aria-hidden', 'true');
    grid.append(h);
    buttons[r] = [];
    for (let c = 0; c < rack.cols; c++) {
      const key = slotKey(rack.id, r, c);
      const entry = map.get(key) || null;
      const b = el('button', 'rk-slot');
      b.type = 'button';
      b.tabIndex = -1;
      b.dataset.row = String(r);
      b.dataset.col = String(c);
      let ready = null;
      if (entry) {
        const t = TYPE_INDEX(entry.wine.type);
        seenTypes.add(t);
        b.classList.add('is-filled');
        b.style.setProperty('--slot-color', `var(--type-${t})`);
        ready = readinessOf ? readinessOf(entry.wine) : null;
        if (ready?.key) {
          b.dataset.ready = ready.key;
          seenReady.set(ready.key, ready.label);
          const ic = readyIcon(ready.key);
          if (ic) { const m = el('span', 'rk-mark'); m.append(ic); b.append(m); }
        }
        if (highlightWineId != null && entry.wine.id === highlightWineId) {
          b.classList.add('is-hl');
          b.setAttribute('aria-current', 'true');
          firstHighlight ||= b;
        }
        firstFilled ||= b;
      }
      const desc = slotDescription(rack, r, c, entry, ready);
      b.setAttribute('aria-label', desc);
      b.title = desc;
      if (onSlotClick) {
        b.addEventListener('click', () => onSlotClick({ rack, row: r, col: c, key, label: labelFor(rack, r, c), entry, button: b }));
      }
      buttons[r][c] = b;
      grid.append(b);
    }
  }
  if (firstHighlight || opts.dimAll) grid.classList.add('has-highlight');
  const start = firstHighlight || firstFilled || buttons[0][0];
  start.tabIndex = 0;

  let cur = { r: Number(start.dataset.row), c: Number(start.dataset.col) };
  const focusSlot = (r, c, { scroll: doScroll = true } = {}) => {
    const rr = Math.min(rack.rows - 1, Math.max(0, r));
    const cc = Math.min(rack.cols - 1, Math.max(0, c));
    buttons[cur.r][cur.c].tabIndex = -1;
    const b = buttons[rr][cc];
    b.tabIndex = 0;
    cur = { r: rr, c: cc };
    b.focus({ preventScroll: !doScroll });
    return b;
  };
  grid.addEventListener('focusin', (e) => {
    const b = e.target.closest?.('.rk-slot');
    if (!b) return;
    const r = Number(b.dataset.row);
    const c = Number(b.dataset.col);
    if (r !== cur.r || c !== cur.c) { buttons[cur.r][cur.c].tabIndex = -1; b.tabIndex = 0; cur = { r, c }; }
  });
  grid.addEventListener('keydown', (e) => {
    if (!e.target.closest?.('.rk-slot') || e.altKey || e.metaKey) return;
    const { r, c } = cur;
    const ctrl = e.ctrlKey;
    const to = {
      ArrowUp: [r - 1, c], ArrowDown: [r + 1, c], ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1],
      Home: ctrl ? [0, 0] : [r, 0], End: ctrl ? [rack.rows - 1, rack.cols - 1] : [r, rack.cols - 1],
      PageUp: [0, c], PageDown: [rack.rows - 1, c],
    }[e.key];
    if (!to) return;
    e.preventDefault();
    focusSlot(to[0], to[1]);
  });

  scroll.append(grid);
  root.append(scroll);
  if (showLegend) root.append(renderLegend({ types: seenTypes, ready: seenReady, highlight: !!firstHighlight }));
  container.replaceChildren(root);
  // Bring the highlighted bottle into view inside the scroller (not the page).
  if (firstHighlight && scroll.scrollWidth > scroll.clientWidth) {
    scroll.scrollLeft = Math.max(0, firstHighlight.offsetLeft - scroll.clientWidth / 2);
  }
  return {
    root,
    focusSlot,
    destroy: () => root.remove(),
  };
}

/** Legend: wine types and readiness markers shown, plus the highlight style. */
export function renderLegend({ types = new Set(), ready = new Map(), highlight = false } = {}) {
  const box = el('div', 'rk-legend');
  const ul = el('ul');
  for (const t of [...types].sort((a, b) => a - b)) {
    const li = el('li');
    const sw = el('span', 'rk-swatch');
    sw.style.setProperty('--slot-color', `var(--type-${t})`);
    li.append(sw, document.createTextNode(WINE_TYPES[t - 1] || 'Wine'));
    ul.append(li);
  }
  for (const key of Object.keys(READY_PATHS)) {
    if (!ready.has(key)) continue;
    const li = el('li');
    const m = el('span', 'rk-mark rk-mark-legend');
    m.dataset.ready = key;
    m.append(readyIcon(key));
    li.append(m, document.createTextNode(ready.get(key) || READINESS_LABELS[key] || key));
    ul.append(li);
  }
  if (highlight) {
    const li = el('li');
    li.append(el('span', 'rk-swatch rk-swatch-hl'), document.createTextNode('Selected wine'));
    ul.append(li);
  }
  const li = el('li');
  li.append(el('span', 'rk-swatch rk-swatch-empty'), document.createTextNode('Empty'));
  ul.append(li);
  box.append(ul);
  return box;
}

/**
 * Convenience: draw every unit, a shared legend and an "N bottles not placed"
 * note into `container`. Same options as renderRack (plus `onPlace` — if
 * given, the unplaced note gets a button that calls it).
 * Returns { racks: [{ rack, view }], occupancy }.
 */
export function renderStorageMap(container, racks, wines, opts = {}) {
  const occ = occupancy(racks, wines);
  const wrap = el('div', 'rk-map');
  const views = [];
  const types = new Set();
  const ready = new Map();
  const readinessOf = opts.readinessOf || defaultReadiness;
  for (const { wine } of occ.values()) {
    types.add(TYPE_INDEX(wine.type));
    const rd = readinessOf(wine);
    if (rd?.key) ready.set(rd.key, rd.label);
  }
  const hl = opts.highlightWineId != null && [...occ.values()].some((v) => v.wine.id === opts.highlightWineId);
  for (const rack of racks) {
    const slot = el('div', 'rk-unit');
    wrap.append(slot);
    views.push({ rack, view: renderRack(slot, rack, occ, { ...opts, readinessOf, showLegend: false, dimAll: hl }) });
  }
  const unplaced = (wines || []).reduce((s, w) => s + unplacedCount(w), 0);
  if (unplaced) {
    const p = el('p', 'rk-unplaced', `${unplaced} bottle${unplaced === 1 ? '' : 's'} not placed in a unit yet.`);
    if (opts.onPlace) {
      const b = el('button', 'btn btn-sm', 'Place automatically');
      b.type = 'button';
      b.addEventListener('click', () => opts.onPlace());
      p.append(' ', b);
    }
    wrap.append(p);
  }
  if (racks.length) wrap.append(renderLegend({ types, ready, highlight: hl }));
  container.replaceChildren(wrap);
  return { racks: views, occupancy: occ };
}

/**
 * Small editor to add, rename, resize and delete units.
 *   onChange(newRacks, { action: 'add'|'update'|'delete', rack, displaced? })
 *     is called with a fresh, sanitized array after every change. On 'delete',
 *     `displaced` is the number of bottles that lost their slot; call
 *     repairSlots(newRacks, wines) and save the returned wines.
 *   wines: current wines, used to stop a resize that would cut off bottles
 *     (the message names them) and to warn before deleting a filled unit.
 * Returns { update(racks, wines) } to redraw after outside changes.
 */
export function renderRackEditor(container, racks, opts = {}) {
  let list = sanitizeRacks(racks);
  let wines = opts.wines || [];
  const { onChange = () => {} } = opts;
  const uidBase = `rke-${Math.random().toString(36).slice(2, 8)}`;
  let pendingDelete = null;
  let message = '';
  let messageIsError = false;
  let focusAfter = null;
  const drafts = new Map(); // rack id → unsaved form values after a refused save

  const commit = (next, info) => {
    list = sanitizeRacks(next);
    onChange(list.map((r) => ({ ...r })), info);
    draw();
  };

  const numInput = (name, value, label) => {
    const l = el('label', 'rke-field');
    l.append(el('span', null, label));
    const i = el('input');
    i.type = 'number';
    i.name = name;
    i.min = String(RACK_LIMITS.minDim);
    i.max = String(RACK_LIMITS.maxDim);
    i.step = '1';
    i.required = true;
    i.inputMode = 'numeric';
    i.value = String(value);
    l.append(i);
    return l;
  };
  const textInput = (name, value, label) => {
    const l = el('label', 'rke-field rke-name');
    l.append(el('span', null, label));
    const i = el('input');
    i.type = 'text';
    i.name = name;
    i.maxLength = RACK_LIMITS.name;
    i.required = true;
    i.value = value;
    i.autocomplete = 'off';
    l.append(i);
    return l;
  };
  const kindSelect = (value) => {
    const l = el('label', 'rke-field rke-kind');
    l.append(el('span', null, 'Kind'));
    const s = el('select');
    s.name = 'kind';
    for (const k of RACK_KINDS) {
      const o = el('option', null, KIND_LABELS[k]);
      o.value = k;
      if (k === value) o.selected = true;
      s.append(o);
    }
    l.append(s);
    return l;
  };
  const btn = (text, cls, attrs = {}) => {
    const b = el('button', `btn btn-sm ${cls || ''}`.trim(), text);
    b.type = attrs.type || 'button';
    for (const [k, v] of Object.entries(attrs)) if (k !== 'type') b.setAttribute(k, v);
    return b;
  };
  const say = (text, isError = false) => { message = text; messageIsError = isError; };
  // "Ridge Monte Bello 2014 at B2, B3; Krug Grande Cuvée NV at A1; and 2 more wines"
  const bottleList = (items, max = 3) => {
    const byWine = new Map();
    for (const b of items) {
      if (!byWine.has(b.wine)) byWine.set(b.wine, []);
      byWine.get(b.wine).push(slotName(b.rack, b.slot.row, b.slot.col));
    }
    const groups = [...byWine];
    const names = groups.slice(0, max).map(([w, at]) => `${wineName(w)} at ${at.join(', ')}`);
    const more = groups.length - max;
    return names.join('; ') + (more > 0 ? `; and ${more} more wine${more === 1 ? '' : 's'}` : '');
  };

  // Selector for the focused control, so a redraw (ours or an outside update())
  // puts focus back where it was.
  function focusedSelector() {
    const a = document.activeElement;
    if (!a || !container.contains(a)) return null;
    const form = a.closest('form');
    const scope = form?.dataset.id ? `[data-id="${form.dataset.id}"]` : form?.classList.contains('rke-add') ? '.rke-add' : '';
    const attr = a.name ? `[name="${a.name}"]` : a.type === 'submit' ? '[type="submit"]'
      : ['data-delete', 'data-confirm-delete', 'data-cancel-delete'].map((k) => (a.hasAttribute(k) ? `[${k}]` : '')).join('');
    return scope && attr ? `${scope} ${attr}` : null;
  }

  function draw() {
    if (!focusAfter) focusAfter = focusedSelector();
    const occ = occupancy(list, wines);
    const root = el('div', 'rke');
    const status = el('p', `rke-status${messageIsError ? ' is-error' : ''}`, message);
    status.setAttribute('role', messageIsError ? 'alert' : 'status');

    const ul = el('ul', 'rke-list');
    list.forEach((rack) => {
      const li = el('li', 'rke-item');
      const f = el('form', 'rke-form');
      f.dataset.id = rack.id;
      f.setAttribute('aria-label', `Edit ${rack.name}`);
      const stats = rackStats(rack, occ);
      const v = { ...rack, ...drafts.get(rack.id) };
      f.append(
        textInput('name', v.name, 'Name'), kindSelect(v.kind),
        numInput('rows', v.rows, 'Rows'), numInput('cols', v.cols, 'Columns'),
      );
      const info = el('span', 'rke-info', `${stats.used} of ${stats.capacity} filled`);
      const actions = el('div', 'rke-actions');
      const save = btn('Save', '', { type: 'submit' });
      if (pendingDelete === rack.id) {
        const sure = btn(stats.used ? `Delete and unplace ${stats.used}` : 'Confirm delete', 'btn-danger', { 'data-confirm-delete': '' });
        const keep = btn('Keep', '', { 'data-cancel-delete': '' });
        sure.addEventListener('click', () => {
          pendingDelete = null;
          drafts.delete(rack.id);
          say(`Deleted ${rack.name}.${stats.used ? ` ${stats.used} bottle${stats.used === 1 ? '' : 's'} no longer placed.` : ''}`);
          focusAfter = '[data-add-name]';
          commit(list.filter((r) => r.id !== rack.id), { action: 'delete', rack, displaced: stats.used });
        });
        keep.addEventListener('click', () => { pendingDelete = null; say(''); focusAfter = `[data-id="${rack.id}"] [data-delete]`; draw(); });
        actions.append(save, sure, keep);
      } else {
        const del = btn('Delete', 'btn-ghost btn-danger', { 'data-delete': '', 'aria-label': `Delete ${rack.name}` });
        del.addEventListener('click', () => {
          pendingDelete = rack.id;
          focusAfter = `[data-id="${rack.id}"] [data-confirm-delete]`;
          say(stats.used ? `${rack.name} holds ${stats.used} bottle${stats.used === 1 ? '' : 's'}. They stay in your cellar but lose their place.` : '');
          draw();
        });
        actions.append(save, del);
      }
      f.append(info, actions);
      f.addEventListener('submit', (e) => {
        e.preventDefault();
        const rows = cleanDim(f.elements.rows.value);
        const cols = cleanDim(f.elements.cols.value);
        const name = cleanName(f.elements.name.value);
        if (!name || rows == null || cols == null) { say('Give the unit a name and a size from 1 to 60.', true); draw(); return; }
        const blockers = resizeBlockers(rack, rows, cols, occ).map((b) => ({ ...b, rack }));
        if (blockers.length) {
          drafts.set(rack.id, { name: f.elements.name.value, kind: f.elements.kind.value, rows, cols });
          say(`Can’t make ${rack.name} ${rows} × ${cols}: ${blockers.length} bottle${blockers.length === 1 ? ' is' : 's are'} in the way (${bottleList(blockers)}). Move or open them first.`, true);
          focusAfter = `[data-id="${rack.id}"] [name="rows"]`;
          draw();
          return;
        }
        drafts.delete(rack.id);
        const next = list.map((r) => (r.id === rack.id ? { ...r, name, kind: f.elements.kind.value, rows, cols } : r));
        say(`Saved ${name}.`);
        focusAfter = `[data-id="${rack.id}"] [type="submit"]`;
        commit(next, { action: 'update', rack: next.find((r) => r.id === rack.id) });
      });
      li.append(f);
      ul.append(li);
    });
    if (!list.length) ul.append(el('li', 'rke-empty', 'No storage units yet. Add your first rack or fridge below.'));

    const add = el('form', 'rke-form rke-add');
    add.setAttribute('aria-labelledby', `${uidBase}-add`);
    const h = el('h3', 'rke-add-title', 'Add a unit');
    h.id = `${uidBase}-add`;
    const nameField = textInput('name', '', 'Name');
    nameField.querySelector('input').placeholder = 'e.g. Basement rack A';
    nameField.querySelector('input').setAttribute('data-add-name', '');
    add.append(h, nameField, kindSelect('rack'), numInput('rows', 6, 'Rows'), numInput('cols', 8, 'Columns'));
    const addActions = el('div', 'rke-actions');
    addActions.append(btn('Add unit', 'btn-primary', { type: 'submit' }));
    add.append(addActions);
    add.addEventListener('submit', (e) => {
      e.preventDefault();
      const rack = sanitizeRack({
        name: add.elements.name.value, kind: add.elements.kind.value, rows: add.elements.rows.value, cols: add.elements.cols.value,
      }, { seen: new Set(list.map((r) => r.id)) });
      if (!rack || !cleanName(add.elements.name.value)) { say('Give the unit a name and a size from 1 to 60.', true); draw(); return; }
      if (list.length >= RACK_LIMITS.units) { say(`You can have up to ${RACK_LIMITS.units} units.`, true); draw(); return; }
      say(`Added ${rack.name} (${rack.rows} × ${rack.cols}).`);
      focusAfter = '[data-add-name]';
      commit([...list, rack], { action: 'add', rack });
    });

    root.append(ul, add, status);
    container.replaceChildren(root);
    if (focusAfter) {
      container.querySelector(focusAfter)?.focus();
      focusAfter = null;
    }
  }

  draw();
  return {
    update(nextRacks, nextWines = wines) {
      list = sanitizeRacks(nextRacks);
      wines = nextWines || [];
      draw();
    },
  };
}
