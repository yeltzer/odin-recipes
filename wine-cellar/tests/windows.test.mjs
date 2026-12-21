// Drinking windows, readiness and the drink plan.
// Run with: node --test wine-cellar/tests/*.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  WINE_TYPES, estimateWindow, effectiveWindow, matchRule, readiness, READINESS_LABELS, scheduleBottles, buildPlan,
  PLAN_BUCKETS, quarterOf, quarterStart, quarterEnd, addQuarters, quarterLabel, nextOpenDate, bottlesByDrinkBy,
  parseVintage, normalizeType, bottleCount, parseLocalDate,
} from '../js/windows.js';

const TODAY = new Date(2026, 11, 20); // 20 Dec 2026, Q4
const rule = (w) => matchRule(w).label;
const win = (w, today = TODAY) => { const e = estimateWindow(w, today); return [e.from, e.to]; };

describe('aging rules: the right rule for the wine', () => {
  const cases = [
    // [wine, expected rule label (regex)]
    [{ varietal: 'Cabernet Sauvignon', type: 'Red' }, /^Cabernet Sauvignon$/],
    [{ varietal: 'Sauvignon Blanc', type: 'White' }, /^Sauvignon Blanc$/],
    [{ name: 'Crozes-Hermitage', varietal: 'Syrah', type: 'Red' }, /Crozes/],
    [{ name: 'Hermitage', varietal: 'Syrah', type: 'Red' }, /^Hermitage$/],
    [{ name: 'Hermitage Blanc', varietal: 'Marsanne', type: 'White' }, /White Hermitage/],
    [{ name: 'Rosso di Montalcino', varietal: 'Sangiovese', type: 'Red' }, /Rosso di Montalcino/],
    [{ name: 'Brunello di Montalcino', type: 'Red' }, /^Brunello di Montalcino$/],
    [{ name: 'Brunello di Montalcino Riserva', type: 'Red' }, /Brunello.*Riserva/],
    [{ name: 'Gevrey-Chambertin', region: 'Burgundy', varietal: 'Pinot Noir', type: 'Red' }, /Village/],
    [{ name: 'Charmes-Chambertin Grand Cru', region: 'Burgundy', type: 'Red' }, /Grand Cru red/],
    [{ name: 'Chambolle-Musigny 1er Cru', type: 'Red' }, /Village/],
    [{ name: 'Vosne-Romanée', type: 'Red' }, /Village/],
    [{ name: 'Romanée-Conti', type: 'Red' }, /Grand Cru red/],
    [{ name: 'Aloxe-Corton', type: 'Red' }, /Village/],
    [{ name: 'Corton Bressandes Grand Cru', type: 'Red' }, /Grand Cru red/],
    [{ name: 'Corton-Charlemagne', varietal: 'Chardonnay', type: 'White' }, /Grand Cru white/],
    [{ name: 'Bâtard-Montrachet', type: 'White' }, /Grand Cru white/],
    [{ name: 'Puligny-Montrachet', region: 'Burgundy', type: 'White' }, /Côte de Beaune white/],
    [{ name: 'Meursault', region: 'Côte de Beaune', varietal: 'Chardonnay', type: 'White' }, /Côte de Beaune white/],
    [{ name: 'Chablis Grand Cru Les Clos', region: 'Burgundy', type: 'White' }, /Chablis Grand Cru/],
    [{ name: 'Chablis Grand Cru Les Clos', region: 'Burgundy' }, /Chablis Grand Cru/], // no type
    [{ name: 'Chablis 1er Cru Montée de Tonnerre', type: 'White' }, /Chablis Premier/],
    [{ name: 'Pouilly-Fuissé', type: 'White' }, /^White Burgundy$/],
    [{ varietal: 'Chardonnay', region: 'Burgundy', type: 'White' }, /^White Burgundy$/],
    [{ varietal: 'Chardonnay', region: 'Burgundy' }, /^White Burgundy$/], // type inferred from the grape
    [{ name: 'Bourgogne Blanc', region: 'Burgundy' }, /^White Burgundy$/],
    [{ name: 'Bourgogne Rouge', type: 'Red' }, /Pinot Noir/],
    [{ name: 'Lalande-de-Pomerol', type: 'Red' }, /satellite/],
    [{ name: 'Montagne-Saint-Émilion', type: 'Red' }, /satellite/],
    [{ name: 'Pomerol', type: 'Red' }, /^Pomerol$/],
    [{ name: 'Saint-Émilion Grand Cru Classé', type: 'Red' }, /Classified/],
    [{ name: 'St-Estèphe', region: 'Bordeaux', type: 'Red' }, /Left-bank/],
    [{ name: 'Pessac-Léognan Blanc', type: 'White' }, /White Pessac/],
    [{ name: 'Bordeaux Blanc', type: 'White' }, /^White Bordeaux$/],
    [{ name: 'Sauternes', region: 'Bordeaux', varietal: 'Sémillon', type: 'White' }, /Sauternes/],
    [{ name: 'Morgon', varietal: 'Gamay', region: 'Beaujolais', type: 'Red' }, /Morgon/],
    [{ name: 'Fleurie', varietal: 'Gamay', region: 'Beaujolais', type: 'Red' }, /^Cru Beaujolais$/],
    [{ name: 'Beaujolais Nouveau', type: 'Red' }, /Nouveau/],
    [{ name: 'Beaujolais-Villages', varietal: 'Gamay', type: 'Red' }, /Light, fruity/],
    [{ name: 'Valpolicella Ripasso', type: 'Red' }, /Ripasso/],
    [{ name: 'Valpolicella Classico Superiore Ripasso', type: 'Red' }, /Ripasso/],
    [{ name: 'Ripasso della Valpolicella', type: 'Red' }, /Ripasso/],
    [{ name: 'Valpolicella Classico', type: 'Red' }, /Light, fruity/],
    [{ name: 'Tignanello', varietal: 'Sangiovese, Cabernet Sauvignon', region: 'Tuscany', type: 'Red' }, /Super Tuscan/],
    [{ name: 'Chianti Classico Riserva', type: 'Red' }, /Chianti Classico Riserva/],
    [{ name: 'Riserva', appellation: 'Chianti Classico', type: 'Red' }, /Chianti Classico Riserva/],
    [{ name: 'Barbera d\'Asti', type: 'Red' }, /^Barbera$/],
    [{ name: 'Moscato d’Asti', type: 'Sparkling' }, /Moscato/],
    [{ name: 'Chinon', varietal: 'Cabernet Franc', type: 'Red' }, /Loire Cabernet Franc/],
    [{ varietal: 'Cabernet Franc', type: 'Red' }, /^Cabernet Franc$/],
    [{ varietal: 'Cabernet Franc, Cabernet Sauvignon, Merlot', type: 'Red' }, /^Cabernet Sauvignon$/],
    [{ varietal: 'Cabernet Sauvignon', region: 'Napa Valley', type: 'Red' }, /Napa/],
    [{ varietal: 'Merlot', region: 'Napa Valley', type: 'Red' }, /Napa \/ Washington Merlot/],
    [{ varietal: 'Cabernet Sauvignon', region: 'Columbia Valley', country: 'USA', type: 'Red' }, /Washington Cabernet/],
    [{ varietal: 'Syrah', region: 'Walla Walla', type: 'Red' }, /Washington Syrah/],
    [{ varietal: 'Shiraz', region: 'Barossa Valley', type: 'Red' }, /Australian premium Shiraz/],
    [{ varietal: 'Pinot Noir', region: 'Port Phillip', country: 'Australia', type: 'Red' }, /^Pinot Noir$/],
    [{ name: 'Tinto Fino', region: 'Ribera del Duero', type: 'Red' }, /Ribera/],
    [{ producer: 'Concha y Toro', name: 'Gran Reserva', varietal: 'Carmenère', country: 'Chile', type: 'Red' }, /Malbec \/ Carmen/],
    [{ name: 'Rioja Gran Reserva', type: 'Red' }, /Gran Reserva Tempranillo/],
    [{ name: 'Gran Reserva', region: 'Rioja', type: 'Red' }, /Gran Reserva Tempranillo/],
    [{ name: 'Reserva', region: 'Rioja', type: 'Red' }, /^Reserva Tempranillo/],
    [{ name: 'Rioja Blanco', varietal: 'Viura', type: 'White' }, /White Rioja/],
    [{ name: 'Rioja Blanco' }, /White Rioja/],
    [{ name: 'Priorat', type: 'Red' }, /Priorat/],
    [{ region: 'Douro', varietal: 'Touriga Nacional', type: 'Red' }, /Douro red/],
    [{ name: 'Colheita', region: 'Douro', type: 'Red' }, /Douro red/], // Portuguese table wine "Colheita" = harvest
    [{ name: 'Etna Rosso', varietal: 'Nerello Mascalese', type: 'Red' }, /Etna Rosso/],
    [{ name: 'Etna Bianco', type: 'White' }, /Etna Bianco/],
    [{ name: 'Barolo', type: 'Red' }, /^Barolo/],
    [{ name: 'Barolo Riserva Monfortino', type: 'Red' }, /Riserva/],
    [{ name: 'Taurasi', type: 'Red' }, /Aglianico/],
    [{ name: 'Vintage Port', region: 'Douro', type: 'Fortified' }, /^Vintage Port$/],
    [{ producer: "Graham's", name: 'Vintage', region: 'Douro', type: 'Fortified' }, /^Port$/],
    [{ name: 'Late Bottled Vintage Port', type: 'Fortified' }, /Late Bottled/],
    [{ name: '20 Year Old Tawny Port', type: 'Fortified' }, /Tawny/],
    [{ name: 'Fino', region: 'Jerez', type: 'Fortified' }, /Fino/],
    [{ name: 'Oloroso', region: 'Jerez', type: 'Fortified' }, /Oxidative/],
    [{ name: 'Tokaji Aszú 5 Puttonyos', type: 'Dessert' }, /Aszú/],
    [{ name: 'Tokaji Furmint Dry', type: 'White' }, /Dry Tokaji/],
    [{ name: 'Dom Pérignon', appellation: 'Champagne', type: 'Sparkling' }, /Prestige/],
    [{ producer: 'Charles Krug', varietal: 'Cabernet Sauvignon', region: 'Napa Valley', type: 'Red' }, /Napa/],
    [{ producer: 'Charles Krug', varietal: 'Cabernet Sauvignon', region: 'Napa Valley' }, /Napa/], // no type
    [{ appellation: 'Champagne', type: 'Sparkling' }, /Traditional-method/],
    [{ name: 'Blanc de Noirs', varietal: 'Pinot Noir', appellation: 'Champagne' }, /Traditional-method/], // no type
    [{ name: 'Prosecco Superiore', type: 'Sparkling' }, /Fresh sparkling/],
    [{ name: 'Lambrusco', type: 'Red' }, /Fresh sparkling/],
    [{ name: 'Riesling Spätlese', region: 'Mosel', type: 'White' }, /Spätlese/],
    [{ name: 'Riesling Spaetlese', region: 'Mosel', type: 'White' }, /Spätlese/],
    [{ name: 'Riesling Auslese', region: 'Mosel', type: 'Dessert' }, /Auslese/],
    [{ name: 'Riesling GG', region: 'Rheingau', type: 'White' }, /Grosses Gewächs/],
    [{ name: 'Riesling Großes Gewächs', type: 'White' }, /Grosses Gewächs/],
    [{ name: 'Riesling Kabinett', type: 'White' }, /Kabinett/],
    [{ varietal: 'Riesling', region: 'Clare Valley', type: 'White' }, /Clare/],
    [{ name: 'Grüner Veltliner Smaragd', region: 'Wachau', type: 'White' }, /Smaragd/],
    [{ varietal: 'Gruener Veltliner', type: 'White' }, /^Grüner Veltliner$/],
    [{ varietal: 'Chenin Blanc', region: 'Swartland', country: 'South Africa', type: 'White' }, /South African Chenin/],
    [{ name: 'Savennières', type: 'White' }, /Savenni/],
    [{ name: 'Vouvray Moelleux', type: 'Dessert' }, /Sweet Loire/],
    [{ name: 'Vin Jaune', region: 'Jura', type: 'White' }, /Vin jaune/],
    [{ name: 'Arbois Savagnin', type: 'White' }, /Jura white/],
    [{ varietal: 'Sémillon', region: 'Hunter Valley', type: 'White' }, /Hunter Valley Sémillon/],
    [{ varietal: 'Shiraz', region: 'Hunter Valley', type: 'Red' }, /Australian premium Shiraz/],
    [{ name: 'Santorini', varietal: 'Assyrtiko', type: 'White' }, /Assyrtiko/],
    [{ name: 'Bandol Rosé', type: 'Rosé' }, /Structured rosé/],
    [{ name: 'Bandol', varietal: 'Mourvèdre', type: 'Red' }, /Mourvèdre/],
    [{ varietal: 'Pinot Noir', name: 'Rosé', type: 'Rosé' }, /Rosé/],
    [{ varietal: 'Ribolla Gialla', type: 'Orange' }, /Orange/],
    [{ name: 'Cahors', varietal: 'Malbec', type: 'Red' }, /Cahors/],
    [{ name: 'Mystery red', type: 'Red' }, /Typical red/],
    [{ name: 'Mystery white', type: 'White' }, /Typical white/],
    [{ name: 'Mystery' }, /Typical red/],
  ];
  for (const [w, re] of cases) {
    test(`${JSON.stringify(w)} → ${re}`, () => assert.match(rule(w), re));
  }
});

