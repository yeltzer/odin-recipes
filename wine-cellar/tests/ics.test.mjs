// Calendar (.ics) export of the drink plan.
// Run with: node --test wine-cellar/tests/*.test.mjs
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  planToEvents, toICS, planToICS, escapeText, foldLine, hashString, firstSaturdayOnOrAfter, icsDateTime, ymd,
  ICS_FILENAME, ICS_MIME,
} from '../js/ics.js';
import { buildPlan } from '../js/windows.js';
import { SAMPLE_WINES } from '../js/sample.js';

const TODAY = new Date(2026, 11, 20); // Sun 20 Dec 2026, Q4
const NOW = new Date(Date.UTC(2026, 11, 20, 8, 30, 0));
const enc = new TextEncoder();
const octets = (s) => enc.encode(s).length;

// ---------- A small RFC 5545 reader for structural checks ----------

/** Unfold and parse into a tree of components: { name, props: [{name, params, value}], children }. */
function parseICS(text) {
  assert.ok(text.endsWith('\r\n'), 'ends with CRLF');
  assert.ok(!/\r(?!\n)|(?<!\r)\n/.test(text), 'only CRLF line endings');
  const physical = text.slice(0, -2).split('\r\n');
  for (const l of physical) assert.ok(octets(l) <= 75, `line over 75 octets: ${JSON.stringify(l)}`);
  // UTF-8 safety: every physical line must itself be valid UTF-8 (no split code points).
  for (const l of physical) assert.ok(!l.includes('\uFFFD'), 'no replacement characters');
  const logical = [];
  for (const l of physical) {
    if (l.startsWith(' ') || l.startsWith('\t')) {
      assert.ok(logical.length, 'continuation without a line');
      logical[logical.length - 1] += l.slice(1);
    } else logical.push(l);
  }
  const root = { name: 'ROOT', props: [], children: [] };
  const stack = [root];
  for (const line of logical) {
    const m = /^([A-Za-z0-9-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    assert.ok(m, `malformed content line: ${line}`);
    const [, name, paramStr, value] = m;
    const params = Object.fromEntries(paramStr.split(';').filter(Boolean).map((p) => p.split('=')));
    if (name === 'BEGIN') {
      const c = { name: value, props: [], children: [] };
      stack[stack.length - 1].children.push(c);
      stack.push(c);
    } else if (name === 'END') {
      const c = stack.pop();
      assert.equal(c.name, value, `END:${value} closes BEGIN:${c.name}`);
    } else {
      stack[stack.length - 1].props.push({ name, params, value });
    }
  }
  assert.equal(stack.length, 1, 'BEGIN/END balanced');
  assert.equal(root.children.length, 1);
  assert.equal(root.children[0].name, 'VCALENDAR');
  return root.children[0];
}
const prop = (c, name) => c.props.find((p) => p.name === name);
const val = (c, name) => prop(c, name)?.value;
/** Reverse of escapeText. */
const unescape = (s) => s.replace(/\\([\\;,nN])/g, (_, ch) => (ch === 'n' || ch === 'N' ? '\n' : ch));

const wine = (o) => ({ id: o.id || `w-${Math.random().toString(36).slice(2)}`, type: 'Red', quantity: 1, ...o });

// ---------- Escaping ----------

describe('escapeText', () => {
  test('escapes backslash, semicolon, comma and newlines', () => {
    assert.equal(escapeText('a\\b;c,d\ne'), 'a\\\\b\\;c\\,d\\ne');
    assert.equal(escapeText('x\r\ny\rz'), 'x\\ny\\nz');
  });
  test('backslash is escaped first (no double escaping of the others)', () => {
    assert.equal(escapeText('\\;'), '\\\\\\;');
  });
  test('drops control characters but keeps text (tab is allowed in TEXT)', () => {
    assert.equal(escapeText('Ch\u0000âteau\u0007 Margaux\u007F'), 'Château Margaux');
    assert.equal(escapeText('a\tb'), 'a\tb');
  });
  test('null/undefined → empty', () => {
    assert.equal(escapeText(null), '');
    assert.equal(escapeText(undefined), '');
  });
  test('round-trips through the test reader', () => {
    const s = 'Rioja; Reserva, 2012\nback\\slash';
    assert.equal(unescape(escapeText(s)), s);
  });
});

// ---------- Folding ----------

describe('foldLine', () => {
  test('short lines untouched', () => {
    assert.equal(foldLine('SUMMARY:hello'), 'SUMMARY:hello');
    const exactly75 = `X:${'a'.repeat(73)}`;
    assert.equal(octets(exactly75), 75);
    assert.equal(foldLine(exactly75), exactly75);
  });
  test('ASCII: 75 octets per physical line including the leading space', () => {
    const line = `DESCRIPTION:${'abcdefghij'.repeat(30)}`;
    const parts = foldLine(line).split('\r\n');
    assert.ok(parts.length > 1);
    assert.equal(octets(parts[0]), 75);
    for (const p of parts.slice(1)) assert.ok(p.startsWith(' '));
    for (const p of parts) assert.ok(octets(p) <= 75);
    assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(''), line);
  });
  test('accents and emoji are never split (UTF-8 aware)', () => {
    for (const unit of ['é', 'Château Léoville ', '🍷', '👨‍👩‍👧 ', '日本酒', 'a🍷']) {
      for (let prefix = 0; prefix < 6; prefix++) {
        const line = `SUMMARY:${'x'.repeat(prefix)}${unit.repeat(60)}`;
        const parts = foldLine(line).split('\r\n');
        for (const p of parts) {
          assert.ok(octets(p) <= 75, `${unit}: ${octets(p)} octets`);
          // A lone surrogate would mean a code point was cut.
          assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(p), 'no lone surrogates');
          // Bytes survive a UTF-8 round trip unchanged.
          assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(enc.encode(p)), p);
        }
        assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(''), line);
      }
    }
  });
  test('fills lines: a 4-byte emoji goes to the next line only when it does not fit', () => {
    const line = `S:${'a'.repeat(71)}🍷b`; // 73 + 4 = 77 → emoji moves
    const parts = foldLine(line).split('\r\n');
    assert.equal(parts[0], `S:${'a'.repeat(71)}`);
    assert.equal(parts[1], ' 🍷b');
    const fits = `S:${'a'.repeat(69)}🍷b`; // 71 + 4 = 75 → stays
    assert.equal(foldLine(fits).split('\r\n')[0], `S:${'a'.repeat(69)}🍷`);
  });
});

