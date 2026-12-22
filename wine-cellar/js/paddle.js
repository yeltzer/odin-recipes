// The on-device label reader (PaddleOCR, PP-OCRv6 small): fetches its model files once,
// checks them, keeps them for offline use, and runs js/paddle-worker.js.
// js/label.js decides when to use it and falls back to Tesseract if anything here throws.

/** Model files, pinned by version and by SHA-256 (nothing else is ever handed to the engine). */
export const MODEL_BASE = 'https://cdn.jsdelivr.net/npm/@arcships/light-ocr-model-ppocrv6-small@0.3.4/bundle/';
export const MODEL_FILES = [
  { key: 'det', path: 'webgpu/det/inference.onnx', bytes: 4973761, sha256: '2f0463ba51af55a9f49cae1f18cf905c578d4752236c30456325c817d8e47a1b' },
  { key: 'rec', path: 'webgpu/rec/inference.onnx', bytes: 10624002, sha256: 'f6ee9c86013fdd02cf9dfdf311813e1f2fe56e83d2b5f12994617dfa05d3b9cb' },
  { key: 'dict', path: 'rec/dictionary.json', bytes: 112408, sha256: '6e93cc028ff774c8bef0801ad08391f8284f7ef897013a9aeb9cbd515db3276d' },
];
/** Cache Storage name. sw.js keeps it across updates; eraseEverything() (js/db.js) deletes it. */
export const MODEL_CACHE = 'cellarbook-ocr-models-1';

/** Give up on a download, a start or a reading that shows no progress for this long. Mutable for tests. */
export const PADDLE_TIMEOUTS = { stallMs: 30_000, startMs: 60_000, readMs: 60_000 };
const IDLE_MS = 90_000;

// A tiny module using one SIMD instruction: the engine's build needs SIMD (Safari 16.4+).
const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

/** Can this browser run the engine at all? Checked before downloading anything. */
export function paddleSupported(env = globalThis) {
  try {
    return typeof env.document !== 'undefined' && typeof env.Worker === 'function' && !!env.crypto?.subtle
      && typeof env.fetch === 'function' && env.WebAssembly.validate(SIMD_TEST);
  } catch { return false; }
}

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const verified = async (buf, file, env) => buf.byteLength === file.bytes && hex(await env.crypto.subtle.digest('SHA-256', buf)) === file.sha256;

/** Download one file, reporting bytes as they arrive; aborts when nothing arrives for a while. */
async function download(file, onBytes, signal, env) {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop, { once: true });
  let timer = setTimeout(stop, PADDLE_TIMEOUTS.stallMs);
  try {
    const res = await env.fetch(MODEL_BASE + file.path, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`model download failed (${res.status})`);
    if (!res.body?.getReader) return await res.arrayBuffer();
    const out = new Uint8Array(file.bytes);
    const reader = res.body.getReader();
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      clearTimeout(timer);
      timer = setTimeout(stop, PADDLE_TIMEOUTS.stallMs);
      if (n + value.length > file.bytes) { stop(); throw new Error('model file is larger than expected'); }
      out.set(value, n);
      n += value.length;
      onBytes(value.length);
    }
    return n === file.bytes ? out.buffer : out.buffer.slice(0, n);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/**
 * The model files, from the cache or (first time) the CDN. Every file is checked against
 * its SHA-256 whichever way it came; a cached copy that fails is thrown away and fetched again.
 * @returns {Promise<{det: ArrayBuffer, rec: ArrayBuffer, dict: string[]}>}
 */
