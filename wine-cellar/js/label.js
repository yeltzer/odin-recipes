// Label photo handling: resize, read text (on-device OCR or Claude vision),
// and turn the result into form fields.
//
// Everything below "Pure helpers" runs under Node (no DOM) so it can be unit-tested.
import { WINE_TYPES } from './windows.js';
import { paddleRead, paddleSupported, stopPaddle } from './paddle.js';

// Third-party code is vendored in ../vendor/ (pinned versions, licences alongside; see
// vendor/THIRD_PARTY_NOTICES.txt), so nothing executable is fetched from a CDN at run time.
// Absolute URLs: the OCR worker resolves them from its own location, not the page's.
const vendor = (path) => new URL(`../vendor/${path}`, import.meta.url).href;
const TESSERACT_URL = vendor('tesseract.js-5.1.1/tesseract.min.js');
const TESSERACT_WORKER_URL = vendor('tesseract.js-5.1.1/worker.min.js');
// A folder: tesseract.js picks tesseract-core-(simd-)lstm.wasm.js from it to suit the device.
const TESSERACT_CORE_URL = vendor('tesseract.js-core-5.1.1');
// Wine labels are mostly French, Italian, Spanish, German, Portuguese or English.
// Loading all six reads accents (é, à, ü, ñ, ã) far better than English alone.
// Each language is ~2–4 MB. The language data (not code) still comes from jsDelivr
// (tesseract.js's default langPath); Tesseract caches it in IndexedDB, so it downloads once.
export const OCR_LANGS = 'eng+fra+ita+spa+deu+por';
// @anthropic-ai/sdk 1.23.0 as esm.sh's self-contained ES-module bundles (no imports).
// Exported so other modules (the web lookup) import the same same-origin copy.
export const CLAUDE_SDK_URL = vendor('anthropic-sdk-1.23.0/sdk.bundle.mjs');
const SDK_URL = CLAUDE_SDK_URL;
const SDK_SCHEMA_URL = vendor('anthropic-sdk-1.23.0/json-schema.bundle.mjs');

/** Bottle sizes the add/edit form offers (ml). Parsed sizes snap to one of these. */
export const BOTTLE_SIZES = [187, 375, 500, 750, 1500, 3000, 6000];
const MAX_FILE_BYTES = 60 * 1024 * 1024;

/** An Error with a stable `code` the UI can branch on (message is user-facing, no trailing period). */
export class LabelError extends Error {
  constructor(message, code, cause) {
    super(message, cause ? { cause } : undefined);
    this.name = 'LabelError';
    this.code = code;
  }
}

// ---------- Image loading & resizing (browser only) ----------

const isHeic = (file) => /image\/hei[cf]/i.test(file?.type || '') || /\.(heic|heif)$/i.test(file?.name || '');

/** Reasons a picked file can't be used, checked before decoding. Returns a message or ''. */
export function imageFileProblem(file) {
  if (!file) return 'No photo was selected';
  const type = file.type || '';
  if (type && !type.startsWith('image/')) return 'That file isn’t an image. Choose a photo (JPEG or PNG)';
  if (file.size === 0) return 'That photo is empty (0 bytes). Try taking it again';
  if (file.size > MAX_FILE_BYTES) return `That photo is too large (${Math.round(file.size / 1048576)} MB). Use a photo under 60 MB`;
  return '';
}

function decodeError(file, cause) {
  return isHeic(file)
    ? new LabelError('This photo is in HEIC format, which this browser can’t open. Use “Take photo”, or set your camera to “Most Compatible” (JPEG) and try again', 'heic', cause)
    : new LabelError('Couldn’t open that image. Try a JPEG or PNG photo', 'decode', cause);
}

/**
 * Decode an image File/Blob, upright (EXIF orientation applied).
 * Returns { source, width, height, close() } where `source` can be drawn on a canvas.
 */
async function decodeImage(file) {
  const problem = imageFileProblem(file);
  if (problem) throw new LabelError(problem, 'file');
  // createImageBitmap decodes off the main thread; 'from-image' applies EXIF rotation.
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (bmp.width && bmp.height) return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close?.() };
      bmp.close?.();
    } catch { /* fall back to <img>, which also honours EXIF orientation in current browsers */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    try {
      await img.decode();
    } catch (err) {
      throw decodeError(file, err);
    }
    if (!img.naturalWidth || !img.naturalHeight) throw decodeError(file);
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    // The decoded image stays usable after the object URL is revoked.
    URL.revokeObjectURL(url);
  }
}

/** Scale (w, h) so the longest edge is at most `max` (never upscales). */
export function fitWithin(w, h, max) {
  const scale = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function drawToJpeg(img, max, quality) {
  const { width, height } = fitWithin(img.width, img.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  // JPEG has no alpha: paint white first so transparent PNGs don't turn black.
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img.source, 0, 0, width, height);
  const url = canvas.toDataURL('image/jpeg', quality);
  canvas.width = canvas.height = 0; // free the backing store now (helps iOS memory limits)
  if (!url.startsWith('data:image/jpeg')) throw new LabelError('This device ran out of memory resizing the photo. Try a smaller photo', 'memory');
  return url;
}

/** Downscale an image File/Blob to an upright JPEG data URL (max edge `max` px). */
export async function resizeImage(file, max = 1280, quality = 0.82) {
  const [url] = await resizeImageSet(file, [[max, quality]]);
  return url;
}

/**
 * Like resizeImage, but decodes the photo once and returns one JPEG data URL per
 * [max, quality] pair, e.g. resizeImageSet(file, [[1280, 0.85], [640, 0.78]]).
 */
export async function resizeImageSet(file, sizes) {
  const img = await decodeImage(file);
  try {
    return sizes.map(([max, quality]) => drawToJpeg(img, max, quality));
  } finally {
    img.close();
  }
}

// ---------- On-device OCR (browser only) ----------

function loadScript(src) {
  if (globalThis.Tesseract) return Promise.resolve();
  return new Promise((resolve, reject) => {
    // A tag left over from a failed (offline) attempt would never fire onload again.
    document.querySelector(`script[src="${src}"]`)?.remove();
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => (globalThis.Tesseract ? resolve() : reject(new Error('OCR script loaded but did not start')));
    s.onerror = () => { s.remove(); reject(new Error('script failed to load')); };
    document.head.appendChild(s);
  });
}

const OCR_IDLE_MS = 90_000;
let ocrWorker = null; // Promise<Tesseract.Worker>
let ocrIdleTimer = 0;
let ocrQueue = Promise.resolve();
let ocrProgress = () => {};

function offlineHint() {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? ' You appear to be offline.' : '';
}

/**
 * How long starting the OCR engine may go without progress before a scan fails instead
 * of hanging (a blocked or unreachable download host otherwise leaves the progress bar
 * up forever). The first start downloads the engine (~4 MB) and all six languages
 * (~10 MB compressed); later starts read them from the browser cache. A slow connection
 * that keeps delivering gets up to `maxFactor` times as long in all. Mutable so tests
 * can shorten them.
 */
export const OCR_TIMEOUTS = { firstStartMs: 90_000, cachedStartMs: 30_000, maxFactor: 3 };
const OCR_READY_KEY = 'cellarbook.ocrReady';
const ocrCached = () => {
  try { return globalThis.localStorage?.getItem(OCR_READY_KEY) === OCR_LANGS; } catch { return false; }
};

/** Resolve/reject with `promise`, or reject with `onTimeout()` after `ms`. */
export function withTimeout(promise, ms, onTimeout) {
  let timer;
  const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(onTimeout()), ms); });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

/**
 * Like withTimeout, but the deadline is `stallMs` after the last sign of progress
 * (`lastActivity()` → time in ms), and never later than `maxMs` after the start.
 */
