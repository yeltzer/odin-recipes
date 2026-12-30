// Validation and clean-up for data that comes from outside the app: JSON
// backups, CSV imports, and (defensively) label-reader output.
// Pure functions, no DOM, so they run under Node for tests.
//
// What "clean" means here:
// - every known field has the expected type and a sane range;
// - strings are trimmed, length-capped and stripped of control characters;
// - `photo` is only ever a base64 data:image/ URL (never javascript:, http:, or
//   anything with quotes that could break out of an HTML attribute);
// - ids match a conservative pattern, so they are safe in data-* attributes
//   and CSS selectors; bad or duplicate ids are replaced;
// - unknown fields are dropped unless they are simple values (see EXTRA_KEY).
import { WINE_TYPES, MAX_BOTTLES } from './windows.js';
import { uid } from './db.js';
// Both import only windows.js, so there is no cycle.
import { sanitizeSlots, sanitizeRacks, repairSlots } from './racks.js';
import { sanitizeSnapshots } from './valuehistory.js';
import { cleanPriceHistory } from './pricehistory.js';

export const LIMITS = {
  text: 300, // producer, name, region, ...
  notes: 10000,
  photo: 4 * 1024 * 1024, // characters of data URL (~3 MB image)
  wines: 50000,
  consumed: 200000,
  extraKeys: 30,
};

export const CONSUMED_REASONS = ['drank', 'gifted', 'sold', 'spoiled'];
/** Where a wine's market price came from; absent means the person's own figure. */
export const VALUE_SOURCES = ['shops', 'web', 'claude', 'reference'];
// Where a stored drinking window came from (see windowProvenance in windows.js).
export const WINDOW_SOURCES = ['', 'manual', 'import', 'claude', 'web', 'reference'];
export const REF_CONFS = ['high', 'medium', 'low'];
const REF_ID = /^[a-z0-9-]+$/;
export const WINDOW_SOURCES_MAX = 10;

const ID_RE = /^[A-Za-z0-9_-][A-Za-z0-9_.:-]{0,99}$/;
const PHOTO_RE = /^data:image\/(?:jpeg|jpg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/;
// Unknown keys we still carry over (forward compatibility with newer versions
// of the app): plain identifiers, and never anything that touches prototypes.
const EXTRA_KEY = /^[A-Za-z][A-Za-z0-9_]{0,40}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
// C0/C1 control characters except tab and newline, plus bidi overrides that can
// disguise text (Trojan Source style).
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

export const isValidId = (v) => typeof v === 'string' && ID_RE.test(v);
export const isSafeImageDataUrl = (v) => typeof v === 'string' && v.length <= LIMITS.photo && PHOTO_RE.test(v);

/** String-ish value → trimmed, capped, control-free string ('' for anything else). */
export function cleanText(v, max = LIMITS.text, { multiline = false } = {}) {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return '';
  if (typeof v !== 'string') return '';
  let s = v.replace(/\r\n?/g, '\n').replace(CONTROL_RE, '');
  if (!multiline) s = s.replace(/[\n\t]+/g, ' ');
  s = s.trim();
  if (s.length > max) s = s.slice(0, max).trim();
  return s;
}

/** Number or numeric string → number within [min, max], else ''. */
export function cleanNumber(v, { min = -Infinity, max = Infinity, int = false } = {}) {
  if (v === '' || v == null || typeof v === 'boolean') return '';
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.trim()) : NaN;
  if (!Number.isFinite(n) || n < min || n > max) return '';
  return int ? Math.round(n) : n;
}

export const cleanYear = (v, min = 1800, max = 2200) => cleanNumber(v, { min, max, int: true });

