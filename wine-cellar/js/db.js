// Tiny IndexedDB wrapper. Everything stays on this device.
const DB_NAME = 'wine-cellar';
const DB_VERSION = 1;
const STORES = ['wines', 'consumed', 'settings'];
let dbPromise;

/** Friendlier errors for the failures people actually hit. */
function wrapError(err) {
  if (!err) return new Error('The database operation failed.');
  if (isQuotaError(err)) {
    const e = new Error('Storage is full. Remove some label photos or export a backup and free up space on this device.');
    e.name = 'QuotaExceededError';
    e.cause = err;
    return e;
  }
  return err;
}

/** True for "out of storage" errors from any browser. */
export function isQuotaError(err) {
  return !!err && (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED' || err.code === 22
    || err.cause?.name === 'QuotaExceededError');
}

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { reject(new Error('This browser has no local database (IndexedDB).')); return; }
      let req;
      try {
        req = indexedDB.open(DB_NAME, DB_VERSION);
      } catch (err) {
        reject(err); // e.g. SecurityError in some private modes
        return;
      }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('wines')) db.createObjectStore('wines', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('consumed')) {
          const s = db.createObjectStore('consumed', { keyPath: 'id' });
          s.createIndex('wineId', 'wineId');
        }
        if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings');
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab (with a newer version of the app) wants to upgrade:
        // close so we don't block it, and reopen on the next call.
        db.onversionchange = () => { db.close(); dbPromise = null; };
        // The browser closed the connection (storage cleared, disk error).
        db.onclose = () => { dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('Could not open the local database.'));
      // An older tab is holding the database open; the open completes once it
      // closes (our own tabs close on versionchange), so just tell the user.
      req.onblocked = () => {
        if (typeof dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          dispatchEvent(new CustomEvent('cellarbook:db-blocked'));
        }
      };
    }).catch((err) => { dbPromise = null; throw err; });
  }
  return dbPromise;
}

/**
 * Run `fn(stores, t)` in one transaction over one or more stores. Resolves with
 * fn's (awaited) result only after the transaction commits; rejects, and rolls
 * back everything, if fn throws, a request fails, or the transaction aborts.
 * `stores` is a store name or an array; `fn` gets one store or an object of stores.
 */
async function tx(stores, mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    let t;
    try {
      t = db.transaction(stores, mode);
    } catch (err) {
      // InvalidStateError if the connection closed under us.
      if (err?.name === 'InvalidStateError') dbPromise = null;
      reject(wrapError(err));
      return;
    }
    const names = Array.isArray(stores) ? stores : [stores];
    const handles = Array.isArray(stores) ? Object.fromEntries(names.map((n) => [n, t.objectStore(n)])) : t.objectStore(stores);
    let failure = null;
    let settled = false;
    const fail = (err) => {
      if (!failure) failure = err;
      try { t.abort(); } catch { /* already finished */ }
    };
    let fnP;
    try {
      fnP = Promise.resolve(fn(handles, t));
    } catch (err) {
      fnP = Promise.reject(err);
    }
    fnP.catch(fail);
    t.oncomplete = () => {
      if (settled) return;
      settled = true;
      // Resolve with fn's own result, even if it settles after the commit.
      if (failure) reject(wrapError(failure)); else fnP.then(resolve, (err) => reject(wrapError(err)));
    };
    t.onabort = () => {
      if (settled) return;
      settled = true;
      reject(wrapError(failure || t.error || new Error('The database transaction was aborted.')));
    };
    // onerror bubbles from requests; the transaction then aborts and onabort reports it.
    t.onerror = (e) => { if (!failure) failure = e.target?.error || t.error; };
  });
}