export function withStallTimeout(promise, { stallMs, maxMs }, lastActivity, onTimeout) {
  let timer;
  const start = Date.now();
  const deadline = new Promise((_, reject) => {
    const check = () => {
      const now = Date.now();
      if (now - Math.max(start, lastActivity()) >= stallMs || now - start >= maxMs) reject(onTimeout());
      else timer = setTimeout(check, Math.max(5, Math.min(1000, stallMs / 3)));
    };
    timer = setTimeout(check, Math.max(5, Math.min(1000, stallMs / 3)));
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

function getOcrWorker() {
  if (!ocrWorker) {
    ocrWorker = (async () => {
      const ms = ocrCached() ? OCR_TIMEOUTS.cachedStartMs : OCR_TIMEOUTS.firstStartMs;
      const timedOut = () => new LabelError(`Text recognition didn’t start: its language data stopped downloading or took too long.${offlineHint()} Check your connection and try again, find the wine by name, or type the details`, 'timeout');
      let lastActivity = Date.now();
      const started = Date.now();
      try {
        await withTimeout(loadScript(TESSERACT_URL), ms, timedOut);
      } catch (err) {
        if (err instanceof LabelError) throw err;
        throw new LabelError(`Couldn’t download the text-recognition engine.${offlineHint()} Check your connection, or type the details`, 'offline', err);
      }
      // createWorker never settles when a language download fails, and it doesn't expose
      // its Web Worker until it does. Note the Worker it spawns (synchronously, on the
      // first line of createWorker) so a timed-out start can be shut down.
      const spawned = [];
      const RealWorker = globalThis.Worker;
      if (typeof RealWorker === 'function') {
        globalThis.Worker = class extends RealWorker {
          constructor(...args) { super(...args); spawned.push(this); }
        };
      }
      // A failed language download reaches errorHandler but never settles createWorker:
      // turn it into a prompt failure instead of waiting for the timeout.
      let failStart = () => {};
      const startFailed = new Promise((_, reject) => { failStart = reject; });
      startFailed.catch(() => {});
      let creating;
      try {
        creating = globalThis.Tesseract.createWorker(OCR_LANGS, 1, {
          errorHandler: (msg) => failStart(new Error(String(msg || 'Text recognition failed to start'))),
          workerPath: TESSERACT_WORKER_URL,
          corePath: TESSERACT_CORE_URL,
          // Start the worker from its same-origin file rather than a blob: URL wrapper,
          // so the CSP needs no blob: workers.
          workerBlobURL: false,
          logger: (m) => {
            lastActivity = Date.now();
            if (m.status === 'recognizing text') ocrProgress(0.2 + 0.8 * (m.progress || 0), 'recognizing');
            else if (typeof m.progress === 'number') ocrProgress(0.2 * m.progress, 'loading');
          },
        });
      } finally {
        if (RealWorker) globalThis.Worker = RealWorker;
      }
      try {
        const worker = await withStallTimeout(Promise.race([creating, startFailed]),
          { stallMs: ms, maxMs: Math.max(1, ms * OCR_TIMEOUTS.maxFactor - (Date.now() - started)) }, () => lastActivity, timedOut);
        // Auto page segmentation copes better with scattered label text than the
        // single-block default; keep spaces between words that are far apart.
        // Photos carry no DPI; telling Tesseract 300 avoids its low-resolution guess.
        await worker.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '1', user_defined_dpi: '300' });
        try { globalThis.localStorage?.setItem(OCR_READY_KEY, OCR_LANGS); } catch { /* private mode */ }
        return worker;
      } catch (err) {
        // Stop the half-started engine (~100 MB) now, and free it if it finishes starting later.
        for (const w of spawned) { try { w.terminate(); } catch { /* gone */ } }
        Promise.resolve(creating).then((w) => w?.terminate?.(), () => {});
        if (err instanceof LabelError) throw err;
        throw new LabelError(`Couldn’t start text recognition (its language data didn’t download).${offlineHint()} Try again when you’re online`, 'offline', err);
      }
    })();
    // Don't cache a failure: the next scan should retry the download.
    ocrWorker.catch(() => { ocrWorker = null; });
  }
  return ocrWorker;
}

/** Free whichever OCR engine is loaded (each takes 100 MB or more). Called automatically after idling. */
export async function terminateOcr() {
  stopPaddle();
  await terminateTesseract();
}

async function terminateTesseract() {
  clearTimeout(ocrIdleTimer);
  const w = ocrWorker;
  ocrWorker = null;
  if (w) {
    try { await (await w).terminate(); } catch { /* already gone */ }
  }
}

/** Fewer letters than this from a label photo means the first OCR pass missed the label. */
const OCR_RETRY_LETTERS = 40;
const letterCount = (t) => (String(t).match(/\p{L}/gu) || []).length;

/**
 * Ways of reading one photo. Tesseract's automatic layout (psm 3) reads plain labels
 * best; sparse text (psm 11) finds scattered words on decorative labels; a locally
 * thresholded copy copes with glare and the shading of a curved bottle; an inverted
 * copy reads light lettering on a dark label; one block (psm 6) rescues a label the
 * layout analysis took for a picture.
 */
export const OCR_PASSES = {
  auto: { psm: '3', image: 'gray', minConf: 0 },
  sparse: { psm: '11', image: 'binary', minConf: 45 },
  inverted: { psm: '11', image: 'inverted', minConf: 45 },
  block: { psm: '6', image: 'gray', minConf: 0 },
};
/** Reading order: light-on-dark labels try the inverted copy first. */
export function ocrPlan(dark) {
  return dark ? ['auto', 'inverted', 'sparse', 'block'] : ['auto', 'sparse', 'block', 'inverted'];
}
/** No further pass starts once reading has taken this long (the first always runs). */
export const OCR_BUDGET_MS = 20_000;

/** Longest edge, in pixels, of the photo PaddleOCR reads (~13 MB of pixels: phones have little to spare). */
const PADDLE_MAX_EDGE = 2048;

async function photoPixels(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, PADDLE_MAX_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  canvas.width = canvas.height = 0; // free the backing store now (helps iOS memory limits)
  return { data, width, height };
}

/**
 * Read a label photo on-device. PaddleOCR (js/paddle.js) reads it; Tesseract, a document
 * reader that copes badly with labels, takes over only if PaddleOCR can't be downloaded,
 * started or run here. Never both in memory: each is stopped before the other starts.
 * `onProgress(fraction, phase)` gets 0..1 and 'loading' (engine download),
 * 'recognizing', or 'retrying' (Tesseract taking another look, a different way).
 *
 * opts.score, opts.goodScore, opts.budgetMs, opts.plan: Tesseract only, see tesseractLabel.
 *
 * Returns { engine: 'paddle' | 'tesseract', rawText, texts,
 *   lines: { text, conf 0..1, height (px, 0 if unknown) }[], fields (parsed as is; js/labeltext.js does better) }.
 */
export async function ocrLabel(dataUrl, onProgress = () => {}, opts = {}) {
  const run = async () => {
    if (paddleSupported()) {
      try {
        await terminateTesseract();
        const img = await photoPixels(dataUrl);
        const { lines } = await paddleRead(img, (p, phase) => onProgress(phase === 'loading' ? 0.02 + 0.58 * p : 0.6 + 0.4 * p, phase));
        const text = lines.map((l) => l.text).join('\n');
        return { engine: 'paddle', fields: parseLabelText(text), rawText: text, texts: [text], lines };
      } catch (err) {
        console.info(`Label reader unavailable, using the fallback: ${err?.message || err}`);
        stopPaddle();
      }
    }
    return tesseractLabel(dataUrl, onProgress, opts);
  };
  // One recognition at a time: the workers and their progress callbacks are shared.
  const job = ocrQueue.then(run, run);
  ocrQueue = job.catch(() => {});
  return job;
}

/**
 * Read a label photo with Tesseract.
 *
 * opts.score(text) → 0..1, how well the text so far identifies a wine (e.g. a
 * reference-table match). With it, passes continue until the score reaches
 * opts.goodScore or the time budget runs out, and the best-scoring pass is kept.
 * Without it, a further pass runs only while too few letters were read.
 *
 * Returns ocrLabel's result, with rawText the chosen pass, texts every pass, and passes.
 */
async function tesseractLabel(dataUrl, onProgress, opts) {
  const { score = null, goodScore = 0.78, budgetMs = OCR_BUDGET_MS } = opts;
  clearTimeout(ocrIdleTimer);
  let shown = 0;
  // Tesseract reports each loading step from 0 again; never move the bar backwards.
  ocrProgress = (p, phase) => { if (p >= shown) { shown = p; onProgress(p, phase); } };
  try {
    ocrProgress(0.02, 'loading');
    const worker = await getOcrWorker();
    const images = await ocrImages(dataUrl).catch(() => null);
    const imageFor = (kind) => (images ? images.get(kind) : dataUrl);
    // Without a score there's no telling which reading is better: one retry, as one block.
    const plan = opts.plan || (score ? ocrPlan(images?.dark) : ['auto', 'block']);
    const started = Date.now();
    const passes = [];
    let best = null;
    try {
      for (const name of plan) {
        if (passes.length) {
          if (Date.now() - started > budgetMs) break;
          const all = passes.map((p) => p.text).join('\n');
          if (score ? score(all) >= goodScore : letterCount(best.text) >= OCR_RETRY_LETTERS) break;
          onProgress(shown, 'retrying');
        }
        const pass = OCR_PASSES[name];
        await worker.setParameters({ tessedit_pageseg_mode: pass.psm });
        const t0 = Date.now();
        const { data } = await worker.recognize(imageFor(pass.image), { rotateAuto: true });
        const text = confidentText(data, pass.minConf);
        const p = { name, text, ms: Date.now() - t0, letters: letterCount(text), confidence: Math.round(data?.confidence || 0) };
        p.score = score ? score(text) : 0;
        passes.push(p);
        // Keep the pass that best names a wine, else the one that read the most.
        if (!best || p.score > best.score || (p.score === best.score && p.letters > best.letters * 1.15)) best = p;
      }
    } finally {
      await worker.setParameters({ tessedit_pageseg_mode: '3' }).catch(() => {});
    }
    ocrProgress(1, 'recognizing');
    const text = best?.text || '';
    const lines = text.split('\n').filter((l) => l.trim()).map((l) => ({ text: l, conf: (best?.confidence || 0) / 100, height: 0 }));
    return { engine: 'tesseract', lines, fields: parseLabelText(text), rawText: text, texts: passes.map((p) => p.text), passes: passes.map(({ text: _t, ...rest }) => rest) };
  } finally {
    ocrProgress = () => {};
    ocrIdleTimer = setTimeout(terminateTesseract, OCR_IDLE_MS);
  }
}

/**
 * The text of a recognition result without words Tesseract is less sure of than
 * `minConf` (0–100), line by line. Sparse-text passes turn paper grain and illustrations into strings of junk
 * ("Ez 44 A Ua A oF ço") that would otherwise drown the few real words.
 */
export function confidentText(data, minConf = 45) {
  if (!minConf) return data?.text || '';
  // tesseract.js 5 nests lines in blocks → paragraphs; older results had a flat list.
  const lines = Array.isArray(data?.lines) ? data.lines
    : (data?.blocks || []).flatMap((b) => (b.paragraphs || []).flatMap((p) => p.lines || []));
  if (!lines.length) return data?.text || '';
  const out = [];
  for (const line of lines) {
    const words = (line.words || []).filter((w) => (w.confidence ?? 100) >= minConf && /[\p{L}\d]/u.test(w.text || ''));
    if (words.length) out.push(words.map((w) => w.text).join(' '));
  }
  return out.join('\n');
}

/** Longest edge, in pixels, the photo is read at: small photos are enlarged (OCR wants ~20px+ letters). */
const OCR_MIN_EDGE = 1800;
const OCR_MAX_EDGE = 2400;

/**
 * Prepare a photo for Tesseract: scale it, convert to grayscale and stretch the
 * contrast. Returns Map(kind → canvas) with 'gray', and 'binary' (locally
 * thresholded) and 'inverted' made on first use, plus `dark` (light-on-dark label).
 */
async function ocrImages(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  const long = Math.max(w0, h0);
  const scale = long < OCR_MIN_EDGE ? Math.min(2, OCR_MIN_EDGE / long) : Math.min(1, OCR_MAX_EDGE / long);
  const w = Math.round(w0 * scale);
  const h = Math.round(h0 * scale);
  const canvasFrom = (pixels) => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(pixels, 0, 0);
    return c;
  };
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const gray = ctx.getImageData(0, 0, w, h);
  grayscaleStretch(gray.data);
  ctx.putImageData(gray, 0, 0);
  const made = new Map([['gray', canvas]]);
  const make = {
    binary: () => { const px = new ImageData(new Uint8ClampedArray(gray.data), w, h); adaptiveThreshold(px.data, w, h); return canvasFrom(px); },
    inverted: () => { const px = new ImageData(new Uint8ClampedArray(gray.data), w, h); invertPixels(px.data); return canvasFrom(px); },
  };
  return {
    dark: isDarkLabel(gray.data, w, h),
    get: (kind) => {
      if (!made.has(kind)) made.set(kind, make[kind]());
      return made.get(kind);
    },
  };
}

// ---------- Pure helpers (no DOM) ----------

/**
 * In-place: RGBA pixels → grayscale with a 1st–99th percentile contrast stretch.
 * Low-contrast photos (dim cellar light, cream labels) become crisp black-on-white.
 */
export function grayscaleStretch(data) {
  const n = data.length / 4;
  if (!n) return data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < data.length; i += 4) {
    const y = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    data[i] = y;
    hist[y]++;
  }
  const cut = Math.floor(n * 0.01);
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && acc + hist[lo] <= cut; lo++) acc += hist[lo];
  for (let acc = 0; hi > 0 && acc + hist[hi] <= cut; hi--) acc += hist[hi];
  const range = hi - lo;
  for (let i = 0; i < data.length; i += 4) {
    let y = data[i];
    if (range >= 16) y = Math.max(0, Math.min(255, Math.round(((y - lo) * 255) / range)));
    data[i] = data[i + 1] = data[i + 2] = y;
    data[i + 3] = 255;
  }
  return data;
}

/**
 * In-place: grayscale RGBA (as grayscaleStretch leaves it) → black and white, each pixel
 * compared with the mean of its neighbourhood (an integral image keeps it O(n)).
 * Text stays black on white under uneven light (glare, a curved bottle's shading)
 * where one global threshold loses half the label.
 */
export function adaptiveThreshold(data, w, h, { radius = Math.max(8, Math.round(Math.max(w, h) / 40)), k = 0.12, minDiff = 24 } = {}) {
  if (!w || !h) return data;
  const W = w + 1;
  const sum = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += data[(y * w + x) * 4];
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(h, y + radius + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(w, x + radius + 1);
      const area = (y1 - y0) * (x1 - x0);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / area;
      const v = data[(y * w + x) * 4];
      // Darker than its surroundings by a margin: paper grain and sensor noise stay white.
      out[y * w + x] = v < mean * (1 - k) && mean - v > minDiff ? 0 : 255;
    }
  }
  for (let i = 0; i < out.length; i++) {
    const j = i * 4;
    data[j] = data[j + 1] = data[j + 2] = out[i];
    data[j + 3] = 255;
  }
  return data;
}

/** In-place: invert RGB (light lettering on a dark label becomes dark on light). */
export function invertPixels(data) {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
  }
  return data;
}

/** Is the middle of the photo (where the label is) mostly dark? Grayscale RGBA in. */
export function isDarkLabel(data, w, h) {
  const hist = new Uint32Array(256);
  let n = 0;
  const step = Math.max(1, Math.round(Math.min(w, h) / 200));
  for (let y = Math.floor(h * 0.3); y < h * 0.7; y += step) {
    for (let x = Math.floor(w * 0.3); x < w * 0.7; x += step) { hist[data[(y * w + x) * 4]]++; n++; }
  }
  if (!n) return false;
  let acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n / 2) return v < 100; }
  return false;
}

/** Snap a bottle size in ml to the nearest size the form offers. */
export function snapSize(ml) {
  const v = Number(ml);
  if (!Number.isFinite(v) || v <= 0) return 750;
  return BOTTLE_SIZES.reduce((best, s) => (Math.abs(s - v) < Math.abs(best - v) ? s : best), 750);
}

const STRIP_MARKS = /[\u0300-\u036f]/g;
/** Lowercase, accent-free. */
const norm = (s) => String(s).replace(/ß/g, 'ss').replace(/æ/gi, 'ae').replace(/œ/gi, 'oe')
  .normalize('NFD').replace(STRIP_MARKS, '').toLowerCase();