// ---------- Helpers ----------

describe('date helpers', () => {
  test('firstSaturdayOnOrAfter', () => {
    assert.equal(ymd(firstSaturdayOnOrAfter(new Date(2027, 0, 1))), '2027-01-02'); // Fri → Sat
    assert.equal(ymd(firstSaturdayOnOrAfter(new Date(2027, 3, 1))), '2027-04-03');
    assert.equal(ymd(firstSaturdayOnOrAfter(new Date(2027, 6, 1))), '2027-07-03');
    assert.equal(ymd(firstSaturdayOnOrAfter(new Date(2026, 9, 3))), '2026-10-03'); // already Saturday
  });
  test('icsDateTime is UTC', () => {
    assert.equal(icsDateTime(NOW), '20261220T083000Z');
  });
  test('hashString is deterministic and spreads', () => {
    assert.equal(hashString('abc'), hashString('abc'));
    assert.match(hashString('abc'), /^[0-9a-f]{16}$/);
    const set = new Set(Array.from({ length: 2000 }, (_, i) => hashString(`wine-${i}|2027-01-02|perBottle`)));
    assert.equal(set.size, 2000);
  });
  test('exports file name and MIME type', () => {
    assert.equal(ICS_FILENAME, 'cellarbook-plan.ics');
    assert.match(ICS_MIME, /^text\/calendar/);
  });
});

