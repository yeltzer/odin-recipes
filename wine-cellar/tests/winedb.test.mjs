// Wine reference table: build, load and matching.
// Run with: node --test wine-cellar/tests/*.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  buildIndex, parseWineDb, matchWine, windowFromEntry, loadWineDb, resetWineDb, fold, tokens, editDistance,
  vintageRegionForVq, MATCH_THRESHOLD, queryType, identityKey, entryLabel, VQ_KEYS,
} from '../js/winedb.js';
import { checkEntry, VQ } from '../tools/winedb-validate.mjs';
import { FIX } from './fixtures/winedb-fixture.mjs';
import { build, encode, serialize, dedupe, aliasClashes, synthEntries, sourceFiles } from '../tools/winedb-build.mjs';
import { hunt } from '../tools/winedb-falsepos.mjs';

// ---------- Fixture: realistic entries with tricky neighbours ----------

for (const e of FIX) assert.deepEqual(checkEntry(e), [], `fixture ${e.id} is valid`);

// Built through the real encoder and decoder, as the app would load it.
const DB = parseWineDb(serialize(encode(dedupe(FIX.map((e, i) => ({ e, where: `fix:${i + 1}` }))).entries, '2026-12-20')));
const m = (fields) => matchWine(fields, DB);
const label = (r) => (r && r.entry ? entryLabel(r.entry) : r && r.producerOnly ? `pick:${r.producer}` : null);
const expectMatch = (fields, want) => {
  const r = m(fields);
  assert.equal(label(r), want, `${JSON.stringify(fields)} → ${label(r)} (${r ? `${r.score} ${(r.reasons || []).join('; ')}` : 'null'})`);
  return r;
};

// ---------- Text helpers ----------

describe('folding and tokens', () => {
  test('accents, case, elision, abbreviations', () => {
    assert.equal(fold('Château d’Yquem'), 'chateau yquem');
    assert.equal(fold("L'Évangile"), 'evangile');
    assert.equal(fold('Weingut Müller-Catoir Großes Gewächs'), 'weingut muller catoir grosses gewachs');
    assert.equal(fold('  [yellow tail]  Shiraz! '), 'yellow tail shiraz');
    assert.equal(fold('Œil de Perdrix'), 'oeil de perdrix');
    assert.deepEqual(tokens('Ch. Margaux'), ['chateau', 'margaux']);
    assert.deepEqual(tokens('Dom. Leroy'), ['domaine', 'leroy']);
    assert.deepEqual(tokens('St Henri'), ['saint', 'henri']);
  });
  test('edit distance with transpositions', () => {
    assert.equal(editDistance('margaux', 'margaux'), 0);
    assert.equal(editDistance('margaus', 'margaux'), 1);
    assert.equal(editDistance('mragaux', 'margaux'), 1);
    assert.equal(editDistance('rotschild', 'rothschild'), 1);
    assert.equal(editDistance('abcdef', 'uvwxyz', 2), 3);
  });
  test('query types', () => {
    assert.equal(queryType('Rosé'), 'rose');
    assert.equal(queryType('Sparkling'), 'sparkling');
    assert.equal(queryType('Red'), 'red');
    assert.equal(queryType(''), null);
  });
});

// ---------- Matching ----------

