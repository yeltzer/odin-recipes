// Run with: node --test wine-cellar/tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeWine, sanitizeConsumed, sanitizeBackup, isSafeImageDataUrl, isValidId, cleanText, cleanWineFields, LIMITS,
} from '../js/sanitize.js';
import { SAMPLE_WINES, SAMPLE_CONSUMED } from '../js/sample.js';

const NOW = '2026-12-20T10:00:00.000Z';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('photo must be a base64 data:image URL', () => {
  assert.ok(isSafeImageDataUrl(PNG));
  assert.ok(isSafeImageDataUrl('data:image/jpeg;base64,/9j/4AAQ'));
  for (const bad of [
    'javascript:alert(1)', 'x" onerror="alert(1)', 'https://evil.example/x.png', 'data:text/html;base64,PHNjcmlwdD4=',
    'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,AAAA" onerror="alert(1)', `data:image/png;base64,${'A'.repeat(LIMITS.photo)}`,
    null, 42, {},
  ]) assert.equal(isSafeImageDataUrl(bad), false, String(bad).slice(0, 40));
});

test('ids must be safe for attributes and selectors', () => {
  assert.ok(isValidId('3f2a9c1e-1234-4abc-9def-001122334455'));
  assert.ok(isValidId('sample-abc123'));
  for (const bad of ['', '"><img src=x onerror=alert(1)>', 'a b', "a'b", 'x'.repeat(101), 5, null]) assert.equal(isValidId(bad), false, String(bad));
});

test('sanitizeWine strips dangerous values and coerces types', () => {
  const w = sanitizeWine({
    id: '"><img src=x onerror=alert(1)>', producer: '<b>Ridge</b>\u0000', name: 42, vintage: '2019<script>', type: 'url(javascript:x)',
    quantity: '3', sizeMl: 'big', purchasePrice: '-5', value: '120.5', drinkFrom: '2030', drinkBy: 2025, score: '96',
    photo: 'javascript:alert(1)', notes: 'line1\r\nline2', windowSource: '<x>', createdAt: 'yesterday', __proto__: { polluted: true },
    constructor: 'x', onclick: 'alert(1)', favourite: true, tags: ['a', 'b'], nested: { deep: 1 },
  }, { now: NOW });
  assert.ok(isValidId(w.id) && w.id !== '"><img src=x onerror=alert(1)>');
  assert.equal(w.producer, '<b>Ridge</b>'); // markup is kept as text; rendering escapes it
  assert.equal(w.name, '42');
  assert.equal(w.vintage, '');
  assert.equal(w.type, 'Red');
  assert.deepEqual([w.quantity, w.sizeMl, w.purchasePrice, w.value, w.drinkFrom, w.drinkBy, w.score], [3, 750, '', 120.5, 2025, 2030, 96]);
  assert.equal(w.photo, null);
  assert.equal(w.notes, 'line1\nline2');
  assert.equal(w.windowSource, '');
  assert.equal(w.createdAt, NOW);
  assert.equal(w.updatedAt, NOW);
  assert.equal(Object.getPrototypeOf(w), Object.prototype);
  assert.equal({}.polluted, undefined);
  assert.ok(!Object.hasOwn(w, 'constructor'));
  // Simple unknown fields survive (forward compatibility); objects don't.
  assert.equal(w.onclick, 'alert(1)');
  assert.equal(w.favourite, true);
  assert.deepEqual(w.tags, ['a', 'b']);
  assert.ok(!('nested' in w));
});

test('sanitizeWine keeps a good record intact', () => {
  const src = {
    id: 'abc-123', producer: 'Ridge', name: 'Monte Bello', vintage: 2019, type: 'Red', varietal: 'Cabernet Sauvignon',
    appellation: 'Santa Cruz Mountains', region: 'California', country: 'USA', quantity: 2, sizeMl: 750, location: 'Rack A',
    bin: 'Row 1', purchaseDate: '2022-04-01', purchasePrice: 250, value: 260, drinkFrom: 2028, drinkBy: 2050, score: 98,
    notes: 'Note', photo: PNG, windowNote: 'Needs time.', windowSource: 'claude', createdAt: NOW, updatedAt: NOW,
  };
  assert.deepEqual(sanitizeWine(src), src);
});

