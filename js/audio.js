// Bonsai — sound. Everything is synthesised with Web Audio: no files, no dependencies.
//
//   const sound = new Sound();
//   addEventListener('pointerdown', () => sound.unlock());   // cheap; safe to call on every touch
//   sound.setScene('garden'); sound.play('snip'); sound.play('pour'); sound.play('pourStop');
//
// Signal path:  music / nature / effects bus ─┬─ dry ──────────┬─ tone ─ limiter ─ soft clip ─ out
//                                             └─ shared reverb ─┘
// Sounds are rendered once into short buffers (lazily, one per timer tick) and then replayed,
// so only a handful of nodes are alive at any time. One timer schedules music and birds; it stops
// when there is nothing to schedule.

const SR = 24000;          // tonal material and nature: nothing useful lives above ~6 kHz here
const FXSR = 32000;        // effects keep a little more air
const TAU = Math.PI * 2;
const LOOKAHEAD = 1.3;     // s; survives timers throttled to once a second
const TICK = 240;          // ms

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const num = (x, d) => (Number.isFinite(x) ? x : d);
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const db = (d) => Math.pow(10, d / 20);

function makeRng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ───────────────────────────── scales and scenes ───────────────────────────── */

const MODES = {
  maj: [0, 2, 4, 7, 9],     // major pentatonic: sunny
  yo: [0, 2, 5, 7, 9],      // yo: open, folk-song
  min: [0, 3, 5, 7, 10],    // minor pentatonic: mellow
  insen: [0, 1, 5, 7, 10],  // in-sen: misty
  inn: [0, 2, 3, 7, 8],     // the "Sakura, Sakura" colour
};
// Scale degrees a phrase may come to rest on.
const REST = { maj: [0, 2, 3], yo: [0, 3, 1], min: [0, 3, 1], insen: [0, 3, 2], inn: [0, 3, 2] };

// music, nature: loudness trims, set by measurement so that scenes match.
// root: MIDI note of the melody's home; alt: where the music wanders to now and then ([semitones, mode]).
// flute/arp: likelihood; space: silence between phrases; bright: pluck filter (Hz).
// bed: [layer, level]; calls: [sound, level, shortest gap, longest gap] in seconds.
const SCENES = {
  garden: {
    root: 62, mode: 'maj', alt: [[-3, 'min'], [-5, 'maj']], bpm: 57, flute: 0.4, space: 1, bright: 3000, pad: 1, music: 1, nature: 1.12,
    bed: [['breeze', 0.75], ['leaves', 0.7], ['stream', 0.2]],
    calls: [['thrush', 0.8, 9, 20], ['tit', 0.5, 14, 34], ['uguisu', 0.6, 30, 60], ['furin', 0.45, 20, 45], ['shishi', 0.6, 38, 70]],
  },
  mist: {
    root: 64, mode: 'insen', alt: [[-2, 'yo'], [0, 'min']], bpm: 50, flute: 0.75, space: 1.35, bright: 2300, pad: 1.2, music: 1, nature: 1.08,
    bed: [['breeze', 0.8], ['stream', 0.3]],
    calls: [['drop', 0.6, 3, 9], ['dove', 0.7, 22, 45], ['temple', 0.8, 35, 70], ['thrush', 0.3, 30, 60]],
  },
  tearoom: {
    root: 62, mode: 'yo', alt: [[0, 'insen'], [-5, 'yo']], bpm: 52, flute: 0.35, space: 1.15, bright: 2600, pad: 1, music: 1, nature: 0.6,
    bed: [['hearth', 1], ['kettle', 0.8]],
    calls: [['shishi', 0.4, 40, 80], ['thrush', 0.2, 35, 70], ['furin', 0.25, 40, 80]],
  },
  pond: {
    root: 67, mode: 'maj', alt: [[-5, 'maj'], [-3, 'min']], bpm: 55, flute: 0.45, space: 1.05, bright: 2800, pad: 1.1, music: 1, nature: 0.64,
    bed: [['stream', 0.95], ['breeze', 0.45]],
    calls: [['drop', 0.6, 5, 14], ['frog', 0.5, 16, 38], ['dove', 0.55, 25, 50], ['tit', 0.35, 20, 45]],
  },
  sakura: {
    root: 69, mode: 'inn', alt: [[-4, 'maj'], [-7, 'yo']], bpm: 56, flute: 0.45, space: 1, bright: 2900, pad: 1, music: 1, nature: 1.32,
    bed: [['breeze', 0.75], ['leaves', 0.45]],
    calls: [['uguisu', 0.85, 14, 30], ['warble', 0.5, 14, 32], ['tit', 0.4, 22, 48], ['furin', 0.35, 30, 60]],
  },
  autumn: {
    root: 64, mode: 'min', alt: [[3, 'maj'], [-7, 'yo']], bpm: 53, flute: 0.55, space: 1.1, bright: 2500, pad: 1.1, music: 1, nature: 1.04,
    bed: [['breeze', 1], ['leaves', 1.1]],
    calls: [['cricket', 0.45, 6, 15], ['thrush', 0.35, 25, 50], ['furin', 0.3, 30, 65], ['temple', 0.5, 50, 100]],
  },
  snow: {
    root: 66, mode: 'yo', alt: [[0, 'insen'], [-5, 'maj']], bpm: 50, flute: 0.3, space: 1.5, bright: 2200, pad: 1.3, music: 1, nature: 1.28,
    bed: [['breeze', 0.42]],
    calls: [['snowfall', 0.7, 18, 45], ['temple', 0.6, 40, 80], ['furin', 0.4, 22, 50]],
  },
  night: {
    root: 62, mode: 'min', alt: [[3, 'maj'], [0, 'insen']], bpm: 50, flute: 0.6, space: 1.3, bright: 2100, pad: 1.2, music: 1, nature: 1.2,
    bed: [['breeze', 0.6], ['stream', 0.3]],
    calls: [['cricket', 0.75, 2, 6], ['owl', 0.7, 22, 48], ['frog', 0.25, 25, 60], ['temple', 0.4, 60, 120]],
  },
  bamboo: {
    root: 64, mode: 'yo', alt: [[-2, 'maj'], [-7, 'yo']], bpm: 54, flute: 0.8, space: 1.1, bright: 2600, pad: 0.9, music: 1, nature: 1.04,
    bed: [['breeze', 0.95], ['leaves', 1], ['stream', 0.15]],
    calls: [['clack', 0.6, 7, 18], ['shishi', 0.8, 28, 55], ['uguisu', 0.5, 28, 60], ['warble', 0.35, 24, 50]],
  },
  studio: {
    root: 65, mode: 'maj', alt: [[-3, 'min'], [-5, 'maj']], bpm: 55, flute: 0.35, space: 1.1, bright: 2700, pad: 1, music: 1, nature: 1.44,
    bed: [['breeze', 0.45]],
    calls: [['thrush', 0.3, 18, 40], ['furin', 0.3, 25, 60]],
  },
};

// "Sakura, Sakura" (traditional): [scale degree, beats]. Heard now and then in the blossom scene.
const SAKURA = [
  [[0, 1], [0, 1], [1, 2], [0, 1], [0, 1], [1, 2.5]],
  [[0, 1], [1, 1], [2, 1], [1, 1], [0, 1], [1, 0.5], [0, 0.5], [-1, 2.5]],
  [[-2, 1], [-3, 1], [-2, 1], [-1, 1], [-2, 1], [-2, 0.5], [-3, 0.5], [-4, 2.5]],
  [[-2, 1], [-1, 1], [1, 0.5], [0, 0.5], [-1, 1], [-2, 3]],
];

const RHYTHMS = [
  [1, 1, 3], [1.5, 0.5, 2.5], [2, 1, 3], [1, 0.5, 0.5, 3], [1, 1, 1, 3], [1.5, 0.5, 1, 3],
  [0.5, 0.5, 1, 1, 3], [1, 1, 2, 1, 3], [1.5, 0.5, 1, 1, 3], [1, 0.5, 0.5, 1, 1, 3],
];

/* ───────────────────────────── rendering toolkit ───────────────────────────── */

// Damped sine: the sound of anything small being struck. `glide` multiplies the pitch over its life.
function ring(b, sr, t0, f, tau, a, glide = 1, attack = 0.0006) {
  const i0 = Math.max(0, (t0 * sr) | 0);
  const n = Math.min(b.length - i0, (tau * 6.5 * sr) | 0);
  const k = Math.exp(-1 / (tau * sr)), at = Math.max(1, attack * sr), w0 = (TAU * f) / sr;
  // a rotating, shrinking vector: one sine per 32 samples instead of one per sample
  let x = a, y = 0, c = 0, s = 0;
  for (let i = 0; i < n; i++) {
    if ((i & 31) === 0 && (i === 0 || glide !== 1)) {
      const w = w0 * Math.pow(glide, Math.min(1, i / (tau * 3 * sr)));
      c = k * Math.cos(w); s = k * Math.sin(w);
    }
    b[i0 + i] += i < at ? (y * i) / at : y;
    const u = x * c - y * s; y = x * s + y * c; x = u;
  }
}

// Band-passed noise shaped by env(0..1). `wrap` writes modulo the buffer, for seamless loops.
function hiss(b, sr, r, t0, dur, f, q, a, env, fEnd = f, wrap = false) {
  const i0 = (t0 * sr) | 0, n = (dur * sr) | 0, L = b.length;
  let lo = 0, bp = 0;
  const damp = 1 / q, norm = Math.sqrt(damp) * 1.6;
  const coef = (hz) => 2 * Math.sin((Math.PI * Math.min(hz, sr * 0.16)) / sr);
  let fc = coef(f);
  for (let i = 0; i < n; i++) {
    const x = i / n;
    if (fEnd !== f && (i & 31) === 0) fc = coef(f + (fEnd - f) * x);
    const hi = (r() * 2 - 1) - lo - damp * bp;
    bp += fc * hi; lo += fc * bp;
    let j = i0 + i;
    if (j >= L) { if (!wrap) return; j %= L; }
    b[j] += bp * a * norm * env(x);
  }
}
const decay = (k) => (x) => Math.min(1, x * 40) * Math.exp(-x * k) * (1 - x);
const swell = (p = 0.4) => (x) => { const s = x < p ? x / p : (1 - x) / (1 - p); return s * s * (3 - 2 * s); };

