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
// Scores are sums and ratios of floats (0.85 × idf / idf can come out a hair under 0.85):
// every threshold comparison allows this much rounding error.
const EPS = 1e-9;
const atLeast = (v, t) => v >= t - EPS;

// ---------- Text folding ----------

const SPECIAL = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i' };

/** Lower-case ASCII words: accents stripped, elided articles (d', l') dropped, apostrophes closed up. */
export function fold(s) {
  return foldRaw(String(s ?? ''));
}

const isApos = (c) => c === 39 || c === 0x2018 || c === 0x2019 || c === 0x2bc || c === 96 || c === 180;

// One pass over the decomposed string (the load folds tens of thousands of names).
function foldRaw(str) {
  const s = str.toLowerCase().normalize('NFD');
  let out = '';
  let wordLen = 0; // letters in the current output word
  let pendingSpace = false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    let ch = '';
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) ch = s[i];
    else if (c >= 0x300 && c <= 0x36f) continue; // combining accent
    else if (isApos(c)) {
      const next = s.charCodeAt(i + 1);
      // d'Yquem, l'Évangile: drop the elided article; Max's, Stag's: close up.
      if (wordLen === 1 && /[dlj]/.test(out[out.length - 1]) && next >= 97 && next <= 122) { out = out.slice(0, -1); wordLen = 0; }
      continue;
    } else if (SPECIAL[s[i]]) ch = SPECIAL[s[i]];
    if (!ch) { if (out) pendingSpace = true; wordLen = 0; continue; }
    if (pendingSpace) {
      if (out && out[out.length - 1] !== ' ') out += ' ';
      pendingSpace = false;
    }
    out += ch;
    wordLen++;
  }
  return out.trimEnd();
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
  const v = f.split(' ');
  for (let i = 0; i < v.length; i++) { const c = CANON.get(v[i]); if (c) v[i] = c; }
  return v;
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

// Producer words that say what kind of house it is: a fuzzy producer match is not
// trusted when the query says another kind ("Weingut Breba" is not "Bodegas Breca").
const HOUSE_KINDS = words('chateau domaine bodegas weingut tenuta tenute quinta cantina cantine schloss castello '
  + 'fattoria podere maison azienda herdade adega celler cascina estate winery vineyards vineyard cellars wines');

// Producer words long enough to be misread by OCR and still recognised.
const PRODUCER_PREFIXES = ['chateau', 'domaine', 'bodegas', 'weingut', 'tenuta', 'quinta', 'cantina', 'maison',
  'champagne', 'vineyards', 'winery', 'estate', 'cellars', 'fattoria', 'podere', 'castello', 'schloss'];

// Generic label words: never distinctive on their own.
const GENERIC = words('reserve reserva riserva gran grand grande cru crus classe classified premier '
  + 'cuvee brut vintage selection selezione special speciale old vines vieilles vignes superiore superieur '
  + 'classico blanc blanco bianco branco rouge rosso tinto rose rosado rosato red white sec secco seco dry '
  + 'extra private bin single vineyard signature collection limited edition label noble nature zero dosage '
  + 'demi doux sweet late harvest proprietary blend bottled estate tradition traditional prestige '
  + 'premium select first second third growth vin vino wine wines sparkling still');

// Descriptive words common in cuvée names: never enough to identify a wine without its producer.
const GENERIC_DESCRIPTORS = words('unoaked oaked organic barrel barrels fermented aged vine vines label black gold silver '
  + 'hill hills creek ridge river block lot heritage classic original icon reserve reserves bottle cellar cuvee '
  + 'velvet smooth bold rich crisp fresh light dark big little lady man king queen house the one two three');

// Label boilerplate: unmatched occurrences cost nothing.
const BOILERPLATE = words('grand vin mis en bouteille au chateau domaine propriete proprietaire recoltant '
  + 'appellation controlee controle protegee origine denominazione origen calificada controllata garantita '
  + 'tipica protetta geografica indicazione aoc aop doc docg igt igp do doca dop vdp qba ava wo '
  + 'product produce produced producer of by bottled imported importer contains sulfites sulphites '
  + 'alc vol ml cl l lt ltr liter litre litres liters bottle bouteille flasche botella '
  + 'france italy spain usa australia germany portugal argentina chile austria nz new zealand south africa '
  + 'vintage annata anada millesime jahrgang year wine vin vino wein estate port porto sherry madeira');

// Grape words: ignored in name matching unless the wine is named by its grapes.
const GRAPES = words('cabernet sauvignon merlot shiraz syrah pinot chardonnay '
  + 'riesling chenin semillon viognier marsanne roussanne grenache garnacha tempranillo nebbiolo sangiovese '
  + 'barbera dolcetto malbec carmenere zinfandel primitivo gamay mourvedre monastrell mataro petit verdot '
  + 'gewurztraminer gruner veltliner albarino alvarinho verdejo torrontes muscat moscato '
  + 'touriga tinta aglianico corvina glera trebbiano vermentino fiano greco furmint '
  + 'pinotage cinsault carignan carinena mencia graciano petite durif tannat blaufrankisch zweigelt '
  + 'sylvaner silvaner muller assyrtiko xinomavro nero montepulciano lambrusco '
  + 'cortese arneis garganega verdicchio picpoul colombard macabeo xarello parellada '
  + 'palomino pedro sercial verdelho bual malmsey cab sauv chard zin');

// Second words of grape names ("Sauvignon Blanc", "Pinot Noir"): grape words only after a grape.
const GRAPE_SECOND = words('blanc noir gris grigio franc meunier verdot sirah nacional roriz thurgau ximenez avola bianco');

// Varietals for the grape-conflict check: two-word names first, then single words.
// "cabernet", "sauvignon" and "pinot" alone are ambiguous ("cabernet*" is Cabernet
// Sauvignon or Franc: "Cabernet" on a US label is shorthand for Cabernet Sauvignon).
// Grapes that are also places or styles (Montepulciano, Lambrusco, Touriga…) are left out.
const VARIETAL_PAIRS = new Map(Object.entries({
  'cabernet sauvignon': 'cabernet sauvignon', 'cab sauv': 'cabernet sauvignon', 'cab sauvignon': 'cabernet sauvignon',
  'cabernet franc': 'cabernet franc', 'cab franc': 'cabernet franc',
  'sauvignon blanc': 'sauvignon blanc', 'fume blanc': 'sauvignon blanc', 'sauvignon gris': 'sauvignon gris',
  'pinot noir': 'pinot noir', 'pinot nero': 'pinot noir', 'pinot gris': 'pinot gris', 'pinot grigio': 'pinot gris',
  'pinot blanc': 'pinot blanc', 'pinot bianco': 'pinot blanc', 'pinot meunier': 'pinot meunier',
  'petite sirah': 'petite sirah', 'petite syrah': 'petite sirah', 'petit verdot': 'petit verdot',
  'chenin blanc': 'chenin blanc', 'gruner veltliner': 'gruner veltliner', 'grenache blanc': 'grenache blanc',
  'white zinfandel': 'zinfandel', 'muller thurgau': 'muller thurgau',
}));
const VARIETAL_WORDS = new Map(Object.entries({
  cabernet: 'cabernet*', cab: 'cabernet*', sauvignon: 'sauvignon*', pinot: 'pinot*',
  merlot: 'merlot', syrah: 'syrah', shiraz: 'syrah', chardonnay: 'chardonnay', chard: 'chardonnay',
  zinfandel: 'zinfandel', zin: 'zinfandel', primitivo: 'zinfandel', malbec: 'malbec', riesling: 'riesling',
  viognier: 'viognier', sangiovese: 'sangiovese', nebbiolo: 'nebbiolo', tempranillo: 'tempranillo',
  grenache: 'grenache', garnacha: 'grenache', mourvedre: 'mourvedre', monastrell: 'mourvedre', mataro: 'mourvedre',
  carignan: 'carignan', carignane: 'carignan', semillon: 'semillon', gewurztraminer: 'gewurztraminer',
  gamay: 'gamay', barbera: 'barbera', dolcetto: 'dolcetto', carmenere: 'carmenere', pinotage: 'pinotage',
  durif: 'petite sirah', tannat: 'tannat', chenin: 'chenin blanc', marsanne: 'marsanne', roussanne: 'roussanne',
  albarino: 'albarino', alvarinho: 'albarino', verdejo: 'verdejo', torrontes: 'torrontes', blaufrankisch: 'blaufrankisch',
  zweigelt: 'zweigelt', aglianico: 'aglianico', cinsault: 'cinsault', mencia: 'mencia', vermentino: 'vermentino',
  furmint: 'furmint', muscat: 'muscat', moscato: 'muscat', sylvaner: 'sylvaner', silvaner: 'sylvaner', counoise: 'counoise', valdiguie: 'valdiguie',
}));
// Ambiguous words and the varietals they may stand for.
const VARIETAL_FAMILY = {
  'cabernet*': ['cabernet sauvignon', 'cabernet franc'],
  'sauvignon*': ['sauvignon blanc', 'cabernet sauvignon', 'sauvignon gris'],
  'pinot*': ['pinot noir', 'pinot gris', 'pinot blanc', 'pinot meunier'],
};
const varietalsCompatible = (a, b) => a === b || (VARIETAL_FAMILY[a] || []).includes(b) || (VARIETAL_FAMILY[b] || []).includes(a)
  || (VARIETAL_FAMILY[a] && VARIETAL_FAMILY[b] && VARIETAL_FAMILY[a].some((v) => VARIETAL_FAMILY[b].includes(v)));

