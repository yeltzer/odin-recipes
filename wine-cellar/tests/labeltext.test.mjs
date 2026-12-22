// Read text → form fields (js/labeltext.js), against the real reference table:
// splitting run-together words, telling words from gibberish, and choosing a wine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWineDb } from '../js/winedb.js';
import { splitRunTogether, readsAsWords, interpretReading, spelledOut } from '../js/labeltext.js';
import { ocrCandidates } from '../js/refsearch.js';

const db = parseWineDb(JSON.parse(readFileSync(new URL('../data/winedb/winedb.json', import.meta.url), 'utf8')));
const NOW = new Date('2026-06-01');
const lines = (...ls) => ls.map((l) => (Array.isArray(l) ? { text: l[0], conf: l[1] ?? 0.99, height: l[2] ?? 40 } : { text: l, conf: 0.99, height: 40 }));
const read = (...ls) => interpretReading({ engine: 'paddle', lines: lines(...ls) }, db, NOW);
const name = (e) => (e ? `${e.producer} | ${e.wine || ''}` : null);

test('splitRunTogether: case changes, table names, label words', () => {
  for (const [a, b] of [
    ['CabernetSauvignon', 'Cabernet Sauvignon'], ['CABERNETSAUVIGNON', 'CABERNET SAUVIGNON'],
    ['RUSSIANRIVERVALLEY', 'RUSSIAN RIVER VALLEY'], ['RussianRiverValley', 'Russian River Valley'],
    ['CHATEAUMARGAUX', 'CHATEAU MARGAUX'], ['CHÂTEAUMARGAUX', 'CHÂTEAU MARGAUX'], ['HOWELLMOUNTAIN', 'HOWELL MOUNTAIN'],
    ['NAPAVALLEY', 'NAPA VALLEY'], ['NAPAValley', 'NAPA Valley'], ['GRANDVIN', 'GRAND VIN'], ['OPUSONE', 'OPUS ONE'],
    ['AppellationMargauxContrôlée', 'Appellation Margaux Contrôlée'], ['CHATEAUFAUCONNET', 'CHATEAU FAUCONNET'],
    ['CabernetSauvignon2018', 'Cabernet Sauvignon 2018'], ['2O17', '2017'],
  ]) assert.equal(splitRunTogether(a, db), b);
});

test('splitRunTogether leaves real single words, names and spacing alone', () => {
  for (const s of ['McDowell', 'MacRostie', 'DeLoach', 'Steinhauser', 'STEINHAUSER', 'Villamont', 'Scharzhofberger', 'LYNCH-BAGES',
    'Kistler  Vine Hill', 'Sonnenuhr', 'Stonestreet', 'Domaine de la Romanée-Conti', '13.5% vol', '']) assert.equal(splitRunTogether(s, db), s);
  assert.equal(splitRunTogether('CabernetSauvignon', null), 'Cabernet Sauvignon', 'works without the table');
});

test('readsAsWords: confident real words yes; gibberish, scraps and unsure lines no', () => {
  const l = (text, conf = 0.98) => ({ text, conf });
  for (const s of ['Tenuta Selvarossa', 'HALBROOK', 'Château Fauconnet', 'Weingut Steinhauser', 'Old Quarry Block']) assert.ok(readsAsWords(l(s), db), s);
  for (const s of ['Qppsen', 'Covsen', 'Josep fi PI', 'Ww Pes ne', 'rnmwk', '2018', 'Ez 44 A Ua A oF', 'Cuvée SMerrone']) assert.ok(!readsAsWords(l(s), db), s);
  assert.ok(!readsAsWords(l('Tenuta Selvarossa', 0.7), db), 'low confidence');
  // Tesseract is often sure of nonsense: only words we know count.
  for (const s of ['Iney', 'lapa Valley', 'Abernet', 'Kestl', 'Gole']) assert.ok(!readsAsWords(l(s, 0.8), db, 'tesseract'), s);
  assert.ok(readsAsWords(l('Marchesi Antinori', 0.8), db, 'tesseract'));
});

test('a clean reading fills the one wine it spells out', () => {
  assert.equal(name(read('CAYMUS', 'Special Selection', 'CabernetSauvignon', 'NAPAVALLEY', '2017').entry), 'Caymus Vineyards | Special Selection Cabernet Sauvignon');
  assert.equal(name(read('Ridge', 'Monte Bello', 'Santa Cruz Mountains', '2016').entry), 'Ridge Vineyards | Monte Bello');
  assert.equal(name(read('ORNELLAIA', 'BOLGHERI SUPERIORE', '2016').entry), "Tenuta dell'Ornellaia | Ornellaia");
  const r = read('Kistler', 'Vine Hill Vineyard', 'Chardonnay', 'RussianRiverValley', '2020');
  assert.equal(name(r.entry), 'Kistler Vineyards | Vine Hill Vineyard Chardonnay');
  assert.equal(r.fields.producer, 'Kistler Vineyards');
  assert.equal(r.fields.vintage, 2020);
});