describe('matchWine: clean input', () => {
  test('producer + wine', () => {
    expectMatch({ producer: 'Penfolds', name: 'Bin 389 Cabernet Shiraz', vintage: 2018, type: 'Red' }, 'Penfolds Bin 389 Cabernet Shiraz');
    expectMatch({ producer: 'Penfolds', name: 'Bin 407', type: 'Red' }, 'Penfolds Bin 407 Cabernet Sauvignon');
    expectMatch({ producer: 'Penfolds', name: 'Grange', vintage: 2010 }, 'Penfolds Grange');
    expectMatch({ producer: 'Penfolds', name: 'St. Henri' }, 'Penfolds St Henri Shiraz');
    expectMatch({ producer: 'Marqués de Riscal', name: 'Reserva', type: 'Red' }, 'Marqués de Riscal Reserva');
    expectMatch({ producer: 'Marques de Riscal', name: 'Gran Reserva', type: 'Red' }, 'Marqués de Riscal Gran Reserva');
    expectMatch({ producer: "Taylor's", name: 'Vintage Port', type: 'Fortified' }, "Taylor's Vintage Port");
    expectMatch({ producer: 'Taylors', name: '10 Year Old Tawny Port', type: 'Fortified' }, "Taylor's 10 Year Old Tawny");
  });
  test('grand vin and single-wine producers match on the producer alone', () => {
    expectMatch({ producer: 'Château Margaux', vintage: 2015, type: 'Red' }, 'Château Margaux');
    expectMatch({ producer: 'Opus One', vintage: 2016 }, 'Opus One');
    expectMatch({ producer: 'Opus One Winery', name: 'Napa Valley Red Wine' }, 'Opus One');
    expectMatch({ producer: 'Château Montrose', type: 'Red' }, 'Château Montrose');
    expectMatch({ producer: 'Petrus', appellation: 'Pomerol' }, 'Petrus');
    expectMatch({ producer: 'Château Pétrus' }, 'Petrus');
  });
  test('second wines beat the grand vin', () => {
    expectMatch({ producer: 'Château Montrose', name: 'La Dame de Montrose' }, 'Château Montrose La Dame de Montrose');
    expectMatch({ name: 'Pavillon Rouge du Chateau Margaux', vintage: 2016 }, 'Château Margaux Pavillon Rouge');
    expectMatch({ producer: 'Chateau Margaux', name: 'Pavillon Blanc', type: 'White' }, 'Château Margaux Pavillon Blanc');
    expectMatch({ producer: 'Château Palmer', name: 'Alter Ego', appellation: 'Margaux' }, 'Château Palmer Alter Ego');
  });
  test('Margaux the château vs the appellation', () => {
    expectMatch({ producer: 'Château Palmer', appellation: 'Margaux', type: 'Red' }, 'Château Palmer');
    expectMatch({ producer: 'Château Palmer', name: 'Margaux' }, 'Château Palmer');
    expectMatch({ producer: 'Chateau Rauzan-Segla', name: 'Margaux', vintage: 2010 }, 'Château Rauzan-Ségla');
    expectMatch({ name: 'Château Brane-Cantenac Margaux Grand Cru Classé' }, 'Château Brane-Cantenac');
    expectMatch({ producer: 'Ch. Margaux', name: 'Premier Grand Cru Classé' }, 'Château Margaux');
    assert.equal(m({ name: 'Margaux', type: 'Red' }), null);
    assert.equal(m({ producer: 'Château Giscours', name: 'Margaux' }), null);
    assert.equal(m({ producer: 'Margaux', type: 'Red' }), null, 'a bare appellation in the producer field is not Château Margaux');
  });
  test('DRC: cuvées, aliases and other producers of the same vineyard', () => {
    expectMatch({ producer: 'Domaine de la Romanée-Conti', name: 'La Tâche', vintage: 2012 }, 'Domaine de la Romanée-Conti La Tâche');
    expectMatch({ name: 'DRC La Tache 2005' }, 'Domaine de la Romanée-Conti La Tâche');
    expectMatch({ producer: 'Domaine de la Romanee-Conti', name: 'Romanee-Conti Grand Cru' }, 'Domaine de la Romanée-Conti Romanée-Conti');
    expectMatch({ producer: 'Domaine de la Romanée-Conti', name: 'Echezeaux' }, 'Domaine de la Romanée-Conti Échezeaux');
    expectMatch({ producer: 'Domaine Leroy', name: 'Richebourg Grand Cru' }, 'Domaine Leroy Richebourg');
    expectMatch({ producer: 'Anne Gros', name: 'Richebourg' }, 'Domaine Anne Gros Richebourg');
    const r = m({ producer: 'Domaine Leroy', name: 'La Tâche' });
    assert.ok(!r || !r.entry || !/Romanée-Conti/.test(r.entry.producer), 'La Tâche from another producer is not DRC');
    assert.equal(m({ name: 'Richebourg Grand Cru' }), null, 'a vineyard made by several producers needs the producer');
    const p = m({ producer: 'Domaine de la Romanée-Conti' });
    assert.ok(p.producerOnly, 'the producer alone is not the Romanée-Conti cuvée');
  });
  test('Champagne houses and prestige cuvées', () => {
    expectMatch({ producer: 'Moët & Chandon', name: 'Brut Impérial', type: 'Sparkling' }, 'Moët & Chandon Impérial');
    expectMatch({ producer: 'Moet et Chandon', name: 'Imperial', type: 'Sparkling' }, 'Moët & Chandon Impérial');
    expectMatch({ producer: 'Moët & Chandon', name: 'Rosé Impérial', type: 'Sparkling' }, 'Moët & Chandon Rosé Impérial');
    expectMatch({ name: 'Moet Chandon Imperial Rose', type: 'Rosé' }, 'Moët & Chandon Rosé Impérial');
    expectMatch({ producer: 'Moët & Chandon', name: 'Grand Vintage', vintage: 2015 }, 'Moët & Chandon Grand Vintage');
    expectMatch({ producer: 'Dom Pérignon', vintage: 2012, type: 'Sparkling' }, 'Dom Pérignon');
    expectMatch({ name: 'Moet & Chandon Dom Perignon Vintage 2012' }, 'Dom Pérignon');
    expectMatch({ producer: 'Dom Perignon', name: 'Rosé', vintage: 2008 }, 'Dom Pérignon Rosé');
    expectMatch({ producer: 'Veuve Clicquot', name: 'Yellow Label', type: 'Sparkling' }, 'Veuve Clicquot Ponsardin Brut Carte Jaune');
    expectMatch({ producer: 'Bollinger', name: 'Special Cuvee Brut' }, 'Bollinger Special Cuvée');
  });
  test('brands named by grape', () => {
    expectMatch({ producer: 'Yellow Tail', name: 'Shiraz', type: 'Red' }, 'Yellow Tail Shiraz');
    expectMatch({ producer: '[yellow tail]', name: 'Shiraz Cabernet' }, 'Yellow Tail Shiraz Cabernet');
    expectMatch({ producer: 'Yellow Tail', name: 'Cabernet Shiraz' }, 'Yellow Tail Shiraz Cabernet');
    expectMatch({ producer: 'Yellow Tail', varietal: 'Shiraz', type: 'Red' }, 'Yellow Tail Shiraz');
    expectMatch({ name: 'Yellowtail Merlot' }, 'Yellow Tail Merlot');
    expectMatch({ producer: 'Yellow Tail', name: 'Chardonnay', type: 'White' }, 'Yellow Tail Chardonnay');
    expectMatch({ producer: 'Barefoot', name: 'Pinot Grigio' }, 'Barefoot Pinot Grigio');
    expectMatch({ producer: 'Kendall Jackson', name: "Vintner's Reserve Chardonnay" }, "Kendall-Jackson Vintner's Reserve Chardonnay");
    expectMatch({ producer: 'Concha y Toro', name: 'Casillero del Diablo Cabernet Sauvignon' }, 'Concha y Toro Casillero del Diablo Cabernet Sauvignon');
    expectMatch({ producer: 'Caymus', name: 'Cabernet Sauvignon', region: 'Napa Valley' }, 'Caymus Vineyards Cabernet Sauvignon');
    expectMatch({ producer: 'Cloudy Bay', name: 'Sauvignon Blanc', vintage: 2023 }, 'Cloudy Bay Sauvignon Blanc');
  });
  test('famous wines by their own name', () => {
    expectMatch({ name: 'Sassicaia', vintage: 2016 }, 'Tenuta San Guido Sassicaia');
    expectMatch({ producer: 'Tenuta San Guido', name: 'Sassicaia Bolgheri' }, 'Tenuta San Guido Sassicaia');
    expectMatch({ name: 'Grange', vintage: 2008, type: 'Red' }, 'Penfolds Grange');
    expectMatch({ producer: 'Vega Sicilia', name: 'Unico', vintage: 2010 }, 'Vega Sicilia Único');
    expectMatch({ name: "Château d'Yquem Sauternes", vintage: 2001, type: 'Dessert' }, "Château d'Yquem");
  });
});

