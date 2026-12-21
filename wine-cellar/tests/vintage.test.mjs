// Vintage-quality adjustment and window provenance.
// Run with: node --test wine-cellar/tests/*.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  VINTAGE_QUALITY, VINTAGE_REGIONS, vintageRegion, vintageQuality, estimateWindow, effectiveWindow,
  windowProvenance, windowSourceOf, cleanWindowSources, WINDOW_SOURCE_KINDS,
} from '../js/windows.js';

const TODAY = new Date(2026, 11, 20);
const win = (w) => { const e = estimateWindow(w, TODAY); return [e.from, e.to]; };

describe('VINTAGE_QUALITY table', () => {
  test('every region has a label and only whole ratings 1–5 for 1990 to the last complete harvest', () => {
    assert.deepEqual(Object.keys(VINTAGE_QUALITY).sort(), Object.keys(VINTAGE_REGIONS).sort());
    for (const [region, years] of Object.entries(VINTAGE_QUALITY)) {
      assert.ok(Object.keys(years).length >= 8, region);
      for (const [y, r] of Object.entries(years)) {
        assert.ok(Number(y) >= 1990 && Number(y) <= 2025, `${region} ${y}`);
        assert.ok(Number.isInteger(r) && r >= 1 && r <= 5, `${region} ${y}: ${r}`);
      }
    }
  });
  test('covers the regions the rules know that age', () => {
    for (const k of ['bordeaux_red', 'bordeaux_sweet', 'burgundy_red', 'burgundy_white', 'rhone_north', 'rhone_south', 'champagne',
      'piedmont', 'tuscany', 'rioja_ribera', 'napa_cab', 'german_riesling', 'port', 'south_australia']) {
      assert.ok(VINTAGE_QUALITY[k], k);
    }
  });
  test('Port lists declared years only', () => {
    assert.equal(VINTAGE_QUALITY.port[2011], 5);
    assert.equal(VINTAGE_QUALITY.port[2012], undefined);
  });
  test('is frozen', () => {
    assert.throws(() => { 'use strict'; VINTAGE_QUALITY.bordeaux_red[2016] = 1; });
  });
});

describe('vintageRegion: the aging rules decide the region', () => {
  const cases = [
    [{ name: 'Château Latour', appellation: 'Pauillac', type: 'Red' }, 'bordeaux_red'],
    [{ name: 'Château Palmer', appellation: 'Margaux', type: 'Red' }, 'bordeaux_red'],
    [{ name: 'Léoville Barton', appellation: 'St-Julien', type: 'Red' }, 'bordeaux_red'],
    [{ name: 'Château Figeac', appellation: 'Saint-Émilion Grand Cru', type: 'Red' }, 'bordeaux_red'],
    [{ name: 'Château Suduiraut', appellation: 'Sauternes', type: 'Dessert' }, 'bordeaux_sweet'],
    [{ name: 'Gevrey-Chambertin 1er Cru', type: 'Red' }, 'burgundy_red'],
    [{ name: 'Bourgogne Rouge', varietal: 'Pinot Noir', type: 'Red' }, 'burgundy_red'],
    [{ name: 'Meursault', type: 'White' }, 'burgundy_white'],
    [{ name: 'Chablis Premier Cru', type: 'White' }, 'burgundy_white'],
    [{ name: 'Côte-Rôtie', type: 'Red' }, 'rhone_north'],
    [{ name: 'Châteauneuf-du-Pape', type: 'Red' }, 'rhone_south'],
    [{ appellation: 'Champagne', type: 'Sparkling' }, 'champagne'],
    [{ name: 'Dom Pérignon', type: 'Sparkling' }, 'champagne'],
    [{ name: 'Barolo', type: 'Red' }, 'piedmont'],
    [{ name: 'Brunello di Montalcino', type: 'Red' }, 'tuscany'],
    [{ name: 'Chianti Classico Riserva', type: 'Red' }, 'tuscany'],
    [{ name: 'Rioja Gran Reserva', type: 'Red' }, 'rioja_ribera'],
    [{ name: 'Vega Sicilia Único', type: 'Red' }, 'rioja_ribera'],
    [{ name: 'Cabernet Sauvignon', region: 'Napa Valley', type: 'Red' }, 'napa_cab'],
    [{ name: 'Riesling Kabinett', region: 'Mosel', type: 'White' }, 'german_riesling'],
    [{ name: 'Riesling', region: 'Rheingau', type: 'White' }, 'german_riesling'],
    [{ name: 'Vintage Port', producer: 'Taylor', type: 'Fortified' }, 'port'],
    [{ name: 'Shiraz', region: 'Barossa Valley', type: 'Red' }, 'south_australia'],
    // Rules wider than a chart region only count when the text names the region.
    [{ name: 'Franciacorta', type: 'Sparkling' }, null],
    [{ name: 'Navarra Reserva', varietal: 'Tempranillo', type: 'Red' }, null],
    [{ name: 'Cabernet Sauvignon', region: 'Alexander Valley', type: 'Red' }, null],
    [{ name: 'Riesling', region: 'Alsace', type: 'White' }, null],
    [{ name: 'Shiraz', region: 'Hunter Valley', type: 'Red' }, null],
    [{ name: 'Pinot Noir', region: 'Sonoma Coast', type: 'Red' }, null],
    [{ name: 'Côtes du Rhône', varietal: 'Grenache', type: 'Red' }, 'rhone_south'],
    [{ name: 'Sauvignon Blanc', type: 'White' }, null],
  ];
  for (const [w, region] of cases) {
    test(`${w.name || w.appellation} (${w.region || w.type}) → ${region}`, () => assert.equal(vintageRegion(w), region));
  }
});

