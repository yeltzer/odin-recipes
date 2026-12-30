// Advice around New Year: rough years ease over some months, exact years don't.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readiness, buildPlan, effectiveWindow, windowEdge, bottlesByDrinkBy, isPastWindow, scheduleBottles } from '../js/windows.js';
import { pickTonight, pickReason } from '../js/picks.js';
import { planToEvents } from '../js/ics.js';

const START_TZ = process.env.TZ;
const base = { id: 'k', producer: 'Kim Crawford', name: 'Sauvignon Blanc', type: 'White', vintage: 2024, quantity: 1 };
const REF = { ...base, refId: 'nz-kim', refConf: 'high', refFrom: 2024, refTo: 2026, refPeak: 2025 };
const KINDS = {
  reference: REF,
  claude: { ...base, drinkFrom: 2024, drinkBy: 2026, windowSource: 'claude' },
  'typed start, estimated end': { ...base, name: 'Sauvignon Blanc', drinkFrom: 2024 },
};
const EXACT = ['manual', 'import', 'web'].map((windowSource) => ({ ...base, drinkFrom: 2024, drinkBy: 2026, windowSource }));
const say = (w, now, food = 'fish') => { const [p] = pickTonight([w], { now, food }); return p ? pickReason(p, { now, food }) : ''; };
const bucketOf = (w, now) => Object.entries(buildPlan([w], now).totals).filter(([, n]) => n).map(([k]) => k).join();
const everything = (w, now) => [readiness(w, now), say(w, now), bucketOf(w, now)];

for (const tz of ['UTC', 'America/Los_Angeles', 'Pacific/Auckland', 'Pacific/Kiritimati', 'Asia/Kolkata']) {
  describe(`in ${tz}`, () => {
    const inTz = (fn) => () => { process.env.TZ = tz; try { fn(); } finally { if (START_TZ == null) delete process.env.TZ; else process.env.TZ = START_TZ; } };

    test('the end of a rough window: same advice on 30 Dec, 31 Dec, 1 Jan and in spring', inTz(() => {
      for (const w of [KINDS.reference, KINDS.claude]) {
        const dec = everything(w, new Date(2026, 11, 30, 18));
        assert.equal(dec[0], 'late');
        assert.match(dec[1], /ends around 2026, give or take some months\. Best opened soon/);
        assert.equal(dec[2], 'thisQ');
        for (const d of [new Date(2026, 11, 31, 23, 59, 59), new Date(2027, 0, 1), new Date(2027, 0, 2, 18), new Date(2027, 3, 10), new Date(2027, 5, 30, 23, 59)]) assert.deepEqual(everything(w, d), dec, String(d));
        const jul = everything(w, new Date(2027, 6, 1));
        assert.deepEqual([jul[0], jul[2]], ['past', 'overdue']);
        assert.match(jul[1], /probably closed around 2026/);
      }
    }));

    test('the start of a rough window eases too', inTz(() => {
      const w = { ...REF, vintage: 2020, refFrom: 2027, refTo: 2035, refPeak: 2031 };
      const dec = everything(w, new Date(2026, 11, 30, 18));
      assert.equal(dec[0], 'approaching');
      assert.match(dec[1], /opens around 2027, give or take some months\. A little early, but fine to open/);
      for (const d of [new Date(2027, 0, 1), new Date(2027, 2, 31, 23)]) assert.deepEqual(everything(w, d).slice(0, 2), dec.slice(0, 2));
      assert.notEqual(bucketOf(w, new Date(2027, 0, 1)), 'thisQ', 'not planned for a quarter in which it is only nearly ready');
      assert.equal(readiness(w, new Date(2027, 3, 1)), 'ready');
      // And a year earlier: Hold doesn't end at New Year.
      assert.equal(readiness(w, new Date(2025, 11, 31)), 'too-young');
      assert.equal(readiness(w, new Date(2026, 0, 1)), 'too-young');
      assert.equal(readiness(w, new Date(2026, 3, 1)), 'approaching');
    }));

    test('years typed, imported or published are exact to the day', inTz(() => {
      for (const w of EXACT) {
        assert.equal(readiness(w, new Date(2026, 11, 31, 23, 59, 59)), 'late');
        assert.equal(readiness(w, new Date(2027, 0, 1)), 'past');
        assert.equal(bucketOf(w, new Date(2027, 0, 1)), 'overdue');
        assert.equal(windowEdge(effectiveWindow(w), new Date(2026, 11, 31)), '');
        const later = { ...w, drinkFrom: 2027, drinkBy: 2030 };
        assert.equal(readiness(later, new Date(2026, 11, 31, 23)), 'approaching');
        assert.notEqual(readiness(later, new Date(2027, 0, 1)), 'approaching');
      }
    }));
  });
}

test('status, plan, calendar and the closing-years chart agree every day for two years', () => {
  const wines = [...Object.values(KINDS), ...EXACT, { ...REF, refFrom: 2026, refTo: 2027 }];
  for (let i = 0; i < 730; i++) {
    const now = new Date(2026, 5, 1 + i, 9);
    for (const w of wines) {
      const past = readiness(w, now) === 'past';
      assert.equal(isPastWindow(effectiveWindow(w, now), now), past);
      assert.equal(bucketOf(w, now) === 'overdue', past);
      assert.equal(planToEvents([w], now).some((e) => e.kind === 'asap'), past);
      assert.equal(bottlesByDrinkBy([w], now)[0][0] < now.getFullYear(), past, `chart ${now}`);
      if (['too-young', 'approaching'].includes(readiness(w, now))) assert.notEqual(bucketOf(w, now), 'thisQ');
    }
  }
});

test('only the estimated end of a half-typed window is rough; the years shown never change', () => {
  const half = effectiveWindow({ ...base, drinkFrom: 2025 }, new Date(2026, 5, 1));
  assert.deepEqual([half.softFrom, half.softTo], [false, true]);
  const w = effectiveWindow(REF, new Date(2027, 1, 1));
  assert.deepEqual([w.from, w.to, w.softFrom, w.softTo], [2024, 2026, true, true]);
});

test('a non-vintage wine is ready when it is bought, also in January', () => {
  const nv = { type: 'Sparkling', appellation: 'Champagne', vintage: '', quantity: 1 };
  for (const w of [nv, { ...nv, purchaseDate: '2027-01-03' }]) assert.ok(['ready', 'peak'].includes(readiness(w, new Date(2027, 0, 5))));
});

test('bottles in the months after a rough last year are all due now, and the calendar says "around"', () => {
  const now = new Date(2027, 0, 10, 9);
  assert.ok(scheduleBottles({ ...REF, quantity: 3 }, now).every((d) => +d === +now));
  assert.match(planToEvents([REF], now)[0].description, /window closes around 2026/);
  assert.match(planToEvents([REF], new Date(2027, 7, 1))[0].description, /window closed around 2026/);
});