const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const db = {
  all: (store) => tx(store, 'readonly', (s) => reqP(s.getAll())),
  get: (store, id) => tx(store, 'readonly', (s) => reqP(s.get(id))),
  put: (store, value) => tx(store, 'readwrite', (s) => { s.put(value); return value; }),
  /** All-or-nothing: if any value is rejected (e.g. missing id), none are written. */
  putMany: (store, values) => tx(store, 'readwrite', (s) => { values.forEach((v) => s.put(v)); return values.length; }),
  delete: (store, id) => tx(store, 'readwrite', (s) => { s.delete(id); }),
  /** Delete several keys in one transaction. */
  deleteMany: (store, ids) => tx(store, 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); return ids.length; }),
  clear: (store) => tx(store, 'readwrite', (s) => { s.clear(); }),
  getSetting: (key, fallback = null) => tx('settings', 'readonly', (s) => reqP(s.get(key))).then((v) => (v === undefined ? fallback : v)),
  setSetting: (key, value) => tx('settings', 'readwrite', (s) => { s.put(value, key); }),
  /**
   * Replace all wines and history in one transaction (for restoring a backup).
   * If anything fails, the existing data is left untouched.
   */
  replaceAll: ({ wines = [], consumed = [] }) => tx(['wines', 'consumed'], 'readwrite', (s) => {
    s.wines.clear();
    s.consumed.clear();
    wines.forEach((w) => s.wines.put(w));
    consumed.forEach((c) => s.consumed.put(c));
    return { wines: wines.length, consumed: consumed.length };
  }),
  /** Delete a wine and its history entries together. */
  deleteWine: (id, consumedIds = []) => tx(['wines', 'consumed'], 'readwrite', (s) => {
    s.wines.delete(id);
    consumedIds.forEach((c) => s.consumed.delete(c));
  }),
  /** Save a wine and a history entry together (opening a bottle, or undoing it). */
  putWineAndConsumed: (wine, entry, { removeEntry = false } = {}) => tx(['wines', 'consumed'], 'readwrite', (s) => {
    s.wines.put(wine);
    if (removeEntry) s.consumed.delete(entry.id ?? entry); else s.consumed.put(entry);
    return wine;
  }),
  /**
   * Erase wines and history (settings are kept) in one transaction. For "erase
   * all data on this device" use eraseEverything(), which also removes settings
   * (API key included), the OCR language cache and the app's other caches.
   */
  clearCellar: () => tx(['wines', 'consumed'], 'readwrite', (s) => { s.wines.clear(); s.consumed.clear(); }),
};
export { STORES };

// ---------- Erase everything on this device ----------

/** Prefix of the app's Cache Storage caches (sw.js uses the same one). */
export const CACHE_PREFIX = 'cellarbook-';
/** The offline app shell (code, styles, icons): no personal data, kept by eraseEverything. */
const SHELL_CACHE_PREFIX = `${CACHE_PREFIX}shell-`;
/** Prefix of the app's own localStorage / sessionStorage keys. */
export const STORAGE_PREFIX = 'cellarbook.';
/**
 * tesseract.js keeps downloaded language data in idb-keyval's default database,
 * under "<cachePath>/<lang>.traineddata" (cachePath defaults to ".").
 */
export const OCR_CACHE_DB = 'keyval-store';
const OCR_CACHE_STORE = 'keyval';
const isOcrCacheKey = (k) => typeof k === 'string' && /^\.\/[a-z0-9_]+\.traineddata$/i.test(k);
const OCR_DELETE_WAIT_MS = 3000;

function removePrefixed(storage, prefix) {
  const removed = [];
  try {
    if (!storage) return removed;
    const keys = [];
    for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
    for (const k of keys) {
      if (typeof k === 'string' && k.startsWith(prefix)) { storage.removeItem(k); removed.push(k); }
    }
  } catch { /* storage blocked (private mode, sandbox) */ }
  return removed;
}

/**
 * Open an existing database without ever creating it: if it doesn't exist the
 * upgrade is aborted, so a later idb-keyval open still sets up its own store.
 * Resolves the connection, or null if the database doesn't exist.
 */
function openExisting(idb, name) {
  return new Promise((resolve, reject) => {
    let req;
    try { req = idb.open(name); } catch (err) { reject(err); return; }
    let missing = false;
    req.onupgradeneeded = () => { missing = true; try { req.transaction.abort(); } catch { /* gone */ } };
    req.onsuccess = () => {
      if (missing) { req.result.close(); resolve(null); return; }
      resolve(req.result);
    };
    req.onerror = (e) => {
      if (missing) { e?.preventDefault?.(); resolve(null); return; }
      reject(req.error);
    };
  });
}

/**
 * Remove the OCR language cache: tesseract.js's entries in idb-keyval's database,
 * then the database itself if nothing else is in it (on a shared origin another
 * app may use idb-keyval too, so its entries are left alone).
 * Resolves { entries, database: 'absent' | 'deleted' | 'kept' | 'pending' }.
 */
