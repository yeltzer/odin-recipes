import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNav, createScrollMemory } from '../js/sheets.js';

/** A browser's history, with go() arriving later as it really does. */
function fakeWindow(hash = '', state = null, before = []) {
  const entries = [...before, { hash, state }];
  let i = entries.length - 1;
  const win = {
    location: { get hash() { return entries[i].hash; } },
    setTimeout, clearTimeout,
    history: {
      get state() { return entries[i].state; },
      pushState(s, _, url) { entries.splice(i + 1, Infinity, { hash: url ?? entries[i].hash, state: s }); i += 1; },
      replaceState(s, _, url) { entries[i] = { hash: url ?? entries[i].hash, state: s }; },
      go(d) { setTimeout(() => { if (entries[i + d]) { i += d; win.fire(); } }, 5); },
    },
    /** A link, or an address typed in. */
    link(to) { entries.splice(i + 1, Infinity, { hash: to, state: null }); i += 1; win.fire(); },
    fire() { win.nav.arrived(); win.nav.arrived(); }, // popstate, then hashchange
    get list() { return entries.map((e, k) => `${k === i ? '>' : ''}${e.hash}${e.state?.sheet ? '+sheet' : ''}`).join(' '); },
  };
  return win;
}
const wait = (ms = 40) => new Promise((r) => { setTimeout(r, ms); });
function app(...args) {
  const win = fakeWindow(...args);
  const s = { win, sheets: 0, keep: false, routes: [] };
  const close = () => { if (s.keep) return false; s.sheets -= 1; return true; };
  win.nav = createNav({
    win, isOpen: () => s.sheets > 0, closeTop: close,
    closeAll: () => { while (s.sheets) if (!close()) return false; return true; },
    route: ({ back }) => s.routes.push(`${win.location.hash}${back ? ' back' : ''}`),
  });
  s.open = () => { s.sheets += 1; win.nav.sync(); };
  s.close = () => { s.sheets -= 1; win.nav.sync(); };
  win.nav.start();
  s.routes.length = 0;
  return s;
}

test('Back closes the sheet and shows no other page', async () => {
  const s = app('#cellar');
  s.open();
  assert.equal(s.win.list, '#cellar >#cellar+sheet');
  s.win.history.go(-1); await wait();
  assert.equal(s.sheets, 0);
  assert.equal(s.win.list, '>#cellar #cellar+sheet');
  assert.deepEqual(s.routes, []);
});

test('sheets closed from the page leave no entry to press Back through', async () => {
  const s = app('#dashboard');
  s.win.link('#cellar');
  for (let k = 0; k < 3; k++) { s.open(); s.close(); await wait(); }
  s.open(); s.close(); s.open(); s.close(); await wait(); // faster than the browser steps back
  assert.match(s.win.list, /^#dashboard >#cellar/);
  s.win.history.go(-1); await wait();
  assert.equal(s.routes.at(-1), '#dashboard back');
  // Forward lands on the page, and on the closed sheet's entry not at all.
  s.win.history.go(1); await wait(); s.win.history.go(1); await wait();
  assert.match(s.win.list, /^#dashboard >#cellar/);
});

test('a sheet opened before the last one’s entry is gone still gets its own', async () => {
  const s = app('#cellar');
  s.open(); s.close(); s.open(); await wait();
  assert.equal(s.win.list, '#cellar >#cellar+sheet');
});

test('keeping the typing puts the address back, whatever was pressed', async () => {
  const s = app('#dashboard');
  s.win.link('#cellar'); s.open(); s.keep = true;
  s.win.history.go(-1); await wait();
  assert.equal(s.win.list, '#dashboard #cellar >#cellar+sheet');
  s.win.history.go(-2); await wait();
  assert.equal(s.win.list, '#dashboard #cellar >#cellar+sheet');
  s.win.link('#history'); await wait();
  assert.equal(s.win.list, '#dashboard #cellar >#cellar+sheet #history');
  assert.equal(s.sheets, 1);
  assert.deepEqual(s.routes, ['#cellar'], 'no other page was shown');
});

test('Back with one sheet on another closes only the top one', async () => {
  const s = app('#add');
  s.open(); s.open();
  s.win.history.go(-1); await wait();
  assert.equal(s.sheets, 1);
  assert.equal(s.win.list, '#add >#add+sheet');
});

test('going to a page from a sheet takes the place of the sheet’s entry', async () => {
  const s = app('#cellar');
  s.open(); s.sheets = 0;
  s.win.nav.navigate('#cellar/map'); s.win.nav.sync(); await wait();
  assert.equal(s.win.list, '#cellar >#cellar/map');
  // Asked for while a step back is under way: done after it.
  s.open(); s.close();
  let shown = false;
  s.win.nav.navigate('#history', () => { shown = true; }); await wait();
  assert.ok(shown);
  assert.equal(s.win.list, '#cellar #cellar/map >#history');
});

test('a reload with a sheet open steps off its entry', async () => {
  const s = app('#cellar', { i: 1, sheet: true }, [{ hash: '#cellar', state: { i: 0 } }]);
  await wait();
  assert.equal(s.win.list, '>#cellar #cellar+sheet');
});

test('a sheet’s entry with nothing before it becomes an ordinary one', async () => {
  const s = app('#cellar', { i: 1, sheet: true });
  await wait(1100);
  s.open();
  assert.equal(s.win.list, '#cellar >#cellar+sheet');
});

test('the start page has its own address, so its tab adds nothing to go back through', () => {
  assert.equal(app('').win.list, '>#dashboard');
});

test('scroll positions are kept per page until forgotten', () => {
  const m = createScrollMemory();
  m.save('cellar', 300); m.save('history', 20); m.save('', 5);
  assert.equal(m.get('cellar'), 300);
  assert.equal(m.get('add'), 0);
  m.forget('cellar');
  assert.deepEqual([m.get('cellar'), m.get('history')], [0, 20]);
  m.forget();
  assert.equal(m.get('history'), 0);
});
