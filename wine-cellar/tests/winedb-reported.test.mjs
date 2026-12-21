// Matching problems in js/winedb.js found while wiring the reference table into
// the app, now fixed: kept as regression tests on the real built table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWineDb, matchWine, producerTokens, entryById } from '../js/winedb.js';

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
