// Suggestions from the person's own cellar while they type a wine: the wines they have
// or have had, and producers with several of them.
// Pure: runs under Node for the tests (tests/suggest.test.mjs).
import { plain } from './cellarsearch.js';

const YEAR = /(?:^|[^\d])((?:19|20)\d\d)(?!\d)/;
/** The year in what was typed ("Monte Bello 2019") and the text without it: { year, text }. */
export function splitYear(text, max = 2100) {
  const s = String(text ?? '');
  const y = Number(YEAR.exec(s)?.[1]) || null;
  if (!y || y > max) return { year: null, text: s };
  return { year: y, text: s.replace(String(y), ' ').replace(/\s+/g, ' ').trim() };
}

/** One item per wine, whatever its vintages and sizes, the latest entry's details first: { wine, wines, bottles, years }. */
export function cellarWines(wines) {
  const map = new Map();
  const newest = [...(wines || [])].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  for (const w of newest) {
    if (!plain(`${w.producer || ''} ${w.name || ''}`)) continue;
    const key = `${plain(w.producer)}|${plain(w.name)}`;
    const it = map.get(key) || { kind: 'wine', wine: w, wines: [], bottles: 0, years: [] };
    it.wines.push(w);
    it.bottles += Math.max(0, Number(w.quantity) || 0);
    if (Number(w.vintage) && !it.years.includes(Number(w.vintage))) it.years.push(Number(w.vintage));
    map.set(key, it);
  }
  for (const it of map.values()) it.years.sort((a, b) => b - a);
  return [...map.values()];
}

// 2: every word typed starts a word; 3: and the text starts with what was typed. 0: no.
const fit = (typed, text) => {
  const hay = plain(text);
  if (!typed.split(' ').every((q) => ` ${hay}`.includes(` ${q}`))) return 0;
  return hay.startsWith(typed) ? 3 : 2;
};

/**
 * What to offer for `text` typed in `field` ('producer', 'name' or 'any'), best first.
 * In the wine's own field, `producer` is what the producer field holds: only its wines are offered.
 * Items are cellarWines() items, or { kind: 'producer', producer, count } for a producer with several wines.
 */
export function suggestWines(items, text, { field = 'any', producer = '', limit = 6 } = {}) {
  const typed = plain(splitYear(text).text);
  if (!typed) return [];
  const made = plain(producer);
  const found = [];
  const producers = new Map();
  for (const it of items) {
    const { producer: p = '', name = '' } = it.wine;
    if (field === 'name' && made && !fit(made, p)) continue;
    const own = fit(typed, field === 'name' ? name : p);
    const score = own ? own + 2 : fit(typed, `${p} ${name}`);
    if (!score) continue;
    found.push({ it, score });
    if (field === 'producer' && own && plain(p) !== typed) producers.set(plain(p), { producer: p, count: (producers.get(plain(p))?.count || 0) + 1 });
  }
  found.sort((a, b) => b.score - a.score || (b.it.bottles > 0) - (a.it.bottles > 0)
    || plain(`${a.it.wine.producer} ${a.it.wine.name}`).localeCompare(plain(`${b.it.wine.producer} ${b.it.wine.name}`)));
  const several = [...producers.values()].filter((p) => p.count > 1).slice(0, 2).map((p) => ({ kind: 'producer', ...p }));
  return [...several, ...found.map((f) => f.it)].slice(0, limit);
}
