// Shop prices (js/shopprices.js). Titles are ones the shops really use (December 2026); no shop is contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARRIED, CARRIERS } from '../js/carriers.js';
import { ABROAD, abroadFor, carriersOf, FEEDS_HOST, feedOf, houseKey, MORE_SHOPS, RATES_URL, SHOPS, WINERIES, WINERIES_ABROAD, wineryAbroad, wineryOf, shopPrice, sizeIn, wineTerms, searchText, titleProblem, priceFromListings } from '../js/shopprices.js';

const W = (producer, name, vintage, appellation, region, type = 'Red', varietal = '', o = {}) => ({ producer, name, vintage, appellation, region, type, varietal, sizeMl: 750, ...o });
const CS = 'Cabernet Sauvignon';
const OPUS = W('Opus One', '', 2019, 'Oakville', 'Napa Valley');
const MARGAUX = W('Château Margaux', '', 2015, 'Margaux', 'Bordeaux');
const DOMINUS = W('Dominus Estate', 'Dominus', 2018, 'Yountville', 'Napa Valley');
const TIGNANELLO = W('Antinori', 'Tignanello', 2020, 'Toscana IGT', 'Tuscany');
const DOM_P = W('Moët & Chandon', 'Dom Pérignon', 2013, 'Champagne', 'Champagne', 'Sparkling');
const LYNCH = W('Château Lynch-Bages', '', 2016, 'Pauillac', 'Bordeaux');
const DUCKHORN = W('Duckhorn Vineyards', CS, 2021, 'Napa Valley', 'Napa Valley', 'Red', CS);
const VEUVE = W('Veuve Clicquot', 'Yellow Label Brut', '', 'Champagne', 'Champagne', 'Sparkling');
const BARBARESCO = W('Produttori del Barbaresco', 'Barbaresco', 2019, 'Barbaresco', 'Piedmont', 'Red', 'Nebbiolo');

const check = (wine, yes, no) => {
  const t = wineTerms(wine);
  const split = (s) => s.split(' :: ');
  for (const s of yes) assert.equal(titleProblem(t, ...split(s)), '', s);
  for (const s of no) assert.notEqual(titleProblem(t, ...split(s)), '', s);
};
const CASES = {
  'Opus One: sizes, packs, vintages': [OPUS,
    ['Opus One - 2019 (750ml) :: 750ml', 'Opus One Red Wine 2019 - 750 ML', '2019 Opus One Red Wine, Napa Valley, USA (750ml)', '2019 Opus One [V97][WS96]', 'Opus One 2019 :: Default Title', 'OPUS ONE 2019 750ml :: 1 / 750 ml', 'Opus One 2019 (1 bottle)'],
    ['Opus One 2019 375ml', 'Opus One 2019 (1.5L)', 'Opus One 2019 Magnum', 'Opus One 2019 Half Bottle', 'Opus One 2019 :: 1.5L', 'Opus One 2019 Double Magnum 3L', 'Opus One 2019 6 Pack', 'Opus One 2019 (6x750ml)', 'Opus One 2019 750ml :: 6 / 750 ml', 'Opus One 2019 3 bottles OWC',
      'Opus One 2019 OWC Case', 'Opus One Vertical 2017 2018 2019', 'Opus One 2018', 'Opus One', 'Opus One Overture 2019', 'Opus One 2019 Gift Set', 'Opus One 2019 Empty Bottle', 'Opus One 2019 signed', 'Opus One 2019 (stained label)', 'Opus One 2019 375ml :: 750ml']],
  'Château Margaux: a producer that is also a place': [MARGAUX,
    ['Chateau Margaux 2015', 'Chateau Margaux Premier Grand Cru Classe 2015 750ml'],
    ['Brane - Cantenac Margaux 2015', 'Chateau Moulin de Tricot Margaux 2015', 'Chateau Palmer Margaux 2015', 'Margaux 2015', 'BX Pavillon Rouge du Chateau Margaux Margaux 2015 750ml', 'Pavillon Blanc du Chateau Margaux 2015']],
  'Dominus: its second wine': [DOMINUS, ['Dominus - 2018 (750ml)', 'Dominus Napa Valley Red Blend 2018', 'Dominus Proprietary Red Napa Valley 2018'], ['Dominus Napanook 2018', 'Dominus 2018 1.5L']],
  Tignanello: [TIGNANELLO, ['Antinori Tignanello 2020', 'Antinori Tignanello Toscana 2020 750ml', 'Tignanello 2020'], ['Tenuta Tignanello Marchese Antinori Chianti Classico Riserva 2020', 'Antinori Tignanello 2020 1.5L', 'Antinori Solaia 2020']],
  'Dom Pérignon': [DOM_P, ['Dom Perignon Vintage 2013 - 750 ML', 'Dom Perignon 2013 Brut Champagne', 'Moet & Chandon Dom Perignon 2013'], ['Dom Perignon Rose 2013', 'Dom Pérignon Blanc White Luminous 2013 750ml', 'Dom Perignon P2 2013', 'Dom Perignon 2013 with gift box set']],
  'Lynch-Bages: second wine, white, neighbours': [LYNCH,
    ['Chateau Lynch-Bages, Pauillac, France 2016', '2016 Chateau Lynch-Bages [JS97][WA97][D96][W&S92]', 'Bx Lynch Bages 16 Pauillac 2016 750ml'],
    ['BX Echo De Lynch Bages Pauillac 2016 750ml', 'Chateau Haut-Bages Averous (Echo de Lynch Bages) :: 2016 / 750ml', 'Blanc de Lynch-Bages 2016', 'Chateau Lynch Moussas 2016']],
  'A house’s regional Cabernet: not its single vineyards or other grapes': [DUCKHORN,
    ['Duckhorn Cabernet Sauvignon - 2021 (750ml)', 'Duckhorn Napa Cabernet Sauvignon 2021', '2021 Duckhorn Vineyards Cabernet Sauvignon, Napa Valley, USA (750ml)'],
    ['2021 Duckhorn Howell Mountain Cabernet, Napa', '2021 Duckhorn Vineyards Three Palms Vineyard Merlot, Napa Valley', 'Duckhorn The Discussion 2021', 'Duckhorn Napa Valley 2021', 'Duckhorn Cabernet Franc 2021', 'Duckhorn Single Vineyard Cabernet Sauvignon 2021']],
  'Non-vintage': [VEUVE, ['Veuve Clicquot Yellow Label Brut Champagne 750ml', 'NV Veuve Clicquot Yellow Label Brut'], ['Veuve Clicquot Yellow Label Brut 2015', 'Veuve Clicquot Rose Brut Yellow Label', 'Veuve Clicquot Yellow Label Brut 6 / 750ml', 'Veuve Clicquot Brut Yellow Label Champagne with Ice Jacket']],
  'Riservas': [BARBARESCO, ['Produttori del Barbaresco 2019 Barbaresco'], ['Produttori del Barbaresco 2019 Barbaresco Riserva Montefico', '2019 Produttori Pora Barbaresco Reserva', 'Barbaresco 2019']],
  'Demi-Sec is not Sec': [W('Domaine Huet', 'Vouvray Le Haut-Lieu Sec', 2022, 'Vouvray', 'Loire', 'White', 'Chenin Blanc'), ['Huet 2022 Vouvray Le Haut Lieu Sec'], ['Domaine Huet Vouvray Le Haut Lieu Demi-Sec :: 2022 / 750ml']],
  'Houses sharing a name': [W("Stag's Leap Wine Cellars", CS, 2021, 'Napa Valley', 'Napa Valley', 'Red', CS), ["Stag's Leap Wine Cellars Cabernet Sauvignon 2021"], ["Stags' Leap Winery Cabernet Sauvignon 2021", "Stag's Leap Wine Cellars Artemis Cabernet Sauvignon 2021"]],
  'Domaine and maison': [W('Domaine Leflaive', 'Puligny-Montrachet', 2021, 'Puligny-Montrachet', 'Burgundy', 'White', 'Chardonnay'), ['Domaine Leflaive Puligny-Montrachet 2021'], ['Olivier Leflaive Puligny-Montrachet 2021', 'Maison Leflaive Puligny Montrachet 2021', 'Domaine Leflaive Puligny-Montrachet 1er Cru Pucelles 2021']],
  'A grand cru is named, not just ranked': [W('Domaine Leflaive', 'Bâtard-Montrachet Grand Cru', 2019, 'Bâtard-Montrachet', 'Burgundy', 'White', 'Chardonnay'), ['Leflaive Batard-Montrachet Grand Cru 2019'], ['Leflaive Chevalier-Montrachet Grand Cru 2019', 'Leflaive Grand Cru 2019']],
  'Regions in the name': [W('Flowers', 'Sonoma Coast Pinot Noir', 2022, 'Sonoma Coast', 'Sonoma', 'Red', 'Pinot Noir'), ['Flowers Sonoma Coast Pinot Noir 2022'], ['Flowers Russian River Valley Pinot Noir 2022', 'Flowers 2022 Sonoma Pinot Noir', 'Flowers Sonoma Coast Chardonnay 2022']],
  'A lesser wine named after the commune': [W('Château Calon-Ségur', '', 2018, 'Saint-Estèphe', 'Bordeaux'), ['Bx Calon Segur 18 Saint Estephe 2018 750ml'], ['St Estephe de Calon Segur, Saint-Estephe, France 2018', 'Le Marquis de Calon Segur 2018']],
  'A second wine asked for by name': [W('Château Latour', 'Les Forts de Latour', 2019, 'Pauillac', 'Bordeaux'), ['Les Forts de Latour 2019 750ml :: 1 / 750 ml'], ['Chateau Latour 2019']],
  'A sweet-wine château’s other wines': [W('Château La Rame', '', 2022, 'Sainte-Croix-du-Mont', 'Bordeaux', 'Dessert'), ['Chateau La Rame Sainte-Croix-du-Mont, Bordeaux 2022', 'Chateau La Rame 2022'], ['Chateau La Rame Bordeaux 2022', 'Chateau La Rame Bordeaux Rouge 2022']],
  'Yquem and its dry white': [W("Château d'Yquem", '', 2015, 'Sauternes', 'Bordeaux', 'Dessert'), ['Yquem - 2015 (750ml)'], ['Y de Yquem 2015', 'Y de Yquem 2015 Bordeaux Blanc']],
};
for (const [name, [wine, yes, no]] of Object.entries(CASES)) test(name, () => check(wine, yes, no));