describe('estimateWindow: vintage adjustment', () => {
  const pauillac = (vintage, extra = {}) => ({ name: 'Château Latour', appellation: 'Pauillac', type: 'Red', vintage, ...extra });

  test('average and good years are left as the rule says', () => {
    assert.deepEqual(win(pauillac(2011)), [2018, 2033]); // rated 3: 7–22 yrs
    assert.deepEqual(win(pauillac(2014)), [2021, 2036]); // rated 4: unchanged too
    assert.doesNotMatch(estimateWindow(pauillac(2014), TODAY).basis, /adjusted/);
  });
  test('a great year opens a little later and lasts about 25% longer', () => {
    const e = estimateWindow(pauillac(2016), TODAY);
    assert.deepEqual([e.from, e.to], [2024, 2043]); // 8–27 yrs
    assert.match(e.basis, / — adjusted for a strong 2016 Bordeaux vintage$/);
    assert.deepEqual(e.vintageQuality, { region: 'bordeaux_red', rating: 5, year: 2016, label: 'Bordeaux' });
  });
  test('a weak or poor year is ready sooner and fades sooner (about −30%)', () => {
    const e = estimateWindow(pauillac(2013), TODAY);
    assert.deepEqual([e.from, e.to], [2018, 2029]); // 5–16 yrs
    assert.match(e.basis, /adjusted for a poor 2013 Bordeaux vintage/);
    assert.equal(e.vintageQuality.rating, 1);
    const weak = estimateWindow(pauillac(2021), TODAY);
    assert.equal(weak.vintageQuality.rating, 2);
    assert.match(weak.basis, /weak 2021 Bordeaux vintage/);
  });
  test('spans stay sane for short-lived styles', () => {
    const e = estimateWindow({ name: 'Morey-Saint-Denis', type: 'Red', vintage: 2021 }, TODAY); // weak Burgundy year
    assert.ok(e.to > e.from);
    const crozes = estimateWindow({ name: 'Crozes-Hermitage', type: 'Red', vintage: 2002 }, TODAY); // rated 1
    assert.ok(crozes.to - crozes.from >= 1);
  });
  test('combines with the price and size adjustments', () => {
    const e = estimateWindow(pauillac(2016, { purchasePrice: 600 }), TODAY);
    assert.match(e.basis, /top-tier bottle — adjusted for a strong 2016 Bordeaux vintage/);
    assert.ok(e.to > 2043);
  });
  test('no adjustment for an unrated year, NV, a region the table lacks, or ready-on-release styles', () => {
    assert.equal(estimateWindow({ name: 'Vintage Port', type: 'Fortified', vintage: 2012 }, TODAY).vintageQuality, null);
    assert.equal(estimateWindow({ appellation: 'Champagne', type: 'Sparkling', vintage: '' }, TODAY).vintageQuality, null);
    assert.equal(estimateWindow({ varietal: 'Malbec', region: 'Mendoza', type: 'Red', vintage: 2016 }, TODAY).vintageQuality, null);
    assert.equal(estimateWindow({ name: 'Colheita Port', type: 'Fortified', vintage: 2016 }, TODAY).vintageQuality, null);
    assert.equal(estimateWindow({ name: 'Barolo', type: 'Red', vintage: 1985 }, TODAY).vintageQuality, null);
  });
  test('vintageQuality() reads the table for a wine', () => {
    assert.deepEqual(vintageQuality({ name: 'Barolo', type: 'Red', vintage: '2016' }, TODAY), { region: 'piedmont', rating: 5, year: 2016, label: 'Piedmont' });
    assert.equal(vintageQuality({ name: 'Barolo', type: 'Red', vintage: 'NV' }, TODAY), null);
  });
});

describe('effectiveWindow: the adjustment never touches a stored window', () => {
  const base = { name: 'Château Latour', appellation: 'Pauillac', type: 'Red', vintage: 2016 };
  for (const windowSource of [undefined, 'manual', 'import', 'claude', 'web']) {
    test(`${windowSource || 'no windowSource'}: the stored years are used as they are`, () => {
      const e = effectiveWindow({ ...base, drinkFrom: 2025, drinkBy: 2040, windowSource }, TODAY);
      assert.deepEqual([e.from, e.to, e.manual], [2025, 2040, true]);
      assert.equal(e.vintageQuality, null);
      assert.doesNotMatch(e.basis, /adjusted/);
    });
  }
  test('a rules-only window exposes the vintage quality', () => {
    assert.equal(effectiveWindow(base, TODAY).vintageQuality.rating, 5);
  });
  test('basis names the stored source', () => {
    const e = (extra) => effectiveWindow({ ...base, drinkFrom: 2025, drinkBy: 2040, ...extra }, TODAY).basis;
    assert.equal(e({}), 'Your drinking window');
    assert.equal(e({ windowSource: 'claude' }), 'Drinking window suggested by Claude');
    assert.equal(e({ windowSource: 'import', windowImportedFrom: 'CellarTracker' }), 'Imported from CellarTracker drinking window');
    assert.equal(e({ windowSource: 'web' }), 'Drinking window from published sources');
    assert.match(effectiveWindow({ ...base, drinkBy: 2040, windowSource: 'web' }, TODAY).basis, /^Published drink-by year; start estimated/);
  });
});

