// The on-device label reader's arithmetic (js/paddle-core.js) and its model files
// (js/paddle.js): box finding, cropping, CTC decoding, line layout, download checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { detSize, detInput, minAreaRect, convexHull, boxesFromMap, cropBox, recInput, ctcDecode, groupLines, readPhoto, resizeExact } from '../js/paddle-core.js';
import { loadModels, paddleSupported, MODEL_FILES, MODEL_BASE, MODEL_CACHE } from '../js/paddle.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} ≈ ${b}`);

/** A probability map with one filled rotated rectangle. */
function mapWith(W, H, rects, p = 0.9) {
  const m = new Float32Array(W * H);
  for (const { cx, cy, w, h, angle = 0 } of rects) {
    const c = Math.cos(angle); const s = Math.sin(angle);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = x + 0.5 - cx; const dy = y + 0.5 - cy;
      if (Math.abs(dx * c + dy * s) <= w / 2 && Math.abs(dy * c - dx * s) <= h / 2) m[y * W + x] = p;
    }
  }
  return m;
}

test('detSize: longest side near the target, multiples of 32, never zero', () => {
  assert.deepEqual(detSize(1536, 2048, 736), { width: 544, height: 736 });
  assert.deepEqual(detSize(4000, 20, 736), { width: 736, height: 32 });
});

test('detInput: planar BGR, normalised', () => {
  const x = detInput({ data: new Uint8ClampedArray([255, 0, 0, 255]), width: 1, height: 1 });
  near(x[0], (0 - 0.485) / 0.229, 1e-5, 'blue first');
  near(x[2], (1 - 0.406) / 0.225, 1e-5, 'red last');
});

test('minAreaRect: a tilted rectangle comes back with its angle, always within 45° of level', () => {
  for (const deg of [0, 8, -20, 44]) {
    const a = (deg * Math.PI) / 180;
    const pts = [[-50, -10], [50, -10], [50, 10], [-50, 10], [0, 0]].map(([x, y]) => [200 + x * Math.cos(a) - y * Math.sin(a), 100 + x * Math.sin(a) + y * Math.cos(a)]);
    const r = minAreaRect(convexHull(pts));
    near(r.cx, 200, 1e-6); near(r.cy, 100, 1e-6); near(r.w, 100, 1e-6); near(r.h, 20, 1e-6); near(r.angle, a, 1e-6);
  }
  const tall = minAreaRect(convexHull([[0, 0], [10, 0], [10, 80], [0, 80]]));
  near(tall.angle, 0, 1e-9); near(tall.h, 80, 1e-9, 'a tall box stays tall');
});

test('boxesFromMap: separate boxes, grown, scaled to the photo; faint and tiny ones dropped', () => {
  const tilt = (5 * Math.PI) / 180;
  const map = mapWith(160, 96, [{ cx: 60, cy: 25, w: 80, h: 12, angle: tilt }, { cx: 100, cy: 70, w: 50, h: 10 }]);
  mapWith(160, 96, [{ cx: 20, cy: 80, w: 20, h: 8 }], 0.35).forEach((v, i) => { if (v) map[i] = v; }); // above thresh, below boxThresh
  map[5 * 160 + 150] = 0.95; // a speck
  const boxes = boxesFromMap(map, 160, 96, { thresh: 0.3, boxThresh: 0.6, unclip: 1.5, scaleX: 2, scaleY: 2 });
  assert.equal(boxes.length, 2);
  const [a, b] = boxes.sort((p, q) => p.cy - q.cy);
  near(a.cx, 120, 3); near(a.cy, 50, 3); near(a.angle, tilt, 0.03);
  assert.ok(a.w > 160 && a.h > 24 && a.h < 60, `grown: ${a.w} × ${a.h}`);
  near(b.angle, 0, 1e-6);
  assert.ok(a.score > 0.75);
  assert.deepEqual(boxesFromMap(new Float32Array(64), 8, 8), []);
  assert.equal(boxesFromMap(map, 160, 96, { maxBoxes: 1 }).length, 1);
});