/**
 * Varietals named by a word list: [{ v, at: [positions] }]. Two-word names win
 * ("Cabernet Franc" is not Cabernet* + nothing); "Petite" alone is no grape.
 */
export function varietalsIn(toks) {
  const out = [];
  for (let k = 0; k < toks.length; k++) {
    const pair = k + 1 < toks.length ? VARIETAL_PAIRS.get(`${toks[k]} ${toks[k + 1]}`) : undefined;
    if (pair) { out.push({ v: pair, at: [k, k + 1] }); k++; continue; }
    const one = VARIETAL_WORDS.get(toks[k]);
    if (one) out.push({ v: one, at: [k] });
  }
  return out;
}

/** Which words of a wine name are grape names. "Pavillon Blanc" has none; "Sauvignon Blanc" is all grape. */
function grapeFlags(toks) {
  const g = toks.map((t) => GRAPES.has(t));
  for (let k = 1; k < toks.length; k++) if (!g[k] && GRAPE_SECOND.has(toks[k]) && g[k - 1]) g[k] = true;
  return g;
}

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

// Appellation words that don't tell one appellation from another ("Barolo DOCG",
// "Spring Mountain District", "Los Carneros"): left out of appellation keys.
const APP_NOISE = words('aoc aop ac doc docg igt igp do doca dop dpo ava vqa wo qba pdo pgi district los');

/** Appellation key words: "Spring Mountain District" → spring mountain; "Saint-Émilion Grand Cru" → saint emilion. */
export function appellationKey(s) {
  return tokens(s).filter((t) => !STOP.has(t) && !GENERIC.has(t) && !APP_NOISE.has(t));
}

// Broad appellations (state, county, multi-region AVAs): compatible with, but weaker
// than, a specific AVA inside them. Appellations named like a region of the table
// ("Napa Valley", "Sonoma County", "Paso Robles") count as broad too.
const BROAD_APPS = new Set(['california', 'north coast', 'central coast', 'sonoma county', 'napa county', 'columbia valley',
  'washington state', 'washington', 'oregon', 'willamette valley', 'new york', 'mendocino county', 'santa barbara county',
  'south eastern australia', 'south australia', 'western cape', 'coastal region', 'bourgogne', 'bordeaux',
  'bordeaux superieur', 'cotes rhone', 'languedoc', 'pays oc', 'vin france', 'toscana', 'rioja', 'champagne']);

// Well-known single vineyards whose names appear on many producers' labels.
const VINEYARD_WORDS = words('kalon tokalon beckstoffer georges crane eisele marthas piedras hopper stagecoach hyde hirsch '
  + 'rochioli durell bacigalupi sangiacomo pisoni garys rosella nacido fiddlestix shea klipsun champoux boushey '
  + 'sagemoor ritchie heintz dickerson morisoli bancroft dutton');

// Words of a wine name that come before "Vineyard", "Ranch" or "Vyd" name a vineyard.
const VINEYARD_MARKS = words('vineyard vineyards ranch vyd vineyd');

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

/**
 * Producer tokens without articles: { all (producer words kept), core (producer words removed), weak }.
 * A name that is nothing but producer words and articles keeps its last word
 * ("Domaine de l'A" → core ['a'], "Dei" → ['dei']). weak: the core is only
 * short words (letters, numbers: "Domaine A", "Vineyard 29", "K5"), or empty
 * ("Château" alone): such a name is matched only as a whole (see producerScore).
 */
export function producerTokens(producer) {
  const toks = tokens(producer);
  let all = toks.filter((t) => !STOP.has(t));
  let core = all.filter((t) => !PRODUCER_WORDS.has(t));
  if (!core.length) {
    const rest = toks.filter((t) => !PRODUCER_WORDS.has(t));
    if (rest.length) {
      const last = rest[rest.length - 1];
      core = [last];
      all = toks.filter((t, k) => !STOP.has(t) || (t === last && k === toks.lastIndexOf(last)));
    }
  }
  const weak = !core.length || core.every((t) => t.length <= 2 || isNumeric(t) || STOP.has(t));
  return { all, core, weak };
}

/** Wine-name tokens without articles. */
export function wineTokens(wine) {
  const t = tokens(wine).filter((w) => !STOP.has(w));
  const u = t.filter((w) => !PRODUCER_WORDS.has(w)); // "Le Pauillac de Château Latour"
  return u.length ? u : t;
}

// Producer words that name a different business, not a spelling: "Dujac Fils & Père"
// (the négociant) is not "Domaine Dujac". Kept, sorted, in the identity.
const KIN_WORDS = words('fils pere freres hijos herederos hermanos hnos sons son');

/**
 * Identity used for de-duplication: folded producer core + wine + type + appellation
 * (or region). The appellation keeps apart unrelated estates whose names fold the same
 * (Château de Seguin in Bordeaux Supérieur, Château Seguin in Pessac-Léognan).
 *
 * The producer part drops house words ("Domaine Dujac" = "Dujac") but keeps family
 * words ("Dujac Fils & Père" ≠ "Domaine Dujac"). The wine part drops only articles
 * and house words repeated from the producer's name ("Le Pauillac de Château Latour"
 * = "Pauillac de Latour"): every other word distinguishes a wine, house words
 * included — "Vineyard Selection" ≠ "Cellar Selection", "Oakville Estate" ≠
 * "Oakville", "Chablis Domaine" ≠ "Chablis" — and so do producer-name words
 * ("Ségla" is Rauzan-Ségla's second wine).
 */
export function identityKey(e) {
  const pt = producerTokens(e.producer);
  const prodToks = tokens(e.producer);
  const kin = [...new Set(prodToks.filter((t) => KIN_WORDS.has(t)))].sort();
  const house = new Set(prodToks.filter((t) => PRODUCER_WORDS.has(t)));
  const wine = tokens(e.wine).filter((t) => !STOP.has(t) && !house.has(t));
  return `${[...pt.core, ...kin].join(' ')}|${wine.join(' ')}|${e.type}|${fold(e.appellation || e.region)}`;
}

/** URL-safe slug of a string (id compression in the built file). */
export function slugify(s) {
  return fold(s).replace(/ /g, '-');
}