test('a listed house with a wine the table lacks is never filled in as another of its wines', () => {
  for (const ls of [['Ridge', 'Amber Lantern', 'Petite Sirah', 'Dry Creek Valley', '2018'], ['CAYMUS', 'Malbec', 'Napa Valley', '2019'],
    ['Duckhorn', 'Quarry Knoll', 'Howell Mountain', 'Cabernet Sauvignon', '2018']]) assert.equal(name(read(...ls).entry), null, ls.join(' '));
  // One word of a wine's name isn't the wine.
  assert.equal(read('Chateau Musar', 'Gaston Hochar', 'BEKAA VALLEY LEBANON', '2005').entry, null);
  const c = ocrCandidates('Caymus Reserve Zinfandel Napa Valley', db, { limit: 40 }).candidates;
  assert.equal(spelledOut(c, lines('Caymus', 'Reserve', 'Zinfandel', 'Napa Valley'), db), null);
});

test('a wine not in the table: the label’s own words, clearly read, go in the form', () => {
  const r = read(['HALBROOK', 0.99, 90], ['Old Quarry Block', 0.99, 40], 'Zinfandel', 'Lodi', '2019');
  assert.equal(r.entry, null);
  assert.deepEqual([r.fields.producer, r.fields.name, r.fields.vintage, r.fields.varietal, r.fields.appellation], ['Halbrook', 'Old Quarry Block', 2019, 'Zinfandel', 'Lodi']);
  // Larger lettering is the brand, wherever it stands.
  const s = read(['Old Quarry Block', 0.99, 30], ['HALBROOK', 0.99, 90], 'Zinfandel', '2019');
  assert.deepEqual([s.fields.producer, s.fields.name], ['Halbrook', 'Old Quarry Block']);
});

test('gibberish: producer and name stay empty, reliable facts stay, the text is kept apart', () => {
  const r = read(['Qppsen Wrtlk', 0.93], ['Xqv jjrt', 0.71], 'Zinfandel', 'Lodi', '2019');
  assert.equal(r.fields.producer, undefined);
  assert.equal(r.fields.name, undefined);
  assert.deepEqual([r.fields.vintage, r.fields.varietal, r.fields.appellation], [2019, 'Zinfandel', 'Lodi']);
  assert.match(r.readText, /Qppsen Wrtlk/);
  const unsure = read(['Tenuta Selvarossa', 0.75], ['2019', 0.65]);
  assert.equal(unsure.fields.producer, undefined, 'plausible but unsure');
  assert.equal(unsure.fields.vintage, undefined, 'an unsure year is no vintage');
  assert.equal(read(['R', 0.4], ['7', 0.5]).readText, '', 'specks aren’t text');
  // A region one letter off isn't "read exactly".
  assert.equal(read('Zxqv Wrtk', 'Pauillec').fields.appellation, undefined);
  // One garbled line taints the unknown words around it, however sure the reader is…
  const taint = read('Slowen Brevanion', 'Cuvée SMerrone', '2015');
  assert.deepEqual([taint.fields.producer, taint.fields.name, taint.fields.vintage], [undefined, undefined, 2015]);
  // One odd word that happens to be a house's name doesn't make it the producer.
  assert.equal(read(['Ysolde SNarchetti', 0.8], 'Quivira Lune', '2017').fields.producer, undefined);
});

test('the fallback reader’s garble never becomes a producer', () => {
  const tess = (text, conf = 0.6) => interpretReading({ engine: 'tesseract', lines: text.split('\n').map((t) => ({ text: t, conf, height: 0 })), texts: [text] }, db, NOW);
  for (const t of ['Iney\nlapa Valley\nCabernet Sauvignon\n2015', 'Josep fi PI\nQxz\nNapa Valley', 'Gole\nWw Pes ne\nSanta Cruz Mountains', 'MIO ón\nGrande Cde Brut\nChampagne']) {
    const { fields } = tess(t);
    assert.equal(fields.producer, undefined, t);
    assert.equal(fields.name, undefined, t);
  }
  assert.equal(tess('abernet Sauvignon\nNapa Valley\n2017').fields.varietal, 'Cabernet Sauvignon');
  // Garbled but clearly one wine: still matched, with the table's spelling.
  const d = tess('Duekhorn\nClineya ZA\nHOWELL MOUNTAIN\nCabernet Sauvignon\n2018');
  assert.equal(d.fields.producer, 'Duckhorn Vineyards');
});

test('works without the reference table, and on nothing at all', () => {
  const r = interpretReading({ engine: 'paddle', lines: lines('Château Margaux', '2015') }, null, NOW);
  assert.equal(r.fields.producer, 'Château Margaux');
  assert.deepEqual(interpretReading({ lines: [] }, db, NOW).candidates, []);
});
