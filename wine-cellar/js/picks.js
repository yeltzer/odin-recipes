// "Pick a bottle for tonight": which bottles to suggest, and why.
// Pure: runs under Node for the tests (tests/picks.test.mjs).
import { readiness, effectiveWindow } from './windows.js';

export const FOODS = [
  ['any', 'Anything'],
  ['red-meat', 'Steak & red meat'],
  ['poultry', 'Chicken & pork'],
  ['fish', 'Fish & seafood'],
  ['pasta', 'Pasta & pizza'],
  ['spicy', 'Spicy & Asian'],
  ['cheese', 'Cheese board'],
  ['dessert', 'Dessert'],
  ['celebrate', 'Celebration'],
];
const PAIRING = {
  'red-meat': { types: ['Red'], re: /cabernet|syrah|shiraz|malbec|nebbiolo|barolo|barbaresco|tempranillo|rioja|ribera|bordeaux|pauillac|margaux|julien|hermitage|ch[âa]teauneuf|brunello|aglianico|mourv|zinfandel|amarone/i },
  poultry: { types: ['Red', 'White', 'Rosé'], re: /pinot noir|bourgogne|burgundy|gamay|beaujolais|morgon|chardonnay|meursault|chenin|grenache|c[ôo]tes du rh[ôo]ne|viognier/i },
  fish: { types: ['White', 'Sparkling', 'Rosé'], re: /sauvignon blanc|sancerre|albari|chablis|muscadet|riesling|vermentino|gr[üu]ner|champagne|picpoul|assyrtiko|chardonnay/i },
  pasta: { types: ['Red'], re: /sangiovese|chianti|barbera|nebbiolo|langhe|montepulciano|primitivo|zinfandel|valpolicella|dolcetto|aglianico|nero d'avola/i },
  spicy: { types: ['White', 'Rosé', 'Sparkling', 'Orange'], re: /riesling|gew[üu]rz|pinot gris|pinot grigio|ros[ée]|chenin|vouvray|gr[üu]ner|moscato/i },
  cheese: { types: ['Fortified', 'Dessert', 'Red', 'White'], re: /port|sauternes|tokaj|madeira|sherry|riesling|nebbiolo|chardonnay|cabernet/i },
  dessert: { types: ['Dessert', 'Fortified', 'Sparkling'], re: /sauternes|tokaj|moscato|ice ?wine|eiswein|port|madeira|late harvest|demi[- ]sec/i },
  celebrate: { types: ['Sparkling'], re: /champagne|cr[ée]mant|franciacorta|cava|prosecco|brut/i },
};
// Wines whose window closes soon come before those with years left. Bottles past
// their window are always listed after every wine that is still in it.
const URGENCY = { late: 5, peak: 4.5, ready: 3, past: 3, approaching: 0.5, 'too-young': -10 };

/** Standard (750 ml) bottles for `people`, at two glasses each and five glasses a bottle. */
export const bottlesFor = (people) => Math.max(1, Math.ceil((Number(people) || 1) * 0.4));
/** How much of a wine there is, in standard bottles. */
export const standardBottles = (w) => (Number(w.quantity) || 0) * ((Number(w.sizeMl) || 750) / 750);

/**
 * The best bottles for tonight, best first.
 * @returns {{wine:object, readiness:string, match:boolean, enough:boolean}[]}
 */
export function pickTonight(wines, { food = 'any', people = 2, skip = new Set(), now = new Date(), limit = 4 } = {}) {
  const rule = PAIRING[food];
  const need = bottlesFor(people);
  return wines.filter((w) => Number(w.quantity) > 0 && !skip.has(w.id)).map((w) => {
    const r = readiness(w, now);
    const type = !rule || rule.types.includes(w.type || 'Red');
    const match = !!rule && type && rule.re.test([w.name, w.varietal, w.appellation, w.region].join(' '));
    const enough = standardBottles(w) >= need;
    let s = URGENCY[r];
    if (!type) s -= 20; // wrong style altogether (e.g. a big red with oysters)
    else if (rule) s += match ? 4 : 1.5;
    s += Math.min(1, (Number(w.quantity) - 1) * 0.15); // prefer wines you have several of
    return { wine: w, readiness: r, match, enough, s };
  }).filter((x) => x.s > 0)
    .sort((a, b) => (a.readiness === 'past') - (b.readiness === 'past') || b.enough - a.enough || b.s - a.s)
    .slice(0, limit)
    .map(({ s, ...x }) => x);
}

/** Why this one, in a sentence or two. */
export function pickReason({ wine: w, readiness: r, match }, { food = 'any', people = 2, now = new Date() } = {}) {
  const { to } = effectiveWindow(w, now);
  const out = [{
    past: `Its window probably closed around ${to}, so it may be tired. Have another bottle ready.`,
    late: to <= now.getFullYear() ? 'Best opened this year.' : 'Its window closes soon.',
    peak: 'At its best about now.',
    ready: 'Ready to drink.',
    approaching: 'Nearly ready: a little early, but fine to open.',
  }[r] || ''];
  if (match) out.push(food === 'celebrate' ? 'A classic for a celebration.' : `A classic match for ${FOODS.find(([k]) => k === food)[1].toLowerCase()}.`);
  const need = bottlesFor(people);
  if (need > 1) {
    const have = Number(w.quantity) || 0;
    const large = (Number(w.sizeMl) || 750) !== 750;
    out.push(`${people} people need about ${need} bottles${large ? ' of the usual size' : ''}; you have ${have}${large ? ` of ${w.sizeMl} ml` : ''}.`);
  }
  return out.filter(Boolean).join(' ');
}

/** One line on serving it, by style. General advice, not about this bottle. */
export function servingTip(w, now = new Date()) {
  const age = w.vintage ? now.getFullYear() - Number(w.vintage) : 0;
  switch (w.type || 'Red') {
    case 'Sparkling': return 'Serve well chilled: about 3 hours in the fridge.';
    case 'White': case 'Rosé': case 'Orange': return 'Serve cool: about 2 hours in the fridge.';
    case 'Dessert': return 'Serve chilled: about 2 hours in the fridge.';
    case 'Fortified': return 'Serve slightly cool: 20 minutes in the fridge.';
    default: return age >= 15
      ? 'Stand it upright beforehand and pour gently: older reds have sediment.'
      : 'If the room is warm, give it 20 minutes in the fridge.';
  }
}