const perDollar = (of) => Object.entries(of).map(([quote, rate]) => ({ base: 'USD', quote, rate }));

test('a magnum matches magnums only', () => check({ ...OPUS, sizeMl: 1500 }, ['Opus One 2019 1.5L', 'Opus One 2019 Magnum', 'Opus One 2019 :: 1500ml'], ['Opus One 2019', 'Opus One 2019 750ml']));
test('sizes', () => {
  for (const [s, ml] of [['1.5L', 1500], ['750 ML', 750], ['75cl', 750], ['3 Liter', 3000], ['half bottle', 375], ['Double Magnum', 3000], ['Magnum 1.5L', 1500], ['Opus One', 0], ['750ml or 1.5L', -1]]) assert.equal(sizeIn(s), ml, s);
});
test('nothing to go on: no search, no match', () => {
  assert.equal(wineTerms({ producer: '', name: 'Merlot' }), null);
  assert.equal(wineTerms({ producer: 'The Winery' }), null);
  assert.equal(searchText(wineTerms(MARGAUX)), 'margaux 2015');
  assert.equal(searchText(wineTerms(DOM_P)), 'dom perignon 2013');
});

const L = (shop, price, o = {}) => ({ shop, title: 'Opus One 2019', variant: 'Default Title', inStock: true, price, currency: 'USD', url: `https://${shop}/products/x`, ...o });
const [A, B, C, D] = Object.keys(SHOPS);
test('the middle of one offer a shop, in stock first', () => {
  const r = priceFromListings(OPUS, [L(A, 400), L(A, 390), L(B, 420), L(C, 440), L(D, 300, { inStock: false })]);
  assert.deepEqual([r.price, r.low, r.high, r.soldOut, r.sources.length], [420, 390, 440, false, 3]);
  assert.equal(r.sources[0].publisher, SHOPS[A]);
});
test('sold out everywhere: the last asking prices, and says so', () => {
  const r = priceFromListings(OPUS, [L(A, 400, { inStock: false }), L(B, 420, { inStock: false })]);
  assert.deepEqual([r.price, r.soldOut], [410, true]);
});
test('an outlier is dropped; two offers that disagree give no price', () => {
  assert.equal(priceFromListings(OPUS, [L(A, 400), L(B, 420), L(C, 39)]).price, 410);
  assert.equal(priceFromListings(OPUS, [L(A, 80), L(B, 200)]).price, null);
  assert.equal(priceFromListings(OPUS, [L(A, 80), L(B, 200, { inStock: false })]).price, null, 'sold out or not');
});
test('zero, absurd and foreign prices are ignored', () => {
  assert.equal(priceFromListings(OPUS, [L(A, 0), L(B, 999999), L(C, 400, { currency: 'CAD' }), L(D, NaN)]).price, null);
});

test('asking: name and vintage only, bad shops skipped, links stay on the shop', async () => {
  const ALL = Object.keys(SHOPS).length;
  const sent = [];
  const node = { title: 'Opus One 2019', handle: 'opus/../x', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: '410.0', currencyCode: 'USD' } }] } };
  const fetch = async (url, o) => {
    sent.push([url, o]);
    if (sent.length === 1) throw new TypeError('down');
    if (sent.length === 2) return new Response('no', { status: 429 });
    if (sent.length === 3) return new Response('<html>');
    return Response.json({ data: { exact: { nodes: sent.length === 4 ? [node] : [] }, any: { nodes: sent.length === 4 ? [node] : [] } } });
  };
  const r = await shopPrice({ ...OPUS, notes: 'secret', purchasePrice: 777 }, { fetch });
  assert.deepEqual([r.price, r.asked, r.answered], [410, ALL, ALL - 3]);
  assert.equal(sent.length, ALL);
  assert.equal(JSON.parse(sent[0][1].body).variables.q, 'opus one 2019');
  assert.equal(JSON.parse(sent[0][1].body).variables.any, 'opus one');
  assert.doesNotMatch(JSON.stringify(sent), /secret|777/);
  assert.deepEqual([sent[0][1].credentials, sent[0][1].referrerPolicy], ['omit', 'no-referrer']);
  assert.equal(r.sources[0].url, `https://${D}/products/opus%2F..%2Fx`);
});
test('no shop reachable, a slow shop, a cancelled check', async () => {
  await assert.rejects(shopPrice(OPUS, { fetch: async () => { throw new TypeError('x'); } }), { code: 'offline' });
  const hang = (_, o) => new Promise((_r, rej) => { o.signal.addEventListener('abort', () => rej(new Error('aborted'))); });
  await assert.rejects(shopPrice(OPUS, { fetch: hang, timeoutMs: 20 }), { code: 'offline' });
  const ctl = new AbortController();
  const p = shopPrice(OPUS, { fetch: hang, signal: ctl.signal });
  ctl.abort();
  await assert.rejects(p, { code: 'aborted' });
});
test('the page may reach exactly these shops', () => {
  const csp = readFileSync(new URL('../index.html', import.meta.url), 'utf8').match(/connect-src ([^;]+)/)[1].split(' ');
  assert.deepEqual(csp.filter((h) => !/^'self'$|anthropic|github|jsdelivr/.test(h)).sort(), [...Object.keys(SHOPS), ...Object.keys(MORE_SHOPS), ...Object.keys(WINERIES), ...Object.keys(ABROAD), ...Object.values(CARRIERS).flatMap(Object.keys), ...Object.values(WINERIES_ABROAD).flatMap(Object.keys), new URL(RATES_URL).host, FEEDS_HOST].map((h) => `https://${h}`).sort());
});

