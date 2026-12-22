// Web Worker: runs PaddleOCR's two networks (find the text, read the text) with
// onnxruntime-web, off the main thread. js/paddle.js starts it, hands it the model
// files (already downloaded and checked) and then photos, one at a time.
//
//   in   { type: 'init', det, rec, dict }        ArrayBuffers (transferred), string[]
//        { type: 'read', data, width, height }   RGBA ArrayBuffer (transferred)
//   out  { type: 'ready' } | { type: 'progress', p } | { type: 'result', lines, ms } | { type: 'error', message }
import * as ort from '../vendor/onnxruntime-web-1.18.0/ort.wasm-core.min.js';
import { readPhoto } from './paddle-core.js';

// One thread: threads need cross-origin isolation headers GitHub Pages can't send. This is also
// the last release with a build whose memory isn't declared shared (and 4 GB) up front.
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': new URL('../vendor/onnxruntime-web-1.18.0/ort-wasm-simd.wasm', import.meta.url).href };
ort.env.logLevel = 'error';

/** Longest side the text finder works at, and PP-OCRv6 small's own thresholds. */
const DET_SIDE = 736;
const DET_OPTS = { thresh: 0.2, boxThresh: 0.45, unclip: 1.4 };

// The models take and give 16-bit floats (half the download). Browsers without
// Float16Array hand onnxruntime the raw bits instead.
const NATIVE_F16 = typeof Float16Array !== 'undefined' && typeof Float16Array.from === 'function';
function toHalf(a) {
  if (NATIVE_F16) return new Float16Array(a);
  const out = new Uint16Array(a.length);
  const f = new Float32Array(1);
  const u = new Uint32Array(f.buffer);
  for (let i = 0; i < a.length; i++) {
    f[0] = a[i];
    const e = ((u[0] >>> 23) & 255) - 112;
    const sign = (u[0] >>> 16) & 0x8000;
    out[i] = e <= 0 ? sign : sign | (e << 10) | ((u[0] & 0x7fffff) >>> 13);
  }
  return out;
}
let halfTable = null;
function fromHalf(a) {
  if (!(a instanceof Uint16Array)) return new Float32Array(a);
  if (!halfTable) {
    halfTable = new Float32Array(65536);
    for (let h = 0; h < 65536; h++) {
      const e = (h >> 10) & 31;
      const m = h & 1023;
      halfTable[h] = (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : (2 ** -14 * m) / 1024);
    }
  }
  const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = halfTable[a[i]];
  return out;
}

let det = null;
let rec = null;
let dict = [];

async function run(session, data, width, height) {
  const input = new ort.Tensor('float16', toHalf(data), [1, 3, height, width]);
  const outputs = await session.run({ [session.inputNames[0]]: input });
  const t = outputs[session.outputNames[0]];
  const out = { data: fromHalf(t.data), dims: t.dims };
  input.dispose();
  for (const k of Object.keys(outputs)) outputs[k].dispose();
  return out;
}

const net = {
  det: async (data, w, h) => (await run(det, data, w, h)).data,
  rec: async (data, w, h) => {
    const { data: probs, dims } = await run(rec, data, w, h);
    return { data: probs, steps: dims[1], classes: dims[2] };
  },
};

async function init(msg) {
  // No arena: memory freed after one photo is reused for the next instead of kept twice over.
  const opts = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', enableCpuMemArena: false, enableMemPattern: false };
  det = await ort.InferenceSession.create(new Uint8Array(msg.det), opts);
  rec = await ort.InferenceSession.create(new Uint8Array(msg.rec), opts);
  dict = msg.dict;
}

self.onmessage = async ({ data: msg }) => {
  try {
    if (msg.type === 'init') {
      await init(msg);
      self.postMessage({ type: 'ready' });
    } else if (msg.type === 'read') {
      const img = { data: new Uint8ClampedArray(msg.data), width: msg.width, height: msg.height };
      const { lines, ms } = await readPhoto(img, net, dict, { side: DET_SIDE, det: DET_OPTS, onProgress: (p) => self.postMessage({ type: 'progress', p }) });
      self.postMessage({ type: 'result', lines, ms });
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
