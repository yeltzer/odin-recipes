// Run with: node --test wine-cellar/tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateWindow, effectiveWindow, readiness, scheduleBottles, buildPlan, quarterOf, addQuarters, quarterEnd,
  bottlesByDrinkBy,
} from '../js/windows.js';
import { parseLabelText, claudeToFields } from '../js/label.js';
import { parseCSV, rowsToWines, toCSV } from '../js/csv.js';

const TODAY = new Date(2026, 11, 19); // 19 Dec 2026, Q4

test('estimates Barolo as long-lived', () => {
  const w = estimateWindow({ name: 'Barolo', varietal: 'Nebbiolo', vintage: 2016, type: 'Red' }, TODAY);
  // 8–25 yrs for Barolo, stretched for a great Piedmont vintage (2016 is rated 5).
  assert.equal(w.from, 2025);
  assert.equal(w.to, 2046);
  assert.match(w.basis, /Barolo/);
  assert.match(w.basis, /strong 2016 Piedmont vintage/);
});

test('estimates Sauvignon Blanc as drink-young', () => {
  const w = estimateWindow({ varietal: 'Sauvignon Blanc', vintage: 2024, type: 'White' }, TODAY);
  assert.deepEqual([w.from, w.to], [2024, 2027]);
});

test('cheap bottles get shorter windows, expensive ones longer', () => {
  const base = { varietal: 'Cabernet Sauvignon', vintage: 2020, type: 'Red' };
  const cheap = estimateWindow({ ...base, purchasePrice: 10 }, TODAY);
  const mid = estimateWindow({ ...base, purchasePrice: 30 }, TODAY);
  const top = estimateWindow({ ...base, purchasePrice: 200 }, TODAY);
  assert.ok(cheap.to < mid.to && mid.to < top.to, `${cheap.to} < ${mid.to} < ${top.to}`);
});

test('rosé made from a red grape is not given a red-wine window', () => {
  const w = estimateWindow({ varietal: 'Pinot Noir', name: 'Rosé', vintage: 2025, type: 'Rosé' }, TODAY);
  assert.ok(w.to <= 2027);
});

test('non-vintage Champagne is dated from purchase', () => {
  const w = estimateWindow({ appellation: 'Champagne', type: 'Sparkling', vintage: '', purchaseDate: '2025-06-01' }, TODAY);
  assert.deepEqual([w.from, w.to], [2025, 2029]);
});

test('manual window overrides the estimate', () => {
  const w = effectiveWindow({ varietal: 'Merlot', vintage: 2015, drinkFrom: 2020, drinkBy: 2030 }, TODAY);
  assert.deepEqual([w.from, w.to, w.manual], [2020, 2030, true]);
});

test('readiness states', () => {
  assert.equal(readiness({ vintage: 2020, drinkFrom: 2030, drinkBy: 2040 }, TODAY), 'too-young');
  assert.equal(readiness({ vintage: 2020, drinkFrom: 2027, drinkBy: 2040 }, TODAY), 'approaching');
  assert.equal(readiness({ vintage: 2010, drinkFrom: 2015, drinkBy: 2024 }, TODAY), 'past');
  assert.equal(readiness({ vintage: 2010, drinkFrom: 2016, drinkBy: 2026 }, TODAY), 'late');
  assert.ok(['ready', 'peak'].includes(readiness({ vintage: 2015, drinkFrom: 2022, drinkBy: 2035 }, TODAY)));
});

test('quarter helpers', () => {
  assert.deepEqual(quarterOf(TODAY), { year: 2026, q: 4 });
  assert.deepEqual(addQuarters({ year: 2026, q: 4 }, 1), { year: 2027, q: 1 });
  assert.deepEqual(addQuarters({ year: 2026, q: 1 }, -1), { year: 2025, q: 4 });
  assert.equal(quarterEnd({ year: 2027, q: 1 }).getMonth(), 2);
});

test('a case of 12 with three years left is about one bottle a quarter', () => {
  const w = { quantity: 12, drinkFrom: 2020, drinkBy: 2029 };
  const dates = scheduleBottles(w, TODAY);
  assert.equal(dates.length, 12);
  const plan = buildPlan([{ id: 'a', ...w }], TODAY);
  assert.equal(plan.totals.thisQ, 1);
  assert.equal(plan.totals.nextQ, 1);
  assert.equal(Object.values(plan.totals).reduce((a, b) => a + b, 0), 12);
});

test('past-window bottles are all overdue', () => {
  const plan = buildPlan([{ id: 'a', quantity: 3, drinkFrom: 2015, drinkBy: 2024 }], TODAY);
  assert.equal(plan.totals.overdue, 3);
});