describe('aging rules: realistic windows', () => {
  test('Crozes-Hermitage is drunk far sooner than Hermitage', () => {
    const crozes = win({ name: 'Crozes-Hermitage', vintage: 2020, type: 'Red' });
    const herm = win({ name: 'Hermitage', vintage: 2020, type: 'Red' });
    assert.ok(crozes[1] <= 2030 && herm[0] >= 2030, `${crozes} vs ${herm}`);
  });
  test('white Burgundy in a red-sounding region is not given a red window', () => {
    // "Côte de Beaune" used to trigger the red village rule.
    assert.deepEqual(win({ name: 'Meursault', region: 'Côte de Beaune', vintage: 2020, type: 'White' }), [2023, 2032]);
  });
  test('vintage Champagne vs NV vs prestige', () => {
    assert.deepEqual(win({ appellation: 'Champagne', vintage: 2015, type: 'Sparkling' }), [2020, 2035]);
    assert.deepEqual(win({ name: 'Krug Grande Cuvée', appellation: 'Champagne', vintage: '', type: 'Sparkling', purchaseDate: '2024-05-01' }), [2024, 2034]);
  });
  test('Moscato d\'Asti typed Sparkling is drink-young, not a 3–12 yr sparkling', () => {
    assert.deepEqual(win({ name: "Moscato d'Asti", vintage: 2025, type: 'Sparkling' }), [2025, 2027]);
  });
  test('Colheita Port dated decades ago is still in its window after purchase', () => {
    const w = { name: 'Colheita Port', vintage: 1990, type: 'Fortified', purchaseDate: '2025-03-10' };
    assert.deepEqual(win(w), [2025, 2030]);
    assert.notEqual(readiness(w, TODAY), 'past');
    assert.match(estimateWindow(w, TODAY).basis, /ready on release/);
  });
  test('1950 vintage Madeira bought recently is not past its window', () => {
    const w = { name: 'Madeira Bual Frasqueira', vintage: 1950, type: 'Fortified', purchaseDate: '2024-01-15' };
    assert.deepEqual(win(w), [2024, 2054]);
  });
  test('young vintage Madeira keeps its long from-vintage window', () => {
    assert.deepEqual(win({ name: 'Madeira Sercial', vintage: 2010, type: 'Fortified', purchaseDate: '2024-01-15' }), [2010, 2070]);
  });
  test('Fino is drink-fresh, Oloroso keeps', () => {
    const fino = win({ name: 'Fino', region: 'Jerez', vintage: '', type: 'Fortified', purchaseDate: '2026-02-01' });
    const olo = win({ name: 'Oloroso', region: 'Jerez', vintage: '', type: 'Fortified', purchaseDate: '2026-02-01' });
    assert.deepEqual(fino, [2026, 2027]);
    assert.ok(olo[1] >= 2032);
  });
  test('Tokaji: dry Furmint short, Aszú long', () => {
    assert.ok(win({ name: 'Tokaji Furmint Dry', vintage: 2020, type: 'White' })[1] <= 2028);
    assert.ok(win({ name: 'Tokaji Aszú 6 Puttonyos', vintage: 2013, type: 'Dessert' })[1] >= 2045);
  });
  test('Grand Cru Burgundy outlasts village', () => {
    const gc = win({ name: 'Clos de la Roche', vintage: 2015, type: 'Red' });
    const village = win({ name: 'Morey-Saint-Denis', vintage: 2015, type: 'Red' });
    assert.ok(gc[1] > village[1]);
  });
  test('Barolo test from the original suite still holds (no price)', () => {
    // 2016 is a great Piedmont vintage: 8–25 yrs becomes 9–30 yrs.
    assert.deepEqual(win({ name: 'Barolo', varietal: 'Nebbiolo', vintage: 2016, type: 'Red' }), [2025, 2046]);
    assert.deepEqual(win({ name: 'Barolo', varietal: 'Nebbiolo', vintage: 2014, type: 'Red' }), [2020, 2032]); // weak year: 6–18 yrs
  });
});