describe('matchWine: OCR noise and how people type', () => {
  test('dropped accents, a misread letter, an extra letter', () => {
    expectMatch({ producer: 'Penfo1ds', name: 'Bin 389' }, 'Penfolds Bin 389 Cabernet Shiraz');
    expectMatch({ producer: 'Chateau Montrse' }, 'Château Montrose');
    expectMatch({ producer: 'CHATEAU LAFITE ROTSCHILD', vintage: 1996 }, 'Château Lafite Rothschild');
    expectMatch({ name: 'CHATEAU MOUTON ROTHSCHlLD PAUILLAC' }, 'Château Mouton Rothschild');
    expectMatch({ producer: 'Chateau Haut Brion' }, 'Château Haut-Brion');
    expectMatch({ producer: 'Chateau Hautbrion' }, 'Château Haut-Brion');
    expectMatch({ producer: 'Domaine de la Romanee Contl', name: 'La Tache' }, 'Domaine de la Romanée-Conti La Tâche');
    expectMatch({ producer: 'Chateau Margaux', name: 'Pavilon Rouge' }, 'Château Margaux Pavillon Rouge');
    expectMatch({ producer: 'Moet & Chandon', name: 'Imperail' }, 'Moët & Chandon Impérial');
  });
  test('producer and wine merged in one field or swapped', () => {
    expectMatch({ name: 'Penfolds Bin 389 Cabernet Shiraz' }, 'Penfolds Bin 389 Cabernet Shiraz');
    expectMatch({ producer: 'Penfolds Bin 389 Cabernet Shiraz' }, 'Penfolds Bin 389 Cabernet Shiraz');
    expectMatch({ producer: 'Bin 389', name: 'Penfolds' }, 'Penfolds Bin 389 Cabernet Shiraz');
    expectMatch({ producer: 'La Dame de Montrose', name: 'Château Montrose' }, 'Château Montrose La Dame de Montrose');
  });
  test('label boilerplate, vintage, size and alcohol are ignored', () => {
    expectMatch({ producer: 'Château Montrose', name: 'Grand Vin Mis en bouteille au château Saint-Estèphe 750ml 2010 13.5% vol' }, 'Château Montrose');
    expectMatch({ producer: 'Château Margaux', name: 'Grand Vin de Bordeaux Appellation Margaux Contrôlée 75cl', vintage: 2009 }, 'Château Margaux');
    expectMatch({ name: 'Penfolds Grange 2010 Bin 95 South Australia 750 ml' }, 'Penfolds Grange');
    expectMatch({ producer: 'Yellow Tail', name: 'Shiraz 2022 Product of Australia 1.5L' }, 'Yellow Tail Shiraz');
  });
});

