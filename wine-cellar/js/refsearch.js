// Two ways into the reference table (js/winedb.js) that don't go through matchWine:
//
//   searchReference(query, db)   type-ahead over producer and wine names ("duckh" →
//                                Duckhorn Vineyards …), the fallback when a label can't be read.
//   ocrCandidates(text, db)      on-device OCR text, garbled or partial ("DUCKH0RN",
//                                "Howeli Mtn"), → the reference wines it most likely names.
//
// matchWine's rules are tuned for a clean producer/wine pair and a low false-positive
// rate; these work on loose words instead and never replace it. ocrCandidates only
// suggests wines (the person confirms), except for a clear, unambiguous hit.
//
// Pure: runs under Node for the tests.
import { tokens, editDistance, producerTokens, wineTokens, WORD_SETS } from './winedb.js';

const { STOP, PRODUCER_WORDS, GENERIC, GENERIC_DESCRIPTORS, BOILERPLATE, GRAPES } = WORD_SETS;
const WEAK_WORD = (t) => GENERIC.has(t) || GRAPES.has(t) || PRODUCER_WORDS.has(t) || BOILERPLATE.has(t) || GENERIC_DESCRIPTORS.has(t);

// Label abbreviations tokens() doesn't expand (it maps mt → mount).
const ABBREV = new Map(Object.entries({
  mtn: ['mountain'], mtns: ['mountains'], mount: ['mountain'], vyd: ['vineyard'], vyds: ['vineyards'],
  vnyd: ['vineyard'], cab: ['cabernet'], sauv: ['sauvignon'], res: ['reserve'], rsv: ['reserve'],
}));

// OCR digit/symbol confusions inside words ("DUCKH0RN", "Ca1era", "$tag").
const LOOKALIKE = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', '|': 'l', $: 's', '€': 'e', '@': 'a' };

// Words in place names that are also ordinary name words: not places here.
const NOT_PLACES = new Set(['saint', 'sainte', 'santa', 'mount', 'mont', 'monte', 'cote', 'cotes', 'haut', 'hill', 'hills',
  'village', 'villages', 'central', 'south', 'north', 'east', 'west', 'upper', 'lower', 'new', 'old', 'grand', 'clos', 'san',
  'rock', 'rocks', 'ridge', 'river', 'creek', 'bench', 'lake', 'mountain', 'mountains', 'howell', 'spring', 'springs']);

const cache = new WeakMap();

function popcount(n) {
  n -= (n >>> 1) & 0x55555555;
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
function charMask(t) {
  let m = 0;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    m |= 1 << (c >= 97 ? (c - 97) % 26 : 26 + ((c - 48) % 5));
  }
  return m >>> 0;
}
const uniq = (a) => [...new Set(a)];