// One-pole filters. They start from the state the end of the buffer leaves behind, so loops stay seamless.
function lowpass(b, sr, f) {
  const k = 1 - Math.exp((-TAU * f) / sr);
  let a = 0, c = 0;
  for (let i = Math.max(0, b.length - 1500); i < b.length; i++) { a += k * (b[i] - a); c += k * (a - c); }
  for (let i = 0; i < b.length; i++) { a += k * (b[i] - a); c += k * (a - c); b[i] = c; }
}
function highpass(b, sr, f) {
  const k = 1 - Math.exp((-TAU * f) / sr);
  let a = 0;
  for (let i = Math.max(0, b.length - 1500); i < b.length; i++) a += k * (b[i] - a);
  for (let i = 0; i < b.length; i++) { a += k * (b[i] - a); b[i] -= a; }
}
function finish(b, sr, peak = 0.9, fadeOut = 0.012) {   // remove DC, fade the ends, normalise
  let m = 0, p = 1e-9;
  for (let i = 0; i < b.length; i++) m += b[i];
  m /= b.length;
  const fi = Math.min(48, b.length), fo = Math.min((fadeOut * sr) | 0, b.length);
  for (let i = 0; i < b.length; i++) {
    b[i] -= m;
    if (i < fi) b[i] *= i / fi;
    const e = b.length - 1 - i;
    if (e < fo) b[i] *= e / fo;
    const v = Math.abs(b[i]); if (v > p) p = v;
  }
  const g = peak / p;
  for (let i = 0; i < b.length; i++) b[i] *= g;
  return b;
}
function levelLoop(b, rms) {      // loops are matched by loudness rather than peak
  let m = 0, s = 0;
  for (let i = 0; i < b.length; i++) m += b[i];
  m /= b.length;
  for (let i = 0; i < b.length; i++) { b[i] -= m; s += b[i] * b[i]; }
  const g = rms / Math.sqrt(s / b.length + 1e-12);
  for (let i = 0; i < b.length; i++) b[i] *= g;
  return b;
}
function seamless(src, n) {       // equal-power crossfade of the surplus tail into the head
  const out = src.slice(0, n), x = src.length - n;
  for (let i = 0; i < x; i++) {
    const p = (i / x) * Math.PI * 0.5;
    out[i] = src[i] * Math.sin(p) + src[n + i] * Math.cos(p);
  }
  return out;
}
// A few soft, dulled echoes: puts a dry call out among trees.
function outdoors(b, sr, r, amt) {
  const dry = b.slice(), wet = b.slice();
  lowpass(wet, sr, 1900);
  for (let k = 0; k < 7; k++) {
    const d = ((0.018 + 0.03 * k + r() * 0.02) * sr) | 0, g = (amt * (r() < 0.5 ? -1 : 1)) / (1 + k * 0.55);
    for (let i = b.length - 1; i >= d; i--) dry[i] += wet[i - d] * g;
  }
  return dry;
}

/* ───────────────────────────── instruments ───────────────────────────── */

// Plucked silk string: a tuned, damped delay loop (Karplus–Strong) started from a shaped pluck,
// sung through a small wooden body.
function renderPluck(f0, r) {
  const T60 = clamp(5.2 - f0 / 260, 1.7, 4.6);
  const n = Math.min((T60 * 0.95 * SR) | 0, 4 * SR), b = new Float32Array(n), P = SR / f0;
  const loss = Math.pow(10, -3 / (f0 * 0.75));                  // partials near 2.5 kHz fade in ~0.75 s
  const q = Math.min(0.25, (1 - loss * loss) / 0.412);
  const s = 0.5 - Math.sqrt(Math.max(0, 0.25 - q));
  let N = Math.floor(P - s - 0.12);
  const frac = P - s - N, C = (1 - frac) / (1 + frac);
  const g = Math.pow(10, (-3 * P) / (SR * T60));
  const d = new Float32Array(N);
  const pos = 0.17 + r() * 0.05;
  for (let h = 1; h * f0 < 6000; h++) {
    const a = (Math.sin(h * Math.PI * pos) / Math.pow(h, 1.05)) * Math.exp(-Math.pow((h * f0) / 3000, 2));
    for (let i = 0; i < N; i++) d[i] += a * Math.sin((TAU * h * i) / P);
  }
  let m = 0; for (let i = 0; i < N; i++) m += d[i]; m /= N;
  for (let i = 0; i < N; i++) d[i] -= m;
  let x1 = 0, y1 = 0, ax = 0, k = 0;
  for (let i = 0; i < n; i++) {
    const x = d[k];
    b[i] = x;
    const l = g * ((1 - s) * x + s * x1); x1 = x;
    const y = C * l + ax - C * y1; ax = l; y1 = y;              // all-pass: exact tuning
    d[k] = y; if (++k === N) k = 0;
  }
  // body: three broad wood resonances
  const out = b.slice();
  for (const [f, Q, a] of [[230, 3, 0.22], [410, 4, 0.2], [860, 5, 0.12]]) {
    const w = (TAU * f) / SR, al = Math.sin(w) / (2 * Q), a0 = 1 + al;
    const b0 = al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0;
    let u1 = 0, u2 = 0, v1 = 0, v2 = 0;
    for (let i = 0; i < n; i++) {
      const v = b0 * b[i] - b0 * u2 - a1 * v1 - a2 * v2;
      u2 = u1; u1 = b[i]; v2 = v1; v1 = v; out[i] += v * a * 3;
    }
  }
  hiss(out, SR, r, 0, 0.022, 700, 0.9, 0.16, decay(5));          // fingertip
  const at = 0.0022 * SR;
  for (let i = 0; i < at; i++) out[i] *= i / at;
  return finish(out, SR, 0.8, 0.35);
}

function renderBell(kind, r) {
  // [frequency ratio, level, decay]
  const K = {
    temple: { f: 172, d: 7.5, at: 0.006, p: [[0.5, 0.35, 3], [1, 1, 2.3], [1.003, 0.6, 2.6], [1.52, 0.35, 1.5], [2.02, 0.5, 1.4], [2.74, 0.28, 0.9], [3.6, 0.14, 0.5], [4.9, 0.06, 0.3]] },
    furin: { f: 1180, d: 2.6, at: 0.002, p: [[1, 1, 0.65], [1.004, 0.5, 0.7], [1.52, 0.22, 0.35], [2.41, 0.16, 0.22]] },
    soft: { f: 523.25, d: 3, at: 0.006, p: [[1, 1, 0.8], [1.002, 0.45, 0.9], [2.0, 0.32, 0.5], [3.01, 0.1, 0.28], [4.1, 0.04, 0.15]] },
  }[kind];
  const b = new Float32Array((K.d * SR) | 0);
  for (const [m, a, t] of K.p) ring(b, SR, 0, K.f * m, t, a, 1, K.at);
  if (kind === 'temple') { hiss(b, SR, r, 0, 0.09, 260, 1.2, 0.5, decay(5)); lowpass(b, SR, 1500); }
  return finish(b, SR, 0.8, 0.5);
}

/* ───────────────────────────── birds and other company ───────────────────────────── */

// One sung note: pitch follows the breakpoints in f (Hz, evenly spaced), smoothly.
function sing(b, r, t0, d, f, a, o = {}) {
  const n = (d * SR) | 0, i0 = (t0 * SR) | 0, at = o.at ?? 0.22, h2 = o.h2 ?? 0.07;
  let ph = r() * TAU, wob = 0, nz = 0;
  for (let i = 0; i < n && i0 + i < b.length; i++) {
    const x = i / n, u = x * (f.length - 1), k = Math.min(f.length - 2, u | 0), v = u - k;
    let hz = f[k] + (f[k + 1] - f[k]) * v * v * (3 - 2 * v);
    if (o.vib) hz *= 1 + o.vib[1] * Math.sin((TAU * o.vib[0] * i) / SR);
    wob += (r() * 2 - 1 - wob) * 0.012;                          // no throat is perfectly steady
    ph += (TAU * hz * (1 + wob * 0.035)) / SR;
    let e = x < at ? x / at : Math.pow((1 - x) / (1 - at), o.rel ?? 1.1);
    e = e * e * (3 - 2 * e);
    if (o.cresc) e *= 0.25 + 0.75 * x;
    if (o.am) e *= 1 - o.am[1] * (0.5 + 0.5 * Math.sin((TAU * o.am[0] * i) / SR));
    nz += (r() * 2 - 1 - nz) * 0.25;
    b[i0 + i] += a * e * (Math.sin(ph) * (1 + nz * (o.air ?? 0.18)) + h2 * Math.sin(2 * ph + 0.7));
  }
}

