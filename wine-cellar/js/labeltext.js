// From lines of label text (js/label.js ocrLabel) to form fields: split words the reader
// ran together, look the wine up in the reference table, and otherwise keep only what was
// read reliably. Garbled text never becomes a producer or wine name; it is handed back
// as `readText`, to be shown as what it is.
//
// Pure: runs under Node for the tests.
import { fold, tokens, producerTokens, editDistance, WORD_SETS } from './winedb.js';
import { refIndex, ocrCandidates } from './refsearch.js';
import { parseLabelText, titleCase, LABEL_WORDS, isHouseWord, looksLikeWord } from './label.js';

const { STOP, GRAPES, PLACES, GENERIC, BOILERPLATE, PRODUCER_WORDS } = WORD_SETS;
const isLabelWord = (k) => LABEL_WORDS.has(k) || GRAPES.has(k) || PLACES.has(k) || GENERIC.has(k) || BOILERPLATE.has(k) || PRODUCER_WORDS.has(k);
/** A common label word long enough that finding it inside a longer one is no accident. */
const isAnchor = (k) => k.length >= 5 && (GRAPES.has(k) || PLACES.has(k) || GENERIC.has(k) || BOILERPLATE.has(k) || PRODUCER_WORDS.has(k));
const SHORT_PIECES = new Set(['vin', 'red', 'cru', 'sec', 'doc', 'docg', 'aoc', 'old']);
// "CHATEAUFAUCONNET": what follows one of these is a name, known or not.
const HOUSE_PREFIXES = ['chateau', 'domaine', 'weingut', 'bodegas', 'tenuta', 'cantina'];
const NAME_PREFIX = /^(Mc|Mac|De|Di|La|Le|Du|Van|Von|Fitz|Del|St)$/;

// ---------- What the reference table knows about words ----------
const known = new WeakMap();

/** Names in the table written as one word ("silveroak" → [6, 3]), and its words' letter patterns. */
function tableWords(db) {
  if (!db?.n) return null;
  let k = known.get(db);
  if (k) return k;
  const phrases = new Map();
  const seen = new Set();
  const learn = (s) => {
    if (!s || seen.has(s)) return;
    seen.add(s);
    const w = fold(s).split(' ').filter(Boolean);
    for (let i = 0; i < w.length; i++) {
      let joined = w[i];
      for (let j = i + 1; j < Math.min(w.length, i + 4); j++) {
        joined += w[j];
        if (joined.length >= 7 && !phrases.has(joined)) phrases.set(joined, w.slice(i, j + 1).map((x) => x.length));
      }
    }
  };
  for (let i = 0; i < db.n; i++) {
    const e = db.entry(i);
    learn(e.producer); learn(e.wine); learn(e.appellation); learn(e.region);
  }
  const vocab = refIndex(db).post;
  const trigrams = new Map();
  for (const t of vocab.keys()) for (const g of grams(t)) trigrams.set(g, (trigrams.get(g) || 0) + 1);
  k = { phrases, vocab, trigrams };
  known.set(db, k);
  return k;
}
function grams(t) {
  const s = `^${t}$`;
  const out = [];
  for (let i = 0; i + 3 <= s.length; i++) out.push(s.slice(i, i + 3));
  return out;
}
const isKnown = (k, tw) => isLabelWord(k) || STOP.has(k) || !!tw?.vocab.has(k);

// ---------- Splitting run-together words ----------

/** Fold a string letter by letter, remembering which original letter each folded one came from. */
function foldMap(word) {
  let key = '';
  const from = [];
  [...word].forEach((ch, i) => { const f = fold(ch); key += f; for (let j = 0; j < f.length; j++) from.push(i); });
  return { key, from };
}

