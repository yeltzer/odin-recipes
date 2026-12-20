// Run with: node --test wine-cellar/tests/*.test.mjs
// IndexedDB itself isn't available under Node; transaction behaviour
// (all-or-nothing putMany/replaceAll) is checked in a browser. These cover the
// storage helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { persistStorage, estimateUsage, isQuotaError, uid, db } from '../js/db.js';

const withNavigator = async (nav, fn) => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
  try { return await fn(); } finally {
    if (prev) Object.defineProperty(globalThis, 'navigator', prev); else delete globalThis.navigator;
  }
};

test('storage helpers degrade gracefully without the Storage API', async () => {
  await withNavigator({}, async () => {
    assert.equal(await persistStorage(), false);
    assert.equal(await estimateUsage(), null);
  });
  await withNavigator({ storage: { persist: () => Promise.reject(new Error('x')), estimate: () => Promise.reject(new Error('x')) } }, async () => {
    assert.equal(await persistStorage(), false);
    assert.equal(await estimateUsage(), null);
  });
});

test('persistStorage asks only when not already persistent', async () => {
  let asked = 0;
  const storage = { persisted: async () => false, persist: async () => { asked++; return true; } };
  await withNavigator({ storage }, async () => {
    assert.equal(await persistStorage(), true);
    assert.equal(asked, 1);
    storage.persisted = async () => true;
    assert.equal(await persistStorage(), true);
    assert.equal(asked, 1);
  });
});

test('estimateUsage reports usage, quota and percent', async () => {
  const storage = { estimate: async () => ({ usage: 5e6, quota: 2e9 }), persisted: async () => true };
  await withNavigator({ storage }, async () => {
    assert.deepEqual(await estimateUsage(), { usage: 5e6, quota: 2e9, percent: 0.3, persisted: true });
  });
});

test('isQuotaError recognises quota errors across browsers', () => {
  assert.ok(isQuotaError({ name: 'QuotaExceededError' }));
  assert.ok(isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }));
  assert.ok(isQuotaError({ code: 22 }));
  assert.ok(isQuotaError({ name: 'AbortError', cause: { name: 'QuotaExceededError' } }));
  assert.ok(!isQuotaError({ name: 'DataError' }));
  assert.ok(!isQuotaError(null));
});

test('uid returns unique ids', () => {
  const ids = new Set(Array.from({ length: 1000 }, uid));
  assert.equal(ids.size, 1000);
});

test('db keeps its API and rejects cleanly without IndexedDB', async () => {
  for (const k of ['all', 'get', 'put', 'putMany', 'delete', 'clear', 'getSetting', 'setSetting', 'replaceAll', 'deleteMany', 'deleteWine', 'putWineAndConsumed', 'clearCellar']) {
    assert.equal(typeof db[k], 'function', k);
  }
  await assert.rejects(db.all('wines'), /IndexedDB/);
});