describe('matchWine: ambiguity, contradictions, false positives', () => {
  test('producer known, cuvée not: pick list, never Grange', () => {
    for (const fields of [{ producer: 'Penfolds' }, { producer: 'Penfolds', name: 'Thomas Hyland Chardonnay' }, { producer: 'Penfolds', name: 'Shiraz', vintage: 2019 }]) {
      const r = m(fields);
      assert.ok(r && r.producerOnly, `${JSON.stringify(fields)} → pick list, got ${label(r)}`);
      assert.equal(r.entry, undefined);
      assert.equal(r.producer, 'Penfolds');
      assert.equal(r.candidates.length, 6);
      assert.ok(r.score < MATCH_THRESHOLD);
    }
    const shiraz = m({ producer: 'Penfolds', name: 'Shiraz' });
    assert.match(shiraz.candidates[0].wine, /Shiraz/, 'Shiraz cuvées first');
    const mc = m({ producer: 'Moët & Chandon', type: 'Sparkling' });
    assert.ok(mc.producerOnly);
    assert.deepEqual(mc.candidates.map((e) => e.wine).sort(), ['Grand Vintage', 'Impérial', 'Rosé Impérial']);
  });
  test('a cuvée word of a sibling stops the grand vin', () => {
    const r = m({ producer: 'Chateau Margaux', name: 'Pavillon' });
    assert.ok(r.producerOnly, `got ${label(r)}`);
    assert.deepEqual(r.candidates.slice(0, 2).map((e) => e.wine).sort(), ['Pavillon Blanc', 'Pavillon Rouge']);
    // The colour settles it: a red Pavillon is Pavillon Rouge, a white one Pavillon Blanc.
    expectMatch({ producer: 'Chateau Margaux', name: 'Pavillon', type: 'Red' }, 'Château Margaux Pavillon Rouge');
    expectMatch({ producer: 'Chateau Margaux', name: 'Pavillon', type: 'White' }, 'Château Margaux Pavillon Blanc');
    const a = m({ producer: 'Château Palmer', name: 'Alter' });
    assert.ok(a.producerOnly || a.entry.wine === 'Alter Ego');
  });
  test('type contradictions are rejected', () => {
    // A red entry for a sparkling scan, and the other way round.
    const r = m({ producer: 'Penfolds', name: 'Grange', type: 'Sparkling' });
    assert.ok(!r || !r.entry, `got ${label(r)}`);
    const yt = m({ producer: 'Yellow Tail', name: 'Shiraz', type: 'Sparkling' });
    assert.ok(!yt || (!yt.entry && yt.candidates.every((e) => e.type !== 'red')), `got ${label(yt)}`);
    assert.equal(label(m({ producer: 'Château Margaux', type: 'White' })), 'pick:Château Margaux');
    assert.deepEqual(m({ producer: 'Château Margaux', type: 'White' }).candidates.map((e) => e.wine), ['Pavillon Blanc']);
    assert.ok(!m({ producer: 'Moët & Chandon', name: 'Impérial', type: 'Fortified' })?.entry);
    // Red is also the label reader's fallback: it costs a little, it doesn't reject.
    const red = expectMatch({ producer: 'Dom Pérignon', vintage: 2010, type: 'Red' }, 'Dom Pérignon');
    assert.ok(red.score < expectMatch({ producer: 'Dom Pérignon', vintage: 2010, type: 'Sparkling' }, 'Dom Pérignon').score);
    // White for a white, Rosé for rosé fizz.
    expectMatch({ producer: 'Yellow Tail', name: 'Chardonnay', type: 'White' }, 'Yellow Tail Chardonnay');
  });
  test('country contradictions cost', () => {
    const ok = m({ producer: 'Penfolds', name: 'Bin 389', country: 'Australia' });
    const bad = m({ producer: 'Penfolds', name: 'Bin 389', country: 'France' });
    assert.ok(bad.score < ok.score - 0.15);
    assert.ok(bad.reasons.some((x) => /country/.test(x)));
  });
  test('generic wines match nothing', () => {
    for (const fields of [
      { name: 'Bordeaux Supérieur', type: 'Red' },
      { name: 'Napa Valley Cabernet Sauvignon', type: 'Red' },
      { name: 'Cabernet Sauvignon', region: 'Napa Valley', country: 'USA' },
      { varietal: 'Shiraz', region: 'Barossa Valley' },
      { name: 'Côtes du Rhône', type: 'Red' },
      { name: 'Rioja Reserva', type: 'Red' },
      { name: 'Champagne Brut', type: 'Sparkling' },
      { name: 'Grand Vin de Bordeaux' },
      { name: 'Pauillac', appellation: 'Pauillac' },
      { name: 'Rosé', type: 'Rosé' },
      { producer: 'Domaine Dupont', name: 'Bourgogne Pinot Noir' },
      { name: 'Grand Cru Classé Saint-Estèphe' },
      { name: 'Vintage Port', type: 'Fortified' },
      { name: 'Sauvignon Blanc Marlborough' },
      {},
      { producer: '', name: '' },
    ]) {
      const r = m(fields);
      assert.equal(r, null, `${JSON.stringify(fields)} should not match, got ${label(r)} ${r ? r.score : ''}`);
    }
  });
  test('scores are in 0..1 and come with reasons', () => {
    const r = m({ producer: 'Penfolds', name: 'Bin 389', type: 'Red' });
    assert.ok(r.score >= MATCH_THRESHOLD && r.score <= 1);
    assert.ok(r.reasons.length > 0);
    assert.ok(Array.isArray(r.alternatives));
  });
});

// ---------- Windows ----------

describe('windowFromEntry', () => {
  const TODAY = new Date(2026, 11, 20);
  const bin389 = DB.entries.find((e) => e.wine === 'Bin 389 Cabernet Shiraz');
  const imperial = DB.entries.find((e) => e.wine === 'Impérial');
  const grange = DB.entries.find((e) => e.wine === 'Grange');
  test('vintage wine: years after the vintage, with the peak', () => {
    const w = windowFromEntry(bin389, 2018, TODAY);
    assert.equal(w.from, 2023);
    assert.equal(w.to, 2038);
    assert.deepEqual(w.peak, [2026, 2033]);
    assert.equal(w.nv, false);
    assert.equal(w.vintageKnown, true);
    assert.equal(w.rough, false);
    assert.equal(w.refId, bin389.id);
    assert.deepEqual(w.offsets, { from: 5, to: 20, peak: [8, 15] });
    assert.equal(windowFromEntry(bin389, '2018', TODAY).from, 2023);
  });
  test('non-vintage wine: years after purchase', () => {
    const w = windowFromEntry(imperial, '', TODAY);
    assert.equal(w.nv, true);
    assert.equal(w.from, 2026);
    assert.equal(w.to, 2029);
    assert.equal(w.vintageRegion, null, 'no vintage adjustment without a vintage');
    assert.equal(windowFromEntry(imperial, 'NV', TODAY, { acquired: 2024 }).to, 2027);
  });
  test('vintage wine with no vintage: starts at purchase, keeps the span, rough', () => {
    const w = windowFromEntry(grange, null, TODAY);
    assert.equal(w.from, 2026);
    assert.equal(w.to, 2056);
    assert.deepEqual(w.peak, [2031, 2046]);
    assert.equal(w.rough, true);
    assert.equal(w.vintageKnown, false);
  });
  test('vq passes through, mapped to the windows.js region key', () => {
    assert.equal(windowFromEntry(grange, 2010, TODAY).vq, 'barossa');
    assert.equal(windowFromEntry(grange, 2010, TODAY).vintageRegion, 'south_australia');
    assert.equal(vintageRegionForVq('rioja'), 'rioja_ribera');
    assert.equal(vintageRegionForVq('ribera'), 'rioja_ribera');
    assert.equal(vintageRegionForVq('bordeaux_red'), 'bordeaux_red');
    assert.equal(vintageRegionForVq(undefined), null);
    assert.deepEqual(VQ_KEYS, VQ, 'vq keys agree with the validator');
  });
  test('low confidence is rough', () => {
    assert.equal(windowFromEntry({ ...bin389, conf: 'low' }, 2018, TODAY).rough, true);
  });
});

