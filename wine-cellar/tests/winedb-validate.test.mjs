// Wine reference source validator (tools/winedb-validate.mjs).
// Run with: node --test wine-cellar/tests/*.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { checkEntry, appellationWineClashes, validateFiles } from '../tools/winedb-validate.mjs';
import { sourceFiles, DB_DIR } from '../tools/winedb-build.mjs';
import { join } from 'node:path';

const base = {
  id: 'x-test', producer: 'Vasse Felix', wine: 'Premier Cabernet Sauvignon', country: 'Australia',
  region: 'Margaret River', type: 'red', tier: 'premium', from: 4, to: 18, conf: 'high',
};
const errs = (over) => checkEntry({ ...base, ...over });
const items = (...es) => es.map((e, i) => ({ e: { ...base, ...e }, where: `t:${i + 1}` }));

describe('appellation field', () => {
  test('a place is fine', () => {
    assert.deepEqual(errs({ appellation: 'Margaret River' }), []);
    assert.deepEqual(errs({}), []);
  });

  test('a label name holding the producer is rejected', () => {
    assert.ok(errs({ appellation: 'Vasse Felix Cabernet Sauvignon' }).includes('appellation contains the producer name'));
    assert.ok(errs({ producer: "Jacob's Creek", wine: 'Classic Shiraz', appellation: "Jacob's Creek Shiraz" })
      .includes('appellation contains the producer name'));
  });

  test('an appellation named like its estate is fine', () => {
    assert.deepEqual(errs({ producer: 'Château-Grillet', wine: '', appellation: 'Château-Grillet', region: 'Rhône', country: 'France' }), []);
    assert.deepEqual(errs({ producer: 'Dominio de Valdepusa', wine: 'Emeritus', appellation: 'Dominio de Valdepusa DO' }), []);
  });

  test('a list in the appellation is rejected', () => {
    assert.ok(errs({ appellation: 'Coleraine;Te Mata Coleraine' }).includes('appellation holds a list'));
  });

  test('the wine name inside the appellation, with words of no other appellation, is flagged', () => {
    const bad = items(
      { producer: 'Cloudy Bay', wine: 'Te Koko', region: 'Marlborough', appellation: 'Cloudy Bay Te Koko Sauvignon Blanc' },
      { id: 'x-2', producer: 'Other', wine: 'Sauvignon Blanc', region: 'Marlborough' },
    );
    assert.deepEqual(appellationWineClashes(bad).map((it) => it.e.wine), ['Te Koko']);
  });

  test('a wine named after its place is fine', () => {
    const ok = items(
      { producer: 'Château Latour', wine: 'Pauillac', region: 'Bordeaux', appellation: 'Pauillac' },
      { producer: 'Domaine de la Pépière', wine: 'Clisson', region: 'Loire', appellation: 'Muscadet Sèvre et Maine Clisson' },
      { producer: 'Domaine Luneau', wine: '', region: 'Loire', appellation: 'Muscadet Sèvre et Maine' },
      { producer: 'Tenuta San Guido', wine: 'Sassicaia', region: 'Tuscany', appellation: 'Bolgheri Sassicaia DOC' },
      { producer: 'Ornellaia', wine: '', region: 'Tuscany', appellation: 'Bolgheri DOC Superiore' },
      { producer: 'Château Bonnet', wine: 'Rosé', region: 'Bordeaux', appellation: 'Bordeaux Rosé' },
    );
    assert.deepEqual(appellationWineClashes(ok), []);
  });
});

describe('Champagne tier', () => {
  const champ = { producer: 'Mercier', wine: 'Brut', country: 'France', region: 'Champagne', appellation: 'Champagne', type: 'sparkling', nv: true, from: 0, to: 3 };
  test('Champagne is never everyday', () => {
    assert.ok(errs({ ...champ, tier: 'everyday' }).includes('Champagne is never everyday'));
    assert.ok(errs({ ...champ, region: 'France', tier: 'everyday' }).includes('Champagne is never everyday'));
    assert.deepEqual(errs({ ...champ, tier: 'premium' }), []);
  });
  test('other sparkling wines can be everyday; still Champagne wines are not covered', () => {
    assert.deepEqual(errs({ ...champ, producer: 'Freixenet', region: 'Penedès', appellation: 'Cava', tier: 'everyday' }), []);
    assert.deepEqual(errs({ ...champ, type: 'red', appellation: 'Coteaux Champenois', tier: 'everyday' }), []);
  });
});

describe('real source files', () => {
  const has = existsSync(join(DB_DIR, 'src')) && sourceFiles().length > 0;
  test('pass every rule', { skip: !has && 'no source files' }, () => {
    const { errors, total } = validateFiles(sourceFiles());
    assert.equal(errors, 0);
    assert.ok(total > 1000);
  });
});