/** Lengths of the words `key` is made of, or null. */
function segment(key, tw) {
  const n = key.length;
  if (n < 7) return null;
  const phrase = tw?.phrases.get(key);
  if (phrase) return phrase;
  // Fewest pieces covering the whole word, each a label word or a name from the table.
  const best = new Array(n + 1).fill(null);
  best[0] = { cuts: [], anchor: false };
  for (let i = 0; i < n; i++) {
    if (!best[i]) continue;
    for (let j = i + 2; j <= n; j++) {
      const p = key.slice(i, j);
      const ph = tw?.phrases.get(p);
      if (!ph && !(p.length >= 4 ? isLabelWord(p) : SHORT_PIECES.has(p) || (i > 0 && j < n && STOP.has(p)))) continue;
      const cuts = [...best[i].cuts, ...(ph || [p.length])];
      const anchor = best[i].anchor || isAnchor(p) || !!ph;
      if (!best[j] || cuts.length < best[j].cuts.length || (cuts.length === best[j].cuts.length && anchor && !best[j].anchor)) best[j] = { cuts, anchor };
    }
  }
  if (best[n]?.anchor && best[n].cuts.length > 1) return best[n].cuts;
  const house = HOUSE_PREFIXES.find((h) => key.startsWith(h) && n - h.length >= 5);
  return house ? [house.length, ...(segment(key.slice(house.length), tw) || [n - house.length])] : null;
}

function splitWord(word, tw) {
  const { key, from } = foldMap(word);
  if (key.length < 7 || isKnown(key, tw)) return [word];
  const chars = [...word];
  // "CabernetSauvignon", "NAPAValley": split where the case changes, unless it's a "McDowell".
  const parts = word.match(/\p{Lu}+(?!\p{Ll})|\p{Lu}?\p{Ll}+|[^\p{L}]+|\p{Lo}+/gu) || [word];
  if (parts.length > 1 && parts.join('') === word && /^\p{L}+$/u.test(word)
    && parts.every((p) => p.length >= 3 || STOP.has(fold(p))) && !parts.some((p, i) => i < parts.length - 1 && NAME_PREFIX.test(p))) {
    return parts.flatMap((p) => splitWord(p, tw));
  }
  if (!/^\p{L}+$/u.test(word)) return [word];
  const cuts = segment(key, tw);
  if (!cuts) return [word];
  const out = [];
  let at = 0;
  for (const len of cuts) {
    const a = from[at];
    const b = at + len < from.length ? from[at + len] : chars.length;
    out.push(chars.slice(a, b).join(''));
    at += len;
  }
  return out;
}

/** Put back the spaces the reader dropped ("CabernetSauvignon2018" → "Cabernet Sauvignon 2018"). */
export function splitRunTogether(text, db) {
  const tw = tableWords(db);
  return String(text || '').split('\n').map((line) => line
    // A year misread as letters ("2O17") or stuck to a word.
    .replace(/(?<![\p{L}\d])[12][\dOoIl]{3}(?![\p{L}\d])/gu, (y) => (/\d.*\d/.test(y) ? y.replace(/[Oo]/g, '0').replace(/[Il]/g, '1') : y))
    .replace(/(\p{L}{3,})((?:19|20)\d\d)(?!\d)/gu, '$1 $2')
    .replace(/(?<!\d)((?:19|20)\d\d)(\p{L}{3,})/gu, '$1 $2')
    // "abernet Sauvignon" is a clipped Cabernet, not a Sauvignon Blanc.
    .replace(/(\p{L}{5,9})(\s+sauvignon\b)/giu, (m, a, b) => { const k = fold(a); return k !== 'cabernet' && !isKnown(k, tw) && editDistance(k, 'cabernet', 2) <= 2 ? `Cabernet${b}` : m; })
    .split(/(\s+|-)/).flatMap((w) => (/\p{L}/u.test(w) ? [splitWord(w, tw).join(' ')] : [w])).join('')).join('\n');
}

// ---------- Real words or gibberish? ----------

const SURE = 0.9; // line confidence a producer or wine name needs
const DROP = 0.6; // below this a line isn't used at all: specks and ornaments read as "7" or "R"

/** Could this folded word be a name? Known, or built from letter patterns names in the table have. */
function plausible(k, tw) {
  if (isKnown(k, tw)) return true;
  if (!tw) return false;
  const g = grams(k);
  return g.filter((x) => (tw.trigrams.get(x) || 0) >= 2).length / g.length >= 0.75;
}

/**
 * Is this line real words, read with good confidence? A PaddleOCR line needs high
 * confidence and words that could be words. Tesseract is often "sure" of nonsense, so
 * from it every word must be one we know.
 */
