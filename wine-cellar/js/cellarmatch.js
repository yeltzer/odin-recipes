// Which bottle in the cellar is this label? For taking a bottle out by photo.
// The cellar is small and its names are known, so its own wines are compared with the words
// read, rather than relying on the reference table (many cellars hold wines it doesn't have).
import { fold } from './winedb.js';
import { plain } from './cellarsearch.js';

// Words on so many labels that sharing one says nothing.
const COMMON = new Set(('chateau domaine domaines estate estates winery wineries vineyard vineyards cellar cellars wine wines vin vino '
  + 'cantina tenuta bodega bodegas azienda agricola weingut maison cave caves the and of de du des la le les di del della et y e i il el los las '
  + 'red white rose blanc rouge grand cru reserve reserva riserva family co company inc product').split(' '));

// Common too, but they tell a house's wines apart: Riserva or not, red or rosé, 5 or 6 puttonyos.
const KIND = new Set('red white rose blanc rouge bianco rosso rosado blanco tinto reserve reserva riserva'.split(' '));
const kinds = (s) => fold(s || '').split(/[^a-z0-9]+/).filter((t) => KIND.has(t) || /^\d{1,3}$/.test(t));

const words = (s) => fold(s).split(/[^a-z0-9]+/).filter((t) => t.length > 1);
const telling = (s) => {
  const all = [...new Set(words(s))];
  const own = all.filter((t) => !COMMON.has(t));
  return own.length ? own : all;
};