describe('estimateWindow adjustments and inputs', () => {
  test('vintage given as a string or with spaces works like a number', () => {
    const a = win({ varietal: 'Merlot', vintage: 2018, type: 'Red' });
    assert.deepEqual(win({ varietal: 'Merlot', vintage: '2018', type: 'Red' }), a);
    assert.deepEqual(win({ varietal: 'Merlot', vintage: ' 2018 ', type: 'Red' }), a);
  });
  test('"NV", 0, 1001 and junk are non-vintage, never NaN', () => {
    for (const v of ['NV', 'N.V.', 0, '0', 1001, '', null, undefined, 'abc']) {
      const e = estimateWindow({ appellation: 'Champagne', type: 'Sparkling', vintage: v, purchaseDate: '2025-06-01' }, TODAY);
      assert.deepEqual([e.from, e.to], [2025, 2029], `vintage ${v}`);
      assert.match(e.basis, /non-vintage/);
    }
  });
  test('NV with no dates is dated from today', () => {
    assert.deepEqual(win({ name: 'Prosecco', type: 'Sparkling' }), [2026, 2028]);
  });
  test('NV uses createdAt when there is no purchase date', () => {
    assert.deepEqual(win({ name: 'Prosecco', type: 'Sparkling', createdAt: '2024-07-01T10:00:00.000Z' }), [2024, 2026]);
  });
  test('an implausible future vintage is treated as NV rather than producing a far-future window', () => {
    assert.equal(parseVintage(2035, TODAY), null);
    assert.equal(parseVintage(2027, TODAY), 2027); // en-primeur / next vintage is fine
    assert.equal(parseVintage('1001', TODAY), null);
    assert.equal(parseVintage(1985.6, TODAY), 1985);
  });
  test('a current-year future vintage is simply too young', () => {
    assert.equal(readiness({ name: 'Barolo', vintage: 2025, type: 'Red' }, TODAY), 'too-young');
  });
  test('cheap shortens, premium lengthens, top tier also starts later', () => {
    const base = { varietal: 'Cabernet Sauvignon', vintage: 2020, type: 'Red' };
    assert.deepEqual(win({ ...base, purchasePrice: 10 }), [2023, 2026]);
    assert.deepEqual(win({ ...base, purchasePrice: 30 }), [2023, 2032]);
    assert.deepEqual(win({ ...base, purchasePrice: 80 }), [2023, 2034]);
    assert.deepEqual(win({ ...base, purchasePrice: 200 }), [2024, 2037]);
  });
  test('prices written as text are understood', () => {
    const base = { varietal: 'Cabernet Sauvignon', vintage: 2020, type: 'Red' };
    assert.deepEqual(win({ ...base, purchasePrice: '$1,200.00' }), win({ ...base, purchasePrice: 1200 }));
    assert.deepEqual(win({ ...base, purchasePrice: '12,50 €' }), win({ ...base, purchasePrice: 12.5 }));
  });
  test('price does not shorten a ready-on-release style', () => {
    const w = { name: 'Madeira Malmsey', vintage: '', type: 'Fortified', purchaseDate: '2024-01-01', purchasePrice: 10 };
    assert.deepEqual(win(w), [2024, 2054]);
  });
  test('magnums last longer, half bottles less', () => {
    const base = { name: 'Barolo', vintage: 2016, type: 'Red' };
    const std = win({ ...base, sizeMl: 750 });
    assert.ok(win({ ...base, sizeMl: 1500 })[1] > std[1]);
    assert.ok(win({ ...base, sizeMl: 375 })[1] < std[1]);
  });
  test('peak lies inside the window', () => {
    const e = estimateWindow({ name: 'Barolo', vintage: 2016, type: 'Red' }, TODAY);
    assert.ok(e.peak >= e.from && e.peak <= e.to);
  });
  test('type spelt loosely still picks the right defaults', () => {
    assert.equal(normalizeType('rose'), 'Rosé');
    assert.equal(normalizeType('Rosado'), 'Rosé');
    assert.equal(normalizeType('White - Sparkling'), 'Sparkling');
    assert.equal(normalizeType('Red - Fortified'), 'Fortified');
    assert.equal(normalizeType('White - Sweet/Dessert'), 'Dessert');
    assert.equal(normalizeType('white'), 'White');
    assert.equal(normalizeType('Rouge'), 'Red');
    assert.equal(normalizeType(''), null);
    assert.deepEqual(win({ name: 'Unknown', vintage: 2025, type: 'rose' }), [2025, 2027]);
  });
  test('missing type falls back to the red default', () => {
    assert.deepEqual(win({ name: 'Unknown', vintage: 2020 }), [2022, 2028]);
  });
});

