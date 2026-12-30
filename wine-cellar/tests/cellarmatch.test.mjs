import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCellar, doIHave, finishedOnly } from '../js/cellarmatch.js';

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

// ---------- "Do I have this?" ----------
const shelf = [
  W('mb18', 'Ridge', 'Monte Bello', 2018), W('mb19', 'Ridge', 'Monte Bello', 2019, { quantity: 3 }),
  W('mb19m', 'Ridge', 'Monte Bello', 2019, { quantity: 1, sizeMl: 1500 }), W('mb15', 'Ridge', 'Monte Bello', 2015, { quantity: 0 }),
  W('opus', 'Opus One', '', 2017, { quantity: 0 }), W('caymus', 'Caymus Vineyards', 'Cabernet Sauvignon', 2019, { refId: 'cay' }),
  W('margaux', 'Château Margaux', '', 2015),
];
const label = (text, producer, name, vintage, more = {}) => doIHave(shelf, { text, fields: { producer, name, vintage }, ...more });
const ids = (r) => r.groups.map((g) => g.wines.map((w) => w.id));

test('do I have this: the vintage, its sizes and the other years', () => {
  const r = label('RIDGE\nMONTE BELLO\n2019', 'Ridge', 'Monte Bello', 2019);
  assert.equal(r.answer, 'have');
  assert.match(r.headline, /^Yes, you have 4 bottles of this wine, in 2 sizes/);
  assert.match(r.detail, /2 bottles of other years/);
  assert.deepEqual([ids(r)[0].sort(), ids(r)[1]], [['mb19', 'mb19m'], ['mb18', 'mb15']], 'in stock first');
});
test('do I have this: finished, another year, no year read', () => {
  const done = label('RIDGE\nMONTE BELLO\n2015', 'Ridge', 'Monte Bello', 2015);
  assert.equal(done.answer, 'finished');
  assert.match(done.headline + done.detail, /None left of the 2015.*finished it.*6 bottles of other years/);
  const other = label('RIDGE\nMONTE BELLO\n2021', 'Ridge', 'Monte Bello', 2021);
  assert.equal(other.answer, 'otherYear');
  assert.match(other.headline, /^Not the 2021, but you have 6 bottles/);
  assert.match(label('OPUS ONE\n2012', 'Opus One', '', 2012).headline, /Not the 2012.*finished/);
  const noYear = label('RIDGE\nMONTE BELLO', 'Ridge', 'Monte Bello');
  assert.equal(noYear.answer, 'year');
  assert.match(noYear.detail, /year couldn’t be read/);
});
test('do I have this: another wine of the house, a namesake village, nothing, or unreadable', () => {
  const house = label('RIDGE\nGEYSERVILLE\n2019', 'Ridge', 'Geyserville', 2019, { sureNames: true });
  assert.equal(house.answer, 'house');
  assert.match(house.headline, /No match.*only others from its producer/);
  assert.equal(label('CAYMUS\nSpecial Selection Cabernet Sauvignon', 'Caymus Vineyards', 'Special Selection', 2019, { entry: { id: 'ss', producer: 'Caymus Vineyards', wine: 'Special Selection' } }).answer, 'house');
  assert.equal(label('CHÂTEAU LASCOMBES\nMARGAUX\n2015', 'Château Lascombes', '', 2015, { sureNames: true }).answer, 'none');
  assert.notEqual(label('CHÂTEAU LASCOMBES\nMARGAUX\n2015', 'Château Lascombes', '', 2015).answer, 'have');
  const none = label('PENFOLDS\nGRANGE\n2010', 'Penfolds', 'Grange', 2010);
  assert.deepEqual([none.answer, none.groups], ['none', []]);
  const blur = doIHave(shelf, { text: 'xq zzv', fields: {} });
  assert.equal(blur.answer, 'unread');
  assert.match(blur.detail, /isn’t a no/);
  // Words read, but not whose wine it is: offered, never affirmed.
  assert.equal(doIHave(shelf, { text: 'RIDGE\nMONTE BELLO\n2019', fields: { vintage: 2019 } }).answer, 'maybe');
  assert.equal(doIHave(shelf, { text: 'zz', fields: {}, candidates: [{ id: 'cay' }] }).answer, 'maybe');
});
test('do I have this, by name: slips, parts of names and years', () => {
  const ask = (query) => doIHave(shelf, { query });
  assert.equal(ask('ridge monte bello 2019').answer, 'have');
  assert.equal(ask('Ridge Mont Bello 2019 magnum').answer, 'maybe', 'a slip in a short word');
  assert.equal(ask('ridge monte bello').answer, 'year');
  assert.equal(ask('ridge monte bello 2020').answer, 'otherYear');
  assert.equal(ask('opus one 2017').answer, 'finished');
  assert.equal(ask('monte bello').answer, 'maybe');
  assert.equal(ask('ridge geyserville').answer, 'house');
  for (const q of ['penfolds', 'château', 'wine 2019', '2019']) assert.equal(ask(q).answer === 'have' || ask(q).answer === 'finished', false, q);
  assert.equal(ask('penfolds').answer, 'none');
});
test('do I have this: wines only the history remembers', () => {
  const gone = finishedOnly([{ wineId: 'x', wineLabel: 'Penfolds Bin 389 2016', date: '2025-01-01' }, { wineId: 'mb18', wineLabel: 'Ridge Monte Bello 2018', date: '2025-01-01' }], shelf);
  assert.equal(gone.length, 1);
  const r = doIHave([...shelf, ...gone], { query: 'penfolds bin 389 2016' });
  assert.equal(r.answer, 'finished');
  assert.equal(r.groups[0].wines[0].entries.length, 1);
});
test('taking a bottle out still skips finished wines', () => {
  assert.deepEqual(matchCellar(shelf, { text: 'OPUS ONE\n2017', fields: { vintage: 2017 } }).matches, []);
});
