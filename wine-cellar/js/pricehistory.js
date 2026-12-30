// What a wine's market price has been, kept on the wine as `priceHistory`: one short text per
// price, oldest first, so backups stay small:
//   "2026-03-01/2026-12-30 210 USD shops"          first and last day it was seen, price, currency, source
//   "2026-12-30 180.5 USD shops y2018+2020,abroad" and, when it isn't this very bottle's price, its basis
//   "? 210 USD own"                                from before dates were kept
// Only prices found or typed are kept: never the broad reference range or js/estimates.js.
// Pure: runs under Node for the tests (tests/pricehistory.test.mjs).
import { plain } from './cellarsearch.js';
import { AT_WINERY } from './shopprices.js';

/** Prices kept for each wine. Past it, the first and the newest stay and close-together ones between them go. */
export const MAX_PRICES = 24;
const KEEP_NEWEST = 12;

const SOURCES = ['shops', 'web', 'claude', 'own'];
const LINE = /^(\d{4}-\d{2}-\d{2}|\?)(?:\/(\d{4}-\d{2}-\d{2}))? (\d{1,9}(?:\.\d{1,2})?) ([A-Z]{3}|-) ([a-z]+)(?: ([a-z0-9+,]{1,80}))?$/;
const BASIS = /^(?:y(?:19|20)\d\d(?:\+(?:19|20)\d\d){0,3}|undated|abroad|winery|soldout|\d{3,5}ml)$/;
const dayNumber = (d) => Math.round(Date.parse(`${d}T00:00:00Z`) / 864e5);
const isDay = (d) => { const t = new Date(`${d}T00:00:00Z`); return !Number.isNaN(+t) && t.toISOString().slice(0, 10) === d; };

/** A stored line → { from ('' if unknown), to, price, currency, source, basis: string[] }, or null. */
export function parsePrice(line) {
  const m = typeof line === 'string' && line.length <= 160 ? line.match(LINE) : null;
  if (!m || !SOURCES.includes(m[5]) || !(Number(m[3]) > 0)) return null;
  const from = m[1] === '?' ? '' : m[1];
  if ((from && !isDay(from)) || (m[2] && !isDay(m[2]))) return null;
  return { from, to: m[2] && m[2] > from ? m[2] : from, price: Number(m[3]), currency: m[4] === '-' ? '' : m[4], source: m[5],
    basis: (m[6] || '').split(',').filter((b) => BASIS.test(b)) };
}
const line = (p) => `${p.from || '?'}${p.to && p.to !== p.from ? `/${p.to}` : ''} ${p.price} ${p.currency || '-'} ${p.source}${p.basis.length ? ` ${p.basis.join(',')}` : ''}`;

/** Prices may be compared only within one series: same currency, kind of source and basis. */
const series = (p) => `${p.currency} ${p.source} ${p.basis.join(',')}`;
export const comparable = (a, b) => a.source !== 'claude' && series(a) === series(b);
// The person's own figure stays the same figure if they switch currency: nobody gave a new price.
const samePrice = (a, b) => a.price === b.price && (series(a) === series(b) || (a.source === 'own' && b.source === 'own'));

const key = (w) => [plain(`${w.producer || ''} ${w.name || ''}`), Number(w.vintage) || 0, Number(w.sizeMl) || 750].join('|');
/** The same wine, vintage and size; a corrected accent, capital or comma doesn't make it another. */
export const sameBottle = (a, b) => key(a) === key(b);

/** The price a wine has now, or null: none, the reference range's rough figure, or a shop price for what the wine was before it was edited. */
function pointOf(w, currency) {
  const price = Math.round(Number(w.value) * 100) / 100;
  if (!(price > 0 && price <= 1e8) || w.valueSource === 'reference') return null;
  const found = w.valueSource === 'shops' || w.valueSource === 'web';
  if (!found) return { from: '', to: '', price, currency, source: w.valueSource === 'claude' ? 'claude' : 'own', basis: [] };
  if (!isDay(w.valueCheckedAt || '')) return null;
  const sources = w.valueSources || [];
  const basis = [
    w.valueVintages?.length ? `y${[...w.valueVintages].sort().slice(0, 4).join('+')}` : w.valueUndated ? 'undated' : '',
    w.valueAbroad ? 'abroad' : '',
    sources.length && sources.every((s) => String(s.publisher).endsWith(AT_WINERY)) ? 'winery' : '',
    w.valueBottle ? `${w.valueBottle}ml` : '',
    w.valueSoldOut ? 'soldout' : '',
  ].filter((b) => BASIS.test(b));
  return { from: w.valueCheckedAt, to: w.valueCheckedAt, price, currency: w.valueCurrency || currency, source: w.valueSource, basis };
}