/** Token index over the table, built once per loaded table. */
export function refIndex(db) {
  let x = cache.get(db);
  if (x) return x;
  const n = db.n;
  const tokCache = new Map();
  const tk = (s) => {
    if (!s) return [];
    let v = tokCache.get(s);
    if (!v) { v = tokens(s).filter((t) => !STOP.has(t)); tokCache.set(s, v); }
    return v;
  };
  const pCache = new Map();
  const ent = new Array(n);
  const df = new Map(); // over producer core + wine + place tokens
  const places = new Set(WORD_SETS.PLACES);
  const post = new Map(); // every searchable token → entry numbers
  const add = (m, t, i) => { let a = m.get(t); if (!a) m.set(t, (a = [])); if (a[a.length - 1] !== i) a.push(i); };
  for (let i = 0; i < n; i++) {
    const e = db.entry(i);
    let p = pCache.get(e.producer);
    if (!p) { p = producerTokens(e.producer); pCache.set(e.producer, p); }
    const core = uniq(p.core);
    const pAll = uniq(tk(e.producer));
    const pSet = new Set(pAll);
    const wAll = uniq(tk(e.wine));
    // Wine words that only repeat the producer ("Margaux du Château Margaux") say nothing about which wine.
    const wine = uniq(wineTokens(e.wine)).filter((t) => !pSet.has(t));
    const place = uniq([...tk(e.appellation), ...tk(e.region)]).filter((t) => t.length > 2);
    const alias = uniq((e.aliases || []).flatMap(tk));
    ent[i] = { core, pAll, wine, wAll, place, alias, weak: p.weak };
    for (const t of place) if (!NOT_PLACES.has(t)) places.add(t);
    for (const t of uniq([...core, ...wine, ...place])) df.set(t, (df.get(t) || 0) + 1);
    for (const t of uniq([...pAll, ...wAll, ...place, ...alias])) add(post, t, i);
  }
  const vocab = [...post.keys()].sort();
  const byLen = new Map();
  for (const t of vocab) {
    let b = byLen.get(t.length);
    if (!b) byLen.set(t.length, (b = { toks: [], masks: [] }));
    b.toks.push(t);
    b.masks.push(charMask(t));
  }
  const idf = (t) => Math.log((n + 1) / ((df.get(t) || 0) + 1));
  const weight = (t) => {
    let w = idf(t);
    if (WEAK_WORD(t)) w *= 0.25;
    if (t.length <= 2) w *= 0.3;
    return w;
  };
  x = { n, ent, post, vocab, byLen, df, idf, weight, places };
  cache.set(db, x);
  return x;
}

/** Vocabulary tokens within `max` edits of `t` (adjacent swaps count as one). */
function fuzzyHits(x, t, max) {
  const out = [];
  const m = charMask(t);
  for (let len = t.length - max; len <= t.length + max; len++) {
    const b = x.byLen.get(len);
    if (!b) continue;
    for (let k = 0; k < b.toks.length; k++) {
      if (popcount(m ^ b.masks[k]) > 2 * max) continue;
      const d = editDistance(t, b.toks[k], max);
      if (d <= max) out.push([b.toks[k], d]);
    }
  }
  return out;
}

/** First index in the sorted vocabulary at or after `p`. */
function lowerBound(arr, p) {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < p) lo = mid + 1; else hi = mid; }
  return lo;
}
function prefixHits(x, p, cap = 400) {
  const out = [];
  for (let k = lowerBound(x.vocab, p); k < x.vocab.length && x.vocab[k].startsWith(p) && out.length < cap; k++) out.push(x.vocab[k]);
  return out;
}

// ---------- Type-ahead ----------

/**
 * Reference wines for what someone is typing. The last word may be unfinished
 * ("duckhorn how" → Duckhorn Vineyards Howell Mountain Cabernet Sauvignon).
 * Every word typed must match a word of the producer, wine, appellation or region
 * (5+ letters may be off by one). @returns {{entries: object[], total: number}}
 */