const CALLS = {
  // Japanese bush warbler: a long whistle that swells, then a liquid "ho-ke-kyo".
  uguisu(r) {
    const b = new Float32Array(2.6 * SR), f = 1080 + r() * 160, d = 0.85 + r() * 0.35;
    let t = 0.03;
    sing(b, r, t, d, [f * 0.985, f, f, f * 1.004], 0.75, { cresc: true, at: 0.3, rel: 0.45, h2: 0.05 });
    t += d + 0.045;
    sing(b, r, t, 0.1, [1750, 2150, 2050], 0.8, { at: 0.25 }); t += 0.115;
    sing(b, r, t, 0.12, [2500, 3050, 2250, 2000], 0.85, { at: 0.18 }); t += 0.135;
    sing(b, r, t, 0.27, [1850, 2650, 2350, 1850, 1650], 0.9, { at: 0.2, rel: 1.4 });
    return finish(outdoors(b, SR, r, 0.2), SR);
  },
  // Flute-like thrush: a few round notes with slides, the last one often repeated.
  thrush(r) {
    const b = new Float32Array(2.9 * SR), base = 1650 + r() * 350, st = [1, 1.125, 1.26, 1.5, 1.68];
    const n = 3 + ((r() * 3) | 0);
    let t = 0.03, prev = base * st[(r() * 5) | 0];
    for (let i = 0; i < n && t < 2.1; i++) {
      const f = base * st[(r() * 5) | 0], d = 0.13 + r() * 0.17, k = r();
      if (k < 0.45) sing(b, r, t, d, [prev, f, f * (0.97 + r() * 0.05)], 0.6 + r() * 0.3, { at: 0.2 });
      else if (k < 0.75) sing(b, r, t, d, [f * 0.9, f * 1.08, f * 0.93], 0.6 + r() * 0.3);
      else sing(b, r, t, d * 1.2, [f, f * 1.02, f * 0.96], 0.55, { vib: [24 + r() * 8, 0.035] });
      prev = f; t += d + 0.05 + r() * 0.12;
    }
    const f = base * st[(r() * 4) | 0], m = 1 + ((r() * 3) | 0);
    for (let i = 0; i < m && t < 2.4; i++) { sing(b, r, t, 0.12, [f * 1.22, f, f * 0.94], 0.6 - i * 0.12, { at: 0.15 }); t += 0.17; }
    return finish(outdoors(b, SR, r, 0.24), SR);
  },
  // Great tit: "tsu-tsu-pii".
  tit(r) {
    const b = new Float32Array(2.4 * SR), f = 2350 + r() * 250, rep = 2 + ((r() * 2) | 0);
    let t = 0.03;
    for (let i = 0; i < rep; i++) {
      const a = 0.65 + 0.2 * Math.sin((i + 1) * 1.3);
      sing(b, r, t, 0.075, [f * 1.2, f * 1.16, f * 1.1], a * 0.8, { h2: 0.03 }); t += 0.105;
      sing(b, r, t, 0.075, [f * 1.2, f * 1.15, f * 1.1], a * 0.85, { h2: 0.03 }); t += 0.115;
      sing(b, r, t, 0.2, [f * 0.95, f * 0.93, f * 0.9], a, { h2: 0.03, at: 0.15 }); t += 0.3 + r() * 0.03;
    }
    return finish(outdoors(b, SR, r, 0.24), SR);
  },
  // White-eye: a soft, quick, rambling warble.
  warble(r) {
    const b = new Float32Array(3 * SR), n = 9 + ((r() * 6) | 0);
    let t = 0.03, c = 2100;
    for (let i = 0; i < n && t < 2.5; i++) {
      c = clamp(c + (r() - 0.5) * 900, 1650, 2900);
      const d = 0.07 + r() * 0.09, up = r() < 0.5 ? 1.18 : 0.86;
      sing(b, r, t, d, [c, c * up, c * (r() < 0.5 ? 1 : up * 0.94)], (0.45 + r() * 0.4) * Math.sin(Math.PI * (0.15 + (0.8 * i) / n)), { at: 0.25 });
      t += d + 0.02 + r() * 0.075;
    }
    return finish(outdoors(b, SR, r, 0.24), SR);
  },
  // Turtle dove: two husky notes, two round ones.
  dove(r) {
    const b = new Float32Array(4.6 * SR), f = 470 + r() * 40;
    let t = 0.03;
    for (let i = 0; i < 2; i++) {
      const a = 0.8 - i * 0.12;
      sing(b, r, t, 0.3, [f * 0.95, f * 1.02, f * 0.97], a * 0.7, { am: [27, 0.6], h2: 0.14, air: 0.35 }); t += 0.42;
      sing(b, r, t, 0.34, [f * 0.95, f * 1.04, f * 0.97], a * 0.75, { am: [27, 0.55], h2: 0.14, air: 0.35 }); t += 0.52;
      sing(b, r, t, 0.24, [f * 1.06, f * 1.1, f * 1.02], a * 0.95, { h2: 0.12 }); t += 0.33;
      sing(b, r, t, 0.32, [f, f * 1.03, f * 0.94], a * 0.9, { h2: 0.12 }); t += 0.78;
    }
    lowpass(b, SR, 2000);
    return finish(outdoors(b, SR, r, 0.2), SR);
  },
  owl(r) {
    const b = new Float32Array(3.4 * SR), f = 370 + r() * 40;
    sing(b, r, 0.05, 0.42, [f * 0.95, f, f * 0.98], 0.8, { h2: 0.16, air: 0.3 });
    sing(b, r, 0.62, 0.3, [f * 0.95, f, f * 0.96], 0.55, { h2: 0.16, air: 0.3 });
    if (r() < 0.6) sing(b, r, 1.55, 0.85, [f * 0.97, f * 1.03, f, f * 0.9], 0.75, { h2: 0.16, air: 0.3, vib: [6, 0.008] });
    lowpass(b, SR, 1600);
    return finish(outdoors(b, SR, r, 0.28), SR);
  },
  // Bell cricket (suzumushi): "riiin, riiin", kept low and far away.
  cricket(r) {
    const b = new Float32Array(3.4 * SR), f = 2650 + r() * 350, n = 2 + ((r() * 2) | 0), rate = 27 + r() * 5;
    let t = 0.03;
    for (let i = 0; i < n; i++) {
      const d = 0.62 + r() * 0.22;
      sing(b, r, t, d, [f, f * 1.006, f], 0.8 - i * 0.1, { am: [rate, 0.92], at: 0.4, h2: 0, air: 0.1 });
      t += d + 0.16 + r() * 0.1;
    }
    return finish(outdoors(b, SR, r, 0.2), SR);
  },
  frog(r) {
    const b = new Float32Array(2 * SR), n = 2 + ((r() * 3) | 0), f = 620 + r() * 160;
    let t = 0.03;
    for (let i = 0; i < n; i++) {
      sing(b, r, t, 0.15, [f * 0.85, f * 1.05, f], 0.7 - 0.1 * i, { am: [52, 0.75], h2: 0.35, air: 0.4 });
      t += 0.24 + r() * 0.08;
    }
    lowpass(b, SR, 1700);
    return finish(outdoors(b, SR, r, 0.25), SR);
  },
  // A drop into still water: a bubble whose pitch rises as it closes.
  drop(r) {
    const b = new Float32Array(0.7 * SR), f = 620 + r() * 420;
    ring(b, SR, 0.002, f * 1.7, 0.006, 0.25);
    ring(b, SR, 0.018, f, 0.05, 1, 1.45, 0.003);
    if (r() < 0.5) ring(b, SR, 0.13 + r() * 0.05, f * 1.35, 0.03, 0.3, 1.4, 0.003);
    return finish(outdoors(b, SR, r, 0.18), SR);
  },
  // Deer-scarer: a bamboo tube tips and knocks on stone.
  shishi(r) {
    const b = new Float32Array(1 * SR), f = 455 + r() * 40;
    ring(b, SR, 0.002, f, 0.055, 1); ring(b, SR, 0.002, f * 2.32, 0.022, 0.4); ring(b, SR, 0.002, f * 4.1, 0.01, 0.2);
    hiss(b, SR, r, 0.001, 0.02, 1300, 1, 0.35, decay(5));
    ring(b, SR, 0.19, f * 1.01, 0.04, 0.16);
    return finish(outdoors(b, SR, r, 0.2), SR);
  },
  // Bamboo canes touching in the wind.
  clack(r) {
    const b = new Float32Array(1.3 * SR), n = 2 + ((r() * 4) | 0);
    let t = 0.01;
    for (let i = 0; i < n; i++) {
      const f = 520 + r() * 480, a = 0.35 + r() * 0.65;
      ring(b, SR, t, f, 0.034, a, 1, 0.0012); ring(b, SR, t, f * 2.55, 0.012, a * 0.3, 1, 0.0012);
      t += 0.07 + r() * 0.2;
    }
    lowpass(b, SR, 2600);
    return finish(outdoors(b, SR, r, 0.24), SR);
  },
  // A bough letting go of its snow.
  snowfall(r) {
    const b = new Float32Array(1.8 * SR);
    hiss(b, SR, r, 0, 0.8, 1500, 0.6, 0.35, swell(0.35), 700);
    hiss(b, SR, r, 0.42, 0.5, 260, 0.8, 1.1, decay(5));
    for (let i = 0; i < 40; i++) hiss(b, SR, r, 0.5 + r() * r() * 1.1, 0.012, 900 + r() * 900, 1.5, 0.2, decay(4));
    return finish(b, SR);
  },
  temple: (r) => renderBell('temple', r),
  furin: (r) => renderBell('furin', r),
};

/* ───────────────────────────── continuous beds (seamless loops) ───────────────────────────── */