describe('effectiveWindow', () => {
  test('manual window overrides the estimate', () => {
    const w = effectiveWindow({ varietal: 'Merlot', vintage: 2015, drinkFrom: 2020, drinkBy: 2030 }, TODAY);
    assert.deepEqual([w.from, w.to, w.manual], [2020, 2030, true]);
    assert.equal(w.basis, 'Your drinking window');
  });
  test('manual years given as strings work', () => {
    const w = effectiveWindow({ vintage: 2015, drinkFrom: '2020', drinkBy: '2030' }, TODAY);
    assert.deepEqual([w.from, w.to], [2020, 2030]);
  });
  test('a reversed manual window is swapped, not collapsed', () => {
    const w = effectiveWindow({ vintage: 2015, drinkFrom: 2030, drinkBy: 2025 }, TODAY);
    assert.deepEqual([w.from, w.to], [2025, 2030]);
  });
  test('only a drink-by year earlier than the estimated start: the wine is past, not ready', () => {
    const w = { name: 'Barolo', vintage: 2016, type: 'Red', drinkBy: 2022 };
    const e = effectiveWindow(w, TODAY);
    assert.deepEqual([e.from, e.to, e.manual], [2022, 2022, false]);
    assert.equal(readiness(w, TODAY), 'past');
    assert.match(e.basis, /drink-by/);
  });
  test('only a drink-by year inside the estimate keeps the estimated start', () => {
    const e = effectiveWindow({ name: 'Barolo', vintage: 2016, type: 'Red', drinkBy: 2030 }, TODAY);
    assert.deepEqual([e.from, e.to], [2025, 2030]); // estimated start includes the great-vintage shift
  });
  test('only a start year beyond the estimate keeps the estimated span', () => {
    const e = effectiveWindow({ varietal: 'Merlot', vintage: 2020, type: 'Red', drinkFrom: 2035 }, TODAY);
    assert.deepEqual([e.from, e.to], [2035, 2043]); // Merlot span 8 yrs
    assert.match(e.basis, /start year/);
  });
  test('only a start year inside the estimate keeps the estimated end', () => {
    const e = effectiveWindow({ varietal: 'Merlot', vintage: 2020, type: 'Red', drinkFrom: 2024 }, TODAY);
    assert.deepEqual([e.from, e.to], [2024, 2030]);
  });
  test('placeholder years like 9999 or 0 are ignored', () => {
    const est = estimateWindow({ varietal: 'Merlot', vintage: 2020, type: 'Red' }, TODAY);
    const e = effectiveWindow({ varietal: 'Merlot', vintage: 2020, type: 'Red', drinkFrom: 9999, drinkBy: 0 }, TODAY);
    assert.deepEqual([e.from, e.to, e.manual], [est.from, est.to, false]);
  });
  test('Claude-suggested window is labelled as such', () => {
    const e = effectiveWindow({ vintage: 2019, drinkFrom: 2027, drinkBy: 2050, windowSource: 'claude' }, TODAY);
    assert.match(e.basis, /Claude/);
  });
  test('a stored peak outside the window is clamped into it', () => {
    assert.equal(effectiveWindow({ vintage: 2015, drinkFrom: 2020, drinkBy: 2030, peak: 2045 }, TODAY).peak, 2030);
    assert.equal(effectiveWindow({ vintage: 2015, drinkFrom: 2020, drinkBy: 2030, peak: 2024 }, TODAY).peak, 2024);
  });
});

