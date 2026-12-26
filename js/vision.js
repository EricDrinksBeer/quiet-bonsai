// vision.js: turn a photo of a real bonsai into a structured trace, entirely on the device.
//
//   import { analyse } from './vision.js';
//   const t = await analyse(imgOrCanvasOrBitmap, p => bar.value = p);
//
// A small ready-made network (PP-MobileSeg, assets/ml/plants.bin, see assets/CREDITS.md) says where
// plants and pots are; colour, texture and position then part leaves from wood; hand-written geometry
// finds the trunk line, its thickness, the foliage pads, the pot and the colours. Nothing is ever
// uploaded. Without the network file, colour and sharpness alone still give a fair first guess.
// The heavy part runs in a Web Worker built from the source of core() below, so core()
// must stay self-contained. If workers are unavailable it runs here in short slices.

const MODEL_URL = new URL('../assets/ml/plants.bin', import.meta.url);
const WORK = 960; // longest side of the working copy of the photo

let binPromise = null;
function loadModel() {
  if (!binPromise) {
    binPromise = fetch(MODEL_URL).then(r => {
      if (!r.ok) throw new Error('vision model missing (' + r.status + ')');
      return r.arrayBuffer();
    });
    binPromise.catch(() => { binPromise = null; });
  }
  return binPromise;
}
/** Optional: call early (e.g. when the camera screen opens) so the first photo is quicker. */
export function preload() { return loadModel().then(() => true, () => false); }

function sourceSize(s) {
  return [s.naturalWidth || s.videoWidth || s.width, s.naturalHeight || s.videoHeight || s.height];
}

// Draw to a canvas in halving steps: single-step 12MP -> 960px shimmers in some browsers.
function toPixels(source) {
  const [sw, sh] = sourceSize(source);
  if (!sw || !sh) throw new Error('empty picture');
  const k = Math.min(1, WORK / Math.max(sw, sh));
  const W = Math.max(8, Math.round(sw * k)), H = Math.max(8, Math.round(sh * k));
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let cur = source, cw = sw, ch = sh, tmp = [];
  if (Math.max(sw, sh) > 2 * WORK) { // first hop straight to 2x keeps memory low on phones
    const c = mk(W * 2, H * 2), g = c.getContext('2d');
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, cw, ch, 0, 0, W * 2, H * 2); cur = c; cw = W * 2; ch = H * 2; tmp.push(c);
  }
  const c = mk(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#737373'; g.fillRect(0, 0, W, H);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, cw, ch, 0, 0, W, H);
  const data = g.getImageData(0, 0, W, H).data;
  tmp.push(c); for (const t of tmp) t.width = t.height = 0; // frees iOS canvas memory at once
  return { w: W, h: H, data, aspect: sw / sh };
}

let coreHere = null;
function runInWorker(px, bin, prog) {
  return new Promise((res, rej) => {
    let url, w;
    try {
      url = URL.createObjectURL(new Blob(['"use strict";(' + workerMain + ')(' + core + ');'], { type: 'text/javascript' }));
      w = new Worker(url);
    } catch (e) { if (url) URL.revokeObjectURL(url); e.noWorker = true; rej(e); return; }
    const end = () => { w.terminate(); URL.revokeObjectURL(url); };
    let started = false;
    w.onmessage = e => {
      const m = e.data; started = true;
      if (m.p !== undefined) prog(m.p);
      else if (m.r) { end(); res(m.r); }
      else if (m.e) { end(); rej(new Error(m.e)); }
    };
    w.onerror = e => { end(); const x = new Error(e.message || 'worker failed'); x.noWorker = !started; rej(x); };
    const b = bin ? bin.slice(0) : null, d = new Uint8ClampedArray(px.data);
    w.postMessage({ px: { w: px.w, h: px.h, data: d, aspect: px.aspect }, bin: b }, b ? [b, d.buffer] : [d.buffer]);
  });
}
function workerMain(coreFn) {
  const api = coreFn();
  self.onmessage = async e => {
    try {
      const r = await api.run(e.data.px, e.data.bin, p => self.postMessage({ p }), null);
      self.postMessage({ r }, [r.mask.data.buffer]);
    } catch (x) { self.postMessage({ e: String(x && x.stack || x) }); }
  };
  self.postMessage({ p: 0.05 });
}

export async function analyse(source, onProgress) {
  let last = 0;
  const prog = p => { if (p > last) { last = p; try { onProgress && onProgress(p); } catch (_) {} } };
  prog(0.01);
  const px = toPixels(source);
  prog(0.04);
  const bin = await loadModel().catch(() => null); // no model: colour and position alone still give a fair first guess
  let r;
  try { r = await runInWorker(px, bin, prog); }
  catch (e) {
    if (!e.noWorker) throw e;
    coreHere = coreHere || core();
    let t = performance.now();
    r = await coreHere.run(px, bin, prog, async () => {
      if (performance.now() - t > 24) { await new Promise(k => setTimeout(k, 0)); t = performance.now(); }
    });
  }
  prog(1);
  return r;
}

