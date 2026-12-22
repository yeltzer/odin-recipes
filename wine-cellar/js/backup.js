// Automatic backup to a private GitHub repository the person owns, with a key they make for
// just that repository. No server of ours is involved: this talks to api.github.com only.
//
//   cellar.json          everything except the photos (js/app.js backupData)
//   photos/<sha256>.txt  one label photo each, as a data: URL (text, so many fit in one request)
//
// Every change is one commit, so older versions stay available. Rules that protect a good backup:
//   - an empty cellar is never uploaded;
//   - a backup this device didn't write is never overwritten without asking (`choose`);
//   - a public repository is refused, every time.

const API = 'https://api.github.com';
const FILE = 'cellar.json';
const PHOTO_PATH = /^photos\/[0-9a-f]{64}\.txt$/;
const PHOTO_BATCH_CHARS = 3_000_000; // per request
const TIMEOUT_MS = 60_000;

export class BackupError extends Error {
  constructor(code, message) { super(message); this.name = 'BackupError'; this.code = code; }
}
const fail = (code, message) => { throw new BackupError(code, message); };

/** "owner/name" from that or a github.com address; '' if it is neither. */
export function parseRepo(s) {
  const m = String(s || '').trim().replace(/^(https?:\/\/)?(www\.)?github\.com\//i, '').replace(/\/+$/, '').replace(/\.git$/i, '')
    .match(/^([a-z\d](?:[a-z\d-]{0,38}))\/([\w.-]{1,100})$/i);
  return m && !/^\.{1,2}$/.test(m[2]) ? `${m[1]}/${m[2]}` : '';
}

/** Why this key can't be used, or ''. Only keys that can be limited to one repository are taken. */
export function tokenProblem(t) {
  if (!t) return 'Paste the access key you made on GitHub.';
  if (/^gh[a-z]_/.test(t)) return 'That is a classic key, which can open every repository you have. Make a fine-grained one, limited to your backup repository.';
  if (!/^github_pat_\w{20,300}$/.test(t)) return 'That doesn’t look like a GitHub access key. It starts with “github_pat_”.';
  return '';
}

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

/** Split a backup into its JSON (photos replaced by paths) and the photos by path. */
export async function packBackup(data) {
  const photos = new Map();
  const strip = async (o) => {
    if (typeof o?.photo !== 'string' || !o.photo.startsWith('data:')) return o;
    const path = `photos/${await sha256(o.photo)}.txt`;
    photos.set(path, o.photo);
    return { ...o, photo: path };
  };
  const { exportedAt, ...rest } = data; // the time would make every backup look like a change
  const out = { ...rest };
  for (const k of ['wines', 'consumed']) out[k] = await Promise.all((data[k] || []).map(strip));
  // One field per line: git stores and shows small changes as small changes.
  const json = JSON.stringify(out, null, 1);
  return { json, photos, hash: await sha256(json) };
}

/** Put photos back; one that can't be found is left out rather than failing the restore. */
export function unpackBackup(data, photos) {
  const fill = (o) => {
    if (!o || typeof o !== 'object' || !PHOTO_PATH.test(o.photo || '')) return o;
    const { photo, ...rest } = o;
    return photos.has(photo) ? { ...rest, photo: photos.get(photo) } : rest;
  };
  const list = (v) => (Array.isArray(v) ? v.map(fill) : v);
  return { ...data, wines: list(data.wines), consumed: list(data.consumed) };
}
const photoPaths = (data) => [...new Set([...(data.wines || []), ...(data.consumed || [])]
  .map((o) => o?.photo).filter((p) => typeof p === 'string' && PHOTO_PATH.test(p)))];

/** The few GitHub calls needed. `signal` stops them all (Disconnect, Erase everything). */
export function githubClient({ token, repo, signal, fetch: fetchFn = (...a) => fetch(...a) }) {
  const base = `${API}/repos/${repo}`;
  async function call(method, path, { body, raw = false, ok = [] } = {}) {
    const ctl = new AbortController();
    const stop = () => ctl.abort();
    if (signal?.aborted) fail('stopped', 'Backup stopped.');
    signal?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, TIMEOUT_MS);
    try {
      let res;
      try {
        res = await fetchFn(base + path, {
          method,
          headers: {
            Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: ctl.signal,
        });
        if (res.ok) return raw ? await res.text() : await res.json();
      } catch {
        if (signal?.aborted) fail('stopped', 'Backup stopped.');
        fail('offline', 'Couldn’t reach GitHub.');
      }
      if (ok.includes(res.status)) return { status: res.status };
      const { status } = res;
      if (status === 401) fail('auth', 'GitHub didn’t accept the access key. It may have expired or been deleted: make a new one and connect again.');
      if (status === 429 || (status === 403 && (res.headers.get('x-ratelimit-remaining') === '0' || res.headers.get('retry-after')))) fail('busy', 'GitHub is asking to slow down. The app will try again later.');
      if (status === 403) fail('write', 'The access key isn’t allowed to save to that repository. Give it “Contents: Read and write”.');
      if (status === 404) fail('missing', `Can’t find ${repo} with that key. Check the name, and that the key covers this repository with “Contents: Read and write”.`);
      if (status === 409 || status === 422) fail('conflict', 'The backup changed while saving.');
      return fail('server', `GitHub had a problem (${status}). The app will try again later.`);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
    }
  }

  /** The newest state: { branch, commit, tree, files: Map(path → sha) }; commit is null in an empty repository. */
  async function head() {
    const info = await call('GET', '');
    if (info.private !== true) fail('public', `${repo} is public, so anyone could read your cellar. Make it private on GitHub, or use another repository.`);
    if (info.archived) fail('write', `${repo} is archived on GitHub, so nothing can be saved to it.`);
    const branch = info.default_branch || 'main';
    const ref = await call('GET', `/git/ref/heads/${encodeURIComponent(branch)}`, { ok: [404, 409] });
    if (!ref.object) return { branch, commit: null, tree: null, files: new Map() };
    return { branch, ...(await at(ref.object.sha)) };
  }
  async function at(commit) {
    const c = await call('GET', `/git/commits/${commit}`);
    const t = await call('GET', `/git/trees/${c.tree.sha}?recursive=1`);
    return { commit, tree: c.tree.sha, files: new Map(t.tree.filter((e) => e.type === 'blob').map((e) => [e.path, e.sha])) };
  }
  /** GitHub's low-level calls refuse a repository without a first commit: make one. */
  const initialise = () => call('PUT', '/contents/README.md', { body: {
    message: 'Set up cellar backup',
    content: btoa('# Cellar backup\n\nWritten by the Cellarbook app. To get your cellar back, open the app and use Settings > Automatic backup.\n'),
  } });

  /**
   * Save as one commit. `onCommit(blob)` runs just before it becomes the newest version, so that
   * a lost reply isn't mistaken later for another device's change.
   */
  async function save({ json, photos }, at0, { message, onCommit = async () => {}, onProgress = () => {} }) {
    let h = at0;
    if (!h.commit) { await initialise(); h = await head(); }
    const missing = [...photos].filter(([p]) => !h.files.has(p));
    const gone = [...h.files.keys()].filter((p) => PHOTO_PATH.test(p) && !photos.has(p));
    const file = (path, content) => ({ path, mode: '100644', type: 'blob', content });
    let tree = h.tree;
    let done = 0;
    while (missing.length) {
      const batch = [];
      let size = 0;
      do { const [p, v] = missing.shift(); batch.push(file(p, v)); size += v.length; } while (missing.length && size + missing[0][1].length < PHOTO_BATCH_CHARS);
      tree = (await call('POST', '/git/trees', { body: { base_tree: tree, tree: batch } })).sha;
      done += batch.length;
      onProgress(done, done + missing.length);
    }
    const last = await call('POST', '/git/trees', { body: { base_tree: tree, tree: [file(FILE, json), ...gone.map((path) => ({ path, mode: '100644', type: 'blob', sha: null }))] } });
    const blob = last.tree.find((e) => e.path === FILE)?.sha;
    if (!blob) fail('server', 'GitHub didn’t confirm the backup. The app will try again later.');
    const commit = await call('POST', '/git/commits', { body: { message, tree: last.sha, parents: [h.commit] } });
    await onCommit(blob);
    if (signal?.aborted) fail('stopped', 'Backup stopped.');
    await call('PATCH', `/git/refs/heads/${encodeURIComponent(h.branch)}`, { body: { sha: commit.sha, force: false } });
    return { blob, commit: commit.sha };
  }

  /** Read a version back, photos included. */
  async function load(h, onProgress = () => {}) {
    const sha = h.files.get(FILE);
    if (!sha) fail('missing', 'There’s no cellar backup in that repository yet.');
    let data;
    try { data = JSON.parse(await call('GET', `/git/blobs/${sha}`, { raw: true })); } catch (err) {
      if (err instanceof BackupError) throw err;
      fail('damaged', 'That backup can’t be read. Try an older version.');
    }
    if (!data || typeof data !== 'object') fail('damaged', 'That backup can’t be read. Try an older version.');
    const paths = photoPaths(data).filter((p) => h.files.has(p));
    const photos = new Map();
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(6, paths.length) }, async () => {
      while (next < paths.length) {
        const p = paths[next++];
        photos.set(p, await call('GET', `/git/blobs/${h.files.get(p)}`, { raw: true }));
        onProgress(photos.size, paths.length);
      }
    }));
    return unpackBackup(data, photos);
  }

  /** The latest versions, newest first: [{ commit, date, message }]. */
  const versions = async () => (await call('GET', `/commits?path=${FILE}&per_page=30`))
    .map((c) => ({ commit: c.sha, date: c.commit?.committer?.date || '', message: String(c.commit?.message || '').split('\n')[0] }));

  return { head, at, save, load, versions };
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const RETRY_MS = 5 * 60_000;
// Worth trying again by itself; anything else needs the person.
const TRANSIENT = new Set(['offline', 'busy', 'server']);