const pad = (n) => String(n).padStart(2, '0');
function validYMD(y, m, d) {
  if (!(y >= 1800 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return ''; // 31 Feb etc.
  return `${y}-${pad(m)}-${pad(d)}`;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthIndex = (s) => {
  const k = s.toLowerCase().slice(0, 3);
  const de = { mär: 'mar', mai: 'may', okt: 'oct', dez: 'dec', déc: 'dec', fév: 'feb', avr: 'apr', juil: 'jul' };
  const i = MONTHS.indexOf(de[k] || de[s.toLowerCase().slice(0, 4)] || k);
  return i >= 0 ? i + 1 : 0;
};

/**
 * Normalise a date in any common format to YYYY-MM-DD ('' if unparseable).
 * Handles ISO (with or without time), Y/M/D, D.M.Y, M/D/Y (US) and D/M/Y,
 * "1 May 2023", "May 1, 2023", and Excel serial day numbers.
 * Ambiguous a/b/yyyy dates are read month-first unless `dayFirst` is set or
 * the first number can't be a month.
 */
export function normalizeDate(v, { dayFirst = false } = {}) {
  if (v == null || v === '') return '';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? '' : validYMD(v.getFullYear(), v.getMonth() + 1, v.getDate());
  if (typeof v === 'number') {
    // Excel serial date (days since 1899-12-30), plausible range 1955–2119.
    if (v > 20000 && v < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5);
      return validYMD(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    return '';
  }
  if (typeof v !== 'string') return '';
  const s = v.trim();
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/))) return validYMD(+m[1], +m[2], +m[3]);
  if ((m = s.match(/^(\d{1,2})([-/.])(\d{1,2})\2(\d{2}|\d{4})(?:$|\s)/))) {
    let [a, b, y] = [+m[1], +m[3], +m[4]];
    if (m[4].length === 2) y += y < 70 ? 2000 : 1900;
    // "." is the European separator; a first number above 12 can't be a month.
    const df = dayFirst || m[2] === '.' || a > 12;
    return df ? validYMD(y, b, a) : validYMD(y, a, b);
  }
  if ((m = s.match(/^(\d{1,2})\.?\s+([A-Za-zÀ-ÿ]{3,})\.?,?\s+(\d{4})$/))) return validYMD(+m[3], monthIndex(m[2]), +m[1]);
  if ((m = s.match(/^([A-Za-zÀ-ÿ]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/))) return validYMD(+m[3], monthIndex(m[1]), +m[2]);
  if ((m = s.match(/^([A-Za-zÀ-ÿ]{3,})\.?\s+(\d{4})$/))) return validYMD(+m[2], monthIndex(m[1]), 1);
  if (/^\d{5}(\.\d+)?$/.test(s)) return normalizeDate(Number(s));
  return '';
}

/** ISO timestamp or '' (for createdAt / updatedAt). */
export function cleanTimestamp(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  if (typeof v === 'string' && (v.length > 40 || !/^\d{4}-\d{2}-\d{2}/.test(v))) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  return y >= 1970 && y <= 2200 ? d.toISOString() : '';
}

/**
 * Map free-text colour/category/type descriptions to one of WINE_TYPES.
 * Accepts several strings (e.g. CellarTracker Type + Color + Category) and
 * applies style before colour, so "White" + "Sparkling" is Sparkling and
 * "Red - Fortified" is Fortified. Returns '' if nothing matches.
 */
export function classifyType(...parts) {
  const t = parts.filter((p) => typeof p === 'string' && p.trim()).join(' ').toLowerCase();
  if (!t) return '';
  const exact = WINE_TYPES.find((x) => x.toLowerCase() === t.trim());
  if (exact) return exact;
  const rules = [
    [/spark|champagne|cr[ée]mant|bubbl|cava|prosecco|franciacorta|frizzante|spumante|\bsekt\b|p[ée]tillant|mousseux|\bfizz/, 'Sparkling'],
    [/fortif|\bport\b|\bporto\b|sherry|madeira|marsala|\bjerez\b|vin doux|\bvdn\b/, 'Fortified'],
    [/dessert|sweet|\bdoux\b|ice ?wine|eiswein|late harvest|sauternes|tokaj|liquoreux/, 'Dessert'],
    [/orange|amber|skin[- ]contact|\bramato\b/, 'Orange'],
    [/ros[ée]|rosado|rosato|blush|\bpink\b/, 'Rosé'],
    [/white|blanc|bianco|blanco|wei(ß|ss)|\bbranco\b/, 'White'],
    [/\bred\b|rouge|rosso|tinto|\brot\b|\bred wine/, 'Red'],
  ];
  return (rules.find(([re]) => re.test(t)) || [null, ''])[1];
}

const cleanTypeValue = (v) => (typeof v === 'string' ? classifyType(v) : '');

function cleanExtras(src, out, known) {
  let n = 0;
  for (const [k, v] of Object.entries(src)) {
    if (known.has(k) || FORBIDDEN_KEYS.has(k) || !EXTRA_KEY.test(k) || n >= LIMITS.extraKeys) continue;
    let val;
    if (typeof v === 'boolean') val = v;
    else if (typeof v === 'number') val = Number.isFinite(v) ? v : undefined;
    else if (typeof v === 'string') val = cleanText(v, LIMITS.text);
    else if (Array.isArray(v) && v.length <= 50 && v.every((x) => typeof x === 'string')) val = v.map((x) => cleanText(x, 100)).filter(Boolean);
    if (val !== undefined) { out[k] = val; n++; }
  }
}

const WINE_TEXT = ['producer', 'name', 'varietal', 'appellation', 'region', 'country', 'location', 'bin'];
const WINE_KNOWN = new Set([...WINE_TEXT, 'id', 'vintage', 'type', 'sizeMl', 'quantity', 'purchaseDate', 'purchasePrice',
  'value', 'drinkFrom', 'drinkBy', 'peak', 'score', 'notes', 'photo', 'windowNote', 'windowSource', 'createdAt', 'updatedAt',
  'confidence', 'slots', 'windowImportedFrom', 'windowSources', 'windowCheckedAt',
  'valueSource', 'valueCheckedAt', 'valueTriedAt', 'valueCurrency', 'valueSources', 'valueSoldOut', 'valueVintages', 'valueUndated', 'valueBottle', 'valueAbroad', 'valueUnlistedAt', 'priceHistory',
  'refId', 'refConf', 'refFrom', 'refTo', 'refPeak', 'refNv', 'refLabel']);

/** http(s) URL of at most 500 characters, else ''. */
export function cleanHttpUrl(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  if (!s || s.length > 500 || /[\s\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/.test(s)) return '';
  try {
    const u = new URL(s);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.href.length <= 500 ? u.href : '';
  } catch {
    return '';
  }
}

/** Published-window sources: at most 10 { title, url, publisher }, http(s) URLs only. */
export function cleanWindowSources(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const s of v.slice(0, 50)) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    const url = cleanHttpUrl(s.url);
    if (!url) continue;
    out.push({ title: cleanText(s.title, 200), url, publisher: cleanText(s.publisher, 80) });
    if (out.length >= WINDOW_SOURCES_MAX) break;
  }
  return out;
}

/** Shops a market price came from: like window sources, each with its price. */
export function cleanValueSources(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const s of v.slice(0, 50)) {
    const [src] = cleanWindowSources([s]);
    if (!src) continue;
    const price = cleanNumber(s.price, { min: 0, max: 1e8 });
    out.push(price === '' ? src : { ...src, price });
    if (out.length >= WINDOW_SOURCES_MAX) break;
  }
  return out;
}