/* ------------------------------------------------------------------------------------------ */
/* Everything below runs inside the worker. Self-contained: no outside references.             */
function core() {
  'use strict';

  // ---------- network ----------
  // The file is a short list of steps plus small whole-number weights; tensors are {s:[c,h,w] (or more), d:Float32Array}, planar.
  function parseModel(buf) {
    const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
    let o = 4 + n;
    const f32 = k => { const r = new Float32Array(buf, o, k); o += k * 4; return r; };
    const ints = (rows, per, sc, bits) => { // whole numbers of 16, 8 or (packed) 7 bits, times one scale per row
      const n = rows * per, w = new Float32Array(n), bytes = Math.ceil(n * bits / 8), q = bits === 7 ? new Uint8Array(buf, o, bytes) : new (bits > 8 ? Int16Array : Int8Array)(buf, o, n);
      for (let c = 0, i = 0, b = 0; c < rows; c++) for (let j = 0; j < per; j++, i++, b += 7) { const k = b >> 3; w[i] = (bits === 7 ? ((q[k] | q[k + 1] << 8) >> (b & 7) & 127) - 64 : q[i]) * sc[c]; }
      o += bytes; o += (4 - (o & 3)) & 3; return w;
    };
    const last = {};
    const ops = head.ops.map((a, i) => {
      const p = { t: a[0], o: a[1], a };
      if (p.t === 'c') { const [, , , ci, co, k, s, g, bits] = a, sc = f32(co), b = f32(co); Object.assign(p, { ci, co, k, s, g, b, w: ints(co, ci / g * k * k, sc, bits) }); }
      else if (p.t === 'pos') { const sc = f32(a[3]); p.w = ints(a[3], a[4], sc, 8); }
      p.x = p.t === 'cat' ? a.slice(2) : /^[+*]$|^mm$/.test(p.t) ? [a[2], a[3]] : [a[2]];
      for (const x of p.x) last[x] = i;
      return p;
    });
    ops.forEach((p, i) => { p.free = p.x.filter(x => last[x] === i && x !== head.out); });
    return { ops, out: head.out };
  }
  // The one hot loop, in WebAssembly SIMD (hand-written, 492 bytes, same sums as conv1 below). Where that is not allowed, plain JS does it.
  let simd;
  function conv1fast(X, N, l) {
    if (simd === undefined) try { simd = new WebAssembly.Instance(new WebAssembly.Module(Uint8Array.from(atob('AGFzbQEAAAABCwFgB39/f39/f38AAwIBAAUDAQABBwkCAW0CAAFjAAAKwAMBvQMDC38JewN/IAZBAnQhDyAPQQF0IR0gHSAPaiEcA0AgDyAHayEIIAhBgBBLBEBBgBAhCAtBACEJIAEhCwNAIAMgCSAPbGogB2ohDCAMIAhqIQ0gAiAJQQJ0av0JAgAhEiAMIREDQCARIBL9CwQAIBFBEGoiESANSQ0AC0EAIQogACAHaiEQA0AgC/0JAgAhEyAL/QkCBCEUIAv9CQIIIRUgC/0JAgwhFiAL/QkCECEXIAv9CQIUIRggC/0JAhghGSAL/QkCHCEaIAwhESAQIQ4gECAPQQJ0aiEbA0AgESAR/QAEACATIA79AAQA/eYBIBQgDiAPav0ABAD95gH95AEgFSAOIB1q/QAEAP3mASAWIA4gHGr9AAQA/eYB/eQB/eQBIBcgG/0ABAD95gEgGCAbIA9q/QAEAP3mAf3kASAZIBsgHWr9AAQA/eYBIBogGyAcav0ABAD95gH95AH95AH95AH95AH9CwQAIA5BEGohDiAbQRBqIRsgEUEQaiIRIA1JDQALIAtBIGohCyAQIA9BA3RqIRAgCkEIaiIKIARJDQALIAlBAWoiCSAFSQ0ACyAHIAhqIgcgD0kNAAsL'), c => c.charCodeAt(0)))).exports; } catch (_) { simd = null; }
    const { ci, co } = l; if (!simd || (N & 3) || (ci & 7)) return conv1(X, N, l);
    try {
      const a = v => (v + 15) & ~15, pX = 16, pW = a(pX + ci * N * 4), pB = a(pW + ci * co * 4), pO = a(pB + co * 4), end = pO + co * N * 4, have = simd.m.buffer.byteLength;
      if (end > have) simd.m.grow(Math.ceil((end - have) / 65536));
      const M = new Float32Array(simd.m.buffer); M.set(X, pX >> 2); M.set(l.w, pW >> 2); M.set(l.b, pB >> 2);
      simd.c(pX, pW, pB, pO, ci, co, N); return M.slice(pO >> 2, (pO >> 2) + co * N);
    } catch (_) { simd = null; return conv1(X, N, l); }
  }
  function conv1(X, N, l) { // 1x1, blocked so each strip stays in cache
    const { ci, co, w: W, b } = l, out = new Float32Array(co * N), B = 1024;
    for (let s = 0; s < N; s += B) {
      const n = Math.min(B, N - s);
      for (let o = 0; o < co; o++) {
        const O = o * N + s, e = O + n, bias = b[o]; let wi = o * ci, c = 0;
        for (let i = O; i < e; i++) out[i] = bias;
        for (; c + 8 <= ci; c += 8, wi += 8) {
          const a0 = W[wi], a1 = W[wi + 1], a2 = W[wi + 2], a3 = W[wi + 3], a4 = W[wi + 4], a5 = W[wi + 5], a6 = W[wi + 6], a7 = W[wi + 7];
          let p0 = c * N + s, p1 = p0 + N, p2 = p1 + N, p3 = p2 + N, p4 = p3 + N, p5 = p4 + N, p6 = p5 + N, p7 = p6 + N;
          for (let i = O; i < e; i++) out[i] += a0 * X[p0++] + a1 * X[p1++] + a2 * X[p2++] + a3 * X[p3++] + a4 * X[p4++] + a5 * X[p5++] + a6 * X[p6++] + a7 * X[p7++];
        }
        for (; c < ci; c++, wi++) { const a = W[wi]; let p = c * N + s; for (let i = O; i < e; i++) out[i] += a * X[p++]; }
      }
    }
    return out;
  }
  function convK(X, H, Wd, l) { // 3x3 and 5x5, plain or one-per-channel
    const p = l.k >> 1, s = l.s, k = l.k, h = Math.floor((H - 1) / s) + 1, w = Math.floor((Wd - 1) / s) + 1, N = h * w, out = new Float32Array(l.co * N), P = Wd + 2 * p, K = l.w, T = new Float32Array(P * (H + 2 * p));
    for (let o = 0; o < l.co; o++) out.fill(l.b[o], o * N, o * N + N);
    const row = (o, q) => {
      for (let y = 0; y < h; y++) for (let m = 0; m < k; m++) {
        const a = K[q + m * k], b = K[q + m * k + 1], c = K[q + m * k + 2]; let r = (y * s + m) * P, z = o * N + y * w; const e = z + w;
        if (k === 3) for (; z < e; z++, r += s) out[z] += a * T[r] + b * T[r + 1] + c * T[r + 2];
        else { const d = K[q + m * k + 3], f = K[q + m * k + 4]; for (; z < e; z++, r += s) out[z] += a * T[r] + b * T[r + 1] + c * T[r + 2] + d * T[r + 3] + f * T[r + 4]; }
      }
    };
    for (let i = 0; i < l.ci; i++) {
      for (let y = 0; y < H; y++) T.set(X.subarray((i * H + y) * Wd, (i * H + y + 1) * Wd), (y + p) * P + p);
      if (l.g > 1) row(i, i * k * k); else for (let o = 0; o < l.co; o++) row(o, (o * l.ci + i) * k * k);
    }
    return { s: [l.co, h, w], d: out };
  }
  function upsample(t, r) { // bilinear, half-pixel centres
    const [c, h, w] = t.s, H = h * r, W = w * r, o = new Float32Array(c * H * W), at = (n, N) => Array.from({ length: N }, (_, i) => { const f = clamp((i + .5) / r - .5, 0, n - 1), a = Math.min(Math.max(0, n - 2), f | 0); return [a, f - a]; });
    const ax = at(w, W), ay = at(h, H), x0 = Int32Array.from(ax, a => a[0]), fx = Float32Array.from(ax, a => a[1]), dn = h > 1 ? w : 0, rt = w > 1 ? 1 : 0;
    for (let k = 0; k < c; k++) for (let y = 0; y < H; y++) { const p = k * h * w + ay[y][0] * w, v = ay[y][1], z = (k * H + y) * W; for (let x = 0; x < W; x++) { const q = p + x0[x], u = fx[x]; o[z + x] = (t.d[q] * (1 - u) + t.d[q + rt] * u) * (1 - v) + (t.d[q + dn] * (1 - u) + t.d[q + dn + rt] * u) * v; } }
    return { s: [c, H, W], d: o };
  }
  async function forward(net, input, step) {
    const V = { 0: input }; let done = 0; const all = net.ops.length;
    const map = (t, f) => { const d = t.d, o = new Float32Array(d.length); for (let i = 0; i < d.length; i++) o[i] = f(d[i]); return { s: t.s, d: o }; };
    for (const p of net.ops) {
      const x = V[p.x[0]], a = p.a, d = x.d; let r;
      switch (p.t) {
        case 'c': {
          const [c, h, w] = x.s;
          if (p.k > 1) r = convK(d, h, w, p);
          else if (p.g > 1) { r = { s: x.s, d: new Float32Array(d.length) }; const N = h * w; for (let k = 0; k < c; k++) for (let i = k * N; i < k * N + N; i++) r.d[i] = d[i] * p.w[k] + p.b[k]; }
          else r = { s: [p.co, h, w], d: conv1fast(d, h * w, p) };
          break;
        }
        case '+s': { const k = a[3]; r = map(x, v => v + k); break; }
        case '*s': { const k = a[3]; r = map(x, v => v * k); break; }
        case '+': case '*': { // the second may be one number per channel; a column plus a row makes a full map
          const Y = V[p.x[1]]; if (x.s.length === 3 && x.s[2] === 1 && Y.s[1] === 1 && x.s[1] * Y.s[2] > 1) { const [c, h] = x.s, w = Y.s[2], o = new Float32Array(c * h * w); for (let k = 0, i = 0; k < c; k++) for (let y = 0; y < h; y++) for (let z = 0; z < w; z++) o[i++] = d[k * h + y] + Y.d[k * w + z]; r = { s: [c, h, w], d: o }; break; }
          let A = x, B = V[p.x[1]]; if (A.d.length < B.d.length) { const t = A; A = B; B = t; }
          const m = A.d.length / B.d.length, o = new Float32Array(A.d.length), P = A.d, Q = B.d;
          if (m === 1) { if (p.t === '+') for (let i = 0; i < o.length; i++) o[i] = P[i] + Q[i]; else for (let i = 0; i < o.length; i++) o[i] = P[i] * Q[i]; r = { s: A.s, d: o }; }
          else if (B.s[1] === 1 && B.s[2] === 1) { for (let c = 0, i = 0; c < Q.length; c++) { const q = Q[c]; for (let j = 0; j < m; j++, i++) o[i] = p.t === '+' ? P[i] + q : P[i] * q; } r = { s: A.s, d: o }; }
          break;
        }
        case 'pos': { // learned position, stretched to the present size
          const [c, n] = x.s, m = a[4]; r = { s: x.s, d: new Float32Array(d) };
          for (let i = 0; i < n; i++) { const f = clamp((i + .5) * m / n - .5, 0, m - 1), j = Math.min(m - 2, f | 0), u = f - j; for (let k = 0; k < c; k++) r.d[k * n + i] += p.w[k * m + j] * (1 - u) + p.w[k * m + j + 1] * u; }
          break;
        }
        case 'clip': { const o = new Float32Array(d.length), hi = a[3] || 1e30; for (let i = 0; i < o.length; i++) { const v = d[i]; o[i] = v < 0 ? 0 : v > hi ? hi : v; } r = { s: x.s, d: o }; break; }
        case 'hsw': r = map(x, v => v <= -3 ? 0 : v >= 3 ? v : v * (v + 3) / 6); break;
        case 'hsig': { const k = a[3], b = a[4]; r = map(x, v => clamp(k * v + b, 0, 1)); break; }
        case 'sig': r = map(x, v => 1 / (1 + Math.exp(-v))); break;
        case 'gap': { const [c, h, w] = x.s, N = h * w, o = new Float32Array(c); for (let k = 0; k < c; k++) { let s = 0; for (let i = k * N; i < k * N + N; i++) s += d[i]; o[k] = s / N; } r = { s: [c, 1, 1], d: o }; break; }
        case 'mean': {
          const [c, h, w] = x.s, L = a[3] === -1, n = L ? h : w, o = new Float32Array(c * n), k = 1 / (L ? w : h);
          for (let q = 0, i = 0; q < c; q++) for (let y = 0; y < h; y++) for (let z = 0; z < w; z++, i++) o[q * n + (L ? y : z)] += d[i] * k;
          r = { s: [c, n], d: o }; break;
        }
        case 'view': { const m = a[3], b = a[4], n = d.length / b; r = { d, s: m === 0 ? [b, x.s[0] / b, x.s[1]] : m === 1 ? [b, n, 1] : [b, 1, n] }; break; }
        case 'tr': { const [k, h, w] = x.s, o = new Float32Array(d.length); for (let q = 0; q < k; q++) for (let y = 0; y < h; y++) for (let z = 0; z < w; z++) o[(q * w + z) * h + y] = d[(q * h + y) * w + z]; r = { s: [k, w, h], d: o }; break; }
        case 'mm': { const B = V[p.x[1]], [k, h, m] = x.s, w = B.s[2], o = new Float32Array(k * h * w); for (let q = 0; q < k; q++) for (let y = 0; y < h; y++) for (let j = 0; j < m; j++) { const v = d[(q * h + y) * m + j], b = (q * m + j) * w, e = (q * h + y) * w; for (let z = 0; z < w; z++) o[e + z] += v * B.d[b + z]; } r = { s: [k, h, w], d: o }; break; }
        case 'smax': { const w = x.s[2], o = new Float32Array(d.length); for (let i = 0; i < d.length; i += w) { let M = -1e30, s = 0; for (let j = 0; j < w; j++) M = Math.max(M, d[i + j]); for (let j = 0; j < w; j++) s += o[i + j] = Math.exp(d[i + j] - M); for (let j = 0; j < w; j++) o[i + j] /= s; } r = { s: x.s, d: o }; break; }
        case 'cat': { const T = p.x.map(i => V[i]), c = T.reduce((s, t) => s + t.s[0], 0), o = new Float32Array(c * x.s[1] * x.s[2]); let z = 0; for (const t of T) { o.set(t.d, z); z += t.d.length; } r = { s: [c, x.s[1], x.s[2]], d: o }; break; }
        case 'up': r = upsample(x, a[3]); break;
      }
      V[p.o] = r; for (const f of p.free) delete V[f];
      done++; await step(done / all);
    }
    return V[net.out];
  }

  // Sample a square window of the photo (px units, may hang over the edge) to an SxS normalised tensor.
  function cropTensor(img, x0, y0, side, S) {
    const d = new Float32Array(3 * S * S), k = side / S, M = [.485, .456, .406], Q = [.229, .224, .225], N = S * S, D = img.data;
    const n = Math.max(1, Math.min(6, Math.round(k * 1.0)));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const fx = x0 + (x + (i + .5) / n) * k - .5, fy = y0 + (y + (j + .5) / n) * k - .5;
        if (fx < -.5 || fy < -.5 || fx > img.w - .5 || fy > img.h - .5) continue;
        if (n > 1) { const p = (Math.min(img.h - 1, Math.max(0, Math.round(fy))) * img.w + Math.min(img.w - 1, Math.max(0, Math.round(fx)))) * 4; r += D[p]; g += D[p + 1]; b += D[p + 2]; c++; }
        else {
          const ix = Math.max(0, Math.min(img.w - 2, Math.floor(fx))), iy = Math.max(0, Math.min(img.h - 2, Math.floor(fy)));
          const u = Math.max(0, Math.min(1, fx - ix)), v = Math.max(0, Math.min(1, fy - iy)), p = (iy * img.w + ix) * 4, s = img.w * 4;
          const w0 = (1 - u) * (1 - v), w1 = u * (1 - v), w2 = (1 - u) * v, w3 = u * v;
          r += w0 * D[p] + w1 * D[p + 4] + w2 * D[p + s] + w3 * D[p + s + 4];
          g += w0 * D[p + 1] + w1 * D[p + 5] + w2 * D[p + s + 1] + w3 * D[p + s + 5];
          b += w0 * D[p + 2] + w1 * D[p + 6] + w2 * D[p + s + 2] + w3 * D[p + s + 6]; c++;
        }
      }
      const i = y * S + x;
      if (c) { d[i] = (r / c / 255 - M[0]) / Q[0]; d[i + N] = (g / c / 255 - M[1]) / Q[1]; d[i + 2 * N] = (b / c / 255 - M[2]) / Q[2]; }
      else { d[i] = (.45 - M[0]) / Q[0]; d[i + N] = (.45 - M[1]) / Q[1]; d[i + 2 * N] = (.45 - M[2]) / Q[2]; }
    }
    return { c: 3, h: S, w: S, d };
  }
  // ---------- small image toolkit (square SxS grids) ----------
  function components(m, S) { // 8-connected; returns {id:Int32Array, list:[{n,x0,y0,x1,y1,sx,sy}]}
    const id = new Int32Array(S * S), q = new Int32Array(S * S), list = [null];
    for (let i = 0; i < S * S; i++) {
      if (!m[i] || id[i]) continue;
      const k = list.length, c = { k, n: 0, x0: S, y0: S, x1: 0, y1: 0, sx: 0, sy: 0 }; let a = 0, b = 0; q[b++] = i; id[i] = k;
      while (a < b) {
        const p = q[a++], x = p % S, y = (p / S) | 0; c.n++; c.sx += x; c.sy += y;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        for (let v = y > 0 ? -1 : 0; v <= (y < S - 1 ? 1 : 0); v++) for (let u = x > 0 ? -1 : 0; u <= (x < S - 1 ? 1 : 0); u++) {
          const z = p + v * S + u; if (m[z] && !id[z]) { id[z] = k; q[b++] = z; }
        }
      }
      list.push(c);
    }
    return { id, list };
  }
  function edt(m, S) { // distance (px) from each set pixel to the nearest clear pixel; outside the grid counts as clear
    const INF = 1e9, g = new Float64Array(S * S), f = new Float64Array(S + 2), v = new Int32Array(S + 2), z = new Float64Array(S + 3), out = new Float32Array(S * S);
    const pass = n => {
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < n; q++) {
        let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
        while (s <= z[k]) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
    };
    for (let x = 0; x < S; x++) {
      f[0] = f[S + 1] = 0; for (let y = 0; y < S; y++) f[y + 1] = m[y * S + x] ? INF : 0;
      pass(S + 2); for (let y = 0, k = 0; y < S; y++) { while (z[k + 1] < y + 1) k++; const d = y + 1 - v[k]; g[y * S + x] = d * d + f[v[k]]; }
    }
    for (let y = 0; y < S; y++) {
      f[0] = f[S + 1] = 0; for (let x = 0; x < S; x++) f[x + 1] = g[y * S + x];
      pass(S + 2); for (let x = 0, k = 0; x < S; x++) { while (z[k + 1] < x + 1) k++; const d = x + 1 - v[k]; out[y * S + x] = Math.sqrt(d * d + f[v[k]]); }
    }
    return out;
  }
  const not = m => { const r = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) r[i] = m[i] ? 0 : 1; return r; };
  function dilate(m, S, r) { // disc, via distance transform of the complement (grid edge handled)
    const n = not(m), P = S + 2, b = new Uint8Array(P * P).fill(1); // pad so the edge is not treated as 'set'
    const d = edtFrom(n, S), o = new Uint8Array(S * S); for (let i = 0; i < o.length; i++) o[i] = d[i] <= r ? 1 : 0; return o;
  }
  function edtFrom(n, S) { // distance to nearest clear pixel, grid edge ignored
    const INF = 1e9, g = new Float64Array(S * S), f = new Float64Array(S), v = new Int32Array(S), z = new Float64Array(S + 1), out = new Float32Array(S * S);
    const pass = () => {
      let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
      for (let q = 1; q < S; q++) {
        let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
        while (s <= z[k]) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
        k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
      }
    };
    for (let x = 0; x < S; x++) {
      for (let y = 0; y < S; y++) f[y] = n[y * S + x] ? INF : 0;
      pass(); for (let y = 0, k = 0; y < S; y++) { while (z[k + 1] < y) k++; const d = y - v[k]; g[y * S + x] = Math.min(INF, d * d + f[v[k]]); }
    }
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) f[x] = g[y * S + x];
      pass(); for (let x = 0, k = 0; x < S; x++) { while (z[k + 1] < x) k++; const d = x - v[k]; out[y * S + x] = Math.sqrt(d * d + f[v[k]]); }
    }
    return out;
  }
  function close(m, S, r) { const d = dilate(m, S, r), e = edtFrom(d, S), o = new Uint8Array(S * S); for (let i = 0; i < o.length; i++) o[i] = m[i] || e[i] > r ? 1 : 0; return o; }
  function boxBlur(a, S, r) {
    const t = new Float32Array(S * S), o = new Float32Array(S * S);
    for (let y = 0; y < S; y++) { let s = 0; for (let x = -r; x < S; x++) { if (x + r < S) s += a[y * S + x + r]; if (x - r - 1 >= 0) s -= a[y * S + x - r - 1]; if (x >= 0) t[y * S + x] = s / (2 * r + 1); } }
    for (let x = 0; x < S; x++) { let s = 0; for (let y = -r; y < S; y++) { if (y + r < S) s += t[(y + r) * S + x]; if (y - r - 1 >= 0) s -= t[(y - r - 1) * S + x]; if (y >= 0) o[y * S + x] = s / (2 * r + 1); } }
    return o;
  }
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pct = (arr, p) => { if (!arr.length) return 0; const a = Float32Array.from(arr).sort(); return a[clamp(Math.round(p * (a.length - 1)), 0, a.length - 1)]; };
  const hex = c => '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  function hsl(r, g, b) {
    r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; let h = 0;
    if (d > 1e-6) h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, d < 1e-6 ? 0 : d / (1 - Math.abs(2 * l - 1) + 1e-6), l, d];
  }

  // Keep the one main plant (plus the detached clouds that belong to it) and its own pot. Edits L in place.
  function mainPlant(L, S, loose) { // loose: the network is sure about pots, so one may stand clear of the crown
    const m = new Uint8Array(S * S); for (let i = 0; i < m.length; i++) m[i] = L[i] ? 1 : 0;
    const { id, list } = components(close(m, S, Math.max(2, S * .008)), S);
    if (list.length < 2) return null;
    const st = list.map(() => [0, 0, 0, 0]); for (let i = 0; i < id.length; i++) if (id[i]) st[id[i]][L[i]]++;
    let best = null, bs = -1;
    for (let k = 1; k < list.length; k++) {
      const c = list[k], cx = c.sx / c.n / S - .5, cy = c.sy / c.n / S - .5, plant = st[k][1] + st[k][2];
      const s = Math.pow(plant + .3 * Math.min(st[k][3], plant), .8) * (1.15 - Math.hypot(cx, cy)) * (st[k][2] > 0 ? 1.25 : 1) * (st[k][3] > 0 ? 1.15 : 1);
      if (s > bs) { bs = s; best = c; }
    }
    if (!best || bs <= 0) return null;
    const dim = Math.max(best.x1 - best.x0, best.y1 - best.y0), keep = new Uint8Array(list.length); keep[best.k] = 1;
    const box = { x0: best.x0, y0: best.y0, x1: best.x1, y1: best.y1 };
    const mainM = new Uint8Array(S * S); for (let i = 0; i < mainM.length; i++) mainM[i] = id[i] === best.k ? 0 : 1;
    const dist = edtFrom(mainM, S), near = list.map(() => 1e9); for (let i = 0; i < id.length; i++) if (id[i] && dist[i] < near[id[i]]) near[id[i]] = dist[i];
    let lone = 0, ls = 0; if (loose && st[best.k][3] < .02 * best.n) for (let k = 1; k < list.length; k++) { const c = list[k], s = c.n * Math.exp(-near[k] / dim / .3), x = c.sx / c.n; if (st[k][3] > .5 * c.n && k !== best.k && s > ls && near[k] < 1.2 * dim && c.y1 > best.y1 && c.sy / c.n > best.sy / best.n && c.n > .01 * best.n && x > best.x0 - .8 * dim && x < best.x1 + .8 * dim) { ls = s; lone = k; } }
    for (let k = 1; k < list.length; k++) {
      if (keep[k]) continue; const c = list[k], plant = st[k][1] + st[k][2];
      const hasPot = st[best.k][3] > .02 * best.n, potty = st[k][3] > .5 * c.n;
      if (loose && potty ? k === lone : potty ? (!hasPot && near[k] < .12 * dim && c.sy / c.n > best.sy / best.n && c.n > .02 * best.n && c.sx / c.n > best.x0 && c.sx / c.n < best.x1)
        : (near[k] < .07 * dim && c.n > .003 * best.n && c.n < .6 * best.n && (st[k][3] < .1 * c.n) && plant > 0)) {
        keep[k] = 1; box.x0 = Math.min(box.x0, c.x0); box.y0 = Math.min(box.y0, c.y0); box.x1 = Math.max(box.x1, c.x1); box.y1 = Math.max(box.y1, c.y1);
      }
    }
    for (let i = 0; i < id.length; i++) if (!keep[id[i]]) L[i] = 0;
    return box;
  }

  // ---------- trace ----------
  function trace(L, P, S, img, map) { // map(gx,gy)->[photo px x, y]
    const n = S * S, cnt = [0, 0, 0, 0];
    // pot: biggest pot component; stray pot specks disappear
    const pm = new Uint8Array(n); for (let i = 0; i < n; i++) pm[i] = L[i] === 3 ? 1 : 0;
    const pc = components(close(pm, S, 2), S); let pot = null;
    for (let k = 1; k < pc.list.length; k++) if (!pot || pc.list[k].n > pot.n) pot = pc.list[k];
    for (let i = 0; i < n; i++) { if (L[i] === 3 && (!pot || pc.id[i] !== pot.k)) L[i] = 0; cnt[L[i]]++; }
    const plantN = cnt[1] + cnt[2]; if (plantN < 60) return null;
    if (pot && (pot.n < .012 * plantN || pot.n < 40)) pot = null;
    const F = new Uint8Array(n), W = new Uint8Array(n), T = new Uint8Array(n);
    let bx0 = S, by0 = S, bx1 = 0, by1 = 0;
    for (let i = 0; i < n; i++) {
      const l = L[i]; if (l === 1) F[i] = T[i] = 1; else if (l === 2) W[i] = T[i] = 1; else continue;
      const x = i % S, y = (i / S) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
    const H = by1 - by0 + 1, dim = Math.max(H, bx1 - bx0 + 1), dW = edt(W, S), dT = edt(T, S);

    // pot rows, rim
    let rim = null, potInfo = null;
    if (pot) {
      const w0 = new Int32Array(S).fill(S), w1 = new Int32Array(S).fill(-1); let mw = 0;
      for (let y = pot.y0; y <= pot.y1; y++) { for (let x = pot.x0; x <= pot.x1; x++) if (L[y * S + x] === 3) { if (x < w0[y]) w0[y] = x; if (x > w1[y]) w1[y] = x; } mw = Math.max(mw, w1[y] - w0[y] + 1); }
      let y0 = pot.y0, y1 = pot.y1; while (y0 < y1 && w1[y0] - w0[y0] + 1 < .55 * mw) y0++; while (y1 > y0 && w1[y1] - w0[y1] + 1 < .3 * mw) y1--;
      let x0 = S, x1 = 0; for (let y = y0; y <= y1; y++) { x0 = Math.min(x0, w0[y]); x1 = Math.max(x1, w1[y]); }
      rim = { y: y0, x0, x1, y1, cx: (w0[y0] + w1[y0]) / 2, h: y1 - y0 + 1, w: x1 - x0 + 1 };
      potInfo = potLook(L, S, rim, w0, w1, img, map);
    }

    // cascade? much of the plant hangs below the rim, beside the pot
    let below = 0, bxs = 0, bys = 0;
    if (rim) for (let i = 0; i < n; i++) if (T[i]) { const y = (i / S) | 0; if (y > rim.y + .25 * rim.h) { below++; bxs += i % S; bys += y; } }
    const cascade = rim && below > .3 * plantN;

    // ---- soil point
    let base = null;
    if (cnt[2] > 12) {
      const cx = [], cy = [];
      if (rim) {
        const near = Math.max(3, S * .012);
        const np = new Uint8Array(n); for (let i = 0; i < n; i++) np[i] = L[i] === 3 ? 0 : 1; const dP = edtFrom(np, S);
        const lim = rim.y + Math.max(4, .3 * rim.h);
        for (let i = 0; i < n; i++) if (W[i] && dP[i] <= near && ((i / S) | 0) <= lim && i % S > rim.x0 - 2 && i % S < rim.x1 + 2) { cx.push(i % S); cy.push((i / S) | 0); }
      }
      if (rim && cx.length >= 4) { const mid = cx.map((x, i) => i).filter(i => Math.abs(cx[i] - rim.cx) < .36 * rim.w); if (mid.length >= 4) { const X = mid.map(i => cx[i]), Y = mid.map(i => cy[i]); cx.length = cy.length = 0; cx.push(...X); cy.push(...Y); } }
      if (cx.length >= 4) base = { x: (pct(cx, .15) + pct(cx, .85)) / 2, y: pct(cy, .6), half: (pct(cx, .9) - pct(cx, .1)) / 2 };
      else {
        // no contact: lowest wood (nearest the pot if there is one)
        let ys = []; for (let i = 0; i < n; i++) if (W[i]) ys.push((i / S) | 0);
        const yb = pct(ys, .985), xs = []; for (let i = 0; i < n; i++) if (W[i] && ((i / S) | 0) >= yb - .04 * dim) xs.push(i % S);
        base = { x: pct(xs, .5), y: yb, half: (pct(xs, .9) - pct(xs, .1)) / 2 };
        if (rim && (yb < rim.y - .3 * H)) base = { x: rim.cx, y: rim.y, half: 0, far: true };
      }
      // settle on the stoutest trunk rising from there
      if (!base.far && !cascade) {
        let bestS = -1, bx = base.x, bw = 0;
        for (let up = .03; up <= .1; up += .0175) {
          const y = Math.round(base.y - up * H); if (y < 0) break;
          for (let x = Math.max(0, bx0); x <= bx1; x++) {
            if (!W[y * S + x]) continue; let e = x; while (e <= bx1 && W[y * S + e]) e++;
            const c = (x + e - 1) / 2, w = e - x, out = Math.max(0, Math.abs(c - base.x) - base.half);
            const s = w * Math.exp(-out / (.06 * dim)) * Math.exp(-Math.abs(c - base.x) / (.25 * dim)); if (s > bestS) { bestS = s; bx = c; bw = w; } x = e;
          }
        }
        if (bestS > 0) base.x = Math.abs(bx - base.x) > base.half * .8 ? bx : bx * .65 + base.x * .35;
      }
    } else if (rim) base = { x: rim.cx, y: rim.y + .1 * rim.h, half: 0 };
    else {
      const xs = []; for (let i = 0; i < n; i++) if (T[i] && ((i / S) | 0) > by1 - .12 * H) xs.push(i % S);
      base = { x: pct(xs, .5), y: by1, half: 0 };
    }

    // ---- cheapest path through wood, then foliage, on a half-size grid
    const s = S >> 1, C = new Float32Array(s * s);
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const i = y * 2 * S + x * 2; let w = 0, f = 0, p = 0, dw = 0, dt = 0, pw = 0;
      for (const j of [i, i + 1, i + S, i + S + 1]) { w += W[j]; f += F[j]; p += L[j] === 3; dw = Math.max(dw, dW[j]); dt = Math.max(dt, dT[j]); pw += P[2][j] / 4; }
      const edge = 1.4 / (1 + dt * .6);
      C[y * s + x] = w > 0 ? .16 + 1.1 / (1 + dw) + .1 * edge : f > 0 ? 1.0 + edge + .7 * (1 - Math.min(1, pw * 3)) : p > 0 ? 5 : 7;
    }
    const start = clamp(Math.round(base.y / 2), 0, s - 1) * s + clamp(Math.round(base.x / 2), 0, s - 1);
    const { D, prev } = dijkstra(C, s, start);
    let goal = -1;
    if (cascade) {
      const xs = [], ys = []; for (let i = 0; i < n; i++) if (T[i]) ys.push((i / S) | 0); const yb = pct(ys, .97);
      let bc = 1e18; for (let i = 0; i < n; i += 1) if (T[i]) { const y = (i / S) | 0; if (y >= yb - .06 * H && y <= yb) { const k = (y >> 1) * s + ((i % S) >> 1); const c = D[k] - 1.5 * dT[i]; if (c < bc) { bc = c; goal = k; } } }
    } else {
      // top of the crown: among pixels near the top, the one easiest to reach from the trunk
      const ys = []; for (let i = 0; i < n; i++) if (T[i]) ys.push((i / S) | 0); const yt = pct(ys, .004);
      let bc = 1e18;
      for (let i = 0; i < n; i++) if (T[i]) { const y = (i / S) | 0; if (y < yt || y > yt + .13 * H) continue; const k = (y >> 1) * s + ((i % S) >> 1), c = D[k] + 2.2 * (y - yt) / 2; if (c < bc) { bc = c; goal = k; } }
    }
    if (goal < 0) return null;
    let path = []; for (let k = goal; k >= 0; k = prev[k]) { path.push([(k % s) * 2 + .5, ((k / s) | 0) * 2 + .5]); if (k === start) break; }
    path.reverse(); if (path.length < 4) path = [[base.x, base.y], [base.x, base.y - .3 * H], [base.x, base.y - .6 * H], [base.x, Math.max(by0, base.y - .95 * H)]];
    path[0] = [base.x, base.y];
    path = resample(path, 80);
    // centre on the trunk where it is visible, then smooth
    for (let it = 0; it < 2; it++) {
      const q = path.map(p => p.slice());
      for (let i = 1; i < 79; i++) {
        const [x, y] = path[i], ix = clamp(Math.round(x), 0, S - 1), iy = clamp(Math.round(y), 0, S - 1); if (!W[iy * S + ix]) continue;
        let tx = path[i + 1][0] - path[i - 1][0], ty = path[i + 1][1] - path[i - 1][1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        const cast = g => { let d = 0; for (; d < .14 * dim; d++) { const X = Math.round(x - ty * g * d), Y = Math.round(y + tx * g * d); if (X < 0 || Y < 0 || X >= S || Y >= S || !W[Y * S + X]) break; } return d; };
        const a = cast(1), b = cast(-1); if (a + b > 2.4 * dW[iy * S + ix] + 4) continue; const o = (a - b) / 2 * .7; q[i] = [x - ty * o, y + tx * o];
      }
      path = smooth(q, 5);
    }
    // the exposed roots make the first steps wander: start straight from the soil point
    path = resample(smooth(path, 3), 80);

    // ---- thickness
    const raw = [], wt = [];
    for (let i = 0; i < 80; i++) {
      const x = clamp(Math.round(path[i][0]), 1, S - 2), y = clamp(Math.round(path[i][1]), 1, S - 2); let d = 0, pw = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { d = Math.max(d, dW[(y + v) * S + x + u]); pw += W[(y + v) * S + x + u]; }
      raw.push(d - .5); wt.push(pw >= 5 && d > .8 ? 1 : 0);
    }
    const low = []; for (let i = 3; i < 30; i++) if (wt[i]) low.push(raw[i]);
    let r0 = low.length >= 3 ? pct(low.slice(0, 14), .55) : .035 * dim; r0 = clamp(r0, .012 * dim, .15 * dim);
    const tip = Math.max(.5, r0 * .16), val = [], ww = [];
    let lastVis = 0; for (let i = 0; i < 80; i++) if (wt[i]) lastVis = i;
    for (let i = 0; i < 80; i++) {
      const u = i / 79, prior = tip + (r0 - tip) * Math.pow(1 - u, .8);
      if (i < 4) { val.push(clamp(raw[i] || r0, r0, r0 * 1.45)); ww.push(.6); }
      else if (wt[i]) { val.push(Math.min(raw[i], r0 * 1.25)); ww.push(raw[i] < .55 * prior ? .25 : 1); }
      else { val.push(prior); ww.push(.25); }
    }
    val[79] = tip; ww[79] = 4;
    const rad = isotonic(val, ww);

    // ---- pads
    const TR = new Uint8Array(n); // the trunk itself (never counted as a twig cloud)
    for (let i = 0; i < 70; i++) { const R = rad[i] * 1.25 + 1, [x, y] = path[i]; for (let v = Math.floor(-R); v <= R; v++) for (let u = Math.floor(-R); u <= R; u++) { const X = Math.round(x + u), Y = Math.round(y + v); if (u * u + v * v <= R * R && X >= 0 && Y >= 0 && X < S && Y < S) TR[Y * S + X] = 1; } }
    let A = F, bare = cnt[1] < .18 * cnt[2] || cnt[1] < .1 * plantN;
    if (bare || cnt[1] < .5 * cnt[2]) {
      const tw = new Float32Array(n); for (let i = 0; i < n; i++) tw[i] = (W[i] && !TR[i] && dW[i] < Math.max(2.5, .55 * r0)) || F[i] ? 1 : 0;
      const b = boxBlur(tw, S, Math.max(2, Math.round(.028 * dim))), top = base.y - .1 * H; A = new Uint8Array(n);
      for (let i = 0; i < n; i++) A[i] = F[i] || (b[i] > (bare ? .2 : .3) && (cascade || ((i / S) | 0) < top)) ? 1 : 0;
    }
    const pads = findPads(close(A, S, Math.max(1.5, .012 * dim)), S, dim);
    const col = colours(L, F, dT, P, S, img, map, plantN, bare);

    // confidence
    let ps = 0; for (let i = 0; i < n; i++) if (T[i]) ps += Math.max(P[1][i], P[2][i], P[3][i]); ps /= plantN;
    return { path, rad, pads, potInfo, rim, col, bare, cascade, dim, H, plantN, cnt, sure: ps, visible: wt.reduce((a, b) => a + b, 0) / 80 };
  }

  function dijkstra(C, s, start) {
    const N = s * s, D = new Float32Array(N).fill(1e9), prev = new Int32Array(N).fill(-1);
    let hk = new Float32Array(4096), hv = new Int32Array(4096), hn = 0;
    const push = (k, v) => {
      if (hn === hk.length) { const a = new Float32Array(hn * 2), b = new Int32Array(hn * 2); a.set(hk); b.set(hv); hk = a; hv = b; }
      let i = hn++; while (i) { const p = (i - 1) >> 1; if (hk[p] <= k) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v;
    };
    D[start] = 0; push(0, start);
    while (hn) {
      const k = hk[0], v = hv[0]; hn--;
      if (hn) { const a = hk[hn], b = hv[hn]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= a) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; } hk[i] = a; hv[i] = b; }
      if (k > D[v]) continue; const x = v % s, y = (v / s) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= s || Y >= s) continue;
        const u = Y * s + X, d = Math.fround(k + (C[v] + C[u]) * .5 * (dx && dy ? 1.4142 : 1)); if (d < D[u]) { D[u] = d; prev[u] = v; push(d, u); }
      }
    }
    return { D, prev };
  }
  function resample(p, m) {
    const l = [0]; for (let i = 1; i < p.length; i++) l.push(l[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const T = l[l.length - 1] || 1, o = []; let j = 0;
    for (let i = 0; i < m; i++) { const t = T * i / (m - 1); while (j < p.length - 2 && l[j + 1] < t) j++; const u = clamp((t - l[j]) / ((l[j + 1] - l[j]) || 1), 0, 1); o.push([p[j][0] + (p[j + 1][0] - p[j][0]) * u, p[j][1] + (p[j + 1][1] - p[j][1]) * u]); }
    return o;
  }
  function smooth(p, r) {
    return p.map((_, i) => { const k = Math.min(r, i, p.length - 1 - i); let x = 0, y = 0, w = 0; for (let j = -k; j <= k; j++) { const g = k + 1 - Math.abs(j); x += p[i + j][0] * g; y += p[i + j][1] * g; w += g; } return [x / w, y / w]; });
  }
  function isotonic(v, w) { // non-increasing weighted least squares
    const B = []; for (let i = 0; i < v.length; i++) { B.push([v[i], w[i], 1]); while (B.length > 1 && B[B.length - 2][0] < B[B.length - 1][0]) { const b = B.pop(), a = B[B.length - 1]; a[0] = (a[0] * a[1] + b[0] * b[1]) / (a[1] + b[1]); a[1] += b[1]; a[2] += b[2]; } }
    const o = []; for (const b of B) for (let i = 0; i < b[2]; i++) o.push(b[0]);
    // soften the steps
    return o.map((_, i) => { let s = 0, k = 0; for (let j = Math.max(0, i - 4); j <= Math.min(o.length - 1, i + 4); j++) { s += o[j]; k++; } return s / k; });
  }

  function findPads(A, S, dim) {
    const { id, list } = components(A, S), tot = list.reduce((a, c) => a + (c ? c.n : 0), 0); if (!tot) return [];
    const M = new Uint8Array(S * S); for (let i = 0; i < M.length; i++) M[i] = id[i] && list[id[i]].n > .006 * tot ? 1 : 0;
    const d = edt(M, S), pts = []; for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) if (M[y * S + x]) pts.push([x, y]);
    if (pts.length < 3) return [];
    // seeds: greedy distance-transform peaks, spaced by their own size
    const cand = pts.map(p => [p[0], p[1], d[p[1] * S + p[0]]]).sort((a, b) => b[2] - a[2]), seeds = [];
    for (const c of cand) { if (seeds.length >= 9 || c[2] < Math.max(1.5, .012 * dim)) break; if (seeds.every(s => Math.hypot((s[0] - c[0]) * .8, (s[1] - c[1]) * 1.15) > Math.max(.62 * (s[2] + c[2]), .075 * dim))) seeds.push(c); }
    while (seeds.length < 3) { // tiny or featureless crown: spread seeds over it
      let b = null, bd = -1; for (const p of pts) { const q = seeds.length ? Math.min(...seeds.map(s => Math.hypot(s[0] - p[0], s[1] - p[1]))) : 0; if (q > bd) { bd = q; b = p; } } seeds.push([b[0], b[1], .06 * dim]);
    }
    let best = null, bs = -1;
    for (let K = 3; K <= seeds.length; K++) {
      let E = seeds.slice(0, K).map(s => ({ x: s[0], y: s[1], rx: Math.max(3, s[2] * 1.3), ry: Math.max(3, s[2]) }));
      for (let it = 0; it < 9; it++) {
        const a = E.map(() => [0, 0, 0, 0, 0]);
        for (const [x, y] of pts) { let k = 0, m = 1e18; for (let j = 0; j < E.length; j++) { const e = E[j], u = (x - e.x) / e.rx, v = (y - e.y) / e.ry, q = (u * u + v * v) * Math.pow(e.rx * e.ry, .35); if (q < m) { m = q; k = j; } } const t = a[k]; t[0]++; t[1] += x; t[2] += y; t[3] += x * x; t[4] += y * y; }
        E = a.filter(t => t[0] > 3).map(t => { const x = t[1] / t[0], y = t[2] / t[0]; return { n: t[0], x, y, rx: Math.max(2.5, 2 * Math.sqrt(Math.max(1, t[3] / t[0] - x * x))), ry: Math.max(2.5, 2 * Math.sqrt(Math.max(1, t[4] / t[0] - y * y))) }; });
      }
      let I = 0, U = 0;
      for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) { let q = 0; for (const e of E) { const u = (x - e.x) / e.rx, v = (y - e.y) / e.ry; if (u * u + v * v <= 1) { q = 1; break; } } const m = M[y * S + x]; if (q && m) I++; if (q || m) U++; }
      const sc = I / U - .007 * E.length; if (sc > bs && E.length >= Math.min(3, K)) { bs = sc; best = E; }
    }
    return (best || []).filter(e => e.n * 4 > .008 * tot || best.length <= 3).sort((a, b) => b.n - a.n).slice(0, 9);
  }

  function pixel(img, p) { const x = clamp(Math.round(p[0]), 0, img.w - 1), y = clamp(Math.round(p[1]), 0, img.h - 1), i = (y * img.w + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; }
  const medianColour = a => [0, 1, 2].map(k => pct(a.map(c => c[k]), .5));
  const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2];

  // the outline often takes in some of the table: split two clearly different colours and keep the one that fills the upper part
  function mainColour(a) {
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); let A = medianColour(a), B = a.reduce((m, c) => d(c, A) > d(m, A) ? c : m, a[0]), ga = a, gb = [];
    A = a.reduce((m, c) => d(c, B) > d(m, B) ? c : m, a[0]);
    for (let i = 0; i < 8; i++) { ga = []; gb = []; for (const c of a) (d(c, A) <= d(c, B) ? ga : gb).push(c); if (!ga.length || !gb.length) return a; A = medianColour(ga); B = medianColour(gb); }
    const w = g => g.reduce((t, c) => t + c[3], 0); return d(A, B) < 42 ? a : w(ga) >= w(gb) ? ga : gb;
  }

  function potLook(L, S, r, w0, w1, img, map) {
    const px = []; for (let y = Math.round(r.y + .38 * r.h); y <= r.y1 - .08 * r.h; y++) for (let x = w0[y] + 2; x <= w1[y] - 2; x++) if (L[y * S + x] === 3 && (px.length < 6000)) { const c = pixel(img, map(x, y)); c.push((1.04 - (y - r.y) / r.h) ** 2); px.push(c); }
    px.sort((a, b) => lum(a) - lum(b)); const mid = px.slice(Math.floor(px.length * .35), Math.ceil(px.length * .85));
    const wid = f => { const y = clamp(Math.round(r.y + f * r.h), r.y, r.y1); let s = 0, k = 0; for (let j = Math.max(r.y, y - 1); j <= Math.min(r.y1, y + 1); j++) if (w1[j] >= w0[j]) { s += w1[j] - w0[j] + 1; k++; } return k ? s / k : 0; };
    const top = Math.max(wid(.08), wid(.18), wid(.28)), m = wid(.55), lo = wid(.8), bot = wid(.93), a = r.w / r.h;
    let shape;
    if (a < 1.12) shape = 'tall';
    else if (a > 4.6) shape = 'tray';
    else if (lo < .74 * top && m > .8 * top) shape = 'bowl';
    else if (a < 1.75 && bot < .86 * top) shape = 'round';
    else if (bot > .84 * top || lo > .92 * top) shape = 'rectangle';
    else shape = 'oval';
    return { hex: mid.length ? hex(medianColour(mainColour(mid))) : '#7a5a44', shape };
  }

  function colours(L, F, dT, P, S, img, map, plantN, bare) {
    const px = []; let step = 1, nF = 0; for (let i = 0; i < F.length; i++) nF += F[i]; if (nF > 9000) step = 2;
    for (let y = 0; y < S; y += step) for (let x = 0; x < S; x += step) { const i = y * S + x; if (F[i] && dT[i] > 1.6 && P[1][i] > .6) px.push(pixel(img, map(x, y))); }
    if (px.length < 12) return { leaf: bare ? '#7c9a4e' : '#5f8a3c', flower: null };
    const G = [], fl = [], leafish = [];
    for (const c of px) {
      const [h, s, l, d] = hsl(c[0], c[1], c[2]);
      const pink = h > 285 && h < 350 && d > .14 && l > .25, rosy = (h >= 340 || h < 14) && d > .2 && l > .55, purple = h > 235 && h <= 285 && d > .16 && l > .3, white = l > .74 && d < .16;
      if (pink || rosy || purple || white) fl.push([c, white ? 1 : 0]); else { leafish.push(c); if (h > 55 && h < 175 && d > .04) G.push(c); }
    }
    const lit = a => { a = a.slice().sort((p, q) => lum(p) - lum(q)); return medianColour(a.slice(Math.floor(a.length * .55), Math.max(1, Math.ceil(a.length * .92)))); };
    const nw = fl.filter(f => f[1]).length, nc = fl.length - nw; let flower = null;
    // coloured petals are clear evidence; white may just be sky or shine, so ask for more of it
    if (nc > .1 * px.length) flower = lit(fl.filter(f => !f[1]).map(f => f[0])); else if (nw > .2 * px.length) flower = lit(fl.filter(f => f[1]).map(f => f[0]));
    let leaf = G.length > .3 * leafish.length || (flower && G.length > 20) ? G : leafish; if (leaf.length < 10) leaf = null;
    return { leaf: leaf ? hex(lit(leaf)) : '#5f8a3c', flower: flower ? hex(flower) : null };
  }

  // ---------- without the network: colour, sharpness and position ----------
  function look(img) {
    const S = 288, n = S * S, big = Math.max(img.w, img.h), win = { x: (img.w - big) / 2, y: (img.h - big) / 2, side: big };
    const T = cropTensor(img, win.x, win.y, big, S).d, M = [.485, .456, .406], Q = [.229, .224, .225];
    const X0 = Math.ceil((S - S * img.w / big) / 2), X1 = S - X0, Y0 = Math.ceil((S - S * img.h / big) / 2), Y1 = S - Y0, w = X1 - X0, h = Y1 - Y0;
    const inn = (x, y) => x >= X0 && x < X1 && y >= Y0 && y < Y1;
    // colour as light / red-green / yellow-blue, on a perceptual-ish scale
    const A = new Float32Array(n), B = new Float32Array(n), C = new Float32Array(n);
    for (let i = 0; i < n; i++) { const R = T[i] * Q[0] + M[0], G = T[i + n] * Q[1] + M[1], Z = T[i + 2 * n] * Q[2] + M[2]; A[i] = (.3 * R + .59 * G + .11 * Z); const k = 1 / (.35 + A[i]); B[i] = (R - G) * 1.5 * k; C[i] = ((R + G) / 2 - Z) * k; }
    // sharpness: a bonsai is in focus, what is behind it rarely is
    const g = new Float32Array(n);
    for (let y = Y0 + 1; y < Y1 - 1; y++) for (let x = X0 + 1; x < X1 - 1; x++) { const i = y * S + x; g[i] = Math.min(.25, Math.abs(4 * A[i] - A[i - 1] - A[i + 1] - A[i - S] - A[i + S]) * .5 + Math.hypot(B[i + 1] - B[i - 1], B[i + S] - B[i - S]) * .25); }
    const sh = boxBlur(g, S, 4), all = []; for (let y = Y0; y < Y1; y += 3) for (let x = X0; x < X1; x += 3) all.push(sh[y * S + x]);
    const edge = []; for (let y = Y0; y < Y1; y += 2) for (let x = X0; x < X1; x += 2) if (x < X0 + w * .07 || x >= X1 - w * .07 || y < Y0 + h * .05) edge.push(y * S + x);
    const shB = pct(edge.map(i => sh[i]), .6), shF = Math.max(shB + .012, pct(all, .93));
    // what the backdrop looks like: colours along the sides and the top, remembering how high each was seen
    const K = 10, cen = []; for (let k = 0; k < K; k++) { const i = edge[Math.floor((k + .5) / K * edge.length)]; cen.push([A[i], B[i], C[i], ((i / S | 0) - Y0) / h]); }
    const far = (i, c) => { const a = A[i] - c[0], b = B[i] - c[1], d = C[i] - c[2], y = ((i / S | 0) - Y0) / h - c[3]; return a * a * .8 + b * b * 1.4 + d * d * 1.4 + y * y * .1; };
    let sd = .01;
    for (let it = 0; it < 7; it++) { const m = cen.map(() => [0, 0, 0, 0, 0]); sd = 0; for (const i of edge) { let b = 0, bd = 1e9; for (let k = 0; k < K; k++) { const d = far(i, cen[k]); if (d < bd) { bd = d; b = k; } } const z = m[b]; z[0] += A[i]; z[1] += B[i]; z[2] += C[i]; z[3] += ((i / S | 0) - Y0) / h; z[4]++; sd += bd; } sd /= edge.length; m.forEach((z, k) => { if (z[4]) cen[k] = [z[0] / z[4], z[1] / z[4], z[2] / z[4], z[3] / z[4]]; }); }
    sd = Math.max(sd, .0012);
    const fg = new Float32Array(n);
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = y * S + x; let d = 1e9; for (const c of cen) d = Math.min(d, far(i, c)); const u = (x - X0) / w - .5, v = (y - Y0) / h - .5; fg[i] = 1.5 * Math.min(2.2, Math.sqrt(d / sd) * .42) + 1.9 * clamp((sh[i] - shB) / (shF - shB), -.4, 1.2) - 5.2 * Math.max(0, Math.hypot(u, v * .9) - .2) - 1.55; }
    // leaves, wood or pot, by colour, texture and height; then learn this very tree's colours and look again
    const P = [0, 1, 2, 3].map(() => new Float32Array(n)), NB = 9, bin = i => clamp(Math.floor(A[i] * NB), 0, NB - 1) * NB * NB + clamp(Math.floor((B[i] + .7) / 1.4 * NB), 0, NB - 1) * NB + clamp(Math.floor((C[i] + .7) / 1.4 * NB), 0, NB - 1);
    const sF = boxBlur(fg, S, 1); let L = new Uint8Array(n), H = null, potY = .74;
    for (let it = 0; it < 4; it++) {
      const O = [0, 1, 2, 3].map(() => new Float32Array(n));
      for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
        const i = y * S + x, v = (y - Y0) / h, t = clamp((sh[i] - shB) / (shF - shB), 0, 1.2), green = -B[i], vivid = Math.hypot(B[i], C[i] * .7), dark = A[i] < .16 ? 1 : 0;
        O[0][i] = -sF[i];
        O[1][i] = (green > .03 ? 1 : 0) * .8 + 2.2 * clamp(green, -.12, .3) + 1.1 * t + (B[i] > .28 && C[i] > -.1 ? .9 : 0) + .5 * clamp(vivid, 0, .6) - .5 * dark - 9 * Math.max(0, v - potY + .03) - .55;
        O[2][i] = .55 - 3.2 * Math.max(0, green - .02) - 1.7 * Math.max(0, vivid - .3) + .25 * dark - 8 * Math.max(0, v - potY - .02) - 1.6 * Math.max(0, .3 - v) * 2;
        O[3][i] = .5 - .7 * t + 14 * clamp(v - potY, -.3, .06);
        if (H) { const b = bin(i); for (let c = 0; c < 4; c++) O[c][i] += .75 * clamp(Math.log((H[c][b] + .0004) / (H[4][b] + .0004)), -2.2, 1.6); }
      }
      const U = O.map(o => boxBlur(o, S, it < 3 ? 2 : 1));
      for (let i = 0; i < n; i++) { const x = i % S, y = i / S | 0; if (!inn(x, y)) { P[0][i] = 1; P[1][i] = P[2][i] = P[3][i] = 0; L[i] = 0; continue; } let s = 0, b = 0, bv = -1; for (let c = 0; c < 4; c++) s += P[c][i] = Math.exp(1.7 * U[c][i]); for (let c = 0; c < 4; c++) { P[c][i] /= s; if (P[c][i] > bv) { bv = P[c][i]; b = c; } } L[i] = b; }
      H = [0, 1, 2, 3, 4].map(() => new Float32Array(NB * NB * NB)); const N = [1, 1, 1, 1, 1]; for (let i = 0; i < n; i++) if (inn(i % S, i / S | 0)) { const b = bin(i), c = L[i]; H[c][b]++; N[c]++; H[4][b]++; N[4]++; } H.forEach((q, c) => { for (let b = 0; b < q.length; b++) q[b] /= N[c]; });
      // the rim of the pot is the strongest level edge under the crown
      let bs = -1; for (let y = Math.round(Y0 + h * .5); y < Y0 + h * .93; y++) { let e = 0, m = 0; for (let x = Math.round(X0 + w * .25); x < X0 + w * .75; x++) { const i = y * S + x; const d = Math.abs(A[i + S] + A[i + S * 2] - A[i - S] - A[i - 2 * S]) + Math.abs(B[i + 2 * S] - B[i - 2 * S]) * 1.2; e += Math.min(.5, d); m += fg[i] > 0 ? 1 : 0; } const v = (y - Y0) / h, k = e * (.35 + m / (w * .5)) * Math.exp(-Math.pow((v - .73) / .15, 2)); if (k > bs) { bs = k; potY = v; } }
    }
    const box = mainPlant(L, S); return { q: { S, P }, L, box, win, plain: true };
  }

  // ---------- with the network: plant / pot / other from it, leaves or wood from colour, texture and place ----------
  const LEAFY = [4, 17, 66, 72], POTTY = [125, 135, 137, 142, 120, 112, 41, 47, 37, 104, 132]; // its labels: tree, plant, flower, palm; pot, vase, and what a low bonsai tray gets taken for (tray, plate, basket, box, basin ...)
  // Part of the photo (px) to a w x h normalised tensor; clipped to the photo, no padding
  function boxTensor(img, x0, y0, bw, bh, W, H) {
    const d = new Float32Array(3 * W * H), N = W * H, M = [.485, .456, .406], Q = [.229, .224, .225], kx = bw / W, ky = bh / H, n = clamp(Math.round(Math.max(kx, ky) * 1.5), 1, 4), D = img.data, q = img.w * 4;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const fx = clamp(x0 + (x + (i + .5) / n) * kx - .5, 0, img.w - 1.001), fy = clamp(y0 + (y + (j + .5) / n) * ky - .5, 0, img.h - 1.001), X = fx | 0, Y = fy | 0, u = fx - X, v = fy - Y, p = (Y * img.w + X) * 4 + c;
        s += (D[p] * (1 - u) + D[p + 4] * u) * (1 - v) + (D[p + q] * (1 - u) + D[p + q + 4] * u) * v;
      }
      d[c * N + y * W + x] = (Math.pow(Math.min(1, s / n / n / 255 * img.gain[0]), img.gain[1]) - M[c]) / Q[c];
    }
    return { s: [3, H, W], d };
  }
  // Look at a box of the photo; returns three small maps of log-probability: other, plant, pot
  async function look3(img, net, b, long, step) {
    const k = long / Math.max(b.w, b.h), R = v => Math.max(3, Math.round(v * k / 64)) * 64;
    if (!img.gain) { const v = []; for (let i = 0; i < img.data.length; i += 4 * 97) v.push(Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) / 255); const mid = clamp(pct(v, .5), .02, 1), hi = clamp(pct(v, .97), .1, 1); img.gain = [1 / hi, mid / hi < .3 ? clamp(Math.log(.36) / Math.log(mid / hi), .5, 1) : 1]; } // open up dark photos
    const o = await forward(net, boxTensor(img, b.x, b.y, b.w, b.h, R(b.w), R(b.h)), step), [C, h, w] = o.s, N = h * w, m = [0, 1, 2].map(() => new Float32Array(N));
    for (let i = 0; i < N; i++) {
      let M = -1e9; for (let c = 0; c < C; c++) M = Math.max(M, o.d[c * N + i]);
      let t = 0, l = 0, p = 0; for (let c = 0; c < C; c++) t += Math.exp(o.d[c * N + i] - M);
      for (const c of LEAFY) l += Math.exp(o.d[c * N + i] - M); for (const c of POTTY) p += Math.exp(o.d[c * N + i] - M);
      l = l / t; p = p / t; const z = 1.06, f = v => Math.log((v + .02) / z); m[0][i] = f(1 - l - p); m[1][i] = f(l); m[2][i] = f(p);
    }
    return { b, w, h, m };
  }
  function onGrid(r, win, S) { // those maps on the SxS working grid
    const o = [0, 1, 2].map(() => new Float32Array(S * S)), k = win.side / S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const X = clamp((win.x + (x + .5) * k - r.b.x) / r.b.w * r.w - .5, 0, r.w - 1.001), Y = clamp((win.y + (y + .5) * k - r.b.y) / r.b.h * r.h - .5, 0, r.h - 1.001), a = X | 0, b = Y | 0, u = X - a, v = Y - b, p = b * r.w + a;
      for (let c = 0; c < 3; c++) { const m = r.m[c]; o[c][y * S + x] = (m[p] * (1 - u) + m[p + 1] * u) * (1 - v) + (m[p + r.w] * (1 - u) + m[p + r.w + 1] * u) * v; }
    }
    return o;
  }
  const inPhoto = (img, win, S) => { const k = win.side / S, m = new Uint8Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = win.x + (x + .5) * k, Y = win.y + (y + .5) * k; m[y * S + x] = X >= 0 && Y >= 0 && X < img.w && Y < img.h ? 1 : 0; } return m; };

  // Trunk that was taken for pot goes back to the trunk, and a gap between crown and pot is bridged along whatever stands out there
  function potAndTrunk(L, P, S, A, B, C, inn) {
    const n = S * S, pm = new Uint8Array(n), tm = new Uint8Array(n); for (let i = 0; i < n; i++) pm[i] = L[i] === 3 ? 1 : 0;
    const pc = components(pm, S); let pot = null; for (const c of pc.list) if (c && (!pot || c.n > pot.n)) pot = c; if (!pot || pot.n < 40) return;
    const cnt = new Int32Array(S); for (let i = 0; i < n; i++) if (pc.id[i] === pot.k) cnt[i / S | 0]++;
    let wy = pot.y0; for (let y = pot.y0; y <= pot.y1; y++) if (cnt[y] >= cnt[wy]) wy = y; let m = wy; while (m > pot.y0 && cnt[m - 1] >= .5 * cnt[wy]) m--;
    for (let y = pot.y0; y < m; y++) for (let x = pot.x0; x <= pot.x1; x++) { const i = y * S + x; if (L[i] === 3) { L[i] = P[1][i] > .3 ? 1 : 2; P[2][i] = Math.max(P[2][i], .6); } }
    for (let i = 0; i < n; i++) tm[i] = L[i] === 1 || L[i] === 2 ? 1 : 0;
    const tc = components(tm, S); let tree = null, all = 0; for (const c of tc.list) if (c) { all += c.n; if (!tree || c.n > tree.n) tree = c; } if (!tree) return;
    const np = new Uint8Array(n); for (let i = 0; i < n; i++) np[i] = L[i] === 3 ? 0 : 1; const dP = edtFrom(np, S); let gap = 1e9; for (let i = 0; i < n; i++) if (tc.id[i] === tree.k && dP[i] < gap) gap = dP[i];
    if (gap <= 3) return;
    const H = pot.y1 - tree.y0, s = S >> 1, D0 = new Float32Array(n), K = new Float32Array(s * s);
    for (let y = 0; y < S; y++) { // how far each spot is from the usual colour of its row
      const a = [], b = [], c = []; for (let x = 0; x < S; x++) { const i = y * S + x; if (inn[i] && L[i] === 0) { a.push(A[i]); b.push(B[i]); c.push(C[i]); } } if (a.length < 9) continue;
      const ma = pct(a, .5), mb = pct(b, .5), mc = pct(c, .5); for (let x = 0; x < S; x++) { const i = y * S + x; if (inn[i]) D0[i] = Math.abs(A[i] - ma) + Math.abs(B[i] - mb) + Math.abs(C[i] - mc); }
    }
    const D1 = boxBlur(D0, S, 1); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const i = y * 2 * S + x * 2; K[y * s + x] = L[i] === 3 ? (y * 2 < m ? .3 : .12) : tm[i] ? .15 : inn[i] ? .15 + 1.5 * (1 - clamp(D1[i] / .3, 0, 1)) : 9; }
    const st = (m >> 1) * s + ((pot.x0 + pot.x1) >> 2), { D, prev } = dijkstra(K, s, st); let goal = -1, gd = 1e18;
    for (let i = 0; i < n; i++) if (tc.id[i] === tree.k) { const k = ((i / S | 0) >> 1) * s + ((i % S) >> 1); if (D[k] < gd) { gd = D[k]; goal = k; } }
    for (let k = goal; k >= 0 && k !== st; k = prev[k]) {
      const x = (k % s) * 2, y = (k / s | 0) * 2; if (L[y * S + x] === 3) continue; const lim = Math.max(3, .06 * H), d = Math.max(.08, .55 * D1[y * S + x]);
      for (let v = 0; v < 2; v++) for (const g of [-1, 1]) for (let u = 0; u < lim; u++) { const X = x + g * u, i = (y + v) * S + X; if (X < 0 || X >= S || !inn[i] || (u > 1 && D1[i] < d)) break; if (L[i] === 0) { L[i] = 2; P[2][i] = .65; } }
    }
  }

  function part(img, G, win, S) {
    const n = S * S, T = cropTensor(img, win.x, win.y, win.side, S).d, inn = inPhoto(img, win, S), M = [.485, .456, .406], Q = [.229, .224, .225];
    const A = new Float32Array(n), B = new Float32Array(n), C = new Float32Array(n);
    for (let i = 0; i < n; i++) { const R = T[i] * Q[0] + M[0], g = T[i + n] * Q[1] + M[1], Z = T[i + 2 * n] * Q[2] + M[2]; A[i] = .3 * R + .59 * g + .11 * Z; const k = 1 / (.35 + A[i]); B[i] = (R - g) * 1.5 * k; C[i] = ((R + g) / 2 - Z) * k; }
    const g = new Float32Array(n);
    for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const i = y * S + x; if (inn[i] && inn[i - 1] && inn[i + 1] && inn[i - S] && inn[i + S]) g[i] = Math.min(.25, Math.abs(4 * A[i] - A[i - 1] - A[i + 1] - A[i - S] - A[i + S]) * .5 + Math.hypot(B[i + 1] - B[i - 1], B[i + S] - B[i - S]) * .25); }
    const sh = boxBlur(g, S, 3);
    // first cut from the network alone; it fixes the pot, the soil line and the size of the tree
    const L0 = new Uint8Array(n); for (let i = 0; i < n; i++) L0[i] = !inn[i] ? 0 : G[1][i] > G[0][i] && G[1][i] >= G[2][i] ? 1 : G[2][i] > G[0][i] ? 3 : 0;
    const box = mainPlant(L0, S, true); if (!box) return null;
    let sx = 0, np = 0, nt = 0, ys = [], xs = []; const pys = [], pxs = [];
    for (let i = 0; i < n; i++) if (L0[i] === 1) { ys.push(i / S | 0); xs.push(i % S); } else if (L0[i] === 3) { pys.push(i / S | 0); pxs.push(i % S); }
    if (ys.length < 60) return null;
    { // several pots in view: keep the one under this tree
      const pm = new Uint8Array(n); for (let i = 0; i < n; i++) pm[i] = L0[i] === 3 ? 1 : 0; const pc = components(close(pm, S, 2), S), a = pct(xs, .05), b = pct(xs, .95), my = pct(ys, .5); let best = 0, bs = 0;
      for (const c of pc.list) if (c && c.sy / c.n > my) { const u = (c.sx / c.n - a) / (b - a + 1), s = c.n * Math.exp(-Math.pow((u - .5) / .3, 2)); if (u > -.1 && u < 1.1 && s > bs) { bs = s; best = c.k; } }
      pys.length = pxs.length = 0; for (let i = 0; i < n; i++) if (pm[i]) { if (pc.id[i] === best) { pys.push(i / S | 0); pxs.push(i % S); } else { L0[i] = 0; G[2][i] = -4; } }
    }
    const top = pct(ys, .01), hasPot = pys.length > .015 * ys.length, soil = hasPot ? pct(pys, .06) : pct(ys, .97), cx = hasPot ? (pct(pxs, .03) + pct(pxs, .97)) / 2 : pct(xs, .5), px0 = hasPot ? pct(pxs, .02) : 0, px1 = hasPot ? pct(pxs, .98) : 0, pot1 = hasPot ? pct(pys, .97) : 0;
    const H = Math.max(12, soil - top), hw = Math.max(8, (pct(xs, .97) - pct(xs, .03)) / 2), tex = []; for (let i = 0; i < n; i += 3) if (L0[i] === 1) tex.push(sh[i]);
    const t0 = pct(tex, .15), t1 = Math.max(t0 + .01, pct(tex, .85));
    // a hedge or a cloud far behind is softer than the tree itself
    const wide = boxBlur(g, S, 7), wt = []; for (let i = 0; i < n; i += 3) if (L0[i] === 1) wt.push(wide[i]); const wr = pct(wt, .85), soft = i => clamp((.42 - wide[i] / wr) / .25, 0, 1);
    const P = [0, 1, 2, 3].map(() => new Float32Array(n)), NB = 9, L = new Uint8Array(n);
    const bin = i => clamp(Math.floor(A[i] * NB), 0, NB - 1) * NB * NB + clamp(Math.floor((B[i] + .7) / 1.4 * NB), 0, NB - 1) * NB + clamp(Math.floor((C[i] + .7) / 1.4 * NB), 0, NB - 1);
    let K = null;
    for (let it = 0; it < 4; it++) {
      const O = [0, 1, 2, 3].map(() => new Float32Array(n));
      for (let i = 0; i < n; i++) {
        if (!inn[i]) continue;
        const x = i % S, y = i / S | 0, up = (soil - y) / H, off = Math.abs(x - cx) / hw, green = -B[i], vivid = Math.hypot(B[i], C[i] * .7), t = clamp((sh[i] - t0) / (t1 - t0), 0, 1.2);
        // high and wide is leaves; low and central is trunk
        const pos = 1.5 * clamp(up - .3, -.4, .35) + .9 * clamp(off - .3, -.3, .5);
        const leaf = pos + 3.5 * clamp(green, -.08, .25) + .6 * t + (B[i] > .3 && C[i] > -.1 ? .5 : 0) + 1.6 * clamp(B[i] - .5, 0, .6) + .6 * clamp(vivid - .25, -.2, .5) - .45;
        O[0][i] = Math.max(1.1 * G[0][i], -.9 - 1.2 * (1 - soft(i)) * 3);
        O[1][i] = 1.1 * G[1][i] + leaf * .8 - 4 * soft(i);
        O[2][i] = 1.1 * Math.max(G[1][i], G[0][i] - 3.2, up > -.05 && up < .25 && off < .5 ? G[2][i] - .4 : -9) - leaf * .8 - (up > .3 || off > .5 ? 4 : 1.5) * soft(i) - (hasPot && x > px0 && x < px1 ? 30 * clamp(-up - .02, 0, .15) : 0);
        O[3][i] = 1.1 * Math.max(G[2][i], hasPot && up < .02 && y < pot1 && x >= px0 && x <= px1 ? G[0][i] - .9 : -9) - 1.2 * soft(i) - 6 * clamp(up - .05, 0, .4);
        if (K) { const b = bin(i); for (let c = 0; c < 4; c++) O[c][i] += (c === 0 || c === 3 ? .45 : .8) * clamp(Math.log((K[c][b] + .0004) / (K[4][b] + .0004)), -2, 1.5); }
      }
      const U = O.map(o => boxBlur(o, S, it < 3 ? 2 : 1));
      for (let i = 0; i < n; i++) {
        if (!inn[i]) { P[0][i] = 1; P[1][i] = P[2][i] = P[3][i] = 0; L[i] = 0; continue; }
        let s = 0, b = 0, bv = -1; for (let c = 0; c < 4; c++) s += P[c][i] = Math.exp(1.7 * U[c][i]); for (let c = 0; c < 4; c++) { P[c][i] /= s; if (P[c][i] > bv) { bv = P[c][i]; b = c; } } L[i] = b;
      }
      K = [0, 1, 2, 3, 4].map(() => new Float32Array(NB * NB * NB)); const N = [1, 1, 1, 1, 1];
      for (let i = 0; i < n; i++) if (inn[i]) { const b = bin(i), c = L[i]; K[c][b]++; N[c]++; K[4][b]++; N[4]++; } K.forEach((q, c) => { for (let b = 0; b < q.length; b++) q[b] /= N[c]; });
    }
    // moss and weeds on the soil are not foliage
    if (hasPot) for (let i = 0; i < n; i++) if (L[i] === 1) { const x = i % S, y = i / S | 0; if (x > px0 - 2 && x < px1 + 2 && y > soil - .1 * H) L[i] = 0; }
    // a rim of backdrop clinging to the crown is not a branch: drop 'wood' that has the colour of the backdrop right beside it
    for (let it = 0; it < 5; it++) {
      const m = new Float32Array(n), q = [A, B, C].map(() => new Float32Array(n)); for (let i = 0; i < n; i++) if (inn[i] && L[i] === 0) { m[i] = 1; q[0][i] = A[i]; q[1][i] = B[i]; q[2][i] = C[i]; }
      const w = boxBlur(m, S, 6), z = q.map(v => boxBlur(v, S, 6)); let gone = 0;
      for (let i = 0; i < n; i++) if (L[i] === 2 && w[i] > .1 && soil - (i / S | 0) > .12 * H && Math.abs(A[i] - z[0][i] / w[i]) + Math.abs(B[i] - z[1][i] / w[i]) + Math.abs(C[i] - z[2][i] / w[i]) < .14) { L[i] = 0; gone++; }
      if (gone < 8) break;
    }
    potAndTrunk(L, P, S, A, B, C, inn);
    // grass or a hedge beside the pot, running out of the picture
    const low = new Uint8Array(n); for (let i = 0; i < n; i++) if (L[i] === 1 || L[i] === 2) { const x = i % S, y = i / S | 0; if (y > soil + .04 * H && !(x > px0 - 2 && x < px1 + 2)) low[i] = 1; }
    const lc = components(low, S), out = new Uint8Array(lc.list.length); for (let i = 0; i < n; i++) if (lc.id[i]) { const x = i % S, y = i / S | 0; if (x < 2 || y > S - 3 || x > S - 3 || !inn[i - 2] || !inn[i + 2] || !inn[i + 2 * S]) out[lc.id[i]] = 1; }
    for (let i = 0; i < n; i++) if (lc.id[i] && out[lc.id[i]]) L[i] = 0;
    // greenery running out of three sides means we cannot tell the tree from what is behind it
    let e = 0, en = 0; for (let y = 1; y < S - 1; y++) for (let x = 1; x < S - 1; x++) { const i = y * S + x; if (!inn[i] || y > soil) continue; if (x < 3 || x > S - 4 || y < 3 || !inn[i - 2] || !inn[i + 2] || !inn[i - 2 * S]) { en++; if (L0[i] === 1 && L[i]) e++; } }
    return { L, P, spill: en ? e / en : 0 };
  }

  // ---------- everything together ----------
  let net = null;
  // The network missed the pot (dark or oddly shaped): take the one the colour finder sees, if it sits right under the trunk
  function borrowPot(img, q, win, S) {
    const n = S * S, L = q.L; let lo = 0, hi = S, wx0 = S, wx1 = 0; const by = [], bx = []; for (let i = 0; i < n; i++) if (L[i]) { const x = i % S, y = i / S | 0; by.push(y); if (x < wx0) wx0 = x; if (x > wx1) wx1 = x; } if (by.length < 60) return;
    lo = pct(by, .99); hi = pct(by, .01); for (let i = 0; i < n; i++) if (L[i] === 2 && (i / S | 0) > lo - .06 * (lo - hi)) bx.push(i % S); if (bx.length < 4) return;
    const cx = pct(bx, .5), f = look(img), k = win.side / S, kf = f.win.side / S, m = new Uint8Array(n);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = Math.floor((win.x + (x + .5) * k - f.win.x) / kf), Y = Math.floor((win.y + (y + .5) * k - f.win.y) / kf); if (X >= 0 && Y >= 0 && X < S && Y < S && f.L[Y * S + X] === 3 && L[y * S + x] !== 2) m[y * S + x] = 1; }
    const row = new Int32Array(S); for (let i = 0; i < n; i++) if (m[i]) row[i / S | 0]++; // thin shadows beside it: keep the columns that are tall enough
    const col = new Int32Array(S); for (let i = 0; i < n; i++) if (m[i]) col[i % S]++; const tall = Math.max(...col); let x0 = 0, x1 = S - 1; while (x0 < S && col[x0] < .55 * tall) x0++; while (x1 > x0 && col[x1] < .55 * tall) x1--;
    let c = 0, y0 = S; for (let i = 0; i < n; i++) if (m[i]) { const x = i % S; if (x < x0 || x > x1) m[i] = 0; else { c++; y0 = Math.min(y0, i / S | 0); } }
    const H = lo - hi, w = x1 - x0 + 1; if (c < 60 || w < .2 * (wx1 - wx0) || w > 1.5 * Math.max(H, wx1 - wx0) || Math.abs(y0 - lo) > .16 * H || Math.abs(cx - (x0 + x1) / 2) > .2 * w || tall > H) return;
    for (let i = 0; i < n; i++) if (m[i]) { L[i] = 3; q.P[3][i] = Math.max(q.P[3][i], .6); }
    q.borrowed = true;
  }
  async function run(img, bin, progress, tick) {
    if (bin) try {
      if (!net) net = parseModel(bin);
      const step = (a, b) => async p => { progress(a + (b - a) * p); if (tick) await tick(); };
      // look once at the whole photo ...
      const S = 288, big = Math.max(img.w, img.h); let win = { x: (img.w - big) / 2, y: (img.h - big) / 2, side: big };
      let r = await look3(img, net, { x: 0, y: 0, w: img.w, h: img.h }, 384, step(.06, .36)), G = onGrid(r, win, S);
      const inn = inPhoto(img, win, S), L1 = new Uint8Array(S * S); for (let i = 0; i < L1.length; i++) L1[i] = !inn[i] ? 0 : G[1][i] > G[0][i] && G[1][i] >= G[2][i] ? 1 : G[2][i] > G[0][i] ? 3 : 0;
      const box = mainPlant(L1, S, true);
      if (box) {
        // ... then again, closer, at the plant itself
        const k = win.side / S, x0 = win.x + box.x0 * k, y0 = win.y + box.y0 * k, bw = (box.x1 - box.x0 + 1) * k, bh = (box.y1 - box.y0 + 1) * k, m = .1 * Math.max(bw, bh);
        const X0 = Math.max(0, x0 - m), Y0 = Math.max(0, y0 - m), X1 = Math.min(img.w, x0 + bw + m), potSeen = L1.some(v => v === 3), Y1 = Math.min(img.h, y0 + bh + (potSeen ? m * 1.6 : Math.max(m * 1.6, .5 * bh))), side = Math.max(X1 - X0, Y1 - Y0);
        const w2 = { x: (X0 + X1 - side) / 2, y: (Y0 + Y1 - side) / 2, side };
        const r2 = await look3(img, net, { x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0 }, 448, step(.36, .86)), G1 = onGrid(r, w2, S), G2 = onGrid(r2, w2, S);
        for (let c = 0; c < 3; c++) for (let i = 0; i < S * S; i++) G2[c][i] = .35 * G1[c][i] + .65 * G2[c][i];
        const q = part(img, G2, w2, S);
        if (q && !q.L.some(v => v === 3)) borrowPot(img, q, w2, S);
        if (q) { const b2 = mainPlant(q.L, S, true); if (b2) return finish(img, { q: { S, P: q.P }, L: q.L, box: b2, win: w2, spill: q.spill, borrowed: q.borrowed }, progress, tick); }
      }
    } catch (e) { net = null; console.warn('vision network skipped:', e && e.message); }
    const f = look(img); f.unsure = !!net; // the network ran and saw no tree: say so
    return finish(img, f, progress, tick);
  }
  async function finish(img, { q, L, box, win, plain, unsure, borrowed, spill = 0 }, progress, tick) {
    const step = (a, b) => async p => { progress(a + (b - a) * p); if (tick) await tick(); };
    await step(.88, .9)(1);
    const S = q.S, k = win.side / S, map = (x, y) => [win.x + (x + .5) * k - .5, win.y + (y + .5) * k - .5];
    const nx = x => (win.x + (x + .5) * k) / img.w, ny = y => (win.y + (y + .5) * k) / img.h;
    const t = box ? trace(L, q.P, S, img, map) : null;
    await step(.9, .98)(1);

    const mw = img.w >= img.h ? 384 : Math.round(384 * img.w / img.h), mh = img.w >= img.h ? Math.round(384 * img.h / img.w) : 384, md = new Uint8Array(mw * mh);
    if (box) for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) { const gx = Math.floor(((x + .5) / mw * img.w - win.x) / k), gy = Math.floor(((y + .5) / mh * img.h - win.y) / k); if (gx >= 0 && gy >= 0 && gx < S && gy < S) md[y * mw + x] = L[gy * S + gx]; }
    const mask = { w: mw, h: mh, data: md };
    const out = { ok: false, confidence: 0, aspect: img.aspect || img.w / img.h, mask, trunk: [], pads: [], pot: null, leafHex: '#5f8a3c', flowerHex: null };
    if (!t) { // nothing found: hand back a pleasant default standing in the middle of the frame
      out.trunk = [[.5, .8, .03], [.485, .68, .026], [.51, .56, .02], [.495, .42, .014], [.5, .28, .006]].map(p => ({ x: p[0], y: p[1], r: p[2] }));
      out.pads = [{ x: .5, y: .3, rx: .16, ry: .09 }, { x: .36, y: .46, rx: .13, ry: .07 }, { x: .64, y: .5, rx: .13, ry: .07 }];
      return out;
    }
    let bend = 0, len = 0; for (let i = 1; i < 80; i++) len += Math.hypot(t.path[i][0] - t.path[i - 1][0], t.path[i][1] - t.path[i - 1][1]);
    for (let i = 8; i < 72; i += 8) { const a = t.path[i - 8], b = t.path[i], c = t.path[i + 8]; let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; bend += Math.abs(d); }
    const m = clamp(6 + Math.round(bend / .8), 6, 9);
    for (let i = 0; i < m; i++) { const j = Math.round(79 * i / (m - 1)), p = t.path[j]; out.trunk.push({ x: clamp(nx(p[0]), 0, 1), y: clamp(ny(p[1]), 0, 1), r: Math.max(.002, t.rad[j] * k / img.w) }); }
    out.pads = t.pads.map(e => ({ x: nx(e.x), y: ny(e.y), rx: e.rx * k / img.w, ry: e.ry * k / img.h }));
    if (t.rim) out.pot = { x0: clamp(nx(t.rim.x0 - .5), 0, 1), y0: clamp(ny(t.rim.y - .5), 0, 1), x1: clamp(nx(t.rim.x1 + .5), 0, 1), y1: clamp(ny(t.rim.y1 + .5), 0, 1), hex: t.potInfo.hex, shape: t.potInfo.shape };
    out.leafHex = t.col.leaf; out.flowerHex = t.col.flower;
    // how sure are we?
    const area = t.plantN * k * k / (img.w * img.h), wood = t.cnt[2] / t.plantN;
    let c = clamp((t.sure - .55) / .38, 0, 1) * clamp(area / .025, 0, 1);
    c *= t.rim ? 1 : plain ? .8 : .5; if (!plain && t.rim && t.rim.w < .17 * t.dim) c *= .55; c *= 1 - clamp((spill - .22) / .3, 0, .8); c *= wood > .01 ? 1 : .72; c *= t.pads.length ? 1 : .3;
    if (borrowed) c *= .7; if (plain) c *= unsure ? .45 : .6; else if (wood > .55) c *= .6;
    out.confidence = Math.round(c * 1000) / 1000; out.ok = c > (plain ? .45 : .5);
    return out;
  }
  return { run, parseModel, forward };
}
export const _core = core; // for tests