export function readsAsWords(line, db, engine = 'paddle') {
  const tw = tableWords(db);
  const words = String(line.text).match(/[\p{L}\p{M}]+/gu) || [];
  const real = words.filter((w) => w.length >= 3 && !STOP.has(fold(w)));
  if (!real.some((w) => w.length >= 4)) return false;
  // A string of one- and two-letter scraps with a word among them is still debris.
  if (words.filter((w) => w.length < 3 && !STOP.has(fold(w))).length > real.length) return false;
  if (engine === 'tesseract') return line.conf >= 0.5 && real.every((w) => isKnown(fold(w), tw));
  return line.conf >= SURE && real.every((w) => isKnown(fold(w), tw) || (looksLikeWord(w) && !doubledCapital(w) && plausible(fold(w), tw)));
}

/** Two capitals then small letters ("SMerrone"): a script capital read as two. Real words don't do that. */
const doubledCapital = (w) => /^\p{Lu}{2,}\p{Ll}/u.test(w);

const foldWords = (s) => fold(s).split(' ').filter(Boolean);

/**
 * The largest lettering on a label is usually the brand. When the parser had to guess the
 * producer (no "Château", "Cellars", "bottled by"), prefer a name printed clearly larger.
 */
function producerBySize(fields, lines) {
  if (!fields.producer || foldWords(fields.producer).some(isHouseWord)) return fields;
  const names = lines.filter((l) => l.height > 0 && foldWords(l.text).some((k) => k.length >= 3 && !/\d/.test(k) && !isLabelWord(k) && !STOP.has(k)));
  const big = names.reduce((a, b) => (b.height > (a?.height || 0) ? b : a), null);
  const current = names.find((l) => foldWords(fields.producer).every((k) => foldWords(l.text).includes(k)));
  if (!big || !current || big === current || big.height < 1.3 * current.height) return fields;
  const producer = titleCase(big.text);
  const same = fields.name && foldWords(fields.name).some((k) => foldWords(producer).includes(k));
  return { ...fields, producer, name: fields.name && !same ? fields.name : fields.producer };
}

// Words any label may carry without naming a different wine: legal text, places, "Grand Cru Classé".
const SAYS_NOTHING = new Set(['grand', 'premier', 'cru', 'crus', 'classe', 'classified', 'growth', 'red', 'mis', 'since']);
/** "Tenuta dell'Ornellaia" folds to "dellornellaia"; the label may just say ORNELLAIA. */
const unelided = (t) => t.replace(/^(?:dell|dall|nell|sull)(?=\p{L}{5})/u, '');
const neutral = (t) => STOP.has(t) || BOILERPLATE.has(t) || PLACES.has(t) || PRODUCER_WORDS.has(t) || SAYS_NOTHING.has(t);

/**
 * The one candidate the label spells out in full. ocrCandidates weighs loose, possibly
 * garbled words, so between a producer's wines it often can't choose; a clean reading can:
 * every word of the producer and the wine is on the label, nothing on the label (another
 * name, a grape, "Reserva", a village) is left unexplained, and no other wine fits as well.
 */
export function spelledOut(candidates, lines, db) {
  const x = refIndex(db);
  const read = new Set(lines.flatMap((l) => tokens(l.text)));
  const must = [...read].filter((t) => t.length >= 3 && !/\d/.test(t) && !neutral(t));
  const fits = [];
  for (const { entry: e } of candidates) {
    const core = producerTokens(e.producer).core;
    const wine = tokens(e.wine || '').filter((t) => !STOP.has(t));
    if (!core.length || ![...core, ...wine].every((t) => read.has(t) || read.has(unelided(t)))) continue;
    const own = new Set([e.producer, e.wine, e.appellation, e.region, ...(e.aliases || []), ...(e.grapes || [])].flatMap((v) => tokens(v || '')).flatMap((t) => [t, unelided(t)]));
    if (!must.every((t) => own.has(t))) continue;
    fits.push({ e, weight: [...new Set(wine)].reduce((n, t) => n + x.idf(t), 0) });
  }
  fits.sort((a, b) => b.weight - a.weight);
  return fits.length && (fits.length === 1 || fits[0].weight - fits[1].weight > 1) ? fits[0].e : null;
}

/** Does the wine have a name of its own (or is it just the house's wine), not only a place and a grape? */
const ownName = (entry) => !entry.wine || tokens(entry.wine).some((t) => t.length >= 3 && !/\d/.test(t) && !isLabelWord(t) && !STOP.has(t));