/**
 * Clean the data fields of a wine (no id/timestamps/photo). Used by CSV import.
 * Empty strings are kept for blank numeric fields, as the form does.
 */
export function cleanWineFields(src, { dateDayFirst = false } = {}) {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return null;
  const w = {};
  // Line breaks are kept (they survive a CSV round trip); other control characters go.
  for (const k of WINE_TEXT) if (src[k] != null) w[k] = cleanText(src[k], LIMITS.text, { multiline: true });
  if ('vintage' in src) w.vintage = cleanYear(src.vintage, 1800, 2100);
  if ('type' in src) w.type = cleanTypeValue(src.type) || 'Red';
  if ('sizeMl' in src) w.sizeMl = cleanNumber(src.sizeMl, { min: 50, max: 30000, int: true });
  if ('quantity' in src) {
    // Clamped to 0..MAX_BOTTLES (a typo like 1e9 becomes the cap, not 1).
    const q = cleanNumber(src.quantity, { int: true });
    w.quantity = q === '' ? 1 : Math.min(MAX_BOTTLES, Math.max(0, q));
  }
  if ('purchaseDate' in src) w.purchaseDate = normalizeDate(src.purchaseDate, { dayFirst: dateDayFirst });
  for (const k of ['purchasePrice', 'value']) if (k in src) w[k] = cleanNumber(src[k], { min: 0, max: 1e8 });
  for (const k of ['drinkFrom', 'drinkBy', 'peak']) if (k in src) w[k] = cleanYear(src[k], 1800, 2300);
  if (w.drinkFrom !== '' && w.drinkBy !== '' && w.drinkFrom != null && w.drinkBy != null && w.drinkBy < w.drinkFrom) {
    [w.drinkFrom, w.drinkBy] = [w.drinkBy, w.drinkFrom];
  }
  if ('score' in src) w.score = cleanNumber(src.score, { min: 0, max: 100 });
  if ('notes' in src) w.notes = cleanText(src.notes, LIMITS.notes, { multiline: true });
  if ('windowNote' in src) w.windowNote = cleanText(src.windowNote, 1000);
  if ('windowSource' in src) w.windowSource = WINDOW_SOURCES.includes(src.windowSource) ? src.windowSource : '';
  if ('windowImportedFrom' in src) w.windowImportedFrom = cleanText(src.windowImportedFrom, 40);
  if ('windowSources' in src) w.windowSources = cleanWindowSources(src.windowSources);
  // Reference-table match (js/winedb.js): entry id, its confidence and the window cached at match time.
  if ('refId' in src) w.refId = typeof src.refId === 'string' && src.refId.length <= 90 && REF_ID.test(src.refId) ? src.refId : '';
  if ('refConf' in src) w.refConf = REF_CONFS.includes(src.refConf) ? src.refConf : '';
  for (const k of ['refFrom', 'refTo', 'refPeak']) if (k in src) w[k] = cleanYear(src[k], 1800, 2300);
  if ('refNv' in src) w.refNv = src.refNv === true;
  if ('refLabel' in src) w.refLabel = cleanText(src.refLabel, 200);
  if (w.refId === '') for (const k of ['refConf', 'refFrom', 'refTo', 'refPeak', 'refNv', 'refLabel']) delete w[k];
  // Where `value` came from (js/pricelookup.js). Only one of these may be updated automatically,
  // so anything unknown counts as the person's own figure.
  delete w.valueUnlistedAt;
  const unlisted = normalizeDate(typeof src.valueUnlistedAt === 'string' ? src.valueUnlistedAt.slice(0, 10) : '');
  if (unlisted && !(Number(w.value) > 0)) w.valueUnlistedAt = unlisted; // no shop lists it: only then may an estimate be shown
  if (VALUE_SOURCES.includes(src.valueSource) && Number(w.value) > 0) {
    w.valueSource = src.valueSource;
    if (src.valueSource === 'web' || src.valueSource === 'shops') {
      if (src.valueSoldOut === true) w.valueSoldOut = true;
      if (src.valueUndated === true) w.valueUndated = true;
      if ([500, 1000, 1500, 3000, 4000, 5000].includes(src.valueBottle)) w.valueBottle = src.valueBottle;
      if (src.valueAbroad === true) w.valueAbroad = true;
      if (Array.isArray(src.valueVintages)) {
        const ys = src.valueVintages.filter((y) => Number.isInteger(y) && y >= 1900 && y <= 2100).slice(0, 10);
        if (ys.length) w.valueVintages = ys;
      }
      if (/^[A-Z]{3}$/.test(src.valueCurrency)) w.valueCurrency = src.valueCurrency;
      const at = normalizeDate(typeof src.valueCheckedAt === 'string' ? src.valueCheckedAt.slice(0, 10) : '');
      if (at) w.valueCheckedAt = at;
      const list = cleanValueSources(src.valueSources);
      if (list.length) w.valueSources = list;
    }
  }
  const prices = cleanPriceHistory(src.priceHistory); // earlier prices (js/pricehistory.js), kept when there is none now
  if (prices.length) w.priceHistory = prices;
  const tried = normalizeDate(typeof src.valueTriedAt === 'string' ? src.valueTriedAt.slice(0, 10) : '');
  if (tried) w.valueTriedAt = tried;
  if ('windowCheckedAt' in src) w.windowCheckedAt = normalizeDate(typeof src.windowCheckedAt === 'string' ? src.windowCheckedAt.slice(0, 10) : src.windowCheckedAt);
  return w;
}

