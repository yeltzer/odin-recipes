// Run with: node --test wine-cellar/tests/*.test.mjs
// eraseEverything() ("Erase all data on this device") against a small in-memory
// IndexedDB stand-in. Node has no IndexedDB and the suite uses no npm packages,
// so FakeIDB below implements just what db.js and idb-keyval need. The browser
// behaviour is checked in tests/e2e/privacy.e2e.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';

// ---------- A minimal IndexedDB ----------
const later = (fn) => setTimeout(fn, 0);

class FakeRequest {
  constructor() { this.result = undefined; this.error = null; this.onsuccess = null; this.onerror = null; }
}

class FakeIDB {
  constructor() { this.dbs = new Map(); this.connections = new Set(); this.failTransactions = false; }

  databases() { return Promise.resolve([...this.dbs.entries()].map(([name, d]) => ({ name, version: d.version }))); }

  open(name, version) {
    const req = new FakeRequest();
    later(() => {
      let data = this.dbs.get(name);
      const created = !data;
      if (created) {
        data = { version: version || 1, stores: new Map() };
        this.dbs.set(name, data);
      }
      const conn = this.connect(name, data);
      req.result = conn;
      if (created) {
        let aborted = false;
        req.transaction = { abort: () => { aborted = true; } };
        req.onupgradeneeded?.({ oldVersion: 0 });
        if (aborted) {
          this.dbs.delete(name);
          this.connections.delete(conn);
          req.result = undefined;
          req.error = Object.assign(new Error('Version change transaction was aborted'), { name: 'AbortError' });
          req.onerror?.({ preventDefault() {} });
          return;
        }
      }
      req.onsuccess?.();
    });
    return req;
  }

  connect(name, data) {
    const idb = this;
    const conn = {
      name,
      closed: false,
      objectStoreNames: { contains: (n) => data.stores.has(n) },
      createObjectStore(n, opts = {}) {
        data.stores.set(n, { keyPath: opts.keyPath, rows: new Map() });
        return { createIndex() {} };
      },
      transaction(names, mode) {
        if (idb.failTransactions) throw Object.assign(new Error('boom'), { name: 'UnknownError' });
        return idb.transaction(data, Array.isArray(names) ? names : [names], mode);
      },
      close() { conn.closed = true; idb.connections.delete(conn); },
    };
    this.connections.add(conn);
    return conn;
  }

  transaction(data, names, mode) {
    let pending = 0;
    let done = false;
    const t = { oncomplete: null, onabort: null, onerror: null, error: null, abort() { done = true; t.onabort?.(); } };
    const check = () => later(() => { if (!done && pending === 0) { done = true; t.oncomplete?.(); } });
    const run = (fn) => {
      if (mode !== 'readwrite' && fn.write) throw new Error('ReadOnlyError');
      const req = new FakeRequest();
      pending++;
      later(() => {
        if (done) return;
        try { req.result = fn(); } catch (err) { req.error = err; pending--; req.onerror?.({ target: req }); t.error = err; t.abort(); return; }
        req.onsuccess?.();
        pending--;
        check();
      });
      return req;
    };
    const w = (fn) => Object.assign(fn, { write: true });
    t.objectStore = (n) => {
      if (!names.includes(n)) throw new Error(`NotFoundError: ${n}`);
      const s = data.stores.get(n);
      return {
        put: (v, k) => run(w(() => { s.rows.set(s.keyPath ? v[s.keyPath] : k, structuredClone(v)); })),
        get: (k) => run(() => structuredClone(s.rows.get(k))),
        getAll: () => run(() => [...s.rows.values()].map((v) => structuredClone(v))),
        getAllKeys: () => run(() => [...s.rows.keys()]),
        delete: (k) => run(w(() => { s.rows.delete(k); })),
        clear: () => run(w(() => { s.rows.clear(); })),
      };
    };
    check();
    return t;
  }

  deleteDatabase(name) {
    const req = new FakeRequest();
    later(() => {
      const open = [...this.connections].filter((c) => c.name === name && !c.closed);
      if (open.length) { req.onblocked?.(); return; }
      this.dbs.delete(name);
      req.onsuccess?.();
    });
    return req;
  }

  /** Test helper: seed a database/store directly. */
  seed(name, store, rows, keyPath) {
    if (!this.dbs.has(name)) this.dbs.set(name, { version: 1, stores: new Map() });
    const d = this.dbs.get(name);
    if (!d.stores.has(store)) d.stores.set(store, { keyPath, rows: new Map() });
    for (const [k, v] of rows) d.stores.get(store).rows.set(k, v);
  }

  rows(name, store) { return [...(this.dbs.get(name)?.stores.get(store)?.rows.keys() || [])]; }
}