test('a not-yet-ready wine is scheduled after its window opens', () => {
  const dates = scheduleBottles({ quantity: 2, drinkFrom: 2030, drinkBy: 2039 }, TODAY);
  assert.ok(dates.every((d) => d.getFullYear() >= 2030));
  const plan = buildPlan([{ id: 'a', quantity: 2, drinkFrom: 2030, drinkBy: 2039 }], TODAY);
  assert.equal(plan.totals.later, 2);
});

test('single bottle of a ready wine with one year left lands soon', () => {
  const plan = buildPlan([{ id: 'a', quantity: 1, drinkFrom: 2020, drinkBy: 2027 }], TODAY);
  assert.equal(plan.totals.nextQ + plan.totals.thisQ + plan.totals.year, 1);
});

test('finished wines are excluded', () => {
  const plan = buildPlan([{ id: 'a', quantity: 0, drinkFrom: 2015, drinkBy: 2024 }], TODAY);
  assert.equal(plan.totals.overdue, 0);
  assert.deepEqual(bottlesByDrinkBy([{ quantity: 0, drinkFrom: 1, drinkBy: 2 }], TODAY), []);
});

test('parses OCR text from a Bordeaux label', () => {
  const text = `GRAND VIN\nCHATEAU MONTROSE\nSAINT-ESTEPHE\nAPPELLATION SAINT-ESTEPHE CONTROLEE\n2010\n750 ml 13.5% vol`;
  const f = parseLabelText(text);
  assert.equal(f.vintage, 2010);
  assert.equal(f.producer, 'Château Montrose');
  assert.equal(f.region, 'Bordeaux');
  assert.equal(f.country, 'France');
  assert.equal(f.sizeMl, 750);
  assert.equal(f.type, 'Red');
});

test('parses OCR text from a white and a sparkling label', () => {
  assert.equal(parseLabelText('Cloudy Bay\nSauvignon Blanc\nMarlborough 2023').type, 'White');
  assert.equal(parseLabelText('Bollinger\nChampagne\nSpecial Cuvée Brut').type, 'Sparkling');
});

test('maps Claude output to form fields', () => {
  const f = claudeToFields({
    producer: 'Ridge', wine_name: 'Monte Bello', vintage: 2019, wine_type: 'Red', varietal: 'Cabernet Sauvignon',
    appellation: 'Santa Cruz Mountains', region: 'California', country: 'USA', size_ml: 750,
    drink_from_year: 2027, drink_by_year: 2050, window_notes: 'Needs time.', estimated_value_usd: 250, confidence: 'high',
  });
  assert.equal(f.name, 'Monte Bello');
  assert.deepEqual([f.drinkFrom, f.drinkBy, f.value], [2027, 2050, 250]);
  const nv = claudeToFields({ ...f, wine_type: 'Sparkling', vintage: 0, drink_from_year: 0, drink_by_year: 0, estimated_value_usd: 0, size_ml: 0 });
  assert.equal(nv.vintage, '');
  assert.equal(nv.drinkFrom, undefined);
  assert.equal(nv.sizeMl, 750);
});

test('imports a CellarTracker-style CSV', () => {
  const csv = 'Wine,Vintage,Producer,Color,Quantity,BeginConsume,EndConsume,Price,Location\r\n'
    + '"Château Margaux, Margaux",2015,Château Margaux,Red,3,2025,2060,"$650.00",Cellar\r\n'
    + 'Special Cuvée,1001,Bollinger,White - Sparkling,2,9999,9999,75,Fridge\n';
  const wines = rowsToWines(parseCSV(csv));
  assert.equal(wines.length, 2);
  assert.equal(wines[0].name, 'Château Margaux, Margaux');
  assert.deepEqual([wines[0].vintage, wines[0].quantity, wines[0].drinkBy, wines[0].purchasePrice], [2015, 3, 2060, 650]);
  assert.equal(wines[1].vintage, '');
  assert.equal(wines[1].type, 'Sparkling');
  assert.equal(wines[1].drinkFrom, '');
});

test('CSV round-trips through export and import', () => {
  const src = [{ producer: 'A "quoted" producer', name: 'Line\nbreak', vintage: 2018, type: 'White', quantity: 2 }];
  const back = rowsToWines(parseCSV(toCSV(src)));
  assert.equal(back[0].producer, src[0].producer);
  assert.equal(back[0].name, src[0].name);
  assert.equal(back[0].vintage, 2018);
});