/**
 * Validate a wine record from a backup (or any untrusted source).
 * Returns a clean object safe to store and render, or null if it isn't a wine.
 * Options: `now` (ISO string for missing timestamps), `idMap` (Map; filled with
 * oldId → newId when an id had to be replaced), `seen` (Set of ids already used).
 */
export function sanitizeWine(src, { now = new Date().toISOString(), idMap, seen } = {}) {
  const w = cleanWineFields(src);
  if (!w) return null;
  if (!w.producer && !w.name) return null;
  const rawId = typeof src.id === 'number' && Number.isFinite(src.id) ? String(src.id) : src.id;
  let id = isValidId(rawId) ? rawId : '';
  if (!id || seen?.has(id)) {
    const fresh = uid();
    // Remap history only for ids that were malformed. For a duplicate id the
    // history belongs to the first wine that used it, so leave it pointing there.
    if (!id && typeof rawId === 'string' && rawId && idMap && !idMap.has(rawId)) idMap.set(rawId, fresh);
    id = fresh;
  }
  seen?.add(id);
  w.id = id;
  if (w.type == null || w.type === '') w.type = 'Red';
  if (w.quantity == null) w.quantity = 1;
  if (w.sizeMl == null || w.sizeMl === '') w.sizeMl = 750;
  w.photo = isSafeImageDataUrl(src.photo) ? src.photo : null;
  w.createdAt = cleanTimestamp(src.createdAt) || now;
  w.updatedAt = cleanTimestamp(src.updatedAt) || w.createdAt;
  // Storage-map positions: structure only here (safe ids, integer coordinates,
  // no duplicates, at most one per bottle). Whether the units exist is checked
  // against the racks by repairSlots.
  if (Array.isArray(src.slots)) {
    const slots = sanitizeSlots(src.slots, { quantity: w.quantity });
    if (slots.length) w.slots = slots;
  }
  cleanExtras(src, w, WINE_KNOWN);
  return w;
}