test('no listing of this vintage: estimated from close ones, and labelled', () => {
  const at = (shop, y, price, o = {}) => L(shop, price, { title: `Opus One ${y}`, ...o });
  const r = priceFromListings(OPUS, [at('a', 2018, 300), at('b', 2018, 340), at('c', 2020, 360), at('d', 2020, 900, { title: 'Opus One 2020 1.5L' })]);
  assert.equal(r.price, 340, 'middle of each vintage’s middle price');
  assert.deepEqual(r.vintages, [2018, 2020]);
  assert.equal(r.sources.length, 3);
  // This vintage's own price always wins.
  const own = priceFromListings(OPUS, [at('a', 2019, 400), at('b', 2018, 300)]);
  assert.deepEqual([own.price, own.vintages], [400, null]);
  // Too far away, too different from each other, too old, or without a vintage: nothing.
  for (const l of [[at('a', 2015, 300)], [at('a', 2004, 60)], [at('a', 2018, 100), at('b', 2020, 300)], [at('a', '', 300)], [at('a', '2018 2020', 300)]]) assert.equal(priceFromListings(OPUS, l).price, null);
  assert.equal(priceFromListings({ ...OPUS, vintage: 1985 }, [at('a', 1986, 300)]).price, null);
  assert.equal(priceFromListings({ ...OPUS, vintage: '' }, [at('a', 2018, 300)]).price, null);
});
test('a case sold as a variant is not a bottle', () => check(W('Melini', 'Chianti Riserva', 2012, 'Chianti', 'Tuscany'),
  ['Melini Chianti Riserva :: 750mL / 1 / 2012'], ['Melini Chianti Riserva :: 750mL / 12 / 2012', 'Melini Chianti Riserva :: 750mL / 6 / 2012']));

const STORE = (host, wine, products) => shopPrice(wine, { shops: [], fetch: async (url, o) => {
  assert.equal(new URL(url).host, host);
  assert.equal(JSON.parse(o.body).variables.q.includes(String(wine.vintage)), true);
  const nodes = products.map(([title, price, vendor = '', variant = 'Default Title'], i) => ({ title, handle: `x${i}`, vendor, variants: { nodes: [{ title: variant, availableForSale: true, price: { amount: String(price), currencyCode: 'USD' } }] } }));
  return Response.json({ data: { exact: { nodes }, any: { nodes } } });
} });
test('wineries: only their own wines are asked about', () => {
  const at = (producer) => wineryOf({ producer });
  assert.equal(at('Duckhorn Vineyards'), at('DECOY'));
  assert.equal(at('Turley Wine Cellars'), 'www.turleywinecellars.com');
  assert.equal(at('Stags\' Leap Winery'), 'www.stagsleap.com');
  for (const p of ['Stag\'s Leap Wine Cellars', 'Robert Mondavi Private Selection', 'Wayfarer', 'Opus One', 'Estate', '', undefined]) assert.equal(at(p), null, p);
});
test('wineries: titles without the winery’s name; the house told by vendor', async () => {
  const ff = await STORE('www.treasurywineshop.com', W('Frank Family', 'Napa Valley Cabernet Sauvignon', 2022, 'Napa Valley', 'Napa Valley'),
    [['2022 Napa Valley Cabernet Sauvignon', 60, 'STV'], ['2022 Napa Valley Cabernet Sauvignon', 45, 'FFV'], ['2022 Napa Valley Cabernet Sauvignon', 30, 'constructor']]);
  assert.deepEqual([ff.price, ff.sources[0].publisher, ff.asked], [45, 'Frank Family (the winery)', 1]);
  const turley = await STORE('www.turleywinecellars.com', W('Turley', 'Brandlin Ranch Zinfandel', 2023, 'Mount Veeder', 'Napa Valley'),
    [['2023 Brandlin Ranch Zinfandel Napa Valley', 110, '', '1.5L'], ['2023 Brandlin Ranch Zinfandel Napa Valley', 53, '', '750mL']]);
  assert.equal(turley.price, 53);
});
test('wineries: the house’s other wines are not this one', async () => {
  const none = async (host, wine, title) => assert.equal((await STORE(host, wine, [[title, 50]])).price, null, title);
  await none('www.stagsleap.com', W('Stags\' Leap Winery', 'Cabernet Sauvignon', 2018, 'Napa Valley', 'Napa Valley'), '2018 The Leap Cabernet Sauvignon');
  await none('www.sterlingvineyards.com', W('Sterling Vineyards', 'Napa Valley Sauvignon Blanc', 2023, 'Napa Valley', 'Napa Valley', 'White'), '2023 California Sauvignon Blanc');
  await none('theprisonerwinecompany.com', W('The Prisoner Wine Company', 'The Prisoner', 2023, 'Napa Valley', 'Napa Valley', 'Red', { varietal: 'Zinfandel, Cabernet Sauvignon' }), '2023 THE PRISONER CABERNET SAUVIGNON NAPA VALLEY');
  await none('www.closduval.com', W('Clos du Val', 'Estate Sauvignon Blanc', 2023, 'Yountville', 'Napa Valley', 'White'), '2023 Sauvignon Blanc, Napa Valley');
});

test('under $250: vintages up to six years away, then under $100 listings without a vintage', () => {
  const wine = W('Ridge', 'Three Valleys Zinfandel', 2019, 'Sonoma County', 'Sonoma');
  const at = (shop, y, price) => L(shop, price, { title: `Ridge Three Valleys Zinfandel ${y}`.trim() });
  const get = (list, w = wine) => { const r = priceFromListings(w, list, { thisYear: 2026 }); return [r.price, r.vintages, r.undated]; };
  assert.deepEqual(get([at('a', 2024, 30), at('b', '', 40)]), [30, [2024], false]);
  assert.deepEqual(get([at('a', 2021, 28), at('b', 2024, 34)]), [28, [2021], false], 'closest first');
  assert.deepEqual(get([at('a', '', 28), at('b', '', 32)]), [30, null, true]);
  assert.deepEqual(get([at('a', 2019, 35), at('b', '', 28)]), [35, null, false], 'its own vintage wins');
  assert.equal(get([at('a', 2024, 130)])[0], 130);
  assert.equal(get([at('a', 2024, 260)])[0], null, 'dearer wines move too much');
  assert.equal(get([at('a', '', 130)])[0], null);
  assert.equal(get([at('a', '', 20), at('b', '', 60)])[0], null, 'they disagree');
  assert.equal(get([at('a', '', 28)], { ...wine, vintage: 2010 })[0], null, 'an old bottle isn’t the one on the shelf');
});
test('more words about a wine already named', () => {
  check(W('Materra', 'Right Bank', 2018, 'Napa Valley', 'Napa Valley'), ['Materra Right Bank, Oak Knoll District, USA 2018', 'Materra Right Bank Red Bordeaux Blend 2018'], ['Materra Right Bank Reserve 2018']);
  check(W('HALL', 'Cabernet Sauvignon', 2018, 'Napa Valley', 'Napa Valley'), ['Hall Cabernet Sauvignon Napa Valley 2018'], ['Hall Cabernet Sauvignon Howell Mountain 2018', 'Hall Cuvee Cabernet Sauvignon 2018']);
  check(W('Clos Uroulat', 'Cuvée Marie', 2017, 'Jurançon Sec', 'Southwest', 'White'), ["Clos Uroulat Jurancon Sec 'Marie' 2017", 'Clos Uroulat Cuvee Marie 2017'], ['Clos Uroulat Jurancon Sec 2017']);
});

