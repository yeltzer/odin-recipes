// Reference-table windows (js/windows.js) and their storage (js/sanitize.js).
import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  referenceWindow, referenceFields, referenceWindowOf, setReferenceResolver, activeWindowSource,
  referenceWouldApply, effectiveWindow, windowProvenance, estimateWindow, VINTAGE_QUALITY, readiness, REF_FIELDS,
} from '../js/windows.js';
import { windowFromEntry, parseWineDb, matchWine } from '../js/winedb.js';
import { sanitizeWine, sanitizeBackup } from '../js/sanitize.js';

const TODAY = new Date(2026, 11, 21);
const GRANGE = {
  id: 'anz-penfolds-grange', producer: 'Penfolds', wine: 'Grange', country: 'Australia', region: 'South Australia',
  type: 'red', tier: 'icon', from: 10, to: 40, peak: [15, 30], vq: 'barossa', conf: 'high',
};
const BDX = {
  id: 'bdx-chateau-test', producer: 'Château Test', wine: '', country: 'France', region: 'Bordeaux',
  type: 'red', tier: 'fine', from: 8, to: 30, vq: 'bordeaux_red', conf: 'medium',
};
const PLAIN = { id: 'x-plain-white', producer: 'Plain', wine: 'White', country: 'France', region: 'Bordeaux', type: 'white', tier: 'premium', from: 1, to: 6, conf: 'low' };
const NV = { id: 'spk-house-brut', producer: 'House', wine: 'Brut', country: 'France', region: 'Champagne', type: 'sparkling', tier: 'premium', nv: true, from: 0, to: 4, conf: 'high' };
const ENTRIES = [GRANGE, BDX, PLAIN, NV];
const byId = (id) => ENTRIES.find((e) => e.id === id) || null;

afterEach(() => setReferenceResolver(null));

describe('referenceWindow: the vintage-quality adjustment', () => {
  test('a strong South Australian year (Grange 2010) opens later and lasts longer', () => {
    assert.equal(VINTAGE_QUALITY.south_australia[2010], 5);
    const ew = windowFromEntry(GRANGE, 2010, TODAY);
    assert.equal(ew.vintageRegion, 'south_australia');
    const r = referenceWindow(ew, {});
    // Same rule as the style estimate: from + max(1, 15%), span × 1.25.
    assert.equal(r.from, 2010 + 10 + 2);
    assert.equal(r.to, 2022 + Math.round(30 * 1.25));
    assert.equal(r.vintageQuality.rating, 5);
    assert.match(r.vintageNote, /Adjusted for a strong 2010 South Australian vintage\./);
    assert.ok(r.peak > r.from && r.peak < r.to);
  });
  test('a weak Bordeaux year (2013) is ready sooner and fades sooner', () => {
    assert.equal(VINTAGE_QUALITY.bordeaux_red[2013], 1);
    const r = referenceWindow(windowFromEntry(BDX, 2013, TODAY), {});
    assert.equal(r.from, 2013 + Math.round(8 * 0.7));
    assert.equal(r.to, r.from + Math.round(22 * 0.7));
    assert.match(r.vintageNote, /a poor 2013 Bordeaux vintage/);
  });
  test('the same adjustment as the rules for the same region and year', () => {
    // A rules estimate for Bordeaux 2016 (rated 5) moves its offsets exactly like a reference entry would.
    const r = referenceWindow(windowFromEntry({ ...BDX, from: 5, to: 20 }, 2016, TODAY), {});
    const est = estimateWindow({ producer: 'X', type: 'Red', region: 'Bordeaux', appellation: 'Pauillac', varietal: 'Cabernet Sauvignon', vintage: 2016 }, TODAY);
    assert.equal(est.vintageQuality.rating, 5);
    assert.equal(r.vintageQuality.rating, 5);
    assert.equal(r.from - 2016, 5 + 1);
    assert.equal(r.to - r.from, Math.round(15 * 1.25));
  });
  test('average and good years, entries without vq, and NV wines are unchanged', () => {
    const avg = referenceWindow(windowFromEntry(GRANGE, 2018, TODAY), {}); // rated 4
    assert.deepEqual([avg.from, avg.to, avg.vintageNote], [2028, 2058, '']);
    const plain = referenceWindow(windowFromEntry(PLAIN, 2016, TODAY), {});
    assert.deepEqual([plain.from, plain.to, plain.vintageQuality], [2017, 2022, null]);
    const nv = referenceWindow(windowFromEntry(NV, '', TODAY, { acquired: 2025 }), {}, true);
    assert.deepEqual([nv.from, nv.to, nv.vintageQuality, nv.rough], [2025, 2029, null, false]);
  });
  test('magnums last longer; an unknown vintage starts at purchase and is rough', () => {
    const mag = referenceWindow(windowFromEntry(GRANGE, 2018, TODAY), { sizeMl: 1500 });
    assert.equal(mag.to, 2018 + 48);
    const unknown = referenceWindow(windowFromEntry(GRANGE, '', TODAY, { acquired: 2024 }), {});
    assert.equal(unknown.from, 2024);
    assert.equal(unknown.to, 2024 + 30);
    assert.equal(unknown.rough, true);
    assert.match(unknown.note, /vintage unknown/);
  });
});