const CONSUMED_KNOWN = new Set(['id', 'wineId', 'date', 'qty', 'reason', 'rating', 'notes', 'occasion', 'wineLabel', 'type', 'price', 'paid', 'slots', 'received', 'loggedAt', 'noAsk', 'sizeMl']);

/** Validate a history (consumed) entry. Returns a clean object or null. */
export function sanitizeConsumed(src, { idMap, seen } = {}) {
  if (!src || typeof src !== 'object' || Array.isArray(src)) return null;
  const date = normalizeDate(typeof src.date === 'string' ? src.date.slice(0, 10) : src.date);
  if (!date) return null;
  let id = isValidId(src.id) && !seen?.has(src.id) ? src.id : uid();
  seen?.add(id);
  const rawWineId = typeof src.wineId === 'number' && Number.isFinite(src.wineId) ? String(src.wineId) : src.wineId;
  let wineId = typeof rawWineId === 'string' ? (idMap?.get(rawWineId) || rawWineId) : '';
  if (!isValidId(wineId)) wineId = '';
  const rating = cleanNumber(src.rating, { min: 1, max: 5, int: true });
  const price = cleanNumber(src.price, { min: 0, max: 1e8 });
  const c = {
    id,
    wineId,
    date,
    qty: Math.max(1, cleanNumber(src.qty, { min: 1, max: 100000, int: true }) || 1),
    reason: CONSUMED_REASONS.includes(src.reason) ? src.reason : 'drank',
    rating: rating === '' ? null : rating,
    notes: cleanText(src.notes, LIMITS.notes, { multiline: true }),
    occasion: cleanText(src.occasion),
    wineLabel: cleanText(src.wineLabel),
    type: cleanTypeValue(src.type) || '',
    price: price === '' ? null : price,
  };
  const paid = cleanNumber(src.paid, { min: 0, max: 1e8 });
  if (paid !== '') c.paid = paid;
  // What the whole entry sold for; when it was logged; "How was it?" turned away.
  const received = c.reason === 'sold' ? cleanNumber(src.received, { min: 0, max: 1e8 }) : '';
  if (received !== '') c.received = received;
  const loggedAt = cleanTimestamp(src.loggedAt);
  if (loggedAt) c.loggedAt = loggedAt;
  if (src.noAsk === true) c.noAsk = true;
  // The bottle size when it was logged; older entries have none.
  const size = cleanNumber(src.sizeMl, { min: 50, max: 30000, int: true });
  if (size !== '') c.sizeMl = size;
  // Slots the opened bottles left free, so Undo / "Return to cellar" can put them back.
  if (Array.isArray(src.slots)) {
    const slots = sanitizeSlots(src.slots, { quantity: c.qty });
    if (slots.length) c.slots = slots;
  }
  cleanExtras(src, c, CONSUMED_KNOWN);
  return c;
}

