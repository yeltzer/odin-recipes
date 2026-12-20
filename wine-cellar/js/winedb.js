// Cellarbook reference database: load the built table of specific wines and
// match a scanned or typed wine against it.
//
// Pure functions apart from loadWineDb (which fetches the data file once), so
// everything here runs under Node for tests and for the build script.
//
//   const db = await loadWineDb();               // lazy, memoised
//   const m = matchWine(fields, db);             // fields: { producer, name, vintage, type, varietal, region, appellation, country }
//   if (m && m.entry) windowFromEntry(m.entry, fields.vintage, new Date());
//   if (m && m.producerOnly) offer m.candidates as a pick list
//
// See data/winedb/README.md for the file format and the matching rules.

// ---------- Constants shared with the build script ----------

export const FORMAT = 'cellarbook-winedb';
export const FORMAT_VERSION = 1;
export const TYPES = ['red', 'white', 'rose', 'sparkling', 'dessert', 'fortified', 'orange'];
export const TIERS = ['everyday', 'premium', 'fine', 'icon'];
export const CONF = ['high', 'medium', 'low'];
export const VQ_KEYS = ['bordeaux_red', 'bordeaux_sweet', 'burgundy_red', 'burgundy_white', 'rhone_north',
  'rhone_south', 'champagne', 'piedmont', 'tuscany', 'rioja', 'ribera', 'napa_cab', 'german_riesling',
  'port', 'barossa'];

/**
 * Reference-table vq key → windows.js VINTAGE_QUALITY region key. windows.js
 * keeps one Rioja/Ribera row and calls South Australia what the table calls
 * barossa; every other key is the same on both sides.
 */
export const VQ_TO_VINTAGE_REGION = Object.freeze({
  rioja: 'rioja_ribera', ribera: 'rioja_ribera', barossa: 'south_australia',
});
export function vintageRegionForVq(vq) {
  if (!vq) return null;
  return VQ_TO_VINTAGE_REGION[vq] || vq;
}

/** Score at or above which matchWine returns an entry. Calibrated in tests/winedb.test.mjs. */
export const MATCH_THRESHOLD = 0.7;
/** Producer coverage at or above which a producer counts as named (for the pick list). */
const PRODUCER_NAMED = 0.85;

// ---------- Text folding ----------