function pinkish(n, r) {
  const b = new Float32Array(n);
  let a = 0, c = 0, d = 0;
  for (let i = 0; i < n; i++) {
    const w = r() * 2 - 1;
    a = 0.997 * a + 0.05 * w; c = 0.965 * c + 0.12 * w; d = 0.6 * d + 0.3 * w;
    b[i] = a + c + d * 0.6;
  }
  return b;
}
// Smooth random curve that joins up with itself.
function gusts(n, points, r, floor) {
  const p = Array.from({ length: points }, () => floor + (1 - floor) * r());
  return (i) => {
    const u = (i / n) * points, k = u | 0, v = u - k, a = p[k % points], b = p[(k + 1) % points];
    return a + (b - a) * v * v * (3 - 2 * v);
  };
}
const LOOPS = {
  breeze(r) {
    const n = 13 * SR, out = new Float32Array(n), b = seamless(pinkish(n + SR, r), n), g = gusts(n, 6, r, 0.12);
    highpass(b, SR, 170);
    // each gust opens the tone as it rises: air moving, not radio static
    let a = 0, c = 0;
    for (let i = n - 1500; i < 2 * n; i++) {
      const j = i % n, w = g(j), k = (TAU * (260 + 1500 * w * w)) / SR;
      a += k * (b[j] - a); c += k * (a - c);
      if (i >= n) out[j] = c * (0.3 + 0.7 * w);
    }
    return levelLoop(out, 0.075);
  },
  // Countless small leaf touches, thick and thin with the gusts.
  leaves(r) {
    const n = 9 * SR, b = new Float32Array(n), g = gusts(n, 7, r, 0.12);
    for (let i = 0; i < 1500; i++) {
      const t = r() * 9, w = g(t * SR);
      if (r() > w) continue;
      const d = 0.012 + r() * 0.05;
      hiss(b, SR, r, t, d, 1100 + r() * 1900, 1.1, (0.15 + 0.85 * r() * r()) * w, swell(0.3), undefined, true);
    }
    return levelLoop(b, 0.07);
  },
  // Running water = thousands of tiny bubbles, each a rising, dying sine.
  stream(r) {
    const T = 9, n = T * SR, pad = SR, b = new Float32Array(n + pad), g = gusts(n, 11, r, 0.45);
    for (let i = 0; i < T * 85; i++) {
      const t = r() * T, f = 330 * Math.pow(2, r() * r() * 2.5 + r() * 0.5);
      ring(b, SR, t, f, 0.008 + (7 / f) * (0.6 + r()), (0.12 + 0.88 * Math.pow(r(), 3)) * g(t * SR), 1.05 + r() * 0.5, 0.002);
    }
    const out = b.slice(0, n);
    for (let i = 0; i < pad; i++) out[i] += b[n + i];
    const w = seamless(pinkish(n + SR, r), n);
    highpass(w, SR, 300); lowpass(w, SR, 1100);
    for (let i = 0; i < n; i++) out[i] += w[i] * 0.55;
    return levelLoop(out, 0.08);
  },
  // Charcoal hearth: a low breath and unhurried, woody ticks.
  hearth(r) {
    const T = 14, n = T * SR, b = seamless(pinkish(n + SR, r), n), g = gusts(n, 23, r, 0.4);
    lowpass(b, SR, 420); highpass(b, SR, 110);
    for (let i = 0; i < n; i++) b[i] *= g(i) * 0.5;
    const pop = (t, a) => {
      const f = 650 + r() * 1500;
      hiss(b, SR, r, t, 0.006 + r() * 0.014, f, 1.6, a * 1.5, decay(5), undefined, true);
      if (a > 0.3 && t < T - 0.3) ring(b, SR, t, f * 0.5, 0.012, a * 0.35);
    };
    for (let i = 0; i < T * 4; i++) pop(r() * T, 0.06 + 0.22 * r() * r());
    for (let k = 0; k < 7; k++) { const t = r() * (T - 0.6); for (let i = 0; i < 3 + r() * 6; i++) pop(t + r() * 0.3, 0.14 + r() * 0.36); }
    lowpass(b, SR, 3800);
    return levelLoop(b, 0.05);
  },
  // An iron kettle on the simmer: tea people call it "wind in the pines".
  kettle(r) {
    const T = 8, n = T * SR, b = seamless(pinkish(n + SR, r), n), g = gusts(n, 17, r, 0.55);
    highpass(b, SR, 600); lowpass(b, SR, 1300);
    for (let i = 0; i < n; i++) b[i] *= g(i) * (0.9 + 0.1 * Math.sin((TAU * 11 * T * i) / n));
    for (let i = 0; i < T * 16; i++) { const t = r() * (T - 0.2); ring(b, SR, t, 480 + r() * 500, 0.012, 0.05 + r() * 0.06, 1.25, 0.003); }
    return levelLoop(b, 0.035);
  },
  // Watering-can rose over foliage: a dense patter of drops on leaves, soil drinking below.
  pour(r) {
    const T = 4, n = T * SR, pad = SR / 2, b = new Float32Array(n + pad);
    for (let i = 0; i < T * 420; i++) {
      const t = r() * T, a = 0.1 + 0.9 * Math.pow(r(), 4);
      ring(b, SR, t, 700 + 2300 * r() * r() + 300 * r(), 0.0025 + r() * 0.006, a * 0.6, 0.85, 0.0008);
    }
    for (let i = 0; i < T * 38; i++) ring(b, SR, r() * T, 380 + r() * 620, 0.012 + r() * 0.012, 0.15 + 0.4 * r() * r(), 1.35, 0.002);
    const out = b.slice(0, n);
    for (let i = 0; i < pad; i++) out[i] += b[n + i];
    for (let i = 0; i < T * 170; i++) hiss(out, SR, r, r() * T, 0.006 + r() * 0.018, 1200 + r() * 2000, 0.9, 0.12 + 0.3 * r() * r(), decay(4), undefined, true);
    const w = seamless(pinkish(n + SR, r), n);
    highpass(w, SR, 700); lowpass(w, SR, 2600);
    for (let i = 0; i < n; i++) out[i] += w[i] * 0.42;
    return levelLoop(out, 0.11);
  },
};

/* ───────────────────────────── effects ───────────────────────────── */

const FX = {
  // Garden scissors: blades slide, meet, and the stem gives.
  snip(r) {
    const b = new Float32Array(0.3 * FXSR), c = 0.062 + r() * 0.01, k = 0.96 + r() * 0.08;
    hiss(b, FXSR, r, 0.002, c, 1900, 1.4, 0.4, (x) => x * x * (0.6 + 0.4 * Math.sin(x * 44)), 3300);
    ring(b, FXSR, 0.003, 980 * k, 0.006, 0.12);
    ring(b, FXSR, c, 1480 * k, 0.026, 0.42); ring(b, FXSR, c, 2370 * k, 0.034, 0.36);
    ring(b, FXSR, c + 0.001, 3290 * k, 0.022, 0.2); ring(b, FXSR, c + 0.001, 4350 * k, 0.012, 0.09);
    ring(b, FXSR, c - 0.003, 520 * k, 0.011, 0.8, 0.8); ring(b, FXSR, c - 0.003, 300 * k, 0.016, 0.5, 0.85);
    hiss(b, FXSR, r, c - 0.004, 0.03, 1700, 0.8, 0.8, decay(5));
    hiss(b, FXSR, r, c + 0.02, 0.09, 1500, 1, 0.09, decay(3));
    return finish(b, FXSR);
  },
  // A branch: fibres strain, it breaks, a few last strands let go.
  snap(r) {
    const b = new Float32Array(0.55 * FXSR), m = 0.075;
    for (let i = 0; i < 5; i++) hiss(b, FXSR, r, 0.004 + r() * 0.065, 0.007, 900 + r() * 1100, 1.4, 0.25 + r() * 0.25, decay(5));
    hiss(b, FXSR, r, m, 0.055, 1150, 0.7, 1.3, decay(6), 700);
    ring(b, FXSR, m, 560, 0.018, 0.8, 0.85); ring(b, FXSR, m, 930, 0.012, 0.5, 0.9); ring(b, FXSR, m + 0.001, 1640, 0.008, 0.25);
    ring(b, FXSR, m, 215, 0.035, 0.7, 0.85);
    for (let i = 0; i < 9; i++) hiss(b, FXSR, r, m + 0.03 + r() * r() * 0.28, 0.006 + r() * 0.006, 800 + r() * 1300, 1.5, 0.1 + r() * 0.22, decay(5));
    return finish(b, FXSR);
  },
  rustle(r) {
    const D = 0.62, b = new Float32Array(D * FXSR), pk = 0.2 + r() * 0.15;
    for (let i = 0; i < 95; i++) {
      const t = r() * (D - 0.06), e = Math.min(1, t / (pk * D)) * Math.pow(1 - t / D, 1.2);
      hiss(b, FXSR, r, t, 0.008 + r() * 0.035, 1000 + r() * 1900, 1, (0.15 + 0.85 * r() * r()) * e, swell(0.25));
    }
    lowpass(b, FXSR, 3600);
    return finish(b, FXSR);
  },
  // Green wood under strain: slow stick-and-slip through a hollow, warm body.
  bend(r) {
    const D = 0.62, b = new Float32Array(D * FXSR);
    let t = 0.02;
    while (t < D - 0.14) {
      const x = t / D, rate = 34 + 40 * Math.sin(Math.PI * x) + 8 * r(), a = Math.pow(Math.sin(Math.PI * Math.min(1, x * 1.12)), 1.3) * (0.6 + 0.4 * r());
      const w = 1 + 0.22 * x;
      ring(b, FXSR, t, 330 * w, 0.014, a * 0.8, 1, 0.0015); ring(b, FXSR, t, 610 * w, 0.01, a * 0.6, 1, 0.001);
      ring(b, FXSR, t, 1080 * w, 0.006, a * 0.26, 1, 0.001);
      t += (1 / rate) * (0.82 + 0.36 * r());
    }
    lowpass(b, FXSR, 1900);
    return finish(b, FXSR, 0.9, 0.05);
  },
  // Soft copper wire drawn round bark.
  wire(r) {
    const D = 0.46, b = new Float32Array(D * FXSR);
    hiss(b, FXSR, r, 0.005, 0.36, 1050, 3.2, 0.42, swell(0.45), 1750);
    for (let i = 0; i < 7; i++) {
      const t = 0.03 + i * 0.046 + r() * 0.012, a = Math.sin((Math.PI * (i + 1)) / 8.5);
      ring(b, FXSR, t, 1240 + i * 55 + r() * 40, 0.011, a * 0.26, 1, 0.001); ring(b, FXSR, t, 470 + r() * 70, 0.007, a * 0.38, 1, 0.001);
    }
    ring(b, FXSR, 0.37, 1620, 0.028, 0.16, 1, 0.001); ring(b, FXSR, 0.37, 560, 0.012, 0.42);
    return finish(b, FXSR);
  },
  drip: CALLS.drop,
  // Glazed pot set down on a wooden stand.
  place(r) {
    const b = new Float32Array(0.7 * FXSR), k = 0.97 + r() * 0.06;
    const hit = (t, a) => {
      ring(b, FXSR, t, 148 * k, 0.055, a, 0.92, 0.002); ring(b, FXSR, t, 262 * k, 0.045, a * 0.75, 0.96, 0.0015);
      ring(b, FXSR, t, 455 * k, 0.028, a * 0.5); ring(b, FXSR, t, 905 * k, 0.03, a * 0.13); ring(b, FXSR, t, 1510 * k, 0.03, a * 0.07);
      hiss(b, FXSR, r, t, 0.03, 480, 0.8, a * 0.5, decay(5));
    };
    hit(0.002, 1); hit(0.088 + r() * 0.015, 0.22);
    return finish(b, FXSR);
  },
  tap(r) {    // a fingertip on a small wood block
    const b = new Float32Array(0.16 * FXSR), k = 0.985 + r() * 0.03;
    ring(b, FXSR, 0.001, 690 * k, 0.018, 1, 0.97, 0.0014); ring(b, FXSR, 0.001, 1390 * k, 0.008, 0.22, 1, 0.0014); ring(b, FXSR, 0.001, 345 * k, 0.014, 0.4, 1, 0.0014);
    return finish(b, FXSR);
  },
  // Two strokes of a hand brush.
  sweep(r) {
    const D = 0.95, b = new Float32Array(D * FXSR);
    for (const [t0, d, a, f] of [[0.01, 0.4, 1, 1500], [0.47, 0.42, 0.8, 1300]]) {
      hiss(b, FXSR, r, t0, d, f * 0.75, 0.9, 0.4 * a, swell(0.35), f * 1.35);
      for (let i = 0; i < 70; i++) { const x = r(); hiss(b, FXSR, r, t0 + x * (d - 0.02), 0.006 + r() * 0.012, f * (0.7 + r() * 1), 1.3, a * 0.55 * r() * Math.sin(Math.PI * Math.pow(x, 0.7)), swell(0.2)); }
    }
    lowpass(b, FXSR, 3400);
    return finish(b, FXSR);
  },
  shutter(r) {
    const b = new Float32Array(0.3 * FXSR);
    const click = (t, a, k) => {
      hiss(b, FXSR, r, t, 0.014, 1600 * k, 0.9, a * 0.9, decay(5));
      ring(b, FXSR, t, 1180 * k, 0.007, a * 0.5); ring(b, FXSR, t, 2150 * k, 0.005, a * 0.25); ring(b, FXSR, t, 430 * k, 0.012, a * 0.6);
    };
    click(0.004, 0.8, 1); hiss(b, FXSR, r, 0.02, 0.07, 1300, 1.4, 0.12, swell(0.5), 1900); click(0.098, 1, 0.9);
    return finish(b, FXSR);
  },
  swellAir(r) {   // the breath beneath "grow"
    const b = new Float32Array(1.9 * SR);
    hiss(b, SR, r, 0, 1.85, 500, 1.1, 0.8, swell(0.6), 1500);
    return finish(b, SR, 0.9, 0.1);
  },
};
const FX_RATE = { drip: SR, swellAir: SR };
// level, shortest repeat gap (s), number of variants, reverb send
const FX_MIX = {
  snip: [0.5, 0.05, 4, 0.1], snap: [0.55, 0.08, 3, 0.14], rustle: [0.3, 0.11, 4, 0.08], bend: [0.3, 0.24, 4, 0.08],
  wire: [0.3, 0.12, 3, 0.1], drip: [0.35, 0.06, 4, 0.3], place: [0.6, 0.1, 2, 0.14], tap: [0.3, 0.04, 2, 0.06],
  sweep: [0.3, 0.3, 2, 0.08], shutter: [0.36, 0.2, 1, 0.08],
};