// ---------- Build ----------

describe('build script', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'winedb-'));
  const src = join(tmp, 'src');
  mkdirSync(src);
  const line = (o) => JSON.stringify(o);
  const a = { id: 'fr-a-chateau-montrose', producer: 'Château Montrose', wine: '', aliases: ['Montrose', 'Margaux'], country: 'France', region: 'Bordeaux', appellation: 'Saint-Estèphe', type: 'red', tier: 'icon', from: 12, to: 45, conf: 'medium' };
  const b = { ...a, id: 'fr-b-montrose', producer: 'Chateau Montrose', aliases: undefined, conf: 'high' }; // same wine, higher confidence
  const c = { id: 'au-yellow-tail-shiraz', producer: 'Yellow Tail', wine: 'Shiraz', aliases: ['[yellow tail] Shiraz', 'Yellowtail Shiraz Red'], country: 'Australia', region: 'South Eastern Australia', type: 'red', tier: 'everyday', from: 0, to: 2, conf: 'high' };
  const d = { ...c, wine: 'Shiraz', type: 'rose', id: 'au-yellow-tail-shiraz' }; // same id, different wine (type)
  const bad = { id: 'Bad Id', producer: 'X' };
  writeFileSync(join(src, '00-example.jsonl'), `${line(c)}\n`);
  writeFileSync(join(src, '01-fr.jsonl'), `${line(a)}\n\n${line(bad)}\nnot json\n`);
  writeFileSync(join(src, '02-au.jsonl'), `${line(c)}\n${line(b)}\n${line(d)}\n`);
  const res = build({ srcDir: src, outDir: tmp, built: '2026-12-20' });

  test('skips the example file when there are real ones', () => {
    assert.deepEqual(sourceFiles(src).map((f) => f.split('/').pop()), ['01-fr.jsonl', '02-au.jsonl']);
    const only = join(tmp, 'only');
    mkdirSync(only);
    writeFileSync(join(only, '00-example.jsonl'), `${line(c)}\n`);
    assert.deepEqual(sourceFiles(only).map((f) => f.split('/').pop()), ['00-example.jsonl']);
  });
  test('reports invalid entries and skips them', () => {
    assert.equal(res.invalid.length, 2);
    assert.ok(res.invalid.some((x) => x.where === '01-fr.jsonl:3'));
    assert.ok(res.invalid.some((x) => x.errors[0] === 'invalid JSON'));
  });
  test('drops duplicates across files, keeping the higher confidence, and reports them', () => {
    assert.equal(res.entries.length, 3);
    assert.equal(res.drops.length, 1);
    assert.match(res.drops[0], /01-fr\.jsonl:1 fr-a-chateau-montrose \(medium\) duplicates 02-au\.jsonl:2 fr-b-montrose \(high\)/);
    const montrose = res.entries.find((e) => /Montrose/.test(e.producer));
    assert.equal(montrose.id, 'fr-b-montrose');
    assert.deepEqual(montrose.aliases, undefined, 'the dropped entry\'s aliases were useless here');
    assert.equal(identityKey(a), identityKey(b));
  });
  test('renames a reused id and drops aliases that add nothing', () => {
    assert.equal(res.idRenames.length, 1);
    assert.ok(res.entries.some((e) => e.id === 'au-yellow-tail-shiraz-2' && e.type === 'rose'));
    const yt = res.entries.find((e) => e.id === 'au-yellow-tail-shiraz');
    assert.deepEqual(yt.aliases, ['Yellowtail Shiraz Red']);
    assert.ok(res.aliasDrops.some((x) => /"\[yellow tail\] Shiraz" dropped \(repeats producer and wine\)/.test(x)));
  });
  test('round trip: the written file decodes to the same entries', () => {
    const text = readFileSync(join(tmp, 'winedb.json'), 'utf8');
    const db = parseWineDb(text);
    assert.deepEqual(db.entries, res.entries);
    assert.match(readFileSync(join(tmp, 'STATS.md'), 'utf8'), /\*\*3\*\* wines/);
    assert.equal(label(matchWine({ producer: 'Château Montrose', vintage: 2010 }, db)), 'Chateau Montrose');
  });
  test('round trip of the whole fixture, every field', () => {
    const items = FIX.map((e, i) => ({ e, where: `f:${i}` }));
    const { entries } = dedupe(items);
    const back = parseWineDb(JSON.parse(serialize(encode(entries)))).entries;
    assert.deepEqual(back, entries);
    // Entries whose id isn't prefix + slug are stored verbatim.
    const odd = [{ ...FIX[0], id: 'zz-custom' }];
    assert.equal(parseWineDb(serialize(encode(odd))).entries[0].id, 'zz-custom');
  });
  test('rejects a file in another format', () => {
    assert.throws(() => parseWineDb({ rows: [] }), /Unrecognised/);
  });
  test.after?.(() => rmSync(tmp, { recursive: true, force: true }));
});