export async function loadModels({ onProgress = () => {}, signal, env = globalThis } = {}) {
  const cache = await Promise.resolve(env.caches?.open(MODEL_CACHE)).catch(() => null);
  const total = MODEL_FILES.reduce((n, f) => n + f.bytes, 0);
  let done = 0;
  const out = {};
  for (const file of MODEL_FILES) {
    const url = MODEL_BASE + file.path;
    const before = done;
    let buf = null;
    const hit = await cache?.match(url).catch(() => null);
    if (hit) {
      buf = await hit.arrayBuffer().catch(() => null);
      if (!buf || !(await verified(buf, file, env))) { buf = null; await cache.delete(url).catch(() => {}); }
    }
    if (!buf) {
      buf = await download(file, (n) => { done += n; onProgress(Math.min(1, done / total)); }, signal, env);
      if (!(await verified(buf, file, env))) throw new Error('model file failed its integrity check');
      // Erasing (stopPaddle) mid-download must not leave a copy behind. A full disk is no reason to fail.
      if (!signal?.aborted) await cache?.put(url, new Response(buf.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } })).catch(() => {});
    }
    if (signal?.aborted) { await cache?.delete(url).catch(() => {}); throw new Error('stopped'); }
    done = before + file.bytes;
    onProgress(done / total);
    out[file.key] = buf;
  }
  out.dict = JSON.parse(new TextDecoder().decode(out.dict)).characters;
  return out;
}

// ---------- The worker ----------
let engine = null; // { worker, ready: Promise, abort: AbortController }
let idleTimer = 0;
let busy = false;

/** Post `msg` and wait for a reply of type `want`; progress messages restart the clock. */
function ask({ worker, abort }, msg, transfer, want, ms, onProgress = () => {}) {
  return new Promise((resolve, reject) => {
    let timer = 0;
    const stopped = () => end(reject, new Error('stopped'));
    const end = (fn, v) => { clearTimeout(timer); abort.signal.removeEventListener('abort', stopped); worker.onmessage = worker.onerror = worker.onmessageerror = null; fn(v); };
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => end(reject, new Error('text recognition stopped responding')), ms); };
    worker.onmessage = ({ data }) => {
      if (data?.type === 'progress') { arm(); onProgress(data.p); } else if (data?.type === want) end(resolve, data);
      else if (data?.type === 'error') end(reject, new Error(data.message));
    };
    worker.onerror = (e) => { e.preventDefault?.(); end(reject, new Error(e.message || 'text recognition failed to start')); };
    worker.onmessageerror = () => end(reject, new Error('text recognition failed'));
    abort.signal.addEventListener('abort', stopped, { once: true });
    arm();
    worker.postMessage(msg, transfer);
  });
}

function start(onProgress) {
  if (engine) return engine;
  const abort = new AbortController();
  const mine = { worker: null, abort, ready: null };
  mine.ready = (async () => {
    const models = await loadModels({ onProgress, signal: abort.signal });
    mine.worker = new Worker(new URL('./paddle-worker.js', import.meta.url), { type: 'module' });
    await ask(mine, { type: 'init', ...models }, [models.det, models.rec], 'ready', PADDLE_TIMEOUTS.startMs);
  })();
  engine = mine;
  return mine;
}

/**
 * Read a photo's text. `img`: { data: Uint8ClampedArray RGBA, width, height }; its buffer
 * is handed to the worker and can't be used afterwards.
 * `onProgress(fraction, 'loading' | 'recognizing')`.
 * @returns {Promise<{lines: {text, conf, height}[], ms}>}
 */
export async function paddleRead(img, onProgress = () => {}) {
  clearTimeout(idleTimer);
  busy = true;
  try {
    const e = start((p) => onProgress(p, 'loading'));
    await e.ready;
    onProgress(0, 'recognizing');
    return await ask(e, { type: 'read', data: img.data.buffer, width: img.width, height: img.height }, [img.data.buffer], 'result',
      PADDLE_TIMEOUTS.readMs, (p) => onProgress(p, 'recognizing'));
  } catch (err) {
    stopPaddle(); // never reuse an engine that failed; its memory goes with it
    throw err;
  } finally {
    busy = false;
    idleTimer = setTimeout(stopPaddle, IDLE_MS);
  }
}

/** Stop the engine (or its download) and free its memory (~180 MB). */
export function stopPaddle() {
  clearTimeout(idleTimer);
  const e = engine;
  engine = null;
  if (!e) return;
  e.abort.abort();
  e.ready.catch(() => {});
  e.worker?.terminate();
}

// iOS closes heavy pages in the background: give the memory back when the app is put away.
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !busy) stopPaddle(); });
}