describe('readiness', () => {
  test('original states still hold', () => {
    const T = new Date(2026, 11, 19);
    assert.equal(readiness({ vintage: 2020, drinkFrom: 2030, drinkBy: 2040 }, T), 'too-young');
    assert.equal(readiness({ vintage: 2020, drinkFrom: 2027, drinkBy: 2040 }, T), 'approaching');
    assert.equal(readiness({ vintage: 2010, drinkFrom: 2015, drinkBy: 2024 }, T), 'past');
    assert.equal(readiness({ vintage: 2010, drinkFrom: 2016, drinkBy: 2026 }, T), 'late');
  });
  test('window ending this year: still "drink soon" on 31 Dec, past on 1 Jan', () => {
    const w = { vintage: 2010, drinkFrom: 2016, drinkBy: 2026 };
    assert.equal(readiness(w, new Date(2026, 11, 31, 18, 0)), 'late');
    assert.equal(readiness(w, new Date(2027, 0, 1, 0, 0)), 'past');
  });
  test('window that ended last year is past', () => {
    assert.equal(readiness({ vintage: 2010, drinkFrom: 2016, drinkBy: 2025 }, new Date(2026, 0, 1)), 'past');
  });
  test('a 40-year window is not "drink soon" for eight years', () => {
    const w = { vintage: 2000, drinkFrom: 2010, drinkBy: 2049 };
    assert.notEqual(readiness(w, new Date(2043, 5, 1)), 'late');
    assert.equal(readiness(w, new Date(2048, 5, 1)), 'late');
  });
  test('a single-year window is "drink soon" all year', () => {
    const w = { vintage: 2024, drinkFrom: 2026, drinkBy: 2026 };
    assert.equal(readiness(w, new Date(2026, 0, 2)), 'late');
    assert.equal(readiness(w, new Date(2026, 11, 30)), 'late');
  });
  test('peak sits mid-window, ready either side of it', () => {
    const w = { vintage: 2010, drinkFrom: 2020, drinkBy: 2039 }; // peak 2029
    assert.equal(readiness(w, new Date(2021, 0, 1)), 'ready');
    assert.equal(readiness(w, new Date(2029, 6, 1)), 'peak');
    assert.equal(readiness(w, new Date(2034, 0, 1)), 'ready');
    assert.equal(readiness(w, new Date(2038, 6, 1)), 'late');
  });
  test('every state has a label', () => {
    for (const s of ['too-young', 'approaching', 'ready', 'peak', 'late', 'past']) assert.ok(READINESS_LABELS[s]);
  });
});