test('sanitizeWine rejects non-wines', () => {
  for (const bad of [null, 'x', 42, [], {}, { vintage: 2019 }, { producer: '   ' }]) assert.equal(sanitizeWine(bad), null);
});

test('type is restricted to the app types (no style injection)', () => {
  assert.equal(sanitizeWine({ producer: 'A', type: 'red;background:url(x)' }).type, 'Red');
  assert.equal(sanitizeWine({ producer: 'A', type: 'constructor' }).type, 'Red');
  assert.equal(sanitizeWine({ producer: 'A', type: 'Sparkling' }).type, 'Sparkling');
  assert.equal(sanitizeWine({ producer: 'A', type: { toString: () => 'x' } }).type, 'Red');
});

test('long strings are capped', () => {
  const w = sanitizeWine({ producer: 'x'.repeat(5000), notes: 'y'.repeat(LIMITS.notes + 50) });
  assert.equal(w.producer.length, LIMITS.text);
  assert.equal(w.notes.length, LIMITS.notes);
});

test('cleanText removes control and bidi-override characters', () => {
  assert.equal(cleanText('a\u0000b\u202Ec\u2066d\u0085e'), 'abcde');
  assert.equal(cleanText('a\nb'), 'a b');
  assert.equal(cleanText('a\nb', 100, { multiline: true }), 'a\nb');
  assert.equal(cleanText({}), '');
});

test('sanitizeConsumed validates history entries', () => {
  const c = sanitizeConsumed({
    id: 'h1', wineId: '"><x>', date: '2026-03-04T12:00:00Z', qty: '0', reason: 'stolen', rating: '9" onmouseover="x',
    notes: 'Nice', occasion: 'Dinner', wineLabel: 'Ridge 2019', type: 'Red', price: '45',
  });
  assert.deepEqual(c, {
    id: 'h1', wineId: '', date: '2026-03-04', qty: 1, reason: 'drank', rating: null, notes: 'Nice', occasion: 'Dinner',
    wineLabel: 'Ridge 2019', type: 'Red', price: 45,
  });
  assert.equal(sanitizeConsumed({ id: 'h', date: '2026-01-01', rating: 7 }).rating, null); // would make '☆'.repeat(-2) throw
  assert.equal(sanitizeConsumed({ id: 'h', date: '2026-01-01', rating: 4 }).rating, 4);
  assert.equal(sanitizeConsumed({ id: 'h', date: 'not a date' }), null);
  assert.equal(sanitizeConsumed(null), null);
});

test('sanitizeBackup accepts a real backup unchanged', () => {
  const wines = SAMPLE_WINES.map((w, i) => ({ ...w, id: `w${i}`, createdAt: NOW, updatedAt: NOW, photo: null }));
  const consumed = SAMPLE_CONSUMED(wines);
  const out = sanitizeBackup(JSON.parse(JSON.stringify({ app: 'cellarbook', version: 1, wines, consumed })), { now: NOW });
  assert.deepEqual(out.skipped, { wines: 0, consumed: 0 });
  assert.equal(out.wines.length, wines.length);
  for (const [i, w] of out.wines.entries()) {
    for (const [k, v] of Object.entries(wines[i])) assert.deepEqual(w[k], v, `${w.producer} ${k}`);
  }
  assert.deepEqual(out.consumed, JSON.parse(JSON.stringify(consumed)));
});

test('sanitizeBackup replaces bad and duplicate ids and keeps history linked', () => {
  const out = sanitizeBackup({
    wines: [
      { id: 'bad id!', producer: 'A' },
      { id: 'dup', producer: 'B' },
      { id: 'dup', producer: 'C' },
      { id: 7, producer: 'D' },
      { producer: 'E' },
      'junk',
      { name: '' },
    ],
    consumed: [
      { id: 'c1', wineId: 'bad id!', date: '2026-01-01' },
      { id: 'c2', wineId: 'dup', date: '2026-01-02' },
      { id: 'c2', wineId: 7, date: '2026-01-03' },
      { id: 'c4', date: 'never' },
    ],
  }, { now: NOW });
  const [a, b, c, d, e] = out.wines;
  assert.equal(out.wines.length, 5);
  assert.deepEqual(out.skipped, { wines: 2, consumed: 1 });
  assert.ok(isValidId(a.id) && a.id !== 'bad id!');
  assert.equal(b.id, 'dup');
  assert.ok(c.id !== 'dup' && isValidId(c.id));
  assert.equal(d.id, '7');
  assert.ok(isValidId(e.id));
  assert.equal(new Set(out.wines.map((w) => w.id)).size, 5);
  assert.equal(out.consumed[0].wineId, a.id);
  assert.equal(out.consumed[1].wineId, 'dup');
  assert.equal(out.consumed[2].wineId, '7');
  assert.notEqual(out.consumed[2].id, 'c2'); // duplicate history id replaced
});

