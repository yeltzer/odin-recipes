// Reference search (type-ahead) and OCR fragments → reference candidates (js/refsearch.js),
// against the real built table. The table grows (Napa/Sonoma files are being added), so
// these check what must stay true, not exact lists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWineDb, matchWine } from '../js/winedb.js';
import { searchReference, ocrCandidates, ocrMatchScore, ocrProbes } from '../js/refsearch.js';

const db = parseWineDb(JSON.parse(readFileSync(new URL('../data/winedb/winedb.json', import.meta.url), 'utf8')));
const label = (e) => `${e.producer} | ${e.wine || ''}`;
const top = (r) => (r.strong ? label(r.strong) : r.candidates[0] ? label(r.candidates[0].entry) : '');

test('searchReference: type-ahead by producer, then producer + wine', () => {
  const r = searchReference('duckh', db);
  assert.ok(r.total >= 5, `Duckhorn wines: ${r.total}`);
  assert.ok(r.entries.length <= 8);
  // Exact prefix matches come first (near misses such as "Duck" may follow).
  assert.ok(r.entries.slice(0, 5).every((e) => /^Duckhorn/.test(e.producer)), r.entries.map(label).join(' / '));
  const h = searchReference('duckhorn howell', db);
  assert.ok(h.entries.length >= 1);
  assert.ok(h.entries.every((e) => /Duckhorn/.test(e.producer) && /Howell Mountain/.test(e.wine)), h.entries.map(label).join(' / '));
  // Unfinished last word.
  assert.match(label(searchReference('duckhorn how', db).entries[0]), /Duckhorn Vineyards \| Howell Mountain/);
});

test('searchReference: accents, house words, a typo, the wine name alone', () => {
  assert.equal(label(searchReference('chateau marg', db).entries[0]), 'Château Margaux | ');
  assert.equal(label(searchReference('Château Margaux', db).entries[0]), 'Château Margaux | ');
  assert.ok(searchReference('duckhron', db).entries.some((e) => /Duckhorn/.test(e.producer)), 'one transposition in a long word');
  assert.ok(searchReference('insignia', db).entries.some((e) => /Phelps/.test(e.producer)));
  assert.ok(searchReference('phelps ins', db).entries.some((e) => /Phelps/.test(e.producer) && e.wine === 'Insignia'));
});

test('searchReference: nothing for blank or unknown text, and every word must match', () => {
  assert.deepEqual(searchReference('', db), { entries: [], total: 0 });
  assert.deepEqual(searchReference('   ', db), { entries: [], total: 0 });
  assert.equal(searchReference('zzqxv', db).total, 0);
  assert.equal(searchReference('duckhorn zzqxv', db).total, 0);
  assert.deepEqual(searchReference('duckh', null), { entries: [], total: 0 });
});

test('ocrProbes: lookalike digits fixed, split words joined, abbreviations expanded', () => {
  const p = ocrProbes('DUCKH0RN\nDuck horn Howell Mtn 2018').map((x) => x.t);
  assert.ok(p.includes('duckhorn'), p.join(' '));
  assert.ok(p.includes('mountain'));
  assert.ok(!p.includes('2018'), 'years are not name words');
});

test('ocrCandidates: garbled and partial label text finds the wine', () => {
  for (const text of ['DUCKH0RN Howell Mtn', 'Duekhorn Clineya ZA HOWELL MOUNTAIN Cabernet Sauvignon O) Tapa OValley 2018']) {
    const r = ocrCandidates(text, db);
    assert.match(top(r), /^Duckhorn Vineyards \| Howell Mountain/, `${text} → ${top(r)}`);
  }
  assert.equal(label(ocrCandidates('GRAND VIN CHATEAU MARGAUX Premier Grand Cru Classé 2015 MARGAUX', db).strong), 'Château Margaux | ');
  assert.equal(label(ocrCandidates('7" OPUS ONE', db).strong), 'Opus One | ');
  assert.equal(label(ocrCandidates('EE Joseph Phelps | Insignia | Napa Valley 2018', db).strong), 'Joseph Phelps Vineyards | Insignia');
  // Cut short and misread producer, corroborated by the wine's name.
  assert.match(top(ocrCandidates('Kestl x Vine Hill Vineyard Russian River Valley Chardonnay 2020', db)), /^Kistler Vineyards \| Vine Hill/);
  // Named by the wine alone: offered, not chosen.
  const ridge = ocrCandidates('Monte Belle Santa Cruz Mountains 2016', db);
  assert.equal(ridge.strong, null);
  assert.ok(ridge.candidates.some((c) => label(c.entry) === 'Ridge Vineyards | Monte Bello'), ridge.candidates.map((c) => label(c.entry)).join(' / '));
});