describe('stored reference fields and the cache', () => {
  test('referenceFields stores id, confidence and the window cache, never drinkFrom/drinkBy', () => {
    const f = referenceFields(GRANGE, { vintage: 2010 }, TODAY);
    assert.deepEqual(Object.keys(f).sort(), [...REF_FIELDS].sort());
    assert.equal(f.refId, 'anz-penfolds-grange');
    assert.equal(f.refConf, 'high');
    assert.equal(f.refLabel, 'Penfolds Grange');
    assert.equal(f.refFrom, 2022);
    assert.equal('drinkFrom' in f, false);
  });
  test('the window comes from the entry when the table is loaded, else from the cache', () => {
    const w = { producer: 'Penfolds', name: 'Grange', vintage: 2010, ...referenceFields(GRANGE, { vintage: 2010 }, TODAY) };
    const cached = referenceWindowOf({ ...w, vintage: 2018 }, TODAY);
    assert.equal(cached.live, false);
    assert.equal(cached.from, 2022, 'cache: the years saved at match time');
    setReferenceResolver(byId);
    const live = referenceWindowOf({ ...w, vintage: 2018 }, TODAY);
    assert.equal(live.live, true);
    assert.equal(live.from, 2028, 'live: follows the vintage');
    assert.equal(live.label, 'Penfolds Grange');
  });
  test('an unknown id falls back to the cache; a bad id or missing cache means no reference window', () => {
    setReferenceResolver(() => null);
    assert.equal(referenceWindowOf({ refId: 'gone', refConf: 'high', refFrom: 2020, refTo: 2030 }, TODAY).from, 2020);
    assert.equal(referenceWindowOf({ refId: 'Bad Id!', refFrom: 2020, refTo: 2030 }, TODAY), null);
    assert.equal(referenceWindowOf({ refId: 'gone' }, TODAY), null);
  });
});