test('sanitizeBackup rejects things that are not backups', () => {
  assert.throws(() => sanitizeBackup(null), /Not a Cellarbook backup/);
  assert.throws(() => sanitizeBackup({ foo: 1 }), /Not a Cellarbook backup/);
  assert.throws(() => sanitizeBackup({ wines: [], consumed: 'x' }), /malformed/);
  assert.throws(() => sanitizeBackup({ wines: { length: 1e9 } }), /Not a Cellarbook backup/);
  assert.deepEqual(sanitizeBackup([{ producer: 'Bare array' }]).wines.length, 1);
});

test('cleanWineFields only touches fields that are present', () => {
  assert.deepEqual(cleanWineFields({ producer: ' A ' }), { producer: 'A' });
  assert.equal(cleanWineFields(null), null);
});

test('__proto__ keys from JSON.parse are dropped, not merged', () => {
  const src = JSON.parse('{"producer":"A","__proto__":{"polluted":true},"prototype":1}');
  const w = sanitizeWine(src);
  assert.ok(!Object.hasOwn(w, '__proto__') && !Object.hasOwn(w, 'prototype'));
  assert.equal(w.polluted, undefined);
  assert.equal({}.polluted, undefined);
});

test('window provenance fields: source enum, app name, web sources and check date', () => {
  const src = {
    id: 'w1', producer: 'Montrose', drinkFrom: 2025, drinkBy: 2060, windowSource: 'web', windowCheckedAt: '2026-12-20T10:00:00Z',
    windowImportedFrom: `CellarTracker${'x'.repeat(60)}`,
    windowSources: [
      { title: 'Review', url: 'https://example.com/a', publisher: 'Critic' },
      { title: 'XSS', url: 'javascript:alert(1)', publisher: 'x' },
      { title: 'Data', url: 'data:text/html,<b>x</b>' },
      { title: 'Long', url: `https://example.com/${'a'.repeat(600)}` },
      { title: 'Space', url: 'https://exa mple.com/' },
      { title: 'T'.repeat(300), url: 'http://shop.example.org/x?y=1', publisher: 'P'.repeat(200) },
      'junk', null, [1],
      ...Array.from({ length: 15 }, (_, i) => ({ title: `n${i}`, url: `https://e.com/${i}` })),
    ],
  };
  const w = sanitizeWine(src, { now: '2026-12-20T00:00:00.000Z' });
  assert.equal(w.windowSource, 'web');
  assert.equal(w.windowCheckedAt, '2026-12-20');
  assert.equal(w.windowImportedFrom.length, 40);
  assert.equal(w.windowSources.length, 10);
  assert.deepEqual(w.windowSources.slice(0, 2).map((s) => s.url), ['https://example.com/a', 'http://shop.example.org/x?y=1']);
  assert.equal(w.windowSources[1].title.length, 200);
  assert.equal(w.windowSources[1].publisher.length, 80);
  for (const s of w.windowSources) assert.deepEqual(Object.keys(s).sort(), ['publisher', 'title', 'url']);
  for (const v of ['import', 'claude', 'manual', '']) assert.equal(sanitizeWine({ ...src, windowSource: v }).windowSource, v);
  assert.equal(sanitizeWine({ ...src, windowSource: 'rules' }).windowSource, '');
  assert.equal(sanitizeWine({ ...src, windowCheckedAt: 'yesterday' }).windowCheckedAt, '');
  assert.deepEqual(sanitizeWine({ ...src, windowSources: 'nope' }).windowSources, []);
  // Round trip: a sanitised record sanitises to itself.
  assert.deepEqual(sanitizeWine(w, { now: '2026-12-20T00:00:00.000Z' }), w);
  // A backup round-trips them.
  const backup = sanitizeBackup({ app: 'cellarbook', version: 1, wines: [w], consumed: [] });
  assert.deepEqual(backup.wines[0], w);
});