describe('quarters', () => {
  test('boundaries', () => {
    assert.deepEqual(quarterOf(new Date(2026, 2, 31, 23, 59, 59)), { year: 2026, q: 1 });
    assert.deepEqual(quarterOf(new Date(2026, 3, 1, 0, 0, 0)), { year: 2026, q: 2 });
    assert.deepEqual(quarterOf(new Date(2026, 11, 31, 23, 59)), { year: 2026, q: 4 });
    assert.deepEqual(quarterOf(new Date(2027, 0, 1)), { year: 2027, q: 1 });
    assert.deepEqual(addQuarters({ year: 2026, q: 4 }, 1), { year: 2027, q: 1 });
    assert.deepEqual(addQuarters({ year: 2026, q: 1 }, -5), { year: 2024, q: 4 });
    assert.equal(quarterLabel({ year: 2027, q: 1 }), 'Q1 2027');
    assert.equal(quarterStart({ year: 2026, q: 2 }).getTime(), new Date(2026, 3, 1).getTime());
    const end = quarterEnd({ year: 2026, q: 1 });
    assert.deepEqual([end.getMonth(), end.getDate()], [2, 31]);
  });
  test('quarterOf accepts a date string', () => {
    assert.deepEqual(quarterOf('2026-04-01'), { year: 2026, q: 2 });
  });
});

