// Drinking-window estimation and drink-plan scheduling.
// Pure functions only (no DOM), so they can be unit-tested under Node.

export const WINE_TYPES = ['Red', 'White', 'Rosé', 'Sparkling', 'Dessert', 'Fortified', 'Orange'];

// Aging rules, checked in order; the first rule whose pattern matches the wine's
// name/grape/region/appellation text wins. Offsets are years after the vintage.
// `nv` is used for non-vintage bottles: years after the purchase/added date.
const RULES = [
  // Fortified & dessert
  { re: /\b(LBV|late bottled)\b/i, from: 4, to: 12, label: 'Late Bottled Vintage Port' },
  { re: /\b(vintage port|porto vintage)\b/i, from: 15, to: 50, label: 'Vintage Port' },
  { re: /\b(tawny|ruby|colheita)\b/i, from: 0, to: 4, nvFrom: 0, nvTo: 5, label: 'Tawny / Ruby Port (ready on release)' },
  { re: /\bport(o)?\b/i, from: 12, to: 40, label: 'Port' },
  { re: /\bmadeira\b/i, from: 0, to: 50, nvFrom: 0, nvTo: 30, label: 'Madeira (near-indestructible)' },
  { re: /\b(sherry|jerez|fino|manzanilla|oloroso|amontillado)\b/i, from: 0, to: 3, nvFrom: 0, nvTo: 2, label: 'Sherry (drink fresh once bought)' },
  { re: /\b(sauternes|barsac|tokaji|tokaj|trockenbeerenauslese|TBA|beerenauslese)\b/i, from: 5, to: 30, label: 'Noble-rot sweet wine' },
  { re: /\b(eiswein|ice ?wine|icewine)\b/i, from: 3, to: 20, label: 'Ice wine' },
  { re: /\b(moscato d'asti|moscato)\b/i, from: 0, to: 2, label: 'Moscato (drink young)' },

  // Sparkling
  { re: /\b(prosecco|cava|cr[ée]mant|lambrusco|asti)\b/i, from: 0, to: 3, nvFrom: 0, nvTo: 2, label: 'Fresh sparkling' },
  { re: /\b(champagne|franciacorta|blanc de blancs|blanc de noirs)\b/i, from: 5, to: 20, nvFrom: 0, nvTo: 4, label: 'Champagne-method sparkling' },

  // Reds — old-world benchmarks first (more specific than grapes)
  { re: /\b(barolo|barbaresco)\b/i, from: 8, to: 25, label: 'Barolo / Barbaresco (Nebbiolo)' },
  { re: /\b(brunello|montalcino)\b/i, from: 8, to: 25, label: 'Brunello di Montalcino' },
  { re: /\b(amarone)\b/i, from: 5, to: 20, label: 'Amarone' },
  { re: /\b(hermitage|c[ôo]te[- ]r[ôo]tie|cornas)\b/i, from: 8, to: 25, label: 'Northern Rhône Syrah' },
  { re: /\b(ch[âa]teauneuf|gigondas|vacqueyras)\b/i, from: 4, to: 15, label: 'Southern Rhône' },
  { re: /\b(pauillac|margaux|saint[- ]julien|st[.-]? ?julien|saint[- ]est[èe]phe|pessac|graves|pomerol|saint[- ][ée]milion|st[.-]? ?[ée]milion|grand cru class[ée])\b/i, from: 8, to: 25, label: 'Classified Bordeaux' },
  { re: /\b(bordeaux|m[ée]doc|haut[- ]m[ée]doc)\b/i, from: 4, to: 12, label: 'Bordeaux' },
  { re: /\b(grand cru)\b.*\b(pinot|bourgogne|burgundy|chambertin|vosne|musigny|richebourg|clos)\b|\b(chambertin|musigny|richebourg|romanée|la t[âa]che|clos de vougeot|corton)\b/i, from: 8, to: 25, label: 'Grand Cru red Burgundy' },
  { re: /\b(gevrey|vosne|chambolle|nuits[- ]saint|pommard|volnay|morey|vougeot|beaune|c[ôo]te de nuits)\b/i, from: 5, to: 15, label: 'Village / 1er Cru red Burgundy' },
  { re: /\b(rioja|ribera del duero|toro)\b.*\bgran reserva\b|\bgran reserva\b/i, from: 6, to: 25, label: 'Gran Reserva Tempranillo' },
  { re: /\b(rioja|ribera del duero|toro)\b.*\breserva\b|\breserva\b.*\b(rioja|ribera)\b/i, from: 4, to: 15, label: 'Reserva Tempranillo' },
  { re: /\b(rioja|ribera del duero|tempranillo|toro)\b/i, from: 2, to: 8, label: 'Tempranillo' },
  { re: /\b(chianti classico riserva|gran selezione|vino nobile)\b/i, from: 4, to: 12, label: 'Chianti Classico Riserva / Vino Nobile' },
  { re: /\b(chianti|sangiovese|rosso di montalcino|morellino)\b/i, from: 2, to: 8, label: 'Sangiovese' },
  { re: /\b(super tuscan|bolgheri|sassicaia|ornellaia|tignanello)\b/i, from: 6, to: 20, label: 'Super Tuscan' },
  { re: /\b(nebbiolo|langhe nebbiolo)\b/i, from: 3, to: 10, label: 'Nebbiolo' },
  { re: /\b(beaujolais|gamay|dolcetto|valpolicella(?! ripasso))\b/i, from: 0, to: 4, label: 'Light, fruity red' },
  { re: /\b(morgon|moulin[- ][àa][- ]vent|fleurie|c[ôo]te de brouilly)\b/i, from: 2, to: 8, label: 'Cru Beaujolais' },
  { re: /\b(napa|oakville|rutherford|stags leap|howell mountain)\b.*\bcabernet\b|\bcabernet\b.*\b(napa|oakville|rutherford)\b/i, from: 5, to: 20, label: 'Napa Cabernet' },
  { re: /\bcabernet sauvignon\b|\bcabernet\b/i, from: 3, to: 12, label: 'Cabernet Sauvignon' },
  { re: /\b(merlot)\b/i, from: 2, to: 10, label: 'Merlot' },
  { re: /\b(syrah|shiraz)\b/i, from: 3, to: 12, label: 'Syrah / Shiraz' },
  { re: /\b(grenache|garnacha|c[ôo]tes du rh[ôo]ne)\b/i, from: 1, to: 7, label: 'Grenache' },
  { re: /\b(pinot noir|sp[äa]tburgunder|bourgogne rouge|burgundy)\b/i, from: 2, to: 8, label: 'Pinot Noir' },
  { re: /\b(malbec|carmen[eè]re)\b/i, from: 2, to: 8, label: 'Malbec / Carmenère' },
  { re: /\b(zinfandel|primitivo)\b/i, from: 1, to: 7, label: 'Zinfandel' },
  { re: /\b(aglianico|taurasi)\b/i, from: 6, to: 20, label: 'Aglianico' },
  { re: /\b(mourv[èe]dre|bandol|monastrell)\b/i, from: 4, to: 15, label: 'Mourvèdre' },
  { re: /\b(cabernet franc|chinon|bourgueil)\b/i, from: 2, to: 10, label: 'Cabernet Franc' },

  // Whites
  { re: /\b(montrachet|meursault|puligny|chassagne|corton[- ]charlemagne)\b/i, from: 3, to: 12, label: 'Top white Burgundy' },
  { re: /\bchablis\b.*\b(grand cru|premier cru|1er cru)\b|\b(grand cru|premier cru|1er cru)\b.*\bchablis\b/i, from: 3, to: 12, label: 'Chablis Premier / Grand Cru' },
  { re: /\b(chablis|m[âa]con|pouilly[- ]fuiss[ée]|bourgogne blanc)\b/i, from: 1, to: 6, label: 'White Burgundy' },
  { re: /\b(riesling)\b.*\b(sp[äa]tlese|auslese|grosses gew[äa]chs|GG)\b|\b(sp[äa]tlese|auslese)\b/i, from: 3, to: 20, label: 'Age-worthy German Riesling' },
  { re: /\b(riesling)\b/i, from: 1, to: 12, label: 'Riesling' },
  { re: /\b(vouvray|savenni[èe]res|chenin)\b/i, from: 2, to: 15, label: 'Chenin Blanc' },
  { re: /\b(white rioja|rioja blanco|viura)\b/i, from: 2, to: 10, label: 'White Rioja' },
  { re: /\b(chardonnay)\b/i, from: 1, to: 5, label: 'Chardonnay' },
  { re: /\b(s[ée]millon|hunter valley)\b/i, from: 3, to: 15, label: 'Sémillon' },
  { re: /\b(viognier|condrieu|marsanne|roussanne)\b/i, from: 1, to: 5, label: 'Rhône white' },
  { re: /\b(sancerre|pouilly[- ]fum[ée]|sauvignon blanc|fum[ée] blanc)\b/i, from: 0, to: 3, label: 'Sauvignon Blanc' },
  { re: /\b(pinot grigio|pinot gris|albari[ñn]o|vinho verde|muscadet|gr[üu]ner|picpoul|vermentino|verdejo|torront[ée]s|soave)\b/i, from: 0, to: 3, label: 'Fresh, crisp white' },
  { re: /\b(gew[üu]rztraminer)\b/i, from: 1, to: 6, label: 'Gewürztraminer' },
];

const TYPE_DEFAULTS = {
  Red: { from: 2, to: 8, label: 'Typical red' },
  White: { from: 0, to: 4, label: 'Typical white' },
  'Rosé': { from: 0, to: 2, nvFrom: 0, nvTo: 1, label: 'Rosé (drink young)' },
  Sparkling: { from: 3, to: 12, nvFrom: 0, nvTo: 3, label: 'Sparkling' },
  Dessert: { from: 3, to: 15, label: 'Dessert wine' },
  Fortified: { from: 5, to: 30, nvFrom: 0, nvTo: 10, label: 'Fortified wine' },
  Orange: { from: 1, to: 6, label: 'Orange / skin-contact wine' },
};

/** Text blob used for rule matching. */
function wineText(w) {
  return [w.name, w.varietal, w.region, w.appellation, w.producer, w.country]
    .filter(Boolean)
    .join(' ');
}

/**
 * Estimate a drinking window for a wine.
 * @returns {{from:number, to:number, peak:number, basis:string}}
 */
export function estimateWindow(w, today = new Date()) {
  const text = wineText(w);
  const isNV = !w.vintage;
  let rule = RULES.find((r) => r.re.test(text));
  // Don't let a rosé/white match a red-grape rule (e.g. "Pinot Noir Rosé").
  if (rule && w.type && ['Rosé', 'Sparkling', 'Dessert', 'Fortified'].includes(w.type) && !ruleFitsType(rule, w.type)) {
    rule = null;
  }
  if (!rule) rule = TYPE_DEFAULTS[w.type] || TYPE_DEFAULTS.Red;

  let base;
  let fromOff;
  let toOff;
  if (isNV) {
    const added = w.purchaseDate ? new Date(w.purchaseDate) : w.createdAt ? new Date(w.createdAt) : today;
    base = added.getFullYear();
    fromOff = rule.nvFrom ?? 0;
    toOff = rule.nvTo ?? Math.max(2, Math.round((rule.to - rule.from) / 3));
  } else {
    base = Number(w.vintage);
    fromOff = rule.from;
    toOff = rule.to;
  }

  // Price is a decent proxy for structure/concentration.
  const price = Number(w.purchasePrice) || 0;
  let priceNote = '';
  if (!isNV && price > 0) {
    if (price < 15 && toOff > 4) {
      toOff = Math.max(fromOff + 2, Math.round(toOff * 0.5));
      priceNote = ' — shortened for an everyday-priced bottle';
    } else if (price >= 150) {
      toOff = Math.round(toOff * 1.4);
      priceNote = ' — extended for a top-tier bottle';
    } else if (price >= 60) {
      toOff = Math.round(toOff * 1.2);
      priceNote = ' — extended for a premium bottle';
    }
  }
  // Large formats age more slowly.
  if (Number(w.sizeMl) >= 1500 && !isNV) {
    toOff = Math.round(toOff * 1.2);
    priceNote += ' (large format ages slower)';
  }

  const from = base + fromOff;
  const to = Math.max(from, base + toOff);
  const peak = Math.round(from + (to - from) * 0.45);
  const basis = isNV
    ? `${rule.label}: non-vintage, best within ${toOff || 1} yr of purchase`
    : `${rule.label}: typically ${fromOff}–${toOff} yrs after vintage${priceNote}`;
  return { from, to, peak, basis };
}

function ruleFitsType(rule, type) {
  const l = rule.label.toLowerCase();
  if (type === 'Sparkling') return /sparkling|champagne/.test(l);
  if (type === 'Fortified') return /port|madeira|sherry|fortified/.test(l);
  if (type === 'Dessert') return /sweet|ice|moscato|dessert|sauternes|noble/.test(l);
  if (type === 'Rosé') return /ros/.test(l);
  return true;
}

/** Effective window: manual values win over estimates. */
export function effectiveWindow(w, today = new Date()) {
  const est = estimateWindow(w, today);
  const from = numOr(w.drinkFrom, est.from);
  const to = Math.max(from, numOr(w.drinkBy, est.to));
  const manual = w.drinkFrom != null && w.drinkFrom !== '' && w.drinkBy != null && w.drinkBy !== '';
  const peak = numOr(w.peak, Math.round(from + (to - from) * 0.45));
  const basis = !manual ? est.basis : w.windowSource === 'claude' ? 'Drinking window suggested by Claude' : 'Your drinking window';
  return { from, to, peak, manual, basis };
}

function numOr(v, d) {
  const n = Number(v);
  return v === '' || v == null || Number.isNaN(n) ? d : n;
}

// ---------- Quarters ----------

export function quarterOf(date) {
  return { year: date.getFullYear(), q: Math.floor(date.getMonth() / 3) + 1 };
}
export function quarterStart({ year, q }) {
  return new Date(year, (q - 1) * 3, 1);
}
export function quarterEnd({ year, q }) {
  return new Date(year, q * 3, 0, 23, 59, 59, 999);
}
export function addQuarters({ year, q }, n) {
  const idx = year * 4 + (q - 1) + n;
  return { year: Math.floor(idx / 4), q: (idx % 4) + 1 };
}
export function quarterLabel({ year, q }) {
  return `Q${q} ${year}`;
}

// ---------- Readiness ----------

/**
 * Status of a wine's window relative to today.
 * too-young | approaching | ready | peak | late | past
 */
export function readiness(w, today = new Date()) {
  const { from, to, peak } = effectiveWindow(w, today);
  const y = today.getFullYear() + today.getMonth() / 12;
  if (y >= to + 1) return 'past';
  if (y < from - 1) return 'too-young';
  if (y < from) return 'approaching';
  const span = Math.max(1, to + 1 - from);
  const pos = (y - from) / span;
  if (pos >= 0.8) return 'late';
  if (Math.abs(y - (peak + 0.5)) <= Math.max(1, span * 0.15)) return 'peak';
  return 'ready';
}

export const READINESS_LABELS = {
  'too-young': 'Hold',
  approaching: 'Nearly ready',
  ready: 'Ready',
  peak: 'At peak',
  late: 'Drink soon',
  past: 'Past window',
};

// ---------- Drink plan ----------

/**
 * Spread a wine's remaining bottles evenly across what is left of its window,
 * so a case of 12 with 3 years left becomes "one bottle a quarter".
 * Returns one Date per bottle, earliest first.
 */
export function scheduleBottles(w, today = new Date()) {
  const n = Math.max(0, Math.floor(Number(w.quantity) || 0));
  if (!n) return [];
  const { from, to } = effectiveWindow(w, today);
  const winStart = new Date(from, 0, 1);
  const winEnd = new Date(to, 11, 31);
  if (winEnd < today) return Array(n).fill(new Date(today)); // overdue: all now
  // Anchor to the start of the current quarter so a quarter's quota doesn't
  // shrink as the quarter goes by; dates already behind us are clamped to today.
  const qStart = quarterStart(quarterOf(today));
  const start = winStart > qStart ? winStart : qStart;
  const step = (winEnd - start) / n;
  const out = [];
  for (let k = 0; k < n; k++) {
    const d = new Date(start.getTime() + step * (k + 0.5));
    out.push(d < today ? new Date(today) : d);
  }
  return out;
}

export const PLAN_BUCKETS = [
  { key: 'overdue', label: 'Past window', hint: 'Open as soon as you can' },
  { key: 'thisQ', label: 'This quarter', hint: '' },
  { key: 'nextQ', label: 'Next quarter', hint: '' },
  { key: 'year', label: 'Following 6 months', hint: '' },
  { key: 'later', label: 'Later', hint: 'Cellar these' },
];

/**
 * Build the drink plan for a cellar.
 * @returns {{buckets: Record<string, Array<{wine, count, due:Date, window}>>, totals: Record<string, number>, quarters}}
 */
export function buildPlan(wines, today = new Date()) {
  const thisQ = quarterOf(today);
  const nextQ = addQuarters(thisQ, 1);
  const thisQEnd = quarterEnd(thisQ);
  const nextQEnd = quarterEnd(nextQ);
  const yearEnd = quarterEnd(addQuarters(thisQ, 3));
  const buckets = Object.fromEntries(PLAN_BUCKETS.map((b) => [b.key, []]));
  const totals = Object.fromEntries(PLAN_BUCKETS.map((b) => [b.key, 0]));

  for (const wine of wines) {
    if (!(wine.quantity > 0)) continue;
    const win = effectiveWindow(wine, today);
    const past = new Date(win.to, 11, 31) < today;
    const dates = scheduleBottles(wine, today);
    const counts = { overdue: 0, thisQ: 0, nextQ: 0, year: 0, later: 0 };
    const firstDue = {};
    for (const d of dates) {
      const key = past ? 'overdue' : d <= thisQEnd ? 'thisQ' : d <= nextQEnd ? 'nextQ' : d <= yearEnd ? 'year' : 'later';
      counts[key]++;
      if (!firstDue[key]) firstDue[key] = d;
    }
    for (const key of Object.keys(counts)) {
      if (!counts[key]) continue;
      buckets[key].push({ wine, count: counts[key], due: firstDue[key], window: win });
      totals[key] += counts[key];
    }
  }
  for (const key of Object.keys(buckets)) {
    buckets[key].sort((a, b) => a.window.to - b.window.to || a.due - b.due);
  }
  return { buckets, totals, quarters: { thisQ, nextQ } };
}

/** Next suggested opening date for a single wine (first scheduled bottle). */
export function nextOpenDate(w, today = new Date()) {
  const d = scheduleBottles(w, today);
  return d.length ? d[0] : null;
}

/** Bottles grouped by the year their window closes — for the timeline chart. */
export function bottlesByDrinkBy(wines, today = new Date()) {
  const map = new Map();
  for (const w of wines) {
    if (!(w.quantity > 0)) continue;
    const { to } = effectiveWindow(w, today);
    map.set(to, (map.get(to) || 0) + Number(w.quantity));
  }
  return [...map.entries()].sort((a, b) => a[0] - b[0]);
}