const tokenKey = (word) => {
  const k = norm(word).replace(/[’']/g, '');
  return k === 'st' ? 'saint' : k === 'ste' ? 'sainte' : k === 'sta' ? 'santa' : k;
};

/** Split text into word/number tokens, remembering the separator that followed each. */
function tokenize(text) {
  const out = [];
  // "Taylor's" stays one word; "d'Yquem" splits after the apostrophe.
  const re = /(\p{L}+(?:['’][sS](?!\p{L}))?|\d+(?:[.,]\d+)?%?|%)([^\p{L}\p{N}%]*)/gu;
  let m;
  while ((m = re.exec(text))) {
    const gap = m[2];
    // An initial ("R. López de Heredia", "E. Guigal") keeps its full stop.
    // "FX." is "F.X." with a full stop lost.
    const initial = /^(\p{Lu}|[B-DF-HJ-NP-TV-Z]{2})$/u.test(m[1]) && /^\.(\s|$)/.test(gap)
      && !/^(ST|MT|DR|CH|JR|SR|MR|SS|NR|KG|SL|SC|NV|BV|CL|ML|HL|LT|NB|PS)$/.test(m[1]);
    if (initial && m[1].length === 2) m[1] = `${m[1][0]}.${m[1][1]}`;
    const sep = initial ? '. ' : gap === '' ? '' : gap.includes('&') ? ' & ' : /^[-–]$/.test(gap) ? '-' : /^[’']$/.test(gap) ? '’' : ' ';
    out.push({ o: m[1], k: tokenKey(m[1]), sep, comma: /[,;:/()]/.test(gap), initial });
  }
  return out;
}

const phraseKeys = (p) => tokenize(p).map((t) => t.k);

/** Build a phrase list sorted longest-first, so "haut medoc" wins over "medoc". */
function compile(entries) {
  return entries.map((e) => ({ ...e, keys: phraseKeys(e.text) }))
    .filter((e) => e.keys.length)
    .sort((a, b) => b.keys.length - a.keys.length || b.text.length - a.text.length);
}

// ---------- Vocabulary ----------

// Grapes: canonical name, colour, and accepted spellings.
const GRAPE_DATA = `
R|Cabernet Sauvignon|Cab Sauvignon
R|Cabernet Franc
R|Merlot
R|Petit Verdot
R|Malbec|Côt
R|Carmenère|Carmenere
R|Pinot Noir|Spätburgunder|Pinot Nero
R|Pinot Meunier|Meunier
R|Syrah|Shiraz
R|Grenache|Garnacha|Cannonau|Garnatxa
R|Mourvèdre|Monastrell|Mataro
R|Carignan|Cariñena|Carignano|Mazuelo
R|Cinsault|Cinsaut
R|Tempranillo|Tinta Roriz|Tinto Fino|Tinta del País|Aragonez|Tinta de Toro
R|Touriga Nacional
R|Sangiovese|Brunello|Prugnolo Gentile|Morellino
R|Nebbiolo|Spanna|Chiavennasca
R|Barbera
R|Dolcetto
R|Corvina
R|Aglianico
R|Nero d'Avola
R|Primitivo
R|Zinfandel
R|Petite Sirah|Durif
R|Pinotage
R|Gamay
R|Tannat
R|Mencía|Mencia
R|Blaufränkisch|Lemberger|Kékfrankos
R|Zweigelt
R|Sagrantino
R|Lagrein
R|Montepulciano
R|Cabernet
W|Chardonnay
W|Sauvignon Blanc|Fumé Blanc|Sauvignon
W|Sémillon|Semillon
W|Riesling
W|Pinot Gris|Pinot Grigio|Grauburgunder
W|Pinot Blanc|Pinot Bianco|Weissburgunder
W|Chenin Blanc|Chenin|Steen
W|Viognier
W|Gewürztraminer|Gewurztraminer|Traminer
W|Albariño|Alvarinho
W|Grüner Veltliner|Gruner Veltliner
W|Vermentino|Rolle
W|Moscato|Muscat|Moscatel|Muskateller
W|Marsanne
W|Roussanne
W|Torrontés
W|Verdejo
W|Furmint
W|Garganega
W|Trebbiano
W|Fiano
W|Greco
W|Falanghina
W|Arneis
W|Cortese
W|Glera
W|Godello
W|Assyrtiko
W|Silvaner|Sylvaner
W|Müller-Thurgau
W|Melon de Bourgogne
W|Aligoté
W|Picpoul|Piquepoul
W|Verdelho
W|Viura|Macabeo
W|Grenache Blanc
W|Petit Manseng
W|Gros Manseng
W|Verdicchio
`;

const GRAPES = compile(GRAPE_DATA.trim().split('\n').flatMap((line) => {
  const [color, name, ...aliases] = line.split('|');
  return [name, ...aliases].map((text) => ({ text, name, color }));
}));
const GRAPE_COLOR = Object.fromEntries(GRAPES.map((g) => [g.name, g.color]));

// Regions: "Region;Country" header, then "1:" specific appellations and "2:" regional
// appellations (and "3:" broad areas that aren't appellations themselves). A label
// naming both "Pauillac" and "Bordeaux" is Pauillac: tier 1 is tried first.
// "A=B" means label text A is a spelling of appellation B.
const REGION_DATA = `
Bordeaux;France
1:Pauillac|Margaux|Saint-Julien|Saint-Estèphe|Pomerol|Lalande-de-Pomerol|Saint-Émilion Grand Cru|Saint-Émilion|Pessac-Léognan|Sauternes|Barsac|Haut-Médoc|Médoc|Listrac-Médoc|Moulis-en-Médoc|Graves|Fronsac|Canon-Fronsac|Entre-Deux-Mers|Côtes de Bourg|Blaye Côtes de Bordeaux|Castillon Côtes de Bordeaux|Loupiac|Cadillac Côtes de Bordeaux
2:Bordeaux Supérieur|Bordeaux
Burgundy;France
1:Gevrey-Chambertin|Chambertin|Chambertin-Clos de Bèze|Charmes-Chambertin|Morey-Saint-Denis|Clos de la Roche|Clos de Tart|Chambolle-Musigny|Musigny|Bonnes-Mares|Vougeot|Clos de Vougeot|Vosne-Romanée|Romanée-Conti|La Tâche|Richebourg|Échezeaux|Grands-Échezeaux|Nuits-Saint-Georges|Marsannay|Fixin|Aloxe-Corton|Corton-Charlemagne|Corton|Pernand-Vergelesses|Savigny-lès-Beaune|Beaune|Pommard|Volnay|Monthélie|Auxey-Duresses|Saint-Romain|Meursault|Puligny-Montrachet|Chassagne-Montrachet|Bâtard-Montrachet|Chevalier-Montrachet|Montrachet|Saint-Aubin|Santenay|Maranges|Côte de Nuits-Villages|Côte de Beaune|Hautes-Côtes de Nuits|Hautes-Côtes de Beaune|Mercurey|Givry|Rully|Montagny|Pouilly-Fuissé|Saint-Véran|Viré-Clessé|Mâcon-Villages|Mâcon|Chablis Grand Cru|Chablis Premier Cru|Petit Chablis|Chablis|Irancy|Crémant de Bourgogne
2:Bourgogne|Burgundy
Beaujolais;France
1:Morgon|Fleurie|Moulin-à-Vent|Brouilly|Côte de Brouilly|Juliénas|Chiroubles|Chénas|Régnié|Saint-Amour|Beaujolais-Villages
2:Beaujolais
Rhône;France
1:Châteauneuf-du-Pape|Hermitage|Crozes-Hermitage|Côte-Rôtie|Condrieu|Château-Grillet|Saint-Joseph|Cornas|Saint-Péray|Gigondas|Vacqueyras|Rasteau|Cairanne|Lirac|Tavel|Vinsobres|Beaumes de Venise|Ventoux|Luberon|Costières de Nîmes|Côtes du Rhône Villages
2:Côtes du Rhône|Rhône
Loire;France
1:Sancerre|Pouilly-Fumé|Menetou-Salon|Quincy|Reuilly|Vouvray|Montlouis-sur-Loire|Chinon|Bourgueil|Saint-Nicolas-de-Bourgueil|Saumur-Champigny|Saumur|Savennières|Coteaux du Layon|Quarts de Chaume|Bonnezeaux|Anjou|Muscadet Sèvre et Maine|Muscadet|Crémant de Loire|Touraine
2:Loire|Val de Loire
Champagne;France
2:Champagne
Alsace;France
1:Alsace Grand Cru|Crémant d'Alsace
2:Alsace
Provence;France
1:Bandol|Cassis|Palette|Côtes de Provence|Coteaux d'Aix-en-Provence
2:Provence
Languedoc-Roussillon;France
1:Pic Saint-Loup|Minervois|Corbières|Fitou|Faugères|Saint-Chinian|Terrasses du Larzac|Picpoul de Pinet|Limoux|Collioure|Banyuls|Maury|Rivesaltes|Côtes du Roussillon
2:Languedoc|Roussillon|Pays d'Oc
South West France;France
1:Cahors|Madiran|Jurançon|Gaillac|Bergerac|Monbazillac|Irouléguy
Jura;France
1:Arbois|Château-Chalon|Côtes du Jura|L'Étoile
2:Jura
Savoie;France
2:Savoie
Corsica;France
1:Patrimonio|Ajaccio
2:Corse|Corsica
Piedmont;Italy
1:Barolo|Barbaresco|Roero|Gattinara|Ghemme|Barbera d'Asti|Barbera d'Alba|Dolcetto d'Alba|Nebbiolo d'Alba|Moscato d'Asti|Asti|Gavi|Langhe|Dogliani
3:Piemonte|Piedmont
Tuscany;Italy
1:Brunello di Montalcino|Rosso di Montalcino|Montalcino|Vino Nobile di Montepulciano|Chianti Classico|Chianti Rufina|Chianti|Bolgheri Sassicaia|Bolgheri|Carmignano|Morellino di Scansano|Maremma|Vernaccia di San Gimignano|Montecucco
3:Toscana|Tuscany
Veneto;Italy
1:Amarone della Valpolicella|Amarone|Valpolicella Ripasso|Valpolicella|Recioto della Valpolicella|Soave|Prosecco Superiore|Valdobbiadene|Conegliano|Prosecco|Bardolino|Lugana
3:Veneto
Lombardy;Italy
1:Franciacorta|Valtellina|Oltrepò Pavese
3:Lombardia|Lombardy
Trentino-Alto Adige;Italy
1:Alto Adige|Südtirol|Trentino|Trento
Friuli-Venezia Giulia;Italy
1:Collio|Friuli Colli Orientali|Friuli
Abruzzo;Italy
1:Montepulciano d'Abruzzo|Trebbiano d'Abruzzo
3:Abruzzo
Campania;Italy
1:Taurasi|Fiano di Avellino|Greco di Tufo|Falerno
3:Campania
Basilicata;Italy
1:Aglianico del Vulture
Sicily;Italy
1:Etna|Cerasuolo di Vittoria|Marsala
3:Sicilia|Sicily
Puglia;Italy
1:Salice Salentino|Primitivo di Manduria
3:Puglia
Sardinia;Italy
1:Cannonau di Sardegna|Vermentino di Gallura
3:Sardegna|Sardinia
Marche;Italy
1:Verdicchio dei Castelli di Jesi|Conero
Umbria;Italy
1:Montefalco Sagrantino|Montefalco|Orvieto
Emilia-Romagna;Italy
1:Lambrusco
Rioja;Spain
2:Rioja
Castilla y León;Spain
1:Ribera del Duero|Toro|Rueda|Bierzo|Cigales
Catalonia;Spain
1:Priorat|Priorato|Montsant|Penedès|Cava|Terra Alta
2:Catalunya
Galicia;Spain
1:Rías Baixas|Ribeira Sacra|Valdeorras|Ribeiro
Navarra;Spain
1:Navarra
Murcia;Spain
1:Jumilla|Yecla|Bullas
Andalusia;Spain
1:Jerez|Jerez-Xérès-Sherry|Sherry|Manzanilla-Sanlúcar de Barrameda|Montilla-Moriles|Málaga
Douro;Portugal
1:Porto|Oporto|Port Wine
2:Douro
Dão;Portugal
2:Dão
Alentejo;Portugal
2:Alentejo
Bairrada;Portugal
2:Bairrada
Minho;Portugal
1:Vinho Verde
Madeira;Portugal
2:Madeira
Lisboa;Portugal
1:Colares|Bucelas
2:Lisboa
Setúbal;Portugal
1:Moscatel de Setúbal|Setúbal
Mosel;Germany
2:Mosel|Mosel-Saar-Ruwer
Rheingau;Germany
2:Rheingau
Rheinhessen;Germany
2:Rheinhessen
Pfalz;Germany
2:Pfalz
Nahe;Germany
2:Nahe
Franken;Germany
2:Franken
Baden;Germany
2:Baden
Württemberg;Germany
2:Württemberg
Ahr;Germany
2:Ahr
Lower Austria;Austria
1:Wachau|Kamptal|Kremstal|Traisental|Wagram|Weinviertel|Thermenregion
2:Niederösterreich
Burgenland;Austria
1:Neusiedlersee|Leithaberg|Mittelburgenland
2:Burgenland
Styria;Austria
1:Südsteiermark
2:Steiermark
Napa Valley;USA
1:Oakville|Rutherford|Stags Leap District|Howell Mountain|Mount Veeder|Spring Mountain District|Diamond Mountain District|St. Helena|Calistoga|Yountville|Atlas Peak|Coombsville|Los Carneros|Carneros
2:Napa Valley|Napa County|Napa
Sonoma;USA
1:Russian River Valley|Sonoma Coast|Alexander Valley|Dry Creek Valley|Knights Valley|Chalk Hill|Sonoma Mountain|Fort Ross-Seaview|Sonoma Valley
2:Sonoma County|Sonoma
California;USA
1:Santa Cruz Mountains|Paso Robles|Santa Lucia Highlands|Sta. Rita Hills|Santa Rita Hills|Santa Maria Valley|Santa Ynez Valley|Santa Barbara County|Anderson Valley|Mendocino|Lodi|Monterey|Edna Valley|Livermore Valley|Sierra Foothills|Amador County|Central Coast|North Coast
3:California
Oregon;USA
1:Willamette Valley|Dundee Hills|Eola-Amity Hills|Chehalem Mountains|Ribbon Ridge|Yamhill-Carlton|Rogue Valley|Umpqua Valley
3:Oregon
Washington;USA
1:Columbia Valley|Walla Walla Valley|Walla Walla|Red Mountain|Yakima Valley|Horse Heaven Hills|Wahluke Slope
3:Washington State
New York;USA
1:Finger Lakes|North Fork of Long Island
South Australia;Australia
1:Barossa Valley|Barossa|Eden Valley|Clare Valley|McLaren Vale|Coonawarra|Adelaide Hills|Langhorne Creek|Wrattonbully
3:South Australia
Victoria;Australia
1:Yarra Valley|Mornington Peninsula|Heathcote|Rutherglen|Geelong
New South Wales;Australia
1:Hunter Valley|Mudgee
Western Australia;Australia
1:Margaret River|Great Southern|Frankland River
Tasmania;Australia
2:Tasmania
Marlborough;New Zealand
2:Marlborough
Central Otago;New Zealand
2:Central Otago
Hawke's Bay;New Zealand
1:Gimblett Gravels
2:Hawke's Bay|Hawkes Bay
Wairarapa;New Zealand
1:Martinborough
2:Wairarapa
Mendoza;Argentina
1:Valle de Uco|Uco Valley|Luján de Cuyo|Maipú|Tupungato|Gualtallary
2:Mendoza
Salta;Argentina
1:Cafayate|Calchaquí Valley
2:Salta
Patagonia;Argentina
2:Patagonia
Central Valley;Chile
1:Maipo Valley|Maipo|Colchagua Valley|Colchagua|Cachapoal|Rapel Valley|Curicó|Maule Valley|Maule
Aconcagua;Chile
1:Casablanca Valley|Casablanca|San Antonio Valley|Leyda|Aconcagua Valley|Aconcagua
Coquimbo;Chile
1:Limarí|Elqui
Western Cape;South Africa
1:Stellenbosch|Swartland|Franschhoek|Paarl|Constantia|Walker Bay|Hemel-en-Aarde|Elgin
3:Western Cape
Tokaj;Hungary
2:Tokaji|Tokaj
Bekaa Valley;Lebanon
2:Bekaa Valley
Santorini;Greece
2:Santorini
Naoussa;Greece
2:Naoussa
Niagara Peninsula;Canada
2:Niagara Peninsula|Niagara
Okanagan Valley;Canada
2:Okanagan Valley|Okanagan
`;

// Appellation names whose own label spelling differs from the canonical entry.
const REGION_ALIASES = { Sherry: 'Jerez', 'Jerez-Xérès-Sherry': 'Jerez', Priorato: 'Priorat', Oporto: 'Porto', 'Port Wine': 'Porto',
  'Uco Valley': 'Valle de Uco', 'Santa Rita Hills': 'Sta. Rita Hills', 'Hawkes Bay': "Hawke's Bay", Burgundy: 'Bourgogne',
  Piedmont: 'Piemonte', Tuscany: 'Toscana', Sicily: 'Sicilia', Sardinia: 'Sardegna', Lombardy: 'Lombardia', Corsica: 'Corse',
  Carneros: 'Los Carneros', Napa: 'Napa Valley', 'Napa County': 'Napa Valley' };

const REGIONS = (() => {
  const tiers = { 1: [], 2: [], 3: [] };
  let region;
  let country;
  for (const line of REGION_DATA.trim().split('\n')) {
    const m = line.match(/^([123]):(.*)$/);
    if (!m) { [region, country] = line.split(';'); continue; }
    for (const text of m[2].split('|')) {
      tiers[m[1]].push({ text, appellation: REGION_ALIASES[text] || text, region, country, broad: m[1] === '3', tier: Number(m[1]) });
    }
  }
  return [...compile(tiers[1]), ...compile(tiers[2]), ...compile(tiers[3])];
})();

// Terms that classify the wine. They aren't the producer, but they matter for the
// drinking window (windows.js matches "Gran Reserva", "Spätlese", "Grand Cru"…), so
// they're kept for the wine name.
const CLASSIFICATIONS = compile([
  'Gran Reserva', 'Reserva', 'Crianza', 'Riserva', 'Gran Selezione', 'Superiore', 'Classico', 'Ripasso',
  'Premier Grand Cru Classé', 'Grand Cru Classé', 'Cru Classé', 'Cru Bourgeois', 'Grand Cru', 'Premier Cru', '1er Cru',
  'Kabinett', 'Spätlese', 'Auslese', 'Beerenauslese', 'Trockenbeerenauslese', 'Eiswein', 'Grosses Gewächs', 'Großes Gewächs',
  'Erste Lage', 'Grosse Lage', 'Smaragd', 'Federspiel', 'Steinfeder',
  'Vintage Port', 'Late Bottled Vintage', 'LBV', 'Tawny', '10 Year Old Tawny', '20 Year Old Tawny', 'Colheita',
  'Vieilles Vignes', 'Old Vines', 'Old Vine', 'Blanc de Blancs', 'Blanc de Noirs', 'Brut Nature', 'Extra Brut', 'Brut', 'Extra Dry',
  'Demi-Sec', 'Trocken', 'Halbtrocken', 'Feinherb', 'Vendanges Tardives', 'Vendange Tardive', 'Sélection de Grains Nobles',
  'Aszú', '5 Puttonyos', '6 Puttonyos', 'Late Harvest', 'Reserve', 'Grande Réserve', 'Private Reserve', 'Single Vineyard',
].map((text) => ({ text })));

// Legal/boilerplate words and phrases: never part of a producer or wine name.
const NOISE = compile([
  'appellation', 'controlee', 'contrôlée', 'protegee', 'protégée', "appellation d'origine", 'origine', 'AOC', 'AOP', 'VDP', 'IGP',
  'denominazione', 'denominazione di origine controllata e garantita', 'denominazione di origine controllata', 'controllata',
  'garantita', 'DOC', 'DOCG', 'IGT', 'indicazione geografica tipica', 'denominación de origen calificada', 'denominación de origen',
  'denominacion', 'calificada', 'D.O.', 'DOCa', 'DOQ', 'vino de pago', 'qualitätswein', 'qualitatswein', 'prädikatswein',
  'qualitätswein mit prädikat', 'bestimmter anbaugebiete', 'QbA', 'QmP', 'gutsabfüllung', 'erzeugerabfüllung', 'deutscher wein',
  'grand vin', 'grand vin de bordeaux', 'vin de france', 'vin de pays', 'red wine', 'white wine', 'rose wine', 'table wine', 'dessert wine',
  'sparkling wine', 'vin rouge', 'vin blanc', 'vino rosso', 'vino bianco', 'vino tinto', 'vino blanco', 'rotwein', 'weisswein', 'weißwein',
  'wine of origin', 'wine', 'vin', 'vino', 'wein', 'product of', 'produce of', 'produit de', 'prodotto in', 'producto de', 'made in',
  'france', 'italia', 'italy', 'espana', 'spain', 'deutschland', 'germany', 'usa', 'portugal', 'australia', 'argentina', 'chile',
  'new zealand', 'south africa', 'osterreich', 'austria',
  'mis en bouteille au chateau', 'mis en bouteille au domaine', 'mis en bouteille a la propriete', 'mis en bouteille dans nos caves',
  'mis en bouteille dans la region de production', 'mis en bouteille', 'mise en bouteille', 'estate bottled', 'estate grown',
  'magnum', 'double magnum', 'jeroboam', 'methuselah', 'mathusalem', 'rehoboam', 'half bottle', 'demi bouteille', 'piccolo',
  'bottled', 'bottled in', 'bottled at', 'disgorged', 'bottle', 'bottle no', 'bottle number', 'bottiglia', 'bouteille', 'flasche',
  'no', 'altitude', 'elevation', 'metres', 'meters', 'm', 'msnm', 'societe civile', 'sc', 'sca', 'scea', 'sarl', 'sas', 'earl', 'gfa',
  's a', 'sa', 'srl', 's r l', 'spa', 's p a', 'gmbh', 'kg', 'ltd', 'llc', 'inc', 'pty', 'sl', 's l', 'alc', 'alcohol', 'alcool', 'vol', 'by volume', 'ml', 'cl', 'e', 'net', 'contents', 'volume',
  'vintage', 'millesime', 'millésime', 'annata', 'vendemmia', 'jahrgang', 'cosecha', 'vendimia', 'harvest', 'recolte', 'récolte',
].map((text) => ({ text })));

const COUNTRIES = compile([
  ['France'], ['Italy', 'Italia'], ['Spain', 'España'], ['Portugal'], ['Germany', 'Deutschland'], ['Austria', 'Österreich'],
  ['USA', 'U.S.A.', 'United States'], ['Australia'], ['New Zealand'], ['Argentina'], ['Chile'], ['South Africa'],
  ['Hungary', 'Magyarország'], ['Greece'], ['Lebanon', 'Liban'], ['Canada'], ['Uruguay'], ['Israel'], ['Switzerland', 'Suisse', 'Schweiz'],
].flatMap(([country, ...alts]) => [country, ...alts].map((text) => ({ text, country }))));

// Words of a line that states the appellation.
const LEGAL_WORDS = new Set(['appellation', 'controlee', 'protegee', 'denominazione', 'denominacion', 'denominacao', 'doc', 'docg',
  'aoc', 'aop', 'doca', 'dop', 'dot', 'igp', 'qualitatswein', 'pradikatswein', 'anbaugebiet', 'qba', 'qmp']);
// Company forms: a line holding one is the producer's legal name and address.
const COMPANY_WORDS = new Set(['societe', 'sc', 'sca', 'scea', 'sarl', 'sas', 'earl', 'gfa', 'srl', 'spa', 'gmbh', 'ltd', 'llc', 'inc', 'pty']);

// Phrases that introduce the producer ("Produced and bottled by Ridge Vineyards").
const BY_PHRASES = compile([
  'produced and bottled by', 'grown produced and bottled by', 'estate grown produced and bottled by', 'vinted and bottled by', 'cellared and bottled by', 'made and bottled by',
  'bottled by', 'produced by', 'made by', 'mis en bouteille par', 'eleve et mis en bouteille par', 'elabore par', 'elaboré par',
  'imbottigliato da', "imbottigliato all'origine da", "imbottigliato all'origine dal", 'imbottigliato dal', 'prodotto e imbottigliato da',
  'embotellado por', 'elaborado y embotellado por', 'embotellado en origen por', 'abgefüllt von', 'abgefullt von', 'erzeuger',
].map((text) => ({ text })));
// Phrases after which the rest of the line is somebody else (importer, distributor).
const KILL_REST = compile(['imported by', 'importe par', 'importato da', 'importado por', 'distributed by', 'shipped by', 'importer', 'importateur']
  .map((text) => ({ text })));
// A line containing any of these is boilerplate (health warning, contact details, lot codes).
const KILL_LINE_WORDS = new Set(['surgeon', 'pregnancy', 'pregnant', 'impairs', 'machinery', 'warning', 'sulfites', 'sulphites',
  'sulfite', 'solfiti', 'sulfitos', 'sulfiti', 'contient', 'enthalt', 'allergens', 'www', 'http', 'https', 'com', 'tel', 'fax',
  'phone', 'email', 'lot', 'ean', 'refund', 'recycle', 'crv', 'nr', 'pruf', 'prufnummer', 'gtin']);

// Words that mark a producer when they start (Château X) or end (X Cellars) a name.
const PRODUCER_PREFIX = new Set(['chateau', 'domaine', 'dom', 'clos', 'maison', 'bodega', 'bodegas', 'tenuta', 'tenute', 'cantina',
  'cantine', 'castello', 'fattoria', 'weingut', 'schloss', 'quinta', 'herdade', 'podere', 'cascina', 'azienda', 'marchesi', 'marchese',
  'conti', 'marques', 'vina', 'vinedos', 'castillo', 'hacienda', 'famille', 'vignobles', 'caves', 'champagne', 'cave', 'agricola',
  'ch', 'cellier', 'mas', 'abbazia', 'feudi', 'poggio', 'villa', 'vigneti', 'casa', 'adega', 'celler', 'heredad', 'coto']);
const isPrefixWord = (k) => PRODUCER_PREFIX.has(k) || (k.length >= 7 && LONG_PREFIX.some((p) => oneEdit(k, p)));
const LONG_PREFIX = ['chateau', 'domaine', 'weingut', 'bodegas', 'cantina', 'castello', 'fattoria', 'cascina', 'marchesi', 'vignobles'];
const PRODUCER_SUFFIX = new Set(['estate', 'estates', 'winery', 'wineries', 'cellars', 'cellar', 'vineyards', 'vineyard', 'wines',
  'vintners', 'family', 'brothers', 'bros', 'weingut']);
// Prefix words that are also ordinary words: only a producer marker at the start of a line.
const WEAK_PREFIX = new Set(['champagne', 'casa', 'villa', 'mas', 'cave', 'caves', 'coto', 'poggio', 'conti']);

const PARTICLES = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'di', 'del', 'della', 'dei', 'da', 'do', 'dos', 'das', 'von', 'van',
  'der', 'den', 'y', 'e', 'et', 'and', 'of', 'the', 'und', 'en', 'au', 'aux', 'a', 'l', 'd', 'sur', 'les', 'el', 'il', 'lo', 'los',
  'las', 'i', 'san', 'saint']);
const ABBREVIATIONS = new Set(['dr', 'mt', 'mr', 'jr', 'sr', 'ch', 'dom', 'ste', 'mc']);
// A run made only of these is a colour/style note, not a producer or wine name.
const STYLE_ONLY = new Set(['rouge', 'blanc', 'rosso', 'bianco', 'tinto', 'blanco', 'branco', 'red', 'white', 'rose', 'rosato', 'rosado',
  'dry', 'sec', 'secco', 'seco', 'sweet', 'doux', 'dolce', 'still', 'tranquille']);
// Titles that come before a producer's name in "imbottigliato dal viticoltore X".
const TITLES = new Set(['viticoltore', 'viticultor', 'vigneron', 'vignerons', 'proprietaire', 'proprietario', 'recoltant',
  'winemaker', 'proprietor', 'owner', 'produttore', 'productor', 'producteur', 'negociant', 'eleveur']);
// Articles may start a name ("Le Pin", "La Spinetta", "Il Poggione"); other particles may not.
const ARTICLES = new Set(['la', 'le', 'les', 'el', 'il', 'lo', 'los', 'las', 'the', 'l', 'i']);

// Words that, followed by a number, name a wine ("Bin 389", "Block 3").
const NUMBERED = new Set(['bin', 'block', 'bloc', 'cuvee', 'cask', 'clone', 'parcel', 'plot', 'vat', 'tinaja', 'barrel']);
// Burgundy grand crus: the vineyard is the wine's name.
const GRAND_CRUS = new Set(['Chambertin', 'Chambertin-Clos de Bèze', 'Charmes-Chambertin', 'Clos de la Roche', 'Clos de Tart', 'Musigny',
  'Bonnes-Mares', 'Clos de Vougeot', 'Romanée-Conti', 'La Tâche', 'Richebourg', 'Échezeaux', 'Grands-Échezeaux', 'Corton',
  'Corton-Charlemagne', 'Montrachet', 'Bâtard-Montrachet', 'Chevalier-Montrachet']);

// Words that set a year aside as a founding / classification year, not the vintage.
const FOUNDING = new Set(['since', 'est', 'estd', 'established', 'etabli', 'founded', 'fonde', 'fondee', 'fondata', 'fondato',
  'depuis', 'dal', 'dall', 'seit', 'gegrundet', 'desde', 'fundada', 'fundado', 'circa', 'ca', 'anno', 'copyright']);
const VINTAGE_WORDS = new Set(['vintage', 'millesime', 'annata', 'vendemmia', 'jahrgang', 'cosecha', 'vendimia', 'colheita',
  'harvest', 'anada', 'recolte', 'ano']);
const NOT_YEAR_AFTER = new Set(['ml', 'cl', 'l', 'lt', 'm', 'mt', 'metres', 'meters', 'metri', 'ft', 'feet', 'hl', 'ha', 'kg', 'g',
  'bottles', 'bouteilles', 'bottiglie', 'flaschen', 'botellas', 'cases', 'magnums', 'hectares', 'acres']);
const NOT_VINTAGE_BEFORE = new Set(['bottled', 'disgorged', 'degorge', 'degorgee', 'degorgement', 'imbottigliato', 'embotellado',
  'abgefullt', 'released', 'release', 'sboccatura', 'degorgiert']);
const NOT_YEAR_BEFORE = new Set(['no', 'n', 'nr', 'num', 'number', 'bottle', 'lot', 'l', 'ref', 'cod', 'code']);

// ---------- Label text parser ----------

// Words only German/Austrian labels use: when present, OCR's "Spátlese", "Griiner", "GroBes"
// are misread umlauts and ß (German has no á, ó, ô or "ii"), so they can be repaired.
const GERMAN_CONTEXT = /\b(weingut|qualit\w*wein|pr\w?dikat\w*|\w*abf\w{1,3}llung|trocken|halbtrocken|feinherb|sp\w?tlese|kabinett|auslese|gew\w?chs|smaragd|federspiel|steinfeder|deutschland|deutscher|osterreich|mosel|rheingau|rheinhessen|pfalz|wachau|kamptal|kremstal|burgenland|wurttemberg|franken)\b/;
const UMLAUT_FIX = { á: 'ä', à: 'ä', â: 'ä', Á: 'Ä', À: 'Ä', Â: 'Ä', ó: 'ö', ò: 'ö', ô: 'ö', õ: 'ö', Ó: 'Ö', Ò: 'Ö', Ô: 'Ö', Õ: 'Ö', ú: 'ü', ù: 'ü', û: 'ü', Ú: 'Ü', Ù: 'Ü', Û: 'Ü' };

function repairGerman(text) {
  if (!GERMAN_CONTEXT.test(norm(text).replace(/ii/g, 'u'))) return text;
  return text
    .replace(/(?<=\p{L})ii(?=\p{Ll})/gu, 'ü')
    .replace(/(?<=\p{Lu})II(?=\p{Lu})/gu, 'Ü')
    .replace(/(?<=\p{L})[áàâÁÀÂóòôõÓÒÔÕúùûÚÙÛ]|[áàâÁÀÂóòôõÓÒÔÕúùûÚÙÛ](?=\p{L})/gu, (c) => UMLAUT_FIX[c])
    .replace(/(?<=\p{Ll})B(?=\p{Ll})/gu, 'ß');
}

/** Undo common OCR damage: stray symbols, and letters read inside years ("2O15", "20l6"). */
function cleanOcrText(text) {
  return repairGerman(String(text)
    .replace(/\r\n?/g, '\n')
    // "ROMANÉE-" / "CONTI": a name hyphenated across a line break. Lowercase on both
    // sides ("Denomi-" / "nazione") is a word split for space: drop the hyphen.
    .replace(/(\p{L})[-‐‑][ \t]*\n(?:[ \t]*\n)?[ \t]*(\p{L})/gu, (m, a, b) => (/\p{Ll}/u.test(a) && /\p{Ll}/u.test(b) ? a + b : `${a}-${b}`)))
    .replace(/[|¦_~`^*•·«»“”"<>{}[\]©®™§¶¤#=+\\]/g, ' ')
    // "boutei11e" → "bouteille", "ch0teau" → "choteau": digits wedged between letters.
    .replace(/(?<=\p{L})[10]+(?=\p{L})/gu, (m) => m.replace(/1/g, 'l').replace(/0/g, 'o'))
    .replace(/\b([12][0-9OoIl]{3})\b/g, (m) => {
      const fixed = m.replace(/[Oo]/g, '0').replace(/[Il]/g, '1');
      return /^(19|20)\d\d$/.test(fixed) ? fixed : m;
    });
}

/** True if a and b differ by at most one insertion, deletion or substitution. */
function oneEdit(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// OCR misreads one letter in long words ("CALIFIGADA", "PAUILLAG"): accept that for words of 8+ letters.
const FUZZY_MIN = 8;
const sameWord = (tok, key, fuzzy) => tok === key || (fuzzy && key.length >= FUZZY_MIN && /^\p{L}+$/u.test(tok) && oneEdit(tok, key));

function matchAt(tokens, i, keys, fuzzy = false) {
  if (i + keys.length > tokens.length) return false;
  for (let j = 0; j < keys.length; j++) if (!sameWord(tokens[i + j].k, keys[j], fuzzy)) return false;
  return true;
}

/** Mark every unclaimed occurrence of each phrase with `role`; returns [{entry, start, end}] in text order. */
function claim(tokens, phrases, role, { allow = [], fuzzy = false } = {}) {
  const hits = [];
  // Exact matches first, so a fuzzy match never steals a word that is spelled right elsewhere.
  for (const pass of fuzzy ? [false, true] : [false]) claimPass(tokens, phrases, role, allow, pass, hits);
  return hits.sort((a, b) => a.start - b.start);
}

function claimPass(tokens, phrases, role, allow, fuzzy, hits) {
  for (const e of phrases) {
    if (fuzzy && !e.keys.some((k) => k.length >= FUZZY_MIN)) continue;
    for (let i = 0; i + e.keys.length <= tokens.length; i++) {
      if (!matchAt(tokens, i, e.keys, fuzzy)) continue;
      const span = tokens.slice(i, i + e.keys.length);
      // Phrases may span a line break: OCR often splits "Napa / Valley".
      if (span.some((t) => t.role && !allow.includes(t.role))) continue;
      const hit = { entry: e, start: i, end: i + e.keys.length };
      for (const t of span) if (!t.role || !allow.includes(t.role)) { t.role = role; t.hit = hit; }
      hits.push(hit);
      i += e.keys.length - 1;
    }
  }
}

const isYearToken = (t) => /^(19|20)\d\d$/.test(t.k);
const isNumToken = (t) => /^\d/.test(t.k) || t.k === '%';

function findSize(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const unit = tokens[i + 1]?.k;
    if (/^\d/.test(t.k) && unit) {
      const v = Number(t.k.replace(',', '.'));
      let ml = 0;
      if (unit === 'ml' || unit === 'mi') ml = v;
      else if (unit === 'cl') ml = v * 10;
      else if (['l', 'lt', 'ltr', 'litre', 'liter', 'litri', 'litros', 'litro'].includes(unit) && v >= 0.18 && v <= 6) ml = v * 1000;
      if (ml >= 180 && ml <= 6000) {
        t.role = tokens[i + 1].role = 'size';
        return snapSize(ml);
      }
    }
  }
  const words = ` ${tokens.map((t) => t.k).join(' ')} `;
  if (/ (double magnum|jeroboam) /.test(words)) return 3000;
  if (/ (methuselah|mathusalem|rehoboam) /.test(words)) return 6000;
  if (/ magnum /.test(words)) return 1500;
  if (/ (half bottle|demi bouteille|mezza bottiglia) /.test(words)) return 375;
  if (/ (piccolo|split) /.test(words)) return 187;
  return 0;
}

function markAbv(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/%$/.test(t.k) || (isNumToken(t) && tokens[i + 1]?.k === '%')) {
      t.role = 'abv';
      if (tokens[i + 1]?.k === '%') tokens[i + 1].role = 'abv';
    }
  }
}

function findVintage(tokens, lines, now) {
  const maxYear = now.getFullYear();
  const cands = [];
  for (const line of lines) {
    const lt = tokens.slice(line.start, line.end);
    // Phone numbers, lot codes, German A.P.Nr. and addresses: skip years on such lines.
    if (lt.some((t) => KILL_LINE_WORDS.has(t.k))) continue;
    const bareNums = lt.filter((t, j) => isNumToken(t) && !t.role && !NOT_YEAR_AFTER.has(lt[j + 1]?.k)).length;
    if (bareNums >= 3) continue;
    lt.forEach((t, j) => {
      if (!/^(1[5-9]|20)\d\d$/.test(t.k) || t.role) return;
      const y = Number(t.k);
      if (y > maxYear) return;
      const prev = lt[j - 1];
      const prev2 = lt[j - 2];
      if (NOT_YEAR_AFTER.has(lt[j + 1]?.k) || (prev && NOT_YEAR_BEFORE.has(prev.k))) return;
      // Glued to other digits ("33 2015 12"), or a range like "1855-2005".
      if ((prev && /^\d/.test(prev.k) && prev.sep !== ' ') || (t.sep === '-' && lt[j + 1] && isYearToken(lt[j + 1]))) return;
      const before = [prev?.k, prev2?.k, lt[j - 3]?.k];
      const lineKeys = lt.map((x) => x.k);
      const founding = before.some((k) => FOUNDING.has(k))
        || (prev?.k === 'en' && (FOUNDING.has(prev2?.k) || /^class/.test(prev2?.k || '')))
        || (prev?.k === 'in' && /^(founded|established|classified|est)/.test(prev2?.k || ''))
        || (prev?.k === 'nel' && /^fond/.test(prev2?.k || ''))
        || (y === 1855 && lineKeys.some((k) => /^class/.test(k) || k === 'cru'));
      if (founding) {
        t.role = 'founding';
        for (const p of [prev, prev2]) if (p && (FOUNDING.has(p.k) || ['en', 'in', 'nel', 'year'].includes(p.k))) p.role = 'founding';
        return;
      }
      if (y < 1900) return;
      // "Bottled in 2019", "Disgorged 2021": a real year, but not the vintage.
      if ([prev?.k, prev2?.k].some((k) => NOT_VINTAGE_BEFORE.has(k))) {
        t.role = 'num';
        return;
      }
      let score = 1;
      if (prev && VINTAGE_WORDS.has(prev.k)) {
        score = 3;
      } else if (lt.filter((x) => !x.role || x === t).length === 1) {
        score = 2; // the year is alone on its line
      }
      cands.push({ y, score, t });
    });
  }
  for (const c of cands) c.t.role = 'year';
  cands.sort((a, b) => b.score - a.score || b.y - a.y);
  return cands[0] || null;
}

const titleWord = (w) => w.charAt(0).toUpperCase() + w.slice(1);
/** Title-case text that OCR delivered in all caps or all lowercase; leave mixed case alone. */
export function titleCase(s) {
  const str = String(s || '').trim();
  const letters = str.replace(/[^\p{L}]/gu, '');
  const upper = letters.replace(/[^\p{Lu}]/gu, '').length;
  // All caps (allowing a stray "d'" or "Dr"), or all lowercase.
  if (!letters || (upper / letters.length < 0.8 && upper > 0)) return str;
  return str.toLowerCase().split(/(\s+|-|’|')/).map((part, i, arr) => {
    if (!/\p{L}/u.test(part)) return part;
    if (part === 's' && /^[’']$/.test(arr[i - 1] || '')) return part; // the s in Taylor's
    // "d’Asti", "de la", "di": keep particles lowercase except at the start.
    const after = arr[i + 1];
    if (i > 0 && (PARTICLES.has(part) || ((part === 'd' || part === 'l') && /^[’']$/.test(after || ''))) && part !== 'saint' && part !== 'san') return part;
    return titleWord(part).replace(/\.(\p{L})/gu, (x, c) => `.${c.toUpperCase()}`);
  }).join('');
}

function joinTokens(ts) {
  let s = '';
  ts.forEach((t, i) => { s += t.o + (i < ts.length - 1 ? t.sep ?? ' ' : ''); });
  return s.replace(/\s+/g, ' ').trim();
}

const VOWEL = /[aeiouyàâäéèêëïîôöùûüœæåáíóúñ]/i;
// Long legal/boilerplate words. OCR that loses the edge of a line leaves their ends
// ("ATION ECHEZEAUX", "ottigliato all'origine"): such pieces are never a name.
let LEGAL_LONG = null;
function isFragment(t) {
  if (t.k.length < 4 || !(t.lineFirst || t.lineLast)) return false;
  LEGAL_LONG ||= [...new Set([...NOISE, ...BY_PHRASES].flatMap((e) => e.keys).concat([...LEGAL_WORDS]).filter((k) => k.length >= 7))];
  return LEGAL_LONG.some((w) => w !== t.k && ((t.lineFirst && w.endsWith(t.k)) || (t.lineLast && w.startsWith(t.k))));
}

/** Is this word plausibly real (not OCR confetti like "ee", "rnmw", "IiI")? */
function wordlike(t) {
  const w = t.o;
  if (PARTICLES.has(t.k) || ABBREVIATIONS.has(t.k) || t.initial || t.keepNum) return true;
  if (isFragment(t)) return false;
  if (/^\d/.test(w)) return false;
  if (w.length < 2) return false;
  if (w.length <= 3) return VOWEL.test(w) && (w === w.toUpperCase() || w === w.toLowerCase() || /^\p{Lu}\p{Ll}+$/u.test(w));
  if (!VOWEL.test(w)) return false;
  if (/(.)\1\1/i.test(w)) return false;
  if (/[^aeiouyàâäéèêëïîôöùûüœæåáíóúñ\s]{5,}/i.test(w)) return false;
  // Random case flips ("wInE") are typical OCR noise.
  if (/\p{Ll}\p{Lu}/u.test(w) && !/^(Mc|Mac|De|Di|La|Le|Du|Van|Von)\p{Lu}/u.test(w)) return false;
  return true;
}

/** Trim junk tokens from both ends and check the remainder reads like words. */
function cleanRun(ts) {
  let a = 0;
  let b = ts.length;
  while (a < b && (!wordlike(ts[a]) || (PARTICLES.has(ts[a].k) && !ARTICLES.has(ts[a].k)))) a++;
  while (b > a && (!wordlike(ts[b - 1]) || PARTICLES.has(ts[b - 1].k))) b--;
  const run = ts.slice(a, b);
  if (!run.length || run.every((t) => STYLE_ONLY.has(t.k) || PARTICLES.has(t.k))) return null;
  const good = run.filter(wordlike).length;
  const strong = run.some((t) => !PARTICLES.has(t.k) && t.o.length >= 3 && wordlike(t));
  // A lone short word ("tal", "ee") on a line of numbers is OCR debris, not a name.
  const letters = run.reduce((n, t) => n + t.o.length, 0);
  return strong && letters >= 4 && good / run.length >= 0.6 ? run : null;
}

/** Contiguous runs of unclaimed tokens within a line (split at claimed tokens and commas). */
function freeRuns(lt) {
  const runs = [];
  let cur = [];
  for (const t of lt) {
    if (t.role) { if (cur.length) runs.push(cur); cur = []; continue; }
    cur.push(t);
    if (t.comma) { runs.push(cur); cur = []; }
  }
  if (cur.length) runs.push(cur);
  return runs;
}

function producerFromLine(lt, next = []) {
  // "Château Montrose", "Domaine de la Romanée-Conti", "Grand Vin de Château Latour".
  const first = lt.findIndex((t) => t.role !== 'noise');
  for (let i = 0; i < lt.length; i++) {
    const t = lt[i];
    // The marker itself must be free, except "Champagne" in "Champagne Bollinger".
    if (!isPrefixWord(t.k) || (t.role && !(t.role === 'region' && t.k === 'champagne'))
      || (WEAK_PREFIX.has(t.k) && i !== first)) continue;
    if (!PRODUCER_PREFIX.has(t.k)) {
      // Misread marker word ("CHATFAU"): show it spelled right, in the same case.
      const fixed = LONG_PREFIX.find((p) => oneEdit(t.k, p));
      t.o = t.o === t.o.toUpperCase() ? fixed.toUpperCase() : titleWord(fixed);
      t.k = fixed;
    }
    const run = [t];
    for (let j = i + 1; j < lt.length && run.length < 7; j++) {
      const u = lt[j];
      // Allow a region word only if nothing else names the house ("Château Margaux").
      const onlyPrefix = run.every((r) => PRODUCER_PREFIX.has(r.k) || PARTICLES.has(r.k));
      const samePhrase = u.hit && u.hit === run[run.length - 1].hit; // "Romanée-Conti" is one place
      if (u.role && !(u.role === 'region' && (onlyPrefix || samePhrase)) && !(u.role === 'grape' && onlyPrefix)) break;
      run.push(u);
      if (u.comma) break;
    }
    while (run.length > 1 && PARTICLES.has(run[run.length - 1].k)) run.pop();
    // "CHATEAU" printed small above "PALMER": take the name from the next line.
    if (!WEAK_PREFIX.has(t.k) && run.every((r) => PRODUCER_PREFIX.has(r.k) || PARTICLES.has(r.k)) && run.length === lt.filter((x) => x.role !== 'noise').length) {
      const nextRun = freeRuns(next)[0];
      const cleaned = nextRun && nextRun[0] === next.find((x) => x.role !== 'noise') ? cleanRun(nextRun.slice(0, 4)) : null;
      if (cleaned) return [...run, ...cleaned];
    }
    if (run.length > 1 && run.some((r) => !PRODUCER_PREFIX.has(r.k) && !PARTICLES.has(r.k) && wordlike(r))) {
      // "Champagne Bollinger" → "Bollinger": the region word isn't part of the house name.
      return t.k === 'champagne' ? run.slice(1) : run;
    }
  }
  // "Ridge Vineyards", "Silver Oak Cellars".
  for (let i = 1; i < lt.length; i++) {
    const t = lt[i];
    if (!PRODUCER_SUFFIX.has(t.k) || t.role) continue;
    const run = [t];
    for (let j = i - 1; j >= 0 && run.length < 6; j--) {
      const u = lt[j];
      if (u.role || u.comma) break;
      run.unshift(u);
    }
    const cleaned = cleanRun(run.slice(0, -1));
    if (cleaned) return Object.assign([...cleaned, t], { bySuffix: true });
  }
  return null;
}

/**
 * Heuristically map raw label text (usually messy OCR output) to wine fields.
 * Only fields it found are set; `type` is always set.
 * `exact`: accept a region only if it is spelled right (accents aside).
 */
export function parseLabelText(text, now = new Date(), { exact = false } = {}) {
  const out = {};
  const rawLines = cleanOcrText(text).split('\n');
  const tokens = [];
  const lines = [];
  for (const l of rawLines) {
    const lt = tokenize(l);
    if (!lt.length) continue;
    lt[lt.length - 1].sep = ' ';
    lt[0].lineFirst = true;
    lt[lt.length - 1].lineLast = true;
    const start = tokens.length;
    tokens.push(...lt);
    lines.push({ start, end: tokens.length });
  }
  const lineTokens = (ln) => tokens.slice(ln.start, ln.end);

  // Boilerplate lines (health warnings, web/phone, lot numbers) and importer tails.
  for (const ln of lines) {
    const lt = lineTokens(ln);
    if (lt.some((t) => KILL_LINE_WORDS.has(t.k))) lt.forEach((t) => { t.role = 'noise'; });
  }
  for (const h of claim(tokens, KILL_REST, 'noise')) {
    const ln = lines.find((l) => h.start >= l.start && h.start < l.end);
    for (let i = h.end; i < ln.end; i++) tokens[i].role = 'noise';
  }

  // Numbers: size, alcohol, then years.
  const size = findSize(tokens);
  if (size) out.sizeMl = size;
  markAbv(tokens);
  const nvHit = claim(tokens, compile(['NV', 'N.V.', 'non vintage', 'non-vintage', 'sans année', 'senza annata', 'sin añada', 'multi vintage']
    .map((t) => ({ text: t }))), 'noise').length > 0;
  const vintage = findVintage(tokens, lines, now);
  if (vintage && !(nvHit && vintage.score < 3)) out.vintage = vintage.y;

  // Vocabulary.
  let releaseRegions = () => {};
  const regionHits = claim(tokens, REGIONS, 'region', { fuzzy: !exact });
  if (!regionHits.length && !exact) {
    // A one-word line one letter off a region ("ALSAGE"): shorter words need the line to themselves.
    for (const ln of lines) {
      const free = tokens.slice(ln.start, ln.end).filter((t) => !t.role);
      const t = free[0];
      if (free.length !== 1 || t.k.length < 6 || t.k.length >= FUZZY_MIN || !/^\p{L}+$/u.test(t.k)) continue;
      const e = REGIONS.find((r) => r.keys.length === 1 && r.keys[0].length >= 6 && oneEdit(t.k, r.keys[0]));
      if (e) { const i = tokens.indexOf(t); const hit = { entry: e, start: i, end: i + 1 }; t.role = 'region'; t.hit = hit; regionHits.push(hit); break; }
    }
  }
  if (regionHits.length) {
    // A place in "Bottled by X, Oakville, CA" is the winery's address, not the appellation.
    const lineOf = (i) => lines.find((l) => i >= l.start && i < l.end);
    const byLine = (h) => { const ln = lineOf(h.start); return BY_PHRASES.some((p) => tokens.slice(ln.start, ln.end).some((_, j) => matchAt(tokens, ln.start + j, p.keys))); };
    // Is the place glued to other words on its line ("Vega Sicilia", "La Rioja Alta")?
    const glued = (h) => {
      const ln = lineOf(h.start);
      const before = h.start - 1 >= ln.start && !tokens[h.start - 1].comma ? tokens[h.start - 1] : null;
      const after = h.end < ln.end && !tokens[h.end - 1].comma ? tokens[h.end] : null;
      return [before, after].some((t) => t && !t.role && /^\p{L}/u.test(t.o) && !PARTICLES.has(t.k));
    };
    const pool = regionHits.filter((h) => !byLine(h));
    const lineKeys = (h) => { const ln = lineOf(h.start); return tokens.slice(ln.start, ln.end); };
    // "Appellation Échezeaux Grand Cru Contrôlée", "Rioja DOCa": the label stating its appellation.
    const legal = (h) => lineKeys(h).some((t) => LEGAL_WORDS.has(t.k) || (t.k.length >= FUZZY_MIN && [...LEGAL_WORDS].some((w) => w.length >= FUZZY_MIN && oneEdit(t.k, w))));
    // A place inside a house name ("Domaine de la Romanée-Conti") or the small-print
    // address ("Société Civile …, Vosne-Romanée, Côte-d'Or, France") isn't the appellation.
    const incidental = (h) => {
      const lt = lineKeys(h);
      const i = lt.indexOf(tokens[h.start]);
      return lt.some((t) => COMPANY_WORDS.has(t.k)) || lt.filter((t) => t.comma).length >= 3
        || lt.slice(0, i).some((t) => PRODUCER_PREFIX.has(t.k) && !WEAK_PREFIX.has(t.k) && !PARTICLES.has(t.k));
    };
    const alone = (h) => lineKeys(h).every((t, j, lt) => (j >= lt.indexOf(tokens[h.start]) && j < lt.indexOf(tokens[h.start]) + h.end - h.start) || t.role);
    const rankKey = (h) => [legal(h) ? 0 : 1, incidental(h) ? 1 : 0, h.entry.tier, glued(h) ? 1 : 0, alone(h) ? 0 : 1, REGIONS.indexOf(h.entry)];
    const better = (a, b) => { const ka = rankKey(a); const kb = rankKey(b); for (let i = 0; i < ka.length; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i]; return false; };
    const best = (pool.length ? pool : regionHits).reduce((a, b) => (better(b, a) ? b : a));
    const r = best.entry;
    if (!r.broad) out.appellation = r.appellation;
    out.region = r.region;
    out.country = r.country;
    // "Vega Sicilia": a place name glued to other words is part of a name, unless it's the appellation we chose.
    releaseRegions = () => {
      for (const h of regionHits.filter((x) => x !== best && glued(x) && !byLine(x))) {
        for (let i = h.start; i < h.end; i++) tokens[i].role = undefined;
      }
    };
  }
  // "Vintage Port", "Tawny Port": Port is the appellation even without "Porto" on the label.
  if (!out.region && tokens.some((t, i) => t.k === 'port' && /^(vintage|tawny|ruby|lbv|white|colheita|reserve)$/.test(tokens[i - 1]?.k || ''))) {
    Object.assign(out, { appellation: 'Porto', region: 'Douro', country: 'Portugal' });
  }
  const grapeHits = claim(tokens, GRAPES, 'grape', { allow: ['region'] })
    // A grape inside an appellation counts only when it leads it ("Barbera d'Asti",
    // "Montepulciano d'Abruzzo"), not in "Vino Nobile di Montepulciano".
    .filter((h) => !regionHits.some((r) => h.start > r.start && h.start < r.end));
  const grapes = [...new Set(grapeHits.map((h) => h.entry.name))];
  // "Cabernet" on its own only when no other Cabernet was named.
  const varietals = grapes.filter((g) => g !== 'Cabernet' || !grapes.some((x) => x.startsWith('Cabernet ')))
    .map((g) => (g === 'Cabernet' ? 'Cabernet Sauvignon' : g)).slice(0, 3);
  if (varietals.length) out.varietal = [...new Set(varietals)].join(', ');
  const classHits = claim(tokens, CLASSIFICATIONS, 'class', { allow: ['region'], fuzzy: true })
    // "Chianti Classico", "Saint-Émilion Grand Cru": already part of the appellation.
    .filter((h) => tokens.slice(h.start, h.end).some((t) => t.role === 'class'));
  for (const t of tokens) if (!t.role && isNumToken(t)) t.role = 'num';
  // "Bin 389", "Block 3": the number is part of the wine name.
  tokens.forEach((t, i) => {
    const n = tokens[i + 1];
    if (!t.role && NUMBERED.has(t.k) && n?.role === 'num' && /^\d{1,4}$/.test(n.k) && t.sep !== '' && lines.some((l) => i >= l.start && i + 1 < l.end)) {
      n.role = undefined;
      n.keepNum = true;
    }
  });

  const countryHits = claim(tokens, COUNTRIES, 'noise');
  if (!out.country && countryHits.length) out.country = countryHits[0].entry.country;
  // "Bottled by X": remember X before the phrase words are claimed as noise.
  const byCandidates = [];
  for (const h of claim(tokens, BY_PHRASES, 'noise', { fuzzy: true })) {
    const ln = lines.find((l) => h.start >= l.start && h.start < l.end);
    const run = [];
    for (let i = h.end; i < ln.end && run.length < 6; i++) {
      const t = tokens[i];
      if (t.role) break;
      if (!run.length && TITLES.has(t.k)) { t.role = 'noise'; continue; }
      run.push(t);
      t.role = 'by';
      if (t.comma) break;
    }
    if (run.length) byCandidates.push(run);
  }

  const noiseHits = claim(tokens, NOISE, 'noise', { fuzzy: true });
  releaseRegions();

  out.type = guessType(tokens.map((t) => t.k).join(' '), out);

  // Sentences (back-label prose, importer blurbs) never hold the name.
  const isProse = (lt) => lt.filter((t) => /^\p{L}/u.test(t.o)).length > 10;
  // Producer: a "Château …"/"… Cellars" line, else "bottled by …", else the first line of real words.
  let producerRun = null;
  let producerLine = -1;
  for (let i = 0; i < lines.length && !producerRun; i++) {
    if (!isProse(lineTokens(lines[i]))) producerRun = producerFromLine(lineTokens(lines[i]), lines[i + 1] ? lineTokens(lines[i + 1]) : []);
    if (producerRun) producerLine = i;
  }
  const lineRuns = lines.map((ln) => (isProse(lineTokens(ln)) ? [] : freeRuns(lineTokens(ln)).map(cleanRun).filter(Boolean)));
  // "The Beaux Frères Vineyard" under "BEAUX FRÈRES", bottled by Beaux Frères: the house is the
  // line the bottler statement names, the "… Vineyard" line is the wine.
  if (producerRun?.bySuffix) {
    const named = byCandidates.map((r) => norm(joinTokens(r.filter((t) => t.role === 'by'))));
    const confirmed = lineRuns.flat().find((r) => r !== producerRun && named.some((n) => n.startsWith(norm(joinTokens(r)))));
    if (confirmed) producerRun = confirmed;
  }
  // In Spain "Viña Tondonia", "Viña Ardanza" name the wine; the house is the name printed above it.
  if (producerRun?.[0].k === 'vina' && out.country === 'Spain') {
    const above = lineRuns.slice(0, producerLine).flat().find((r) => r.length <= 6);
    if (above) producerRun = above;
  }
  if (!producerRun) {
    for (const run of byCandidates) {
      const cleaned = cleanRun(run.filter((t) => t.role === 'by'));
      if (!cleaned) continue;
      // "LOUIS ROEDERER" in big print beats "Élaboré par Louis Roederer Reims".
      const byText = norm(joinTokens(cleaned));
      const big = lineRuns.flat().find((r) => byText.startsWith(norm(joinTokens(r))) && byText !== norm(joinTokens(r)));
      producerRun = big || cleaned;
      break;
    }
  }
  // With no sign of wine at all (a receipt, a menu, a random photo), don't guess a producer from stray words.
  const wineEvidence = producerRun || byCandidates.length || regionHits.length || grapeHits.length || classHits.length
    || noiseHits.length || countryHits.length || out.vintage || out.sizeMl || tokens.some((t) => t.role === 'abv');
  if (!producerRun && wineEvidence) producerRun = lineRuns.flat().find((r) => r.length <= 6 && joinTokens(r).length <= 40) || null;
  if (producerRun) {
    out.producer = titleCase(joinTokens(producerRun));
    for (const t of producerRun) t.role = 'producer';
  }

  // Wine name: the next line of real words (with its classification words), plus
  // classification terms found elsewhere ("Reserva", "Spätlese", "Grand Cru").
  let nameTokens = null;
  const producerKey = norm(out.producer || '');
  for (const ln of wineEvidence ? lines : []) {
    const lt = lineTokens(ln);
    // Nor the small-print address ("…, Vosne-Romanée, Côte-d'Or, France").
    if (isProse(lt) || lt.filter((t) => t.comma).length >= 2 || lt.some((t) => COMPANY_WORDS.has(t.k))) continue;
    // Skip a repeat of the producer ("SILVER OAK" above "Silver Oak Cellars").
    const run = freeRuns(lt).map(cleanRun).find((r) => r && !(producerKey && producerKey.includes(norm(joinTokens(r)))));
    if (!run) continue;
    // Extend over classification words on either side ("Les Amoureuses Premier Cru").
    let a = lt.indexOf(run[0]);
    let b = lt.indexOf(run[run.length - 1]) + 1;
    while (a > 0 && lt[a - 1].role === 'class') a--;
    while (b < lt.length && lt[b].role === 'class') b++;
    // "Scharzhofberger Riesling Spätlese": a grape between the name and its Prädikat.
    let c = b;
    while (c < lt.length && (lt[c].role === 'grape' || lt[c].role === 'class')) c++;
    while (c > b && lt[c - 1].role !== 'class') c--;
    b = c;
    nameTokens = lt.slice(a, b);
    if (joinTokens(nameTokens).length <= 50) break;
    nameTokens = null;
  }
  const nameParts = nameTokens ? [titleCase(joinTokens(nameTokens))] : [];
  for (const h of classHits) {
    const span = tokens.slice(h.start, h.end);
    if (nameTokens && span.every((t) => nameTokens.includes(t))) continue;
    const phrase = titleCase(joinTokens(span));
    if (!nameParts.some((p) => norm(p).includes(norm(phrase))) && nameParts.length < 3) nameParts.push(phrase);
  }
  // Burgundy grand crus are named for the vineyard: "Échezeaux Grand Cru", not just "Grand Cru".
  if (GRAND_CRUS.has(out.appellation) && classHits.some((h) => h.entry.text === 'Grand Cru')
    && nameParts.every((p) => CLASSIFICATIONS.some((c) => norm(c.text) === norm(p)))) {
    nameParts.splice(0, nameParts.length, `${out.appellation} Grand Cru`);
  }
  const name = nameParts.join(' ').trim();
  if (name && norm(name) !== norm(out.producer || '') && name.length <= 60) out.name = name;
  const german = ['Germany', 'Austria'].includes(out.country) || GERMAN_CONTEXT.test(norm(text || ''));
  for (const f of ['producer', 'name']) if (out[f]) out[f] = respell(out[f], out.country, german);
  return out;
}

/** Every word of the grapes, places and label terms known here (folded): what labels are made of. */
export const LABEL_WORDS = new Set([...GRAPES, ...REGIONS, ...CLASSIFICATIONS, ...NOISE, ...COUNTRIES, ...BY_PHRASES]
  .flatMap((e) => e.keys).concat([...PRODUCER_PREFIX], [...PRODUCER_SUFFIX], [...LEGAL_WORDS], [...PARTICLES]));
/** Words that mark a producer's name ("Château …", "… Cellars"). */
export const isHouseWord = (k) => PRODUCER_PREFIX.has(k) || PRODUCER_SUFFIX.has(k);
/** Does this word look like one (vowels, no "wInE" case flips), rather than reader's confetti? */
export const looksLikeWord = (w) => wordlike({ o: w, k: tokenKey(w) });

// ---------- Spelling ----------

// Label words OCR often reads without their accents, umlauts or ß, with the countries whose
// labels spell them that way ("Chateau Montelena" in California has no circumflex).
// "*" = any country; "DE" = German-language labels.
const SPELLINGS = `
*|Cuvée|Rosé
DE|Spätlese|Auslese|Beerenauslese|Trockenbeerenauslese|Großes|Gewächs|Prädikat|Prädikatswein|Qualitätswein|Gutsabfüllung|Erzeugerabfüllung|Grüner|Weißburgunder|Grauburgunder|Spätburgunder|Blaufränkisch|Müller|Österreich|Württemberg|Südtirol|Schloß
France|Château|Châteaux|Classé|Réserve|Grande Réserve|Sélection|Récolte|Millésime|Élevé|Côte|Côtes|Crémant|Vignerons|Propriétaire|Héritiers|Frères|Fèvre
Spain,Chile,Argentina,Uruguay|Viña|Viñedos|Añada|Señorío|Selección|Marqués|Rías
Portugal|Denominação
`;
const SPELL = new Map();
const SPELL_FUZZY = [];
function addSpelling(word, scope) {
  const k = norm(word);
  if (!/[^a-z]/i.test(word.normalize('NFD').replace(STRIP_MARKS, '')) && word === k) return; // nothing to restore
  if (!SPELL.has(k)) SPELL.set(k, { word, scope });
}
for (const line of SPELLINGS.trim().split('\n')) {
  const [scope, ...words] = line.split('|');
  for (const w of words) for (const part of w.split(' ')) { addSpelling(part, scope); if (scope === 'DE' && part.length >= FUZZY_MIN) SPELL_FUZZY.push(part); }
}
// Place names from the region list, for labels from that country ("Romanee" → "Romanée").
for (const r of REGIONS) {
  for (const part of r.text.split(/[\s-]+/)) if (part.length > 3 && part !== norm(part)) addSpelling(part, r.country === 'Germany' || r.country === 'Austria' ? 'DE' : r.country);
}

/**
 * Restore the accents, umlauts and ß of known label words that OCR dropped or garbled
 * ("Spatlese" → "Spätlese", "CHATEAU" → "CHÂTEAU" on a French label). Unknown words,
 * including most proper names, are left as read.
 */
export function respell(str, country = '', german = false) {
  const allowed = (scope) => scope === '*' || (scope === 'DE' ? german : scope.split(',').includes(country));
  return String(str).replace(/\p{L}+/gu, (w) => {
    const k = norm(w);
    let hit = SPELL.get(k);
    if (!hit && german && k.length >= FUZZY_MIN) {
      const near = SPELL_FUZZY.find((v) => oneEdit(k, norm(v)));
      if (near) hit = { word: near, scope: 'DE' };
    }
    if (!hit || !allowed(hit.scope) || hit.word === w) return w;
    if (w === w.toUpperCase()) return hit.word.toUpperCase();
    if (w === w.toLowerCase()) return hit.word.toLowerCase();
    return hit.word.charAt(0).toUpperCase() + hit.word.slice(1);
  });
}

const has = (k, re) => re.test(k);
const WHITE_APPELLATIONS = / (chablis|meursault|montrachet|corton charlemagne|pouilly fuisse|pouilly fume|sancerre|vouvray|savennieres|muscadet|condrieu|chateau grillet|saint veran|macon|soave|gavi|vernaccia|verdicchio|orvieto|fiano|greco di tufo|lugana|rueda|rias baixas|vinho verde|alsace|entre deux mers|mosel|rheingau|wachau|marlborough|collio|alto adige|picpoul de pinet|jurancon|montlouis|quincy|menetou salon) /;

/**
 * Guess the wine type from label text (any case/accents) and already-found fields.
 * Order: sparkling, fortified, dessert, rosé, orange, explicit colour words,
 * grape colour, white appellations, then Red.
 */
export function guessType(text, f = {}) {
  const k = ` ${tokenize(norm(text || '')).map((t) => t.k).join(' ')} `;
  if (has(k, / (champagne|prosecco|cava|cremant|spumante|frizzante|sekt|brut|sparkling|petillant|pet nat|mousseux|franciacorta|methode traditionnelle|methode champenoise|metodo classico|blanc de blancs|blanc de noirs|extra dry|lambrusco|moscato d asti) /)
    || (has(k, / asti /) && !has(k, / (barbera|dolcetto) d asti /))) return 'Sparkling';
  if (has(k, / (port|porto|oporto|madeira|sherry|jerez|xeres|marsala|fortified|tawny|lbv|late bottled|oloroso|amontillado|palo cortado|manzanilla|pedro ximenez|vin doux naturel|banyuls|maury|rivesaltes) /)) return 'Fortified';
  if (has(k, / (sauternes|barsac|loupiac|monbazillac|coteaux du layon|quarts de chaume|bonnezeaux|aszu|eszencia|puttonyos|ice ?wine|icewine|eiswein|late harvest|vendanges? tardives?|selection de grains nobles|beerenauslese|trockenbeerenauslese|auslese|passito|recioto|vin santo|vinsanto|vin de paille|straw wine|dessert|botrytis|moelleux|liquoreux) /)
    || (has(k, / tokaji? /) && !has(k, / (dry|szaraz|furmint) /))) return 'Dessert';
  if ((has(k, / (rose|rosado|rosato|vin gris|blush|white zinfandel|tavel) /) && !has(k, / (la|de) rose /))) return 'Rosé';
  if (has(k, / (orange wine|skin contact|skin fermented|ramato|amber wine) /)) return 'Orange';
  if (has(k, / (rouge|rosso|tinto|red wine|rotwein|vino tinto|vin rouge) /)) return 'Red';
  const kw = k.replace(/ cheval blanc /g, ' ');
  if (has(kw, / (vin blanc|bianco|blanco|branco|white wine|weisswein|bourgogne blanc|rioja blanco) /)) return 'White';
  let firstGrape = String(f.varietal || '').split(',')[0].trim();
  if (!firstGrape) {
    // No varietal given: look for a grape in the text itself.
    const toks = k.trim().split(' ').map((w) => ({ k: w }));
    firstGrape = claim(toks, GRAPES, 'grape')[0]?.entry.name || '';
  }
  if (GRAPE_COLOR[firstGrape]) return GRAPE_COLOR[firstGrape] === 'W' ? 'White' : 'Red';
  const app = ` ${tokenize(norm(f.appellation || '')).map((t) => t.k).join(' ')} `;
  if (WHITE_APPELLATIONS.test(app) || WHITE_APPELLATIONS.test(k)) return 'White';
  if (has(kw, / (blanc|white|weiss) /)) return 'White';
  return 'Red';
}

// ---------- Claude vision ----------

const LABEL_SCHEMA = {
  type: 'object',
  properties: {
    is_wine_label: { type: 'boolean', description: 'True if the photo shows a wine label or bottle; false for anything else.' },
    producer: { type: 'string', description: 'Winery / producer, e.g. "Château Margaux". Empty string if unknown.' },
    wine_name: { type: 'string', description: 'Cuvée or wine name, excluding the producer; include classification such as "Reserva" or "Spätlese". Empty string if none.' },
    vintage: { type: 'integer', description: 'Vintage year, or 0 for non-vintage / not visible. Not a founding year ("since 1855").' },
    wine_type: { type: 'string', enum: WINE_TYPES },
    varietal: { type: 'string', description: 'Grape(s), e.g. "Nebbiolo" or "Cabernet Sauvignon, Merlot". Empty if unknown.' },
    appellation: { type: 'string', description: 'Appellation / sub-region on the label. Empty if none.' },
    region: { type: 'string', description: 'Wider region, e.g. "Bordeaux", "Napa Valley". Empty if unknown.' },
    country: { type: 'string' },
    size_ml: { type: 'integer', description: 'Bottle size in ml; 750 if not shown.' },
    drink_from_year: { type: 'integer', description: 'First year of the expected drinking window, or 0 if no informed estimate.' },
    drink_by_year: { type: 'integer', description: 'Last year of the expected drinking window, or 0 if no informed estimate.' },
    window_notes: { type: 'string', description: 'One short sentence on why that window (style, producer reputation, vintage quality).' },
    estimated_value_usd: { type: 'integer', description: 'Typical current retail price in USD for this wine and vintage, or 0 if unsure.' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
  },
  required: ['is_wine_label', 'producer', 'wine_name', 'vintage', 'wine_type', 'varietal', 'appellation', 'region', 'country',
    'size_ml', 'drink_from_year', 'drink_by_year', 'window_notes', 'estimated_value_usd', 'confidence'],
  additionalProperties: false,
};

const PROMPT = `This is a photo of a wine bottle label. Read the label and identify the wine.
Fill in every field. Use only what is on the label for producer, wine name, vintage and size; you may use
your wine knowledge for grape, region, the drinking window and a typical retail value.
For the drinking window, give the years a knowledgeable sommelier would suggest for this producer and vintage
(not just the style average). If the photo is not a wine label, set is_wine_label to false, confidence to "low",
text fields to empty strings and numbers to 0.`;

const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

/** Split a base64 image data URL into the media type and payload Claude expects. */
export function splitDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:(image\/[a-z+.-]+);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!m) throw new LabelError('That image couldn’t be prepared for Claude. Try another photo', 'image');
  const mediaType = m[1].toLowerCase().replace('image/jpg', 'image/jpeg');
  if (!MEDIA_TYPES.includes(mediaType)) throw new LabelError('Claude reads JPEG, PNG, GIF or WebP photos only', 'image');
  return { mediaType, data: m[2].replace(/\s+/g, '') };
}

const isA = (err, A, name) => typeof A?.[name] === 'function' && err instanceof A[name];

/**
 * Turn an SDK error into a LabelError with a friendly, actionable message.
 * `A` is the SDK's default export (Anthropic), whose statics are the typed error
 * classes; status codes are the fallback when classes aren't available.
 */
export function friendlyClaudeError(err, A = {}, { model = '', online } = {}) {
  if (err instanceof LabelError) return err;
  const status = typeof err?.status === 'number' ? err.status : undefined;
  const type = err?.type || err?.error?.error?.type || err?.error?.type || '';
  const apiMsg = String(err?.apiMessage || err?.error?.error?.message || err?.error?.message || '');
  const isOnline = online ?? (typeof navigator !== 'undefined' ? navigator.onLine !== false : true);
  const make = (msg, code) => new LabelError(msg, code, err);

  if (isA(err, A, 'APIUserAbortError') || err?.name === 'AbortError') return make('Label reading was cancelled', 'aborted');
  if (isA(err, A, 'APIConnectionTimeoutError') || /timed? ?out/i.test(err?.message || '') && status === undefined) {
    return make('Claude took too long to answer. Try again', 'timeout');
  }
  if (isA(err, A, 'APIConnectionError') || (status === undefined && /fetch|network|connection/i.test(err?.message || ''))) {
    return isOnline
      ? make('Couldn’t reach api.anthropic.com. Check your connection (or an ad blocker or firewall blocking it) and try again', 'network')
      : make('You’re offline. Connect to the internet to read labels with Claude', 'offline');
  }
  if (isA(err, A, 'CredentialsError')) return make('Add your Anthropic API key in Settings → Label reading', 'auth');
  if (type === 'billing_error' || isA(err, A, 'PaymentRequiredError') || status === 402 || /credit balance/i.test(apiMsg)) {
    return make('Your Anthropic account is out of credit. Add credit in the Claude Console, then try again', 'billing');
  }
  if (isA(err, A, 'AuthenticationError') || status === 401) {
    return make('Your Anthropic API key was rejected. Check it in Settings → Label reading', 'auth');
  }
  if (isA(err, A, 'PermissionDeniedError') || status === 403) {
    return make('This API key isn’t allowed to make this request. Check the key’s workspace and permissions in the Claude Console', 'permission');
  }
  if (isA(err, A, 'NotFoundError') || status === 404) {
    return make(`The model “${model || 'configured'}” wasn’t found. Check the model name in Settings`, 'model');
  }
  if (isA(err, A, 'RateLimitError') || status === 429) {
    return make('Too many requests to Claude right now (rate limit). Wait a minute and try again', 'rate_limit');
  }
  if (isA(err, A, 'ContentTooLargeError') || status === 413) return make('That photo is too large for Claude. Try a smaller photo', 'image');
  if (isA(err, A, 'OverloadedError') || status === 529 || type === 'overloaded_error') {
    return make('Claude is overloaded right now. Try again in a few minutes, or use on-device reading', 'overloaded');
  }
  if (isA(err, A, 'InternalServerError') || (status !== undefined && status >= 500)) {
    return make(`Anthropic’s service had a problem (error ${status ?? 500}). Try again shortly`, 'server');
  }
  if (isA(err, A, 'BadRequestError') || status === 400) {
    if (/image/i.test(apiMsg) || /^(image|media)_/.test(err?.errorCode || '')) {
      return make('Claude couldn’t process this photo. Try another photo', 'image');
    }
    return make(`Claude rejected the request${apiMsg ? `: ${apiMsg.replace(/\.$/, '')}` : ''}`, 'bad_request');
  }
  if (/Failed to parse structured output/i.test(err?.message || '')) {
    return make('Claude’s answer couldn’t be read. Try again', 'parse');
  }
  if (isA(err, A, 'APIError') && status !== undefined) return make(`Claude returned an error (${status}). Try again`, 'api');
  return make(String(err?.message || err || 'Unknown error').replace(/\.$/, ''), 'unknown');
}

async function loadSdk() {
  try {
    const [sdk, helpers] = await Promise.all([
      import(/* @vite-ignore */ SDK_URL),
      import(/* @vite-ignore */ SDK_SCHEMA_URL),
    ]);
    return { Anthropic: sdk.default, betaJSONSchemaOutputFormat: helpers.betaJSONSchemaOutputFormat };
  } catch (err) {
    throw new LabelError(`Couldn’t load the Claude client.${offlineHint()} Check your connection and try again`, 'offline', err);
  }
}

/**
 * Read a label with Claude vision. The API key stays in this browser and is
 * sent only to api.anthropic.com.
 *
 * opts (all optional): signal (AbortSignal to cancel), fetch (custom fetch, for tests),
 * sdk ({ Anthropic, betaJSONSchemaOutputFormat }, to inject the SDK instead of loading the vendored copy).
 * Throws LabelError with a user-facing message and a `code`.
 */
export async function claudeReadLabel(dataUrl, apiKey, model = 'claude-opus-5-5', opts = {}) {
  if (!String(apiKey || '').trim()) throw new LabelError('Add your Anthropic API key in Settings → Label reading', 'auth');
  const { mediaType, data } = splitDataUrl(dataUrl);
  const { Anthropic, betaJSONSchemaOutputFormat } = opts.sdk || await loadSdk();
  const client = new Anthropic({
    apiKey: String(apiKey).trim(),
    dangerouslyAllowBrowser: true,
    timeout: 120_000,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
  });

  let response;
  try {
    response = await client.beta.messages.parse({
      model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaJSONSchemaOutputFormat(LABEL_SCHEMA) },
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
          { type: 'text', text: PROMPT },
        ],
      }],
    }, opts.signal ? { signal: opts.signal } : undefined);
  } catch (err) {
    throw friendlyClaudeError(err, Anthropic, { model });
  }

  if (response.stop_reason === 'refusal') {
    throw new LabelError('Claude declined to read this photo. Try a different photo', 'refusal');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new LabelError('Claude’s answer was cut off. Try again', 'parse');
  }
  const r = response.parsed_output;
  if (!r || typeof r !== 'object') throw new LabelError('Claude didn’t return label details. Try a clearer photo', 'parse');
  return { fields: claudeToFields(r), raw: r };
}

const str = (v, max = 120) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0);

/** Map Claude's structured answer to form fields, discarding implausible values. */
export function claudeToFields(r = {}, now = new Date()) {
  const year = now.getFullYear();
  const confidence = ['high', 'medium', 'low'].includes(r.confidence) ? r.confidence : 'low';
  const f = {
    producer: str(r.producer),
    name: str(r.wine_name),
    vintage: int(r.vintage) >= 1800 && int(r.vintage) <= year + 1 ? int(r.vintage) : '',
    type: 'Red',
    varietal: str(r.varietal),
    appellation: str(r.appellation),
    region: str(r.region),
    country: str(r.country, 60),
    sizeMl: int(r.size_ml) > 0 ? snapSize(int(r.size_ml)) : 750,
  };
  const typeName = str(r.wine_type, 20);
  const typeMatch = WINE_TYPES.find((t) => norm(t) === norm(typeName));
  f.type = typeMatch || guessType([f.name, f.varietal, f.appellation, f.region].join(' '), f);

  // Not a label (or nothing legible): don't let a guessed window or price through.
  const identified = f.producer || f.name || f.vintage || f.varietal || f.appellation;
  if (r.is_wine_label === false || (!identified && confidence === 'low')) {
    return { ...f, confidence: 'low' };
  }
  const from = int(r.drink_from_year);
  const by = int(r.drink_by_year);
  if (from >= 1900 && by >= from && by <= 2200) {
    f.drinkFrom = from;
    f.drinkBy = by;
    f.windowNote = str(r.window_notes, 300);
    f.windowSource = 'claude';
  }
  const value = int(r.estimated_value_usd);
  if (value > 0 && value < 1_000_000) f.value = value;
  f.confidence = confidence;
  return f;
}