// ---------- planToEvents: quarterly ----------

describe('planToEvents (quarterly)', () => {
  const rioja = wine({ id: 'rioja', producer: 'La Rioja Alta', name: 'Gran Reserva 904', vintage: 2012, quantity: 2, drinkFrom: 2022, drinkBy: 2026, location: 'Rack B' });
  const penfolds = wine({ id: 'pen', producer: 'Penfolds', name: 'Bin 389', vintage: 2017, quantity: 3, drinkFrom: 2020, drinkBy: 2025 });
  const montrose = wine({ id: 'mon', producer: 'Château Montrose', name: 'Saint-Estèphe', vintage: 2010, quantity: 8, drinkFrom: 2023, drinkBy: 2028 });
  const young = wine({ id: 'young', producer: 'Ridge', name: 'Monte Bello', vintage: 2023, quantity: 2, drinkFrom: 2030, drinkBy: 2045 });

  test('one event per quarter with bottles, on the quarter\'s first Saturday', () => {
    const evs = planToEvents([montrose], TODAY);
    const quarters = evs.filter((e) => e.kind === 'quarter');
    assert.deepEqual(quarters.map((e) => e.quarter), ['Q4 2026', 'Q1 2027', 'Q2 2027', 'Q3 2027']);
    // Q4 2026's first weekend has gone: next Saturday after today (Sun 20 Dec) is 26 Dec.
    assert.deepEqual(quarters.map((e) => e.date), ['2026-12-26', '2027-01-02', '2027-04-03', '2027-07-03']);
  });

  test('counts match the dashboard plan for this quarter', () => {
    const wines = [rioja, montrose, young];
    const evs = planToEvents(wines, TODAY);
    const plan = buildPlan(wines, TODAY);
    const q4 = evs.find((e) => e.quarter === 'Q4 2026');
    assert.equal(q4.count, plan.totals.thisQ);
    const q1 = evs.find((e) => e.quarter === 'Q1 2027');
    assert.equal(q1.count, plan.totals.nextQ);
  });

  test('title and description list wines with counts and window end', () => {
    const evs = planToEvents([rioja, montrose], TODAY);
    const q4 = evs.find((e) => e.quarter === 'Q4 2026');
    assert.equal(q4.title, `Cellarbook: ${q4.count} bottles to enjoy this quarter`);
    assert.match(q4.description, /2× La Rioja Alta Gran Reserva 904 2012 \(window closes 2026\) — Rack B/);
    assert.match(q4.description, /Château Montrose Saint-Estèphe 2010 \(window closes 2028\)/);
    // Most urgent (earliest window end) first.
    assert.ok(q4.description.indexOf('Rioja') < q4.description.indexOf('Montrose'));
    assert.equal(q4.items[0].wineId, 'rioja');
  });

  test('singular wording for one bottle', () => {
    const one = wine({ id: 'one', producer: 'Solo', vintage: 2020, quantity: 1, drinkFrom: 2025, drinkBy: 2026 });
    const [ev] = planToEvents([one], TODAY);
    assert.equal(ev.title, 'Cellarbook: 1 bottle to enjoy this quarter');
  });

  test('past-window bottles get one ASAP event dated tomorrow', () => {
    const evs = planToEvents([penfolds, montrose], TODAY);
    const asap = evs.filter((e) => e.kind === 'asap');
    assert.equal(asap.length, 1);
    assert.equal(asap[0].date, '2026-12-21');
    assert.equal(asap[0].count, 3);
    assert.match(asap[0].title, /3 bottles best enjoyed soon/);
    assert.match(asap[0].description, /3× Penfolds Bin 389 2017 \(window closed 2025\)/);
    assert.equal(evs[0].kind, 'asap', 'sorted first');
    // And never also in a quarter.
    assert.ok(!evs.some((e) => e.kind === 'quarter' && e.items.some((i) => i.wineId === 'pen')));
  });

  test('horizon: bottles beyond it are left out; horizonQuarters counts the current quarter', () => {
    assert.equal(planToEvents([young], TODAY).length, 0, 'not ready until 2030');
    const two = planToEvents([montrose], TODAY, { horizonQuarters: 2 });
    assert.deepEqual(two.map((e) => e.quarter), ['Q4 2026', 'Q1 2027']);
    // Eight bottles spread over the nine quarters left (Q4 2026 – Q4 2028).
    const nine = planToEvents([montrose], TODAY, { horizonQuarters: 9 });
    assert.equal(nine.reduce((s, e) => s + e.count, 0), 8);
    assert.ok(nine.every((e) => e.count === 1));
    const eight = planToEvents([montrose], TODAY, { horizonQuarters: 8 });
    assert.equal(eight.reduce((s, e) => s + e.count, 0), 7);
  });

  test('bottles opened this quarter count towards its quota (consumed)', () => {
    const base = planToEvents([montrose], TODAY).find((e) => e.quarter === 'Q4 2026');
    assert.equal(base.count, 1);
    const opened = [{ wineId: 'mon', date: '2026-11-02', qty: 1 }];
    const m2 = { ...montrose, quantity: 7 };
    const evs = planToEvents([m2], TODAY, { consumed: opened });
    assert.ok(!evs.some((e) => e.quarter === 'Q4 2026'), 'this quarter\'s bottle already opened');
  });

  test('current quarter with no Saturday left falls back to tomorrow', () => {
    const w = wine({ id: 'x', producer: 'X', vintage: 2015, quantity: 4, drinkFrom: 2020, drinkBy: 2027 });
    const evs = planToEvents([w], new Date(2027, 2, 29)); // Mon 29 Mar → no Saturday before 31 Mar
    assert.equal(evs[0].date, '2027-03-30');
  });

  test('UIDs are stable: same data → same UIDs, regardless of date drift within the quarter', () => {
    const a = planToEvents([rioja, montrose, penfolds], TODAY);
    const b = planToEvents([rioja, montrose, penfolds], TODAY);
    assert.deepEqual(a.map((e) => e.uid), b.map((e) => e.uid));
    const later = planToEvents([rioja, montrose, penfolds], new Date(2026, 11, 22));
    assert.equal(later.find((e) => e.quarter === 'Q1 2027').uid, a.find((e) => e.quarter === 'Q1 2027').uid);
    assert.equal(later.find((e) => e.kind === 'asap').uid, a.find((e) => e.kind === 'asap').uid);
    assert.equal(new Set(a.map((e) => e.uid)).size, a.length, 'unique within a calendar');
    for (const e of a) assert.match(e.uid, /^[0-9a-f]{16}@cellarbook\.app$/);
  });

  test('ignores junk input', () => {
    assert.deepEqual(planToEvents(null, TODAY), []);
    assert.deepEqual(planToEvents([null, 5, 'x', { quantity: 0, producer: 'Empty' }, { quantity: 'abc' }], TODAY), []);
  });
});