export function searchReference(query, db, { limit = 8 } = {}) {
  if (!db?.n || !String(query || '').trim()) return { entries: [], total: 0 };
  const x = refIndex(db);
  const typing = !/\s$/.test(query);
  let qt = tokens(query);
  const kept = qt.filter((t) => !STOP.has(t));
  if (kept.length) qt = kept;
  if (!qt.length) return { entries: [], total: 0 };
  // Each query word → Map(vocab token → quality).
  const per = qt.map((t, k) => {
    const hits = new Map();
    const last = k === qt.length - 1 && typing;
    if (x.post.has(t)) hits.set(t, 1);
    for (const a of ABBREV.get(t) || []) if (x.post.has(a)) hits.set(a, 1);
    if (last && t.length >= 1) for (const v of prefixHits(x, t, t.length < 3 ? 120 : 600)) if (!hits.has(v)) hits.set(v, 0.9);
    if (t.length >= 5 && hits.size < 3) {
      for (const [v, d] of fuzzyHits(x, t, 1)) if (!hits.has(v)) hits.set(v, d === 0 ? 1 : 0.7);
      if (last) for (const [v] of fuzzyHits(x, t, 1)) for (const w of prefixHits(x, v, 50)) if (!hits.has(w)) hits.set(w, 0.6);
    }
    return hits;
  });
  if (per.some((h) => !h.size)) return { entries: [], total: 0 };
  // Candidates: entries carrying a match for the word with the fewest postings.
  const sizeOf = (h) => { let s = 0; for (const v of h.keys()) s += x.post.get(v)?.length || 0; return s; };
  const order = per.map((h, k) => [sizeOf(h), k]).sort((a, b) => a[0] - b[0]);
  const seed = new Set();
  for (const v of per[order[0][1]].keys()) for (const i of x.post.get(v) || []) seed.add(i);
  const scored = [];
  for (const i of seed) {
    const e = x.ent[i];
    let s = 0;
    let ok = true;
    const said = new Set();
    for (let k = 0; k < per.length && ok; k++) {
      let best = 0;
      for (const [v, q] of per[k]) {
        const role = e.pAll.includes(v) ? 3 : e.wAll.includes(v) ? 2.2 : e.alias.includes(v) ? 2 : e.place.includes(v) ? 1 : 0;
        if (role * q > best) best = role * q;
        if (role) said.add(v);
      }
      if (!best) ok = false;
      s += best;
    }
    if (!ok) continue;
    // The producer's name starts with the first word typed: the most likely meaning.
    if (per[0].has(e.pAll[0]) || per[0].has(e.core[0])) s += 2;
    // Words of the wine's name that weren't typed: "Reserve", "Illuminate"…
    scored.push({ i, s, extra: e.wine.filter((v) => !said.has(v)).length });
  }
  const label = (i) => { const e = db.entry(i); return `${e.producer} ${e.wine || ''}`; };
  scored.sort((a, b) => b.s - a.s || a.extra - b.extra || label(a.i).localeCompare(label(b.i)));
  return { entries: scored.slice(0, limit).map((r) => db.entry(r.i)), total: scored.length };
}

// ---------- OCR fragments ----------

/** OCR text → probe words (folded, lookalike digits fixed, neighbours joined). */
export function ocrProbes(text) {
  const lines = (Array.isArray(text) ? text.join('\n') : String(text || '')).split(/\n/);
  const probes = [];
  for (const line of lines) {
    const seq = [];
    for (const raw of line.split(/\s+/)) {
      if (!raw) continue;
      const letters = (raw.match(/\p{L}/gu) || []).length;
      const fixed = letters >= 2 ? raw.replace(/[0134-8|$€@]/g, (c) => LOOKALIKE[c] || c) : raw;
      for (const t of tokens(fixed)) {
        if (/^\d+$/.test(t)) continue;
        seq.push(t);
        for (const a of ABBREV.get(t) || []) probes.push({ t: a, joined: false });
      }
    }
    for (let k = 0; k < seq.length; k++) {
      if (seq[k].length >= 3 && !STOP.has(seq[k])) probes.push({ t: seq[k], joined: false });
      // A word split in two by the reader ("Duck horn", "Insig nia").
      const nx = seq[k + 1];
      if (nx && seq[k].length >= 3 && nx.length >= 3 && seq[k].length + nx.length <= 16 && seq[k].length + nx.length >= 5) probes.push({ t: seq[k] + nx, joined: true });
    }
  }
  const seen = new Set();
  return probes.filter((p) => (seen.has(p.t) ? false : seen.add(p.t)));
}

/**
 * Probe words → Map(vocab token → {q: match quality 0..1, alt}). `alt`: a near miss of a word
 * that is itself in the table ("Belle" → "Bello", "Valley" → "Talley"); such a hit
 * supports a wine found by other words but never finds one on its own.
 */
