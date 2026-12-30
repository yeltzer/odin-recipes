// "Pick a bottle for tonight": which bottles to suggest, and why.
// Pure: runs under Node for the tests (tests/picks.test.mjs).
import { readiness, effectiveWindow, edgeAdvice } from './windows.js';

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
const isMatch = (w, rule) => !!rule && rule.types.includes(w.type || 'Red') && rule.re.test([w.name, w.varietal, w.appellation, w.region].join(' '));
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
/** The food in a sentence, and what to look for when the cellar has nothing for it. */
const FOOD_WORDS = {
  'red-meat': ['steak & red meat', 'a firm red, such as Cabernet Sauvignon, Syrah or Malbec'],
  poultry: ['chicken & pork', 'a lighter red or a rounder white, such as Pinot Noir or Chardonnay'],
  fish: ['fish & seafood', 'a crisp white or a sparkling wine, such as Sauvignon Blanc, Chablis or Champagne'],
  pasta: ['pasta & pizza', 'a juicy red, such as Chianti, Barbera or Montepulciano'],
  spicy: ['spicy & Asian food', 'an aromatic white or a rosé, such as Riesling or Gewürztraminer'],
  cheese: ['a cheese board', 'Port, Sauternes, or a red or white with some body'],
  dessert: ['dessert', 'something at least as sweet as the dish, such as Sauternes, Moscato or Port'],
  celebrate: ['a celebration', 'a sparkling wine, such as Champagne, Crémant or Cava'],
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
    const match = isMatch(w, rule);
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

/**
 * When pickTonight() finds nothing: wines of the right style that aren't ready
 * yet, best compromise first. Sooner ready comes first; a classic match gains a
 * little, and an expensive bottle waits its turn: it loses most by being early.
 */
export function pickEarly(wines, { food = 'any', now = new Date() } = {}) {
  const rule = PAIRING[food];
  return wines.filter((w) => Number(w.quantity) > 0 && (!rule || rule.types.includes(w.type || 'Red')) && readiness(w, now) === 'too-young')
    .map((w) => {
      const wait = effectiveWindow(w, now).from - now.getFullYear();
      const price = Number(w.value) || Number(w.purchasePrice) || 0;
      return { w, s: wait - (isMatch(w, rule) ? 1.5 : 0) + Math.min(4, price / 75) };
    })
    .sort((a, b) => a.s - b.s).map((x) => x.w);
}

/** The drawback of a bottle from pickEarly(), in plain words. */
export function earlyReason(w, { food = 'any', now = new Date() } = {}) {
  const { from, softFrom } = effectiveWindow(w, now);
  const better = `better from ${softFrom ? 'around ' : ''}${from}`;
  const suits = food in FOOD_WORDS ? `${isMatch(w, PAIRING[food]) ? 'A classic match for' : 'Its style suits'} ${FOOD_WORDS[food][0]}, but ${better}.` : `${better[0].toUpperCase()}${better.slice(1)}.`;
  const open = {
    Red: 'pour it an hour ahead: air softens a young red',
    Orange: 'pour it an hour ahead: air helps a young wine',
    Fortified: 'pour it a few hours ahead: air softens it',
    Dessert: 'expect it to taste sweet and simple still',
    Sparkling: 'expect it to taste sharper than it will later',
  }[w.type || 'Red'] || 'pour it half an hour ahead: young whites can taste closed';
  return `${suits} If you open it now, ${open}.`;
}

/** Nothing to suggest: what kind of wine would do. `waiting` is how many wines suit but aren't ready. */
export function nothingSuits(waiting, { food = 'any' } = {}) {
  if (!(food in FOOD_WORDS)) return 'Nothing in your cellar is ready to drink yet.';
  const [dish, look] = FOOD_WORDS[food];
  return `${waiting ? `Nothing ready in your cellar suits ${dish}` : `No bottle in your cellar suits ${dish}`}. Look for ${look}.`;
}

/** Why this one, in a sentence or two. */
export function pickReason({ wine: w, readiness: r, match }, { food = 'any', people = 2, now = new Date() } = {}) {
  const win = effectiveWindow(w, now);
  const { to } = win;
  const out = [edgeAdvice(win, now) || {
    past: `Its window probably closed around ${to}, so it may be tired. Have another bottle ready.`,
    late: to > now.getFullYear() ? 'Its window closes soon.' : win.softTo ? 'Best opened in the coming months.' : 'Best opened this year.',
    peak: 'At its best about now.',
    ready: 'Ready to drink.',
    approaching: 'Nearly ready: a little early, but fine to open.',
  }[r] || ''];
  if (match) out.push(food === 'celebrate' ? 'A classic for a celebration.' : `A classic match for ${FOOD_WORDS[food][0]}.`);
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
