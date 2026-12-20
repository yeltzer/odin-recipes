// Date handling west of Greenwich, where "2025-01-01" parsed as UTC is still 2024 locally.
// Each test file runs in its own process, so setting TZ here doesn't affect the others.
process.env.TZ = 'America/Los_Angeles';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimateWindow, buildPlan, parseLocalDate, quarterOf } from '../js/windows.js';

const tzActive = new Date(2026, 0, 1).getTimezoneOffset() > 0;

test('timezone override is active', { skip: !tzActive && 'TZ not supported here' }, () => {
  assert.ok(tzActive);
});

test('an NV purchase on 1 Jan is dated to that year, not the previous one', { skip: !tzActive }, () => {
  const w = estimateWindow({ appellation: 'Champagne', type: 'Sparkling', vintage: '', purchaseDate: '2025-01-01' }, new Date(2026, 5, 1));
  assert.equal(w.from, 2025);
  assert.equal(w.to, 2029);
});

test('date-only strings are local dates', { skip: !tzActive }, () => {
  const d = parseLocalDate('2026-10-01');
  assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate()], [2026, 9, 1]);
  assert.deepEqual(quarterOf('2026-10-01'), { year: 2026, q: 4 });
});

test('a bottle opened on the first day of the quarter counts towards that quarter', { skip: !tzActive }, () => {
  const today = new Date(2026, 11, 20);
  const wine = { id: 'w', quantity: 11, drinkFrom: 2020, drinkBy: 2029 };
  const plan = buildPlan([wine], today, { consumed: [{ wineId: 'w', date: '2026-10-01', qty: 1 }] });
  assert.equal(plan.totals.thisQ, 0);
});
