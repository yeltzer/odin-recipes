// Cellar value over time and cellar statistics.
// Run with: node --test wine-cellar/tests/*.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  reconstructSeries, takeSnapshot, mergeSnapshots, upsertSnapshot, sanitizeSnapshots, cleanSnapshot, valueSeries,
  stats, num, unitValue, acquiredDate, monthKey, SNAPSHOTS_KEY, MAX_SNAPSHOTS,
} from '../js/valuehistory.js';
import { SAMPLE_WINES, SAMPLE_CONSUMED } from '../js/sample.js';

const TODAY = new Date(2026, 11, 20); // 20 Dec 2026
const at = (series, month) => series.find((p) => p.month === month);

describe('num / unitValue / acquiredDate', () => {
  test('lenient numbers', () => {
    assert.equal(num(45), 45);
    assert.equal(num('45'), 45);
    assert.equal(num('$1,200.50'), 1200.5);
    assert.equal(num('12,50 €'), 12.5);
    for (const junk of [NaN, Infinity, -5, '', 'abc', null, undefined, {}, [], true, '-3']) assert.equal(num(junk), 0, String(junk));
  });
  test('unitValue: value, else purchase price', () => {
    assert.equal(unitValue({ value: 80, purchasePrice: 50 }), 80);
    assert.equal(unitValue({ value: '', purchasePrice: '50' }), 50);
    assert.equal(unitValue({ value: NaN }), 0);
    assert.equal(unitValue(null), 0);
  });
  test('acquiredDate: purchaseDate, else createdAt (local dates)', () => {
    assert.equal(monthKey(acquiredDate({ purchaseDate: '2025-01-01', createdAt: '2026-05-01T10:00:00Z' })), '2025-01');
    assert.equal(monthKey(acquiredDate({ purchaseDate: '', createdAt: '2026-05-10T10:00:00Z' })), '2026-05');
    assert.equal(acquiredDate({}), null);
  });
});