describe('identity rule (build de-duplication)', () => {
  const W = (producer, wine, more = {}) => ({
    id: `zz-${tokens(`${producer} ${wine}`).join('-')}`, producer, wine, country: 'USA', region: 'Napa Valley',
    appellation: 'Oakville', type: 'red', grapes: ['Cabernet Sauvignon'], tier: 'fine', from: 3, to: 15, conf: 'medium', ...more,
  });
  const same = (a, b) => identityKey(a) === identityKey(b);
  test('a distinguishing word keeps two wines apart, house words included', () => {
    for (const [p, a, b] of [
      ['Kleine Zalze', 'Vineyard Selection Chenin Blanc', 'Cellar Selection Chenin Blanc'],
      ['Tamber Bey Vineyards', 'Oakville Estate Cabernet Sauvignon', 'Oakville Cabernet Sauvignon'],
      ['Merryvale Vineyards', 'St. Helena Estate Cabernet Sauvignon', 'St. Helena Cabernet Sauvignon'],
      ['William Fèvre', 'Chablis Domaine', 'Chablis'],
      ['Merryvale Vineyards', 'Reserve Cabernet Sauvignon', 'Cabernet Sauvignon'],
      ['Duckhorn Vineyards', 'Howell Mountain Merlot', 'Merlot'],
      ['Duckhorn Vineyards', 'Three Palms Vineyard Merlot', 'Merlot'],
      ['Château Rauzan-Ségla', 'Ségla', ''], // a second wine named from the producer's name
    ]) assert.ok(!same(W(p, a), W(p, b)), `${p}: "${a}" vs "${b}"`);
    // Family words name another business: the négociant arm is not the domaine.
    assert.ok(!same(W('Domaine Dujac', 'Chambolle-Musigny'), W('Dujac Fils & Père', 'Chambolle-Musigny')));
  });
  test('the same wine spelled differently is still one wine', () => {
    for (const [a, b] of [
      [W('Domaine Dujac', 'Morey-Saint-Denis'), W('Dujac', 'Morey Saint Denis')],
      [W('Château Montrose', ''), W('Chateau Montrose', '')],
      [W('Bouchard Père & Fils', 'Le Corton Grand Cru'), W('Bouchard Pere et Fils', 'Corton Grand Cru')],
      [W('Château Latour', 'Le Pauillac de Château Latour'), W('Chateau Latour', 'Pauillac de Latour')],
      [W('Duckhorn Vineyards', 'Merlot'), W('Duckhorn', 'Merlot')],
    ]) assert.ok(same(a, b), `${a.producer} ${a.wine} vs ${b.producer} ${b.wine}`);
    // …but not in another appellation or type.
    assert.ok(!same(W('Duckhorn', 'Merlot'), W('Duckhorn', 'Merlot', { appellation: 'Howell Mountain' })));
    assert.ok(!same(W('Duckhorn', 'Merlot'), W('Duckhorn', 'Merlot', { type: 'rose' })));
  });
  test('dedupe keeps distinct wines and drops a respelling', () => {
    const items = [
      W('Kleine Zalze', 'Cellar Selection Chenin Blanc', { type: 'white' }),
      W('Kleine Zalze', 'Vineyard Selection Chenin Blanc', { type: 'white' }),
      W('Kleine Zalze Wines', 'Cellar Selection Chenin Blanc', { type: 'white', id: 'zz-dup' }),
    ].map((e, i) => ({ e, where: `t:${i + 1}` }));
    const res = dedupe(items);
    assert.equal(res.entries.length, 2);
    assert.equal(res.drops.length, 1);
    assert.match(res.drops[0], /zz-dup/);
  });
  test('an alias that is another entry\'s name is reported', () => {
    const items = [
      W('Robert Keenan Winery', 'Cabernet Sauvignon', { appellation: 'Spring Mountain District' }),
      W('Robert Keenan Winery', 'Spring Mountain District Cabernet Sauvignon', { appellation: 'Spring Mountain District', aliases: ['Keenan Cabernet Sauvignon'] }),
      W('Can Blau', '', { appellation: 'Montsant DO' }),
      W('Can Blau', 'Blau', { appellation: 'Montsant DO', aliases: ['Can Blau Blau'] }),
    ].map((e, i) => ({ e, where: `t:${i + 1}` }));
    const clashes = aliasClashes(items);
    assert.equal(clashes.length, 1, clashes.join('\n'));
    assert.match(clashes[0], /t:2 .*"Keenan Cabernet Sauvignon" is the name of t:1/);
  });
  test('two near-identical wines: each label finds its own, a bare name gives a pick list', () => {
    const entries = [
      W('Tamber Bey Vineyards', 'Oakville Estate Cabernet Sauvignon'),
      W('Tamber Bey Vineyards', 'Oakville Cabernet Sauvignon'),
      W('Kleine Zalze', 'Vineyard Selection Chenin Blanc', { type: 'white', region: 'Stellenbosch', country: 'South Africa', appellation: undefined }),
      W('Kleine Zalze', 'Cellar Selection Chenin Blanc', { type: 'white', region: 'Stellenbosch', country: 'South Africa', appellation: undefined }),
      W('Domaine Dujac', 'Chambolle-Musigny', { region: 'Burgundy', country: 'France', appellation: 'Chambolle-Musigny' }),
      W('Dujac Fils & Père', 'Chambolle-Musigny', { region: 'Burgundy', country: 'France', appellation: 'Chambolle-Musigny' }),
    ];
    const db = parseWineDb(serialize(encode(dedupe(entries.map((e, i) => ({ e, where: `t:${i + 1}` }))).entries)));
    assert.equal(db.n, 6);
    const id = (f) => { const r = matchWine(f, db); return r?.entry ? r.entry.id : r?.producerOnly ? `pick:${r.candidates.slice(0, 2).map((c) => c.id).join(',')}` : null; };
    assert.equal(id({ producer: 'Tamber Bey', name: 'Oakville Estate Cabernet Sauvignon', vintage: 2019 }), entries[0].id);
    assert.equal(id({ producer: 'Kleine Zalze', name: 'Vineyard Selection Chenin Blanc' }), entries[2].id);
    assert.equal(id({ producer: 'Kleine Zalze', name: 'Cellar Selection Chenin Blanc' }), entries[3].id);
    assert.equal(id({ producer: 'Domaine Dujac', name: 'Chambolle-Musigny' }), entries[4].id);
    assert.equal(id({ producer: 'Dujac Fils & Père', name: 'Chambolle-Musigny' }), entries[5].id);
    // The shorter name could be the longer one with a word unread: let the person pick.
    const r = matchWine({ producer: 'Tamber Bey', name: 'Oakville Cabernet Sauvignon', vintage: 2019 }, db);
    assert.ok(r?.producerOnly && r.candidates.slice(0, 2).some((c) => c.id === entries[1].id), id({ producer: 'Tamber Bey', name: 'Oakville Cabernet Sauvignon' }));
  });
});

