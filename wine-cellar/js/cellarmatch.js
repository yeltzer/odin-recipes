// Which bottle in the cellar is this label? For taking a bottle out by photo.
// The cellar is small and its names are known, so its own wines are compared with the words
// read, rather than relying on the reference table (many cellars hold wines it doesn't have).
import { fold } from './winedb.js';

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
function near(a, b) {
  const max = Math.min(a.length, b.length) >= 8 ? 2 : 1;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length] <= max;
}

/**
 * @param wines  the cellar
 * @param read   { text, fields: {producer, name, vintage…}, entry: reference wine or null }
 * @returns {{ matches: {wine, otherVintage: boolean}[], clear: boolean }}
 *   matches: likeliest first, bottles in the cellar only, at most 6;
 *   clear: the first is plainly the one (still to be confirmed by the person).
 */
export function matchCellar(wines, { text = '', fields = {}, entry = null } = {}) {
  const read = [...new Set(words([text, fields.producer, fields.name, fields.appellation, fields.varietal].filter(Boolean).join(' ')))];
  const joined = fold(text).replace(/[^a-z0-9]+/g, '');
  const seen = (t) => read.includes(t) || (t.length >= 6 && joined.includes(t)) || read.some((r) => near(r, t));
  const share = (list) => (list.length ? list.filter(seen).length / list.length : null);
  const readAll = fold([text, fields.producer, fields.name].filter(Boolean).join(' ')).split(/[^a-z0-9]+/);
  const namedAs = entry ? entry.wine : fields.name;
  const vintage = Number(fields.vintage) || 0;
  const named = telling([entry?.producer, namedAs].filter(Boolean).join(' '));
  const scored = [];
  for (const wine of wines) {
    if (!(Number(wine.quantity) > 0)) continue;
    const pt = telling(wine.producer || wine.name);
    const nt = telling(wine.name).filter((t) => !pt.includes(t));
    const p = share(pt) ?? 0;
    const n = share(nt);
    const sameRef = !!entry && wine.refId === entry.id;
    const otherRef = !!entry && !!wine.refId && wine.refId !== entry.id;
    if (!sameRef && p < 0.5) continue;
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
    if (score >= 0.35) scored.push({ wine, otherVintage, score, sure });
  }
  scored.sort((a, b) => b.score - a.score);
  const [a, b] = scored;
  return {
    matches: scored.slice(0, 6).map(({ wine, otherVintage }) => ({ wine, otherVintage })),
    clear: !!a && a.score >= 0.75 && !a.otherVintage && a.sure && (!b || a.score - b.score >= 0.12),
  };
}