describe('reconstructSeries', () => {
  const wines = [
    // Bought Mar 2025: 6 bottles, 2 drunk (Jun 2025, Feb 2026), 4 left.
    { id: 'a', quantity: 4, purchaseDate: '2025-03-15', purchasePrice: 50, value: 80 },
    // Bought Aug 2026 (via createdAt): 3 bottles, none drunk.
    { id: 'b', quantity: 3, createdAt: '2026-08-02T12:00:00.000Z', purchasePrice: 20 },
    // Unknown acquisition date: always present. Fully drunk (qty 0), 1 bottle in Nov 2026.
    { id: 'c', quantity: 0, purchasePrice: '30', value: '$40' },
  ];
  const consumed = [
    { wineId: 'a', date: '2025-06-10', qty: 1, reason: 'drank' },
    { wineId: 'a', date: '2026-02-01', reason: 'gifted' }, // qty missing → 1
    { wineId: 'c', date: '2026-11-05', qty: 1, reason: 'sold' },
  ];
  const s = reconstructSeries(wines, consumed, { months: 24, today: TODAY });

  test('24 monthly points, oldest first, ending this month', () => {
    assert.equal(s.length, 24);
    assert.equal(s[0].month, '2025-01');
    assert.equal(s[23].month, '2026-12');
    for (let i = 1; i < s.length; i++) assert.ok(s[i - 1].month < s[i].month);
    assert.ok(s.every((p) => p.source === 'estimate'));
  });

  test('bottle counts follow purchases and removals', () => {
    assert.equal(at(s, '2025-02').bottles, 1, 'only the undated wine c');
    assert.equal(at(s, '2025-03').bottles, 7, 'a bought: 6 + c');
    assert.equal(at(s, '2025-06').bottles, 6, 'one a drunk in June');
    assert.equal(at(s, '2026-02').bottles, 5, 'one a gifted in Feb');
    assert.equal(at(s, '2026-07').bottles, 5);
    assert.equal(at(s, '2026-08').bottles, 8, 'b added in Aug');
    assert.equal(at(s, '2026-11').bottles, 7, 'c sold in Nov');
    assert.equal(at(s, '2026-12').bottles, 7, 'current month = current cellar (4 + 3)');
  });

  test('value uses current value (or purchase price); invested uses purchase price', () => {
    const p = at(s, '2026-10'); // a×4, b×3, c×1
    assert.equal(p.value, 4 * 80 + 3 * 20 + 1 * 40);
    assert.equal(p.invested, 4 * 50 + 3 * 20 + 1 * 30);
    assert.equal(at(s, '2026-12').value, 4 * 80 + 3 * 20);
  });

  test('current month matches a snapshot of the cellar now', () => {
    const snap = takeSnapshot({ wines }, TODAY);
    const last = s[s.length - 1];
    assert.equal(last.bottles, snap.bottles);
    assert.equal(last.value, snap.value);
    assert.equal(last.invested, snap.invested);
  });

  test('orphan history entries (deleted wines) count before their date, at the entry price', () => {
    const withOrphan = reconstructSeries(wines, [...consumed, { wineId: 'gone', date: '2026-04-20', qty: 2, price: 25 }], { months: 24, today: TODAY });
    assert.equal(at(withOrphan, '2026-03').bottles, at(s, '2026-03').bottles + 2);
    assert.equal(at(withOrphan, '2026-03').value, at(s, '2026-03').value + 50);
    assert.equal(at(withOrphan, '2026-04').bottles, at(s, '2026-04').bottles);
    const without = reconstructSeries(wines, [...consumed, { wineId: 'gone', date: '2026-04-20', qty: 2, price: 25 }], { months: 24, today: TODAY, includeOrphans: false });
    assert.deepEqual(without, s);
  });

  test('month-end boundary: a removal on the last day counts in that month', () => {
    const r = reconstructSeries([{ id: 'x', quantity: 0 }], [{ wineId: 'x', date: '2026-10-31', qty: 1 }], { months: 3, today: TODAY });
    assert.deepEqual(r.map((p) => [p.month, p.bottles]), [['2026-10', 0], ['2026-11', 0], ['2026-12', 0]]);
    const r2 = reconstructSeries([{ id: 'x', quantity: 0 }], [{ wineId: 'x', date: '2026-11-01', qty: 1 }], { months: 3, today: TODAY });
    assert.deepEqual(r2.map((p) => p.bottles), [1, 0, 0]);
  });

  test('robust to junk', () => {
    assert.deepEqual(reconstructSeries(null, null, { months: 2, today: TODAY }).map((p) => p.bottles), [0, 0]);
    const r = reconstructSeries(
      [null, 'x', { id: 'q', quantity: 'abc', value: NaN }, { id: 'r', quantity: '2', value: 'ten', purchasePrice: '12.5', purchaseDate: 'not a date' }],
      [null, { wineId: 'r', date: 'garbage', qty: 1 }, { wineId: 'r', date: '2026-12-01', qty: -3 }, { wineId: 'r', date: '2026-12-01', qty: 'x' }],
      { months: 1, today: TODAY },
    );
    assert.deepEqual(r, [{ month: '2026-12', bottles: 2, value: 25, invested: 25, source: 'estimate' }]);
    assert.equal(reconstructSeries([], [], { today: TODAY, months: 'lots' }).length, 24, 'bad months → default');
  });

  test('the sample cellar reconstructs without errors and grows towards today', () => {
    const wines2 = SAMPLE_WINES.map((w, i) => ({ ...w, id: `s${i}`, createdAt: '2026-12-01T00:00:00.000Z' }));
    const r = reconstructSeries(wines2, SAMPLE_CONSUMED(wines2), { today: TODAY, months: 12 });
    assert.equal(r.length, 12);
    assert.ok(r.every((p) => Number.isFinite(p.value) && Number.isFinite(p.invested) && p.bottles >= 0));
  });
});