function vocabHits(x, probes) {
  const hits = new Map();
  const put = (v, q, alt) => {
    const h = hits.get(v);
    if (!h || q > h.q || (q === h.q && h.alt && !alt)) hits.set(v, { q, alt });
  };
  for (const { t, joined } of probes) {
    const j = joined ? 0.95 : 1;
    const exact = x.post.has(t);
    if (exact) put(t, j, false);
    // Four letters or fewer: too many real words lie one letter apart.
    if (t.length < 5) continue;
    const max = t.length >= 8 ? 2 : 1;
    for (const [v, d] of fuzzyHits(x, t, max)) {
      if (d === 0 || v.length < 5) continue;
      put(v, j * (d === 1 ? 0.8 : 0.6) * (exact ? 0.7 : 1), exact);
    }
    // Cut short ("Insign", "Kistl"): a long enough start of the word.
    if (!joined) for (const v of prefixHits(x, t, 30)) if (v !== t && t.length >= 0.6 * v.length) put(v, exact ? 0.5 : 0.7, exact);
    // Cut short and misread ("Kestl" → Kistler): one edit from the start of a longer word.
    if (!joined && !exact) {
      for (let len = t.length + 1; len <= t.length + 3; len++) {
        const b = x.byLen.get(len);
        if (!b) continue;
        for (const v of b.toks) if (v.charCodeAt(0) === t.charCodeAt(0) && editDistance(t, v.slice(0, t.length), 1) === 1) put(v, 0.55, false);
      }
    }
  }
  return hits;
}

/** Strongest single word an entry has matched: the evidence that it isn't a coincidence. */
const STRONG_WORD = 2.6;

/**
 * Reference wines that OCR text most likely names, best first.
 * @param {string|string[]} text OCR text (one or more passes)
 * @returns {{candidates: {entry, score, producer: number, wine: number|null}[], strong: object|null}}
 *   strong: the single entry when the evidence is clear and nothing else comes close.
 */