describe('precedence: manual > import > web > reference (high) > claude > reference (medium/low) > rules', () => {
  const ref = (conf) => ({ refId: 'r-x', refConf: conf, refFrom: 2030, refTo: 2040, refPeak: 2034 });
  const stored = (src) => ({ drinkFrom: 2025, drinkBy: 2028, windowSource: src });
  const base = { producer: 'X', type: 'Red', vintage: 2020 };
  const cases = [
    [{}, 'rules'],
    [ref('low'), 'reference'],
    [ref('high'), 'reference'],
    [{ ...stored('claude'), ...ref('high') }, 'reference'],
    [{ ...stored('claude'), ...ref('medium') }, 'claude'],
    [{ ...stored('claude'), ...ref('low') }, 'claude'],
    [{ ...stored('web'), ...ref('high') }, 'web'],
    [{ ...stored('import'), ...ref('high') }, 'import'],
    [{ ...stored('manual'), ...ref('high') }, 'manual'],
    [{ ...stored(''), ...ref('high') }, 'manual'], // older records: no windowSource = yours
    [{ drinkFrom: 2025, drinkBy: '', windowSource: 'manual', ...ref('high') }, 'manual'],
    [{ ...stored('claude') }, 'claude'],
  ];
  for (const [w, want] of cases) {
    test(`${JSON.stringify(w)} → ${want}`, () => {
      const wine = { ...base, ...w };
      assert.equal(activeWindowSource(wine, TODAY), want);
      const win = effectiveWindow(wine, TODAY);
      assert.equal(win.source, want);
      if (want === 'reference') assert.deepEqual([win.from, win.to, win.peak], [2030, 2040, 2034]);
      if (['manual', 'import', 'web', 'claude'].includes(want)) assert.equal(win.from, 2025);
      assert.equal(windowProvenance(wine, TODAY).kind, want);
    });
  }
  test('referenceWouldApply', () => {
    assert.equal(referenceWouldApply({}, 'low'), true);
    assert.equal(referenceWouldApply(stored('claude'), 'high'), true);
    assert.equal(referenceWouldApply(stored('claude'), 'medium'), false);
    for (const s of ['manual', 'import', 'web', '']) assert.equal(referenceWouldApply(stored(s), 'high'), false);
  });
  test('readiness uses the reference window', () => {
    assert.equal(readiness({ ...base, ...ref('high') }, TODAY), 'too-young');
    assert.equal(readiness({ ...base, refId: 'r-x', refConf: 'high', refFrom: 2020, refTo: 2026 }, TODAY), 'late');
  });
  test('a legacy record with the years in drinkFrom/drinkBy and windowSource "reference" reads them as the reference', () => {
    const w = { ...base, drinkFrom: 2030, drinkBy: 2040, windowSource: 'reference', refId: 'r-x', refConf: 'medium' };
    assert.equal(activeWindowSource(w, TODAY), 'reference');
    assert.equal(effectiveWindow(w, TODAY).from, 2030);
  });
});

describe('windowProvenance for reference windows', () => {
  test('label, detail and the vintage note', () => {
    setReferenceResolver(byId);
    const w = { producer: 'Penfolds', name: 'Grange', type: 'Red', vintage: 2010, ...referenceFields(GRANGE, { vintage: 2010 }, TODAY) };
    const p = windowProvenance(w, TODAY);
    assert.equal(p.kind, 'reference');
    assert.equal(p.label, 'Cellarbook reference');
    assert.equal(p.detail, 'Typical window for this wine, from Cellarbook’s reference table (Penfolds Grange). Adjusted for a strong 2010 South Australian vintage.');
    assert.equal(p.rough, false);
    assert.equal(p.vintageQuality.region, 'south_australia');
    assert.match(effectiveWindow(w, TODAY).basis, /^Cellarbook reference: typical window for Penfolds Grange — adjusted for a strong 2010/);
  });
  test('rough when the confidence is low or the vintage is unknown (but not for NV wines)', () => {
    const low = windowProvenance({ type: 'White', vintage: 2020, ...referenceFields(PLAIN, { vintage: 2020 }, TODAY) }, TODAY);
    assert.equal(low.rough, true);
    assert.match(low.detail, /An educated guess: treat it as rough\./);
    const noVintage = windowProvenance({ type: 'Red', vintage: '', ...referenceFields(GRANGE, { vintage: '' }, TODAY) }, TODAY);
    assert.equal(noVintage.rough, true);
    assert.match(noVintage.detail, /Vintage unknown/);
    const nv = windowProvenance({ type: 'Sparkling', vintage: '', ...referenceFields(NV, { vintage: '' }, TODAY) }, TODAY);
    assert.equal(nv.rough, false);
    setReferenceResolver(byId);
    assert.equal(windowProvenance({ type: 'Sparkling', vintage: '', ...referenceFields(NV, { vintage: '' }, TODAY) }, TODAY).rough, false);
    assert.equal(windowProvenance({ type: 'Red', vintage: '', ...referenceFields(GRANGE, { vintage: '' }, TODAY) }, TODAY).rough, true);
  });
  test('a Claude window outranked by a high-confidence entry shows as the reference', () => {
    const w = { type: 'Red', vintage: 2018, drinkFrom: 2022, drinkBy: 2030, windowSource: 'claude', windowNote: 'Claude', ...referenceFields(GRANGE, { vintage: 2018 }, TODAY) };
    assert.equal(windowProvenance(w, TODAY).kind, 'reference');
    assert.equal(windowProvenance({ ...w, refConf: 'medium' }, TODAY).kind, 'claude');
  });
});