test('cropBox: a tilted box comes out level at the recogniser’s height; boxes off the edge are safe', () => {
  // White photo with a tilted bar whose left half is red and right half blue.
  const W = 300; const H = 200; const a = 0.3;
  const data = new Uint8ClampedArray(W * H * 4).fill(255);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - 150) * Math.cos(a) + (y - 100) * Math.sin(a); const v = (y - 100) * Math.cos(a) - (x - 150) * Math.sin(a);
    if (Math.abs(u) < 80 && Math.abs(v) < 16) data.set(u < 0 ? [255, 0, 0] : [0, 0, 255], (y * W + x) * 4);
  }
  const c = cropBox({ data, width: W, height: H }, { cx: 150, cy: 100, w: 150, h: 28, angle: a });
  assert.equal(c.height, 48);
  near(c.width, (150 * 48) / 28, 1);
  const px = (x, y) => [...c.data.slice((y * c.width + x) * 4, (y * c.width + x) * 4 + 3)];
  for (const y of [4, 24, 44]) { assert.deepEqual(px(20, y), [255, 0, 0]); assert.deepEqual(px(c.width - 20, y), [0, 0, 255]); }
  const edge = cropBox({ data, width: W, height: H }, { cx: 295, cy: 198, w: 60, h: 20, angle: 0 });
  assert.ok(edge.data.every((v) => Number.isFinite(v)));
  const inp = recInput(c);
  assert.equal(inp.width, 320, 'short lines are padded');
  assert.equal(inp.data[0 * 48 * 320 + 24 * 320 + 20], -1, 'blue channel first: none in red');
  assert.equal(inp.data[24 * 320 + 319], 0, 'padding is mid-grey');
});

test('ctcDecode: repeats merge, blanks separate doubles, confidence is over kept characters', () => {
  const dict = ['a', 'l', 'e', ' '];
  const steps = [1, 1, 0, 2, 2, 0, 2, 3, 4, 4, 1, 0]; // a a _ l l _ l e ␣ ␣ a _
  const probs = new Float32Array(steps.length * 5).fill(0.01);
  steps.forEach((k, t) => { probs[t * 5 + k] = k === 3 ? 0.5 : 0.9; });
  const r = ctcDecode(probs, steps.length, 5, dict);
  assert.equal(r.text, 'alle a');
  near(r.conf, (0.9 * 4 + 0.5) / 5, 1e-6);
  const blank = new Float32Array(10); blank[0] = blank[5] = 1;
  assert.deepEqual(ctcDecode(blank, 2, 5, dict), { text: '', conf: 0, chars: [] });
});

test('groupLines: top to bottom on a tilted label; side-by-side boxes join; empty ones go', () => {
  const t = 0.15;
  const at = (u, v, w, h) => ({ cx: u * Math.cos(t) - v * Math.sin(t) + 300, cy: u * Math.sin(t) + v * Math.cos(t) + 300, w, h, angle: t });
  const lines = groupLines([
    { text: 'VALLEY', conf: 1, box: at(120, 100, 180, 30) },
    { text: '', conf: 0, box: at(0, 200, 50, 20) },
    { text: 'DUCKHORN', conf: 0.9, box: at(0, 0, 400, 80) },
    { text: 'NAPA', conf: 0.7, box: at(-120, 100, 120, 30) },
  ]);
  assert.deepEqual(lines.map((l) => l.text), ['DUCKHORN', 'NAPA VALLEY']);
  assert.equal(lines[0].height, 80);
  near(lines[1].conf, (0.7 * 4 + 6) / 10, 1e-9);
  assert.deepEqual(groupLines([]), []);
});

test('resizeExact averages', () => {
  const r = resizeExact({ data: new Uint8ClampedArray([0, 0, 0, 255, 200, 200, 200, 255]), width: 2, height: 1 }, 1, 1);
  assert.deepEqual([...r.data], [100, 100, 100, 255]);
});

test('readPhoto: a stub pair of networks, tall boxes tried both ways', async () => {
  const img = { data: new Uint8ClampedArray(320 * 320 * 4).fill(255), width: 320, height: 320 };
  let n = 0;
  const net = {
    det: async (x, w, h) => { assert.equal(x.length, 3 * w * h); return mapWith(w, h, [{ cx: 160, cy: 60, w: 160, h: 20 }, { cx: 40, cy: 200, w: 16, h: 120 }]); },
    rec: async (x, w, h) => { assert.equal(x.length, 3 * w * h); n++; const p = new Float32Array(3); p[n === 3 ? 2 : 1] = n === 3 ? 0.95 : 0.6; return { data: p, steps: 1, classes: 3 }; },
  };
  const r = await readPhoto(img, net, ['X', 'Y'], { side: 320 });
  assert.equal(n, 3, 'one level box, one tall box read twice');
  assert.deepEqual(r.lines.map((l) => l.text), ['X', 'Y'], 'the surer way up wins');
});