describe('windowProvenance', () => {
  const base = { name: 'Château Latour', appellation: 'Pauillac', type: 'Red', vintage: 2016 };
  const prov = (extra) => windowProvenance({ ...base, ...extra }, TODAY);

  test('no stored window: estimated from style, rough, with the vintage note', () => {
    const p = prov({});
    assert.equal(p.kind, 'rules');
    assert.equal(p.label, 'Estimated from style');
    assert.equal(p.rough, true);
    assert.match(p.detail, /Left-bank Bordeaux commune.*strong 2016 Bordeaux vintage/);
    assert.equal(p.vintageQuality.rating, 5);
    assert.deepEqual(p.sources, []);
  });
  test('a stored window with no windowSource is yours (older records)', () => {
    const p = prov({ drinkFrom: 2025, drinkBy: 2040 });
    assert.deepEqual([p.kind, p.label, p.rough], ['manual', 'Your window', false]);
    assert.equal(prov({ drinkFrom: 2025, drinkBy: 2040, windowSource: '' }).kind, 'manual');
    assert.equal(prov({ drinkFrom: 2025, drinkBy: 2040, windowSource: 'bogus' }).kind, 'manual');
    assert.equal(windowSourceOf({ windowSource: '<script>' }), 'manual');
  });
  test('imported windows name the app when known', () => {
    assert.equal(prov({ drinkFrom: 2025, drinkBy: 2040, windowSource: 'import', windowImportedFrom: 'CellarTracker' }).label, 'Imported from CellarTracker');
    const p = prov({ drinkFrom: 2025, drinkBy: 2040, windowSource: 'import' });
    assert.deepEqual([p.kind, p.label, p.rough], ['import', 'Imported', false]);
  });
  test('Claude’s label estimate is rough', () => {
    const p = prov({ drinkFrom: 2025, drinkBy: 2040, windowSource: 'claude', windowNote: 'Classic Pauillac, long-lived.' });
    assert.deepEqual([p.kind, p.label, p.rough], ['claude', "Claude's estimate", true]);
    assert.match(p.detail, /Classic Pauillac/);
  });
  test('web: counts verified http(s) sources and shows the check date', () => {
    const sources = [
      { title: 'Critic A', url: 'https://example.com/a', publisher: 'Example' },
      { title: 'Bad', url: 'javascript:alert(1)', publisher: 'x' },
      { title: 'Merchant', url: 'http://shop.example.org/wine?id=1' },
      { title: 'No url' },
      'junk',
    ];
    const p = prov({ drinkFrom: 2026, drinkBy: 2045, windowSource: 'web', windowSources: sources, windowCheckedAt: '2026-12-01' });
    assert.deepEqual([p.kind, p.label, p.rough], ['web', 'Published sources (2)', false]);
    assert.deepEqual(p.sources.map((s) => s.url), ['https://example.com/a', 'http://shop.example.org/wine?id=1']);
    assert.equal(p.sources[1].publisher, '');
    assert.equal(p.checkedAt, '1 Dec 2026');
    assert.match(p.detail, /Checked 1 Dec 2026\./);
    assert.equal(prov({ drinkFrom: 2026, drinkBy: 2045, windowSource: 'web' }).label, 'Published sources');
  });
  test('one stored end: the other end is estimated, so it is rough', () => {
    const p = prov({ drinkBy: 2040, windowSource: 'web', windowSources: [{ url: 'https://example.com/' }] });
    assert.equal(p.kind, 'web');
    assert.equal(p.rough, true);
    assert.match(p.detail, /start year is estimated/);
  });
  test('cleanWindowSources caps at 10 and trims text', () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ url: `https://e.com/${i}`, title: ` T ${'x'.repeat(300)} `, publisher: 'P' }));
    const out = cleanWindowSources(many);
    assert.equal(out.length, 10);
    assert.equal(out[0].title.length, 200);
    assert.equal(cleanWindowSources([{ url: `https://e.com/${'a'.repeat(600)}` }]).length, 0);
    assert.deepEqual(cleanWindowSources('nope'), []);
    assert.equal(cleanWindowSources([{ url: 'https://e.com/x' }])[0].title, 'e.com');
  });
  test('the stored kinds', () => {
    assert.deepEqual(WINDOW_SOURCE_KINDS, ['manual', 'import', 'claude', 'web', 'reference']);
  });
});