export function ocrCandidates(text, db, { limit = 6 } = {}) {
  const none = { candidates: [], strong: null };
  if (!db?.n) return none;
  const x = refIndex(db);
  const probes = ocrProbes(text);
  if (!probes.length) return none;
  const hits = vocabHits(x, probes);
  // Candidate entries: those sharing a fairly distinctive matched word.
  const seed = new Set();
  for (const [v, h] of hits) {
    if (h.alt) continue;
    if (h.q === 1 && v.length > 4 && x.idf(v) >= STRONG_WORD * 1.6) { for (const i of x.post.get(v) || []) seed.add(i); continue; }
    // Place words seed only short lists ("Margaux" finds Château Margaux; "Napa" alone finds nothing).
    if (x.places.has(v) ? (x.post.get(v)?.length || 0) > 2500 : x.weight(v) * h.q < STRONG_WORD) continue;
    for (const i of x.post.get(v) || []) seed.add(i);
  }
  const part = (toks, own = [], sole = false) => {
    const isPlace = (t) => x.places.has(t) || own.includes(t);
    let tot = 0;
    let got = 0;
    let top = 0;
    let hitCount = 0;
    let rarest = Infinity;
    for (const t of toks) {
      const w = (sole && t.length > 3 ? x.idf(t) : x.weight(t)) * (isPlace(t) ? 0.5 : 1);
      tot += w;
      const h = hits.get(t);
      if (!h) continue;
      got += w * h.q;
      if (h.q >= 0.7) { hitCount++; rarest = Math.min(rarest, x.df.get(t) || 0); }
      // Evidence: a distinctive word read on its own, not a place name.
      // (an appellation in the wine's name counts only if it's a rare one: "Howell Mountain", not "Santa Cruz").
      const placeLike = x.places.has(t) || (own.includes(t) && (x.df.get(t) || 0) > 30);
      if (!h.alt && !placeLike && w * h.q > top) top = w * h.q;
    }
    return { cover: tot ? got / tot : 0, top, tot, hitCount, rarest };
  };
  // Place names read on the label ("Santa Cruz Mountains"): a wine from elsewhere is less likely.
  const placesRead = [...hits].some(([v, h]) => h.q === 1 && !h.alt && x.places.has(v) && x.idf(v) >= STRONG_WORD);
  const textGrapes = new Set(probes.map((p) => p.t).filter((t) => GRAPES.has(t) && hits.get(t)?.q === 1));
  const scored = [];
  for (const i of seed) {
    const e = x.ent[i];
    // A one-word producer name is distinctive even when the word is ordinary ("Ridge").
    const p = part(e.core, [], e.core.length === 1);
    // A producer named after a place ("Château Margaux") counts when its whole name was read,
    // house word included; "Napa" alone is not "Napa Cellars".
    const fullName = e.pAll.length >= 2 && e.pAll.every((t) => hits.get(t) && !hits.get(t).alt);
    if (p.top < STRONG_WORD && fullName) p.top = STRONG_WORD;
    const w = e.wine.length ? part(e.wine, e.place) : null;
    // A wine name of generic words only ("Estate Chardonnay", "Dr. L Riesling") is weak evidence either way.
    let wc = w ? w.cover : null;
    if (w && w.tot < 3) wc = 0.5 + (wc - 0.5) * (w.tot / 3);
    // A second wine named only by its producer ("Margaux du Château Margaux"): nothing read names it.
    if (!w && e.wAll.length) wc = 0.3;
    // The label names one grape, the wine is another ("Chardonnay" read, "… Pinot Noir").
    const wineGrapes = e.wAll.filter((t) => GRAPES.has(t));
    const grapeClash = textGrapes.size && wineGrapes.length && !wineGrapes.some((t) => textGrapes.has(t));
    const pl = part(e.place);
    const top = Math.max(p.top, w ? w.top : 0);
    if (top < STRONG_WORD) continue;
    // A one-word or short producer name ("Ridge", "Opus") counts only when matched exactly.
    let pc = e.weak ? (p.cover >= 0.99 ? p.cover : 0) : p.cover;
    // A short name ("Bel", "Ao") read alone is as likely noise: it needs its house word too.
    if (e.core.every((t) => t.length <= 3) && !fullName) pc = 0;
    // A producer named after its place ("Napa Cellars"): reading the place is not reading the producer.
    if (p.top < STRONG_WORD) pc *= 0.5;
    // Half a producer's name, by a common word ("Santa" of "Santa Rita"): not enough.
    if (e.core.length > 1 && p.hitCount < e.core.length && p.rarest > 30) pc *= 0.5;
    let s = wc != null ? 0.55 * pc + 0.45 * wc : 0.85 * pc;
    s += 0.08 * pl.cover;
    if (grapeClash) s -= 0.15;
    if (placesRead && e.place.length && !pl.hitCount) s -= 0.15;
    // Named by the wine alone ("Monte Bello", "Insignia"): only a suggestion.
    if (pc < 0.5 && !(w && w.cover >= 0.7 && w.top >= STRONG_WORD)) continue;
    // Which of the producer's wines it is rests on a distinctive word, not "Napa Valley Cabernet".
    // …or on a rare appellation read on the label ("Howell Mountain"), when the rest of the wine's name fits.
    const wineNamed = !w || w.top >= STRONG_WORD || (pl.top >= STRONG_WORD && wc != null && wc >= 0.6);
    scored.push({ i, s, pc, wc, wineNamed, clash: !!grapeClash, named: fullName || e.core.some((t) => !x.places.has(t)) });
  }
  scored.sort((a, b) => b.s - a.s || a.i - b.i);
  const keep = scored.filter((r) => r.s >= 0.38).slice(0, limit);
  const candidates = keep.map((r) => ({ entry: db.entry(r.i), score: Math.round(Math.min(1, r.s) * 1000) / 1000, producer: r.pc, wine: r.wc }));
  const [a, b] = keep;
  const strong = a && !a.clash && a.s >= 0.78 && a.pc >= 0.8 && a.named && a.wineNamed && (a.wc == null || a.wc >= 0.6) && (!b || a.s - b.s >= 0.1) ? candidates[0].entry : null;
  return { candidates, strong };
}

/** Best candidate score for OCR text (0 when nothing fits): used to pick between reading passes. */
export function ocrMatchScore(text, db) {
  const r = ocrCandidates(text, db, { limit: 1 });
  return r.candidates[0]?.score || 0;
}