const MARKS = /[\u0300-\u036f]/g;
const SPECIAL = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/** Lower-case ASCII words: accents stripped, elided articles (d', l') dropped, apostrophes closed up. */
export function fold(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/[ßæœøłđðþı]/g, (c) => SPECIAL[c])
    .normalize('NFD').replace(MARKS, '')
    .replace(/[\u2018\u2019\u02bc`´]/g, "'")
    .replace(/\b[dlj]'(?=[a-z])/g, '')
    .replace(/'/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Abbreviations written either way on labels and by people.
const CANON = new Map(Object.entries({
  ch: 'chateau', chat: 'chateau', cht: 'chateau', chateaux: 'chateau',
  dom: 'domaine', dne: 'domaine', domain: 'domaine',
  st: 'saint', ste: 'sainte', sta: 'santa', mt: 'mount',
  bodega: 'bodegas', wgt: 'weingut', vinas: 'vina', vinedo: 'vinedos',
}));

/** Folded tokens with abbreviations expanded. */
export function tokens(s) {
  const f = fold(s);
  if (!f) return [];
  return f.split(' ').map((t) => CANON.get(t) || t);
}

const words = (s) => new Set(s.trim().split(/\s+/));

// Articles and joining words: ignored everywhere.
const STOP = words('de du des la le les di del della delle dei degli da do dos das der die den von vom van '
  + 'y e et and the of en au aux il lo el a an zu im am');

// Words that say "this is a producer": ignored when comparing producers (kept for display).
const PRODUCER_WORDS = words('chateau domaine domaines bodegas weingut tenuta tenute estate estates winery '
  + 'wineries wines wine vineyards vineyard cellars cellar cantina cantine azienda agricola aziende quinta '
  + 'maison champagne vignobles vignoble famille family fattoria podere vina vinedos cave caves vignerons '
  + 'herederos hijos sons son fils freres pere co company vins vin weinkellerei kellerei sektkellerei '
  + 'casa cooperative cooperativa societa sas srl sa spa gmbh ltd inc llc hnos hermanos schloss castello');

// Generic label words: never distinctive on their own.
const GENERIC = words('reserve reserva riserva gran grand grande cru crus classe classified premier '
  + 'cuvee brut vintage selection selezione special speciale old vines vieilles vignes superiore superieur '
  + 'classico blanc blanco bianco branco rouge rosso tinto rose rosado rosato red white sec secco seco dry '
  + 'extra private bin single vineyard signature collection limited edition label noble nature zero dosage '
  + 'demi doux sweet late harvest proprietary blend bottled estate tradition traditional prestige '
  + 'premium select first second third growth vin vino wine wines sparkling still');

// Label boilerplate: unmatched occurrences cost nothing.
const BOILERPLATE = words('grand vin mis en bouteille au chateau domaine propriete proprietaire recoltant '
  + 'appellation controlee controle protegee origine denominazione origen calificada controllata garantita '
  + 'tipica protetta geografica indicazione aoc aop doc docg igt igp do doca dop vdp qba ava wo '
  + 'product produce produced producer of by bottled imported importer contains sulfites sulphites '
  + 'alc vol ml cl l lt ltr liter litre litres liters bottle bouteille flasche botella '
  + 'france italy spain usa australia germany portugal argentina chile austria nz new zealand south africa '
  + 'vintage annata anada millesime jahrgang year wine vin vino wein estate');

// Grape words: ignored in name matching unless the wine is named by its grapes.
const GRAPES = words('cabernet sauvignon merlot shiraz syrah pinot noir grigio gris blanc meunier chardonnay '
  + 'riesling chenin semillon viognier marsanne roussanne grenache garnacha tempranillo nebbiolo sangiovese '
  + 'barbera dolcetto malbec carmenere zinfandel primitivo gamay mourvedre monastrell mataro petit verdot '
  + 'franc gewurztraminer gruner veltliner albarino alvarinho verdejo torrontes muscat moscato '
  + 'touriga nacional tinta roriz aglianico corvina glera trebbiano vermentino fiano greco furmint '
  + 'pinotage cinsault carignan carinena mencia graciano petite sirah durif tannat blaufrankisch zweigelt '
  + 'sylvaner silvaner muller thurgau assyrtiko xinomavro nero avola montepulciano lambrusco '
  + 'cortese arneis garganega verdicchio picpoul colombard macabeo xarello parellada '
  + 'palomino pedro ximenez sercial verdelho bual malmsey cab sauv chard');

// Place words always treated as places (the data adds its regions and appellations at load).
const PLACES = ('france italy spain usa america australia germany portugal argentina chile austria '
  + 'zealand africa hungary greece canada lebanon israel uruguay bordeaux burgundy bourgogne champagne '
  + 'rhone loire alsace provence languedoc roussillon medoc margaux pauillac julien estephe pessac leognan '
  + 'graves pomerol emilion sauternes barsac napa sonoma valley coast california oregon washington barossa '
  + 'mclaren vale coonawarra margaret river yarra hunter clare eden tuscany toscana piedmont piemonte barolo '
  + 'barbaresco chianti montalcino bolgheri veneto valpolicella rioja ribera duero priorat douro mendoza '
  + 'marlborough stellenbosch mosel rheingau pfalz wachau tokaj').split(' ');
// Words that occur in place names but also in many producer names: not places.
const NOT_PLACES = ['saint', 'sainte', 'santa', 'mount', 'mont', 'monte', 'cote', 'cotes', 'haut', 'valley', 'hills',
  'coast', 'village', 'villages', 'county', 'central', 'south', 'north', 'east', 'west', 'eastern', 'western',
  'southern', 'northern', 'upper', 'lower', 'new', 'old', 'grand', 'clos'];

// ---------- Small helpers ----------

const isYear = (t) => /^(1[89]|20)\d\d$/.test(t);
const isSizeOrAlc = (t) => /^\d+(ml|cl|l|lt|ltr)$/.test(t) || /^(75|750|375|150|1500|3000|187|500|50|37|1|15|3|5)$/.test(t)
  || /^1[0-6]$/.test(t);
const isNumeric = (t) => /^\d+$/.test(t);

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

/** Edit distance (with adjacent transpositions) if ≤ max, else max + 1. */
export function editDistance(a, b, max = 2) {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  if (a === b) return 0;
  let prev2 = null;
  let prev = new Array(lb + 1);
  let cur = new Array(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cb = b.charCodeAt(j - 1);
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca === cb ? 0 : 1));
      if (prev2 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    const t = prev2 || new Array(lb + 1);
    prev2 = prev; prev = cur; cur = t;
  }
  return Math.min(prev[lb], max + 1);
}

/** Edits a token of this length may have and still match (5+ letters: 1, 9+: 2). */
const allowedEdits = (len) => (len >= 9 ? 2 : len >= 5 ? 1 : 0);

// ---------- Entry text ----------

/** Producer tokens without articles: { all (producer words kept), core (producer words removed) }. */
export function producerTokens(producer) {
  const all = tokens(producer).filter((t) => !STOP.has(t));
  let core = all.filter((t) => !PRODUCER_WORDS.has(t));
  if (!core.length) core = all.slice();
  return { all, core };
}

/** Wine-name tokens without articles. */
export function wineTokens(wine) {
  return tokens(wine).filter((t) => !STOP.has(t));
}

/** Identity used for de-duplication: folded producer core + wine + type. */
export function identityKey(e) {
  return `${producerTokens(e.producer).core.join(' ')}|${wineTokens(e.wine).join(' ')}|${e.type}`;
}

/** URL-safe slug of a string (id compression in the built file). */
export function slugify(s) {
  return fold(s).replace(/ /g, '-');
}

/**
 * Whether an alias adds nothing for matching: it is a bare place or generic
 * phrase (never usable), or it is covered by the producer and wine words.
 * Used by the build to drop aliases, and at load as a safety net.
 */
export function aliasUseless(alias, entry, placeSet = new Set(PLACES)) {
  const sig = tokens(alias).filter((t) => !STOP.has(t) && !PRODUCER_WORDS.has(t));
  if (!sig.length) return 'empty';
  if (sig.every((t) => placeSet.has(t) || GENERIC.has(t) || GRAPES.has(t))) return 'place or generic only';
  const own = new Set([...producerTokens(entry.producer).core, ...wineTokens(entry.wine)]);
  const core = producerTokens(entry.producer).core;
  // Same words as producer + wine (or producer alone for a grand vin): redundant.
  const ownList = [...core, ...wineTokens(entry.wine)].filter((t) => !PRODUCER_WORDS.has(t));
  if (sig.length === ownList.length && sig.every((t) => own.has(t))) return 'repeats producer and wine';
  return '';
}

// ---------- Decoding the built file ----------

/**
 * Turn the built JSON (see tools/winedb-build.mjs) into entry objects in the
 * source schema, plus the match index. Throws on an unknown format.
 */
export function parseWineDb(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (!data || data.format !== FORMAT || data.v !== FORMAT_VERSION || !Array.isArray(data.rows)) {
    throw new Error('Unrecognised wine reference file');
  }
  const S = data.strings;
  const entries = new Array(data.rows.length);
  for (let i = 0; i < data.rows.length; i++) {
    const r = data.rows[i];
    // [producer#, wine, flags, from, to, id|idPrefix#, country#, region#, appellation#|-1, grapes#[]|0, peak|0, aliases]
    // (trailing empty values are left out)
    const producer = S.producers[r[0]];
    const wine = r[1];
    const f = r[2];
    const idv = r[5];
    const e = { id: typeof idv === 'string' ? idv : S.idPrefixes[idv] + slugify(`${producer} ${wine}`), producer, wine };
    if (r[11]) e.aliases = r[11];
    e.country = S.countries[r[6]];
    e.region = S.regions[r[7]];
    if (r[8] >= 0) e.appellation = S.appellations[r[8]];
    e.type = TYPES[f & 7];
    if (r[9]) e.grapes = r[9].map((g) => S.grapes[g]);
    e.tier = TIERS[(f >> 3) & 3];
    if ((f >> 7) & 1) e.nv = true;
    e.from = r[3];
    e.to = r[4];
    if (r[10]) e.peak = r[10];
    const vq = (f >> 8) & 15;
    if (vq) e.vq = VQ_KEYS[vq - 1];
    e.conf = CONF[(f >> 5) & 3];
    entries[i] = e;
  }
  return buildIndex(entries, { built: data.built || '' });
}

/**
 * Build the match index for entries in the source schema (used by
 * parseWineDb, and directly by tests and the build script).
 */
export function buildIndex(entries, meta = {}) {
  const n = entries.length;
  const places = new Set(PLACES);
  const placeCache = new Map();
  const placeTokens = (s) => {
    if (!s) return [];
    let v = placeCache.get(s);
    if (!v) {
      v = tokens(s).filter((t) => !STOP.has(t) && !GENERIC.has(t) && t.length > 2 && !isNumeric(t));
      placeCache.set(s, v);
      for (const t of v) places.add(t);
    }
    return v;
  };
  for (const e of entries) { placeTokens(e.region); placeTokens(e.appellation); placeTokens(e.country); }
  for (const t of NOT_PLACES) places.delete(t);

  const P = new Array(n); // producer words per entry
  const W = new Array(n); // wine words per entry
  const A = new Array(n); // alias word lists per entry
  const ctx = new Array(n); // country / region words per entry
  const postings = new Map();
  const add = (t, i) => {
    let p = postings.get(t);
    if (!p) { p = []; postings.set(t, p); }
    if (p[p.length - 1] !== i) p.push(i);
  };
  const groups = new Map(); // producer key → entry ids
  const wineKeys = new Map(); // wine key → count

  for (let i = 0; i < n; i++) {
    const e = entries[i];
    const { all, core } = producerTokens(e.producer);
    const key = core.join(' ');
    const allPlace = core.every((t) => places.has(t) || GENERIC.has(t));
    const compact = core.length > 1 ? core.join('') : '';
    P[i] = { all, core, key, compact, allPlace, prefixed: all.length > core.length };
    let g = groups.get(key);
    if (!g) { g = []; groups.set(key, g); }
    g.push(i);
    for (const t of core) add(t, i);
    if (compact) add(compact, i);

    const wt = wineTokens(e.wine);
    const grapeFlags = wt.map((t) => GRAPES.has(t));
    const allGrape = wt.length > 0 && grapeFlags.every(Boolean);
    W[i] = { toks: wt, soft: allGrape ? wt.map(() => false) : grapeFlags, key: wt.join(' '), hasGrape: grapeFlags.some(Boolean) };
    for (const t of wt) add(t, i);
    if (wt.length) wineKeys.set(W[i].key, (wineKeys.get(W[i].key) || 0) + 1);

    const al = [];
    for (const a of e.aliases || []) {
      if (aliasUseless(a, e, places)) continue;
      const sig = tokens(a).filter((t) => !STOP.has(t) && !PRODUCER_WORDS.has(t));
      al.push(sig);
      for (const t of sig) add(t, i);
    }
    A[i] = al;
    ctx[i] = { country: countryKey(e.country), places: new Set([...placeTokens(e.region), ...placeTokens(e.appellation)]) };
  }

  // Inverse document frequency of each identity word.
  const idf = new Map();
  for (const [t, p] of postings) idf.set(t, Math.log(1 + n / p.length));
  // Wine names that identify one entry on their own ("Grange", "Pavillon Rouge").
  for (let i = 0; i < n; i++) {
    const w = W[i];
    w.distinctive = w.toks.length > 0 && wineKeys.get(w.key) === 1 && w.toks.join('').length >= 6
      && w.toks.every((t) => !places.has(t) && !GENERIC.has(t) && !GRAPES.has(t) && !isNumeric(t) && !PRODUCER_WORDS.has(t));
  }
  // Words of each multi-wine producer's cuvée names.
  const siblingWords = new Map();
  for (const [key, ids] of groups) {
    if (ids.length < 2) continue;
    const s = new Set();
    for (const i of ids) for (const t of W[i].toks) if (!GRAPES.has(t)) s.add(t);
    siblingWords.set(key, s);
  }
  // Vocabulary by length, for fuzzy lookups: [token, mask, token, mask, …].
  const byLen = [];
  for (const t of postings.keys()) {
    if (t.length < 5 || isNumeric(t)) continue;
    (byLen[t.length] ||= []).push(t, charMask(t));
  }
  return { entries, n, meta, places, P, W, A, ctx, postings, idf, groups, siblingWords, byLen };
}

// ---------- Loading ----------

let loading = null;

/**
 * Fetch and index the reference table on first use; later calls share the
 * same promise. A failed load is forgotten so the next call retries.
 * @param {{fetch?: Function, url?: string|URL}} [opts]
 */
export function loadWineDb(opts = {}) {
  if (loading) return loading;
  const f = opts.fetch || globalThis.fetch;
  const url = opts.url || new URL('../data/winedb/winedb.json', import.meta.url);
  const p = (async () => {
    const res = await f(url);
    if (!res.ok) throw new Error(`Wine reference table: HTTP ${res.status}`);
    return parseWineDb(await res.json());
  })();
  loading = p;
  p.catch(() => { if (loading === p) loading = null; });
  return p;
}

/** Forget the memoised table (tests, or after an app update). */
export function resetWineDb() {
  loading = null;
}

// ---------- Query ----------

const TYPE_ALIASES = [
  [/spark|champ|bubbl|fizz|cava|prosecco|cremant|espumoso|spumante|sekt|mousseux/, 'sparkling'],
  [/fortif|port|sherry|madeira/, 'fortified'],
  [/dessert|sweet|sticky|stickie/, 'dessert'],
  [/orange|skin|amber/, 'orange'],
  [/^ros|rosado|rosato|blush/, 'rose'],
  [/white|blanc|blanco|bianco|branco|weiss/, 'white'],
  [/red|rouge|tinto|rosso|rot/, 'red'],
];
/** Reference-table type for an app type ("Rosé" → "rose"), or null. */
export function queryType(t) {
  const s = fold(t);
  if (!s) return null;
  if (TYPES.includes(s)) return s;
  for (const [re, v] of TYPE_ALIASES) if (re.test(s)) return v;
  return null;
}

// Query type → entry type → penalty (absent: same type; 'x': reject).
// 'red' is also what the label reader falls back to when it can't tell, so a
// red query never rejects: it only costs a little.
const TYPE_PENALTY = {
  red: { white: 0.12, rose: 0.12, sparkling: 0.12, dessert: 0.08, fortified: 0.08, orange: 0.12 },
  white: { red: 'x', rose: 0.15, sparkling: 0.08, dessert: 0.03, fortified: 0.08, orange: 0.05 },
  rose: { red: 'x', white: 0.15, sparkling: 0.05, dessert: 'x', fortified: 'x', orange: 'x' },
  sparkling: { red: 'x', white: 0.08, rose: 0.08, dessert: 0.08, fortified: 'x', orange: 'x' },
  dessert: { red: 0.15, white: 0.03, rose: 'x', sparkling: 0.08, fortified: 0.05, orange: 'x' },
  fortified: { red: 'x', white: 0.1, rose: 'x', sparkling: 'x', dessert: 0.05, orange: 'x' },
  orange: { red: 'x', white: 0.05, rose: 'x', sparkling: 'x', dessert: 'x', fortified: 'x' },
};
const typeRejects = (q, e) => !!q && q !== e && TYPE_PENALTY[q][e] === 'x';

const COUNTRY_ALIASES = new Map(Object.entries({
  us: 'usa', 'united states': 'usa', 'united states of america': 'usa', america: 'usa', 'u s a': 'usa', 'u s': 'usa',
  uk: 'england', 'united kingdom': 'england', 'great britain': 'england', britain: 'england',
  nz: 'new zealand', rsa: 'south africa',
  francia: 'france', frankreich: 'france', italia: 'italy', italien: 'italy', espana: 'spain', spanien: 'spain',
  deutschland: 'germany', osterreich: 'austria', oesterreich: 'austria',
}));
function countryKey(c) {
  const f = fold(c);
  return COUNTRY_ALIASES.get(f) || f;
}

/** Query words from the app's fields. Producer and name words are identity words; grape words follow them. */
function makeQuery(fields) {
  const q = [];
  const push = (s) => { for (const t of tokens(s)) q.push(t); };
  push(fields.producer);
  push(fields.name);
  const ident = q.length;
  push(fields.varietal);
  const places = new Set();
  for (const s of [fields.region, fields.appellation]) for (const t of tokens(s)) if (!STOP.has(t)) places.add(t);
  return {
    q,
    ident,
    places,
    country: fields.country ? countryKey(fields.country) : '',
    type: queryType(fields.type),
    prodCore: producerTokens(fields.producer || '').core.join(' '),
    vintage: fields.vintage,
  };
}

/** For each query word: Map(vocabulary word → similarity) for its exact and fuzzy hits. */
function expand(query, db) {
  const sims = new Map();
  for (const t of query.q) {
    if (sims.has(t)) continue;
    const m = new Map();
    if (db.postings.has(t)) m.set(t, 1);
    const k = allowedEdits(t.length);
    if (k && !isNumeric(t) && !db.postings.has(t)) {
      const mask = charMask(t);
      for (let L = t.length - k; L <= t.length + k; L++) {
        const bucket = db.byLen[L];
        if (!bucket) continue;
        const kk = Math.min(k, allowedEdits(L));
        if (!kk) continue;
        for (let j = 0; j < bucket.length; j += 2) {
          if (popcount((mask ^ bucket[j + 1]) >>> 0) > 2 * kk) continue;
          const d = editDistance(t, bucket[j], kk);
          if (d <= kk) m.set(bucket[j], d === 1 ? 0.85 : 0.75);
        }
      }
    }
    sims.set(t, m);
  }
  // Two adjacent identity words closed up ("yellow tail" → "yellowtail").
  const joins = [];
  for (let i = 0; i + 1 < query.ident; i++) {
    const j = query.q[i] + query.q[i + 1];
    if (db.postings.has(j)) joins.push({ t: j, at: i });
  }
  return { sims, joins };
}

function simOf(x, qt, et) {
  if (qt === et) return 1;
  const m = x.sims.get(qt);
  return (m && m.get(et)) || 0;
}

/**
 * Match entry words against unused query words (positions < limit), marking
 * those used. Returns the idf-weighted coverage 0..1 (soft words weigh 0)
 * and how many soft words were missing.
 */
function cover(toks, softFlags, query, x, used, limit, idf, fuzzy) {
  let got = 0;
  let total = 0;
  let softMissing = 0;
  for (let k = 0; k < toks.length; k++) {
    const et = toks[k];
    const soft = softFlags && softFlags[k];
    const w = soft ? 0 : (idf.get(et) || 1);
    total += w;
    let best = 0;
    let bi = -1;
    for (let i = 0; i < limit; i++) {
      if (used[i]) continue;
      const s = simOf(x, query.q[i], et);
      if (s > best) { best = s; bi = i; if (s === 1) break; }
    }
    if (bi >= 0) {
      used[bi] = 1;
      got += w * best;
      if (best < 1) fuzzy.push(`${query.q[bi]}→${et}`);
    } else if (soft) softMissing++;
  }
  return { cov: total ? got / total : 1, softMissing };
}

/** Producer coverage 0..1 for entry i, honouring place-name producers ("Château Margaux"). */
function producerScore(i, query, x, db, used, fuzzy) {
  const p = db.P[i];
  const lim = query.ident;
  if (p.compact) {
    for (let k = 0; k < lim; k++) {
      if (!used[k] && simOf(x, query.q[k], p.compact) > 0) { used[k] = 1; return 1; }
    }
    for (const j of x.joins) {
      if (j.t === p.compact && !used[j.at] && !used[j.at + 1]) { used[j.at] = 1; used[j.at + 1] = 1; return 1; }
    }
  }
  if (p.allPlace) {
    // The name is just a place ("Margaux"): only the full name counts, in
    // order ("Château Margaux", "Ch. Margaux"), or that name alone as the producer.
    if (!p.prefixed && query.prodCore !== p.key) return 0;
    const need = p.prefixed ? p.all : p.core;
    for (let s = 0; s + need.length <= lim; s++) {
      let ok = true;
      for (let k = 0; k < need.length && ok; k++) ok = !used[s + k] && simOf(x, query.q[s + k], need[k]) > 0;
      if (ok) { for (let k = 0; k < need.length; k++) used[s + k] = 1; return 1; }
    }
    return 0;
  }
  const trial = used.slice();
  const fz = [];
  const { cov } = cover(p.core, null, query, x, trial, lim, db.idf, fz);
  if (cov <= 0) return 0;
  let score = cov;
  if (cov < 1) {
    // A partial producer counts only through words that are neither places nor generic.
    let w = 0;
    let tot = 0;
    for (const t of p.core) {
      const wt = db.idf.get(t) || 1;
      tot += wt;
      if (db.places.has(t) || GENERIC.has(t)) continue;
      let s = 0;
      for (let k = 0; k < lim; k++) if (trial[k] && !used[k]) s = Math.max(s, simOf(x, query.q[k], t));
      w += wt * s;
    }
    score = Math.min(cov, tot ? w / tot : 0);
    if (score <= 0) return 0;
  }
  used.set(trial);
  fuzzy.push(...fz);
  return score;
}

/** Penalty for query words the entry doesn't explain. */
function leftoverPenalty(i, query, db, used, reasons) {
  const p = db.P[i];
  const sib = db.siblingWords.get(p.key);
  const c = db.ctx[i];
  const own = db.W[i].toks;
  let pen = 0;
  let sig = 0;
  for (let k = 0; k < query.ident; k++) {
    if (used[k]) continue;
    const t = query.q[k];
    if (STOP.has(t) || BOILERPLATE.has(t) || PRODUCER_WORDS.has(t) || isYear(t) || isSizeOrAlc(t) || c.places.has(t)) continue;
    if (p.core.includes(t) || own.includes(t)) continue; // repeated
    if (sib && sib.has(t)) { pen += 0.25; reasons.push(`"${t}" names another wine of this producer −0.25`); continue; }
    if (GRAPES.has(t) || GENERIC.has(t) || db.places.has(t)) { pen += 0.02; continue; }
    if (t.length <= 2) { pen += 0.01; continue; }
    sig += 0.06;
  }
  if (sig) reasons.push(`unexplained words −${Math.min(0.3, sig).toFixed(2)}`);
  return pen + Math.min(0.3, sig);
}

/** Score one entry, or null when it can't be this wine. */
function scoreEntry(i, query, x, db) {
  const e = db.entries[i];
  if (typeRejects(query.type, e.type)) return null;
  const reasons = [];
  let adj = 0;
  if (query.type && query.type !== e.type) {
    const p = TYPE_PENALTY[query.type][e.type];
    adj -= p;
    reasons.push(`type ${query.type} vs ${e.type} −${p}`);
  } else if (query.type) {
    adj += 0.02;
    reasons.push('type agrees');
  }

  const qlen = query.q.length;
  let best = null;
  // Path 1: producer + wine name.
  {
    const used = new Uint8Array(qlen);
    const fuzzy = [];
    const P = producerScore(i, query, x, db, used, fuzzy);
    const w = db.W[i];
    if (P > 0) {
      // Grape words of a wine name may come from the varietal field too.
      const r = cover(w.toks, w.soft, query, x, used, w.hasGrape ? qlen : query.ident, db.idf, fuzzy);
      if (r.cov >= 0.75) {
        best = {
          base: 0.5 * P + 0.5 * r.cov - 0.03 * r.softMissing, used, fuzzy, P,
          why: `producer ${P < 1 ? `partly (${P.toFixed(2)})` : 'matched'}${w.toks.length ? `; wine ${r.cov < 1 ? `partly (${r.cov.toFixed(2)})` : 'matched'}` : ' (its only or main wine)'}`,
        };
      } else best = { base: 0, used, fuzzy, P, why: '' };
    } else if (w.distinctive) {
      // A wine name that identifies one entry on its own ("Grange").
      const r = cover(w.toks, null, query, x, used, query.ident, db.idf, fuzzy);
      if (r.cov > 0.999 || (r.cov >= 0.85 && w.toks.length > 1)) {
        best = { base: 0.78 * r.cov, used, fuzzy, P: 0, why: 'distinctive wine name matched without the producer' };
      }
    }
  }
  // Path 2: aliases (alternative full names).
  for (const al of db.A[i]) {
    const used = new Uint8Array(qlen);
    const fuzzy = [];
    const r = cover(al, null, query, x, used, query.ident, db.idf, fuzzy);
    if (r.cov < 0.85) continue;
    if (!best || r.cov > best.base + 1e-9) best = { base: r.cov, used, fuzzy, P: best ? best.P : 0, why: 'alias matched' };
  }
  if (!best) return null;
  if (best.base <= 0) return { score: 0, reasons: [], producerScore: best.P };
  reasons.unshift(best.why);
  if (best.fuzzy.length) reasons.push(`read through OCR noise: ${best.fuzzy.join(', ')}`);
  adj -= leftoverPenalty(i, query, db, best.used, reasons);

  const c = db.ctx[i];
  if (query.country) {
    if (query.country === c.country) adj += 0.02;
    else { adj -= 0.2; reasons.push(`country ${query.country} vs ${c.country} −0.2`); }
  }
  if (query.places.size) {
    let hit = false;
    for (const t of query.places) if (c.places.has(t)) { hit = true; break; }
    if (hit) { adj += 0.02; reasons.push('region agrees'); } else adj -= 0.03;
  }
  const vint = Number(query.vintage);
  if (e.nv && Number.isInteger(vint) && vint > 1800) adj -= 0.02;
  return { score: Math.max(0, Math.min(1, best.base + adj)), reasons, producerScore: best.P };
}

/** Candidate entry ids: every entry sharing an exact or fuzzy identity word with the query. */
function candidates(x, db) {
  const seen = new Set();
  const addAll = (t) => { const p = db.postings.get(t); if (p) for (const i of p) seen.add(i); };
  for (const m of x.sims.values()) for (const t of m.keys()) addAll(t);
  for (const j of x.joins) addAll(j.t);
  return seen;
}

const tierRank = (e) => TIERS.indexOf(e.tier);
const round = (v) => Math.round(v * 1000) / 1000;

/**
 * Find the reference entry for a wine.
 * @param {{producer?, name?, vintage?, type?, varietal?, region?, appellation?, country?}} fields
 *   the app's wine fields, as label.js and the add/edit form give them (size is ignored)
 * @param db the result of loadWineDb() or parseWineDb()
 * @returns {null
 *   | {entry: object, score: number, reasons: string[], alternatives: {entry: object, score: number}[]}
 *   | {producerOnly: true, producer: string, candidates: object[], score: number, reasons: string[]}}
 *   producerOnly: the producer is known but not which of its wines this is;
 *   candidates are that producer's entries, most likely first. alternatives:
 *   other entries that also pass, within 0.05 of the best (usually empty).
 */
export function matchWine(fields, db) {
  if (!fields || !db || !db.n) return null;
  const query = makeQuery(fields);
  if (!query.ident) return null;
  const x = expand(query, db);
  const cands = candidates(x, db);
  const scored = [];
  for (const i of cands) {
    const s = scoreEntry(i, query, x, db);
    if (s) scored.push({ i, ...s });
  }
  scored.sort((a, b) => b.score - a.score || tierRank(db.entries[a.i]) - tierRank(db.entries[b.i]));
  const top = scored[0];
  if (top && top.score >= MATCH_THRESHOLD) {
    const alternatives = scored.slice(1, 4).filter((s) => s.score >= MATCH_THRESHOLD && top.score - s.score < 0.05)
      .map((s) => ({ entry: db.entries[s.i], score: round(s.score) }));
    return { entry: db.entries[top.i], score: round(top.score), reasons: top.reasons, alternatives };
  }
  // The producer is named but not which of its wines: offer the producer's wines.
  let key = null;
  let best = -1;
  for (const s of scored) {
    if (s.producerScore >= PRODUCER_NAMED && s.score > best) { best = s.score; key = db.P[s.i].key; }
  }
  if (key == null) {
    // Every wine of the producer may have been ruled out (type, name): check the producer alone.
    for (const i of cands) {
      if (producerScore(i, query, x, db, new Uint8Array(query.q.length), []) >= PRODUCER_NAMED) { key = db.P[i].key; best = 0; break; }
    }
  }
  if (key == null) return null;
  const ids = db.groups.get(key);
  const scoreOf = new Map(scored.map((s) => [s.i, s.score]));
  let list = ids.filter((i) => !typeRejects(query.type, db.entries[i].type));
  if (!list.length) list = ids.slice();
  list.sort((a, b) => (scoreOf.get(b) || 0) - (scoreOf.get(a) || 0) || tierRank(db.entries[a]) - tierRank(db.entries[b])
    || db.entries[a].wine.localeCompare(db.entries[b].wine));
  const producer = db.entries[ids[0]].producer;
  return {
    producerOnly: true,
    producer,
    candidates: list.map((i) => db.entries[i]),
    score: round(Math.max(0, best)),
    reasons: [`producer ${producer} matched; which of its ${ids.length} wine${ids.length === 1 ? '' : 's'} is unclear`],
  };
}

// ---------- Windows ----------

/**
 * Calendar window for a reference entry.
 * @param entry a reference entry
 * @param vintage the bottle's vintage (number or string; '', 'NV', 0 → none)
 * @param {Date} [today]
 * @param {{acquired?: number}} [opts] year the bottle was bought (the base for
 *   non-vintage wines); defaults to today's year
 * @returns {{from:number, to:number, peak?:[number, number], nv:boolean, vintageKnown:boolean,
 *   offsets:{from:number, to:number, peak?:[number, number]}, base:number, vq:string|null,
 *   vintageRegion:string|null, conf:string, rough:boolean, refId:string}}
 *   Years are base + offsets, where base is the vintage, or the purchase
 *   year for non-vintage wines and when the vintage is unknown (then the
 *   window starts at purchase and keeps the entry's span: rough). The
 *   vintage-quality adjustment is NOT applied here: windows.js applies it to
 *   `offsets`, with `vintageRegion` (entry.vq mapped to its VINTAGE_QUALITY key).
 */
export function windowFromEntry(entry, vintage, today = new Date(), opts = {}) {
  const thisYear = today.getFullYear();
  let v = Number(typeof vintage === 'string' ? vintage.trim() || NaN : vintage);
  if (!Number.isInteger(v) || v < 1800 || v > thisYear + 3) v = null;
  const nv = !!entry.nv || v == null;
  const acquired = Number.isInteger(opts.acquired) ? opts.acquired : thisYear;
  const base = nv ? acquired : v;
  let fromOff = entry.from;
  let toOff = entry.to;
  let peakOff = entry.peak ? [...entry.peak] : undefined;
  if (nv && !entry.nv) {
    const shift = fromOff;
    fromOff = 0;
    toOff -= shift;
    if (peakOff) peakOff = [peakOff[0] - shift, peakOff[1] - shift];
  }
  const out = {
    from: base + fromOff,
    to: base + toOff,
    nv,
    vintageKnown: v != null,
    offsets: { from: fromOff, to: toOff, ...(peakOff ? { peak: peakOff } : {}) },
    base,
    vq: entry.vq || null,
    vintageRegion: nv ? null : vintageRegionForVq(entry.vq),
    conf: entry.conf,
    rough: entry.conf === 'low' || (nv && !entry.nv),
    refId: entry.id,
  };
  if (peakOff) out.peak = [base + peakOff[0], base + peakOff[1]];
  return out;
}

/** Display name of an entry: "Château Margaux Pavillon Rouge", "Penfolds Grange". */
export function entryLabel(e) {
  return e.wine ? `${e.producer} ${e.wine}` : e.producer;
}
