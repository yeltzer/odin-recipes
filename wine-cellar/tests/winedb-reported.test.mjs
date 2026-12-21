// Matching problems in js/winedb.js found while wiring the reference table into
// the app (reported to the winedb owners, not fixed here). Each test is marked
// `todo`: it runs, but its failure doesn't fail the suite. Remove `todo` once fixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseWineDb, matchWine, producerTokens } from '../js/winedb.js';

const db = parseWineDb(JSON.parse(readFileSync(new URL('../data/winedb/winedb.json', import.meta.url), 'utf8')));
const label = (m) => (!m ? null : m.entry ? m.entry.id : `pick:${m.producer}`);

test('"Domaine de l\'A" folds to the producer word alone and matches any "Domaine …"', { todo: 'winedb.js: a producer whose only distinctive word is a single letter or article' }, () => {
  // producerTokens("Domaine de l'A") is { core: ['domaine'] }: "Domaine Tempier", "Domaine X"… all score producer 1.0.
  assert.notDeepEqual(producerTokens("Domaine de l'A").core, ['domaine']);
  assert.notEqual(label(matchWine({ producer: 'Domaine Tempier', name: 'Bandol Rouge', type: 'Red' }, db)), 'bdx-domaine-de-l-a');
  assert.equal(matchWine({ producer: 'Domaine X', name: 'Rouge' }, db), null);
});

test('"Domaine Leflaive Puligny-Montrachet" offers Domaine A (Tasmania) as a pick list', { todo: 'winedb.js: same root cause, "Domaine A"' }, () => {
  const m = matchWine({ producer: 'Domaine Leflaive', name: 'Puligny-Montrachet', type: 'White' }, db);
  assert.ok(!m || !/Domaine A$/.test(m.producer || ''), label(m));
});

test('a cuvée word fuzzily matching another producer gives that producer\'s pick list', { todo: 'winedb.js: one-edit producer matches from wine-name words' }, () => {
  // "Francia" (Cascina Francia) ~ "Franzia"; "Morgon" (the cru) ~ "Morgan Winery".
  assert.equal(matchWine({ producer: 'Giacomo Conterno', name: 'Barolo Cascina Francia', type: 'Red' }, db)?.producer === 'Franzia', false);
  assert.equal(matchWine({ producer: 'Marcel Lapierre', name: 'Morgon', type: 'Red' }, db)?.producer === 'Morgan Winery', false);
});