/** Within one wrong letter (two in long words), as text recognition makes. */
function near(a, b, least = 5) {
  const max = Math.min(a.length, b.length) >= 8 ? 2 : 1;
  if (Math.min(a.length, b.length) < least || Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** Rates one wine against a label: { p, n: how much of its producer and name is on it, score, sure, otherRef, extra, otherVintage }, or null if its producer isn't on it. */
function rater({ text = '', fields = {}, entry = null } = {}) {
  const read = [...new Set(words([text, fields.producer, fields.name, fields.appellation, fields.varietal].filter(Boolean).join(' ')))];
  const joined = fold(text).replace(/[^a-z0-9]+/g, '');
  const seen = (t) => read.includes(t) || (t.length >= 6 && joined.includes(t)) || read.some((r) => near(r, t));
  const share = (list) => (list.length ? list.filter(seen).length / list.length : null);
  const readAll = fold([text, fields.producer, fields.name].filter(Boolean).join(' ')).split(/[^a-z0-9]+/);
  const namedAs = entry ? entry.wine : fields.name;
  const vintage = Number(fields.vintage) || 0;
  const named = telling([entry?.producer, namedAs].filter(Boolean).join(' '));
  return (wine) => {
    const pt = telling(wine.producer || wine.name);
    const nt = telling(wine.name).filter((t) => !pt.includes(t));
    const p = share(pt) ?? 0;
    const n = share(nt);
    const sameRef = !!entry && wine.refId === entry.id;
    const otherRef = !!entry && !!wine.refId && wine.refId !== entry.id;
    if (!sameRef && p < 0.5) return null;
    let score = n === null ? p * 0.9 : p * 0.6 + n * 0.4;
    if (sameRef) score = Math.max(score, 0.95);
    if (otherRef) score -= 0.2;
    // Plainly this wine only if the label shows its own name, not just its house, and says nothing
    // the wine doesn't: a house's other wines look alike in every other way.
    const mine = words([wine.producer, wine.name, wine.varietal, wine.appellation, wine.region].filter(Boolean).join(' '));
    const extra = named.some((t) => !mine.some((m) => m === t || near(m, t)));
    const place = words([wine.varietal, wine.appellation, wine.region].filter(Boolean).join(' '));
    const sameKind = kinds(wine.name).every((t) => readAll.includes(t))
      && kinds(namedAs).every((t) => kinds(`${wine.producer} ${wine.name}`).includes(t));
    const sure = sameRef || (p === 1 && (n === null || n >= 0.5)
      && nt.every((t) => place.includes(t) || seen(t)) && sameKind && !otherRef && !extra);
    const otherVintage = !!vintage && Number(wine.vintage || 0) !== vintage;
    if (vintage) score += otherVintage ? -0.15 : 0.15;
    return { p, n, score, sure, otherRef, extra, otherVintage };
  };
}

/**
 * @param wines  the cellar
 * @param read   { text, fields: {producer, name, vintage…}, entry: reference wine or null }
 * @returns {{ matches: {wine, otherVintage: boolean}[], clear: boolean }}
 *   matches: likeliest first, bottles in the cellar only, at most 6;
 *   clear: the first is plainly the one (still to be confirmed by the person).
 */
export function matchCellar(wines, read) {
  const rate = rater(read);
  const scored = [];
  for (const wine of wines) {
    if (!(Number(wine.quantity) > 0)) continue;
    const r = rate(wine);
    if (r?.score >= 0.35) scored.push({ wine, ...r });
  }
  scored.sort((a, b) => b.score - a.score);
  const [a, b] = scored;
  return {
    matches: scored.slice(0, 6).map(({ wine, otherVintage }) => ({ wine, otherVintage })),
    clear: !!a && a.score >= 0.75 && !a.otherVintage && a.sure && (!b || a.score - b.score >= 0.12),
  };
}

// ---------- "Do I have this?" ----------
// Asked in a shop, so finished wines count too, and what isn't certain is said to be so: a wrong
// "yes" skips a wine and a wrong "no" buys it twice.

/** Wines only the history still knows (their own record is gone), as finished wines: { entries } are theirs. */
export function finishedOnly(consumed, wines) {
  const known = new Set(wines.map((w) => w.id));
  const out = new Map();
  for (const c of consumed) {
    if (!c.wineLabel || known.has(c.wineId)) continue;
    const k = plain(c.wineLabel);
    if (!out.has(k)) {
      const [, label, year] = c.wineLabel.match(/^(.*?)\s*(\d{4}|NV)?$/s);
      out.set(k, { id: '', producer: label, name: '', vintage: Number(year) || '', type: c.type, quantity: 0, entries: [] });
    }
    out.get(k).entries.push(c);
  }
  return [...out.values()];
}

const yearOf = (wine, vintage) => (vintage ? (Number(wine.vintage) === vintage ? 'same' : 'other') : Number(wine.vintage) ? 'unsure' : 'same');

/** The wines like a label that was read. `sureNames`: the names were read by Claude, so they are what the label says. */
function likeLabel(wines, read) {
  const rate = rater(read);
  const { fields = {}, entry = null, candidates = [], sureNames = false } = read;
  const house = telling(entry?.producer || fields.producer);
  const certain = !!entry || sureNames;
  const out = [];
  for (const wine of wines) {
    const r = rate(wine);
    const offered = !!wine.refId && candidates.some((c) => c.id === wine.refId);
    if (!r && !offered) continue;
    const { p = 0, n = 0, score = 0, sure = false, otherRef = false, extra = false } = r || {};
    const mine = words([wine.producer, wine.name].filter(Boolean).join(' '));
    // The label names a producer this wine doesn't: Château Lascombes, Margaux isn't Château Margaux.
    const otherHouse = house.length > 0 && !(entry && wine.refId === entry.id) && !house.some((t) => mine.some((m) => m === t || near(m, t)));
    if (otherHouse && certain) continue;
    let kind = '';
    if (sure && !otherHouse && house.length) kind = 'same';
    // Nothing of this wine's own name on the label: the producer's other wine. Part of it, and it may be this one.
    else if (otherRef || (extra && certain && n === 0)) kind = p === 1 ? 'house' : '';
    else if (offered || p === 1 || score >= 0.35) kind = 'maybe';
    if (kind) out.push({ wine, kind, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

const SIZE_WORDS = /\b(?:magnums?|half|bottles?|nv|\d+ ?ml|\d(?:\.\d+)? ?l)\b/g;
/** The wines like a name that was typed: every word must be the wine's, a slip of a letter aside. */
function likeName(wines, query) {
  const asked = [...new Set(plain(query).replace(/\b(?:1[89]|20)\d\d\b/g, ' ').replace(SIZE_WORDS, ' ').split(' '))].filter((t) => t.length > 1 || /\d/.test(t));
  if (!asked.length) return [];
  const own = (s) => telling(plain(s));
  const fits = (t, m) => m === t || near(m, t);
  // A slip in a short word finds the wine, but isn't enough to say it's the one.
  const like = (q, m) => m.startsWith(q) || fits(q, m) || (!/\d/.test(q + m) && near(q, m, 4));
  const hits = [];
  const house = [];
  for (const wine of wines) {
    const mine = plain([wine.producer, wine.name, wine.varietal, wine.appellation, wine.region].filter(Boolean).join(' ')).split(' ');
    const place = plain([wine.varietal, wine.appellation, wine.region].filter(Boolean).join(' ')).split(' ');
    const typed = (t) => asked.some((q) => fits(q, t));
    const pt = own(wine.producer || wine.name);
    if (asked.every((q) => COMMON.has(q) || mine.some((m) => like(q, m))) && asked.some((q) => mine.some((m) => like(q, m)))) {
      const all = pt.every(typed) && own(wine.name).every((t) => typed(t) || place.includes(t) || pt.includes(t))
        && kinds(wine.name).every((t) => asked.includes(t));
      hits.push({ wine, kind: all ? 'same' : 'maybe' });
    } else if (pt.length && pt.every(typed)) house.push({ wine, kind: 'house' });
  }
  return hits.length ? hits : house;
}

const bottles = (rows) => rows.reduce((n, r) => n + (Number(r.wine.quantity) || 0), 0);
const count = (n) => `${n.toLocaleString()} bottle${n === 1 ? '' : 's'}`;

/**
 * Is this wine in the cellar, or was it? `read` is a label ({ text, fields, entry, candidates, sureNames })
 * or a typed name ({ query }). `wines` includes the finished ones.
 * @returns {{ answer: 'have'|'finished'|'year'|'otherYear'|'maybe'|'house'|'none'|'unread', headline: string,
 *   detail: string, groups: { title: string, wines: object[] }[] }}
 */
export function doIHave(wines, read) {
  const typed = typeof read.query === 'string';
  const vintage = typed ? Number(plain(read.query).match(/\b(?:1[89]|20)\d\d\b/)?.[0]) || 0 : Number(read.fields?.vintage) || 0;
  const rows = (typed ? likeName(wines, read.query) : likeLabel(wines, read)).map((r) => ({ ...r, year: yearOf(r.wine, vintage) }));
  const stockFirst = (l) => [...l].sort((a, b) => (Number(b.wine.quantity) > 0) - (Number(a.wine.quantity) > 0) || (Number(b.wine.vintage) || 0) - (Number(a.wine.vintage) || 0));
  const pick = (kind, year) => rows.filter((r) => r.kind === kind && (!year || r.year === year));
  const [exact, unsure, other, maybe, house] = [pick('same', 'same'), pick('same', 'unsure'), pick('same', 'other'), pick('maybe'), pick('house')];
  const group = (title, list) => (list.length ? [{ title, wines: stockFirst(list).map((r) => r.wine) }] : []);
  const say = (answer, headline, detail = '', ...groups) => ({ answer, headline, detail, groups: groups.flat() });
  const others = [...unsure, ...other];
  const alike = group('Similar, check the name', maybe);
  const [n, more] = [bottles(exact), bottles(others)];
  if (n) {
    const sizes = new Set(exact.filter((r) => Number(r.wine.quantity) > 0).map((r) => Number(r.wine.sizeMl) || 750)).size;
    return say('have', `Yes, you have ${count(n)} of this wine${sizes > 1 ? `, in ${sizes} sizes` : ''}.`, more ? `You also have ${count(more)} of other years.` : '',
      group('This wine', exact), group('Other years', others), alike);
  }
  if (exact.length) {
    return say('finished', `None left${vintage ? ` of the ${vintage}` : ''}: you’ve had this wine and finished it.`, more ? `You do have ${count(more)} of other years.` : '',
      group('This wine', exact), group('Other years', others), alike);
  }
  if (unsure.length) {
    const check = typed ? 'Add the year to check for one vintage.' : 'The year couldn’t be read, so check it against yours.';
    return say('year', more ? `You have ${count(more)} of this wine.` : 'None left: you’ve had this wine and finished it.', check, group('This wine', unsure), alike);
  }
  if (other.length) {
    return say('otherYear', more ? `Not the ${vintage}, but you have ${count(more)} of other years.` : `Not the ${vintage}. You’ve had other years and finished them.`, '', group('Other years', other), alike);
  }
  if (maybe.length) {
    return say('maybe', maybe.length > 1 ? 'It could be one of these.' : 'It could be this one.', typed ? 'Check the name, or type more of it.' : read.entry || read.sureNames ? 'The names don’t quite match, so check them.' : 'The label wasn’t clear enough to be sure, so check the name.', group('Check the name', maybe));
  }
  if (house.length) {
    return say('house', 'No match for this wine, only others from its producer.', '', group('Same producer, different wine', house));
  }
  if (!typed && !read.entry && !read.fields?.producer) {
    return say('unread', 'Couldn’t tell which wine this is.', 'So this isn’t a no. Try a closer, straight-on photo, or type its name.');
  }
  return say('none', 'No match: nothing you have or have finished looks like this.', typed ? 'Check the spelling, or try only the producer.' : '');
}