async function eraseOcrCache(idb) {
  if (!idb) return { entries: 0, database: 'absent' };
  if (typeof idb.databases === 'function') {
    const list = await idb.databases().catch(() => null);
    if (list && !list.some((d) => d.name === OCR_CACHE_DB)) return { entries: 0, database: 'absent' };
  }
  const conn = await openExisting(idb, OCR_CACHE_DB);
  if (!conn) return { entries: 0, database: 'absent' };
  let entries = 0;
  let remaining = 0;
  try {
    if (conn.objectStoreNames.contains(OCR_CACHE_STORE)) {
      [entries, remaining] = await new Promise((resolve, reject) => {
        const t = conn.transaction(OCR_CACHE_STORE, 'readwrite');
        const store = t.objectStore(OCR_CACHE_STORE);
        let counts = [0, 0];
        const keysReq = store.getAllKeys();
        keysReq.onsuccess = () => {
          const keys = keysReq.result || [];
          const ours = keys.filter(isOcrCacheKey);
          ours.forEach((k) => store.delete(k));
          counts = [ours.length, keys.length - ours.length];
        };
        t.oncomplete = () => resolve(counts);
        t.onabort = t.onerror = () => reject(t.error || new Error('Could not clear the text-recognition cache.'));
      });
    }
  } finally {
    conn.close();
  }
  if (remaining > 0) return { entries, database: 'kept' };
  // A running OCR worker holds the database open; the browser deletes it once
  // that closes. Don't wait for that.
  const database = await new Promise((resolve) => {
    let req;
    try { req = idb.deleteDatabase(OCR_CACHE_DB); } catch { resolve('kept'); return; }
    const timer = setTimeout(() => resolve('pending'), OCR_DELETE_WAIT_MS);
    req.onsuccess = () => { clearTimeout(timer); resolve('deleted'); };
    req.onerror = () => { clearTimeout(timer); resolve('kept'); };
    req.onblocked = () => { clearTimeout(timer); resolve('pending'); };
  });
  return { entries, database };
}

/**
 * Erase all of this app's data on this device:
 *  - every wine, history entry and setting (the Anthropic API key, consent,
 *    currency, storage units, value history…), in one transaction;
 *  - the app's localStorage and sessionStorage keys ("cellarbook.*");
 *  - the OCR language data tesseract.js cached in IndexedDB;
 *  - the app's Cache Storage caches except the offline app shell (code only),
 *    so the app still opens offline afterwards. That includes the label reader's
 *    downloaded models (js/paddle.js MODEL_CACHE).
 * Other apps' data on a shared origin is never touched.
 *
 * The database step comes first and is all-or-nothing: if it fails, this
 * rejects and nothing else is removed. The cleanup steps after it are
 * best-effort; their outcome is in the result:
 *   { stores, storageKeys, ocrCache: { entries, database } | { error }, caches | { error } }
 * Call terminateOcr() (label.js) first so a running OCR worker isn't holding
 * the language cache open. Reload the page afterwards to reset in-memory state.
 *
 * `env` lets tests supply indexedDB, caches, localStorage and sessionStorage.
 */
export async function eraseEverything({ env = globalThis } = {}) {
  await tx(STORES, 'readwrite', (s) => { STORES.forEach((n) => s[n].clear()); });
  const storageKeys = [
    ...removePrefixed(safeGet(env, 'localStorage'), STORAGE_PREFIX),
    ...removePrefixed(safeGet(env, 'sessionStorage'), STORAGE_PREFIX),
  ];
  const ocrCache = await eraseOcrCache(safeGet(env, 'indexedDB')).catch((err) => ({ error: String(err?.message || err) }));
  let caches = [];
  try {
    const cs = safeGet(env, 'caches');
    if (cs) {
      const names = (await cs.keys()).filter((k) => k.startsWith(CACHE_PREFIX) && !k.startsWith(SHELL_CACHE_PREFIX));
      await Promise.all(names.map((k) => cs.delete(k)));
      caches = names;
    }
  } catch (err) {
    caches = { error: String(err?.message || err) };
  }
  return { stores: [...STORES], storageKeys, ocrCache, caches };
}

/** Read a global that may throw on access (localStorage in a sandboxed iframe). */
function safeGet(env, key) {
  try { return env?.[key]; } catch { return undefined; }
}

/**
 * Ask the browser not to evict our data under storage pressure. Safe to call
 * repeatedly. Resolves true if storage is (now) persistent, false if refused or
 * unsupported. Best called after a user action such as adding a wine; some
 * browsers only grant it to installed or frequently used sites.
 */
export async function persistStorage() {
  try {
    const s = globalThis.navigator?.storage;
    if (!s?.persist) return false;
    if (s.persisted && (await s.persisted())) return true;
    return await s.persist();
  } catch {
    return false;
  }
}

/**
 * How much space the app uses. Resolves { usage, quota, percent, persisted }
 * in bytes, or null if the browser can't tell.
 */
export async function estimateUsage() {
  try {
    const s = globalThis.navigator?.storage;
    if (!s?.estimate) return null;
    const { usage = 0, quota = 0 } = await s.estimate();
    const persisted = s.persisted ? await s.persisted() : false;
    return { usage, quota, percent: quota ? Math.round((usage / quota) * 1000) / 10 : null, persisted };
  } catch {
    return null;
  }
}
