// Cellar value over time, and cellar statistics.
// Pure functions only (no DOM), so they run under Node for tests.
//
// The app never stored past snapshots, so the history is reconstructed from
// data it already has (see reconstructSeries), and refined going forward by
// one explicit snapshot a month (takeSnapshot / upsertSnapshot), which the
// integrator stores in the settings key 'valueSnapshots'. Explicit snapshots
// win over reconstructed points (mergeSnapshots).
import { WINE_TYPES, normalizeType, parseVintage, parseLocalDate } from './windows.js';

export const SNAPSHOTS_KEY = 'valueSnapshots';
export const MAX_SNAPSHOTS = 240; // 20 years of monthly points

// ---------- Lenient numbers ----------

/** Money/number from anything: 45, "45", "$1,200.50", "12,50 €" → number ≥ 0; junk/NaN/negative → 0. */
export function num(v) {
  let n;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string') {
    let s = v.replace(/[^\d.,-]/g, '');
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    else if (/^-?\d+,\d{1,2}$/.test(s)) s = s.replace(',', '.');
    n = s === '' ? NaN : Number(s);
  } else n = NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
}
/** Whole bottles in stock (same rule as windows.bottleCount). */
const qtyOf = (w) => {
  const n = Math.floor(Number(w && w.quantity));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/** Bottles in a history entry: missing → 1, junk/≤0 → 0. */
const entryQty = (c) => {
  const n = Math.floor(Number(c.qty ?? 1));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
/** Per-bottle value, as the dashboard counts it: market value, else purchase price. */
export const unitValue = (w) => num(w && w.value) || num(w && w.purchasePrice);
const round2 = (n) => Math.round(n * 100) / 100;

// ---------- Dates ----------

const pad = (n) => String(n).padStart(2, '0');
export const monthKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const localDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** Last instant of the month containing `d`. */
const monthEnd = (y, m) => new Date(y, m + 1, 0, 23, 59, 59, 999);

/** When a wine entered the cellar: purchaseDate, else createdAt, else null (unknown). */
export function acquiredDate(w) {
  for (const v of [w && w.purchaseDate, w && w.createdAt]) {
    const d = parseLocalDate(v);
    if (d) return d;
  }
  return null;
}

// ---------- Reconstructed series ----------

/**
 * Approximate month-end cellar size and value for the last `months` months
 * (oldest first, ending with the current month).
 *
 * For each wine, bottles in the cellar at the end of month M are
 *   current quantity + bottles consumed after M − bottles bought after M,
 * where every bottle of a wine is taken to have been bought on its
 * purchaseDate (falling back to createdAt; a wine with neither counts as
 * always having been there). So a wine acquired after M contributes nothing.
 *
 * Approximations, by design:
 * - Prices are today's: each bottle is valued at the wine's current `value`
 *   (or `purchasePrice` if it has none) at every point, so the line shows how
 *   your holdings changed, not how the market moved. Explicit monthly
 *   snapshots (takeSnapshot) capture real changes from now on.
 * - A wine bought in several lots over time is treated as one purchase.
 * - Bottles removed without a history entry (quantity edited down) are
 *   invisible: they look as if they were never there.
 * - History entries for wines that no longer exist ("orphans") count as one
 *   bottle each (× qty) in the cellar before their date, valued (and
 *   invested) at the entry's recorded price. Pass `includeOrphans: false` to
 *   leave them out.
 *
 * @returns {Array<{month:string, bottles:number, value:number, invested:number, source:'estimate'}>}
 */
export function reconstructSeries(wines, consumed, { months = 24, today = new Date(), includeOrphans = true } = {}) {
  const n = Math.max(1, Math.min(600, Math.floor(Number(months)) || 24));
  const list = (Array.isArray(wines) ? wines : []).filter((w) => w && typeof w === 'object');
  const hist = (Array.isArray(consumed) ? consumed : []).filter((c) => c && typeof c === 'object');

  // Consumption per wine as [date, qty] pairs; orphans kept separately.
  const ids = new Set(list.map((w) => w.id).filter((id) => id != null));
  const outByWine = new Map();
  const orphans = [];
  for (const c of hist) {
    const d = parseLocalDate(typeof c.date === 'string' ? c.date.slice(0, 10) : c.date);
    const q = entryQty(c);
    if (!d || !q) continue;
    if (c.wineId != null && ids.has(c.wineId)) {
      if (!outByWine.has(c.wineId)) outByWine.set(c.wineId, []);
      outByWine.get(c.wineId).push([d, q]);
    } else if (includeOrphans) {
      orphans.push({ d, q, price: num(c.price), paid: num(c.paid) || num(c.price) });
    }
  }
  const wineRows = list.map((w) => ({
    qty: qtyOf(w),
    acquired: acquiredDate(w),
    unit: unitValue(w),
    cost: num(w.purchasePrice),
    out: outByWine.get(w.id) || [],
  }));

  const series = [];
  for (let i = n - 1; i >= 0; i--) {
    const first = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const end = monthEnd(first.getFullYear(), first.getMonth());
    let bottles = 0;
    let value = 0;
    let invested = 0;
    for (const r of wineRows) {
      if (r.acquired && r.acquired > end) continue;
      let b = r.qty;
      for (const [d, q] of r.out) if (d > end) b += q;
      if (!b) continue;
      bottles += b;
      value += b * r.unit;
      invested += b * r.cost;
    }
    for (const o of orphans) {
      if (o.d <= end) continue;
      bottles += o.q;
      value += o.q * o.price;
      invested += o.q * o.paid;
    }
    series.push({ month: monthKey(first), bottles, value: round2(value), invested: round2(invested), source: 'estimate' });
  }
  return series;
}

// ---------- Explicit snapshots ----------

/**
 * Snapshot of the cellar as it is now. `state` is `{ wines }` (the app state).
 * @returns {{month:string, date:string, bottles:number, wines:number, value:number, invested:number}}
 */
export function takeSnapshot(state, today = new Date()) {
  const wines = (state && Array.isArray(state.wines) ? state.wines : []).filter((w) => w && qtyOf(w));
  let bottles = 0;
  let value = 0;
  let invested = 0;
  for (const w of wines) {
    const q = qtyOf(w);
    bottles += q;
    value += q * unitValue(w);
    invested += q * num(w.purchasePrice);
  }
  return { month: monthKey(today), date: localDay(today), bottles, wines: wines.length, value: round2(value), invested: round2(invested) };
}

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** One snapshot from untrusted input (a backup, old settings) → clean object or null. */
export function cleanSnapshot(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return null;
  const month = typeof s.month === 'string' && MONTH_RE.test(s.month) ? s.month : null;
  if (!month) return null;
  const y = Number(month.slice(0, 4));
  if (y < 1970 || y > 2200) return null;
  const count = (v) => {
    const k = Math.floor(Number(v));
    return Number.isFinite(k) && k >= 0 && k <= 1e7 ? k : 0;
  };
  const money = (v) => Math.min(1e12, round2(num(v)));
  return {
    month,
    date: typeof s.date === 'string' && DAY_RE.test(s.date) && s.date.startsWith(month) ? s.date : `${month}-01`,
    bottles: count(s.bottles),
    wines: count(s.wines),
    value: money(s.value),
    invested: money(s.invested),
  };
}

/**
 * Clean a stored or imported snapshot list: drops junk, keeps one per month
 * (the latest by date), sorts oldest first, keeps the newest `max`.
 * Use it on whatever db.getSetting('valueSnapshots') returns and on backups.
 */
export function sanitizeSnapshots(list, { max = MAX_SNAPSHOTS } = {}) {
  if (!Array.isArray(list)) return [];
  const byMonth = new Map();
  for (const raw of list.slice(0, 10000)) {
    const s = cleanSnapshot(raw);
    if (!s) continue;
    const prev = byMonth.get(s.month);
    if (!prev || s.date >= prev.date) byMonth.set(s.month, s);
  }
  return [...byMonth.values()].sort((a, b) => (a.month < b.month ? -1 : 1)).slice(-Math.max(1, max));
}

/**
 * Add (or replace) a snapshot in a stored list. One per month: a newer
 * snapshot for the same month replaces the old one, so the stored point
 * tracks the month's latest (≈ month-end) figure.
 * @returns {object[]} a new, clean, sorted list
 */
export function upsertSnapshot(list, snap, opts = {}) {
  return sanitizeSnapshots([...(Array.isArray(list) ? list : []), snap], opts);
}

/**
 * Overlay explicit snapshots on a (reconstructed) series: a snapshot replaces
 * the point for its month, marked `source: 'snapshot'`. Snapshots for months
 * outside the series are ignored, so the series keeps its length.
 */
export function mergeSnapshots(series, snapshots) {
  const snaps = new Map(sanitizeSnapshots(snapshots).map((s) => [s.month, s]));
  return (Array.isArray(series) ? series : []).map((p) => {
    const s = p && snaps.get(p.month);
    return s
      ? { month: p.month, bottles: s.bottles, value: s.value, invested: s.invested, source: 'snapshot' }
      : { ...p, source: p.source || 'estimate' };
  });
}

/** Convenience: reconstructed series with the stored snapshots applied. */
export function valueSeries(wines, consumed, snapshots, opts = {}) {
  return mergeSnapshots(reconstructSeries(wines, consumed, opts), snapshots);
}

// ---------- Statistics ----------

const cleanStr = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const typeOf = (t) => normalizeType(typeof t === 'string' ? t : '') || 'Red';

/** Group bottles by a key; case-insensitive, labelled with the first spelling seen. */
function groupBy(rows, keyFn) {
  const map = new Map();
  for (const r of rows) {
    const label = keyFn(r.w);
    const k = label.toLowerCase();
    const g = map.get(k) || { key: label, bottles: 0, value: 0, wines: 0 };
    g.bottles += r.qty;
    g.value += r.qty * r.unit;
    g.wines++;
    map.set(k, g);
  }
  return [...map.values()].map((g) => ({ ...g, value: round2(g.value) }));
}

const wineTitle = (w) => [cleanStr(w.producer), cleanStr(w.name)].filter(Boolean).join(' ') || 'Untitled wine';

/**
 * Cellar statistics. Robust to missing, NaN and string numbers.
 * - totalValue: bottles in the cellar × value (or purchase price).
 * - invested: bottles × purchase price (bottles without a price add nothing).
 * - gain / gainPct: only over bottles with a known purchase price, so a bottle
 *   of unknown cost never shows up as pure profit. gainPct is null when
 *   nothing has a price.
 * - avgBottleValue: over bottles that have any value (null if none).
 * - mostValuable: top 5 wines by per-bottle value.
 * - consumedThisYear: bottles that left the cellar this calendar year (any
 *   reason), valued at the entry's recorded price, else the wine's value.
 * - byType / byCountry: sorted by value, then bottles. byVintageDecade:
 *   chronological, 'NV' last.
 * - avgRatingByType: from rated history entries, in WINE_TYPES order.
 */
export function stats(wines, consumed, today = new Date()) {
  const list = (Array.isArray(wines) ? wines : []).filter((w) => w && typeof w === 'object');
  const hist = (Array.isArray(consumed) ? consumed : []).filter((c) => c && typeof c === 'object');
  const rows = list.map((w) => ({ w, qty: qtyOf(w), unit: unitValue(w), cost: num(w.purchasePrice) })).filter((r) => r.qty);

  let bottles = 0;
  let totalValue = 0;
  let invested = 0;
  let costedValue = 0;
  let pricedBottles = 0;
  let valuedBottles = 0;
  for (const r of rows) {
    bottles += r.qty;
    totalValue += r.qty * r.unit;
    if (r.unit) valuedBottles += r.qty;
    if (r.cost) {
      pricedBottles += r.qty;
      invested += r.qty * r.cost;
      costedValue += r.qty * r.unit;
    }
  }
  const gain = costedValue - invested;

  const mostValuable = rows.filter((r) => r.unit > 0)
    .sort((a, b) => b.unit - a.unit || b.qty * b.unit - a.qty * a.unit || wineTitle(a.w).localeCompare(wineTitle(b.w)))
    .slice(0, 5)
    .map((r) => {
      const v = parseVintage(r.w.vintage, today);
      return { id: r.w.id, label: `${wineTitle(r.w)} ${v == null ? 'NV' : v}`, vintage: v, type: typeOf(r.w.type), quantity: r.qty, unitValue: round2(r.unit), totalValue: round2(r.qty * r.unit) };
    });

  const byId = new Map(list.map((w) => [w.id, w]));
  const year = today.getFullYear();
  const consumedThisYear = { bottles: 0, value: 0 };
  const ratings = new Map();
  for (const c of hist) {
    const q = entryQty(c);
    const d = parseLocalDate(typeof c.date === 'string' ? c.date.slice(0, 10) : c.date);
    const wine = c.wineId != null ? byId.get(c.wineId) : undefined;
    if (q && d && d.getFullYear() === year) {
      consumedThisYear.bottles += q;
      consumedThisYear.value += q * (num(c.price) || unitValue(wine));
    }
    const rating = Number(c.rating);
    if (Number.isFinite(rating) && rating >= 1 && rating <= 5) {
      const t = typeOf(c.type || (wine && wine.type));
      const r = ratings.get(t) || { sum: 0, count: 0 };
      r.sum += rating;
      r.count++;
      ratings.set(t, r);
    }
  }
  consumedThisYear.value = round2(consumedThisYear.value);

  const byValue = (a, b) => b.value - a.value || b.bottles - a.bottles || a.key.localeCompare(b.key);
  const byType = groupBy(rows, (w) => typeOf(w.type)).sort(byValue);
  const byCountry = groupBy(rows, (w) => cleanStr(w.country) || 'Unknown').sort(byValue);
  const byVintageDecade = groupBy(rows, (w) => {
    const v = parseVintage(w.vintage, today);
    return v == null ? 'NV' : `${Math.floor(v / 10) * 10}s`;
  }).sort((a, b) => (a.key === 'NV') - (b.key === 'NV') || a.key.localeCompare(b.key));

  const avgRatingByType = [...ratings.entries()]
    .map(([type, r]) => ({ key: type, avg: Math.round((r.sum / r.count) * 10) / 10, count: r.count }))
    .sort((a, b) => WINE_TYPES.indexOf(a.key) - WINE_TYPES.indexOf(b.key));

  return {
    bottles,
    wines: rows.length,
    totalValue: round2(totalValue),
    invested: round2(invested),
    gain: round2(gain),
    gainPct: invested > 0 ? Math.round((gain / invested) * 1000) / 10 : null,
    pricedBottles,
    valuedBottles,
    avgBottleValue: valuedBottles ? round2(totalValue / valuedBottles) : null,
    mostValuable,
    consumedThisYear,
    byType,
    byCountry,
    byVintageDecade,
    avgRatingByType,
  };
}
