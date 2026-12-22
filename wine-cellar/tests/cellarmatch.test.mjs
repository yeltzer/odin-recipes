import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCellar } from '../js/cellarmatch.js';

const W = (id, producer, name, vintage, more = {}) => ({ id, producer, name, vintage, quantity: 2, ...more });
const cellar = [
  W('ridge18', 'Ridge Vineyards', 'Monte Bello', 2018), W('ridge19', 'Ridge Vineyards', 'Monte Bello', 2019),
  W('geyser', 'Ridge Vineyards', 'Geyserville Zinfandel', 2019), W('opus', 'Opus One', '', 2017),
  W('margaux', 'Château Margaux', 'Margaux', 2015), W('gone', 'Caymus Vineyards', 'Cabernet Sauvignon', 2019, { quantity: 0 }),
];
const run = (text, fields = {}, entry = null, wines = cellar) => {
  const r = matchCellar(wines, { text, fields, entry });
  return { ids: r.matches.map((m) => m.wine.id), clear: r.clear, matches: r.matches };
};

test('the vintage on the label picks the right bottle', () => {
  const r = run('RIDGE\nMONTE BELLO\n2019', { vintage: 2019 });
  assert.equal(r.ids[0], 'ridge19');
  assert.equal(r.clear, true);
});
test('no vintage read and two in the cellar: ask', () => {
  const r = run('RIDGE\nMONTE BELLO');
  assert.equal(r.clear, false);
  assert.deepEqual(r.ids.slice(0, 2).sort(), ['ridge18', 'ridge19']);
});
test('a vintage the cellar doesn’t have is offered but never assumed', () => {
  const r = run('OPUS ONE\n2012', { vintage: 2012 });
  assert.deepEqual(r.ids, ['opus']);
  assert.equal(r.clear, false);
  assert.equal(r.matches[0].otherVintage, true);
});
test('small misreadings and accents are fine', () => {
  assert.equal(run('CHATEAU MARGAUK\n2015', { vintage: 2015 }).ids[0], 'margaux');
  assert.equal(run('Ridqe Geyservile Zinfandel 2019', { vintage: 2019 }).ids[0], 'geyser');
});
test('another wine, common words only, or bottles already gone: nothing', () => {
  assert.deepEqual(run('CHÂTEAU LATOUR\nGrand Vin\n2015', { vintage: 2015 }).ids, []);
  assert.deepEqual(run('CAYMUS\nCabernet Sauvignon\n2019', { vintage: 2019 }).ids, []);
  assert.deepEqual(run('').ids, []);
});
test('the reference table tells one house’s wines apart', () => {
  const wines = [W('napa', 'Caymus Vineyards', 'Cabernet Sauvignon', 2017, { refId: 'a' }), W('ss', 'Caymus Vineyards', 'Special Selection Cabernet Sauvignon', 2017, { refId: 'b' })];
  assert.equal(run('CAYMUS Special Selection Cabernet Sauvignon', { vintage: 2017 }, { id: 'b' }, wines).ids[0], 'ss');
  assert.equal(run('CAYMUS Special Selection Cabernet Sauvignon', { vintage: 2017 }, { id: 'b' }, wines.slice(0, 1)).clear, false, 'only the other one is here');
});
test('a house’s other wine is never taken for the one in the cellar', () => {
  const lone = (producer, name, more) => [W('x', producer, name, 2018, more)];
  for (const [text, fields, entry, wines] of [
    ['RIDGE\nMONTE BELLO\n2018', {}, null, lone('Ridge Vineyards', 'Lytton Springs')],
    ['PICCINI\nCHIANTI\n2018', { name: 'Chianti' }, null, lone('Piccini', 'Chianti Riserva', { appellation: 'Chianti' })],
    ['PAJZOS\nTOKAJI ASZU 6 PUTTONYOS\n2018', {}, null, lone('Château Pajzos', 'Tokaji Aszú 5 Puttonyos')],
    ['OPUS ONE\nOVERTURE\n2018', {}, { id: 'o', producer: 'Opus One', wine: 'Overture' }, lone('Opus One', '')],
    ['BETHEL HEIGHTS\nESTATE PINOT NOIR\n2018', {}, null, lone('Bethel Heights', 'Casteel Pinot Noir', { varietal: 'Pinot Noir' })],
  ]) assert.equal(run(text, { vintage: 2018, ...fields }, entry, wines).clear, false, text);
});
test('sample cellar: every label finds its own bottle, and none finds another', async () => {
  const { SAMPLE_WINES } = await import('../js/sample.js');
  const wines = SAMPLE_WINES.map((w, i) => ({ ...w, id: String(i) }));
  const text = (w) => [w.producer, w.name, w.appellation, w.vintage].filter(Boolean).join('\n').toUpperCase();
  for (const w of wines) {
    const r = run(text(w), { vintage: w.vintage }, null, wines);
    assert.equal(r.ids[0], w.id, w.producer);
    assert.equal(r.clear, true, w.producer);
    const without = run(text(w), { vintage: w.vintage }, null, wines.filter((x) => x !== w));
    assert.equal(without.clear, false, `${w.producer} isn’t here`);
  }
});