/* ───────────────────────────── the class ───────────────────────────── */

export class Sound {
  /**
   * @param {object}  [o]
   * @param {BaseAudioContext} [o.context]  use this context (tests pass an OfflineAudioContext)
   * @param {number}  [o.seed]              repeatable music and birds
   * @param {boolean} [o.ignoreSilentSwitch] iPhone: keep playing when the ring/silent switch is off.
   *        Off by default: a silenced phone stays silent, and her own radio or podcast carries on.
   */
  constructor(o = {}) {
    const given = o && o.context;
    this._o = o || {};
    this._given = given || null;
    this._offline = !!(given && typeof given.startRendering === 'function');
    this._r = makeRng(num(this._o.seed, (Math.random() * 2 ** 32) >>> 0));
    this._ctx = null;
    this._on = { music: true, nature: true, fx: true };
    this._scene = 'garden';
    this._wind = 0.25;
    this._hidden = false;
    this._timer = 0;
    this._cache = new Map();
    this._jobs = [];
    this._bed = null;
    this._last = {};
    this._live = 0;
    this._pour = null;
  }

  /* ── lifecycle ── */

  unlock() {
    try {
      if (this._ctx && this._ctx.state === 'closed') this._reset();
      if (!this._ctx) {
        const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!this._given && !AC) return;
        if (this._o.ignoreSilentSwitch && typeof navigator !== 'undefined' && navigator.audioSession) {
          try { navigator.audioSession.type = 'playback'; } catch { /* older iOS */ }
        }
        let ctx = this._given;
        if (!ctx) { try { ctx = new AC({ latencyHint: 'balanced' }); } catch { ctx = new AC(); } }
        this._ctx = ctx;
        try { this._build(); } catch (e) { this._ctx = null; throw e; }
        if (!this._offline) {
          ctx.onstatechange = () => { if (ctx.state !== 'running' && !this._hidden) this._arm(); };
          // iOS only opens the output once something has actually been started inside the gesture.
          const s = ctx.createBufferSource();
          s.buffer = ctx.createBuffer(1, 1, 22050);
          s.connect(ctx.destination); s.start(0);
        }
      }
      this._hidden = false;
      this._wake();
    } catch { /* no sound is better than no game */ }
  }

  suspend() {
    this._hidden = true;
    this._stopTimer();
    const c = this._ctx;
    if (!c || this._offline) return;
    try {
      this._ramp(this._master.gain, 0, 0.02);
      this._endPour(0.05);
      setTimeout(() => { if (this._hidden) this._quiet(c.suspend()); }, 90);
    } catch { /* ignore */ }
  }

  resume() {
    this._hidden = false;
    if (this._ctx) this._wake();
  }

  _wake() {
    const c = this._ctx;
    if (!c) return;
    try {
      if (!this._offline && c.state !== 'running') {
        const p = c.resume();
        if (p && p.then) p.then(() => this._startTimer(), () => this._arm());
        this._arm();
      }
      this._ramp(this._master.gain, 1, 0.25);
      this._startTimer();
    } catch { /* ignore */ }
  }

  // After a phone call or a trip to another app iOS may insist on a fresh touch: wait for one.
  _arm() {
    if (this._armed || typeof document === 'undefined') return;
    this._armed = true;
    const go = () => {
      const c = this._ctx;
      if (c && c.state !== 'running' && !this._hidden) { try { this._quiet(c.resume()); } catch { /* ignore */ } if (c.state !== 'running') return; }
      this._armed = false;
      for (const e of ['touchend', 'pointerup', 'keydown']) document.removeEventListener(e, go, true);
      this._startTimer();
    };
    for (const e of ['touchend', 'pointerup', 'keydown']) document.addEventListener(e, go, true);
  }

  _quiet(p) { if (p && p.catch) p.catch(() => {}); }

  _reset() {
    this._stopTimer();
    this._ctx = null; this._cache.clear(); this._jobs = []; this._bed = null; this._pour = null; this._live = 0; this._last = {};
  }

  _build() {
    const c = this._ctx, g = (v) => { const n = c.createGain(); n.gain.value = v; return n; };
    this._master = g(this._offline ? 1 : 0);
    // gentle tilt away from harsh highs, then a limiter, then a soft ceiling that is never normally reached
    const rumble = c.createBiquadFilter(); rumble.type = 'highpass'; rumble.frequency.value = 105; rumble.Q.value = 0.5;
    const shelf = c.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 4800; shelf.gain.value = -8;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -13; lim.knee.value = 8; lim.ratio.value = 9; lim.attack.value = 0.004; lim.release.value = 0.22;
    const trim = g(0.5);      // undoes the compressor's built-in make-up gain
    const clip = c.createWaveShaper(), k = 1025, curve = new Float32Array(k);
    for (let i = 0; i < k; i++) {
      const x = (i / (k - 1)) * 2 - 1, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.6 ? a : 0.6 + 0.28 * Math.tanh((a - 0.6) / 0.28));
    }
    clip.curve = curve;
    this._master.connect(rumble); rumble.connect(shelf); shelf.connect(lim); lim.connect(trim); trim.connect(clip); clip.connect(c.destination);

    const verb = c.createConvolver();
    verb.normalize = false;
    verb.buffer = this._impulse(2);
    verb.connect(this._master);
    this._verb = verb;

    this._bus = {};
    for (const [name, send] of [['music', 0.42], ['nature', 0.14], ['fx', 0]]) {
      const b = g(this._on[name] ? 1 : 0), s = g(send);
      b.connect(this._master); b.connect(s); s.connect(verb);
      this._bus[name] = b;
    }
    this._fxSend = g(1); this._fxSend.connect(verb);

    const t = c.currentTime;
    this._music = { next: t + 1.6, queue: [], plan: [], lib: [], cycle: 0, shift: 0, mode: null, padEnd: 0, last: null };
    this._setBed(this._scene, 2.5);
    if (!this._offline) this._jobs.push(
      () => this._fx('tap', 0), () => this._fx('snip', 0), () => this._fx('rustle', 0), () => this._fx('snip', 1),
      () => this._loop('pour'), () => this._fx('bend', 0), () => this._fx('snap', 0), () => this._fx('snip', 2));
  }

  // A small wooden hall opening on a garden: soft onset, highs that die first.
  _impulse(T) {
    const c = this._ctx, sr = c.sampleRate, n = (T * sr) | 0, buf = c.createBuffer(2, n, sr), r = makeRng(4242);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let a = 0, b = 0, h = 0, e = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, fc = 500 + 3300 * Math.exp(-t * 2.4), k = 1 - Math.exp((-TAU * fc) / sr);
        a += k * (r() * 2 - 1 - a); b += k * (a - b); h += 0.012 * (b - h);
        const v = (b - h) * Math.exp((-6.9 * t) / T) * Math.min(1, t / 0.03) * Math.min(1, (T - t) * 8);
        d[i] = v; e += v * v;
      }
      const g = 0.9 / Math.sqrt(e);
      for (let i = 0; i < n; i++) d[i] *= g;
    }
    return buf;
  }

  /* ── toggles ── */

  setMusic(on) { this._toggle('music', on, 0.5); }
  setNature(on) { this._toggle('nature', on, 0.5); }
  setEffects(on) { this._toggle('fx', on, 0.06); }

  _toggle(name, on, tau) {
    on = !!on;
    const was = this._on[name];
    this._on[name] = on;
    if (!this._ctx || was === on) return;
    try {
      const t = this._ctx.currentTime;
      this._ramp(this._bus[name].gain, on ? 1 : 0, tau);
      if (name === 'fx') { this._ramp(this._fxSend.gain, on ? 1 : 0, tau); if (!on) this._endPour(0.1); }
      if (name === 'music') {
        const m = this._music;
        if (on) m.next = t + 0.8;
        else { m.queue = []; m.plan = []; if (m.pad) { m.pad(t); m.pad = null; } m.padEnd = 0; }
      }
      if (name === 'nature') { if (on) this._setBed(this._scene, 1.6); else this._dropBed(1.6); }
      if (!this._hidden) this._startTimer();
    } catch { /* ignore */ }
  }

  setScene(id) {
    if (!SCENES[id]) id = 'garden';
    if (id === this._scene) return;
    this._scene = id;
    if (!this._ctx) return;
    try {
      const m = this._music;            // the phrase in the air finishes; the next one is in the new key
      m.plan = []; m.shift = 0; m.mode = null; m.cycle = 0; m.padEnd = 0;
      if (this._on.nature) this._setBed(id, 3);
      this._startTimer();
    } catch { /* ignore */ }
  }

  setWind(v) {
    this._wind = clamp(num(+v, 0), 0, 1);
    const b = this._bed;
    if (!this._ctx || !b || Math.abs((b.wind ?? -1) - this._wind) < 0.015) return;
    b.wind = this._wind;
    try { for (const f of b.windy) f(this._wind, 0.9); } catch { /* ignore */ }
  }

  _ramp(p, v, tau) {
    const t = this._ctx.currentTime;
    try { if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(t); else { const x = p.value; p.cancelScheduledValues(t); p.setValueAtTime(x, t); } } catch { /* ignore */ }
    p.setTargetAtTime(v, t, Math.max(0.005, tau));
  }

  /* ── buffers ── */

  _buf(key, sr, make) {
    let b = this._cache.get(key);
    if (!b) {
      const d = make(this._r);
      b = this._ctx.createBuffer(1, d.length, sr);
      b.getChannelData(0).set(d);
      this._cache.set(key, b);
    }
    return b;
  }
  _loop(name) { return this._buf('loop:' + name, SR, LOOPS[name]); }
  _call(name, v) { return this._buf(`call:${name}:${v}`, SR, CALLS[name]); }
  _fx(name, v) { return this._buf(`fx:${name}:${v}`, FX_RATE[name] || FXSR, FX[name]); }
  _string(z) { return this._buf('str:' + z, SR, (r) => renderPluck(mtof(z), r)); }

  // source → (filter) → gain → pan → destinations. Everything unhooks itself when the source ends.
  _voice(buf, t, { gain = 1, rate = 1, pan = 0, lp = 0, to, send = 0, sendTo, loop = false, offset = 0 }) {
    const c = this._ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf; s.loop = loop; s.playbackRate.value = rate; g.gain.value = gain;
    const nodes = [s, g];
    let n = s;
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.3; n.connect(f); n = f; nodes.push(f); }
    n.connect(g); n = g;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); n.connect(p); n = p; nodes.push(p); }
    n.connect(to);
    if (send) { const w = c.createGain(); w.gain.value = send; n.connect(w); w.connect(sendTo || this._verb); nodes.push(w); }
    s.onended = () => { for (const x of nodes) { try { x.disconnect(); } catch { /* ignore */ } } this._live--; };
    this._live++;
    s.start(t, offset);
    return { s, g };
  }

  /* ── the one timer ── */

  _busy() { return this._on.music || this._on.nature || this._jobs.length > 0; }
  _startTimer() {
    if (this._offline || this._timer || this._hidden || !this._ctx || !this._busy()) return;
    this._timer = setInterval(() => this._tick(), TICK);
    this._tick();
  }
  _stopTimer() { if (this._timer) clearInterval(this._timer); this._timer = 0; }
  _tick() {
    try {
      if (!this._busy() || !this._ctx) { this._stopTimer(); return; }
      if (this._ctx.state !== 'running') return;
      const job = this._jobs.shift();
      if (job) job();
      this._pump(this._ctx.currentTime + LOOKAHEAD, !!job);
    } catch { /* keep going */ }
  }
  // Schedule everything due before time `until`. Tests call this once with the whole duration.
  _pump(until, light = false) {
    if (this._on.music) this._pumpMusic(until);
    if (this._on.nature && !light) this._pumpCalls(until);
  }

  /* ── nature ── */

  _dropBed(tau) {
    const b = this._bed;
    if (!b) return;
    this._bed = null;
    const t = this._ctx.currentTime, end = t + tau * 5;
    this._ramp(b.out.gain, 0, tau);
    for (const s of b.loops) { try { s.stop(end); } catch { /* ignore */ } }
    if (!this._offline) setTimeout(() => { try { b.out.disconnect(); } catch { /* ignore */ } }, tau * 5000 + 4000);
  }

  _setBed(id, tau) {
    this._dropBed(tau * 0.6);
    if (!this._on.nature) return;
    const c = this._ctx, sc = SCENES[id], t = c.currentTime, out = c.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime((sc.nature ?? 1), t, tau * 0.6);
    out.connect(this._bus.nature);
    const bed = { out, loops: [], windy: [], calls: [], wind: this._wind };
    this._bed = bed;
    const add = ([kind, level]) => {
      if (this._bed !== bed) return;
      this._layer(bed, kind, level);
    };
    // loops are heavy to render the first time: spread them over a few ticks
    for (const l of sc.bed) {
      if (this._offline || this._cache.has('loop:' + l[0])) add(l);
      else this._jobs.unshift(() => add(l));
    }
    bed.calls = sc.calls.map(([name, level, a, b], i) => ({ name, level, a, b, v: (this._r() * 3) | 0, next: t + 2 + i * 2.5 + this._r() * (b - a) * 0.6 }));
  }

  _layer(bed, kind, level) {
    const c = this._ctx, t = c.currentTime, buf = this._loop(kind);
    const f = c.createBiquadFilter(), g = c.createGain();
    f.type = 'lowpass'; f.Q.value = 0.2; f.frequency.value = 5000; g.gain.value = level;
    f.connect(g); g.connect(bed.out);
    const windy = kind === 'breeze' ? (w, tau) => {
      f.frequency.setTargetAtTime(700 + 1700 * w, c.currentTime, tau);
      g.gain.setTargetAtTime(level * (0.3 + 1.25 * w), c.currentTime, tau);
    } : kind === 'leaves' ? (w, tau) => {
      f.frequency.setTargetAtTime(2200 + 1800 * w, c.currentTime, tau);
      g.gain.setTargetAtTime(level * (0.1 + 1.3 * Math.pow(w, 1.2)), c.currentTime, tau);
    } : null;
    if (windy) { g.gain.value = 0; windy(this._wind, 0.6); bed.windy.push(windy); }
    // the same loop twice, at unrelated speeds, left and right: wide, and it never audibly repeats
    const two = kind !== 'hearth';
    for (const [rate, pan] of two ? [[0.94, -0.65], [1.05, 0.65]] : [[1, 0]]) {
      const v = this._voice(buf, t + 0.02, { rate, pan, gain: two ? 0.75 : 1, to: f, loop: true, offset: this._r() * buf.duration });
      bed.loops.push(v.s);
    }
  }

  _pumpCalls(until) {
    const b = this._bed;
    if (!b) return;
    const now = this._ctx.currentTime, r = this._r;
    for (const k of b.calls) {
      if (k.next < now) k.next = now + 0.3 + r() * 2;
      let guard = 0;
      while (k.next < until && guard++ < 400) {
        const t = k.next, struck = k.name === 'temple' || k.name === 'shishi';
        k.v = (k.v + 1 + ((r() * 2) | 0)) % (struck || k.name === 'furin' ? 1 : 4);
        this._callAt(b, k, t, k.level * (0.65 + 0.35 * r()), (r() - 0.5) * 1.3);
        if (k.name === 'furin') { let u = t; for (let i = 0; i < 1 + r() * 3; i++) { u += 0.15 + r() * 0.8; this._callAt(b, k, u, k.level * (0.3 + 0.4 * r()), 0.4); } }
        // birds answer themselves once or twice, then leave a proper silence
        if (r() < 0.35 && ['thrush', 'tit', 'uguisu', 'cricket'].includes(k.name)) k.next = t + 3.5 + r() * 2.5;
        else k.next = t + k.a + r() * (k.b - k.a);
        if (!this._offline) break;       // at most one render per kind per tick
      }
    }
  }
  _callAt(b, k, t, gain, pan) {
    const r = this._r;
    let rate = 0.96 + r() * 0.08;
    if (k.name === 'furin') { const s = SCENES[this._scene], deg = [0, 1, 3, 4][(r() * 4) | 0]; rate = mtof(s.root + MODES[s.mode][deg] + (s.root < 62 ? 24 : 12)) / 1180; while (rate > 1.25) rate /= 2; }
    if (k.name === 'temple') { const s = SCENES[this._scene]; rate = mtof(s.root - 12) / 172; while (rate > 1.2) rate /= 2; while (rate < 0.7) rate *= 1.5; }
    this._voice(this._call(k.name, k.v), t, { gain: gain * (CALL_GAIN[k.name] ?? 0.1), rate, pan, to: b.out, send: 0.3 * gain * (CALL_GAIN[k.name] ?? 0.1) });
  }

  /* ── music ── */

  _pick(a) { return a[(this._r() * a.length) | 0]; }

  // A motif is [[degree, beats], …]: a small tune with a shape, coming to rest at the end.
  _motif(mode) {
    const r = this._r, beats = this._pick(RHYTHMS), n = beats.length, rest = REST[mode];
    const shape = this._pick([[1, -1], [-1, 1], [1, 1], [-1, -1], [1, -1]]);
    let d = this._pick([0, 2, 3, 3, 5]);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push([d, beats[i]]);
      const dir = shape[i < n / 2 ? 0 : 1] * (r() < 0.8 ? 1 : -1);
      d = clamp(d + dir * (r() < 0.72 ? 1 : 2), -2, 7);
    }
    out[n - 1][0] = this._settle(out[n - 1][0], rest);
    if (n > 2 && out[n - 1][0] === out[n - 2][0]) out[n - 2][0] += shape[1] >= 0 ? -1 : 1;
    return out;
  }
  _settle(d, rest) {
    let best = d, e = 99;
    for (let k = d - 3; k <= d + 3; k++) if (rest.includes(((k % 5) + 5) % 5) && Math.abs(k - d) < e) { e = Math.abs(k - d); best = k; }
    return best;
  }
  _vary(m, mode, how) {
    const r = this._r;
    let o = m.map((x) => x.slice());
    if (how === 0) return o;
    const k = r();
    if (k < 0.3) { const s = this._pick([-1, 1, 2, -2]); o = o.map(([d, b]) => [clamp(d + s, -3, 8), b]); }               // answered from another step
    else if (k < 0.5 && o.length > 3) o.splice(1 + ((r() * (o.length - 2)) | 0), 1);                                      // said more simply
    else if (k < 0.75) { const i = (r() * (o.length - 1)) | 0; if (o[i][1] >= 1) { const [d, b] = o[i]; o.splice(i, 1, [d, b / 2], [d + this._pick([-1, 1]), b / 2]); } }  // decorated
    else for (let i = (o.length / 2) | 0; i < o.length - 1; i++) o[i][0] = clamp(2 * o[(o.length / 2) | 0][0] - o[i][0], -3, 8);   // second half mirrored
    const e = o.length - 1;
    o[e][0] = this._settle(o[e][0] + this._pick([-1, 0, 1]), REST[mode]);
    return o;
  }

  _newPlan(sc) {
    const m = this._music, r = this._r;
    m.cycle++;
    // every third round the music drifts to a neighbouring key, then comes home
    if (m.cycle % 3 === 0) { const [s, mode] = this._pick(sc.alt); m.shift = s; m.mode = mode; } else { m.shift = 0; m.mode = null; }
    const mode = m.mode || sc.mode;
    if (!m.lib.length) m.lib.push(this._motif(mode));
    const A = m.lib[0], B = m.lib.length > 1 && r() < 0.35 ? m.lib[1 + ((r() * (m.lib.length - 1)) | 0)] : this._motif(mode);
    if (!m.lib.includes(B)) m.lib.push(B);
    if (m.lib.length > 4) m.lib.splice(1, 1);
    if (m.cycle % 4 === 3) m.lib.reverse();       // the old theme steps back, a newer one leads
    const F = () => (r() < sc.flute ? ['flute', r() < 0.5 ? A : B] : ['arp']);
    if (this._scene === 'sakura' && mode === 'inn' && (m.cycle === 1 || r() < 0.4)) {
      return [['tune', SAKURA[0]], ['rest', 1], ['tune', SAKURA[1]], ['rest', 3], ['tune', SAKURA[2]], ['rest', 2], ['tune', SAKURA[3]], ['rest', 7], F(), ['rest', 5]];
    }
    const forms = [
      [['say', A, 0], ['say', A, 1], ['rest', 3], ['say', B, 0], ['say', A, 1], ['rest', 5], F(), ['rest', 4]],
      [['arp'], ['say', A, 0], ['rest', 1], ['say', B, 0], ['say', A, 1], ['rest', 6]],
      [F(), ['rest', 1], ['say', A, 0], ['say', B, 1], ['rest', 6], ['say', A, 1], ['rest', 4]],
      [['say', B, 0], ['say', B, 1], ['rest', 3], ['say', A, 0], ['rest', 2], F(), ['rest', 7]],
    ];
    let i = (r() * 4) | 0;
    if (i === m.form) i = (i + 1) % 4;
    m.form = i;
    return forms[i];
  }

  _compose() {
    const m = this._music, sc = SCENES[this._scene], r = this._r;
    if (!m.plan.length) m.plan = this._newPlan(sc);
    const [kind, motif, how] = m.plan.shift();
    const beat = (60 / sc.bpm) * (0.97 + r() * 0.06), mode = m.mode || sc.mode, steps = MODES[mode], root = sc.root + m.shift;
    const note = (d) => root + steps[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5);
    const q = m.queue;
    let t = m.next;
    if (kind === 'rest') { m.next = t + motif * beat * sc.space; return; }

    if (t > m.padEnd - 2) {                                        // a warm chord breathes in underneath
      const len = (13 + r() * 7);
      const top = this._pick(mode === 'maj' ? [4, 7, 9, 2] : mode === 'yo' ? [5, 9, 2] : mode === 'min' ? [3, 10] : mode === 'inn' ? [3, 8] : [5, 10]);
      let low = root - 12; while (low < 52) low += 12;
      q.push({ t: Math.max(this._ctx.currentTime + 0.05, t - 0.8), pad: [low, low + 7, low + 12 + top], len, g: 0.019 * sc.pad });
      m.padEnd = t + len;
    }

    if (kind === 'flute') {
      // a slow line of its own, mostly by step, that opens like the current tune and falls to rest
      const n = 2 + ((r() * 3) | 0), notes = [];
      let u = t + 0.3, d = this._settle(motif[0][0], [1, 2, 3, 4]);
      while (note(d) > 79) d -= 5;
      while (note(d) < 67) d += 5;
      for (let i = 0; i < n; i++) {
        const last = i === n - 1, len = (last ? 3.4 + r() : this._pick([1, 1.5, 2, 2.5])) * beat;
        notes.push([note(d), u - t, len]); u += len;
        const nx = d + (r() < (i ? 0.7 : 0.4) ? -1 : 1) * (r() < 0.75 ? 1 : 2);
        d = i === n - 2 ? this._settle(nx, REST[mode]) : nx;
        if (note(d) === notes[i][0]) d -= REST[mode].includes((((d - 1) % 5) + 5) % 5) || !last ? 1 : 2;
      }
      q.push({ t, flute: notes });
      if (r() < 0.6) q.push({ t: t + 0.3 + notes[0][2] * 0.5, bass: this._bassFor(root, notes[0][0]), g: 0.2 });
      m.next = u + (1.5 + r() * 1.5) * beat * sc.space;
      return;
    }
    if (kind === 'arp') {                                          // an unhurried roll up the strings
      const up = r() < 0.7, start = this._pick([-5, -3, -2]), n = 5 + ((r() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const d = up ? start + i * (i > 3 ? 1 : 1 + (r() < 0.4 ? 1 : 0)) : 5 - i;
        q.push({ t, pluck: note(d), g: (0.2 + 0.1 * Math.sin((Math.PI * i) / n)) * 0.95, pan: -0.3 + (0.6 * i) / n });
        t += beat * (0.24 + 0.2 * Math.pow(i / n, 2) + r() * 0.02);
      }
      m.next = t + (2.5 + r() * 2) * beat * sc.space;
      return;
    }

    const tune = kind === 'tune', seq = tune ? motif : this._vary(motif, mode, how), n = seq.length;
    const lead = note(seq[0][0]);
    q.push({ t: t - 0.012, bass: this._bassFor(root, lead), g: 0.26 });
    let total = 0; for (const s of seq) total += s[1];
    let at = 0;
    for (let i = 0; i < n; i++) {
      const [d, b] = seq[i], x = at / total, midi = note(d);
      const g = (0.24 + 0.09 * Math.sin(Math.PI * Math.min(1, x * 1.15 + 0.15))) * (0.92 + r() * 0.14);
      const last = i === n - 1;
      if (!tune && !last && b >= 1 && r() < 0.1) q.push({ t: t - 0.09, pluck: note(d + 1), g: g * 0.5, mel: 1 });   // grace note
      q.push({ t: t + (r() - 0.5) * 0.024, pluck: midi, g, mel: 1, sway: last && r() < 0.4 });
      if (last && r() < 0.5) q.push({ t: t + 0.03 + beat * this._pick([0, 1]), pluck: note(d - (r() < 0.5 ? 5 : 3)), g: g * 0.55, pan: -0.25 });
      else if (!last && b >= 1.5 && r() < 0.35) q.push({ t: t + beat, bass: this._bassFor(root, midi) + 12, g: 0.13 });
      const breath = 1 - 0.05 * Math.sin(Math.PI * x) + (x > 0.6 ? 0.18 * (x - 0.6) : 0);                              // leans forward, then slows
      t += b * beat * breath; at += b;
    }
    m.next = t + (0.6 + r() * 1.4) * beat * sc.space;
  }
  // Root or fifth beneath the melody, whichever sits more sweetly.
  _bassFor(root, midi) {
    let b = root - 12; while (b > 61) b -= 12; while (b < 50) b += 12;
    const clash = (x) => { const i = (((midi - x) % 12) + 12) % 12; return i === 1 || i === 11 || i === 6 || i === 2 ? 1 : 0; };
    const fifth = b + 7 > 62 ? b - 5 : b + 7;
    return clash(b) || (!clash(fifth) && this._r() < 0.3) ? fifth : b;
  }

  _pumpMusic(until) {
    const m = this._music, now = this._ctx.currentTime;
    if (m.next < now - 1) m.next = now + 0.5;
    let guard = 0;
    while (m.next < until && guard++ < 2000) this._compose();
    m.queue.sort((a, b) => a.t - b.t);
    while (m.queue.length && m.queue[0].t < until) {
      const e = m.queue.shift();
      if (e.t < now - 0.3) continue;                                // woke up late: let it go
      const t = Math.max(e.t, now + 0.01);
      if (e.flute) this._flute(e.flute, t); else if (e.pad) this._pad(e.pad, t, e.len, e.g); else this._pluck(e, t);
    }
  }

  _pluck(e, t) {
    const sc = SCENES[this._scene], midi = e.pluck ?? e.bass, z = Math.round(midi / 3) * 3;
    const f = mtof(midi), rate = Math.pow(2, (midi - z) / 12);
    // higher strings are shorter and brighter; hold every note to a similar loudness
    const v = this._voice(this._string(z), t, {
      gain: e.g * clamp(Math.pow(330 / f, 0.18), 0.75, 1.15) * sc.music, rate, pan: e.pan ?? clamp((midi - 67) / 40, -0.3, 0.3),
      lp: sc.bright * (0.75 + e.g * 1.6), to: this._bus.music,
    });
    const p = v.s.playbackRate;
    p.setValueAtTime(rate * 1.005, t); p.setTargetAtTime(rate, t, 0.05);        // a plucked string starts a hair sharp
    if (e.sway) for (let i = 0; i < 4; i++) p.setTargetAtTime(rate * (i % 2 ? 1 : 1.007), t + 0.45 + i * 0.17, 0.06);  // left hand presses the string
    const m = this._music;
    if (e.mel) {                                                                    // neighbours don't smear into each other
      const l = m.last;
      if (l && Math.abs(l.midi - midi) <= 2) l.g.gain.setTargetAtTime(0, t, l.midi === midi ? 0.06 : 0.28);
      m.last = { g: v.g, midi };
    }
  }

  _wave(name, partials) {
    const k = 'wave:' + name;
    let w = this._cache.get(k);
    if (!w) {
      const im = new Float32Array(partials.length + 1); partials.forEach((a, i) => { im[i + 1] = a; });
      w = this._ctx.createPeriodicWave(new Float32Array(im.length), im, { disableNormalization: true });
      this._cache.set(k, w);
    }
    return w;
  }

  // Shakuhachi-like: one breath through several notes, pitch scooped from below, vibrato that arrives late.
  _flute(notes, t0) {
    const c = this._ctx, r = this._r, [, s0, d0] = notes[0], lastN = notes[notes.length - 1];
    const start = t0 + s0, end = t0 + lastN[1] + lastN[2], stop = end + 1;
    const o = c.createOscillator(), vib = c.createOscillator(), vg = c.createGain(), env = c.createGain(), lp = c.createBiquadFilter();
    const air = c.createBufferSource(), ab = c.createBiquadFilter(), ag = c.createGain(), out = c.createGain();
    o.setPeriodicWave(this._wave('flute', [1, 0.22, 0.16, 0.04, 0.03]));
    lp.type = 'lowpass'; lp.frequency.value = 2200; lp.Q.value = 0.3;
    vib.frequency.value = 4.3 + r() * 0.6; vg.gain.value = 0;
    air.buffer = this._buf('noise', SR, (q) => { const b = new Float32Array(2.3 * SR); for (let i = 0; i < b.length; i++) b[i] = q() * 2 - 1; return b; });
    air.loop = true; ab.type = 'bandpass'; ab.Q.value = 2.2; ag.gain.value = 0; env.gain.value = 0;
    out.gain.value = 0.08 * clamp(Math.pow(500 / mtof(notes[0][0]), 0.35), 0.75, 1.1);
    vib.connect(vg); vg.connect(o.detune); o.connect(env); env.connect(lp); lp.connect(out);
    air.connect(ab); ab.connect(ag); ag.connect(out); out.connect(this._bus.music);
    const f0 = mtof(notes[0][0]);
    o.frequency.setValueAtTime(f0 * 0.965, start - 0.02);
    ab.frequency.setValueAtTime(f0 * 1.6, start - 0.02);
    ag.gain.setTargetAtTime(0.42, start, 0.07);                          // the breath is heard just before the note
    ag.gain.setTargetAtTime(0.13, start + 0.3, 0.25);
    notes.forEach(([midi, s, d], i) => {
      const t = t0 + s, f = mtof(midi), peak = 0.85 + 0.15 * Math.sin((Math.PI * (i + 0.7)) / notes.length);
      o.frequency.setTargetAtTime(f, t + (i ? 0 : 0.03), i ? 0.045 : 0.09);
      ab.frequency.setTargetAtTime(f * 1.6, t, 0.05);
      env.gain.setTargetAtTime(i ? peak * 0.72 : 0.0, t - 0.01, 0.03);     // a small dip articulates each new note
      env.gain.setTargetAtTime(peak, t + 0.05, i ? 0.11 : 0.2);
      env.gain.setTargetAtTime(peak * 0.62, t + d * 0.55, d * 0.4);
      vg.gain.setTargetAtTime(2, t, 0.05);
      if (d > 1.1) vg.gain.setTargetAtTime(20 + r() * 9, t + 0.55, 0.45);
    });
    env.gain.setTargetAtTime(0, end - 0.35, 0.22); ag.gain.setTargetAtTime(0, end - 0.3, 0.25);
    o.frequency.setTargetAtTime(mtof(lastN[0]) * 0.985, end - 0.3, 0.3);
    for (const n of [o, vib, air]) { n.start(Math.max(0, start - 0.02)); n.stop(stop); }
    o.onended = () => { for (const n of [o, vib, vg, env, lp, air, ab, ag, out]) { try { n.disconnect(); } catch { /* ignore */ } } };
  }

  // Three soft voices, each slightly chorused, that open and close like a slow breath.
  _pad(midis, t, len, g) {
    const c = this._ctx, out = c.createGain(), lp = c.createBiquadFilter(), oscs = [], half = c.createGain();
    half.gain.value = 0.45; half.connect(lp);                          // the shadow voice is quieter: a shimmer, not a throb
    lp.type = 'lowpass'; lp.Q.value = 0.2;
    lp.frequency.setValueAtTime(420, t); lp.frequency.linearRampToValueAtTime(1000, t + len * 0.45); lp.frequency.linearRampToValueAtTime(420, t + len);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(g, t + len * 0.38); out.gain.linearRampToValueAtTime(g * 0.8, t + len * 0.6); out.gain.linearRampToValueAtTime(0, t + len + 2);
    lp.connect(out); out.connect(this._bus.music);
    midis.forEach((m, i) => {
      for (const cents of i === 2 ? [0] : [0, 5]) {
        const o = c.createOscillator();
        o.setPeriodicWave(this._wave('pad', [0.8, 0.5, 0.3, 0.16, 0.08, 0.05]));
        o.frequency.value = mtof(m); o.detune.value = cents;
        o.connect(cents ? half : lp); o.start(t); o.stop(t + len + 2.1); oscs.push(o);
      }
    });
    const drop = () => { for (const n of [...oscs, half, lp, out]) { try { n.disconnect(); } catch { /* ignore */ } } };
    oscs[0].onended = drop;
    this._music.pad = (now) => { for (const o of oscs) { try { o.stop(Math.max(now, t) + 3); } catch { /* ignore */ } } };
  }

  /* ── effects ── */

  /**
   * snip snap rustle bend wire pour pourStop drip place tap chime grow sweep undo shutter
   * opts: amount 0..1 (size/force), gain (×), pan −1..1
   */
  play(name, opts) {
    try {
      const c = this._ctx;
      if (name === 'pourStop') { this._endPour(0.16, true); return; }
      if (!c || !this._on.fx || this._hidden || (!this._offline && c.state !== 'running')) return;
      const o = opts || {}, t = c.currentTime + 0.004, amt = clamp(num(o.amount, 0.5), 0, 1), gain = clamp(num(o.gain, 1), 0, 2), pan = num(o.pan, 0);
      if (name === 'pour') return void this._startPour(t, gain, pan);
      if (name === 'chime') return void this._phrase(t, gain, 'chime');
      if (name === 'grow') return void this._phrase(t, gain, 'grow');
      if (name === 'undo') return void this._phrase(t, gain, 'undo');
      const mix = Object.prototype.hasOwnProperty.call(FX_MIX, name) && FX_MIX[name];
      if (!mix) return;
      const [level, gap, variants, send] = mix, l = this._last[name];
      if (l && t - l.t < gap) return;
      if (this._live > 40) return;
      const r = this._r, v = l ? (l.v + 1 + ((r() * Math.max(0, variants - 1)) | 0)) % variants : 0;
      this._last[name] = { t, v };
      let rate = 0.97 + r() * 0.06, g = level * gain * (0.92 + r() * 0.16);
      if (o.amount != null) {
        if (name === 'bend') { rate *= 0.86 + 0.3 * amt; g *= 0.45 + 0.75 * amt; }
        else if (name === 'snip' || name === 'snap' || name === 'place') { rate *= 1.12 - 0.24 * amt; g *= 0.75 + 0.45 * amt; }
        else g *= 0.6 + 0.7 * amt;
      }
      if (name === 'drip') rate *= Math.pow(2, this._pick([0, 2, 4, 7]) / 12) * 0.95;
      this._voice(this._fx(name, v), t, { gain: g, rate, pan, to: this._bus.fx, send: send * g, sendTo: this._fxSend });
    } catch { /* ignore */ }
  }

  _startPour(t, gain, pan) {
    const end = () => this._endPour(0.16, true);
    if (this._pour) {                                                   // called again while pouring: carry on
      if (!this._offline) { clearTimeout(this._pour.dog); this._pour.dog = setTimeout(end, 20000); }
      return;
    }
    const buf = this._loop('pour'), v = this._voice(buf, t, { gain: 0, pan, to: this._bus.fx, send: 0.05, sendTo: this._fxSend, loop: true, offset: this._r() * buf.duration });
    v.g.gain.setTargetAtTime(0.62 * gain, t, 0.14);
    // safety: a lost pointer-up can never leave the tap running
    this._pour = { v, pan, dog: this._offline ? 0 : setTimeout(end, 20000) };
  }
  _endPour(tau, drips = false) {
    const p = this._pour, c = this._ctx;
    if (!p || !c) return;
    this._pour = null;
    clearTimeout(p.dog);
    try {
      const t = c.currentTime;
      this._ramp(p.v.g.gain, 0, tau);
      p.v.s.stop(t + tau * 7);
      if (drips && this._on.fx) for (let i = 0, u = t + tau * 2.5; i < 4; i++, u += 0.16 + 0.13 * i + this._r() * 0.12) {
        const g = 0.2 - i * 0.035;
        this._voice(this._fx('drip', i % 4), u, { gain: g, rate: 0.9 + this._r() * 0.35, pan: p.pan, to: this._bus.fx, send: g * 0.3, sendTo: this._fxSend });
      }
    } catch { /* ignore */ }
  }

  // Little tuned phrases, always in the key the music is in.
  _phrase(t, gain, kind) {
    const l = this._last[kind];
    if (l && t - l.t < 0.25) return;
    this._last[kind] = { t };
    const sc = SCENES[this._scene], m = this._music, mode = MODES[m.mode || sc.mode], r = this._r;
    let root = sc.root + m.shift; while (root > 67) root -= 12; while (root < 57) root += 12;
    const note = (d) => root + mode[((d % 5) + 5) % 5] + 12 * Math.floor(d / 5);
    const str = (midi, at, g, pan = 0, lp = 3000) => { const z = Math.round(midi / 3) * 3; this._voice(this._string(z), at, { gain: g * gain, rate: Math.pow(2, (midi - z) / 12), pan, lp, to: this._bus.fx, send: g * gain * 0.35, sendTo: this._fxSend }); };
    const bell = (midi, at, g, pan = 0) => { const b = this._buf('bell', SR, (q) => renderBell('soft', q)); this._voice(b, at, { gain: g * gain, rate: mtof(midi) / 523.25, pan, to: this._bus.fx, send: g * gain * 0.4, sendTo: this._fxSend }); };
    if (kind === 'undo') { str(note(3), t, 0.22, 0.1, 2000); str(note(0), t + 0.13, 0.24, -0.1, 1800); return; }
    if (kind === 'chime') {
      [0, 2, 3, 5, 7, 8].forEach((d, i) => { const at = t + i * 0.125 + i * i * 0.007; str(note(d), at, 0.26, -0.3 + i * 0.12); if (i > 2) bell(note(d), at + 0.01, 0.07, 0.3 - i * 0.1); });
      const e = t + 1.15;
      str(note(0) - 12, e, 0.24); str(note(3), e + 0.02, 0.2, -0.2); bell(note(5), e + 0.03, 0.17); bell(note(7), e + 0.1, 0.09, 0.25);
      return;
    }
    // grow: soft bells opening upward over a breath of air
    this._voice(this._fx('swellAir', 0), t, { gain: 0.05 * gain, to: this._bus.fx, send: 0.02, sendTo: this._fxSend });
    for (let i = 0; i < 8; i++) bell(note(i - 1 + (i > 5 ? 1 : 0)), t + 0.05 + i * 0.15 + r() * 0.03, 0.05 + 0.055 * Math.sin((Math.PI * (i + 1)) / 9), (i % 2 ? 1 : -1) * 0.3);
  }
}

const CALL_GAIN = {
  uguisu: 0.16, thrush: 0.15, tit: 0.12, warble: 0.14, dove: 0.17, owl: 0.18, cricket: 0.065, frog: 0.12,
  drop: 0.13, shishi: 0.2, clack: 0.15, snowfall: 0.13, temple: 0.17, furin: 0.075,
};

export const SOUND_SCENES = Object.keys(SCENES);
export default Sound;