describe('sanitize: reference fields', () => {
  const good = { id: 'w1', producer: 'Penfolds', name: 'Grange', vintage: 2010, windowSource: 'reference', drinkFrom: '', drinkBy: '', ...referenceFields(GRANGE, { vintage: 2010 }, TODAY) };
  test('valid values are kept', () => {
    const w = sanitizeWine(good);
    assert.equal(w.windowSource, 'reference');
    for (const k of REF_FIELDS) assert.deepEqual(w[k], good[k], k);
  });
  test('bad values are cleared', () => {
    const w = sanitizeWine({ ...good, refConf: 'certain', refFrom: 'soon', refTo: 99999, refNv: 'yes', refLabel: 'x'.repeat(500) });
    assert.equal(w.refId, 'anz-penfolds-grange');
    assert.equal(w.refConf, '');
    assert.equal(w.refFrom, '');
    assert.equal(w.refTo, '');
    assert.equal(w.refNv, false);
    assert.equal(w.refLabel.length, 200);
    for (const bad of ['UPPER', 'has space', 'a_b', '<script>', 'a'.repeat(91), 42, '']) {
      const c = sanitizeWine({ ...good, refId: bad });
      assert.equal(c.refId, '', `refId ${JSON.stringify(bad)}`);
      assert.equal('refConf' in c, false, 'the rest of a cleared match goes too');
    }
    assert.equal(sanitizeWine({ ...good, refId: 'a'.repeat(90) }).refId, 'a'.repeat(90));
    assert.equal(sanitizeWine({ ...good, windowSource: 'oracle' }).windowSource, '');
  });
  test('a backup round-trips them', () => {
    const json = JSON.parse(JSON.stringify({ format: 'cellarbook', version: 1, wines: [good], consumed: [] }));
    const back = sanitizeBackup(json, { now: '2026-12-21T00:00:00.000Z' });
    const w = back.wines[0];
    for (const k of [...REF_FIELDS, 'windowSource']) assert.deepEqual(w[k], good[k], k);
    // And a second trip changes nothing.
    assert.deepEqual(sanitizeBackup(JSON.parse(JSON.stringify(back)), { now: '2026-12-21T00:00:00.000Z' }).wines[0], w);
  });
});

describe('with the real built table', () => {
  const db = parseWineDb(JSON.parse(readFileSync(new URL('../data/winedb/winedb.json', import.meta.url), 'utf8')));
  test('Penfolds Bin 389 2018: matched, high confidence, adjusted window', () => {
    const m = matchWine({ producer: 'Penfolds', name: 'Bin 389', vintage: 2018 }, db);
    assert.equal(m.entry.id, 'anz-penfolds-bin-389-cabernet-shiraz');
    const f = referenceFields(m.entry, { vintage: 2018 }, TODAY);
    assert.equal(f.refConf, 'high');
    assert.ok(f.refFrom >= 2018 && f.refTo > f.refFrom);
    assert.equal(effectiveWindow({ vintage: 2018, type: 'Red', ...f }, TODAY).source, 'reference');
  });
  test('Penfolds alone: a pick list, never a guess', () => {
    const m = matchWine({ producer: 'Penfolds' }, db);
    assert.equal(m.producerOnly, true);
    assert.ok(m.candidates.length > 8);
  });
});