const sum = (t) => Object.values(t).reduce((a, b) => a + b, 0);

describe('scheduleBottles / nextOpenDate', () => {
  test('one date per whole bottle, ascending, never before today or the window', () => {
    const w = { quantity: 7, drinkFrom: 2028, drinkBy: 2035 };
    const d = scheduleBottles(w, TODAY);
    assert.equal(d.length, 7);
    for (let i = 1; i < d.length; i++) assert.ok(d[i] >= d[i - 1]);
    assert.ok(d.every((x) => x >= TODAY && x.getFullYear() >= 2028 && x.getFullYear() <= 2035));
  });
  test('quantity as string, fraction, negative or junk', () => {
    const base = { drinkFrom: 2020, drinkBy: 2030 };
    assert.equal(scheduleBottles({ ...base, quantity: '3' }, TODAY).length, 3);
    assert.equal(scheduleBottles({ ...base, quantity: 2.7 }, TODAY).length, 2);
    assert.equal(scheduleBottles({ ...base, quantity: -2 }, TODAY).length, 0);
    assert.equal(scheduleBottles({ ...base, quantity: 'lots' }, TODAY).length, 0);
    assert.equal(scheduleBottles({ ...base }, TODAY).length, 0);
    assert.equal(bottleCount({ quantity: '4' }), 4);
  });
  test('overdue bottles get separate Date objects', () => {
    const d = scheduleBottles({ quantity: 3, drinkFrom: 2015, drinkBy: 2020 }, TODAY);
    assert.equal(d.length, 3);
    d[0].setFullYear(1999);
    assert.notEqual(d[1].getFullYear(), 1999);
  });
  test('window ending this year on 31 Dec: still scheduled today, not "overdue" yet', () => {
    const dec31 = new Date(2026, 11, 31, 12, 0);
    const plan = buildPlan([{ id: 'a', quantity: 2, drinkFrom: 2020, drinkBy: 2026 }], dec31);
    assert.equal(plan.totals.overdue, 0);
    assert.equal(plan.totals.thisQ, 2);
    assert.equal(readiness({ drinkFrom: 2020, drinkBy: 2026 }, dec31), 'late');
  });
  test('opening this quarter\'s bottle clears it instead of pulling the next one forward', () => {
    // 13 quarters left (Q4 2026 – Q4 2029), 12 bottles.
    const wine = { id: 'w', quantity: 12, drinkFrom: 2020, drinkBy: 2029 };
    assert.equal(buildPlan([wine], TODAY).totals.thisQ, 1);
    // Without history the plan keeps asking for another bottle this quarter…
    const after = { ...wine, quantity: 11 };
    assert.equal(buildPlan([after], TODAY).totals.thisQ, 1);
    // …with history it knows this quarter's bottle has been opened.
    const consumed = [{ wineId: 'w', date: '2026-11-02', qty: 1, reason: 'drank' }];
    const plan = buildPlan([after], TODAY, { consumed });
    assert.equal(plan.totals.thisQ, 0);
    assert.equal(plan.totals.nextQ, 1);
    assert.equal(sum(plan.totals), 11);
    assert.ok(nextOpenDate(after, TODAY, { consumed }) > quarterEnd(quarterOf(TODAY)));
  });
  test('history from earlier quarters, other wines, the future or junk is ignored', () => {
    const wine = { id: 'w', quantity: 11, drinkFrom: 2020, drinkBy: 2029 };
    const consumed = [
      { wineId: 'w', date: '2026-09-30', qty: 1 }, // last quarter
      { wineId: 'other', date: '2026-11-02', qty: 1 },
      { wineId: 'w', date: '2027-01-15', qty: 1 }, // after today
      { wineId: 'w', date: 'not a date', qty: 1 },
      null,
    ];
    assert.equal(buildPlan([wine], TODAY, { consumed }).totals.thisQ, 1);
  });
  test('the scheduled total always equals the bottles in stock', () => {
    const wines = [
      { id: 'a', quantity: 5, drinkFrom: 2020, drinkBy: 2027 },
      { id: 'b', quantity: 2, drinkFrom: 2030, drinkBy: 2040 },
      { id: 'c', quantity: 4, drinkFrom: 2010, drinkBy: 2020 },
    ];
    const consumed = [{ wineId: 'a', date: '2026-10-05', qty: 3 }];
    assert.equal(sum(buildPlan(wines, TODAY, { consumed }).totals), 11);
  });
});