/**
 * Runs the backups.
 * @param store   { get(): config|null, set(config|null) }: where the connection is kept
 * @param collect () => backup data, read fresh from the database
 * config: { token, repo, linked, lastBlob, pendingBlob, lastHash, lastAt, errorCode, error, dirtySince }
 *   linked: this device may overwrite the backup there (it wrote or restored it)
 */
export function createBackup({ store, collect, onStatus = () => {}, fetch: fetchFn, delayMs = 4000, retryMs = RETRY_MS, isOnline = () => navigator.onLine !== false }) {
  let ctl = new AbortController();
  let timer = 0;
  let queue = Promise.resolve();
  let progress = '';

  const client = (cfg) => githubClient({ token: cfg.token, repo: cfg.repo, signal: ctl.signal, ...(fetchFn ? { fetch: fetchFn } : {}) });
  /** Change the stored connection, but never bring back one that was removed or replaced meanwhile. */
  async function update(cfg, patch) {
    const cur = await store.get();
    if (ctl.signal.aborted || !cur || cur.token !== cfg.token || cur.repo !== cfg.repo) fail('stopped', 'Backup stopped.');
    const next = { ...cur, ...patch };
    await store.set(next);
    return next;
  }
  const show = (text) => { progress = text; onStatus(); };
  /** One at a time, across tabs too. */
  const exclusive = (fn) => {
    const run = () => (globalThis.navigator?.locks ? navigator.locks.request('cellarbook-backup', fn) : fn());
    const p = queue.then(run, run);
    queue = p.catch(() => {});
    return p.finally(() => show(''));
  };
  const isEmpty = (d) => !d.wines.length && !d.consumed.length;

  async function saveNow({ takeOver = false } = {}) {
    let cfg = await store.get();
    if (!cfg || (!cfg.linked && !takeOver)) return 'off';
    const data = await collect();
    if (isEmpty(data)) return 'empty';
    const packed = await packBackup(data);
    if (cfg.linked && !takeOver && packed.hash === cfg.lastHash) {
      if (cfg.error || cfg.dirtySince) await update(cfg, { error: '', errorCode: '', dirtySince: '' });
      return 'same';
    }
    try {
      show('Backing up…');
      const gh = client(cfg);
      const h = await gh.head();
      const there = h.files.get('cellar.json');
      if (there && !takeOver && there !== cfg.lastBlob && there !== cfg.pendingBlob) {
        cfg = await update(cfg, { linked: false });
        fail('choose', 'The backup on GitHub was changed by another device or browser. Choose which cellar to keep.');
      }
      const { blob } = await gh.save(packed, h, {
        message: `Cellar backup: ${plural(data.wines.length, 'wine')}, ${plural(data.consumed.length, 'history entry', 'history entries')}`,
        onCommit: async (pendingBlob) => { cfg = await update(cfg, { pendingBlob }); },
        onProgress: (n, of) => show(`Backing up photos… ${n} of ${of}`),
      });
      await update(cfg, { linked: true, lastBlob: blob, pendingBlob: '', lastHash: packed.hash, lastAt: new Date().toISOString(), error: '', errorCode: '', dirtySince: '' });
      return 'saved';
    } catch (err) {
      const code = err?.code || 'other';
      if (code !== 'stopped') await update(cfg, { error: err?.message || String(err), errorCode: code, dirtySince: cfg.dirtySince || new Date().toISOString() }).catch(() => {});
      throw err;
    }
  }

  const auto = () => {
    clearTimeout(timer);
    timer = 0;
    return exclusive(saveNow).catch((err) => {
      if ((TRANSIENT.has(err?.code) || err?.code === 'conflict') && !timer) timer = setTimeout(auto, retryMs);
    });
  };

  return {
    progress: () => progress,
    /**
     * Something was saved (or the app opened): back up shortly, once things settle. `slowMs` is for
     * a stream of small automatic changes: they share a backup, and never hold up a sooner one.
     */
    async schedule({ slowMs = 0 } = {}) {
      const cfg = await store.get();
      if (!cfg?.linked || (slowMs && timer)) return;
      clearTimeout(timer);
      timer = setTimeout(() => { if (isOnline()) auto(); else timer = setTimeout(auto, retryMs); }, slowMs || delayMs);
    },
    /** The app is being put away: don't wait. */
    flush() { if (timer && isOnline()) auto(); },
    /** Check the key and repository, then start backing up, or find that there is a backup to choose about. */
    connect: ({ token, repo }) => exclusive(async () => {
      show('Connecting…');
      const cfg = { token, repo, linked: false };
      const h = await client(cfg).head();
      await store.set(cfg);
      const there = h.files.has('cellar.json');
      if (there) return 'choose';
      if (isEmpty(await collect())) { await store.set({ ...cfg, linked: true }); return 'waiting'; }
      return saveNow({ takeOver: true });
    }),
    backUpNow: (opts) => { clearTimeout(timer); timer = 0; return exclusive(() => saveNow(opts)); },
    versions: async () => client(await store.get()).versions(),
    /** Read a version (the newest by default). Call `done()` once it is in use here. */
    fetchVersion: (commit) => exclusive(async () => {
      show('Getting your backup…');
      const cfg = await store.get();
      const gh = client(cfg);
      const h = await gh.head();
      const data = await gh.load(commit ? await gh.at(commit) : h, (n, of) => show(`Getting photos… ${n} of ${of}`));
      return { data, done: () => update(cfg, { linked: true, lastBlob: h.files.get('cellar.json') || '', pendingBlob: '', lastHash: '', lastAt: cfg.lastAt || new Date().toISOString(), error: '', errorCode: '', dirtySince: '' }) };
    }),
    /** Stop at once and forget the key (the backup on GitHub stays). */
    async disconnect() {
      clearTimeout(timer);
      timer = 0;
      ctl.abort();
      await queue;
      await store.set(null);
      ctl = new AbortController();
      onStatus();
    },
  };
}