test('asking: every way shops write a name', () => {
  const q = (...a) => searchText(wineTerms(W(...a)));
  assert.equal(q('St. Francis Winery', 'Merlot', 2020), '(saint OR st) francis merlot 2020');
  assert.equal(q('d’Arenberg', 'The Dead Arm Shiraz', 2019), "(arenberg OR d'arenberg) dead arm 2019");
  assert.equal(q("Frog's Leap", 'Zinfandel', 2021), "(frogs OR frog's) leap zinfandel 2021");
  assert.equal(q('Elderton', 'Shiraz', 2019), 'elderton (syrah OR shiraz) 2019');
  assert.equal(q('Calera', 'Mt. Harlan Chardonnay', 2022), 'calera (mount OR mt) harlan 2022');
  assert.equal(q('M. Chapoutier', 'La Sizeranne', 2020), 'chapoutier sizeranne 2020', 'initials come and go');
  assert.equal(q('J Vineyards', 'Cuvée 20', ''), 'j 20');
});

test('the same wine in other words', () => {
  const same = (w, title) => assert.equal(titleProblem(wineTerms(w), title), '', title);
  const not = (w, title) => assert.notEqual(titleProblem(wineTerms(w), title), '', title);
  same(W('Dutton-Goldfield', 'Walker Hill Vineyard Chardonnay', 2023, 'Green Valley of Russian River Valley', 'Sonoma County'), '2023 Dutton-Goldfield Walker Hill Chardonnay');
  const estate = W('Williams Selyem', 'Estate Vineyard Chardonnay', 2021, 'Russian River Valley', 'Sonoma County');
  not(estate, 'Williams Selyem Chardonnay Three Sisters Vineyard 2021');
  not(estate, 'Williams Selyem Chardonnay 2021');
  same(W('Domaine Denis Mortet', 'Chambertin Grand Cru', 2019, 'Chambertin', 'Burgundy'), '2019 Domaine Denis Mortet Chambertin Grand Cru Cote de Nuits, France');
  not(W('Louis Jadot', 'Bourgogne', 2021, 'Bourgogne', 'Burgundy'), 'Louis Jadot Bourgogne Cote de Nuits-Villages 2021');
  const breuer = { ...W('Georg Breuer', 'Nonnenberg Riesling', 2021, '', 'Rheingau'), type: 'white' };
  same(breuer, "Georg Breuer Riesling 'Nonnenberg' Monopol Trocken, Rheingau 2021");
  not({ ...breuer, name: 'Nonnenberg Riesling Auslese' }, 'Georg Breuer Nonnenberg Riesling Auslese Trocken 2021');
  same({ ...W('CVNE', 'Cune Monopole', 2023, 'Rioja DOCa', 'Rioja'), type: 'white' }, 'CVNE Cune Blanco Monopole 2023');
  not({ ...W('CVNE', 'Cune Crianza', 2020, 'Rioja DOCa', 'Rioja'), type: 'red' }, 'CVNE Cune Crianza Blanco 2020');
});

test('estimates: one far-off listing is left out, and an undated one never overrules dated ones', () => {
  const w = W('Calera', 'Mt. Harlan Chardonnay', 2022, 'Mt. Harlan', 'Central Coast');
  const at = (title, price, shop) => ({ shop, title, variant: '', inStock: true, price, currency: 'USD', url: '' });
  const dated = [at('2023 Calera Mt. Harlan Chardonnay', 60, 'a'), at('2020 Calera Mount Harlan Chardonnay', 70, 'b')];
  const undated = at('Calera Mt Harlan Chardonnay', 14.97, 'c');
  const r = priceFromListings(w, [...dated, at('2020 Calera Chardonnay Mount Harlan', 420, 'd'), undated], { thisYear: 2026 });
  assert.equal(r.price, 65);
  assert.deepEqual(r.vintages, [2020, 2023]);
  assert.equal(priceFromListings(w, [dated[0], at('2020 Calera Mt Harlan Chardonnay', 420, 'd'), undated], { thisYear: 2026 }).price, null);
});

test('seven to nine years away under $250, ten to fourteen under $100, if nothing closer', () => {
  const w = W('Lewis Cellars', 'The Big Blend', 2015, 'Napa Valley', 'Napa Valley');
  const at = (y, price) => ({ shop: String(y), title: `Lewis Cellars The Big Blend ${y}`, variant: '', inStock: true, price, currency: 'USD', url: '' });
  assert.deepEqual(priceFromListings(w, [at(2022, 73)], { thisYear: 2026 }).vintages, [2022]);
  assert.equal(priceFromListings(w, [at(2022, 173)], { thisYear: 2026 }).price, 173);
  assert.equal(priceFromListings(w, [at(2022, 273)], { thisYear: 2026 }).price, null);
  assert.deepEqual(priceFromListings(w, [at(2025, 73)], { thisYear: 2026 }).vintages, [2025]);
  assert.equal(priceFromListings(w, [at(2025, 173)], { thisYear: 2026 }).price, null);
  assert.equal(priceFromListings({ ...w, vintage: 2010 }, [at(2025, 73)], { thisYear: 2026 }).price, null);
  assert.deepEqual(priceFromListings(w, [at(2022, 73), at(2018, 60)], { thisYear: 2026 }).vintages, [2018]);
});

test('two offers that disagree: other vintages settle it, if they can', () => {
  const at = (shop, y, price) => L(shop, price, { title: `Opus One ${y}` });
  const get = (...l) => priceFromListings(OPUS, l, { thisYear: 2026 });
  const r = get(at('a', 2019, 390), at('b', 2019, 900), at('c', 2018, 360), at('d', 2020, 400));
  assert.deepEqual([r.price, r.vintages, r.sources.length], [390, null, 1]);
  assert.equal(get(at('a', 2019, 390), at('b', 2019, 900)).price, null);
  assert.equal(get(at('a', 2019, 390), at('b', 2019, 900), at('c', 2018, 590)).price, null, 'near neither');
});

