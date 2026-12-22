// The arithmetic around PaddleOCR's two networks, in plain JS (no OpenCV, no DOM, no
// ONNX): used by js/paddle-worker.js and by the Node tests.
//
//   detection    photo → detInput → [network] → boxesFromMap → rotated text boxes
//   recognition  box → cropBox → recInput → [network] → ctcDecode → text + confidence
//   layout       groupLines → lines of text, top to bottom
//
// Follows PaddleOCR's DBPostProcess and CTCLabelDecode (Apache License 2.0), written
// from the published algorithm. An image here is { data: RGBA bytes, width, height }.
// A box is { cx, cy, w, h, angle }: centre, size along and across the text, and the
// text's direction in radians (y points down).

// ---------- Detection: input ----------

/** Size the network sees: longest side near `side`, both sides multiples of 32. */
export function detSize(width, height, side = 960) {
  const k = side / Math.max(width, height);
  const r32 = (v) => Math.max(32, Math.round((v * k) / 32) * 32);
  return { width: r32(width), height: r32(height) };
}

const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

/** RGBA pixels → normalised planar BGR (the order PaddleOCR's models were trained on). */
export function detInput({ data, width, height }) {
  const n = width * height;
  const out = new Float32Array(n * 3);
  for (let c = 0; c < 3; c++) {
    const lut = new Float32Array(256);
    for (let v = 0; v < 256; v++) lut[v] = (v / 255 - MEAN[c]) / STD[c];
    const from = 2 - c;
    for (let i = 0, o = c * n; i < n; i++, o++) out[o] = lut[data[i * 4 + from]];
  }
  return out;
}

// ---------- Detection: output ----------

/** Convex hull (monotone chain) of [x, y] points. */
export function convexHull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.reverse())];
}

/** Smallest rotated rectangle around a convex hull, with |angle| ≤ 45°. */
export function minAreaRect(hull) {
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    let u0 = Infinity; let u1 = -Infinity; let v0 = Infinity; let v1 = -Infinity;
    for (const [x, y] of hull) {
      const u = x * ux + y * uy;
      const v = y * ux - x * uy;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const area = (u1 - u0) * (v1 - v0);
    if (!best || area < best.area - 1e-6) best = { area, ux, uy, u0, u1, v0, v1 };
  }
  if (!best) return { cx: hull[0]?.[0] || 0, cy: hull[0]?.[1] || 0, w: 0, h: 0, angle: 0 };
  const { ux, uy, u0, u1, v0, v1 } = best;
  const u = (u0 + u1) / 2;
  const v = (v0 + v1) / 2;
  let w = u1 - u0;
  let h = v1 - v0;
  let angle = Math.atan2(uy, ux);
  // The same rectangle can be described by four directions: take the one nearest horizontal.
  while (angle > Math.PI / 4 + 1e-9) { angle -= Math.PI / 2; [w, h] = [h, w]; }
  while (angle < -Math.PI / 4 - 1e-9) { angle += Math.PI / 2; [w, h] = [h, w]; }
  return { cx: u * ux - v * uy, cy: u * uy + v * ux, w, h, angle };
}

/** Mean of the probability map inside a box. */
function boxScore(map, W, H, box) {
  const c = Math.cos(box.angle);
  const s = Math.sin(box.angle);
  const ex = (Math.abs(c) * box.w + Math.abs(s) * box.h) / 2;
  const ey = (Math.abs(s) * box.w + Math.abs(c) * box.h) / 2;
  let sum = 0;
  let n = 0;
  for (let y = Math.max(0, Math.floor(box.cy - ey)); y <= Math.min(H - 1, Math.ceil(box.cy + ey)); y++) {
    for (let x = Math.max(0, Math.floor(box.cx - ex)); x <= Math.min(W - 1, Math.ceil(box.cx + ex)); x++) {
      const dx = x + 0.5 - box.cx;
      const dy = y + 0.5 - box.cy;
      if (Math.abs(dx * c + dy * s) > box.w / 2 || Math.abs(dy * c - dx * s) > box.h / 2) continue;
      sum += map[y * W + x];
      n++;
    }
  }
  return n ? sum / n : 0;
}

/**
 * Text boxes from the detector's probability map (W × H).
 * Pixels above `thresh` are grouped into regions; each region's smallest rotated
 * rectangle is kept if the map is sure enough inside it (`boxThresh`), then grown by
 * `unclip` because the network is trained to mark text shrunken.
 * `scaleX`/`scaleY` map the result back to photo pixels.
 */