/** The usual hand-made id slug: accents stripped, every other run of non-letters a hyphen ("d-issan"). */
export function plainSlug(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[ßæœø]/g, (c) => SPECIAL[c]).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** slugify(`${producer} ${wine}`), cheaply. */
function idSlug(producer, wine) {
  const a = fold(producer);
  const b = fold(wine);
  return (b ? (a ? `${a} ${b}` : b) : a).replace(/ /g, '-');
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

/** Id of row r of the built file: a string, or a prefix number: n ≥ 0 → prefix + idSlug, n < 0 → prefix(-n - 1) + plainSlug. */
function rowId(r, S) {
  const idv = r[5];
  if (typeof idv === 'string') return idv;
  const producer = S.producers[r[0]];
  const wine = S.wines[r[1]];
  return idv >= 0 ? S.idPrefixes[idv] + idSlug(producer, wine) : S.idPrefixes[-idv - 1] + plainSlug(`${producer} ${wine}`);
}

/** Entry object (source schema) for row r of the built file. */
function decodeRow(r, S) {
  // [producer#, wine#, flags, from, to, id|idPrefix#, country#, region#, appellation#|-1, grapes#[]|0, peak|0, aliases]
  // (trailing empty values are left out)
  const producer = S.producers[r[0]];
  const wine = S.wines[r[1]];
  const f = r[2];
  const e = { id: rowId(r, S), producer, wine };
  if (r[11]) e.aliases = r[11].slice();
  e.country = S.countries[r[6]];
  e.region = S.regions[r[7]];
  if (r[8] >= 0) e.appellation = S.appellations[r[8]];
  e.type = TYPES[f & 7];
  if (r[9]) e.grapes = r[9].map((g) => S.grapes[g]);
  e.tier = TIERS[(f >> 3) & 3];
  if ((f >> 7) & 1) e.nv = true;
  e.from = r[3];
  e.to = r[4];
  if (r[10]) e.peak = r[10].slice();
  const vq = (f >> 8) & 15;
  if (vq) e.vq = VQ_KEYS[vq - 1];
  e.conf = CONF[(f >> 5) & 3];
  return e;
}

/**
 * Index the built JSON (see tools/winedb-build.mjs) for matching. Entry
 * objects are only created when asked for (db.entry(i), db.entries), which
 * keeps the load fast. Throws on an unknown format.
 */
export function parseWineDb(json) {
  const data = typeof json === 'string' ? JSON.parse(json) : json;
  if (!data || data.format !== FORMAT || data.v !== FORMAT_VERSION || !Array.isArray(data.rows) || !data.strings) {
    throw new Error('Unrecognised wine reference file');
  }
  const S = data.strings;
  const rows = data.rows;
  const n = rows.length;
  const src = {
    n,
    producers: S.producers,
    producerOf: new Int32Array(n),
    wines: S.wines,
    wineOf: new Int32Array(n),
    places: [],
    placeOf: new Int32Array(n),
    flags: new Uint16Array(n),
    aliases: (i) => rows[i][11] || null,
    decode: (i) => decodeRow(rows[i], S),
    idOf: (i) => rowId(rows[i], S),
    trusted: true, // the build already dropped useless aliases
  };
  const placeIds = new Map();
  for (let i = 0; i < n; i++) {
    const r = rows[i];
    src.producerOf[i] = r[0];
    src.wineOf[i] = r[1];
    src.flags[i] = r[2];
    const a = r[8] ?? -1;
    const key = (r[6] * 8192 + r[7]) * 65536 + a + 1;
    let pl = placeIds.get(key);
    if (pl === undefined) {
      pl = src.places.length;
      src.places.push({ country: S.countries[r[6]], region: S.regions[r[7]], appellation: a >= 0 ? S.appellations[a] : '' });
      placeIds.set(key, pl);
    }
    src.placeOf[i] = pl;
  }
  return makeIndex(src, { built: data.built || '' });
}

/** Index entries already in the source schema (tests, the build script). */
export function buildIndex(entries, meta = {}) {
  const n = entries.length;
  const intern = (list, ids, v) => {
    let k = ids.get(v);
    if (k === undefined) { k = list.length; list.push(v); ids.set(v, k); }
    return k;
  };
  const src = {
    n, producers: [], producerOf: new Int32Array(n), wines: [], wineOf: new Int32Array(n), places: [],
    placeOf: new Int32Array(n), flags: new Uint16Array(n),
    aliases: (i) => entries[i].aliases || null,
    decode: (i) => entries[i],
    idOf: (i) => entries[i].id,
  };
  const pIds = new Map();
  const wIds = new Map();
  const plIds = new Map();
  for (let i = 0; i < n; i++) {
    const e = entries[i];
    src.producerOf[i] = intern(src.producers, pIds, e.producer);
    src.wineOf[i] = intern(src.wines, wIds, e.wine);
    const key = `${e.country}|${e.region}|${e.appellation || ''}`;
    let pl = plIds.get(key);
    if (pl === undefined) {
      pl = src.places.length;
      src.places.push({ country: e.country, region: e.region, appellation: e.appellation || '' });
      plIds.set(key, pl);
    }
    src.placeOf[i] = pl;
    src.flags[i] = TYPES.indexOf(e.type) | (TIERS.indexOf(e.tier) << 3) | (e.nv ? 1 << 7 : 0);
  }
  return makeIndex(src, meta);
}

function makeIndex(src, meta) {
  const n = src.n;
  const places = new Set(PLACES);
  const placeTokens = (s) => {
    if (!s) return [];
    const v = tokens(s).filter((t) => !STOP.has(t) && !GENERIC.has(t) && t.length > 2 && !isNumeric(t));
    for (const t of v) places.add(t);
    return v;
  };
  // { country, places } per distinct country/region/appellation.
  const placeInfo = src.places.map((p) => {
    placeTokens(p.country);
    const words = (v) => tokens(v).filter((t) => !STOP.has(t));
    return {
      country: countryKey(p.country),
      places: new Set([...placeTokens(p.region), ...placeTokens(p.appellation)]),
      // every word of the appellation and region (with "Saint", "Supérieur"…), for tie-breaks
      app: new Set(words(p.appellation)),
      all: new Set([...words(p.region), ...words(p.appellation)]),
      // appellation key (appellationKey) and whether it is broad: set below
      appToks: p.appellation ? appellationKey(p.appellation) : [],
      appKey: '',
      broad: true,
    };
  });
  // Appellations by first key word, longest first, for finding them in a query;
  // broad: no appellation, a broad one, or one named like a region of the table.
  const regionKeys = new Set(src.places.map((p) => appellationKey(p.region).join(' ')));
  const appIndex = new Map();
  for (const pl of placeInfo) {
    pl.appKey = pl.appToks.join(' ');
    pl.broad = !pl.appKey || regionKeys.has(pl.appKey) || BROAD_APPS.has(pl.appKey);
    if (!pl.appKey) continue;
    const list = appIndex.get(pl.appToks[0]);
    if (!list) appIndex.set(pl.appToks[0], [pl]);
    else if (!list.some((o) => o.appKey === pl.appKey)) list.push(pl);
  }
  for (const list of appIndex.values()) list.sort((a, b) => b.appToks.length - a.appToks.length);
  for (const t of NOT_PLACES) places.delete(t);

  // Producer and wine-name word lists, one per distinct string.
  // weak: matched only as a whole name (producerTokens); its key keeps the articles so
  // "Domaine A" and "Domaine de l'A" stay apart. allPlace: every word is a place or a
  // generic word ("Château Margaux", "Château Saint-Georges", "Domaine de la Côte").
  // kinds: the producer words that say what kind of house it is (Château, Bodegas…).
  const prodInfo = src.producers.map((producer) => {
    const { all, core, weak } = producerTokens(producer);
    const key = weak ? tokens(producer).filter((t) => !PRODUCER_WORDS.has(t)).join(' ') || all.join(' ') : core.join(' ');
    return {
      all, core, key, weak, wkey: weak ? key.split(' ') : null, compact: core.length > 1 && !weak ? core.join('') : '', prefixed: all.length > core.length,
      allPlace: false, // set below, once the producer words are counted
      kinds: all.filter((t) => HOUSE_KINDS.has(t)),
    };
  });
  const byKey = new Map(); // folded wine words → shared info
  const wineInfo = src.wines.map((wine) => {
    const toks = wineTokens(wine);
    const key = toks.join(' ');
    let wi = byKey.get(key);
    if (!wi) {
      wi = { toks, key, count: 0, mult: undefined, core: undefined, coreKey: '', distinctive: undefined };
      byKey.set(key, wi);
    }
    return wi;
  });
  // Word weights, worked out on first use: grape words are optional in a named cuvée
  // ("Bin 389 Cabernet Shiraz"); generic and place words count half unless the name is
  // nothing else ("Gran Reserva"); core: the words that could identify it on their own.
  const detail = (wi) => {
    if (wi.mult === undefined) {
      const { toks } = wi;
      const g = grapeFlags(toks);
      const allGrape = toks.length > 0 && g.every(Boolean);
      const weak = toks.map((t) => GENERIC.has(t) || places.has(t));
      const allWeak = weak.every((v, k) => v || g[k]);
      wi.mult = toks.map((t, k) => (g[k] && !allGrape ? 0 : weak[k] && !allWeak ? 0.5 : 1));
      wi.core = toks.filter((t, k) => !g[k] && !weak[k] && !isNumeric(t));
      wi.coreKey = wi.core.join(' ');
    }
    return wi;
  };
  const wine = (i) => detail(W[i]);

  const P = new Array(n);
  const W = new Array(n);
  const ctx = new Array(n);
  const A = new Array(n); // alias word lists, or undefined
  const type = new Uint8Array(n);
  const tier = new Uint8Array(n);
  const nv = new Uint8Array(n);
  const postings = new Map();
  const add = (t, i) => {
    const p = postings.get(t);
    if (!p) postings.set(t, [i]);
    else if (p[p.length - 1] !== i) p.push(i);
  };
  const groups = new Map(); // folded producer → entry ids
  for (let i = 0; i < n; i++) {
    const f = src.flags[i];
    type[i] = f & 7;
    tier[i] = (f >> 3) & 3;
    nv[i] = (f >> 7) & 1;
    ctx[i] = placeInfo[src.placeOf[i]];
    const pi = prodInfo[src.producerOf[i]];
    P[i] = pi;
    const g = groups.get(pi.key);
    if (g) g.push(i); else groups.set(pi.key, [i]);
    for (const t of pi.core) add(t, i);
    if (pi.compact) add(pi.compact, i);
    const wi = wineInfo[src.wineOf[i]];
    W[i] = wi;
    wi.count++;
    const aliases = src.aliases(i);
    if (aliases) {
      const al = [];
      for (const a of aliases) {
        const sig = tokens(a).filter((t) => !STOP.has(t) && !PRODUCER_WORDS.has(t));
        if (!sig.length) continue;
        if (!src.trusted && aliasUseless(a, { producer: src.producers[src.producerOf[i]], wine: src.wines[src.wineOf[i]] }, places)) continue;
        al.push(sig);
        for (const t of sig) add(t, i);
      }
      if (al.length) A[i] = al;
    }
  }

  // A word is a place for producer matching when more wines come from a place of that
  // name than have it in their producer's name: "Margaux" is, "Latour" is not
  // (Latour-de-France), nor a producer word that slipped into an appellation field.
  const placeCount = new Map();
  const prodCount = new Map();
  {
    const perPlace = new Uint32Array(placeInfo.length);
    for (let i = 0; i < n; i++) {
      perPlace[src.placeOf[i]]++;
      for (const t of P[i].core) prodCount.set(t, (prodCount.get(t) || 0) + 1);
    }
    placeInfo.forEach((pl, k) => { for (const t of pl.places) placeCount.set(t, (placeCount.get(t) || 0) + perPlace[k]); });
  }
  const placeWord = (t) => places.has(t) && (PLACES.includes(t) || (placeCount.get(t) || 0) > (prodCount.get(t) || 0));
  // Names made only of places and common label words ("Château Margaux", "Le Grand Noir")
  // need the whole name (see producerScore).
  for (const pi of prodInfo) {
    pi.allPlace = !pi.weak && pi.core.every((t) => placeWord(t) || GENERIC.has(t) || NOT_PLACES.includes(t) || GRAPES.has(t) || GRAPE_SECOND.has(t));
  }

  // Computed on first use, to keep the load short:
  // how many entries have each wine-name word,
  let wineDfCache = null;
  const wineDf = () => {
    if (!wineDfCache) {
      wineDfCache = new Map();
      for (const wi of byKey.values()) {
        if (!wi.count) continue;
        for (const t of new Set(wi.toks)) wineDfCache.set(t, (wineDfCache.get(t) || 0) + wi.count);
      }
    }
    return wineDfCache;
  };
  // whether a word is known at all,
  const known = (t) => postings.has(t) || wineDf().has(t);
  // inverse document frequency of an identity word,
  const idfCache = new Map();
  const idf = {
    get(t) {
      let v = idfCache.get(t);
      if (v === undefined) {
        const df = (postings.get(t)?.length || 0) + (wineDf().get(t) || 0);
        v = df ? Math.log(1 + n / df) : 1;
        idfCache.set(t, v);
      }
      return v;
    },
  };
  // whether a wine name identifies one entry on its own ("Grange", "Pavillon Rouge"),
  //   its distinctive words being on no other wine ("Casillero del Diablo" yes, "Pavillon" no),
  let coreCounts = null;
  const distinctive = (w) => {
    if (w.distinctive === undefined) {
      detail(w);
      if (!coreCounts) {
        coreCounts = new Map();
        for (const v of byKey.values()) if (v.count && detail(v).core.length) coreCounts.set(v.coreKey, (coreCounts.get(v.coreKey) || 0) + v.count);
      }
      w.distinctive = w.core.length > 0 && coreCounts.get(w.coreKey) === 1 && w.core.join('').length >= 6
        && w.core.every((t) => !PRODUCER_WORDS.has(t) && !GENERIC_DESCRIPTORS.has(t) && !NOT_PLACES.includes(t));
    }
    return w.distinctive;
  };
  // the words of a multi-wine producer's cuvée names,
  const sibCache = new Map();
  const siblingWords = (key) => {
    let s = sibCache.get(key);
    if (s === undefined) {
      const ids = groups.get(key);
      s = null;
      if (ids && ids.length > 1) {
        s = new Set();
        // Grape words count only where they name the wine ("Shiraz Cabernet", not "Bin 389 Cabernet Shiraz").
        for (const i of ids) wine(i).toks.forEach((t, k) => { if (W[i].mult[k] > 0) s.add(t); });
      }
      sibCache.set(key, s);
    }
    return s;
  };
  // entries whose wine name identifies them on its own, by word,
  let winePostCache = null;
  const winePostings = () => {
    if (!winePostCache) {
      winePostCache = new Map();
      for (let i = 0; i < n; i++) {
        if (!distinctive(W[i])) continue;
        for (const t of wine(i).core) {
          const p = winePostCache.get(t);
          if (p) p.push(i); else winePostCache.set(t, [i]);
        }
      }
    }
    return winePostCache;
  };
  // the appellation keys and wine words of a producer's wines (for appellation specificity),
  const groupAppCache = new Map();
  const groupApps = (key) => {
    let g = groupAppCache.get(key);
    if (!g) {
      g = (groups.get(key) || []).map((i) => ({ app: ctx[i].appKey, toks: W[i].toks }));
      groupAppCache.set(key, g);
    }
    return g;
  };
  // the varietals an entry names: those of its wine name, else its one grape (or none),
  const varCache = new Map();
  const varietalsOf = (i) => {
    let v = varCache.get(i);
    if (v === undefined) {
      const named = varietalsIn(W[i].toks).map((x) => x.v);
      if (named.length) v = { list: named, fromName: true };
      else {
        const g = entry(i).grapes || [];
        const one = g.length === 1 ? varietalsIn(tokens(g[0])).map((x) => x.v) : [];
        v = one.length ? { list: one, fromName: false } : null;
      }
      varCache.set(i, v);
    }
    return v;
  };
  // the words that name single vineyards in wine names ("Kalon" of "To Kalon Vineyard"),
  let vineyardCache = null;
  const vineyardWords = () => {
    if (!vineyardCache) {
      vineyardCache = new Set(VINEYARD_WORDS);
      for (const w of src.wines) {
        const t = tokens(w);
        for (let k = 1; k < t.length; k++) {
          if (!VINEYARD_MARKS.has(t[k])) continue;
          for (let j = k - 1; j >= Math.max(0, k - 2); j--) {
            const v = t[j];
            if (STOP.has(v) || v === 'to') continue;
            if (GENERIC.has(v) || GENERIC_DESCRIPTORS.has(v) || GRAPES.has(v) || GRAPE_SECOND.has(v) || PRODUCER_WORDS.has(v)
              || NOT_PLACES.includes(v) || v.length < 3 || isNumeric(v)) break;
            vineyardCache.add(v);
          }
        }
      }
    }
    return vineyardCache;
  };
  // the producer's eponymous wine (wine ""), if any,
  const gvCache = new Map();
  const grandVin = (key) => {
    if (!gvCache.has(key)) gvCache.set(key, (groups.get(key) || []).find((i) => W[i].toks.length === 0) ?? null);
    return gvCache.get(key);
  };
  // and the vocabulary by length, for fuzzy lookups: [token, mask, token, mask, …].
  let byLenCache = null;
  const byLen = () => {
    if (!byLenCache) {
      byLenCache = [];
      const vocab = new Set([...postings.keys(), ...wineDf().keys()]);
      for (const t of vocab) {
        if (t.length < 5 || isNumeric(t)) continue;
        (byLenCache[t.length] ||= []).push(t, charMask(t));
      }
    }
    return byLenCache;
  };

  const cache = new Array(n);
  const entry = (i) => cache[i] || (cache[i] = src.decode(i));
  let all = null;
  let idIndex = null; // id → entry number, made on the first byId (ids only, no entry objects)
  return {
    n, meta, places, placeWord, P, W, A, ctx, type, tier, nv, postings, winePostings, known, idf, groups, siblingWords, byLen, distinctive, grandVin, wine,
    appIndex, groupApps, varietalsOf, vineyardWords,
    /** Entry object i (created on first use). */
    entry,
    /** Entry with this id, or null. O(1) after a one-off pass over the ids on first use. */
    byId(id) {
      if (!idIndex) { idIndex = new Map(); for (let i = 0; i < n; i++) idIndex.set(src.idOf(i), i); }
      const i = idIndex.get(id);
      return i === undefined ? null : entry(i);
    },
    /** All entries (creates every object: for tests and tools, not the app's hot path). */
    get entries() {
      if (!all) { all = new Array(n); for (let i = 0; i < n; i++) all[i] = entry(i); }
      return all;
    },
  };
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

const COLOUR_WORDS = {
  white: ['blanc', 'white', 'bianco', 'blanco', 'branco'],
  red: ['rouge', 'red', 'rosso', 'tinto'],
  rose: ['rose', 'rosado', 'rosato'],
};

/** Query words from the app's fields. Producer and name words are identity words; grape words follow them. */
function makeQuery(fields) {
  const q = [];
  const push = (s) => { for (const t of tokens(s)) q.push(t); };
  push(fields.producer);
  const nProd = q.length;
  push(fields.name);
  const ident = q.length;
  push(fields.varietal);
  const vEnd = q.length;
  // The wine's colour can stand for a colour word in a cuvée name (a white Haut-Brion is "Blanc").
  const type = queryType(fields.type);
  if (type && COLOUR_WORDS[type]) q.push(...COLOUR_WORDS[type]);
  const places = new Set();
  for (const s of [fields.region, fields.appellation]) for (const t of tokens(s)) if (!STOP.has(t)) places.add(t);
  // The appellation and region fields can fill the place words of a wine name
  // ("Merlot" + appellation "Howell Mountain" is "Howell Mountain Merlot"), exactly and
  // only words of the entry's own appellation or region (see cover's placeOk).
  const pStart = q.length;
  for (const t of places) q.push(t);
  const content = [];
  for (let k = 0; k < ident; k++) if (!STOP.has(q[k])) content.push(k);
  return {
    q,
    ident,
    vEnd,
    pStart,
    nProd,
    appField: [fields.appellation, fields.region].map((v) => tokens(v).filter((t) => !STOP.has(t))),
    content,
    places,
    country: fields.country ? countryKey(fields.country) : '',
    type,
    prodCore: producerTokens(fields.producer || '').core,
    vintage: fields.vintage,
  };
}

// Grape names as people shorten them.
const SHORTHAND = { cab: 'cabernet', sauv: 'sauvignon', chard: 'chardonnay', zin: 'zinfandel' };

/** For each query word: Map(vocabulary word → similarity) for its exact and fuzzy hits. */
function expand(query, db) {
  const sims = new Map();
  const producerish = new Set();
  const own = new Set(query.q.slice(0, query.pStart));
  for (const t of query.q) {
    if (sims.has(t)) continue;
    // (words only of the appellation and region fields: exact, and they bring in no candidates)
    if (!own.has(t)) { sims.set(t, new Map([[t, 1]])); continue; }
    const m = new Map();
    const isKnown = db.known(t);
    if (isKnown) m.set(t, 1);
    if (SHORTHAND[t]) m.set(SHORTHAND[t], 1);
    const k = allowedEdits(t.length);
    // Label words ("Classé", "Supérieur") are read as themselves, never as a near-miss name.
    const common = GENERIC.has(t) || BOILERPLATE.has(t) || GRAPES.has(t) || PRODUCER_WORDS.has(t) || STOP.has(t) || PLACES.includes(t);
    if (k && !isNumeric(t) && !isKnown && !common) {
      const vocab = db.byLen();
      const mask = charMask(t);
      for (let L = t.length - k; L <= t.length + k; L++) {
        const bucket = vocab[L];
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
    // A misread producer word ("Chatcau"): read it as that word.
    if (!isKnown && !common && t.length >= 5) {
      for (const pw of PRODUCER_PREFIXES) {
        if (Math.abs(pw.length - t.length) <= 1 && editDistance(t, pw, 1) <= 1) { m.set(pw, 0.85); producerish.add(t); break; }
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
  return { sims, joins, producerish };
}

/**
 * Query words and their expansions, with what the producer field says:
 * evidence (positions of its distinctive words: not articles, producer, generic,
 * label, grape or place words; "Tempier" in "Domaine Tempier", not "Bandol"),
 * kinds (Château, Bodegas…) and exactFrom (where near-misses stop counting as
 * producer words: the name field, when the producer field names something).
 */
function prepare(fields, db) {
  const query = makeQuery(fields || {});
  if (!query.ident) return null;
  const x = expand(query, db);
  const evidence = [];
  for (let k = 0; k < query.nProd; k++) {
    const t = query.q[k];
    if (STOP.has(t) || PRODUCER_WORDS.has(t) || x.producerish.has(t) || GENERIC.has(t) || BOILERPLATE.has(t) || GRAPES.has(t)
      || db.placeWord(t) || isYear(t) || isSizeOrAlc(t)) continue;
    evidence.push(k);
  }
  const kinds = [];
  for (let k = 0; k < (query.nProd || query.ident); k++) {
    const t = query.q[k];
    if (HOUSE_KINDS.has(t)) kinds.push(t);
    else if (x.producerish.has(t)) for (const w of x.sims.get(t).keys()) if (HOUSE_KINDS.has(w)) kinds.push(w);
  }
  query.evidence = evidence;
  query.kinds = kinds;
  query.exactFrom = evidence.length ? query.nProd : Infinity;
  query.prodWords = new Set(query.q.slice(0, query.nProd));
  query.apps = namedAppellations(query, db);
  // Varietals the label names (producer, name and grape fields), with their query positions.
  const vtoks = query.q.slice(0, query.vEnd);
  query.varietals = varietalsIn(vtoks);
  return { query, x };
}

/**
 * Appellations the query names: in its appellation and region fields, and as a
 * run of identity words ("Duckhorn Howell Mountain Merlot"), longest first
 * ("Green Valley of Russian River Valley" is not also Russian River Valley).
 * [{ key, toks, broad, pos }]: pos holds the identity positions (none for the fields).
 * Runs in the producer field don't count when there is a name field.
 */
function namedAppellations(query, db) {
  const out = [];
  const seen = new Set();
  const scan = (toks, posOf) => {
    for (let s = 0; s < toks.length; s++) {
      const list = db.appIndex.get(toks[s]);
      if (!list) continue;
      for (const pl of list) {
        const n = pl.appToks.length;
        if (s + n > toks.length || !pl.appToks.every((t, k) => toks[s + k] === t)) continue;
        // A place word of the producer field is part of a name ("Kindzmarauli Marani",
        // "Chalk Hill Estate") when the name field has words of its own.
        const inProducer = posOf && query.nProd < query.ident && posOf[s + n - 1] < query.nProd;
        if (!seen.has(pl.appKey) && !inProducer) {
          seen.add(pl.appKey);
          out.push({ key: pl.appKey, toks: pl.appToks, broad: pl.broad, pos: posOf ? pl.appToks.map((_, k) => posOf[s + k]) : null });
        }
        s += n - 1;
        break;
      }
    }
  };
  for (const f of query.appField) scan(f.filter((t) => !GENERIC.has(t) && !APP_NOISE.has(t)), null);
  const pos = query.content.filter((k) => !GENERIC.has(query.q[k]) && !APP_NOISE.has(query.q[k]));
  scan(pos.map((k) => query.q[k]), pos);
  return out;
}

/** Whether `inner` occurs as a run of words in `outer`. */
function hasRun(outer, inner) {
  if (!inner.length || inner.length > outer.length) return false;
  for (let s = 0; s + inner.length <= outer.length; s++) if (inner.every((t, k) => outer[s + k] === t)) return true;
  return false;
}

/**
 * Appellation specificity: a specific AVA or sub-region the query names should be
 * the entry's. Returns { adj, block, why }. An entry with that appellation, or whose
 * wine name carries it, or with an appellation inside it, gains; an entry with a
 * broad appellation ("Napa Valley") or a different specific one loses, and can't be
 * a confident match when another of the producer's wines has the named appellation
 * (then it is probably the wrong bottling).
 */
function appellationFit(i, query, db) {
  const p = db.P[i];
  const specific = query.apps.filter((a) => !a.broad);
  if (!specific.length) return null;
  const c = db.ctx[i];
  const wt = db.W[i].toks;
  const al = db.A[i] || [];
  const carries = (toks, app, a) => app === a.key || hasRun(toks, a.toks);
  if (specific.some((a) => a.key === c.appKey || hasRun(c.appToks, a.toks) || hasRun(wt, a.toks) || al.some((x) => hasRun(x, a.toks)))) {
    return { adj: 0.06, block: false, why: 'specific appellation agrees +0.06' };
  }
  // (a place of the producer's own name is no evidence against it: "Chalk Hill Estate")
  const named = specific.filter((a) => !(a.pos && a.toks.every((t) => p.core.includes(t))));
  if (!named.length) return null;
  const sibling = db.groupApps(p.key).some((g) => named.some((a) => carries(g.toks, g.app, a)));
  const broad = c.broad || named.some((a) => hasRun(a.toks, c.appToks));
  const what = `${named.map((a) => a.key).join(', ')} vs ${c.appKey || 'no appellation'}`;
  if (sibling) return { adj: -0.3, block: true, why: `appellation ${what}: another wine of this producer has it −0.3` };
  return broad ? { adj: -0.04, block: false, why: `appellation ${what} (broader) −0.04` }
    : { adj: -0.1, block: false, why: `appellation ${what} −0.1` };
}

/**
 * Grape conflict: the label names a varietal and the entry's wine name (or its one
 * grape) names another. Blends and proprietary names without a varietal never
 * conflict, nor do grape words of the producer's name; a label naming several grapes
 * (a back label's blend) conflicts only when none fits.
 */
function grapeConflict(i, query, db) {
  if (!query.varietals.length) return null;
  const core = db.P[i].core;
  const q = query.varietals.filter((v) => !v.at.every((k) => core.includes(query.q[k]))).map((v) => v.v);
  if (!q.length) return null;
  const e = db.varietalsOf(i);
  if (!e) return null;
  if (q.some((a) => e.list.some((b) => varietalsCompatible(a, b)))) return null;
  return { why: `grape ${[...new Set(q)].join(', ')} vs ${e.list.join(', ')}${e.fromName ? '' : ' (its grape)'} −0.3` };
}

/**
 * Whether a path's used query words explain the producer field: at least one of
 * its distinctive words ("Domaine Tempier" is not Domaine de l'A), all of them
 * for a producer that is only short words.
 */
function explainsProducer(used, query, weak) {
  const ev = query.evidence;
  if (!ev.length) return true;
  return weak ? ev.every((k) => used[k]) : ev.some((k) => used[k]);
}

function simOf(x, qt, et) {
  if (qt === et) return 1;
  const m = x.sims.get(qt);
  return (m && m.get(et)) || 0;
}

/**
 * Match entry words against unused query words (positions < limit), marking
 * those used. Returns the idf-weighted coverage 0..1 (mult: per-word weight;
 * 0 = optional) and how many optional words were missing. Words in `skip` are
 * left out (already accounted for). Query words at positions ≥ exactFrom count
 * only when they are the same word (not a near-miss), and not at all for entry
 * words for which placey() is true. Words of the appellation and region fields
 * (positions ≥ query.pStart) count only exactly, and only for entry words in placeOk.
 */
function cover(toks, mult, query, x, used, limit, idf, fuzzy, skip, exactFrom = Infinity, placey = null, placeOk = null) {
  let got = 0;
  let total = 0;
  let softMissing = 0;
  let missing = 0;
  let prevQ = -1; // query position of the previous entry word
  for (let k = 0; k < toks.length; k++) {
    const et = toks[k];
    if (skip && skip.includes(et)) continue;
    const m = mult ? mult[k] : 1;
    const own = placey && placey(et) ? Math.min(exactFrom, limit) : limit; // place words only from the producer field
    const soft = m === 0;
    const w = m * (idf.get(et) || 1);
    total += w;
    let best = 0;
    let bi = -1;
    for (let i = 0; i < own; i++) {
      if (used[i]) continue;
      if (i >= query.pStart && !(placeOk && placeOk.has(et))) continue; // place fields: the entry's own places
      const s = simOf(x, query.q[i], et);
      if (s < 1 && (i >= exactFrom || i >= query.pStart)) continue; // near-misses only within the producer field
      if (s > best) { best = s; bi = i; if (s === 1) break; }
    }
    // "Cabernet" (or "Cab") alone is shorthand for Cabernet Sauvignon.
    if (bi < 0 && et === 'sauvignon' && k > 0 && toks[k - 1] === 'cabernet' && prevQ >= 0
      && (query.q[prevQ] === 'cabernet' || query.q[prevQ] === 'cab') && query.q[prevQ + 1] !== 'franc') {
      got += w;
      prevQ = -1;
      continue;
    }
    prevQ = bi;
    if (bi >= 0) {
      used[bi] = 1;
      got += w * best;
      if (best < 1) fuzzy.push(`${query.q[bi]}→${et}`);
    } else {
      missing++;
      if (soft) softMissing++;
    }
  }
  return { cov: total ? got / total : 1, softMissing, missing };
}

const KIND_SAME = { tenute: 'tenuta', cantine: 'cantina', vineyard: 'vineyards', cellar: 'cellars', wine: 'wines', bodega: 'bodegas' };
const sameKind = (a, b) => (KIND_SAME[a] || a) === (KIND_SAME[b] || b);
/** The query says one kind of house (Weingut) and the producer is another (Bodegas). */
const kindConflict = (p, query) => query.kinds.length > 0 && p.kinds.length > 0
  && !p.kinds.some((k) => query.kinds.some((q) => sameKind(k, q)));

/** A word of a producer's name that few producers share and that is no place or label word ("Beaucaillou"). */
const rareNameWord = (t, db) => t.length >= 4 && !db.placeWord(t) && !GENERIC.has(t) && !NOT_PLACES.includes(t)
  && !GRAPES.has(t) && (db.postings.get(t)?.length || 0) <= 6;

/**
 * Producer coverage 0..1 for entry i, honouring place-name producers ("Château Margaux")
 * and names that are only short words ("Domaine A"). Near-misses (OCR noise) count only
 * in the producer field when it names something, and not when the query says another
 * kind of house.
 */
function producerScore(i, query, x, db, used, fuzzy) {
  const p = db.P[i];
  const lim = query.ident;
  const exactFrom = query.exactFrom;
  const near = (k, t) => {
    const s = simOf(x, query.q[k], t);
    return s >= 1 || (s > 0 && k < exactFrom && !kindConflict(p, query));
  };
  if (p.weak) {
    // "Domaine A", "Vineyard 29", "Dei": the whole name, exactly, articles included and
    // no other article before it ("Domaine A" is not "Domaine de l'A"), in the producer
    // field (anywhere when there is none), with one of its producer words if it has any.
    if (!p.core.length) return 0;
    const end = query.nProd || lim;
    const need = p.wkey;
    let at = -1;
    for (let s = 0; s + need.length <= end && at < 0; s++) {
      if (need.every((t, k) => !used[s + k] && query.q[s + k] === t) && !(s > 0 && STOP.has(query.q[s - 1]))) at = s;
    }
    if (at < 0) return 0;
    const pw = p.all.filter((t) => PRODUCER_WORDS.has(t));
    let pk = -1;
    if (pw.length) {
      for (let k = 0; k < end && pk < 0; k++) if (!used[k] && pw.some((t) => simOf(x, query.q[k], t) > 0)) pk = k;
      if (pk < 0) return 0;
      used[pk] = 1;
    }
    for (let k = 0; k < need.length; k++) used[at + k] = 1;
    return 1;
  }
  if (p.compact) {
    for (let k = 0; k < lim; k++) {
      if (!used[k] && near(k, p.compact)) { used[k] = 1; return 1; }
    }
    for (const j of x.joins) {
      if (j.t === p.compact && !used[j.at] && !used[j.at + 1]) { used[j.at] = 1; used[j.at + 1] = 1; return 1; }
    }
  }
  if (p.allPlace) {
    // The name is just a place ("Margaux"): only the full name counts, in
    // order ("Château Margaux", "Ch. Margaux"), or that name alone as the producer.
    if (!p.prefixed) {
      // Unprefixed ("Petaluma", "Rutherford Hill"): the producer field must be just that name.
      const pc = query.prodCore;
      if (pc.length !== p.core.length || !pc.every((t, k) => simOf(x, t, p.core[k]) >= 1 || (simOf(x, t, p.core[k]) > 0 && !kindConflict(p, query)))) return 0;
    }
    const need = p.prefixed ? p.all : p.core;
    const pos = query.content; // identity word positions without articles
    for (let s = 0; s + need.length <= pos.length; s++) {
      let ok = true;
      for (let k = 0; k < need.length && ok; k++) ok = !used[pos[s + k]] && near(pos[s + k], need[k]);
      if (ok) { for (let k = 0; k < need.length; k++) used[pos[s + k]] = 1; return 1; }
    }
    return 0;
  }
  const trial = used.slice();
  const fz = [];
  // A place word of the name ("Saint" of Château Saint-Pierre) is no producer evidence when
  // it comes from the wine name ("Pic Saint-Loup") and the producer field names someone.
  const placey = (t) => db.placeWord(t) || NOT_PLACES.includes(t);
  const { cov, missing } = cover(p.core, null, query, x, trial, lim, db.idf, fz, null, exactFrom, placey);
  if (cov <= 0) return 0;
  if (fz.length && kindConflict(p, query)) return 0;
  let score = cov;
  if (missing) {
    // A partial producer counts only through words that are neither places nor generic.
    let w = 0;
    let tot = 0;
    for (const t of p.core) {
      const wt = db.idf.get(t) || 1;
      tot += wt;
      // Only through rare, real name words: not places, generic or short words ("Roy"), nor
      // words many producers share ("Saint", "Fleur").
      if (db.places.has(t) || !rareNameWord(t, db)) continue;
      // (exact words only: a near-miss of part of a name is too little)
      let s = 0;
      for (let k = 0; k < lim; k++) if (trial[k] && !used[k] && query.q[k] === t) s = 1;
      w += wt * s;
    }
    score = Math.min(cov, tot ? w / tot : 0);
    if (!atLeast(score, 0.5)) return 0; // half the name at least
  }
  used.set(trial);
  fuzzy.push(...fz);
  return score;
}

/**
 * Whether a cuvée's name is only its producer plus words of the grand vin's
 * appellation ("Le Pauillac de Château Latour", "Margaux du Château Margaux"):
 * the grand vin's label has those words too, so they are weak evidence.
 */
function namedLikeGrandVin(i, toks, mult, db) {
  const gv = db.grandVin(db.P[i].key);
  if (gv == null || gv === i || !toks.length) return false;
  const app = db.ctx[gv].app;
  const core = db.P[i].core;
  return toks.some((t) => app.has(t)) && toks.every((t, k) => app.has(t) || core.includes(t) || (mult && mult[k] === 0));
}

/**
 * Whether query word k (of the name field) names a single vineyard: a known
 * vineyard word, or the word before "Vineyard"/"Ranch"/"Vyd" on the label.
 */
function namesVineyard(k, query, db) {
  const t = query.q[k];
  if (t.length < 3 || isNumeric(t) || GENERIC.has(t) || GENERIC_DESCRIPTORS.has(t) || GRAPES.has(t) || GRAPE_SECOND.has(t)
    || BOILERPLATE.has(t) || NOT_PLACES.includes(t) || db.places.has(t) || isYear(t)) return false;
  if (db.vineyardWords().has(t)) return true;
  for (let j = k + 1; j < Math.min(query.ident, k + 3); j++) {
    if (VINEYARD_MARKS.has(query.q[j])) return true;
    if (!STOP.has(query.q[j]) && j > k + 1) break;
  }
  return false;
}

/** Penalty for query words the entry doesn't explain. */
function leftoverPenalty(i, query, x, db, used, reasons, out = {}) {
  const p = db.P[i];
  const sib = db.siblingWords(p.key);
  const c = db.ctx[i];
  const own = db.W[i].toks;
  let pen = 0;
  let sig = 0;
  let appSeen = false;
  for (let k = 0; k < query.ident; k++) {
    if (used[k]) continue;
    const t = query.q[k];
    if (STOP.has(t) || PRODUCER_WORDS.has(t) || x.producerish.has(t) || isYear(t) || isSizeOrAlc(t)) continue;
    // A generic word in the producer field is part of a name ("Château Grand Corbin"), not boilerplate.
    const inProducer = k < query.nProd && GENERIC.has(t) && !(t === 'grand' && query.q[k + 1] === 'vin') && !c.places.has(t);
    if (BOILERPLATE.has(t) && !inProducer) continue;
    // A word of another of this producer's wines: probably that wine. Less so
    // when it is also this wine's appellation ("Le Saint-Estèphe de Montrose"
    // vs a Montrose label that says Saint-Estèphe): then it's a pick list.
    if (sib && sib.has(t) && !own.includes(t) && (!p.core.includes(t) || c.app.has(t))) {
      // (appellation words: 0.05 in all, however many)
      const cost = c.all.has(t) ? (appSeen ? 0 : 0.05) : (GRAPES.has(t) || GENERIC.has(t) || db.places.has(t)) ? 0.1 : 0.35;
      if (c.all.has(t)) appSeen = true;
      pen += cost;
      reasons.push(`"${t}" names another wine of this producer −${cost}`);
      continue;
    }
    if (p.core.includes(t) || own.includes(t)) continue; // repeated
    const weak = GRAPES.has(t) || GENERIC.has(t) || db.places.has(t);
    if (c.places.has(t)) continue; // the wine's own region or appellation
    // A word of the producer field that this producer's name doesn't have
    // ("Canon" in "Château Canon-la-Gaffelière" vs Château La Gaffelière).
    if (k < query.nProd) { sig += 0.06; continue; }
    // A single vineyard the entry doesn't name ("Dr. Crane", "To Kalon Vineyard"):
    // another bottling of this producer.
    if (!out.block && namesVineyard(k, query, db)) {
      pen += 0.3;
      out.block = true;
      reasons.push(`"${t}" names a vineyard this wine doesn't −0.3`);
      continue;
    }
    if (weak) { pen += 0.02; continue; }
    if (t.length <= 2) { pen += 0.01; continue; }
    sig += 0.06;
  }
  if (sig) reasons.push(`unexplained words −${Math.min(0.3, sig).toFixed(2)}`);
  return pen + Math.min(0.3, sig);
}

/**
 * Whether a name matched through one word that is also a word of other producers'
 * names is outnamed by the producer field: that field has other distinctive words
 * which this entry's producer, wine, aliases and place don't account for. Then the
 * query names another producer that shares the word, not this wine. Cases: a one-word
 * alias ("Grange", Penfolds', vs "Domaine de la Grange des Pères"), a producer known
 * by one word ("Château de Bel-Air", closed up "belair", vs "Comte Liger-Belair").
 */
function oneWordOutnamed(i, t, query, used, db) {
  if (!query.evidence.length) return false;
  const key = db.P[i].key;
  if (!(db.postings.get(t) || []).some((j) => db.P[j].key !== key && db.P[j].core.includes(t))) return false;
  const own = new Set([...db.P[i].core, ...db.W[i].toks, ...db.ctx[i].all, ...(db.A[i] || []).flat()]);
  return query.evidence.some((k) => !used[k] && !own.has(query.q[k]) && !isNumeric(query.q[k]) && query.q[k].length > 2);
}

/** Score one entry, or null when it can't be this wine. */
function scoreEntry(i, query, x, db) {
  const etype = TYPES[db.type[i]];
  if (typeRejects(query.type, etype)) return null;
  const reasons = [];
  let adj = 0;
  if (query.type && query.type !== etype) {
    const p = TYPE_PENALTY[query.type][etype];
    adj -= p;
    reasons.push(`type ${query.type} vs ${etype} −${p}`);
  } else if (query.type) {
    adj += 0.02;
    reasons.push('type agrees');
  }

  const qlen = query.q.length;
  const paths = [];
  // Path 1: producer + wine name.
  {
    const used = new Uint8Array(qlen);
    const fuzzy = [];
    let P = producerScore(i, query, x, db, used, fuzzy);
    const w = db.wine(i);
    // A closed-up producer name read from one query word ("belair") that other producers'
    // names share, while the producer field names someone else ("Comte Liger-Belair").
    if (P > 0 && db.P[i].compact && used.reduce((a, v) => a + v, 0) === 1
      && oneWordOutnamed(i, db.P[i].compact, query, used, db)) {
      P = 0;
      used.fill(0);
      fuzzy.length = 0;
    }
    if (P > 0) {
      // Words the wine shares with the producer ("Carruades de Lafite", "Les Forts de Latour")
      // needn't appear twice, unless the name is nothing but the producer ("Romanée-Conti").
      const core = db.P[i].core;
      const own = w.toks.some((t) => !core.includes(t));
      // Beyond the producer and name, the varietal and colour words may fill in the wine name.
      const r = cover(w.toks, w.mult, query, x, used, qlen, db.idf, fuzzy, own ? core : null, Infinity, null, db.ctx[i].all);
      // A cuvée named after its own appellation ("Le Pauillac de Château Latour") is weak evidence:
      // the grand vin's label prints the appellation too.
      const weakOnly = r.cov > 0 && namedLikeGrandVin(i, w.toks, w.mult, db);
      // A cuvée whose full name carries a rare word of its producer's name names the
      // producer too ("La Croix de Beaucaillou" is Ducru-Beaucaillou's, not Château La Croix).
      if (P < 1 && atLeast(r.cov, 1) && own && w.toks.some((t) => core.includes(t) && rareNameWord(t, db))) P = 1;
      paths.push({
        base: 0.5 * P + 0.5 * r.cov - 0.03 * r.softMissing - (weakOnly ? 0.05 : 0), used, fuzzy, P,
        partial: !atLeast(r.cov, 0.75), // too little of the wine name: never a match, only a pick-list order
        why: `producer ${P < 1 ? `partly (${P.toFixed(2)})` : 'matched'}${w.toks.length ? `; wine ${r.cov < 1 ? `partly (${r.cov.toFixed(2)})` : 'matched'}` : ' (its only or main wine)'}`,
      });
    } else if (db.distinctive(w)) {
      // A wine name that identifies one entry on its own ("Grange").
      const r = cover(w.core, null, query, x, used, query.ident, db.idf, fuzzy);
      if (atLeast(r.cov, 1) || (atLeast(r.cov, 0.85) && w.core.length > 1)) {
        // Another producer named in the producer field: probably not this wine.
        let other = 0;
        for (let k = 0; k < query.nProd; k++) if (!used[k] && !STOP.has(query.q[k]) && !PRODUCER_WORDS.has(query.q[k])) other = 0.15;
        paths.push({ base: 0.78 * r.cov - other, used, fuzzy, P: 0, viaWine: true, why: 'distinctive wine name matched without the producer' });
      }
    }
  }
  // Path 2: aliases (alternative full names).
  for (const al of db.A[i] || []) {
    const used = new Uint8Array(qlen);
    const fuzzy = [];
    const r = cover(al, null, query, x, used, query.ident, db.idf, fuzzy);
    if (atLeast(r.cov, 0.85) && !(al.length === 1 && oneWordOutnamed(i, al[0], query, used, db))) {
      paths.push({ base: r.cov - (namedLikeGrandVin(i, al, null, db) ? 0.05 : 0), used, fuzzy, P: paths.length ? paths[0].P : 0, why: 'alias matched' });
    }
  }
  let best = null;
  for (const pth of paths) {
    if (!explainsProducer(pth.used, query, db.P[i].weak)) continue;
    const why = [];
    const lo = { block: false };
    pth.value = pth.base - leftoverPenalty(i, query, x, db, pth.used, why, lo);
    pth.block = lo.block;
    pth.notes = why;
    if (!best || (best.partial && !pth.partial) || (!!best.partial === !!pth.partial && pth.value > best.value)) best = pth;
  }
  if (!best) return null;
  reasons.unshift(best.why);
  if (best.fuzzy.length) reasons.push(`read through OCR noise: ${best.fuzzy.join(', ')}`);
  reasons.push(...best.notes);
  adj += best.value - best.base;

  const c = db.ctx[i];
  if (query.country) {
    if (query.country === c.country) adj += 0.02;
    else { adj -= 0.2; reasons.push(`country ${query.country} vs ${c.country} −0.2`); }
  }
  if (query.places.size) {
    // Appellation words in common (a tie-break between same-named estates), else the region.
    let app = 0;
    let region = false;
    for (const t of query.places) {
      if (c.app.has(t)) app++;
      if (c.places.has(t) || c.all.has(t)) region = true;
    }
    if (app) { adj += 0.06 * (app / query.places.size); reasons.push('appellation agrees'); } else if (region) { adj += 0.02; reasons.push('region agrees'); } else adj -= 0.03;
  }
  // Another bottling than the label's: another grape, AVA or vineyard. Such an entry
  // is never a confident match, only a pick-list candidate.
  let block = best.block || false;
  const gc = grapeConflict(i, query, db);
  if (gc) { adj -= 0.3; block = true; reasons.push(gc.why); }
  const af = appellationFit(i, query, db);
  if (af) { adj += af.adj; block ||= af.block; reasons.push(af.why); }
  const vint = Number(query.vintage);
  if (db.nv[i] && Number.isInteger(vint) && vint > 1800) adj -= 0.02;
  // Unclipped, so that tie-breaks still count for wines that both match fully.
  const value = Math.max(0, best.base + adj);
  const score = best.partial ? 0 : block ? Math.min(value, MATCH_THRESHOLD - 0.01) : value;
  return { score, rank: value, reasons, producerScore: best.P, viaWine: !!best.viaWine };
}

/**
 * Candidate entry ids: every entry sharing an exact or fuzzy identity word with the query.
 * A near-miss of a name-field word doesn't bring in producers when the producer
 * field names something ("Cascina Francia" doesn't bring in Franzia).
 */
function candidates(query, x, db) {
  const seen = new Set();
  const wp = db.winePostings();
  const addAll = (t) => {
    const p = db.postings.get(t);
    if (p) for (const i of p) seen.add(i);
    const q = wp.get(t);
    if (q) for (const i of q) seen.add(i);
  };
  const strict = query.evidence.length > 0;
  const own = new Set(query.q.slice(0, query.pStart));
  for (const [qt, m] of x.sims) {
    if (!own.has(qt)) continue;
    const nameOnly = strict && !query.prodWords.has(qt);
    for (const [t, sim] of m) {
      if (sim < 1 && nameOnly) { const q = wp.get(t); if (q) for (const i of q) seen.add(i); } else addAll(t);
    }
  }
  for (const j of x.joins) addAll(j.t);
  return seen;
}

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
  const prep = prepare(fields, db);
  if (!prep) return null;
  const { query, x } = prep;
  const cands = candidates(query, x, db);
  let scored = [];
  for (const i of cands) {
    const s = scoreEntry(i, query, x, db);
    if (s) scored.push({ i, ...s });
  }
  // A producer named in full beats another producer's wine found by its name alone
  // ("Bruno Rocca" is the producer, not Montefili's cuvée "Bruno di Rocca").
  if (scored.some((s) => s.viaWine)) {
    const named = new Set(scored.filter((s) => atLeast(s.producerScore, PRODUCER_NAMED)).map((s) => db.P[s.i].key));
    if (named.size) scored = scored.filter((s) => !s.viaWine || named.has(db.P[s.i].key));
  }
  scored.sort((a, b) => b.score - a.score || db.tier[a.i] - db.tier[b.i]);
  const top = scored[0];
  if (top && atLeast(top.score, MATCH_THRESHOLD)) {
    // Near tie with another wine (a second wine named like the appellation, two
    // estates with the same name): let the person pick rather than guess.
    const tied = scored.filter((s) => s.i !== top.i && atLeast(s.score, MATCH_THRESHOLD) && top.score - s.score < TIE);
    if (tied.length) {
      // Wines told apart only by a word the matcher reads loosely ("Oakville Estate" and
      // "Oakville", "Cellar Selection" and "Vineyard Selection", "Domaine Dujac" and
      // "Dujac Fils & Père"): the one whose distinguishing words the label prints.
      const lit = literalPick([top, ...tied], query, x, db);
      if (!lit) return pickList([top, ...tied], scored, query, db, 'several wines fit equally well');
      const alternatives = [top, ...tied].filter((s) => s !== lit).slice(0, 3)
        .map((s) => ({ entry: db.entry(s.i), score: round(Math.min(1, s.score)) }));
      return { entry: db.entry(lit.i), score: round(Math.min(1, lit.score)), reasons: [...lit.reasons, 'its own name words single it out'], alternatives };
    }
    // Only part of the producer's name, and it is part of another producer's name too
    // ("Mouton": Mouton Rothschild or Mouton Cadet?).
    if (top.producerScore > 0 && !atLeast(top.producerScore, 1)) {
      const key = db.P[top.i].key;
      const rivals = scored.filter((s) => db.P[s.i].key !== key && atLeast(s.producerScore, top.producerScore - 0.1));
      if (rivals.length) return pickList([top, ...rivals], scored, query, db, 'the producer is only partly named');
    }
    const alternatives = scored.slice(1, 4).filter((s) => atLeast(s.score, MATCH_THRESHOLD) && top.score - s.score < 0.05)
      .map((s) => ({ entry: db.entry(s.i), score: round(Math.min(1, s.score)) }));
    return { entry: db.entry(top.i), score: round(Math.min(1, top.score)), reasons: top.reasons, alternatives };
  }
  // The producer is named but not which of its wines: offer the producer's wines.
  let key = null;
  let best = -1;
  for (const s of scored) {
    if (atLeast(s.producerScore, PRODUCER_NAMED) && s.rank > best) { best = s.rank; key = db.P[s.i].key; }
  }
  if (key == null) {
    // Every wine of the producer may have been ruled out (type, name): check the producer alone.
    for (const i of cands) {
      const used = new Uint8Array(query.q.length);
      if (atLeast(producerScore(i, query, x, db, used, []), PRODUCER_NAMED) && explainsProducer(used, query, db.P[i].weak)) { key = db.P[i].key; best = 0; break; }
    }
  }
  if (key == null) return null;
  const ids = db.groups.get(key);
  return pickList(ids.map((i) => ({ i })), scored, query, db, `which of its ${ids.length} wine${ids.length === 1 ? '' : 's'} is unclear`, best);
}

/** Every scored candidate for a query, best first (for tuning and debugging). */
export function explainMatch(fields, db) {
  const prep = db ? prepare(fields, db) : null;
  if (!prep) return [];
  const { query, x } = prep;
  const out = [];
  for (const i of candidates(query, x, db)) {
    const s = scoreEntry(i, query, x, db);
    if (s) out.push({ label: entryLabel(db.entry(i)), score: round(s.score), rank: round(s.rank), producerScore: round(s.producerScore), reasons: s.reasons });
  }
  return out.sort((a, b) => b.rank - a.rank);
}

/**
 * Among near-tied wines, the one whose distinguishing words (words of its producer
 * and wine name that not every tied wine has) all appear in the query, when there
 * is at least one and it has more of them than any other such wine; else null (a
 * pick list).
 */
function literalPick(tied, query, x, db) {
  const qset = new Set();
  for (let k = 0; k < query.ident; k++) {
    qset.add(query.q[k]);
    for (const [t, sim] of x.sims.get(query.q[k]) || []) if (sim >= 0.85) qset.add(t);
  }
  const words = tied.map((s) => {
    const e = db.entry(s.i);
    return new Set(tokens(`${e.producer} ${e.wine}`).filter((t) => !STOP.has(t)));
  });
  const common = new Set([...words[0]].filter((t) => words.every((w) => w.has(t))));
  let best = null;
  let bestN = -1;
  let shared = false;
  tied.forEach((s, k) => {
    const own = [...words[k]].filter((t) => !common.has(t));
    if (!own.every((t) => qset.has(t))) return;
    if (own.length > bestN) { best = s; bestN = own.length; shared = false; } else if (own.length === bestN) shared = true;
  });
  // A wine whose distinguishing words are none ("Oakville" beside "Oakville Estate") is
  // not picked: the label may print the missing word where it wasn't read.
  return best && !shared && bestN > 0 ? best : null;
}

/** Score gap under which two passing wines count as a tie. */
const TIE = 0.03;

/**
 * Pick-list result: the given entries first (best first), then the rest of
 * their producers' wines; wines whose type contradicts the query are left out.
 */
function pickList(first, scored, query, db, why, best = null) {
  const rankOf = new Map(scored.map((s) => [s.i, s.rank]));
  const ids = [];
  const seen = new Set();
  const addId = (i) => { if (!seen.has(i)) { seen.add(i); ids.push(i); } };
  const firstIds = first.map((s) => s.i).sort((a, b) => (rankOf.get(b) || 0) - (rankOf.get(a) || 0));
  for (const i of firstIds) addId(i);
  const rest = [];
  for (const i of firstIds) for (const j of db.groups.get(db.P[i].key)) if (!seen.has(j)) { seen.add(j); rest.push(j); }
  rest.sort((a, b) => (rankOf.get(b) || 0) - (rankOf.get(a) || 0) || db.tier[a] - db.tier[b]
    || db.entry(a).wine.localeCompare(db.entry(b).wine));
  const list = [...ids, ...rest].filter((i) => !typeRejects(query.type, TYPES[db.type[i]]));
  if (!list.length) return null; // every candidate contradicts the type
  const producer = db.entry(list[0]).producer;
  const top = best ?? Math.max(...firstIds.map((i) => rankOf.get(i) || 0));
  return {
    producerOnly: true,
    producer,
    candidates: list.map((i) => db.entry(i)),
    score: round(Math.min(Math.max(0, top), MATCH_THRESHOLD - 0.001)),
    reasons: [`${producer}: ${why}`],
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

/** The reference entry with this id (a wine's refId), or null. */
export function entryById(db, id) {
  return db && id != null ? db.byId(String(id)) : null;
}

/** Display name of an entry: "Château Margaux Pavillon Rouge", "Penfolds Grange". */
export function entryLabel(e) {
  return e.wine ? `${e.producer} ${e.wine}` : e.producer;
}

/** Word lists used by the matcher, read-only, for other lookups (js/refsearch.js). */
export const WORD_SETS = Object.freeze({ STOP, PRODUCER_WORDS, GENERIC, GENERIC_DESCRIPTORS, BOILERPLATE, GRAPES, PLACES: new Set(PLACES) });