describe('snapshots', () => {
  const wines = [
    { id: 'a', quantity: 2, value: 100, purchasePrice: 60 },
    { id: 'b', quantity: 0, value: 999 },
    { id: 'c', quantity: '3', purchasePrice: '10' },
  ];

  test('takeSnapshot counts what is in the cellar now', () => {
    assert.deepEqual(takeSnapshot({ wines }, TODAY), { month: '2026-12', date: '2026-12-20', bottles: 5, wines: 2, value: 230, invested: 150 });
    assert.deepEqual(takeSnapshot(null, TODAY), { month: '2026-12', date: '2026-12-20', bottles: 0, wines: 0, value: 0, invested: 0 });
  });

  test('upsertSnapshot keeps one per month (the newer one), sorted', () => {
    let list = [];
    list = upsertSnapshot(list, { month: '2026-11', date: '2026-11-03', bottles: 4, value: 100, invested: 80 });
    list = upsertSnapshot(list, { month: '2026-10', date: '2026-10-09', bottles: 3, value: 90, invested: 80 });
    list = upsertSnapshot(list, { month: '2026-11', date: '2026-11-28', bottles: 5, value: 120, invested: 90 });
    assert.deepEqual(list.map((s) => [s.month, s.bottles]), [['2026-10', 3], ['2026-11', 5]]);
    // An older snapshot for the same month doesn't replace a newer one.
    list = upsertSnapshot(list, { month: '2026-11', date: '2026-11-01', bottles: 1 });
    assert.equal(list.find((s) => s.month === '2026-11').bottles, 5);
  });

  test('sanitizeSnapshots drops junk and caps the list', () => {
    const clean = sanitizeSnapshots([
      null, 'x', [], { month: '2026-13' }, { month: '26-01' }, { month: '1900-01', value: 1 }, { month: '2026-01', value: 'NaN', bottles: -4, date: '2025-12-31' },
      { month: '2026-02', value: '$1,000', invested: 1e20, bottles: '7', __proto__: { evil: true } },
    ]);
    assert.deepEqual(clean, [
      { month: '2026-01', date: '2026-01-01', bottles: 0, wines: 0, value: 0, invested: 0 },
      { month: '2026-02', date: '2026-02-01', bottles: 7, wines: 0, value: 1000, invested: 1e12 },
    ]);
    assert.deepEqual(sanitizeSnapshots('nope'), []);
    const many = Array.from({ length: 300 }, (_, i) => ({ month: `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`, value: i }));
    const capped = sanitizeSnapshots(many);
    assert.equal(capped.length, MAX_SNAPSHOTS);
    assert.equal(capped[capped.length - 1].value, 299, 'keeps the newest');
    assert.equal(cleanSnapshot({ month: '2026-05', date: '2026-05-31' }).date, '2026-05-31');
  });

  test('mergeSnapshots: explicit snapshots override reconstructed points', () => {
    const series = reconstructSeries(wines, [], { months: 3, today: TODAY });
    const merged = mergeSnapshots(series, [
      { month: '2026-11', date: '2026-11-30', bottles: 9, value: 500, invested: 300 },
      { month: '2020-01', bottles: 1, value: 1 }, // outside the series: ignored
    ]);
    assert.equal(merged.length, 3);
    assert.deepEqual(merged.map((p) => p.month), ['2026-10', '2026-11', '2026-12']);
    assert.deepEqual(merged[1], { month: '2026-11', bottles: 9, value: 500, invested: 300, source: 'snapshot' });
    assert.equal(merged[0].source, 'estimate');
    assert.deepEqual(mergeSnapshots(series, null), series);
    assert.deepEqual(mergeSnapshots(null, []), []);
    assert.deepEqual(valueSeries(wines, [], [{ month: '2026-12', value: 1 }], { months: 3, today: TODAY })[2].value, 1);
  });

  test('settings key name', () => {
    assert.equal(SNAPSHOTS_KEY, 'valueSnapshots');
  });
});