describe('loadWineDb', () => {
  test('fetches once, lazily, relative to the module; retries after a failure', async () => {
    resetWineDb();
    const body = JSON.parse(serialize(encode(FIX.slice(0, 5))));
    let calls = 0;
    let fail = true;
    const fakeFetch = async (url) => {
      calls++;
      assert.match(String(url), /\/data\/winedb\/winedb\.json$/);
      if (fail) return { ok: false, status: 503 };
      return { ok: true, json: async () => body };
    };
    await assert.rejects(loadWineDb({ fetch: fakeFetch }), /503/);
    fail = false;
    const [x, y] = await Promise.all([loadWineDb({ fetch: fakeFetch }), loadWineDb({ fetch: fakeFetch })]);
    assert.equal(x, y);
    assert.equal(x.n, 5);
    assert.equal(calls, 2);
    await loadWineDb({ fetch: fakeFetch });
    assert.equal(calls, 2);
    resetWineDb();
  });
});

// ---------- Performance ----------

describe('performance with 20,000 entries', () => {
  const entries = synthEntries(20000);
  const text = serialize(encode(entries, '2026-01-01'));
  test('size within budget', () => {
    assert.ok(Buffer.byteLength(text) < 1.5 * 1024 * 1024, `raw ${Buffer.byteLength(text)}`);
  });
  test('parse + index, then matchWine well under 5 ms per query', () => {
    const t0 = performance.now();
    const db = parseWineDb(text);
    const loadMs = performance.now() - t0;
    // Generous bound: CI machines are slow and shared; the benchmark (tools/winedb-build.mjs --bench) reports the real figure.
    assert.ok(loadMs < 1500, `load ${loadMs.toFixed(0)} ms`);
    // Mix of exact, noisy, merged, producer-only and unknown queries.
    const qs = [];
    for (let k = 0; k < 300; k++) {
      const e = entries[(k * 7919) % entries.length];
      qs.push(
        [{ producer: e.producer, name: e.wine, vintage: 2015, type: e.type },
          { name: `${e.producer} ${e.wine} 2015 750ml` },
          { producer: e.producer.replace(/[aeiou](?=[a-z]{3})/, 'x') },
          { name: 'Napa Valley Cabernet Sauvignon Reserve' }][k % 4],
      );
    }
    let found = 0;
    const t1 = performance.now();
    for (const q of qs) {
      const r = matchWine(q, db);
      if (r && r.entry) found++;
    }
    const per = (performance.now() - t1) / qs.length;
    assert.ok(per < 5, `matchWine ${per.toFixed(2)} ms per query`);
    // Exact queries find their own entry (or an indistinguishable twin).
    let exact = 0;
    for (let k = 0; k < 200; k++) {
      const e = entries[(k * 104729) % entries.length];
      const r = matchWine({ producer: e.producer, name: e.wine, type: e.type }, db);
      if (r && r.entry && fold(r.entry.producer) === fold(e.producer) && fold(r.entry.wine) === fold(e.wine)) exact++;
    }
    assert.ok(exact >= 190, `exact self-matches ${exact}/200`);
    assert.ok(found > 0);
  });
});

// ---------- Real data (data/winedb/src), when there is some ----------