// ---------- planToEvents: per bottle ----------

describe('planToEvents (perBottle)', () => {
  const montrose = wine({ id: 'mon', producer: 'Château Montrose', name: 'Saint-Estèphe', vintage: 2010, quantity: 8, drinkFrom: 2023, drinkBy: 2028 });
  const penfolds = wine({ id: 'pen', producer: 'Penfolds', name: 'Bin 389', vintage: 2017, quantity: 3, drinkFrom: 2020, drinkBy: 2025 });

  test('one event per scheduled bottle within the horizon', () => {
    const evs = planToEvents([montrose], TODAY, { mode: 'perBottle' });
    assert.equal(evs.length, 4, 'eight bottles over two years → four within a year');
    for (const e of evs) {
      assert.equal(e.kind, 'bottle');
      assert.equal(e.count, 1);
      assert.match(e.title, /^Cellarbook: Château Montrose Saint-Estèphe 2010 to enjoy$/);
      assert.ok(e.date >= '2026-12-21' && e.date <= '2027-12-31');
    }
    assert.deepEqual(evs.map((e) => e.date), [...evs.map((e) => e.date)].sort());
  });

  test('past-window wine: one ASAP event with the count, dated tomorrow', () => {
    const evs = planToEvents([penfolds], TODAY, { mode: 'perBottle' });
    assert.equal(evs.length, 1);
    assert.equal(evs[0].date, '2026-12-21');
    assert.equal(evs[0].title, 'Cellarbook: 3× Penfolds Bin 389 2017, best enjoyed soon');
  });

  test('UIDs differ by mode and are stable', () => {
    const q = planToEvents([montrose], TODAY);
    const p1 = planToEvents([montrose], TODAY, { mode: 'perBottle' });
    const p2 = planToEvents([montrose], TODAY, { mode: 'perBottle' });
    assert.deepEqual(p1.map((e) => e.uid), p2.map((e) => e.uid));
    const qs = new Set(q.map((e) => e.uid));
    assert.ok(p1.every((e) => !qs.has(e.uid)));
    assert.equal(new Set(p1.map((e) => e.uid)).size, p1.length);
  });

  test('never dated before tomorrow', () => {
    const evs = planToEvents(SAMPLE_WINES.map((w, i) => ({ ...w, id: `s${i}` })), TODAY, { mode: 'perBottle' });
    assert.ok(evs.length > 0);
    for (const e of evs) assert.ok(e.date >= '2026-12-21', e.date);
  });
});

