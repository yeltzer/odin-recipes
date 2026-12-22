// Matching problems in js/winedb.js found while wiring the reference table into
// the app, now fixed: kept as regression tests on the real built table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWineDb, buildIndex, matchWine, producerTokens, entryById } from '../js/winedb.js';

const db = parseWineDb(JSON.parse(readFileSync(new URL('../data/winedb/winedb.json', import.meta.url), 'utf8')));
const label = (m) => (!m ? null : m.entry ? m.entry.id : `pick:${m.producer}`);

test('"Domaine de l\'A" no longer folds to the producer word alone and matches any "Domaine …"', () => {
  // It was { core: ['domaine'] }: "Domaine Tempier", "Domaine X"… all scored producer 1.0.
  assert.deepEqual(producerTokens("Domaine de l'A").core, ['a']);
  assert.equal(producerTokens("Domaine de l'A").weak, true);
  assert.deepEqual(producerTokens('Domaine A').core, ['a']);
  assert.deepEqual(producerTokens('Dei').core, ['dei'], 'a name that is only an article keeps it');
  assert.deepEqual(producerTokens('Château').core, [], 'a bare producer word has no core');
  assert.notEqual(label(matchWine({ producer: 'Domaine Tempier', name: 'Bandol Rouge', type: 'Red' }, db)), 'bdx-domaine-de-l-a');
  assert.equal(matchWine({ producer: 'Domaine X', name: 'Rouge' }, db), null);
  for (const p of ['Domaine Q', 'Domaine de X', 'Domaine Huet', 'Domaine des Croix', "Domaine d'Auvenay"]) {
    const m = matchWine({ producer: p }, db);
    assert.ok(!m || !/^Domaine (de l'A|A)$/.test(m.entry ? m.entry.producer : m.producer), `${p} → ${label(m)}`);
  }
  // Both short names still find themselves, and not each other.
  assert.equal(label(matchWine({ producer: "Domaine de l'A", type: 'Red' }, db)), 'bdx-domaine-de-l-a');
  assert.equal(label(matchWine({ producer: 'Domaine A', name: 'Cabernet Sauvignon', type: 'Red' }, db)), 'anz-domaine-a-cabernet-sauvignon');
  assert.equal(label(matchWine({ name: 'Domaine A Pinot Noir' }, db)), 'anz-domaine-a-pinot-noir');
  assert.equal(label(matchWine({ producer: 'Domaine A' }, db)), 'pick:Domaine A');
});

test('"Domaine Leflaive Puligny-Montrachet" no longer offers Domaine A (Tasmania) as a pick list', () => {
  const m = matchWine({ producer: 'Domaine Leflaive', name: 'Puligny-Montrachet', type: 'White' }, db);
  assert.ok(!m || !/Domaine A$/.test(m.producer || ''), label(m));
  assert.ok(!m || /Leflaive/.test(m.entry ? m.entry.producer : m.producer), label(m));
});

test('a cuvée word fuzzily matching another producer no longer gives that producer\'s pick list', () => {
  // "Francia" (Cascina Francia) ~ "Franzia"; "Morgon" (the cru) ~ "Morgan Winery".
  const conterno = matchWine({ producer: 'Giacomo Conterno', name: 'Barolo Cascina Francia', type: 'Red' }, db);
  assert.notEqual(conterno?.producer, 'Franzia');
  assert.match(conterno.entry.producer, /Conterno/);
  const lapierre = matchWine({ producer: 'Marcel Lapierre', name: 'Morgon', type: 'Red' }, db);
  assert.notEqual(lapierre?.producer, 'Morgan Winery');
  // A producer the table doesn't have: nothing, rather than a producer found through the wine name.
  assert.equal(matchWine({ producer: 'Jean Foillard', name: 'Morgon Côte du Py', type: 'Red' }, db)?.producer === 'Morgan Winery', false);
  assert.equal(matchWine({ producer: 'Zzyzx Cellars', name: 'Cascina Francia', type: 'Red' }, db), null);
  // A near-miss in the producer field itself is still OCR noise.
  assert.equal(matchWine({ producer: 'Frnazia' }, db)?.producer, 'Franzia');
});

test('appellation words are not producer evidence', () => {
  for (const [producer, name] of [['Domaine Chignard', 'Nuits-Saint-Georges'], ['Collemattoni', 'Saint-Aubin'],
    ['Roagna', 'Côte de Brouilly'], ['Feudi di San Marzano', 'Romanée-Conti'], ['Domaine Pierre Gonon', 'Pic Saint-Loup']]) {
    const m = matchWine({ producer, name, type: 'Red' }, db);
    assert.ok(!m || !m.entry, `${producer} / ${name} → ${label(m)}`);
  }
});

test('a producer named in full beats another producer\'s cuvée named after it', () => {
  // Montefili makes a "Bruno di Rocca"; Bruno Rocca is its own producer.
  assert.equal(matchWine({ producer: 'Bruno Rocca' }, db)?.producer, 'Bruno Rocca');
});

test('second wines by their own name alone', () => {
  assert.equal(label(matchWine({ name: 'Les Forts de Latour' }, db)), 'bdx-chateau-latour-les-forts-de-latour');
  assert.match(matchWine({ name: 'La Croix de Beaucaillou' }, db).entry.producer, /Ducru-Beaucaillou/);
  assert.match(matchWine({ name: 'Carruades de Lafite' }, db).entry.producer, /Lafite/);
});

test('entryById: O(1) lookup by id', () => {
  const e = entryById(db, 'bdx-chateau-latour-les-forts-de-latour');
  assert.equal(e.wine, 'Les Forts de Latour');
  assert.equal(db.byId('bdx-domaine-de-l-a').producer, "Domaine de l'A");
  assert.equal(db.byId(e.id), e, 'the same object each time');
  assert.equal(entryById(db, 'no-such-id'), null);
  assert.equal(entryById(db, null), null);
  for (const i of [0, 1, 1000, db.n - 1]) assert.equal(db.byId(db.entry(i).id), db.entry(i));
});

test('a one-word alias or name shared with other producers does not win over a producer field that names someone else', () => {
  // "Grange" is an alias of Penfolds Grange, but "Domaine de la Grange des Pères" names a
  // different producer whose other word ("Pères") Penfolds doesn't account for.
  for (const producer of ['Domaine de la Grange des Pères', 'Grange des Pères', 'Domaine de la Grange des Peres']) {
    const m = matchWine({ producer }, db);
    assert.ok(!m || !m.entry, `${producer} → ${label(m)}`);
    assert.equal(m?.producer, 'Domaine de la Grange des Pères', `${producer} → ${label(m)}`);
    assert.ok(!m.candidates.some((e) => e.producer === 'Penfolds'), 'Penfolds is not in the pick list');
  }
  assert.equal(label(matchWine({ producer: 'Domaine de la Grange des Pères', name: 'Rouge', type: 'Red' }, db)), 'fra-domaine-de-la-grange-des-peres-rouge');
  // The same with a closed-up one-word producer name: "belair" is not Château de Bel-Air here.
  assert.equal(label(matchWine({ producer: 'Domaine du Comte Liger-Belair' }, db)), 'pick:Domaine du Comte Liger-Belair');
  // The alias and the name still work on their own.
  assert.equal(label(matchWine({ name: 'Grange' }, db)), 'anz-penfolds-grange');
  assert.equal(label(matchWine({ producer: 'Penfolds', name: 'Grange' }, db)), 'anz-penfolds-grange');
  assert.equal(matchWine({ producer: 'Château de Bel-Air' }, db).entry.producer, 'Château de Bel-Air');
});

// ---- The specific bottling: grape, AVA and vineyard (December 2026) ----

const candidateIds = (m) => (m && m.candidates ? m.candidates.map((e) => e.id) : []);

test('a label naming another grape is not a confident match ("Duckhorn Howell Mountain Merlot")', () => {
  // It was Duckhorn's Howell Mountain Cabernet Sauvignon at 0.92: the AVA fitted, the grape didn't.
  const m = matchWine({ producer: 'Duckhorn', name: 'Howell Mountain Merlot' }, db);
  assert.ok(!m.entry, label(m));
  assert.equal(m.producer, 'Duckhorn Vineyards');
  assert.ok(candidateIds(m).includes('npa-duckhorn-vineyards-estate-grown-merlot'), 'the Merlots are offered');
  // The grape that fits still matches.
  assert.equal(label(matchWine({ producer: 'Duckhorn', name: 'Howell Mountain Cabernet Sauvignon' }, db)), 'cal-duckhorn-howell-mountain-cabernet-sauvignon');
  // A grape named only by the entry's one grape counts too; blends never conflict.
  const caymus = matchWine({ producer: 'Caymus Vineyards', name: 'Napa Valley Merlot' }, db);
  assert.ok(!caymus.entry, label(caymus));
  assert.equal(label(matchWine({ producer: 'Duckhorn', name: 'The Discussion', varietal: 'Merlot' }, db)), 'npa-duckhorn-vineyards-the-discussion');
  // A back label listing the blend still fits a varietal wine among them.
  assert.equal(label(matchWine({ producer: 'Duckhorn', name: 'Howell Mountain Cabernet Sauvignon', varietal: 'Cabernet Sauvignon, Merlot' }, db)),
    'cal-duckhorn-howell-mountain-cabernet-sauvignon');
});

test('a specific AVA in the appellation field beats the producer\'s broader wine ("Duckhorn Merlot, Howell Mountain")', () => {
  // It was Duckhorn's Estate Grown Merlot (Napa Valley) at 0.97.
  const m = matchWine({ producer: 'Duckhorn Vineyards', name: 'Merlot', appellation: 'Howell Mountain' }, db);
  assert.ok(!m.entry, `no Howell Mountain Merlot in the table: not ${label(m)}`);
  // The AVA in the field fills the wine name: Howell Mountain Cabernet Sauvignon.
  assert.equal(label(matchWine({ producer: 'Duckhorn Vineyards', name: 'Cabernet Sauvignon', appellation: 'Howell Mountain' }, db)),
    'cal-duckhorn-howell-mountain-cabernet-sauvignon');
  assert.equal(label(matchWine({ producer: 'Silver Oak', name: 'Cabernet Sauvignon', appellation: 'Alexander Valley' }, db)),
    'cal-silver-oak-alexander-valley-cabernet-sauvignon');
  assert.equal(label(matchWine({ producer: 'Silver Oak', name: 'Cabernet Sauvignon', appellation: 'Napa Valley' }, db)),
    'cal-silver-oak-napa-valley-cabernet-sauvignon');
  // A broader appellation than the entry's is no evidence against it.
  assert.equal(label(matchWine({ producer: 'Duckhorn', name: 'Howell Mountain Cabernet Sauvignon', appellation: 'Napa Valley' }, db)),
    'cal-duckhorn-howell-mountain-cabernet-sauvignon');
});

test('a single vineyard: To Kalon vs the same producer\'s Napa Valley Cabernet', () => {
  assert.equal(label(matchWine({ producer: 'Alpha Omega', name: 'Beckstoffer To Kalon Vineyard Cabernet Sauvignon' }, db)),
    'cal-alpha-omega-beckstoffer-to-kalon-vineyard-cabernet-sauvignon');
  assert.equal(label(matchWine({ producer: 'Alpha Omega', name: 'Cabernet Sauvignon', appellation: 'Napa Valley' }, db)),
    'cal-alpha-omega-napa-valley-cabernet-sauvignon');
  // "To Kalon" without "Beckstoffer": not the Napa Valley wine; its own bottling comes first.
  const tk = matchWine({ producer: 'Alpha Omega', name: 'To Kalon Cabernet', vintage: 2019 }, db);
  assert.notEqual(label(tk), 'cal-alpha-omega-napa-valley-cabernet-sauvignon');
  assert.equal(tk.entry ? tk.entry.id : tk.candidates[0].id, 'cal-alpha-omega-beckstoffer-to-kalon-vineyard-cabernet-sauvignon');
  // A vineyard the producer has no entry for is not its Napa Valley Cabernet.
  const hyde = matchWine({ producer: 'Caymus', name: 'Hyde Vineyard Cabernet Sauvignon' }, db);
  assert.ok(!hyde.entry, label(hyde));
  assert.equal(hyde.producer, 'Caymus Vineyards');
  const crane = matchWine({ producer: 'Caymus', name: 'Dr. Crane Cabernet Sauvignon' }, db);
  assert.ok(!crane?.entry, label(crane));
});

test('"Cabernet" and "Cab" are shorthand for Cabernet Sauvignon', () => {
  assert.equal(label(matchWine({ producer: 'Silver Oak', name: 'Alexander Valley Cabernet' }, db)), 'cal-silver-oak-alexander-valley-cabernet-sauvignon');
  assert.equal(label(matchWine({ producer: 'Caymus', name: 'Cab', appellation: 'Napa Valley' }, db)), 'cal-caymus-napa-valley-cabernet-sauvignon');
  assert.equal(label(matchWine({ producer: 'Alpha Omega', name: 'Cabernet', appellation: 'Napa Valley' }, db)), 'cal-alpha-omega-napa-valley-cabernet-sauvignon');
  // …but not for Cabernet Franc, and "Cabernet" is no conflict with Cabernet Franc's name either.
  assert.notEqual(label(matchWine({ producer: 'Alpha Omega', name: 'Cabernet Franc' }, db)), 'cal-alpha-omega-napa-valley-cabernet-sauvignon');
});

test('threshold comparisons allow rounding error: a single near-miss producer word is "named" at any table size', () => {
  // 0.85 × idf / idf can come out a hair under PRODUCER_NAMED (0.85), so "Frnazia"
  // gave Franzia's pick list or nothing, depending on how many wines the table held.
  const base = { country: 'USA', region: 'California', type: 'red', tier: 'everyday', from: 0, to: 2, conf: 'high' };
  for (let n = 1; n <= 60; n++) {
    const entries = [{ ...base, id: 'franzia-red', producer: 'Franzia', wine: 'Chillable Red' }];
    for (let k = 0; k < n; k++) entries.push({ ...base, id: `filler-${k}`, producer: `Filler ${k} Winery`, wine: `Cuvee ${k}` });
    assert.equal(matchWine({ producer: 'Frnazia' }, buildIndex(entries))?.producer, 'Franzia', `${n} fillers`);
  }
});