/** Is every telling word of the entry's wine name on the label (a letter or two misread at most)? */
function wineWordsRead(entry, lines) {
  const read = lines.flatMap((l) => tokens(l.text));
  return tokens(entry.wine || '').every((t) => t.length < 3 || STOP.has(t) || GRAPES.has(t) || PLACES.has(t)
    || read.some((r) => r === t || (t.length >= 5 && editDistance(r, t, 2) <= (t.length >= 8 ? 2 : 1))));
}

/**
 * What a label reading means.
 * @param {{engine, lines: {text, conf, height}[], texts?: string[]}} reading  ocrLabel's result
 * @param {object|null} db  the reference table
 * @returns {{ fields: object, entry: object|null, candidates: object[], readText: string }}
 *   entry: the reference wine the label clearly names (fields carry its producer and wine);
 *   candidates: wines to choose from otherwise; readText: the text as read, for display.
 *   fields.producer and fields.name are absent unless reliable.
 */
export function interpretReading({ engine = 'tesseract', lines = [], texts = [] }, db, now = new Date()) {
  const used = lines.filter((l) => engine === 'tesseract' || l.conf >= DROP).map((l) => ({ ...l, text: splitRunTogether(l.text, db) }));
  const text = used.map((l) => l.text).join('\n');
  // Tesseract read the photo several ways: words from any pass may name the wine.
  const all = engine === 'tesseract' && texts.length ? texts.map((t) => splitRunTogether(t, db)) : [text];
  const found = db ? ocrCandidates(all, db, { limit: 40 }) : { candidates: [], strong: null };
  if (engine !== 'tesseract') {
    // ocrCandidates forgives missing words because garbled text loses them. In a clean reading a
    // missing word means another wine ("Hochar" alone isn't "Hochar Père et Fils"), and a wine named
    // only by place and grape ("Howell Mountain Cabernet") must account for every other word.
    if (found.strong && !(wineWordsRead(found.strong, used) && ownName(found.strong))) found.strong = null;
    if (!found.strong && found.candidates.length) found.strong = spelledOut(found.candidates, used, db);
  }
  found.candidates = found.candidates.slice(0, 6);
  const readText = used.map((l) => l.text.trim()).filter(Boolean).slice(0, 20).join('\n').slice(0, 800);

  let fields = parseLabelText(text, now, { exact: true });
  if (found.strong) {
    // The table's spelling beats the reader's ("Duekhorn" → Duckhorn Vineyards).
    fields.producer = found.strong.producer;
    if (found.strong.wine) fields.name = found.strong.wine; else delete fields.name;
    return { fields, entry: found.strong, candidates: [], readText };
  }
  let good = used.filter((l) => readsAsWords(l, db, engine));
  // One garbled line says the lettering defeats the reader, however sure it is of the next one
  // ("Slowen Brevanion" over "Cuvée SMerrone"): then only words we know can be trusted.
  if (used.some((l) => /\p{L}{4}/u.test(l.text) && !good.includes(l))) {
    const tw = tableWords(db);
    good = good.filter((l) => foldWords(l.text).every((k) => k.length < 3 || /\d/.test(k) || isKnown(k, tw)));
  }
  const guessed = tokens(fields.producer || '');
  fields = producerBySize(fields, good);
  const goodWords = new Set(good.flatMap((l) => foldWords(l.text)));
  for (const f of ['producer', 'name']) {
    if (fields[f] && !foldWords(fields[f]).every((k) => goodWords.has(k) || STOP.has(k))) delete fields[f];
  }
  // Every likely wine is one house's and that's who the label names as producer: use the table's version of it.
  const house = found.candidates[0]?.entry.producer;
  if (house && found.candidates.slice(0, 3).every((c) => c.entry.producer === house)
    && producerTokens(house).core.length && producerTokens(house).core.every((t) => guessed.includes(t) && good.some((l) => tokens(l.text).includes(t)))) {
    fields.producer = house;
    if (fields.name && foldWords(fields.name).some((k) => foldWords(house).includes(k))) delete fields.name;
  }
  // A wine name with no producer to go with it would read as one.
  if (!fields.producer) delete fields.name;
  if (fields.vintage && engine !== 'tesseract' && !used.some((l) => l.conf >= 0.85 && l.text.includes(String(fields.vintage)))) delete fields.vintage;
  return { fields, entry: null, candidates: found.candidates.map((c) => c.entry), readText };
}