// ---------- toICS ----------

describe('toICS', () => {
  test('empty cellar → valid calendar with zero events', () => {
    const text = toICS(planToEvents([], TODAY), { now: NOW });
    const cal = parseICS(text);
    assert.equal(cal.children.length, 0);
    assert.equal(val(cal, 'VERSION'), '2.0');
    assert.equal(val(cal, 'CALSCALE'), 'GREGORIAN');
    assert.equal(val(cal, 'METHOD'), 'PUBLISH');
    assert.match(val(cal, 'PRODID'), /Cellarbook/);
    assert.equal(val(cal, 'X-WR-CALNAME'), 'Cellarbook drink plan');
    assert.equal(parseICS(toICS(undefined, { now: NOW })).children.length, 0);
  });

  test('sample cellar → well-formed calendar; every event has the required parts', () => {
    const wines = SAMPLE_WINES.map((w, i) => ({ ...w, id: `s${i}` }));
    for (const mode of ['quarterly', 'perBottle']) {
      const evs = planToEvents(wines, TODAY, { mode });
      const cal = parseICS(toICS(evs, { now: NOW }));
      const vevents = cal.children.filter((c) => c.name === 'VEVENT');
      assert.equal(vevents.length, evs.length);
      assert.ok(vevents.length > 0);
      vevents.forEach((ve, i) => {
        assert.equal(val(ve, 'UID'), evs[i].uid);
        assert.equal(val(ve, 'DTSTAMP'), '20261220T083000Z');
        assert.match(val(ve, 'SEQUENCE'), /^\d+$/);
        assert.deepEqual(prop(ve, 'DTSTART').params, { VALUE: 'DATE' });
        assert.deepEqual(prop(ve, 'DTEND').params, { VALUE: 'DATE' });
        assert.equal(val(ve, 'DTSTART'), evs[i].date.replace(/-/g, ''));
        assert.equal(unescape(val(ve, 'SUMMARY')), evs[i].title);
        assert.equal(unescape(val(ve, 'DESCRIPTION')), evs[i].description);
        const [alarm] = ve.children;
        assert.equal(alarm.name, 'VALARM');
        assert.equal(val(alarm, 'ACTION'), 'DISPLAY');
        assert.ok(val(alarm, 'DESCRIPTION'));
        assert.deepEqual(prop(alarm, 'TRIGGER'), { name: 'TRIGGER', params: { RELATED: 'START' }, value: 'PT9H' });
      });
    }
  });

  test('DTEND is the next day, across month and year ends and leap days', () => {
    const cases = [['2026-12-31', '20270101'], ['2027-02-28', '20270301'], ['2028-02-28', '20280229'], ['2028-02-29', '20280301'], ['2027-04-30', '20270501']];
    const cal = parseICS(toICS(cases.map(([d]) => ({ date: d, title: 't' })), { now: NOW }));
    cal.children.forEach((ve, i) => assert.equal(val(ve, 'DTEND'), cases[i][1]));
  });

  test('skips events with invalid dates; accepts Date objects (local day)', () => {
    const cal = parseICS(toICS([
      { date: '2027-02-30', title: 'bad' }, { date: 'soon', title: 'bad' }, { date: new Date(NaN), title: 'bad' }, null,
      { date: new Date(2027, 0, 2, 23, 30), title: 'ok' },
    ], { now: NOW }));
    assert.equal(cal.children.length, 1);
    assert.equal(val(cal.children[0], 'DTSTART'), '20270102');
  });

  test('escapes and folds user text (accents, emoji, commas, semicolons, newlines)', () => {
    const w = wine({ id: 'e', producer: 'Domaine de la Romanée-Conti; "Tâche", 🍷', name: 'Grand Cru\\Côte de Nuits', vintage: 2015, quantity: 1, drinkFrom: 2025, drinkBy: 2026, location: 'Cave, rang 3\nhaut' });
    const evs = planToEvents([w], TODAY);
    const text = toICS(evs, { now: NOW, calName: 'Ma cave; vins, 🍷' });
    const cal = parseICS(text);
    assert.equal(unescape(val(cal, 'X-WR-CALNAME')), 'Ma cave; vins, 🍷');
    const desc = val(cal.children[0], 'DESCRIPTION');
    assert.ok(!/(?<!\\)[;,]/.test(desc.replace(/\\\\/g, '')), 'no bare ; or ,');
    assert.equal(unescape(desc), evs[0].description);
    assert.match(unescape(desc), /Romanée-Conti; "Tâche", 🍷 Grand Cru\\Côte de Nuits 2015/);
  });

  test('UIDs are stable across exports (re-import updates rather than duplicates)', () => {
    const wines = SAMPLE_WINES.map((w, i) => ({ ...w, id: `s${i}` }));
    const uids = (t) => parseICS(t).children.map((c) => val(c, 'UID'));
    const a = toICS(planToEvents(wines, TODAY), { now: NOW });
    const b = toICS(planToEvents(wines, TODAY), { now: new Date(NOW.getTime() + 3600e3) });
    assert.deepEqual(uids(a), uids(b));
    // SEQUENCE goes up with time, so clients that honour it take the newer copy.
    const seq = (t) => Number(val(parseICS(t).children[0], 'SEQUENCE'));
    assert.ok(seq(b) > seq(a));
  });

  test('events without a uid get a deterministic one', () => {
    const t1 = toICS([{ date: '2027-01-02', title: 'x' }], { now: NOW });
    const t2 = toICS([{ date: '2027-01-02', title: 'x' }], { now: NOW });
    assert.equal(val(parseICS(t1).children[0], 'UID'), val(parseICS(t2).children[0], 'UID'));
  });

  test('planToICS convenience matches toICS(planToEvents())', () => {
    const wines = SAMPLE_WINES.map((w, i) => ({ ...w, id: `s${i}` }));
    assert.equal(planToICS(wines, TODAY, { now: NOW, mode: 'perBottle' }), toICS(planToEvents(wines, TODAY, { mode: 'perBottle' }), { now: NOW }));
  });
});