export function boxesFromMap(map, W, H, { thresh = 0.3, boxThresh = 0.6, unclip = 1.5, minSide = 3, maxBoxes = 100, scaleX = 1, scaleY = 1 } = {}) {
  const seen = new Uint8Array(W * H);
  const stack = new Int32Array(W * H);
  const out = [];
  for (let start = 0; start < W * H; start++) {
    if (seen[start] || !(map[start] > thresh)) continue;
    // Flood fill (8-connected), noting each row's leftmost and rightmost pixel: enough for the hull.
    let top = 0;
    stack[top++] = start;
    seen[start] = 1;
    const rows = new Map();
    while (top) {
      const i = stack[--top];
      const x = i % W;
      const y = (i - x) / W;
      const r = rows.get(y);
      if (!r) rows.set(y, [x, x]);
      else if (x < r[0]) r[0] = x;
      else if (x > r[1]) r[1] = x;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) {
        for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) {
          const j = yy * W + xx;
          if (!seen[j] && map[j] > thresh) { seen[j] = 1; stack[top++] = j; }
        }
      }
    }
    const pts = [];
    for (const [y, [a, b]] of rows) pts.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]);
    const box = minAreaRect(convexHull(pts));
    if (Math.min(box.w, box.h) < minSide) continue;
    const score = boxScore(map, W, H, box);
    if (score < boxThresh) continue;
    const grow = (2 * box.w * box.h * unclip) / (2 * (box.w + box.h));
    out.push({ ...scaleBox({ ...box, w: box.w + grow, h: box.h + grow }, scaleX, scaleY), score });
  }
  // Runaway detections (foliage, paper grain): keep the largest.
  return out.length > maxBoxes ? out.sort((a, b) => b.w * b.h - a.w * a.h).slice(0, maxBoxes) : out;
}

/** The two scales differ by a few percent at most (rounding to 32), so a rectangle stays one. */
function scaleBox(b, sx, sy) {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return {
    cx: b.cx * sx,
    cy: b.cy * sy,
    w: b.w * Math.hypot(c * sx, s * sy),
    h: b.h * Math.hypot(s * sx, c * sy),
    angle: Math.atan2(s * sy, c * sx),
  };
}

// ---------- Recognition: input ----------

export const REC_HEIGHT = 48;
const REC_MAX_WIDTH = 1600;

/**
 * Cut a box out of the photo, turned upright and scaled to the recogniser's height.
 * Big lettering is averaged down (several samples per pixel), not skipped over.
 * `turn`: ±1 reads a tall box as text running up or down the label.
 */
export function cropBox(img, box, { turn = 0, height = REC_HEIGHT, maxWidth = REC_MAX_WIDTH } = {}) {
  const angle = box.angle + (turn * Math.PI) / 2;
  const bw = turn ? box.h : box.w;
  const bh = turn ? box.w : box.h;
  const width = Math.max(8, Math.min(maxWidth, Math.round((bw * height) / Math.max(1, bh))));
  const { data, width: W, height: H } = img;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const stepX = bw / width;
  const stepY = bh / height;
  const nx = Math.max(1, Math.min(6, Math.round(stepX)));
  const ny = Math.max(1, Math.min(6, Math.round(stepY)));
  const out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0; let g = 0; let b = 0;
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const u = (x + (i + 0.5) / nx) * stepX - bw / 2;
          const v = (y + (j + 0.5) / ny) * stepY - bh / 2;
          // Beyond the photo's edge, repeat its last pixel.
          const px = Math.max(0, Math.min(W - 1.001, box.cx + u * c - v * s - 0.5));
          const py = Math.max(0, Math.min(H - 1.001, box.cy + u * s + v * c - 0.5));
          const x0 = px | 0;
          const y0 = py | 0;
          const fx = px - x0;
          const fy = py - y0;
          const k = (y0 * W + x0) * 4;
          const kr = x0 + 1 < W ? k + 4 : k;
          const kd = y0 + 1 < H ? W * 4 : 0;
          const w00 = (1 - fx) * (1 - fy); const w10 = fx * (1 - fy); const w01 = (1 - fx) * fy; const w11 = fx * fy;
          r += data[k] * w00 + data[kr] * w10 + data[k + kd] * w01 + data[kr + kd] * w11;
          g += data[k + 1] * w00 + data[kr + 1] * w10 + data[k + kd + 1] * w01 + data[kr + kd + 1] * w11;
          b += data[k + 2] * w00 + data[kr + 2] * w10 + data[k + kd + 2] * w01 + data[kr + kd + 2] * w11;
        }
      }
      const o = (y * width + x) * 4;
      const n = nx * ny;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { data: out, width, height };
}

/** Upright crop → planar BGR in −1…1, padded on the right with grey to at least `minWidth`. */
export function recInput({ data, width, height }, minWidth = 320) {
  const W = Math.max(minWidth, width);
  const out = new Float32Array(3 * height * W);
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) out[c * height * W + y * W + x] = data[(y * width + x) * 4 + 2 - c] / 127.5 - 1;
    }
  }
  return { data: out, width: W, height };
}

// ---------- Recognition: output ----------

/**
 * Best-path CTC decoding: the likeliest class at each step, repeats merged, blanks
 * (class 0) dropped. `probs` is steps × classes; `dict[k]` is the text of class k + 1.
 * @returns {{text: string, conf: number, chars: {ch: string, p: number, at: number}[]}}
 *   conf: mean probability of the characters kept; at: the step each was read at.
 */