test('shops abroad: only if allowed, only when no US shop has it, in dollars', async () => {
  const wine = W('Passopisciaro', 'Contrada G', 2018, 'Terre Siciliane IGT', 'Sicily');
  const reply = (title, amount, currencyCode) => { const nodes = title ? [{ title, handle: 'x', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount, currencyCode } }] } }] : []; return Response.json({ data: { exact: { nodes }, any: { nodes } } }); };
  const run = async ({ us = '', rates = { EUR: 0.8, GBP: 0.5, AUD: 1.6, ZAR: 16, CLP: 1000 }, ...o }) => {
    const hosts = [];
    const fetch = async (url) => {
      const h = new URL(url).host;
      hosts.push(h);
      if (url === RATES_URL) return rates ? Response.json(perDollar(rates)) : new Response('down', { status: 503 });
      if (h === 'www.xtrawine.com') return reply('Passopisciaro Contrada G 2018', '40.0', 'EUR');
      if (h === 'nywines.co.uk') return reply('Passopisciaro Contrada G 2018', '30.0', 'GBP');
      if (h === 'zyn.ca') return reply('Passopisciaro Contrada G 2018', '1.0', 'XXX');
      return reply(h === 'www.zachys.com' ? us : '', '45.0', 'USD');
    };
    return { r: await shopPrice(wine, { fetch, ...o }), abroad: hosts.filter((h) => Object.hasOwn(ABROAD, h)).length };
  };
  // The rate is kept for the day, so the failure comes first.
  let x = await run({ abroad: true, rates: null });
  assert.equal(x.r.price, null, 'no rate, no price');
  x = await run({});
  assert.deepEqual([x.r.price, x.r.abroad, x.abroad], [null, undefined, 0]);
  x = await run({ abroad: true, us: 'Passopisciaro Contrada G 2018' });
  assert.deepEqual([x.r.price, x.r.abroad, x.abroad], [45, undefined, 0]);
  x = await run({ abroad: true });
  assert.deepEqual([x.r.price, x.r.currency, x.r.abroad, x.abroad], [55, 'USD', true, abroadFor(wine).length]);
  assert.deepEqual(x.r.sources.map((s) => [s.publisher, s.price]), [['Xtrawine (Italy)', 50], ['NY Wines (UK)', 60]]);
});

test('wineries found under another address', () => {
  assert.equal(wineryOf({ producer: 'St. Supéry Estate Vineyards & Winery' }), 'www.stsupery.com');
  assert.equal(wineryOf({ producer: 'Spring Mountain Vineyard' }), 'club.springmountainvineyard.com');
  assert.equal(wineryOf({ producer: 'Retro Cellars' }), 'www.retrocellars.com');
});

test('a winery abroad: last, only for its own wines, only where its country matches', async () => {
  const of = (producer, country) => wineryAbroad({ producer, country })?.host ?? null;
  assert.equal(of('Torbreck Vintners', 'Australia'), null);
  assert.equal(of('Torbreck', 'Australia'), 'torbreck.com');
  assert.equal(of('Denbies Wine Estate', 'England'), 'www.denbies.co.uk');
  assert.deepEqual([of('Torbreck', ''), of('Torbreck', 'USA'), of('Woodlands', 'USA'), of('Taylor’s', 'Portugal')], [null, null, null, null]);
  const wine = { producer: 'Torbreck', name: 'The Gask', varietal: 'Shiraz', vintage: 2024, region: 'Barossa', country: 'Australia', type: 'red' };
  const node = (title, amount, currencyCode) => ({ title, handle: title, vendor: 'V', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount, currencyCode } }] } });
  const run = async (shopHas, abroad = true) => {
    const hosts = [];
    const fetch = async (url) => {
      const { host } = new URL(url);
      hosts.push(host);
      if (host === new URL(RATES_URL).host) return Response.json(perDollar({ AUD: 1.6, EUR: 0.8 }));
      const nodes = host === 'torbreck.com' ? [node('2024 The Gask Shiraz', '80.0', 'AUD'), node('2024 The Struie Shiraz', '60.0', 'AUD')] : host === 'hic.wine' && shopHas ? [node('Torbreck The Gask 2024', '64', 'EUR')] : [];
      return new Response(JSON.stringify({ data: { exact: { nodes }, any: { nodes: [] } } }));
    };
    const r = await shopPrice(wine, { fetch, abroad });
    return [r.price, r.abroad, r.sources[0]?.publisher, hosts.filter((h) => Object.values(WINERIES_ABROAD).some((l) => Object.hasOwn(l, h)))];
  };
  const [price, abroad, publisher, asked] = await run(false);
  assert.equal(price, 50);
  assert.deepEqual([abroad, publisher, asked], [true, 'Torbreck (the winery)', ['torbreck.com']]);
  assert.deepEqual((await run(true)).slice(2), ['Hic! (UK)', []]);
  assert.deepEqual(await run(false, false), [null, undefined, undefined, []]);
});

test('names shops write differently, and grapes only the wine names', () => {
  const ok = (wine, title) => titleProblem(wineTerms(wine), title);
  const hartford = W('Hartford Family Winery', 'Fog Dance Pinot Noir', 2015, 'Green Valley of Russian River Valley', 'Sonoma', 'Red', 'Pinot Noir');
  assert.equal(ok(hartford, '2015 Hartford Court Pinot Noir Fog Dance 750mL'), '');
  const blankiet = W('Blankiet Estate', 'Rive Droite', 2019, 'Napa Valley', 'Napa Valley');
  assert.equal(ok(blankiet, 'Blankiet Estate Paradise Hills Vineyard Rive Droite - 2019 (750ml)'), '');
  assert.notEqual(ok(blankiet, '2019 Blankiet Estate Paradise Hills Vineyard Proprietary Red'), '');
  assert.equal(ok(W('Luigi Einaudi', 'Vigna Tecc Dogliani Superiore', 2021, 'Dogliani DOCG', 'Piedmont', 'Red', 'Dolcetto'), '2021 Poderi Luigi Einaudi Vigna Tecc Dogliani Superiore'), '');
  assert.equal(ok(W('Tikveš', 'Bela Voda Red', 2019, '', '', 'Red', 'Vranec, Plavec'), '2019 Tikves Winery - Bela Voda Vranec-Plavec'), '');
  assert.notEqual(ok(W('Muxagat', '', 2019, 'Douro DOC', 'Douro', 'Red', 'Touriga Nacional, Touriga Franca, Tinta Barroca'), 'Muxagat Douro Tinto Barroca 2019'), '');
});