class FakeStorage {
  constructor(entries = {}) { this.m = new Map(Object.entries(entries)); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

class FakeCaches {
  constructor(names) { this.names = new Set(names); }
  async keys() { return [...this.names]; }
  async delete(n) { return this.names.delete(n); }
}

let fresh = 0;
/** A fresh copy of db.js (its connection is module state) bound to a fresh FakeIDB. */
async function setup() {
  const idb = new FakeIDB();
  globalThis.indexedDB = idb;
  const mod = await import(`../js/db.js?erase-test=${++fresh}`);
  // Create the app's database the way the app does, then fill it.
  await mod.db.put('wines', { id: 'w1', producer: 'Test' });
  await mod.db.put('consumed', { id: 'c1', wineId: 'w1' });
  await mod.db.setSetting('apiKey', 'sk-ant-secret');
  await mod.db.setSetting('currency', '€');
  await mod.db.setSetting('racks', [{ id: 'r1' }]);
  const env = {
    indexedDB: idb,
    localStorage: new FakeStorage({ 'cellarbook.ocrReady': 'eng+fra', 'other-app.token': 'x' }),
    sessionStorage: new FakeStorage({ 'cellarbook.apiKey': 'sk-session', 'other-app.s': 'y' }),
    caches: new FakeCaches(['cellarbook-shell-v4', 'cellarbook-vendor-1', 'cellarbook-runtime-v3', 'other-app-cache']),
  };
  return { idb, env, mod };
}

test('eraseEverything removes wines, history, every setting (API key included), app storage keys, the OCR cache and non-shell caches', async () => {
  const { idb, env, mod } = await setup();
  idb.seed('keyval-store', 'keyval', [['./eng.traineddata', new Uint8Array(4)], ['./fra.traineddata', new Uint8Array(4)]]);

  const report = await mod.eraseEverything({ env });

  assert.deepEqual(await mod.db.all('wines'), []);
  assert.deepEqual(await mod.db.all('consumed'), []);
  assert.equal(await mod.db.getSetting('apiKey'), null);
  assert.equal(await mod.db.getSetting('currency'), null);
  assert.equal(await mod.db.getSetting('racks'), null);
  assert.deepEqual(report.stores, ['wines', 'consumed', 'settings']);

  assert.deepEqual(report.storageKeys.sort(), ['cellarbook.apiKey', 'cellarbook.ocrReady']);
  assert.equal(env.localStorage.getItem('other-app.token'), 'x', 'other apps on the origin are left alone');
  assert.equal(env.sessionStorage.getItem('other-app.s'), 'y');

  assert.deepEqual(report.ocrCache, { entries: 2, database: 'deleted' });
  assert.equal(idb.dbs.has('keyval-store'), false);

  assert.deepEqual(report.caches.sort(), ['cellarbook-runtime-v3', 'cellarbook-vendor-1']);
  assert.deepEqual((await env.caches.keys()).sort(), ['cellarbook-shell-v4', 'other-app-cache'], 'app shell and other apps kept');
});

test('eraseEverything keeps another app\'s idb-keyval entries (shared origin) and only removes language data', async () => {
  const { idb, env, mod } = await setup();
  idb.seed('keyval-store', 'keyval', [['./eng.traineddata', 1], ['./por.traineddata', 1], ['someone-elses-key', 'keep me']]);
  const report = await mod.eraseEverything({ env });
  assert.deepEqual(report.ocrCache, { entries: 2, database: 'kept' });
  assert.deepEqual(idb.rows('keyval-store', 'keyval'), ['someone-elses-key']);
});

test('eraseEverything never creates the OCR database when it does not exist', async () => {
  const { idb, env, mod } = await setup();
  let report = await mod.eraseEverything({ env });
  assert.deepEqual(report.ocrCache, { entries: 0, database: 'absent' });
  assert.equal(idb.dbs.has('keyval-store'), false);
  // Browsers without indexedDB.databases(): the probe's upgrade is aborted instead.
  idb.databases = undefined;
  report = await mod.eraseEverything({ env });
  assert.deepEqual(report.ocrCache, { entries: 0, database: 'absent' });
  assert.equal(idb.dbs.has('keyval-store'), false, 'probe did not leave an empty database behind');
});

test('eraseEverything reports a held-open OCR database as pending rather than waiting for it', async () => {
  const { idb, env, mod } = await setup();
  idb.seed('keyval-store', 'keyval', [['./eng.traineddata', 1]]);
  // A running OCR worker keeps its connection open.
  const worker = await new Promise((resolve) => { const r = idb.open('keyval-store'); r.onsuccess = () => resolve(r.result); });
  const report = await mod.eraseEverything({ env });
  assert.deepEqual(report.ocrCache, { entries: 1, database: 'pending' });
  assert.deepEqual(idb.rows('keyval-store', 'keyval'), [], 'the language data itself is gone');
  worker.close();
});

test('eraseEverything rejects, and removes nothing else, if the database step fails', async () => {
  const { idb, env, mod } = await setup();
  idb.failTransactions = true;
  await assert.rejects(mod.eraseEverything({ env }), /boom/);
  idb.failTransactions = false;
  assert.equal(await mod.db.getSetting('apiKey'), 'sk-ant-secret');
  assert.equal(env.localStorage.getItem('cellarbook.ocrReady'), 'eng+fra');
  assert.equal((await env.caches.keys()).length, 4);
});

test('eraseEverything copes with missing or blocked storage APIs', async () => {
  const { mod } = await setup();
  const blocked = { get localStorage() { throw new Error('SecurityError'); }, caches: undefined, indexedDB: undefined };
  const report = await mod.eraseEverything({ env: blocked });
  assert.deepEqual(report.storageKeys, []);
  assert.deepEqual(report.ocrCache, { entries: 0, database: 'absent' });
  assert.deepEqual(report.caches, []);
  assert.equal(await mod.db.getSetting('apiKey'), null);
});

test('clearCellar (erase cellar only) still keeps settings', async () => {
  const { mod } = await setup();
  await mod.db.clearCellar();
  assert.deepEqual(await mod.db.all('wines'), []);
  assert.equal(await mod.db.getSetting('apiKey'), 'sk-ant-secret');
});

test.after(() => { delete globalThis.indexedDB; });