describe('stats', () => {
  const wines = [
    { id: 'a', producer: 'Château Montrose', name: 'Saint-Estèphe', vintage: 2010, type: 'Red', country: 'France', quantity: 6, purchasePrice: 140, value: 210 },
    { id: 'b', producer: 'Ridge', name: 'Monte Bello', vintage: '2023', type: 'Red', country: 'USA', quantity: 2, purchasePrice: '250', value: '$260' },
    { id: 'c', producer: 'Bollinger', name: 'Special Cuvée', vintage: '', type: 'sparkling', country: 'france ', quantity: 3, value: 75 }, // no purchase price
    { id: 'd', producer: 'Cloudy Bay', name: 'Sauvignon Blanc', vintage: 2024, type: 'White', country: '', quantity: 4, purchasePrice: 30 },
    { id: 'e', producer: 'Gone', name: 'Empty', vintage: 2015, type: 'Red', quantity: 0, value: 5000 },
    { id: 'f', producer: 'Junk', vintage: 'abc', type: 'Rosé', country: 'Spain', quantity: '2', purchasePrice: NaN, value: 'n/a' },
    null,
  ];
  const consumed = [
    { wineId: 'a', date: '2026-03-01', qty: 1, rating: 5, price: 200, type: 'Red' },
    { wineId: 'd', date: '2026-07-01', qty: 2, rating: 3 }, // no price → wine value (30)
    { wineId: 'c', date: '2026-08-01', qty: 1, rating: '4', type: 'Sparkling' },
    { wineId: 'a', date: '2025-12-31', qty: 1, rating: 4, price: 190 }, // last year
    { wineId: 'zz', date: '2026-01-05', qty: 1, rating: 9, price: 'x' }, // bad rating, orphan, no value
    { date: 'nonsense', qty: 1 },
  ];
  const s = stats(wines, consumed, TODAY);

  test('totals', () => {
    assert.equal(s.bottles, 17);
    assert.equal(s.wines, 5);
    assert.equal(s.totalValue, 6 * 210 + 2 * 260 + 3 * 75 + 4 * 30);
    assert.equal(s.invested, 6 * 140 + 2 * 250 + 4 * 30);
  });

  test('gain only over bottles with a known purchase price', () => {
    const costedValue = 6 * 210 + 2 * 260 + 4 * 30;
    assert.equal(s.gain, costedValue - s.invested);
    assert.equal(s.gainPct, Math.round(((costedValue - s.invested) / s.invested) * 1000) / 10);
    assert.equal(s.pricedBottles, 12);
    assert.equal(stats([{ quantity: 1, value: 10 }], [], TODAY).gainPct, null);
  });

  test('average over bottles that have a value', () => {
    assert.equal(s.valuedBottles, 15);
    assert.equal(s.avgBottleValue, Math.round((s.totalValue / 15) * 100) / 100);
    assert.equal(stats([], [], TODAY).avgBottleValue, null);
  });

  test('most valuable: top 5 by bottle value, in-cellar only', () => {
    assert.deepEqual(s.mostValuable.map((m) => m.id), ['b', 'a', 'c', 'd']);
    assert.deepEqual(s.mostValuable[0], { id: 'b', label: 'Ridge Monte Bello 2023', vintage: 2023, type: 'Red', quantity: 2, unitValue: 260, totalValue: 520 });
    assert.equal(s.mostValuable[2].label, 'Bollinger Special Cuvée NV');
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `m${i}`, producer: `P${i}`, quantity: 1, value: i + 1 }));
    assert.deepEqual(stats(many, [], TODAY).mostValuable.map((m) => m.unitValue), [9, 8, 7, 6, 5]);
  });

  test('consumed this year: bottles and value', () => {
    assert.deepEqual(s.consumedThisYear, { bottles: 1 + 2 + 1 + 1, value: 200 + 2 * 30 + 75 + 0 });
  });

  test('breakdowns', () => {
    assert.deepEqual(s.byType.map((g) => [g.key, g.bottles]), [['Red', 8], ['Sparkling', 3], ['White', 4], ['Rosé', 2]]);
    assert.deepEqual(s.byCountry.map((g) => [g.key, g.bottles, g.value]), [['France', 9, 1485], ['USA', 2, 520], ['Unknown', 4, 120], ['Spain', 2, 0]]);
    assert.deepEqual(s.byVintageDecade.map((g) => [g.key, g.bottles]), [['2010s', 6], ['2020s', 6], ['NV', 5]]);
  });

  test('average rating by type (valid 1–5 ratings only), WINE_TYPES order', () => {
    assert.deepEqual(s.avgRatingByType, [
      { key: 'Red', avg: 4.5, count: 2 },
      { key: 'White', avg: 3, count: 1 },
      { key: 'Sparkling', avg: 4, count: 1 },
    ]);
  });

  test('empty / junk input never throws and yields zeros', () => {
    for (const [w, c] of [[undefined, undefined], [null, null], ['x', 5], [[{}], [{}]]]) {
      const r = stats(w, c, TODAY);
      assert.equal(r.totalValue, 0);
      assert.equal(r.bottles, 0);
      assert.deepEqual(r.mostValuable, []);
      assert.deepEqual(r.byType, []);
      assert.deepEqual(r.consumedThisYear, { bottles: 0, value: 0 });
    }
  });

  test('sample cellar: values are finite numbers', () => {
    const wines2 = SAMPLE_WINES.map((w, i) => ({ ...w, id: `s${i}` }));
    const r = stats(wines2, SAMPLE_CONSUMED(wines2), TODAY);
    for (const k of ['totalValue', 'invested', 'gain', 'gainPct', 'avgBottleValue']) assert.ok(Number.isFinite(r[k]), k);
    assert.equal(r.mostValuable.length, 5);
  });
});