test('one bottle, however a shop says it, is one bottle', () => {
  const w = W('Spy Valley', 'Pinot Gris', 2025, 'Marlborough', 'Marlborough', 'White', 'Pinot Gris');
  const ok = (title, variant) => titleProblem(wineTerms(w), title, variant);
  for (const v of ['Bottle', 'Single Bottle', 'Single', 'BOTT', 'RRP', '1 bottle', 'By Bottle', 'Bottle(s)', 'Bouteille (75 cl)', 'Botella 750ml', '1 botella 0.75L', '2025 / Bouteille', 'Standard 0.75L', 'Standard Bottle (750ml)']) assert.equal(ok('Spy Valley Pinot Gris 2025', v), '', v);
  assert.equal(ok('Spy Valley <br />Pinot Gris 2025 Bottle'), '');
  assert.equal(ok('Spy Valley Pinot Gris lt. 0.75 (2025)'), '');
  for (const v of ['Case of 6', '6 Bottles', '6 x Bottle', 'Dozen']) assert.equal(ok('Spy Valley Pinot Gris 2025', v), 'pack', v);
  assert.equal(ok('Spy Valley Pinot Gris 2025 Dozen', 'Single'), 'pack');
  assert.equal(ok('Spy Valley Pinot Gris 2025. Caja de seis botellas.'), 'pack');
  assert.match(ok('Spy Valley Pinot Gris 2025', 'Magnum'), /^size/);
  assert.match(ok('Spy Valley Pinot Gris 2025 375ml', 'Bottle'), /^size/);
});
test('without alcohol, a cheaper California line, and a house one letter away are other wines', () => {
  const giesen = W('Giesen', 'Riesling', '', 'Marlborough', 'Marlborough', 'White', 'Riesling');
  assert.equal(titleProblem(wineTerms(giesen), 'Giesen 0% Riesling'), 'without alcohol');
  assert.equal(titleProblem(wineTerms(giesen), 'Giesen Riesling Non-Alcoholic'), 'without alcohol');
  assert.equal(titleProblem(wineTerms(giesen), 'Giesen Riesling'), '');
  const sterling = W('Sterling Vineyards', 'Napa Valley Cabernet Sauvignon', 2023, 'Napa Valley', 'Napa Valley', 'Red', 'Cabernet Sauvignon');
  assert.equal(titleProblem(wineTerms(sterling), 'Sterling 2023 California Cabernet Sauvignon'), 'wider region');
  assert.equal(titleProblem(wineTerms(sterling), 'Sterling 2023 Napa Valley Cabernet Sauvignon, California'), '');
  const ravine = W('Ravine Vineyard Estate Winery', 'Chardonnay', 2023, 'Niagara', 'Ontario', 'White', 'Chardonnay');
  assert.equal(titleProblem(wineTerms(ravine), '2023 Ravines Chardonnay'), 'producer');
  assert.equal(titleProblem(wineTerms(ravine), "2023 Ravine's Chardonnay"), '');
});

test('the other US shops: only when the main ones have no price; shops abroad: by the wine’s country', async () => {
  const wine = { producer: 'Beyerskloof', name: 'Diesel Pinotage', varietal: 'Pinotage', vintage: 2021, region: 'Stellenbosch', country: 'South Africa', type: 'red' };
  const run = async (at, w = wine) => {
    const hosts = [];
    const fetch = async (url) => {
      const { host } = new URL(url);
      if (url === RATES_URL) return Response.json(perDollar({ EUR: 0.8, ZAR: 16, GBP: 0.8 }));
      hosts.push(host);
      const nodes = at[host] ? [{ title: 'Beyerskloof Diesel Pinotage 2021', handle: 'd', vendor: 'V', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: at[host][0], currencyCode: at[host][1] } }] } }] : [];
      return Response.json({ data: { exact: { nodes }, any: { nodes: [] } } });
    };
    const r = await shopPrice(w, { fetch, abroad: true });
    const n = (list) => hosts.filter((h) => Object.hasOwn(list, h)).length;
    return [r.price, r.sources[0]?.publisher, n(SHOPS), n(MORE_SHOPS), n(ABROAD)];
  };
  const [main, more] = [Object.keys(SHOPS).length, Object.keys(MORE_SHOPS).length];
  assert.deepEqual(await run({ 'www.zachys.com': ['90', 'USD'], 'woodencork.com': ['95', 'USD'] }), [90, 'Zachys', main, 0, 0]);
  assert.deepEqual(await run({ 'woodencork.com': ['95', 'USD'] }), [95, 'Wooden Cork', main, more, 0]);
  const far = abroadFor(wine).length;
  assert.ok(far > 10 && far < Object.keys(ABROAD).length);
  assert.deepEqual(await run({ 'perfectewijn.nl': ['72', 'EUR'], 'www.wineofthemonth.co.za': ['640', 'ZAR'] }), [90, 'Perfecte Wijn (the Netherlands)', main, more, far], 'prices at home, half as high, don’t count');
  assert.deepEqual(await run({ 'www.wineofthemonth.co.za': ['640', 'ZAR'] }), [40, 'Wine of the Month (South Africa)', main, more, far], 'unless nobody else has it');
  assert.ok(!abroadFor({ country: 'Italy' }).includes('www.wineofthemonth.co.za') && abroadFor({ country: 'United States' }).length > abroadFor({}).length);
});

test('ways shops shorten a wine that is still this one', () => {
  const P = (o, title) => titleProblem(wineTerms({ vintage: 2021, type: 'red', varietal: '', region: '', country: 'France', ...o }), title);
  const same = (o, ...titles) => { for (const x of titles) assert.equal(P(o, x), '', x); };
  const other = (o, ...titles) => { for (const x of titles) assert.notEqual(P(o, x), '', x); };
  // First names dropped or added, unless several houses share the surname.
  same({ producer: 'Domaine Bernard Gripa', name: 'Saint-Péray', appellation: 'Saint-Péray', region: 'Rhône', type: 'white' }, 'Gripa Saint-Peray 2021', 'Gripa, Bernard Saint Peray 2021');
  same({ producer: 'Hirtzberger', name: 'Riesling Smaragd Steinporz', region: 'Wachau', country: 'Austria', varietal: 'Riesling', type: 'white' }, '2021 Franz Hirtzberger Ried Steinporz Riesling Smaragd');
  other({ producer: 'Domaine Bernard Moreau et Fils', name: 'Chassagne-Montrachet', appellation: 'Chassagne-Montrachet', region: 'Burgundy' }, 'Alex Moreau Chassagne Montrachet 2021', 'Moreau Chassagne Montrachet 2021');
  other({ producer: 'Bouchard Père & Fils', name: 'Chablis', appellation: 'Chablis', region: 'Burgundy', type: 'white' }, 'Pascal Bouchard Chablis 2021');
  // A Burgundy vineyard says its class; a village doesn't.
  const b = { region: 'Burgundy' };
  same({ ...b, producer: 'Domaine Dujac', name: 'Bonnes-Mares Grand Cru', appellation: 'Bonnes-Mares' }, '2021 Dujac Bonnes Mares 750mL');
  same({ ...b, producer: 'Domaine François Raveneau', name: 'Chablis Grand Cru Blanchot', appellation: 'Chablis Grand Cru', type: 'white' }, 'Raveneau Chablis Blanchot 2021');
  other({ ...b, producer: 'Louis Latour', name: 'Chablis 1er Cru', appellation: 'Chablis Premier Cru', type: 'white' }, 'Chablis Louis Latour 2021');
  other({ ...b, producer: 'Domaine Dujac', name: 'Chambolle-Musigny 1er Cru', appellation: 'Chambolle-Musigny Premier Cru' }, 'Dujac Chambolle Musigny 2021');
  other({ ...b, producer: 'Louis Jadot', name: 'Échezeaux Grand Cru', appellation: 'Échezeaux' }, 'Louis Jadot Grands Echezeaux 2021');
  other({ ...b, producer: 'Louis Jadot', name: 'Montrachet Grand Cru', appellation: 'Montrachet', type: 'white' }, 'Louis Jadot Puligny Montrachet Folatieres 1er Cru 2021');
  // German: GG written out, the village left to its vineyard.
  const g = { country: 'Germany', varietal: 'Riesling', type: 'white' };
  same({ ...g, producer: 'Schlossgut Diel', name: 'Dorsheimer Pittermännchen Riesling GG', region: 'Nahe' }, 'Schlossgut Diel Dorsheimer Pittermannchen Riesling Grosses Gewachs 2021', 'Schlossgut Diel Pittermannchen Riesling GG 2021');
  other({ ...g, producer: 'Schätzel', name: 'Niersteiner Riesling Kabinett', region: 'Rheinhessen' }, 'Schatzel Riesling Kabinett 2021');
  other({ ...g, producer: 'Schätzel', name: 'Niersteiner Hipping Riesling Kabinett', region: 'Rheinhessen' }, 'Schatzel Niersteiner Riesling Kabinett 2021');
  // Port says so; a named Champagne may say how dry it is, a plain one may not.
  same({ producer: 'Cockburn’s', name: 'Fine Ruby', appellation: 'Porto DOC', region: 'Douro', country: 'Portugal', type: 'fortified', vintage: '' }, 'NV Cockburn\'s Fine Ruby Port');
  same({ producer: 'Vouette et Sorbée', name: 'Fidèle', appellation: 'Champagne', region: 'Champagne', type: 'sparkling' }, 'Vouette et Sorbee Fidele Brut Nature 2021');
  other({ producer: 'Drappier', name: 'Brut', appellation: 'Champagne', region: 'Champagne', type: 'sparkling' }, 'Drappier Blanc de Blancs Brut 2021', 'Drappier Brut Nature 2021');
  same({ producer: 'Stags’ Leap Winery', name: 'Petite Sirah', appellation: 'Napa Valley', region: 'Napa Valley', country: 'USA', varietal: 'Petite Sirah' }, 'Stags Leap Winery Petite Syrah 2021');
});