export function ctcDecode(probs, steps, classes, dict) {
  const chars = [];
  let last = 0;
  for (let t = 0; t < steps; t++) {
    let k = 0;
    let p = -Infinity;
    for (let c = 0, o = t * classes; c < classes; c++, o++) if (probs[o] > p) { p = probs[o]; k = c; }
    if (k && k !== last) chars.push({ ch: dict[k - 1] ?? '', p, at: t });
    last = k;
  }
  const kept = chars.filter((c) => c.ch.trim());
  return {
    text: chars.map((c) => c.ch).join('').replace(/\s+/g, ' ').trim(),
    conf: kept.length ? kept.reduce((s, c) => s + c.p, 0) / kept.length : 0,
    chars,
  };
}

// ---------- Layout ----------

/**
 * Join boxes that sit side by side into lines, top to bottom. Text on a tilted label is
 * levelled first by the boxes' own average angle.
 * @param {{text, conf, box}[]} words @returns {{text, conf, height, box}[]}
 */
export function groupLines(words) {
  const list = words.filter((w) => w.text);
  if (!list.length) return [];
  // Long boxes say most about the tilt; near-square ones say nothing.
  let sum = 0;
  let weight = 0;
  for (const { box } of list) if (box.w > 2 * box.h) { sum += box.angle * box.w; weight += box.w; }
  const tilt = weight ? sum / weight : 0;
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  const at = list.map((w) => ({ ...w, u: w.box.cx * c + w.box.cy * s, v: w.box.cy * c - w.box.cx * s }))
    .sort((a, b) => a.v - b.v);
  const lines = [];
  for (const w of at) {
    // Same line: centres within half the smaller height, similar lettering, no overlap along the line.
    const line = lines.find((l) => l.every((o) => Math.abs(o.v - w.v) < 0.5 * Math.min(o.box.h, w.box.h)
      && Math.max(o.box.h, w.box.h) < 2.2 * Math.min(o.box.h, w.box.h)
      && Math.abs(o.u - w.u) > 0.4 * (o.box.w + w.box.w)));
    if (line) line.push(w); else lines.push([w]);
  }
  return lines.map((l) => {
    l.sort((a, b) => a.u - b.u);
    const letters = l.reduce((n, w) => n + w.text.length, 0);
    return {
      text: l.map((w) => w.text).join(' '),
      conf: l.reduce((n, w) => n + w.conf * w.text.length, 0) / letters,
      height: Math.max(...l.map((w) => w.box.h)),
      box: l[0].box,
    };
  });
}

// ---------- The whole reading ----------

/**
 * Read a photo. `net` runs the networks: det(Float32Array, w, h) → Float32Array map;
 * rec(Float32Array, w, h) → { data, steps, classes }. Both free their own tensors.
 * @returns {Promise<{lines, boxes: number, ms: {det, rec}}>}
 */
export async function readPhoto(img, net, dict, { side = 960, det = {}, onProgress = () => {} } = {}) {
  const t0 = Date.now();
  const size = detSize(img.width, img.height, side);
  let small = resizeExact(img, size.width, size.height);
  let input = detInput(small);
  small = null;
  const map = await net.det(input, size.width, size.height);
  input = null;
  const boxes = boxesFromMap(map, size.width, size.height, { ...det, scaleX: img.width / size.width, scaleY: img.height / size.height });
  const t1 = Date.now();
  onProgress(0.4);
  const readCrop = async (box, turn) => {
    const inp = recInput(cropBox(img, box, { turn }));
    const { data, steps, classes } = await net.rec(inp.data, inp.width, inp.height);
    return ctcDecode(data, steps, classes, dict);
  };
  const words = [];
  for (let i = 0; i < boxes.length; i++) {
    const box = boxes[i];
    let r;
    if (box.h > 1.8 * box.w) {
      // Lettering up or down the side of a label: keep whichever way reads better.
      const up = await readCrop(box, -1);
      const down = await readCrop(box, 1);
      r = up.conf >= down.conf ? up : down;
    } else r = await readCrop(box, 0);
    if (r.text) words.push({ text: r.text, conf: r.conf, chars: r.chars, box });
    onProgress(0.4 + (0.6 * (i + 1)) / boxes.length);
  }
  return { lines: groupLines(words), boxes: boxes.length, ms: { det: t1 - t0, rec: Date.now() - t1 } };
}

/** Resize to exactly w × h, averaging the pixels each new one covers. */
export function resizeExact(img, w, h) {
  const { data, width: W, height: H } = img;
  if (W === w && H === h) return img;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor((y * H) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * H) / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * W) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * W) / w));
      let r = 0; let g = 0; let b = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const k = (yy * W + xx) * 4; r += data[k]; g += data[k + 1]; b += data[k + 2]; }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * w + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}