/**
 * Validate a whole JSON backup. Accepts a Cellarbook backup object
 * ({ wines, consumed, racks?, valueSnapshots? }) or a bare array of wines.
 * Throws an Error with a user-facing message if it isn't a backup at all.
 *
 * `racks` is the clean list of storage units, or null when the backup has none
 * (an older backup): the caller then keeps its current units. Wine slots are
 * checked against `racks`, or against the `currentRacks` option when the backup
 * has none, so no slot points at a missing unit, falls outside one, or is
 * claimed by two bottles.
 * @returns {{wines: object[], consumed: object[], racks: object[]|null, valueSnapshots: object[],
 *   skipped: {wines: number, consumed: number}}}
 */
export function sanitizeBackup(data, { now = new Date().toISOString(), currentRacks = [] } = {}) {
  const src = Array.isArray(data) ? { wines: data, consumed: [] } : data;
  if (!src || typeof src !== 'object' || !Array.isArray(src.wines)) throw new Error('Not a Cellarbook backup');
  if (src.consumed != null && !Array.isArray(src.consumed)) throw new Error('Backup history is malformed');
  if (src.racks != null && !Array.isArray(src.racks)) throw new Error('Backup storage units are malformed');
  if (src.valueSnapshots != null && !Array.isArray(src.valueSnapshots)) throw new Error('Backup value history is malformed');
  if (src.wines.length > LIMITS.wines) throw new Error(`Backup has too many wines (${src.wines.length})`);
  const consumedIn = src.consumed || [];
  if (consumedIn.length > LIMITS.consumed) throw new Error(`Backup has too many history entries (${consumedIn.length})`);
  const idMap = new Map();
  const seenW = new Set();
  const wines = src.wines.map((w) => sanitizeWine(w, { now, idMap, seen: seenW })).filter(Boolean);
  const seenC = new Set();
  const consumed = consumedIn.map((c) => sanitizeConsumed(c, { idMap, seen: seenC })).filter(Boolean);
  const racks = Array.isArray(src.racks) ? sanitizeRacks(src.racks) : null;
  const fixed = new Map(repairSlots(racks ?? sanitizeRacks(currentRacks), wines).map((w) => [w.id, w]));
  const repaired = wines.map((w) => {
    const f = fixed.get(w.id);
    if (!f) return w;
    if (!f.slots.length) delete f.slots;
    return f;
  });
  return {
    wines: repaired,
    consumed,
    racks,
    valueSnapshots: sanitizeSnapshots(src.valueSnapshots),
    skipped: { wines: src.wines.length - wines.length, consumed: consumedIn.length - consumed.length },
  };
}