test('a long word misspelt by one letter is still that word; two real names a letter apart are not', () => {
  const P = (o, title) => titleProblem(wineTerms({ vintage: 2021, type: 'white', varietal: '', region: 'Burgundy', country: 'France', ...o }), title);
  assert.equal(P({ producer: 'Van Volxem', name: 'Scharzhofberger Riesling', region: 'Mosel', country: 'Germany', varietal: 'Riesling' }, 'Van Volxem Schartzhofberger Riesling 2021'), '');
  assert.equal(P({ producer: 'Quartz Reef', name: 'Méthode Traditionnelle Brut', region: 'Central Otago', country: 'New Zealand', type: 'sparkling', vintage: '' }, 'NV Quartz Reef Mèthode Traditionelle Brut'), '');
  assert.notEqual(P({ producer: 'Domaine Leflaive', name: 'Puligny-Montrachet 1er Cru Les Combettes', appellation: 'Puligny-Montrachet Premier Cru' }, 'Domaine Leflaive Puligny-Montrachet 1er Cru Les Combottes 2021'), '');
  assert.notEqual(P({ producer: 'Domaine X. Bruno', name: 'Marchese Bianco', region: 'Tuscany', country: 'Italy' }, 'X. Bruno Marchesa Bianco 2021'), '');
});

test('shops known to carry a producer are asked about its wines, and no others', async () => {
  const shops = Object.entries(CARRIERS).flatMap(([place, list]) => Object.entries(list).map(([host, name]) => ({ host, name, place })));
  assert.equal(new Set(shops.map((x) => x.host)).size, shops.length);
  for (const [key, list] of CARRIED) assert.ok(key === houseKey(key) && list.split(' ').every((n) => shops[parseInt(n, 36)]), key);
  assert.ok(shops.every((x) => x.name && /^[a-z0-9.-]+$/.test(x.host)) && CARRIED.size > 1000);
  assert.deepEqual(await carriersOf({ producer: 'Nobody Has Heard Of This' }), []);
  const wine = { producer: 'Testhouse', name: 'Hill Riesling', varietal: 'Riesling', vintage: 2021, region: 'Mosel', country: 'Germany', type: 'white' };
  const carriers = async () => [{ host: 'us.example', name: 'Uncommon', place: '' }, { host: 'far.example', name: 'Fern', place: 'Germany' }];
  const run = async (at, o) => {
    const asked = [];
    const fetch = async (url) => {
      const { host } = new URL(url);
      if (url === RATES_URL) return Response.json(perDollar({ EUR: 0.8, CLP: 1000 }));
      asked.push(host);
      const nodes = at[host] ? [{ title: 'Testhouse Hill Riesling 2021', handle: 'd', vendor: 'V', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: at[host] }] } }] : [];
      return Response.json({ data: { exact: { nodes }, any: { nodes: [] } } });
    };
    const r = await shopPrice(wine, { fetch, carriers, ...o });
    return [r.price, r.sources[0]?.publisher, asked.includes('us.example'), asked.includes('far.example')];
  };
  const eur = { amount: '16', currencyCode: 'EUR' };
  assert.deepEqual(await run({ 'www.zachys.com': { amount: '30', currencyCode: 'USD' } }), [30, 'Zachys', false, false]);
  assert.deepEqual(await run({ 'us.example': { amount: '25', currencyCode: 'USD' }, 'far.example': eur }), [25, 'Uncommon', true, false]);
  assert.deepEqual(await run({ 'far.example': eur }), [null, undefined, true, false], 'abroad only if allowed');
  assert.deepEqual(await run({ 'far.example': eur }, { abroad: true }), [20, 'Fern (Germany)', true, true]);
  assert.deepEqual(await run({ 'far.example': { amount: '18000', currencyCode: 'CLP' } }, { abroad: true }), [18, 'Fern (Germany)', true, true]);
});

test('a shop’s own words about a listing are not the wine’s', () => {
  const P = (title) => titleProblem(wineTerms({ producer: 'Château Rousset', name: '', vintage: 1986, appellation: 'Côtes de Bourg', region: 'Bordeaux', country: 'France', type: 'red', varietal: '' }), title);
  for (const x of ['Vin Année 1986 Château Rousset', 'Chateau Rousset 1986 (1x75cl)', 'Château Rousset 1986 Available', 'Botella Chateau Rousset 1986']) assert.equal(P(x), '', x);
  for (const x of ['Château Rousset 1986 6x75cl', 'Château Rousset Cuvée Prestige Bio 1986']) assert.notEqual(P(x), '', x);
});

test('Los Alamos is a place, and extra trocken is another sweetness', () => {
  const W2 = (producer, name, type, varietal, country) => wineTerms({ producer, name, vintage: 2021, type, varietal, country });
  assert.equal(titleProblem(W2('Alamos', 'Pinot Noir', 'red', 'Pinot Noir', 'Argentina'), '2021 Los Alamos Vineyard Pinot Noir'), 'another house');
  assert.equal(titleProblem(W2('Alamos', 'Pinot Noir', 'red', 'Pinot Noir', 'Argentina'), 'Alamos Pinot Noir 2021'), '');
  const sekt = W2('Fürst von Metternich', 'Riesling Sekt Trocken', 'sparkling', 'Riesling', 'Germany');
  assert.equal(titleProblem(sekt, 'Fürst von Metternich Riesling Sekt trocken 2021'), '');
  assert.notEqual(titleProblem(sekt, 'Fürst von Metternich Riesling Sekt extra trocken 2021'), '');
});