describe('buildPlan', () => {
  test('quarter boundary: on 31 Mar the next quarter is Q2, on 1 Apr it is Q3', () => {
    assert.deepEqual(buildPlan([], new Date(2026, 2, 31, 23, 0)).quarters, { thisQ: { year: 2026, q: 1 }, nextQ: { year: 2026, q: 2 } });
    assert.deepEqual(buildPlan([], new Date(2026, 3, 1)).quarters, { thisQ: { year: 2026, q: 2 }, nextQ: { year: 2026, q: 3 } });
  });
  test('on 1 Jan a wine whose window ended last year is overdue', () => {
    const plan = buildPlan([{ id: 'a', quantity: 2, drinkFrom: 2018, drinkBy: 2026 }], new Date(2027, 0, 1));
    assert.equal(plan.totals.overdue, 2);
  });
  test('a wine opening next year lands in next quarter / later, never this quarter', () => {
    const plan = buildPlan([{ id: 'a', quantity: 8, drinkFrom: 2027, drinkBy: 2028 }], TODAY);
    assert.equal(plan.totals.thisQ, 0);
    assert.ok(plan.totals.nextQ >= 1);
  });
  test('buckets are sorted most urgent first; "later" by next due date', () => {
    const wines = [
      { id: 'long', quantity: 1, drinkFrom: 2020, drinkBy: 2040 },
      { id: 'soon', quantity: 1, drinkFrom: 2020, drinkBy: 2026 },
      { id: 'mid', quantity: 1, drinkFrom: 2020, drinkBy: 2027 },
      { id: 'lateStartLongEnd', quantity: 1, drinkFrom: 2029, drinkBy: 2031 },
      { id: 'lateStartShortEnd', quantity: 1, drinkFrom: 2030, drinkBy: 2030 },
    ];
    const plan = buildPlan(wines, TODAY);
    assert.deepEqual(plan.buckets.thisQ.map((x) => x.wine.id), ['soon']);
    const later = plan.buckets.later.map((x) => x.wine.id);
    for (let i = 1; i < plan.buckets.later.length; i++) assert.ok(plan.buckets.later[i].due >= plan.buckets.later[i - 1].due, later.join());
  });
  test('ignores null entries and zero-stock wines; bucket keys match PLAN_BUCKETS', () => {
    const plan = buildPlan([null, { id: 'z', quantity: 0, drinkFrom: 2015, drinkBy: 2020 }, { id: 'n', quantity: '-1' }], TODAY);
    assert.equal(sum(plan.totals), 0);
    assert.deepEqual(Object.keys(plan.buckets), PLAN_BUCKETS.map((b) => b.key));
  });
  test('no NaN dates for NV wines with odd vintages', () => {
    const plan = buildPlan([{ id: 'nv', quantity: 2, vintage: 'NV', appellation: 'Champagne', type: 'Sparkling', purchaseDate: '2026-01-10' }], TODAY);
    assert.equal(sum(plan.totals), 2);
    for (const items of Object.values(plan.buckets)) for (const it of items) assert.ok(!Number.isNaN(it.due.getTime()));
  });
});

describe('bottlesByDrinkBy', () => {
  test('counts whole bottles consistently with the plan', () => {
    const wines = [
      { quantity: '3', drinkFrom: 2020, drinkBy: 2030 },
      { quantity: 0.5, drinkFrom: 2020, drinkBy: 2030 }, // not a whole bottle: excluded, as in the plan
      { quantity: 2, drinkFrom: 2020, drinkBy: 2028 },
      null,
    ];
    assert.deepEqual(bottlesByDrinkBy(wines, TODAY), [[2028, 2], [2030, 3]]);
  });
});

test('exported API is intact', () => {
  assert.deepEqual(WINE_TYPES, ['Red', 'White', 'Rosé', 'Sparkling', 'Dessert', 'Fortified', 'Orange']);
  assert.equal(PLAN_BUCKETS.length, 5);
  assert.equal(typeof parseLocalDate, 'function');
});

// Regression: an absurd quantity must not allocate a Date per bottle or hang.
import { MAX_BOTTLES, bottleCount as _bc, nextOpenDate as _nod, buildPlan as _bp, scheduleBottles as _sb } from '../js/windows.js';
test('huge quantities are capped and stay fast', () => {
  const w = { id: 'huge', quantity: 1e9, drinkFrom: 2020, drinkBy: 2040, vintage: 2015 };
  const today = new Date(2026, 11, 20);
  assert.equal(_bc(w), MAX_BOTTLES);
  const t0 = Date.now();
  const plan = _bp([w], today);
  const sum = Object.values(plan.totals).reduce((a, b) => a + b, 0);
  assert.equal(sum, MAX_BOTTLES);
  for (let i = 0; i < 2000; i++) _nod(w, today); // as in a sort comparator
  assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
  assert.equal(_sb(w, today).length, MAX_BOTTLES);
  assert.deepEqual(_nod(w, today), _sb(w, today)[0]);
});