test('ocrCandidates: the producer alone gives a list, not a guess between its wines', () => {
  const r = ocrCandidates('CAYMUS Cabernet Sauvignon NAPA VALLEY 2017', db);
  assert.equal(r.strong, null, 'Napa Valley Cabernet or Special Selection: the label must say');
  assert.ok(r.candidates.length >= 2);
  assert.ok(r.candidates.every((c) => /^Caymus/.test(c.entry.producer)));
});

test('ocrCandidates: generic and place words, or noise, find nothing', () => {
  for (const text of ['Cabernet Sauvignon Napa Valley 2018', 'Red Wine of California 750ml 14.5% alc/vol',
    'quarterly report meeting room budget', '', 'Ww Pes ne Pra + Ez 44 A Ua A oF ço i Bor a e E tay e oY De HE e 1 aN HY',
    'GOVERNMENT WARNING: (1) ACCORDING TO THE SURGEON GENERAL, WOMEN SHOULD NOT DRINK ALCOHOLIC BEVERAGES DURING PREGNANCY']) {
    const r = ocrCandidates(text, db);
    assert.equal(r.strong, null, `${text} → ${top(r)}`);
  }
  assert.deepEqual(ocrCandidates('Cabernet Sauvignon Napa Valley 2018', db).candidates, []);
  assert.deepEqual(ocrCandidates('anything', null), { candidates: [], strong: null });
});

test('ocrCandidates: random letter soup never gives a confident wine', () => {
  let seed = 12345;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const word = () => Array.from({ length: 2 + Math.floor(rnd() * 8) }, () => 'abcdefghijklmnopqrstuvwxyzAEIOU0'[Math.floor(rnd() * 32)]).join('');
  let strong = 0;
  for (let k = 0; k < 300; k++) {
    const text = Array.from({ length: 4 + Math.floor(rnd() * 12) }, word).join(' ');
    if (ocrCandidates(text, db).strong) strong++;
  }
  assert.equal(strong, 0);
});

test('a confident OCR candidate agrees with matchWine on its own names', () => {
  for (const text of ['DUCKH0RN Howell Mtn', '7" OPUS ONE', 'EE Joseph Phelps | Insignia | Napa Valley 2018']) {
    const e = ocrCandidates(text, db).strong;
    assert.ok(e, text);
    const m = matchWine({ producer: e.producer, name: e.wine }, db);
    const ids = m?.entry ? [m.entry.id] : (m?.candidates || []).map((c) => c.id);
    assert.ok(ids.includes(e.id), `${text}: ${label(e)}`);
  }
});

test('ocrMatchScore is 0..1 and higher for a readable label', () => {
  const good = ocrMatchScore('Joseph Phelps Insignia Napa Valley', db);
  const bad = ocrMatchScore('Ww Pes ne Pra Ez', db);
  assert.ok(good > 0.75 && good <= 1, String(good));
  assert.equal(bad, 0);
});

test('a rare appellation read on the label can name the wine, but never across a grape clash', () => {
  const hm = ocrCandidates('DUCKH0RN Howell Mtn', db).strong;
  assert.ok(hm && /Howell Mountain/.test(hm.wine), 'Howell Mountain wine expected');
  const clash = ocrCandidates('DUCKHORN Howell Mountain Merlot', db);
  if (clash.strong) assert.match(clash.strong.wine, /Merlot/, 'a confident pick must not be a different grape');
});

test('searchReference: the plain wine comes before its special bottlings', () => {
  const first = (q) => label(searchReference(q, db).entries[0]);
  assert.equal(first('kim crawford sauvignon blanc'), 'Kim Crawford | Sauvignon Blanc');
  assert.equal(first('la marca prosecco'), 'La Marca | Prosecco');
  assert.equal(first('yellow tail shiraz'), 'Yellow Tail | Shiraz');
});