test('brands sold under their own name; Imperial is not always a size; years and VORS', () => {
  const P = (producer, name, type, country, title, x = {}) => titleProblem(wineTerms({ producer, name, type, country, vintage: '', ...x }), title);
  for (const [p, n, t, c, title] of [
    ['Moët & Chandon', 'Impérial Brut', 'sparkling', 'France', 'Moet & Chandon Imperial Brut 750ml'], ['CVNE', 'Imperial Reserva', 'red', 'Spain', 'Cune Imperial Reserva'],
    ['CVNE', 'Imperial Reserva', 'red', 'Spain', 'C.V.N.E. Imperial Reserva'], ['Concha y Toro', 'Casillero del Diablo Merlot', 'red', 'Chile', 'Casillero del Diablo Merlot'],
    ['Sogrape', 'Mateus Rosé', 'rose', 'Portugal', 'Mateus Rose 750ml'], ['Fundação Eugénio de Almeida', 'Pêra-Manca', 'red', 'Portugal', 'Pera-Manca Tinto'],
    ['Cossart Gordon', '15 Year Old Bual', 'fortified', 'Portugal', 'Cossart Gordon 15 Years Bual'], ['Lustau', 'Amontillado VORS', 'fortified', 'Spain', 'Lustau Amontillado V.O.R.S. 30 Years'],
    ['Warre\'s', 'Otima 10', 'fortified', 'Portugal', 'Warres Otima 10 anos Tawny Porto'], ['Lumina', 'Pinot Grigio', 'white', 'Italy', 'Ruffino Lumina Pinot Grigio 750ml'],
    ['DuMOL', 'Charles Heintz Vineyard Chardonnay', 'white', 'USA', 'DuMOL Isobel Charles Heintz Chardonnay'],
  ]) assert.equal(P(p, n, t, c, title), '', title);
  for (const [p, n, t, c, title] of [
    ['Moët & Chandon', 'Impérial Brut', 'sparkling', 'France', 'Moet & Chandon Imperial Brut 600cl'], ['Ruinart', 'Blanc de Blancs', 'sparkling', 'France', 'Ruinart Blanc de Blancs Imperial'],
    ['Concha y Toro', 'Casillero del Diablo Merlot', 'red', 'Chile', 'Casillero del Diablo Malbec'], ['Cossart Gordon', '15 Year Old Bual', 'fortified', 'Portugal', 'Cossart Gordon 5 Years Bual'],
  ]) assert.notEqual(P(p, n, t, c, title), '', title);
});

test('a sweet or fortified wine sold only by the half litre is priced, and says so; a table wine is not', async () => {
  const run = (type, title) => shopPrice({ producer: 'Testhouse', name: 'Old Bual', type, country: 'Portugal', vintage: '' }, { carriers: async () => [], more: [], shops: ['a.example'], fetch: async () => Response.json({ data: { exact: { nodes: [] }, any: { nodes: [{ title, handle: 'x', vendor: '', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: '40', currencyCode: 'USD' } }] } }] } } }) });
  let r = await run('fortified', 'Testhouse Old Bual 500ml');
  assert.deepEqual([r.price, r.bottle], [null, undefined], 'only once every US shop was asked');
  const all = (type, title) => shopPrice({ producer: 'Testhouse', name: 'Old Bual', type, country: 'Portugal', vintage: '' }, { carriers: async () => [], more: ['b.example'], shops: ['a.example'], fetch: async () => Response.json({ data: { exact: { nodes: [] }, any: { nodes: [{ title, handle: 'x', vendor: '', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: '40', currencyCode: 'USD' } }] } }] } } }) });
  r = await all('fortified', 'Testhouse Old Bual 500ml'); assert.deepEqual([r.price, r.bottle], [40, 500]);
  r = await all('fortified', 'Testhouse Old Bual 750ml'); assert.deepEqual([r.price, r.bottle], [40, undefined]);
  r = await all('red', 'Testhouse Old Bual 500ml'); assert.equal(r.price, null);
});

test('a winery’s own feed: asked only when no US shop has the wine, and only for its own', async () => {
  assert.equal(feedOf({ producer: 'Gary Farrell Winery', country: 'USA' }), '5563');
  assert.equal(feedOf({ producer: 'Gary Farrell Winery', country: 'France' }), null);
  assert.equal(feedOf({ producer: 'Opus One', country: 'USA' }), null);
  const product = (name, o = {}, meta = {}) => ({ name, price: 75, inventory: 5, pack: false, memberOnly: false, productCategory: 'Wine', url: 'https://vinoshipper.com/shop/x/y', alcoholMeta: { vintage: '2021', varietal: 'Pinot Noir', bottleSize: { ml: 750 }, ...meta }, ...o });
  const run = async (products, title = 'Something Else') => {
    const hosts = [];
    const r = await shopPrice({ producer: 'Gary Farrell Winery', name: 'Durell Vineyard Pinot Noir', varietal: 'Pinot Noir', type: 'red', country: 'USA', region: 'Sonoma County', vintage: 2021 }, {
      carriers: async () => [], shops: ['a.example'], more: ['b.example'], fetch: async (u, o) => {
        const { host } = new URL(u); hosts.push(host);
        if (host === FEEDS_HOST) { assert.equal(o.credentials, 'omit'); return Response.json({ products }); }
        return Response.json({ data: { exact: { nodes: [] }, any: { nodes: [{ title, handle: 'x', vendor: '', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount: '70', currencyCode: 'USD' } }] } }] } } });
      } });
    return { ...r, feed: hosts.includes(FEEDS_HOST) };
  };
  let r = await run([product('Durell Vineyard'), product('Durell Vineyard Pinot Noir', { price: 160 }, { bottleSize: { ml: 1500 } }), product('Durell Vineyard Pinot Noir', { price: 400, pack: true }), product('Durell Vineyard Pinot Noir', { price: 40, memberOnly: true })]);
  assert.deepEqual([r.price, r.feed, r.sources[0].publisher, r.sources[0].url], [75, true, 'Gary Farrell Winery (the winery)', 'https://vinoshipper.com/shop/x/y']);
  r = await run([product('Durell Vineyard', { url: 'https://evil.example/' })]);
  assert.equal(r.sources[0].url, 'https://vinoshipper.com/');
  r = await run([product('Gap&#39;s Crown Vineyard')]); assert.equal(r.price, null);
  r = await run(null); assert.equal(r.price, null, 'a feed that answers oddly is left out');
  r = await run([], 'Gary Farrell Durell Vineyard Pinot Noir 2021'); assert.deepEqual([r.price, r.feed], [70, false]);
});

test('brands sold by the box or jug take that price, and say its size', async () => {
  const run = (producer, name, titles) => shopPrice({ producer, name, varietal: name, type: 'red', country: 'USA', region: 'California', vintage: '' }, { carriers: async () => [], more: ['b.example'], shops: ['a.example'], fetch: async (u) => Response.json({ data: { exact: { nodes: [] }, any: { nodes: (new URL(u).host === 'a.example' ? titles : []).map(([title, amount], i) => ({ title, handle: `h${i}`, vendor: '', variants: { nodes: [{ title: 'Default Title', availableForSale: true, price: { amount, currencyCode: 'USD' } }] } })) } } }) });
  let r = await run('Franzia', 'Merlot', [['Franzia Merlot 5L', '20'], ['Franzia Merlot 3L', '15']]);
  assert.deepEqual([r.price, r.bottle], [20, 5000]);
  r = await run('Franzia', 'Merlot', [['Franzia Merlot 5L', '20'], ['Franzia Merlot 750ml', '6']]);
  assert.deepEqual([r.price, r.bottle], [6, undefined]);
  r = await run('Bolla', 'Merlot', [['Bolla Merlot 1.5L', '16']]);
  assert.equal(r.price, null, 'other wines’ magnums are not their bottles');
});

test('a word that usually means no wine is fine in a wine’s own name', () => {
  const t = wineTerms({ producer: 'Huston Vineyards', name: 'Chicken Dinner Red', type: 'red', country: 'USA' });
  assert.equal(titleProblem(t, 'Huston Vineyards Chicken Dinner Red'), '');
  assert.notEqual(titleProblem(t, 'Huston Vineyards Chicken Dinner Red Tasting'), '');
});