// ---------- Model files ----------

/** fetch/caches stand-ins serving bodies made to order; MODEL_FILES is patched to match them. */
function fakeEnv(bodies) {
  const store = new Map();
  const env = {
    crypto: webcrypto, fetched: [], store,
    fetch: async (url) => { env.fetched.push(url); const f = MODEL_FILES.find((m) => MODEL_BASE + m.path === url); return new Response(bodies[f.key]); },
    caches: { open: async (name) => { assert.equal(name, MODEL_CACHE); return {
      match: async (u) => store.get(u)?.clone(), put: async (u, r) => { store.set(u, r); }, delete: async (u) => store.delete(u) }; } },
  };
  return env;
}
async function withFiles(bodies, fn) {
  const saved = MODEL_FILES.map((f) => ({ ...f }));
  MODEL_FILES.forEach((f) => { f.bytes = bodies[f.key].length; f.sha256 = createHash('sha256').update(bodies[f.key]).digest('hex'); });
  try { await fn(); } finally { MODEL_FILES.forEach((f, i) => Object.assign(f, saved[i])); }
}
const BODIES = { det: 'detector-bytes', rec: 'recogniser-bytes', dict: '{"characters":["a","b"]}' };

test('loadModels: downloads once, keeps verified copies, then works offline', async () => {
  await withFiles(BODIES, async () => {
    const env = fakeEnv(BODIES);
    const seen = [];
    const m = await loadModels({ env, onProgress: (p) => seen.push(p) });
    assert.deepEqual(m.dict, ['a', 'b']);
    assert.equal(new TextDecoder().decode(m.det), BODIES.det);
    assert.equal(env.fetched.length, 3);
    assert.equal(seen.at(-1), 1);
    env.fetch = async () => { throw new TypeError('offline'); };
    assert.deepEqual((await loadModels({ env })).dict, ['a', 'b']);
    // A cached copy that no longer matches is replaced, not used.
    env.store.set(MODEL_BASE + MODEL_FILES[0].path, new Response('tampered bytes'));
    await assert.rejects(loadModels({ env }), /offline/);
    assert.ok(!env.store.has(MODEL_BASE + MODEL_FILES[0].path));
  });
});

test('loadModels: a file with the wrong hash is refused and never cached; stopping leaves nothing behind', async () => {
  await withFiles(BODIES, async () => {
    const env = fakeEnv({ ...BODIES, det: 'detector-BYTES' });
    await assert.rejects(loadModels({ env }), /integrity/);
    assert.equal(env.store.size, 0);
    const big = fakeEnv({ ...BODIES, det: `${BODIES.det} and more` });
    await assert.rejects(loadModels({ env: big }), /larger than expected|abort/i);
    const ctl = new AbortController();
    const slow = fakeEnv(BODIES);
    const get = slow.fetch;
    slow.fetch = async (u) => { ctl.abort(); return get(u); };
    await assert.rejects(loadModels({ env: slow, signal: ctl.signal }));
    assert.equal(slow.store.size, 0, 'erasing mid-download leaves no copy');
  });
});

test('models come from the one allowed CDN at a pinned version; unsupported browsers are told apart up front', () => {
  assert.match(MODEL_BASE, /^https:\/\/cdn\.jsdelivr\.net\/npm\/.+@\d+\.\d+\.\d+\//);
  for (const f of MODEL_FILES) assert.match(f.sha256, /^[0-9a-f]{64}$/);
  const env = { document: {}, Worker: class {}, crypto: webcrypto, fetch, WebAssembly };
  assert.equal(paddleSupported(env), true);
  assert.equal(paddleSupported({ ...env, WebAssembly: { validate: () => false } }), false, 'no SIMD');
  assert.equal(paddleSupported({ ...env, crypto: {} }), false, 'can’t check hashes');
  assert.equal(paddleSupported({}), false);
});