describe('real reference data', () => {
  const real = build({ write: false });
  const has = real.entries.length > 0 && !real.files.every((f) => /00-example/.test(f));
  const db = has ? parseWineDb(serialize(real.obj)) : null;
  const find = (producer, wine = '') => real.entries.find((e) => fold(e.producer) === fold(producer) && fold(e.wine) === fold(wine));
  const T = { red: 'Red', white: 'White', rose: 'Rosé', sparkling: 'Sparkling', dessert: 'Dessert', fortified: 'Fortified', orange: 'Orange' };

  test('source files are valid and the built file is within budget', { skip: !has && 'no source files yet' }, () => {
    assert.equal(real.invalid.length, 0, real.invalid.slice(0, 5).map((x) => `${x.where}: ${x.errors.join('; ')}`).join('\n'));
    const perEntry = real.size.raw / real.entries.length;
    assert.ok(perEntry < 80, `${perEntry.toFixed(0)} bytes per wine`);
  });

  test('every wine finds itself (or a pick list holding it), none finds another', { skip: !has && 'no source files yet' }, () => {
    const step = Math.max(1, Math.floor(real.entries.length / 2000)); // a sample of at most ~2,000
    let ok = 0; let pick = 0; let n = 0;
    const wrong = [];
    for (let k = 0; k < real.entries.length; k += step) {
      const e = real.entries[k];
      n++;
      const r = matchWine({ producer: e.producer, name: e.wine, type: T[e.type], vintage: e.nv ? '' : 2015 }, db);
      if (r && r.entry && r.entry.id === e.id) ok++;
      else if (r && r.producerOnly && r.candidates.some((c) => c.id === e.id)) pick++;
      else wrong.push(`${entryLabel(e)} → ${label(r)}`);
    }
    assert.ok(wrong.length <= Math.ceil(n * 0.005), `${wrong.length} of ${n} wrong:\n${wrong.slice(0, 10).join('\n')}`);
    assert.ok(ok / n >= 0.95, `exact ${ok}/${n}, pick list ${pick}`);
  });

  test('false-positive hunt: other producers\' names, producer + random appellation, generic labels', { skip: !has && 'no source files yet' }, () => {
    // tools/winedb-falsepos.mjs on every 4th producer (run the tool for all of them and the details).
    const res = hunt({ entries: real.entries, db, step: 4, self: false });
    const t = res.total;
    const show = res.wrong.filter((w) => !w.startsWith('second')).slice(0, 10).join('\n');
    assert.ok(t.wrongEntry / t.n < 0.002, `confident wrong ${t.wrongEntry}/${t.n}\n${show}`);
    assert.ok(t.wrongPick / t.n < 0.01, `wrong pick lists ${t.wrongPick}/${t.n}\n${show}`);
    const s = res.second;
    assert.ok(s.exact / s.n >= 0.75 && s.wrong <= Math.ceil(s.n * 0.03), `second wines by name: exact ${s.exact}/${s.n}, another wine ${s.wrong}`);
  });

  test('neighbours in the Bordeaux shard', { skip: !has && 'no source files yet' }, () => {
    const check = (fields, producer, wine = '') => {
      if (!find(producer, wine)) return; // not in the data (yet)
      const r = matchWine(fields, db);
      assert.equal(r && r.entry && entryLabel(r.entry), entryLabel(find(producer, wine)), `${JSON.stringify(fields)} → ${label(r)}`);
    };
    check({ name: 'Pavillon Rouge du Chateau Margaux', vintage: 2015 }, 'Château Margaux', 'Pavillon Rouge');
    check({ producer: 'Chateau Margaux', vintage: 2015, appellation: 'Margaux', type: 'Red' }, 'Château Margaux');
    check({ producer: 'Château Montrose', name: 'La Dame de Montrose' }, 'Château Montrose', 'La Dame de Montrose');
    check({ producer: 'Chateau Montrose', vintage: 2010 }, 'Château Montrose');
    check({ producer: 'Chateau Pavie' }, 'Château Pavie');
    check({ producer: 'Chateau Pavie Macquin' }, 'Château Pavie Macquin');
    check({ producer: 'Chateau Pavie Decesse' }, 'Château Pavie Decesse');
    check({ producer: 'Chateau Canon' }, 'Château Canon');
    check({ producer: 'Chateau Canon-la-Gaffeliere' }, 'Château Canon-la-Gaffelière');
    check({ producer: 'Chateau La Gaffeliere' }, 'Château La Gaffelière');
    check({ producer: 'Chateau Figeac' }, 'Château Figeac');
    check({ producer: 'Chateau La Tour Figeac' }, 'Château La Tour Figeac');
    check({ producer: 'Chateau Grand Corbin' }, 'Château Grand Corbin');
    check({ producer: 'Chateau Corbin' }, 'Château Corbin');
    check({ producer: 'Chateau Beausejour' }, 'Château Beauséjour');
    check({ producer: 'Chateau Beau-Sejour Becot' }, 'Château Beau-Séjour Bécot');
    check({ producer: 'Chateau Haut-Brion', type: 'White' }, 'Château Haut-Brion', 'Blanc');
    check({ name: 'Les Forts de Latour' }, 'Château Latour', 'Les Forts de Latour');
    check({ name: 'Carruades de Lafite' }, 'Château Lafite Rothschild', 'Carruades de Lafite');
    // Two estates whose names fold the same: the appellation decides.
    check({ producer: 'Chateau Seguin', appellation: 'Pessac-Leognan' }, 'Château Seguin');
    check({ producer: 'Chateau de Seguin', appellation: 'Bordeaux Superieur' }, 'Château de Seguin');
    for (const name of ['Bordeaux Supérieur', 'Saint-Émilion Grand Cru', 'Pauillac', 'Margaux', 'Premier Grand Cru Classé', 'Haut-Médoc Cru Bourgeois', 'Grand Vin de Bordeaux']) {
      const r = matchWine({ name, type: 'Red' }, db);
      assert.ok(!r || !r.entry, `${name} → ${label(r)}`);
    }
  });
});