const parseAll = (v) => (Array.isArray(v) ? v.slice(-200).map(parsePrice).filter(Boolean) : []);

/** `list` with `p` at the end, or its last price seen for longer if `p` is the same one. */
function append(list, p) {
  const last = list.at(-1);
  if (!last || !samePrice(last, p)) return [...list, p];
  return p.to > last.to && last.from ? [...list.slice(0, -1), { ...last, to: p.to }] : list;
}

function thin(list) {
  const out = [...list];
  while (out.length > MAX_PRICES) {
    let at = 1;
    let least = Infinity;
    for (let i = 1; i < out.length - KEEP_NEWEST; i++) {
      const gap = dayNumber(out[i + 1].from) - dayNumber(out[i - 1].from);
      if (gap < least) { least = gap; at = i; }
    }
    out.splice(at, 1);
  }
  return out;
}

/** A wine's prices, oldest first. A wine from before histories were kept starts with the price and date it has. */
export function pricesOf(w, currency = '') {
  const list = parseAll(w.priceHistory);
  const now = pointOf(w, currency);
  return now ? append(list, now) : list;
}

/**
 * `next` about to be saved, with its history brought up to date. `prev` is the wine as stored, null for a new one.
 * Another wine, vintage or size starts afresh; clearing the price keeps the history.
 */
export function recordPrice(next, prev, { today, currency = '' }) {
  const { priceHistory, ...out } = next;
  const same = !!prev && sameBottle(prev, next);
  const before = same ? pricesOf(prev, currency) : [];
  let p = pointOf(next, currency);
  // Claude read another label: its figure isn't for the wine this has been changed to.
  if (p && prev && !same && p.source === 'claude' && Number(prev.value) === Number(next.value)) p = null;
  let list = before;
  if (p) {
    const last = before.at(-1);
    if (last && samePrice(last, p)) list = append(before, p);
    else {
      p = p.from ? p : { ...p, from: today, to: today };
      // Typed again the same day: a correction, not another price.
      const fix = last && p.source === 'own' && last.source === 'own' && last.from === today;
      const kept = fix ? before.slice(0, -1) : before;
      list = append(kept, p);
    }
  }
  // An undated price nothing has happened to is left as it is on the wine.
  if (!list.length || (list === before && p && !prev?.priceHistory?.length)) return out;
  return { ...out, priceHistory: thin(list).map(line) };
}

/** For backups and imports: known lines only, at most MAX_PRICES. */
export const cleanPriceHistory = (v) => thin(parseAll(v)).map(line);

/**
 * How the latest price compares: { first, last } with the oldest price it may be compared with,
 * { last, before } when what came before was another kind of price, or null when there's only one.
 */
export function priceTrend(list) {
  const last = list.at(-1);
  if (list.length < 2) return null;
  const first = list.slice(0, -1).find((p) => comparable(p, last));
  return first ? { first, last } : { last, before: list.at(-2) };
}

const and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0]);
/** Where a price came from and what it is for, in words. */
export function priceSourceText({ source, basis }) {
  if (source === 'own') return 'Entered by you or imported';
  if (source === 'claude') return 'Claude’s estimate from the label';
  const has = (b) => basis.includes(b);
  const years = basis.find((b) => b[0] === 'y')?.slice(1).split('+');
  const size = basis.find((b) => b.endsWith('ml'));
  const who = source === 'web' ? 'web search' : has('winery') ? `the winery’s own price${has('abroad') ? ' abroad, converted' : ''}` : has('abroad') ? 'shops abroad, converted' : 'US shops';
  const text = [who, years ? `for the ${and(years)}, not this vintage` : has('undated') ? 'vintage not stated' : 'this vintage',
    size ? `sold as ${size.slice(0, -2)} ml` : '', has('soldout') ? 'sold out, last asking price' : ''].filter(Boolean).join(', ');
  return text[0].toUpperCase() + text.slice(1);
}
