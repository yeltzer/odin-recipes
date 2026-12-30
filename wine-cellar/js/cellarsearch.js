// Search over the person's own wines and history: every word typed must appear
// somewhere, in any order, with or without accents.
// Pure: runs under Node for the tests (tests/cellarsearch.test.mjs).
import { entrySize } from './sizes.js';

/** Lower case, no accents, apostrophes dropped ("Stag's" = "stags"), other punctuation as spaces. */
export const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/ß/g, 'ss').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/ø/g, 'o')
  .replace(/['’‘`]/g, '').replace(/(\d)[.,](?=\d)/g, '$1.').replace(/[^\P{P}.]/gu, ' ').replace(/\.(?!\d)/g, ' ')
  .replace(/\s+/g, ' ').trim();

const SIZE_WORDS = { 187: 'split', 375: 'half bottle demi', 1500: 'magnum', 3000: 'double magnum jeroboam', 6000: 'imperial methuselah' };
const sizeText = (ml) => {
  const n = Number(ml) || 750;
  return `${n}ml ${n} ml ${n / 1000}l ${n / 1000} l ${SIZE_WORDS[n] || ''}`;
};

/** A matcher for `query`, or null when it is blank. A word matches the start of a word, or any part once it has 4 letters. */
function matcher(query) {
  const words = plain(query).split(' ').filter(Boolean);
  if (!words.length) return null;
  return (text) => {
    const hay = ` ${plain(text)} `;
    return words.every((q) => hay.includes(` ${q}`) || (q.length >= 4 && hay.includes(q)));
  };
}

/** The wines matching `query`; what was written when a bottle was opened counts too. */
export function searchWines(wines, query, consumed = []) {
  const test = matcher(query);
  if (!test) return wines;
  const opened = new Map();
  for (const c of consumed) if (c.notes || c.occasion) opened.set(c.wineId, `${opened.get(c.wineId) || ''} ${c.occasion || ''} ${c.notes || ''}`);
  return wines.filter((w) => test([
    w.producer, w.name, w.vintage || 'NV', w.type, w.varietal, w.appellation, w.region, w.country,
    w.location, w.bin, sizeText(w.sizeMl), w.notes, opened.get(w.id),
  ].join(' ')));
}

/** The history entries matching `query`. */
export function searchHistory(consumed, query, wines = []) {
  const test = matcher(query);
  if (!test) return consumed;
  const byId = new Map(wines.map((w) => [w.id, w]));
  return consumed.filter((c) => {
    const w = byId.get(c.wineId);
    const size = entrySize(c, w);
    return test([c.wineLabel, size ? sizeText(size) : '', c.type, c.occasion, c.notes, c.reason, c.date, w?.varietal, w?.appellation, w?.region, w?.country].join(' '));
  });
}
