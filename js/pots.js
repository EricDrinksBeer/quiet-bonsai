// Bonsai pots, glazes, painted patterns, soil tops and display stands. 1 unit = 10 cm.
import {
  THREE, TAU, addSnow, bakeAO, box, canvas, circle, clamp, displace, disposeObject, fbm, foliageMaterial, geo, lerp, loft, merge, mesh, mixc, mulc, ngon,
  noise, normalFromHeight, outline, paint, pnoise, profile, propMaterial, recomputeNormals, rectPath, rgb, ridge, rng, smooth, solid, texFrom, tube, xf,
} from './geo.js';
export { disposeObject };

export const POT_SHAPES = [
  { id: 'oval', name: 'Oval', note: 'Soft and calm. Lovely with maples, elms and flowering trees.' },
  { id: 'rectangle', name: 'Rectangle', note: 'Strong and classic. Best for pines, junipers and thick trunks.' },
  { id: 'round', name: 'Round', note: 'Gentle all the way around. Good for slender, graceful trees.' },
  { id: 'drum', name: 'Drum', note: 'Little studs like a temple drum. Suits a bold, rugged tree.' },
  { id: 'mokko', name: 'Lotus', note: 'Four soft petals. Pretty under flowering and fruiting trees.' },
  { id: 'hexagon', name: 'Six-sided', note: 'Neat and dignified. Nice for an upright tree with character.' },
  { id: 'tall', name: 'Tall pot', note: 'Made for cascades, so branches can tumble down the side.' },
  { id: 'tray', name: 'Shallow tray', note: 'Wide and low. Perfect for a little forest or a landscape.' },
  { id: 'slab', name: 'Stone slab', note: 'Rough and natural, as if your tree grew on a mountain ledge.' },
  { id: 'bowl', name: 'Bowl', note: 'Simple and cosy. Charming with small trees and wild grasses.' },
];

// kind clay = unglazed; brk = colour where the glaze thins on edges; pool = colour where it gathers; ink = decoration style
export const GLAZES = [
  { id: 'terracotta', name: 'Terracotta', hex: '#b0623f', kind: 'clay', brk: '#c98560', pool: '#8a4527', clay: '#a85c3b', ink: 'carve', rough: 0.86 },
  { id: 'brown', name: 'Dark brown clay', hex: '#5f3d30', kind: 'clay', brk: '#80594a', pool: '#3f261e', clay: '#583829', ink: 'carve', rough: 0.62 },
  { id: 'stone', name: 'Grey stoneware', hex: '#85817a', kind: 'clay', brk: '#a39d92', pool: '#5d5a56', clay: '#76716a', ink: 'carve', rough: 0.8, speck: 0.9 },
  { id: 'celadon', name: 'Celadon green', hex: '#93b7a0', brk: '#d3dccb', pool: '#5b8c77', clay: '#8d6a53', ink: 'carve', rough: 0.3, coatRough: 0.1, streak: 0.35 },
  { id: 'cobalt', name: 'Cobalt blue', hex: '#1f4390', brk: '#6d6a78', pool: '#0d1d52', clay: '#7a5442', ink: 'gold', rough: 0.3, coatRough: 0.07, streak: 1, speck: 0.35 },
  { id: 'oxblood', name: 'Oxblood red', hex: '#7e1d1b', brk: '#b98a6d', pool: '#3d0b0f', clay: '#7d6353', ink: 'gold', rough: 0.28, coatRough: 0.06, streak: 0.55, speck: 0.3 },
  { id: 'cream', name: 'Warm cream', hex: '#e3d6b8', brk: '#c39b6c', pool: '#c9b88f', clay: '#8f6248', ink: 'blue', rough: 0.42, coatRough: 0.2, coat: 0.7, speck: 0.9 },
  { id: 'moss', name: 'Moss green', hex: '#5c6b34', brk: '#a07a45', pool: '#31401d', clay: '#6d4a38', ink: 'gold', rough: 0.38, coatRough: 0.16, streak: 0.8, speck: 0.6 },
  { id: 'black', name: 'Glossy black', hex: '#1d1b1c', brk: '#7a4124', pool: '#0b0a0c', clay: '#614638', ink: 'gold', rough: 0.25, coatRough: 0.05, streak: 0.15, speck: 0.15 },
  { id: 'sky', name: 'Sky blue', hex: '#93b6cd', brk: '#d9d6c8', pool: '#5c87a8', clay: '#85604b', ink: 'blue', rough: 0.36, coatRough: 0.13, streak: 0.7, speck: 0.3 },
  { id: 'turquoise', name: 'Turquoise', hex: '#2f9391', brk: '#93b6a0', pool: '#12605f', clay: '#7d5644', ink: 'gold', rough: 0.3, coatRough: 0.08, streak: 0.9, speck: 0.3 },
  { id: 'crackle', name: 'White crackle', hex: '#ebe7dc', brk: '#cdbda2', pool: '#cfcfc0', clay: '#7a5a49', ink: 'blue', rough: 0.3, coatRough: 0.08, crackle: true },
  { id: 'mustard', name: 'Mustard yellow', hex: '#c08e2c', brk: '#87501f', pool: '#94611a', clay: '#74503b', ink: 'blue', rough: 0.36, coatRough: 0.14, streak: 0.8, speck: 0.7 },
  { id: 'plum', name: 'Plum purple', hex: '#5c3355', brk: '#a58793', pool: '#331731', clay: '#77584a', ink: 'gold', rough: 0.3, coatRough: 0.08, streak: 1, speck: 0.3 },
  { id: 'blush', name: 'Blush pink', hex: '#dba79d', brk: '#efdccb', pool: '#bd7b74', clay: '#8d6552', ink: 'blue', rough: 0.4, coatRough: 0.18, coat: 0.8, streak: 0.5, speck: 0.4 },
  { id: 'drip', name: 'Two-tone drip', hex: '#59382a', brk: '#8a5a3a', pool: '#2f1b13', clay: '#7a5543', ink: 'gold', rough: 0.3, coatRough: 0.07, streak: 0.5, speck: 0.3, drip: '#b9cdd0' },
];

export const PATTERNS = [
  { id: 'none', name: 'Plain' }, { id: 'band', name: 'Lotus petals' }, { id: 'wave', name: 'Waves' }, { id: 'blossom', name: 'Cherry blossoms' },
  { id: 'bamboo', name: 'Bamboo' }, { id: 'crane', name: 'Flying cranes' }, { id: 'key', name: 'Temple border' },
];
export const SOILS = [
  { id: 'moss', name: 'Soft green moss' }, { id: 'patches', name: 'Moss and soil' }, { id: 'akadama', name: 'Bonsai soil' }, { id: 'gravel', name: 'White pebbles' },
  { id: 'blacksand', name: 'Black sand' }, { id: 'raked', name: 'Raked sand' }, { id: 'grass', name: 'Tiny grass' }, { id: 'leaves', name: 'Autumn leaves' },
];
export const STANDS = [
  { id: 'none', name: 'No stand' }, { id: 'table', name: 'Dark wood table' }, { id: 'slab', name: 'Low wood board' }, { id: 'bamboo', name: 'Bamboo mat' },
  { id: 'rootwood', name: 'Natural wood slab' }, { id: 'stone', name: 'Stone block' }, { id: 'round', name: 'Round stand' }, { id: 'lacquer', name: 'Red lacquer table' },
];

const byId = (list, id) => list.find((x) => x.id === id) || list[0];
const uniform = (path, us) => { // sample a path at arc fractions
  const d = outline(path, 1440, 0), n = 1440, pts = us.map((u) => { const g = (((u % 1) + 1) % 1) * n, i = Math.floor(g), f = g - i, a = d.pts[i], b = d.pts[i + 1]; return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]; });
  return { pts, u: us, len: d.len, dense: d };
};

/** A skirt following an outline whose lower edge dips to y=0 at each foot and rises to `lift` between them (scalloped transitions). */
function apron(path, hx, hz, { top, lift, feet, half, trans, off, th = 0.1, J = 3, fine = 9 }) {
  const len = outline((t) => { const p = path(t); return [p[0] * hx, p[1] * hz]; }, 32, 0).len, H = half / len, T = trans / len, us = new Set();
  const n0 = 44; for (let i = 0; i < n0; i++) us.add(i / n0);
  for (const f of feet) for (const s of [-1, 1]) for (let k = 0; k <= fine * 2; k++) { const q = k / (fine * 2), e = 0.5 * (1 - Math.cos(Math.PI * ((q * 2) % 1 || (q > 0 ? 1 : 0)))) * 0.5 + (q > 0.5 ? 0.5 : 0); us.add((((f + s * (H + T * e)) % 1) + 1) % 1); }
  const L = [...us].sort((a, b) => a - b).filter((v, i, a) => !i || v - a[i - 1] > 2e-4); if (1 - L[L.length - 1] < 2e-4) L.pop(); L.push(1);
  const ol = uniform(path, L);
  const cut = (u) => { let d = 9; for (const f of feet) { let q = Math.abs(u - f); q = Math.min(q, 1 - q); d = Math.min(d, q); } const s = clamp((d - H) / T); if (s <= 0) return 0; return s < 0.5 ? 0.6 * Math.sqrt(1 - (1 - 2 * s) ** 2) : 0.6 + 0.4 * Math.sqrt(Math.max(0, 1 - (2 - 2 * s) ** 2)); };
  const prof = []; const b = Math.min(0.018, th * 0.25);
  for (let j = 0; j <= J; j++) prof.push({ t: 1 - j / J, i: 0, k: j === J ? 1 : 0 });
  prof.push({ t: 0, i: b, k: 0, dn: 1 }); prof.push({ t: 0, i: th - b, k: 0, dn: 1 });
  for (let j = 0; j <= J; j++) prof.push({ t: j / J, i: th, k: j === 0 ? 1 : 0 });
  const P = prof.map((p) => ({ o: 0, y: 0, s: 1, p }));
  // profile must run up the outside, so reverse (we listed top->bottom outside, then up inside)
  P.reverse();
  const g = loft(ol, P, 1, 1, { warp: (x, y, z, i, j, q, u) => { const yb = cut(u) * lift, r = q.p; const yy = lerp(yb, top, r.t) + (r.k ? b : 0), o = off(clamp(yy / top)) - r.i; return [x * (hx + o), Math.min(yy, top), z * (hz + o)]; } });
  return g; }
const footAt = (path, hx, hz, dirs) => { const d = outline((t) => { const p = path(t); return [p[0] * hx, p[1] * hz]; }, 720, 0); return dirs.map(([x, z]) => { let b = 0, bv = -1e9; d.pts.forEach((p, i) => { const l = Math.hypot(...p), v = (p[0] * x + p[1] * z) / l / Math.hypot(x, z); if (v > bv) { bv = v; b = i; } }); return d.u[b]; }); };

// ---------- pot shape definitions ----------
const norm = (path) => { let mx = 0, mz = 0; for (let i = 0; i < 720; i++) { const p = path(i / 720); mx = Math.max(mx, Math.abs(p[0])); mz = Math.max(mz, Math.abs(p[1])); } return (t) => { const p = path(t); return [p[0] / mx, p[1] / mz]; }; };
const circ = (t) => { const a = -Math.PI + TAU * t; return [Math.sin(a), Math.cos(a)]; };
const polar = (f) => (t) => { const a = -Math.PI + TAU * t, r = f(a); return [Math.sin(a) * r, Math.cos(a) * r]; };
const corners4 = [[-1, -1], [-1, 1], [1, 1], [1, -1]];
// wall: outside anchors from the base up to the inner lip [offset from hx, y, fillet]; b = foot height
function shapeDef(id) {
  switch (id) {
    case 'rectangle': { const hx = 1.7, hz = 1.17, h = 0.82, b = 0.15; return { hx, hz, h, b, path: norm(rectPath(hx, hz, 0.2)), kind: 'rect', N: 72, bend: 0.55,
      wall: [[-0.25, b], [-0.2, b + 0.03, 0.03], [-0.19, b + 0.085, 0.02], [-0.215, b + 0.1, 0.012], [-0.165, h - 0.2, 0.05], [-0.13, h - 0.145, 0.03], [0, h - 0.13, 0.03], [0, h, 0.03], [-0.15, h, 0.028], [-0.17, h - 0.32]],
      feet: { dirs: corners4.map(([x, z]) => [x * hx, z * hz]), half: 0.34, trans: 0.24, off: -0.225, flare: 0.05, th: 0.15 } }; }
    case 'round': { const hx = 1.38, h = 0.95, b = 0.12; return { hx, hz: hx, h, b, path: circ, kind: 'ellipse', N: 80,
      wall: [[-0.5, b], [-0.4, b + 0.03, 0.05], [-0.13, b + 0.34, 0.3], [-0.09, h - 0.17, 0.06], [-0.07, h - 0.11, 0.03], [0, h - 0.1, 0.03], [0, h, 0.035], [-0.14, h, 0.03], [-0.165, h - 0.34]],
      feet: { dirs: [[0, 1], [-0.866, -0.5], [0.866, -0.5]], half: 0.24, trans: 0.26, off: -0.43, flare: 0.05, th: 0.13 } }; }
    case 'drum': { const hx = 1.42, h = 0.9, b = 0.1; return { hx, hz: hx, h, b, path: circ, kind: 'ellipse', N: 72, studs: [b + 0.115, h - 0.105],
      wall: [[-0.2, b], [-0.15, b + 0.02, 0.03], [-0.105, b + 0.17, 0.05], [-0.115, b + 0.185, 0.01], [-0.02, h * 0.55, 0.45], [-0.105, h - 0.185, 0.01], [-0.095, h - 0.17, 0.03], [-0.13, h, 0.035], [-0.28, h, 0.03], [-0.29, h - 0.34]],
      feet: { dirs: [[0, 1], [-0.866, -0.5], [0.866, -0.5]], half: 0.24, trans: 0.24, off: -0.2, flare: 0.04, th: 0.14 } }; }
    case 'mokko': { const hx = 1.72, hz = 1.28, h = 0.76, b = 0.13; return { hx, hz, h, b, kind: 'poly', N: 92, bend: 0.5,
      path: norm(polar((a) => { const s = Math.abs(Math.sin(2 * (a + Math.PI / 4))); return 0.8 + 0.2 * Math.pow(s, 0.62) + 0.035 * Math.pow(Math.abs(Math.cos(2 * (a + Math.PI / 4))), 6) * 0; })),
      wall: [[-0.42, b], [-0.34, b + 0.03, 0.05], [-0.15, b + 0.26, 0.2], [-0.12, h - 0.14, 0.05], [-0.1, h - 0.105, 0.03], [0, h - 0.09, 0.03], [0, h, 0.03], [-0.15, h, 0.03], [-0.18, h - 0.32]],
      feet: { dirs: corners4.map(([x, z]) => [x * hx * 0.98, z * hz]), half: 0.24, trans: 0.28, off: -0.37, flare: 0.06, th: 0.13 } }; }
    case 'hexagon': { const hx = 1.5, h = 0.88, b = 0.14; return { hx, hz: hx * 0.92, h, b, path: norm(ngon(6, 0.1, false)), kind: 'poly', N: 72, bend: 0.4,
      wall: [[-0.34, b], [-0.29, b + 0.03, 0.03], [-0.28, b + 0.08, 0.02], [-0.3, b + 0.095, 0.01], [-0.17, h - 0.17, 0.06], [-0.13, h - 0.125, 0.03], [0, h - 0.11, 0.03], [0, h, 0.03], [-0.15, h, 0.028], [-0.18, h - 0.34]],
      feet: { dirs: [0, 1, 2, 3, 4, 5].map((i) => { const a = (i * TAU) / 6; return [Math.sin(a), Math.cos(a) * 0.92]; }), half: 0.17, trans: 0.2, off: -0.31, flare: 0.05, th: 0.13 } }; }
    case 'tall': { const hx = 0.86, h = 2.3, b = 0.16; return { hx, hz: hx, h, b, path: norm(rectPath(1, 1, 0.2)), kind: 'rect', N: 64, bend: 0.4,
      wall: [[-0.29, b], [-0.25, b + 0.03, 0.03], [-0.24, b + 0.1, 0.02], [-0.262, b + 0.115, 0.012], [-0.155, h - 0.26, 0.4], [-0.115, h - 0.17, 0.05], [0, h - 0.15, 0.03], [0, h, 0.03], [-0.13, h, 0.028], [-0.24, h - 0.3]],
      feet: { dirs: corners4, half: 0.2, trans: 0.2, off: -0.265, flare: 0.05, th: 0.13 } }; }
    case 'tray': { const hx = 2.3, hz = 1.15, h = 0.42, b = 0.075; return { hx, hz, h, b, path: norm((t) => { const a = -Math.PI + TAU * t, s = Math.sin(a), c = Math.cos(a), e = 0.78; return [Math.sign(s) * Math.abs(s) ** e * 2.3, Math.sign(c) * Math.abs(c) ** e * 1.15]; }), kind: 'poly', N: 88,
      wall: [[-0.22, b], [-0.17, b + 0.02, 0.03], [-0.06, h - 0.1, 0.08], [-0.035, h - 0.075, 0.02], [0, h - 0.065, 0.02], [0, h, 0.025], [-0.1, h, 0.025], [-0.125, h - 0.22]],
      feet: { dirs: corners4.map(([x, z]) => [x * 1.9, z * 1.05]), half: 0.24, trans: 0.16, off: -0.2, flare: 0.03, th: 0.12 } }; }
    case 'slab': { const hx = 1.95, hz = 1.25, h = 0.44, b = 0; return { hx, hz, h, b, rough: true, kind: 'poly', N: 120,
      path: norm(polar((a) => 1 + 0.16 * noise(Math.sin(a) * 1.3 + 4, Math.cos(a) * 1.3 + 2) + 0.07 * noise(Math.sin(a) * 3.4, Math.cos(a) * 3.4, 5) + 0.05 * Math.sin(a * 2 + 0.7))),
      wall: [[-0.2, b, 0], [-0.06, 0.05, 0.05], [0.0, 0.2, 0.08], [-0.05, h, 0.06], [-0.26, h, 0.05], [-0.34, h - 0.2]] }; }
    case 'bowl': { const hx = 1.38, h = 0.96, b = 0.14; return { hx, hz: hx, h, b, path: circ, kind: 'ellipse', N: 80, ring: true,
      wall: [[-0.84, b], [-0.72, b + 0.03, 0.05], [-0.3, b + 0.26, 0.28], [-0.05, h - 0.2, 0.25], [0, h, 0.03], [-0.085, h, 0.03], [-0.13, h - 0.36]],
      feet: { dirs: [], half: 0, trans: 0.1, off: -0.76, flare: -0.03, th: 0.12 } }; }
    default: { const hx = 1.72, hz = 1.2, h = 0.76, b = 0.13; return { hx, hz, h, b, path: norm((t) => { const p = circ(t); return [p[0] * hx, p[1] * hz]; }), kind: 'ellipse', N: 80,
      wall: [[-0.38, b], [-0.3, b + 0.03, 0.05], [-0.16, b + 0.24, 0.2], [-0.13, h - 0.13, 0.05], [-0.1, h - 0.095, 0.03], [0, h - 0.085, 0.03], [0, h, 0.03], [-0.14, h, 0.03], [-0.17, h - 0.32]],
      feet: { dirs: corners4.map(([x, z]) => [x * hx * 0.95, z * hz * 1.05]), half: 0.26, trans: 0.26, off: -0.33, flare: 0.05, th: 0.13 } }; }
  }
}

// ---------- hand painted decoration ----------
const css = (c, a = 1) => { const t = new THREE.Color().setRGB(...rgb(c)); return `rgba(${t.getStyle().match(/\d+/g).slice(0, 3).join(',')},${a})`; };
const INK = {
  blue: { a: '#2b4b93', b: '#5b7cbc', f: '#f4efe6', petal: '#e9a8b0', red: '#b8382f', dark: '#22386b' },
  gold: { a: '#dcbf7c', b: '#b8924e', f: '#f3e7cc', petal: '#f0c9c2', red: '#c4473a', dark: '#c9a55c' },
  carve: { a: '#000000', b: '#000000', f: '#000000', petal: '#000000', red: '#000000', dark: '#000000' },
};
function drawPattern(id, c, W, y0, y1, k, seed) { // k = ink colours, y0 top .. y1 bottom of the clear wall
  const h = y1 - y0, r = rng(seed), carve = k === INK.carve; c.lineCap = c.lineJoin = 'round';
  const line = (y, w, a = 1) => { c.globalAlpha = a; c.fillStyle = k.a; c.fillRect(0, y - w / 2, W, w); c.globalAlpha = 1; };
  const stroke = (pts, w0, w1, col) => { // tapered brush stroke through points
    c.fillStyle = col; const n = 26, cv = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0))), L = [], R = [];
    for (let i = 0; i <= n; i++) { const p = cv.getPoint(i / n), t = cv.getTangent(i / n), w = lerp(w0, w1, i / n) * (0.85 + 0.3 * r()) * 0.5; L.push([p.x - t.y * w, p.y + t.x * w]); R.push([p.x + t.y * w, p.y - t.x * w]); }
    c.beginPath(); [...L, ...R.reverse()].forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fill();
  };
  if (id === 'band') {
    const n = Math.max(6, Math.round(W / (h * 0.42))), w = W / n, lw = h * 0.028; line(y0 + h * 0.1, lw * 1.6); line(y0 + h * 0.18, lw * 0.7);
    for (const pass of [0, 1]) for (let i = 0; i <= n; i++) {
      const x = (i + (pass ? 0 : 0.5)) * w, b = y1 - h * 0.02, t = y0 + h * (pass ? 0.36 : 0.29), q = w * 0.49;
      const petal = (s) => { c.beginPath(); c.moveTo(x - q * s, b); c.bezierCurveTo(x - q * s * 1.05, lerp(b, t, 0.65 * s), x - q * 0.45 * s, lerp(b, t, 0.8 * s), x, lerp(b, t, s)); c.bezierCurveTo(x + q * 0.45 * s, lerp(b, t, 0.8 * s), x + q * s * 1.05, lerp(b, t, 0.65 * s), x + q * s, b); };
      if (pass) { petal(1.02); c.save(); c.globalCompositeOperation = 'destination-out'; c.fill(); c.restore(); }
      c.strokeStyle = k.a; c.lineWidth = lw; petal(1); c.stroke(); if (pass) { c.lineWidth = lw * 0.6; c.strokeStyle = k.b; petal(0.7); c.stroke(); c.fillStyle = k.b; c.globalAlpha = 0.5; petal(0.42); c.fill(); c.globalAlpha = 1; }
    }
    line(y1 - lw, lw * 1.4);
  } else if (id === 'wave') {
    const n = Math.max(5, Math.round(W / (h * 0.52))), w = W / n, R = w * 0.5, dy = R * 0.5; c.save(); c.beginPath(); c.rect(0, y0 + h * 0.2, W, h * 0.8); c.clip();
    for (let j = 0, y = y0 + h * 0.2 + R; y < y1 + R * 1.1; y += dy, j++) for (let i = -1; i <= n + 1; i++) {
      const x = (i + (j % 2 ? 0.5 : 0)) * w; c.beginPath(); c.arc(x, y, R, 0, TAU); c.save(); c.globalCompositeOperation = 'destination-out'; c.fill(); c.restore();
      if (!carve) { c.globalAlpha = 0.16 + 0.1 * r(); c.fillStyle = k.b; c.fill(); c.globalAlpha = 1; }
      [0.95, 0.72, 0.49, 0.26].forEach((q, m) => { c.strokeStyle = m % 2 ? k.b : k.a; c.lineWidth = R * (0.085 - m * 0.012); c.beginPath(); c.arc(x, y, R * q, Math.PI, TAU); c.stroke(); });
    }
    c.restore(); line(y0 + h * 0.18, h * 0.035); line(y0 + h * 0.1, h * 0.015); line(y1, h * 0.03);
  } else if (id === 'key') {
    const kh = h * 0.42, n = Math.max(6, Math.round(W / (kh * 1.14))), w = W / n, ky = y0 + h * 0.13, u = kh / 6; c.strokeStyle = k.a; c.lineWidth = u * 0.95; c.lineCap = 'butt'; c.lineJoin = 'miter';
    for (let i = 0; i < n; i++) { // squared thunder spiral (raimon)
      const x = i * w + (w - u * 6) / 2 + u * 0.5, P2 = [[0, 5], [0, 0], [5, 0], [5, 4], [2, 4], [2, 2], [3.5, 2]]; c.beginPath(); P2.forEach(([a, b], q) => { const X = x + a * u, Y = ky + b * u + u * 0.5; q ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.stroke();
      c.beginPath(); c.moveTo(i * w - u * 0.2, ky + 5.5 * u); c.lineTo(x + u * 0.48, ky + 5.5 * u); c.stroke();
    }
    line(y0 + h * 0.055, u * 0.7); line(ky + kh + u * 0.9, u * 0.7); line(y1 - h * 0.03, u * 0.9); line(y1 - h * 0.11, u * 0.45);
  } else if (id === 'blossom') {
    const X = (f) => W * f, Y = (f) => y0 + h * f, sx = h * 1.0, cx = W / 2; const at = (a, b) => [cx + a * sx, Y(b)];
    const br = carve ? k.a : k.dark; const span = Math.min(2.3, (W / sx) * 0.46);
    stroke([at(-span, 1.02), at(-span * 0.62, 0.7), at(-span * 0.3, 0.64), at(0.05, 0.42), at(span * 0.38, 0.5), at(span * 0.8, 0.2)], h * 0.1, h * 0.022, br);
    stroke([at(-span * 0.55, 0.69), at(-span * 0.42, 0.4), at(-span * 0.27, 0.16)], h * 0.045, h * 0.014, br); stroke([at(0.05, 0.43), at(0.32, 0.2), at(0.62, 0.1)], h * 0.04, h * 0.012, br);
    stroke([at(-span * 0.26, 0.62), at(0, 0.78), at(span * 0.24, 0.84)], h * 0.036, h * 0.012, br); stroke([at(span * 0.38, 0.5), at(span * 0.55, 0.66), at(span * 0.78, 0.72)], h * 0.034, h * 0.01, br);
    const flower = (a, b, s, face = 0) => { const [x, y] = at(a, b); s *= h; c.save(); c.translate(x, y); c.rotate(r() * TAU); c.scale(1, 1 - face * 0.4);
      for (let i = 0; i < 5; i++) { c.save(); c.rotate((i * TAU) / 5); c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-s * 0.62, -s * 0.35, -s * 0.52, -s, -s * 0.12, -s); c.lineTo(0, -s * 0.84); c.lineTo(s * 0.12, -s); c.bezierCurveTo(s * 0.52, -s, s * 0.62, -s * 0.35, 0, 0);
        if (carve) { c.globalAlpha = 0.45; c.fillStyle = k.a; c.fill(); c.globalAlpha = 1; } else { const gr = c.createRadialGradient(0, 0, s * 0.1, 0, 0, s); gr.addColorStop(0, css(mixc(k.petal, k.red, 0.35))); gr.addColorStop(0.45, css(k.petal)); gr.addColorStop(1, css(mixc(k.petal, k.f, 0.75))); c.fillStyle = gr; c.fill(); }
        c.strokeStyle = carve ? k.a : css(mixc(k.petal, k.red, 0.5), 0.8); c.lineWidth = s * 0.06; c.stroke(); c.restore(); }
      c.fillStyle = carve ? k.a : k.red; for (let i = 0; i < 9; i++) { const q = (i * TAU) / 9; c.beginPath(); c.arc(Math.sin(q) * s * 0.3, Math.cos(q) * s * 0.3, s * 0.045, 0, TAU); c.fill(); } c.beginPath(); c.arc(0, 0, s * 0.09, 0, TAU); c.fill(); c.restore(); };
    const F = [[-0.62, 0.66, 0.15], [-0.44, 0.42, 0.13], [-0.27, 0.17, 0.12], [-0.3, 0.6, 0.12], [0.02, 0.42, 0.16], [0.1, 0.8, 0.11], [0.26, 0.21, 0.13], [0.24, 0.84, 0.1], [0.4, 0.5, 0.15], [0.6, 0.36, 0.13], [0.8, 0.2, 0.12], [0.62, 0.68, 0.11], [-0.82, 0.86, 0.12], [0.78, 0.72, 0.1], [-0.52, 0.53, 0.1]];
    F.forEach(([a, b, s], i) => flower(a * span, b, s, i % 3 ? 0 : 0.7)); c.fillStyle = carve ? k.a : k.petal;
    for (let i = 0; i < 12; i++) { const [x, y] = at((r() * 2 - 1) * span * 1.05, 0.12 + r() * 0.8); c.save(); c.translate(x, y); c.rotate(r() * TAU); c.beginPath(); c.ellipse(0, 0, h * 0.035, h * 0.02, 0, 0, TAU); c.globalAlpha = 0.85; c.fill(); c.restore(); c.globalAlpha = 1; }
  } else if (id === 'bamboo') {
    const cx = W / 2, S = Math.min(h, W * 0.3), n = Math.max(3, Math.round(W / (S * 0.62))); const cul = [];
    for (let i = 0; i < n; i++) { const x = W * ((i + 0.5) / n) + (r() - 0.5) * S * 0.3, w = S * (0.05 + 0.05 * r()), lean = (r() - 0.5) * S * 0.25; cul.push({ x, w, lean }); }
    for (const { x, w, lean } of cul) { const m = Math.max(3, Math.round(h / (S * 0.3))); const col = r() > 0.5 ? k.a : k.b; c.fillStyle = col; for (let j = 0; j < m; j++) { const a = y1 - (h * j) / m, b = y1 - (h * (j + 1)) / m + h * 0.012, xa = x + (lean * j) / m, xb = x + (lean * (j + 1)) / m; c.globalAlpha = 0.85; c.beginPath(); c.moveTo(xa - w * 0.56, a); c.quadraticCurveTo((xa + xb) / 2 - w * 0.36, (a + b) / 2, xb - w * 0.56, b); c.lineTo(xb + w * 0.56, b); c.quadraticCurveTo((xa + xb) / 2 + w * 0.36, (a + b) / 2, xa + w * 0.56, a); c.fill(); c.globalAlpha = 1; } }
    const leaf = (x, y, L, a, col) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(L * 0.25, -L * 0.13, L * 0.6, -L * 0.1, L, 0); c.bezierCurveTo(L * 0.6, L * 0.08, L * 0.25, L * 0.11, 0, 0); c.fill(); c.restore(); };
    for (const { x, w, lean } of cul) for (let q = 0; q < Math.max(2, Math.round(h / S) * 3); q++) { const t = 0.35 + 0.6 * r(), sx = x + lean * t, sy = y1 - h * t, dir = r() > 0.5 ? 1 : -1, ex = sx + dir * S * (0.12 + 0.16 * r()), ey = sy - S * 0.08; c.strokeStyle = k.a; c.lineWidth = S * 0.012; c.beginPath(); c.moveTo(sx, sy); c.quadraticCurveTo(sx + dir * S * 0.08, sy - S * 0.08, ex, ey); c.stroke(); for (let i = 0; i < 4; i++) leaf(ex, ey, S * (0.2 + 0.12 * r()), (dir > 0 ? 0 : Math.PI) + dir * (0.05 + i * 0.32) + (r() - 0.5) * 0.2, i % 2 ? k.a : k.dark); }
  } else if (id === 'crane') {
    const S = Math.min(h, W * 0.34);
    const cloud = (x, y, s) => { c.strokeStyle = k.b; c.lineWidth = s * 0.05; c.globalAlpha = 0.8; for (const [a, b, l] of [[0, 0, 1.2], [0.35, 0.16, 0.9], [-0.3, 0.3, 1.1]]) { c.beginPath(); c.moveTo(x + (a - l / 2) * s, y + b * s); c.lineTo(x + (a + l / 2) * s, y + b * s); c.stroke(); c.beginPath(); c.arc(x + (a + l / 2) * s, y + (b - 0.09) * s, s * 0.09, Math.PI / 2, -Math.PI * 0.9, true); c.stroke(); } c.globalAlpha = 1; };
    const crane = (x, y, s, fl, rot) => { c.save(); c.translate(x, y); c.scale(fl * s, s); c.rotate(rot); c.lineWidth = 0.022; c.strokeStyle = k.a; c.fillStyle = k.f; const sh = (f, fill) => { c.beginPath(); f(); c.fillStyle = carve ? k.a : fill; if (carve) c.globalAlpha = 0.5; c.fill(); c.globalAlpha = 1; c.stroke(); };
      c.beginPath(); c.lineWidth = 0.028; c.moveTo(-0.28, 0.05); c.lineTo(-0.78, 0.13); c.moveTo(-0.27, 0.08); c.lineTo(-0.74, 0.19); c.stroke(); c.lineWidth = 0.022;
      for (const [w, a] of [[0.9, -0.5], [1, 0]]) { c.save(); c.translate(0.05, -0.02); c.rotate(a); sh(() => { c.moveTo(0.12, 0); c.bezierCurveTo(0.1, -0.35 * w, -0.05, -0.62 * w, -0.32, -0.8 * w); c.bezierCurveTo(-0.38, -0.6, -0.42, -0.4, -0.3, -0.16); c.quadraticCurveTo(-0.2, -0.02, 0.12, 0); }, k.f); c.fillStyle = k.dark; for (let i = 0; i < 6; i++) { const t = i / 5; c.save(); c.translate(lerp(-0.32, -0.33, t), lerp(-0.8 * w, -0.24, t)); c.rotate(lerp(-2.25, -2.95, t)); c.beginPath(); c.ellipse(0.1, 0, 0.13, 0.026, 0, 0, TAU); c.fill(); c.restore(); } c.restore(); }
      sh(() => { c.moveTo(-0.36, 0.03); c.bezierCurveTo(-0.15, -0.12, 0.15, -0.1, 0.3, -0.03); c.bezierCurveTo(0.45, 0, 0.55, -0.12, 0.72, -0.13); c.lineTo(0.74, -0.08); c.bezierCurveTo(0.58, -0.05, 0.5, 0.08, 0.3, 0.09); c.bezierCurveTo(0.1, 0.16, -0.18, 0.14, -0.36, 0.03); }, k.f);
      c.strokeStyle = k.dark; c.lineWidth = 0.035; c.beginPath(); c.moveTo(0.42, 0.015); c.quadraticCurveTo(0.55, -0.05, 0.66, -0.095); c.stroke(); c.lineWidth = 0.018; c.beginPath(); c.moveTo(0.76, -0.1); c.lineTo(0.95, -0.09); c.stroke(); c.fillStyle = k.red; c.beginPath(); c.ellipse(0.75, -0.125, 0.045, 0.025, 0.2, 0, TAU); c.fill(); c.restore(); };
    const n = Math.max(1, Math.floor(W / (S * 2.6))), lay = n >= 2 ? [[-1.35, 0.62, 0.62, 1, -0.12], [0.05, 0.66, 0.74, 1, 0.02], [1.35, 0.55, 0.56, 1, -0.2]] : [[0, 0.5, 0.7, 1, -0.1]]; if (h > S * 1.6) lay.push([-0.2, 0.8, 0.5, -1, 0.1], [0.25, 0.22, 0.45, 1, -0.2]);
    for (const [a, b, s] of [[-2.1, 0.3, 0.5], [-0.62, 0.82, 0.42], [0.72, 0.24, 0.46], [2.1, 0.72, 0.5]]) if (Math.abs(a) * S < W * 0.47) cloud(W / 2 + a * S, y0 + b * h, s * S * 0.8);
    lay.forEach(([a, b, s, f, q]) => crane(W / 2 + a * S * 0.95, y0 + b * h, s * S, f, q));
  }
}

/** Paint colour + relief for the wall. Tile covers half the circumference (repeats on the back). */
function wallTextures(gl, pat, halfLen, arc, band, d, seed) {
  const ppu = Math.min(300, 1536 / halfLen), W = Math.round(halfLen * ppu), H = Math.max(64, Math.round(arc * ppu)), cv = canvas(W, H), c = cv.getContext('2d', { willReadFrequently: true }), r = rng(seed);
  const base = rgb(gl.hex), clay = gl.kind === 'clay', lw = 192, lh = Math.max(24, Math.round((192 * H) / W)), low = canvas(lw, lh), lx = low.getContext('2d'), im = lx.createImageData(lw, lh), col = new THREE.Color(), brk = rgb(gl.brk), pool = rgb(gl.pool), st = gl.streak ?? 0.2;
  const ax = Math.max(2, Math.round(halfLen * 1.5)), ay = Math.max(1, Math.round(arc * 1.5));
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) { // slow drifting tone + vertical runs
    const u = x / lw, v = y / lh, n = pnoise(u * ax, v * ay * 1.01, ax, 97, 3) * 0.6 + pnoise(u * ax * 3, v * ay * 3, ax * 3, 97, 8) * 0.4 - 0.5, s = 0.6 * pnoise(u * ax * 7, v * 2.2 + 5, ax * 7, 97, 5) + 0.4 * pnoise(u * ax * 17, v * 1.2 + 5, ax * 17, 97, 9) - 0.5, t = (n * (clay ? 0.45 : 0.55) + s * st * 0.55) * (1 - 0.85 * (1 - smooth(0.1, 0.24, v)));
    const q = t > 0 ? mixc(base, brk, clamp(t * (clay ? 0.8 : 0.75))) : mixc(base, pool, clamp(-t * 1.3)); col.setRGB(q[0], q[1], q[2]).convertLinearToSRGB(); const i = (y * lw + x) * 4; im.data[i] = col.r * 255; im.data[i + 1] = col.g * 255; im.data[i + 2] = col.b * 255; im.data[i + 3] = 255;
  }
  lx.putImageData(im, 0, 0); c.imageSmoothingQuality = 'high'; c.drawImage(low, 0, 0, W, H);
  if (gl.drip) { // second glaze poured from the rim and allowed to run
    const n = Math.round(halfLen * 5.5), edge = []; for (let i = 0; i < n; i++) edge.push(H * (0.4 + 0.16 * r() + (r() > 0.6 ? 0.2 * r() : 0)));
    for (const [grow, a, colr] of [[7, 0.5, mixc(gl.drip, '#7a5a45', 0.55)], [3, 0.7, mixc(gl.drip, '#8f7a68', 0.25)], [0, 1, gl.drip]]) { const g = c.createLinearGradient(0, 0, 0, H * 0.75); g.addColorStop(0, css(mixc(colr, '#e8e6dc', 0.2), a)); g.addColorStop(0.5, css(colr, a)); g.addColorStop(1, css(mixc(colr, '#5d7f92', 0.55), a)); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0);
      const w = W / n; c.lineTo(0, edge[0] + grow - H * 0.09); for (let i = 0; i < n; i++) { const x = i * w, d = edge[i] + grow, nx = edge[(i + 1) % n]; const top = Math.min(d, nx) - H * 0.1; c.bezierCurveTo(x + w * 0.02, d + H * 0.03, x + w * 0.62, d + H * 0.03, x + w * 0.66, d - H * 0.04); c.bezierCurveTo(x + w * 0.7, top, x + w * 0.95, top, x + w, i === n - 1 ? edge[0] + grow - H * 0.09 : nx + grow - H * 0.05); } c.lineTo(W, 0); c.fill(); }
  }
  const hgt = new Float32Array(W * H); let rel = 0;
  if (pat && pat !== 'none') {
    const L = canvas(W, H), l = L.getContext('2d', { willReadFrequently: true }), ink = INK[gl.ink]; drawPattern(pat, l, W, band[0] * H, band[1] * H, ink, seed);
    if (gl.ink === 'carve') { c.save(); c.globalAlpha = 1; const T = canvas(W, H), t = T.getContext('2d'); t.drawImage(L, 0, 0); t.globalCompositeOperation = 'source-in'; t.fillStyle = css(clay ? mulc(gl.pool, 0.72) : gl.pool); t.fillRect(0, 0, W, H); c.globalAlpha = clay ? 0.72 : 0.8; c.drawImage(T, 0, 0); c.restore(); } else { c.globalAlpha = 0.93; c.drawImage(L, 0, 0); c.globalAlpha = 1; }
    const d = l.getImageData(0, 0, W, H).data, k = gl.ink === 'carve' ? -1 : 0.22; rel = 1; for (let i = 0; i < hgt.length; i++) hgt[i] = (d[i * 4 + 3] / 255) * k;
    for (let p = 0; p < 1; p++) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; hgt[i] = (hgt[i] * 2 + hgt[i - 1] + hgt[i + 1] + hgt[i - W] + hgt[i + W]) / 6; }
  }
  const sp = gl.speck ?? 0.25, ns = Math.round(halfLen * arc * 260 * sp); for (let i = 0; i < ns; i++) { const x = r() * W, y = r() * H, s = (0.35 + r() * r() * 1.5) * (ppu / 220); c.fillStyle = css(r() > 0.25 ? mulc(gl.kind ? gl.pool : mixc(gl.pool, '#3a2413', 0.6), 0.7) : gl.brk, 0.25 + 0.5 * r()); c.beginPath(); c.ellipse(x, y, s, s * (0.8 + 0.5 * r()), 0, 0, TAU); c.fill(); }
  if (gl.crackle) { // crazing: cell borders stained with tea
    const cell = ppu * 0.12, gx = Math.round(W / cell), gy = Math.ceil(H / cell) + 1, cw = W / gx, pts = []; for (let j = -1; j <= gy; j++) for (let i = 0; i < gx; i++) pts.push([(i + 0.1 + 0.8 * r()) * cw, (j + 0.1 + 0.8 * r()) * cell]); const at = (i, j) => { const w = ((i % gx) + gx) % gx, p = pts[(clamp(j, -1, gy) + 1) * gx + w]; return [p[0] + (i - w) * cw, p[1]]; };
    const id = c.getImageData(0, 0, W, H), D = id.data; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const wx = x + 3 * noise(x * 0.05, y * 0.05), wy = y + 3 * noise(x * 0.05 + 9, y * 0.05), ci = Math.floor(wx / cw), cj = Math.floor(wy / cell); let a = 1e9, b = 1e9; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const p = at(ci + i, cj + j), d = Math.hypot(p[0] - wx, p[1] - wy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      const e = b - a, k = (1 - smooth(0.3, 1.9, e)) * (0.35 + 0.3 * noise(x * 0.02, y * 0.02, 3)); if (k > 0.01) { const q = (y * W + x) * 4; D[q] = lerp(D[q], 112, k); D[q + 1] = lerp(D[q + 1], 88, k); D[q + 2] = lerp(D[q + 2], 66, k); } } c.putImageData(id, 0, 0);
  }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.wrapT = THREE.MirroredRepeatWrapping; map.anisotropy = 4; let nm = null;
  if (rel || clay) { const f = new Float32Array(W * H), g = Math.round(halfLen * 34), ga = Math.round(arc * 60); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[(H - 1 - y) * W + x] = hgt[y * W + x] + (clay ? 0.22 * pnoise((x / W) * g, (y / H) * ga, g, 251, 2) + 0.12 * pnoise((x / W) * g * 3, (y / H) * ga * 3, g * 3, 251, 6) + (d.turned ? 0.05 : 0) * Math.sin(y * 0.42 + noise(x * 0.004, y * 0.02) * 4) : 0); nm = normalFromHeight(f, W, H, gl.ink === 'carve' ? 1.7 : 1.1); nm.wrapT = THREE.MirroredRepeatWrapping; }
  return { map, nm };
}

// ---------- pot ----------
export function buildPot({ shape = 'oval', glaze = 'brown', pattern = 'none', scale = 1 } = {}, tex = {}) {
  const d = shapeDef(byId(POT_SHAPES, shape).id), gl = byId(GLAZES, glaze), { hx, hz, h, b } = d, clay = gl.kind === 'clay', seed = 11 + POT_SHAPES.findIndex((s) => s.id === shape) * 7, group = new THREE.Group(); group.name = 'pot';
  const abs = (t) => { const p = d.path(t); return [p[0] * hx, p[1] * hz]; }, oa = outline(abs, d.N, d.bend ?? 0.3), ol = { pts: oa.pts.map((p) => [p[0] / hx, p[1] / hz]), u: oa.u, len: oa.len };
  { // keep a real wall thickness where the outside tapers in
    const L = d.wall[d.wall.length - 1]; let o = 0; for (let i = 1; i < d.wall.length - 1 && d.wall[i][1] < h - 0.02; i++) { const [a, ya] = d.wall[i - 1], [c, yc] = d.wall[i]; if (yc >= L[1]) { o = lerp(a, c, clamp((L[1] - ya) / (yc - ya || 1))); break; } } if (!d.rough) L[0] = Math.min(L[0], o - 0.1);
  }
  // hand-made wobble; the slab gets broken rock faces
  const wob = (x, y, z) => { const n = 1 + 0.0035 * noise(x * 1.1 + 3, y * 1.3, z * 1.1); return [x * n, y, z * n]; };
  const slabW = (x, y, z, q) => {
    const e = q.o < -0.24 ? 0 : smooth(0, 0.12, y), a = Math.atan2(x, z), step = Math.floor(y * 9 + noise(a * 3) * 1.4), c = ridge(x * 1.9, y * 2.6, z * 1.9);
    const m = 1 + (e * (0.13 * noise(x * 1.9, y * 1.2, z * 1.9) + 0.1 * (c - 0.45) + 0.04 * noise(step * 7.7, a * 5) + 0.05 * noise(x * 6, y * 7, z * 6))) / 1.6;
    return [x * m, y + (y > 0.3 && q.o > -0.3 ? 0.07 * noise(x * 1.8, 3, z * 1.8) + 0.03 * noise(x * 6, 1, z * 6) : 0), z * m];
  };
  // ---- glazed wall
  const W = d.wall, start = d.rough ? 0 : 0.045, gA = W.map((a) => a.slice()); if (!d.rough) { gA[0] = [lerp(W[0][0], W[1][0], 0.5) - 0.012, b + start * 0.4]; if (!clay) gA.splice(1, 0, [W[1][0] + 0.012, b + start + 0.01, 0.012]), (gA[2][1] += 0.03), (gA[2][0] += 0.01); }
  const prof = profile(gA, { step: d.rough ? 0.07 : 0.17, seg: 3 }), g = loft(ol, prof, hx, hz, { warp: (x, y, z, i, j, q, u) => { if (d.rough) return slabW(x, y, z, q); const p = wob(x, y, z); if (j < 5 && !clay) p[1] += (1 - j / 5) * 0.02 * (noise(Math.sin(u * TAU) * 4, Math.cos(u * TAU) * 4, 2) + 0.3); return p; } });
  let arc = 0, top = 0, acc = 0; const vAt = [0]; for (let j = 1; j < prof.length; j++) { acc += Math.hypot(prof[j].o - prof[j - 1].o, prof[j].y - prof[j - 1].y); vAt.push(acc); if (prof[j].y > h - 0.02 && !arc) { arc = acc; top = j; } }
  // clear band for decoration: between foot curve and lip
  const lipY = d.id === 'bowl' ? h - 0.08 : h - (shape === 'tall' ? 0.3 : shape === 'tray' ? 0.1 : shape === 'drum' ? 0.2 : shape === 'bowl' ? 0.1 : 0.17), botY = b + (shape === 'tray' ? 0.05 : shape === 'drum' ? 0.2 : shape === 'bowl' ? 0.22 : 0.13); const vOf = (y) => { for (let j = 1; j <= top; j++) if (prof[j].y >= y) return lerp(vAt[j - 1], vAt[j], clamp((y - prof[j - 1].y) / (prof[j].y - prof[j - 1].y || 1))); return arc; }, vb = vOf(botY), vt = vOf(lipY);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 + 0.5, uv.getY(i) / arc);
  // glaze breaks thin over edges and pools in corners; ratio colours multiply the painted map
  const ratio = (c) => rgb(c).map((v, i) => clamp(v / rgb(gl.hex)[i], 0.12, 6)), rb = ratio(gl.brk), rp = ratio(gl.pool), one = [1, 1, 1], nP = ol.pts.length, hcurv = []; { for (let i = 0; i < nP; i++) { const n = nP - 1, p = oa.pts[(i + n - 1) % n], q = oa.pts[i % n], s = oa.pts[(i + 1) % n]; let t = Math.atan2(s[1] - q[1], s[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0]); t = Math.atan2(Math.sin(t), Math.cos(t)); hcurv.push(clamp((-t * -1 * 2) / (Math.hypot(s[0] - p[0], s[1] - p[1]) + 1e-3) / 9, -1, 1)); } }
  paint(g, (x, y, z, nx, ny, nz, i) => {
    const j = Math.floor(i / nP), q = prof[j], hc = d.kind === 'ellipse' ? 0 : Math.abs(hcurv[i % nP]) * (d.rough ? 0 : 1), n = 0.5 + 0.5 * noise(x * 2.4, y * 2, z * 2.4);
    let br = clamp(Math.max(0, q.bend) * (q.y > h - 0.05 ? 0.9 : 0.55) + 0.35 * hc * smooth(0.02, 0.12, y - b)) * (0.6 + 0.5 * n), po = clamp(Math.max(0, -q.bend) * 0.55); const lowp = 1 - smooth(0.0, 0.26 * Math.min(1, h), y - b); po = Math.max(po, lowp * 0.6);
    if (j > top + 3) { po = 0.5; br = 0; } if (d.rough) { const c = ridge(x * 2.1, y * 3, z * 2.1); br = clamp((c - 0.55) * 1.4 + (ny > 0.6 ? 0.25 : 0)); po = clamp((0.42 - c) * 2.2 + lowp * 0.4); }
    return mixc(mixc(one, rp, po), rb, br * 0.85);
  });
  const { map, nm } = d.rough ? {} : wallTextures(gl, pattern, oa.len / 2, arc, [1 - vt / arc, 1 - vb / arc], { turned: d.kind === 'ellipse' }, seed);
  let geoW = g;
  if (d.rough) { // a slab is stone first: rock detail, tinted by the chosen colour
    const st = '#8b867c', tone = (k) => mixc(gl[k], st, clay ? 0.3 : 0.58), c0 = tone('hex'), c1 = mixc(tone('brk'), '#b9b2a4', 0.35), c2 = mulc(tone('pool'), 0.7);
    paint(g, (x, y, z, nx, ny) => { const c = ridge(x * 1.9, y * 2.6, z * 1.9), n = fbm(x * 2.3, y * 2.3, z * 2.3); let q = mixc(mixc(c0, c2, clamp((0.5 - c) * 1.8 + (0.15 - y) * 2)), c1, clamp((c - 0.6) * 1.6 + n * 0.8 + (ny > 0.6 ? 0.15 : 0))); const ms = clamp(noise(x * 1.6, y * 2, z * 1.6 + 7) * 2 - 0.35 + (ny > 0.5 ? 0.25 : 0)); return mixc(q, '#5e7030', ms * 0.75); }, { rough: clay ? 0.9 : 0.72 });
    g.deleteAttribute('uv'); bakeAO(g, { strength: 0.45, res: 40, reach: 5 });
  }
  if (d.studs) { const parts = [g]; for (const y of d.studs) { const o = (() => { for (let j = 1; j < top; j++) if (prof[j].y >= y) return lerp(prof[j - 1].o, prof[j].o, (y - prof[j - 1].y) / (prof[j].y - prof[j - 1].y)); return -0.1; })(); for (let i = 0; i < 30; i++) { const a = ((i + 0.5) * TAU) / 30, s = solid(circle(7), [[0.043, -0.004], [0.037, 0.018, 0.008], [0.019, 0.034]], { seg: 1, step: 9, capless: true }); xf(s, [0, 0, 0], [Math.PI / 2, 0, 0]); xf(s, [Math.sin(a) * (hx + o), y, Math.cos(a) * (hx + o)], [0, a, 0]); paint(s, (x, yy, z) => (Math.hypot(x, z) > hx + o + 0.016 ? mixc(one, rb, 0.55) : mixc(one, rp, 0.45))); const sv = s.attributes.uv; for (let q = 0; q < sv.count; q++) sv.setXY(q, i / 34, clamp((y - b) / h, 0.2, 0.93)); parts.push(s); } } geoW = merge(parts); }
  if (!d.rough) geoW.deleteAttribute('aMat');
  const mat = d.rough ? propMaterial(tex, 'rock', { scale: 1.3, normal: 1.1, contrast: 1, hue: 0.3, physical: clay ? null : { clearcoat: 0.22, clearcoatRoughness: 0.45 } }) : clay ? new THREE.MeshPhysicalMaterial({ map, vertexColors: true, roughness: gl.rough, clearcoat: gl.id === 'brown' ? 0.18 : 0, clearcoatRoughness: 0.5 }) : new THREE.MeshPhysicalMaterial({ map, vertexColors: true, roughness: gl.rough, clearcoat: gl.coat ?? 1, clearcoatRoughness: gl.coatRough, ior: 1.5 });
  if (nm) { mat.normalMap = nm; mat.normalScale.setScalar(1); if (!clay) { mat.clearcoatNormalMap = nm; mat.clearcoatNormalScale = new THREE.Vector2(0.5, 0.5); } }
  mat.userData.own = [map, nm].filter(Boolean);
  const wall = mesh(geoW, mat); wall.name = 'pot-wall'; group.add(wall);
  // ---- bare clay: underside, feet, inside
  const cp = [], last = W[W.length - 1], cc = rgb(gl.clay), cb = (x, y, z) => mulc(mixc(cc, mulc(cc, 0.68), clamp(0.45 + 0.6 * noise(x * 2.3, y * 5, z * 2.3))), lerp(0.8, 1.04, smooth(0, b || 0.1, y))), cr = clay ? gl.rough : 0.88; let footO = W[0][0];
  const inner = loft(ol, [...profile([[last[0] - 0.001, last[1] + 0.03], [last[0] - 0.005, last[1] + 0.01], [last[0] - 0.05, last[1]]], { step: 1, seg: 2 }), { o: last[0], y: last[1], s: 0, bend: 0 }], hx, hz); cp.push(paint(inner, mulc(cc, 0.4), { rough: 0.95 }));
  if (!d.rough) {
    const f = d.feet, o1 = lerp(W[0][0], W[1][0], 0.5); cp.push(paint(loft(ol, [{ o: 0, y: b, s: 0, bend: 0 }, ...profile([[W[0][0], b], [o1 - 0.004, b + 0.012, 0.01], [W[1][0] - 0.004, b + 0.09]], { step: 1, seg: 2 })], hx, hz, { warp: wob }), cb, { rough: cr }));
    footO = f.off + f.flare; const ap = apron(d.path, hx, hz, { top: b + 0.045, lift: b + 0.045, feet: f.dirs.length ? footAt(d.path, hx, hz, f.dirs) : [0.5], half: f.dirs.length ? f.half : 99, trans: f.trans, th: f.th, J: 2, fine: 5, off: (t) => f.off + f.flare * (1 - t) ** 1.6 });
    cp.push(paint(ap, clay ? (x, y, z) => mulc(cb(x, y, z), 0.98) : cb, { rough: cr }));
  } else cp.push(paint(loft(ol, [{ o: 0, y: 0, s: 0, bend: 0 }, { o: W[0][0] + 0.01, y: 0, s: 1, bend: 0 }], hx, hz), cc));
  const cg = bakeAO(merge(cp.map((q) => (q.deleteAttribute('uv'), q))), { strength: 0.55, res: 40, reach: 5 }), base = mesh(cg, propMaterial(tex, 'clay', { scale: 0.55, normal: 0.6, contrast: 0.7 })); base.name = 'pot-foot'; group.add(base);
  // ---- metrics
  const soilDrop = shape === 'tray' || shape === 'slab' ? 0.055 : 0.075, sy = h - soilDrop, oi = (() => { for (let j = top; j < prof.length - 1; j++) if (prof[j + 1].y <= sy && prof[j].o < -0.03) return lerp(prof[j].o, prof[j + 1].o, clamp((prof[j].y - sy) / (prof[j].y - prof[j + 1].y || 1))); return last[0]; })();
  const ihx = hx + oi, ihz = hz + oi, T = 512, rho = new Float32Array(T + 1); { const dn = outline(d.path, 1440, 0).pts, acc2 = new Float32Array(T + 1); for (let i = 0; i < 1440; i++) { const [x, z] = dn[i], [x2, z2] = dn[i + 1]; for (let k = 0; k < 3; k++) { const px = lerp(x, x2, k / 3), pz = lerp(z, z2, k / 3), a = ((Math.atan2(px, pz) + Math.PI) / TAU) * T, q = Math.round(a) % T, w = 1 / (0.05 + Math.abs(a - Math.round(a))); rho[q] += Math.hypot(px, pz) * w; acc2[q] += w; } } for (let i = 0; i < T; i++) rho[i] /= acc2[i] || 1; rho[T] = rho[0]; }
  const S = scale, rAt = (a) => { const g2 = ((((a + Math.PI) / TAU) % 1) + 1) % 1 * T, i = Math.floor(g2); return lerp(rho[i], rho[Math.min(T, i + 1)], g2 - i); }, edgeRaw = (x, z) => { const nx = x / (ihx * S), nz = z / (ihz * S), l = Math.hypot(nx, nz); return l < 1e-6 ? 0 : l / rAt(Math.atan2(nx, nz)); };
  if (S !== 1) for (const o of group.children) o.geometry.scale(S, S, S);
  const soil = { y: sy * S, kind: d.kind, hx: ihx * S, hz: ihz * S, r: (d.kind === 'ellipse' ? Math.min(ihx, ihz) : 0.16) * S, inside: (x, z) => edgeRaw(x, z) <= 1, edge: (x, z) => clamp(edgeRaw(x, z)), at: (a, e = 1) => { const q = rAt(a) * e; return [Math.sin(a) * q * ihx * S, Math.cos(a) * q * ihz * S]; }, outline: ol.pts };
  return { object: group, setSnow: addSnow(group, { amount: 0.95 }), height: h * S, rimY: h * S, soil, foot: { hx: (hx + footO) * S, hz: (hz + footO) * S }, shape: byId(POT_SHAPES, shape).id };
}

// ---------- soil ----------
const TOPS = {
  moss: { tex: 'moss', scale: 1.1, mound: 0.15, cush: 1, cover: 1, nrm: 1.1, con: 0.75, N: 84, K: 27, tuft: 2400 },
  patches: { tex: 'soil', scale: 1.1, mound: 0.16, cush: 1, cover: 0.55, nrm: 0.5, con: 0.5, N: 78, K: 25, tuft: 3000, grain: 420, gr: [0.022, 0.05], gc: ['#6d4a33', '#8a6244', '#4a3427', '#a07c56'] },
  akadama: { tex: 'gravel', scale: 0.9, mound: 0.14, cush: 0, nrm: 1.4, con: 0.8, N: 60, K: 14, base: '#75543c', grain: 1150, gr: [0.034, 0.07], gc: ['#a47650', '#b08760', '#946844', '#ba9670', '#8a6246', '#a17d5e', '#9c6c48', '#7f6a58'], grough: 0.95 },
  gravel: { tex: 'gravel', scale: 1, mound: 0.12, cush: 0, nrm: 1.2, con: 0.7, N: 60, K: 14, base: '#9d988d', grain: 540, gn: 5, gr: [0.045, 0.095], gc: ['#ece8de', '#dcd6c9', '#f4f1ea', '#c8c2b6', '#e2d8c6', '#b5b2ad'], grough: 0.55 },
  blacksand: { tex: 'gravel', scale: 0.45, mound: 0.12, cush: 0, nrm: 1.8, con: 1, N: 72, K: 18, base: '#2c2b2e', grain: 900, gr: [0.014, 0.034], gc: ['#1d1d20', '#38373b', '#4a494d', '#29282b', '#6a6769'], grough: 0.45 },
  raked: { mound: 0.05, cush: 0, N: 84, K: 24 },
  grass: { tex: 'moss', scale: 1, mound: 0.17, cush: 0.35, cover: 1, nrm: 1, con: 0.7, N: 72, K: 20, blades: 1150, tuft: 0 },
  leaves: { tex: 'moss', scale: 1.1, mound: 0.16, cush: 0.8, cover: 0.85, nrm: 1.1, con: 0.75, N: 72, K: 22, tuft: 1300, fallen: 230 },
};
const snowy = (m, k) => { m.userData.snowK = k; return m; }; // tips poke through full snow
function tuftGeo(n, w, h, lean, seed, segs = 1, dark = 0.42) { // little upright blades; normals lean up so they shade like the cushion
  const r = rng(seed), p = [], nr = [], c = [], ix = [];
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n + r() * 0.8, l = lean * (0.6 + 0.8 * r()), H = h * (0.7 + 0.5 * r()), dx = Math.sin(a), dz = Math.cos(a), sx = Math.cos(a) * w * 0.5, sz = -Math.sin(a) * w * 0.5, b = p.length / 3, bx = dx * w * 0.35, bz = dz * w * 0.35;
    for (let s = 0; s <= segs; s++) { const t = s / segs, k = s === segs ? 0 : 1 - t * 0.35, ox = bx + dx * l * t * t, oz = bz + dz * l * t * t, y = H * t * (1 - 0.18 * t * (segs > 1 ? 1 : 0)), g = lerp(dark, 1.15, t); if (s === segs) { p.push(ox, y, oz); nr.push(dx * 0.35, 0.94, dz * 0.35); c.push(g, g, g * 0.9); } else for (const q of [-1, 1]) { p.push(ox + q * sx * k, y - (s ? 0 : 0.01), oz + q * sz * k); nr.push(dx * 0.35, 0.94, dz * 0.35); c.push(g, g, g); } }
    for (let s = 0; s < segs; s++) { const A = b + s * 2; if (s === segs - 1) ix.push(A, A + 1, A + 2); else ix.push(A, A + 1, A + 2, A + 1, A + 3, A + 2); }
  }
  const g = geo(p, ix, nr); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c), 3)); return g;
}
function pebbleGeo(n, r) { // worn little lump: n-sided dome with a soft top, open underneath
  const o = [], f = []; for (const [rad, y, tw] of [[1, -0.35, 0], [0.98, 0.2, 0.5], [0.5, 0.78, 0.2]].slice(n > 4 ? 0 : 1)) for (let i = 0; i < n; i++) { const a = ((i + tw) * TAU) / n, q = rad * (0.88 + 0.24 * r()); o.push(Math.sin(a) * q, n > 4 ? y : y < 0.5 ? -0.35 : 0.68, Math.cos(a) * q); }
  const L = o.length / 3 / n; for (let k = 0; k < L - 1; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + ((i + 1) % n); f.push(a, b, b + n, a, b + n, a + n); } for (let i = 1; i < n - 1; i++) f.push((L - 1) * n, (L - 1) * n + i, (L - 1) * n + i + 1);
  return geo(o, f);
}
function leafGeo() { // small momiji leaf lying flat, slightly cupped
  const p = [0, 0.012, 0], ix = [], c = [0.8, 0.8, 0.8], tips = [[-2.35, 0.5], [-1.5, 0.82], [-0.72, 0.98], [0, 1.08], [0.72, 0.98], [1.5, 0.82], [2.35, 0.5]], P = []; tips.forEach(([a, l], i) => { P.push([a, l]); const n = tips[i + 1]; if (n) P.push([(a + n[0]) / 2, 0.36]); }); P.push([Math.PI, 0.16]);
  P.forEach(([a, l]) => { p.push(Math.sin(a) * l * 0.1, l > 0.4 ? 0.028 * l * l : 0.004, Math.cos(a) * l * 0.1); c.push(...(l > 0.4 ? [1.12, 1.05, 1] : [0.9, 0.9, 0.9])); }); for (let i = 0; i < P.length; i++) ix.push(0, 1 + i, 1 + ((i + 1) % P.length)); const g = geo(p, ix); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(c), 3)); return g;
}
/** heightAt(x,z) is in pot space (0 = pot base), y of the soil surface under any point */
export function buildSoil(pot, { top = 'moss', seed = 5 } = {}, tex = {}) {
  const id = byId(SOILS, top).id, T = TOPS[id], so = pot.soil, group = new THREE.Group(), r = rng(seed + 3), small = Math.min(so.hx, so.hz), S = clamp(small / 1.05, 0.5, 1.6), area = Math.PI * so.hx * so.hz, k = clamp(area / 4.9, 0.3, 1); group.name = 'soil';
  const slab = pot.shape === 'slab', mound = T.mound * S * (slab ? 1.35 : 1);
  const cush = []; if (T.cush) { const n = Math.round(58 * Math.sqrt(area / 4.9)); for (let i = 0; i < n * 3 && cush.length < n; i++) { const a = r() * TAU, e = Math.sqrt(r()) * 0.93, [x, z] = so.at(a, e), R = (0.12 + 0.24 * r() * r() + 0.06 * r()) * lerp(0.75, 1, S); if (cush.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r + R) * 0.42)) continue; cush.push({ x, z, r: R, h: R * (0.34 + 0.16 * r()) * T.cush, t: r() }); } }
  const cover = (x, z) => (T.cover === undefined ? 0 : T.cover >= 1 ? 1 : smooth(-0.05, 0.1, noise(x * 1.15 + 3.3, z * 1.15 + 8.1) * 1.1 + 0.25 * noise(x * 4, z * 4, 2) + (T.cover - 0.5) * 1.5));
  const dome = (x, z) => { let m = 0; for (const c of cush) { const q = ((x - c.x) ** 2 + (z - c.z) ** 2) / (c.r * c.r); if (q < 1) { const v = c.h * Math.sqrt(1 - q) * (1 - q * 0.15); if (v > m) m = v; } } return m; };
  const height = (x, z) => { let e = so.edge(x, z); if (e >= 1) return so.y; const f = 1 - smooth(0.8, 1, e), m = mound * (1 - e * e) ** 0.8; const cv = T.cush ? cover(x, z) : 0; return so.y + m + f * ((0.03 * noise(x * 2.1, z * 2.1, 4) + 0.014 * noise(x * 6, z * 6, 1)) * (id === 'raked' ? 0.15 : 1) + (cv ? cv * (dome(x, z) + 0.02) : 0)) + (id === 'raked' ? 0 : 0.008 * noise(x * 13, z * 13, 7) * f); };
  const N = T.N, K = T.K, pos = [], nor = [], col = [], mat = [], uv = [], ix = [], us = pot.soil.outline;
  // follow the pot's own outline points so the seam is exact
  const ring = []; { const m = us.length - 1; let L = [0]; for (let i = 0; i < m; i++) L.push(L[i] + Math.hypot((us[i + 1][0] - us[i][0]) * so.hx, (us[i + 1][1] - us[i][1]) * so.hz)); for (let i = 0; i < N; i++) { const g = (i / N) * L[m]; let j = 0; while (L[j + 1] < g) j++; const f = (g - L[j]) / (L[j + 1] - L[j]); ring.push([lerp(us[j][0], us[j + 1][0], f), lerp(us[j][1], us[j + 1][1], f)]); } }
  const lite = '#6d7a34', mid = '#465a20', deep = '#141e08', dry = '#8a6f33', earth = ['#5b4231', '#7b5c43', '#3a2a20'];
  const colour = (x, z, e) => { let c; const n = noise(x * 1.4 + 9, z * 1.4, 2), n2 = noise(x * 5, z * 5, 6);
    if (T.base) c = mulc(T.base, 1 + 0.18 * n + 0.15 * n2); else { const cv = cover(x, z), D = T.cush ? clamp(dome(x, z) / 0.085) : 0.5; const g = mixc(mixc(deep, mixc(mid, '#3a4f22', clamp(n2 + 0.3)), smooth(0.05, 0.7, D)), mixc(lite, dry, clamp(n * 1.1 + 0.08)), clamp(smooth(0.5, 1.15, D) * 0.72 + n2 * 0.22)); const s = mixc(mixc(earth[0], earth[1], clamp(0.5 + n2)), earth[2], clamp(0.4 - n)); c = mixc(s, g, cv); }
    return mulc(c, lerp(1, 0.55, smooth(0.86, 1, e))); };
  const eps = 0.02, put = (x, z, e, over) => { const y = height(x, z), gx = (height(x + eps, z) - height(x - eps, z)) / (2 * eps), gz = (height(x, z + eps) - height(x, z - eps)) / (2 * eps), l = 1 / Math.hypot(gx, 1, gz); pos.push(x * over, over > 1 ? y - 0.004 : y, z * over); nor.push(...(e > 0.985 ? [0, 1, 0] : [-gx * l, l, -gz * l])); col.push(...(id === 'raked' ? mulc([1, 1, 1], lerp(1, 0.62, smooth(0.9, 1, e))) : colour(x, z, e))); mat.push(0.92, 1, 0); uv.push(x / (2 * so.hx) + 0.5, 0.5 - z / (2 * so.hz)); };
  put(0, 0, 0, 1); for (let j = 1; j <= K; j++) { const e = Math.pow(j / K, 0.92); for (let i = 0; i < N; i++) put(ring[i][0] * so.hx * e, ring[i][1] * so.hz * e, e, j === K ? 1.012 : 1); }
  for (let i = 0; i < N; i++) { const i2 = (i + 1) % N; ix.push(0, 1 + i, 1 + i2); for (let j = 1; j < K; j++) { const a = 1 + (j - 1) * N + i, b = 1 + (j - 1) * N + i2; ix.push(a, a + N, b + N, a, b + N, b); } }
  const g = geo(pos, ix, nor); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3)); const mats = []; let sm;
  if (id === 'raked') { g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); const { map, nm } = rakedTextures(so); sm = new THREE.MeshStandardMaterial({ map, normalMap: nm, vertexColors: true, roughness: 0.93 }); sm.userData.own = [map, nm]; mats.push(sm); }
  else { g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(mat), 3)); sm = propMaterial(tex, T.tex, { scale: T.scale, normal: T.nrm, contrast: T.con, hue: 0.45 }); mats.push(sm); }
  const surf = mesh(g, sm); surf.name = 'soil-surface'; group.add(surf);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), pv = new THREE.Vector3(), sv = new THREE.Vector3(), C = new THREE.Color();
  const scatter = (geom, material, n, fn, cast) => { const im = new THREE.InstancedMesh(geom, material, n); let i = 0, t = 0; while (i < n && t++ < n * 6) { const a = r() * TAU, e = Math.sqrt(r()) * 0.985, [x, z] = so.at(a, e), o = fn(x, z, e); if (!o) continue; const y = height(x, z), gx = (height(x + eps, z) - height(x - eps, z)) / (2 * eps), gz = (height(x, z + eps) - height(x, z - eps)) / (2 * eps); nv.set(-gx * (o.tilt ?? 1), 1, -gz * (o.tilt ?? 1)).normalize(); Q.setFromUnitVectors(up, nv).multiply(o.q || Q2.setFromAxisAngle(up, r() * TAU)); Array.isArray(o.s) ? sv.set(...o.s) : sv.setScalar(o.s); im.setMatrixAt(i, M.compose(pv.set(x, y + (o.y || 0), z), Q, sv)); im.setColorAt(i, C.setRGB(...rgb(o.c))); i++; } im.count = i; im.castShadow = !!cast; im.receiveShadow = true; im.computeBoundingSphere(); mats.push(material); group.add(im); return im; };
  if (T.tuft) scatter(tuftGeo(4, 0.017, 0.032, 0.02, 4, 1, 0.72), snowy(foliageMaterial(0.95), 0.4), Math.round(T.tuft * k), (x, z, e) => { const cv = cover(x, z); if (r() > cv * 1.05) return null; const D = clamp(dome(x, z) / 0.085); if (r() > 0.45 + D) return null; const c = colour(x, z, e * 0.9); return { s: (0.62 + 0.55 * r()) * lerp(1, 0.7, smooth(0.9, 1, e)), c: mulc(mixc(c, r() > 0.78 ? '#90934a' : lite, 0.12 + 0.22 * r()), lerp(0.62, 1, smooth(0.1, 0.8, D)) * (0.9 + 0.3 * r())), y: -0.004 }; }).name = 'soil-moss';
  if (T.blades) scatter(tuftGeo(3, 0.022, 0.17, 0.075, 9, 2), snowy(foliageMaterial(0.7), 0.36), Math.round(T.blades * k), (x, z, e) => { if (noise(x * 1.6 + 2, z * 1.6, 4) < -0.42 * r() - 0.12) return null; const n = 0.5 + 0.5 * noise(x * 1.3, z * 1.3, 8); return { s: [0.8 + 0.4 * r(), (0.55 + 0.75 * r() * (0.6 + n)) * lerp(1, 0.6, smooth(0.8, 1, e)), 0.8 + 0.4 * r()], tilt: 0.4, c: mixc(mixc('#456823', '#728c36', r()), '#a39a50', r() > 0.88 ? 0.7 : 0.1 * n) }; }).name = 'soil-grass';
  if (T.grain) { const pebble = pebbleGeo(T.gn || 4, r); const E = new THREE.Euler(); scatter(pebble, new THREE.MeshStandardMaterial({ roughness: T.grough ?? 0.95 }), Math.round(T.grain * k), (x, z, e) => { if (T.cush && r() < cover(x, z) * 1.2) return null; if (e > 0.965) return null; const s = lerp(T.gr[0], T.gr[1], r() * r() * 0.8 + 0.2 * r()); return { s: [s * (0.8 + 0.4 * r()), s * (0.65 + 0.3 * r()), s * (0.8 + 0.4 * r())], q: Q2.setFromEuler(E.set((r() - 0.5) * 0.9, r() * 6.3, (r() - 0.5) * 0.9, 'YXZ')), y: s * 0.16, c: mulc(T.gc[(r() * T.gc.length) | 0], 0.8 + 0.35 * r()) }; }, true).name = 'soil-grains'; }
  if (T.fallen) { const E = new THREE.Euler(); scatter(leafGeo(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }), Math.round(T.fallen * k), (x, z, e) => { if (e > 0.94 || noise(x * 1.1, z * 1.1 + 4, 3) < -0.25 * r()) return null; return { s: 0.7 + 0.6 * r(), q: Q2.setFromEuler(E.set((r() - 0.5) * 0.6, r() * TAU, (r() - 0.5) * 0.6, 'YXZ')), y: 0.022 + 0.02 * r(), c: ['#b8331f', '#d0532a', '#d98a33', '#8f2219', '#e0ad45', '#a8441f'][(r() * 6) | 0] }; }, true).name = 'soil-leaves'; }
  const rough0 = mats.map((m) => m.roughness);
  const setWet = (v) => { v = clamp(v); mats.forEach((m, i) => { if (m.userData.uWet) m.userData.uWet.value = v; else { m.color.setScalar(1 - 0.38 * v); m.roughness = lerp(rough0[i], rough0[i] * 0.45, v); } }); };
  const setSnow = addSnow(group, { amount: 1, lift: 0.014 });
  return { object: group, heightAt: height, setWet, setSnow };
}
function rakedTextures(so) {
  const W = 576, H = Math.max(200, Math.round((576 * so.hz) / so.hx)), h = new Float32Array(W * H), d = new Uint8Array(W * H * 4), R = Math.min(so.hx, so.hz) * 0.66, p = 0.105, base = rgb('#d8cfbb'), dark = rgb('#a8997f'), c = new THREE.Color();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = ((i + 0.5) / W - 0.5) * 2 * so.hx, z = -((j + 0.5) / H - 0.5) * 2 * so.hz, q = Math.hypot(x * 0.86, z), wv = 0.012 * noise(x * 2, z * 2), inR = q < R, ph = inR ? (q + wv) / p : (z + wv + 0.05 * Math.sin(x * 1.1)) / p, s = Math.abs(((ph % 1) + 1) % 1 - 0.5) * 2, g = smooth(0.12, 0.85, s), gr = pnoise(i * 0.7, j * 0.7, 997, 997, 3) * 0.6 + pnoise(i * 0.33, j * 0.33, 997, 997, 9) * 0.4; h[j * W + i] = g * 2.4 + gr * 0.9;
    const m = mixc(dark, base, 0.35 + 0.65 * g), k = 0.86 + 0.24 * gr; c.setRGB(m[0] * k, m[1] * k, m[2] * k).convertLinearToSRGB(); const o = (j * W + i) * 4; d[o] = c.r * 255; d[o + 1] = c.g * 255; d[o + 2] = c.b * 255; d[o + 3] = 255; }
  return { map: texFrom(d, W, H, true), nm: normalFromHeight(h, W, H, 0.62) };
}

// ---------- stands ----------
export function buildStand({ id = 'none' } = {}, foot = { hx: 1.3, hz: 0.9 }, tex = {}) {
  const group = new THREE.Group(), { hx, hz } = foot; group.name = 'stand'; let topY = 0; const add = (g, m) => { const o = mesh(g, m); group.add(o); return o; }, noUV = (p) => p.map((g) => (g.deleteAttribute('uv'), g));
  if (id === 'table' || id === 'lacquer' || id === 'round') {
    const lac = id === 'lacquer', rd = id === 'round', H = rd ? 0.66 : lac ? 0.42 : 0.6, X = hx + (rd ? 0.3 : 0.36), Z = hz + (rd ? 0.3 : 0.32), path = rd ? circ : norm(rectPath(X, Z, 0.1)), dark = lac ? '#7d1c16' : rd ? '#4a2a1c' : '#3b2219', edge = lac ? '#a8372a' : rd ? '#7a4b32' : '#6b4230';
    const oa = outline((t) => { const p = path(t); return [p[0] * X, p[1] * Z]; }, rd ? 48 : 36, 0.8), ol = { pts: oa.pts.map((p) => [p[0] / X, p[1] / Z]), u: oa.u };
    const pr = [0, 0.33, 0.66].map((s) => ({ o: -0.08, y: H - 0.115, s, bend: 0 })); pr.push(...profile([[-0.08, H - 0.115], [-0.05, H - 0.105, 0.01], [-0.02, H - 0.075, 0.015], [0, H - 0.07, 0.01], [0, H, 0.022], [-0.07, H, 0.01], [-0.085, H - 0.014, 0.008], [-0.15, H - 0.014]], { step: 0.5, seg: 2 })); for (const s of [0.75, 0.5, 0.25, 0]) pr.push({ o: -0.15, y: H - 0.014, s, bend: 0 });
    const col = (x, y, z, nx, ny, nz) => { const n = noise(x * 1.2, y * 6, z * 5); return mulc(mixc(dark, edge, clamp(0.25 + 0.4 * n + (Math.abs(ny) < 0.8 && Math.abs(ny) > 0.25 ? 0.35 : 0))), 1); };
    const rough = lac ? 0.3 : 0.44, parts = [paint(loft(ol, pr, X, Z), col, { rough, detail: lac ? 0.25 : 1 })];
    // recessed waist, then a carved apron flowing into cabriole legs with scrolled toes
    parts.push(paint(loft(ol, [{ o: -0.13, y: H - 0.19, s: 1, bend: 0 }, { o: -0.13, y: H - 0.1, s: 1, bend: 0 }], X, Z), mulc(dark, 0.7), { rough }));
    const top = H - 0.155, feet = rd ? [0, 1, 2, 3, 4].map((i) => (0.5 + i / 5) % 1) : footAt(path, X, Z, corners4.map(([a, b]) => [a * X, b * Z]));
    parts.push(paint(apron(path, X, Z, { top, lift: top - (lac ? 0.07 : 0.1), feet, half: rd ? 0.1 : 0.17, trans: rd ? 0.34 : 0.36, th: 0.13, J: 4, fine: 5, off: (t) => { const q = 1 - t; return -0.075 + 0.055 * Math.sin(clamp(q * 1.7, 0, 1) * Math.PI) - 0.07 * smooth(0.2, 0.72, q) + 0.07 * smooth(0.65, 1, q); } }), col, { rough, detail: lac ? 0.25 : 1 }));
    // stretcher rail joining the legs
    parts.push(paint(loft(ol, [...profile([[-0.25, 0.05], [-0.185, 0.045, 0.01], [-0.18, 0.09, 0.012], [-0.25, 0.095, 0.012], [-0.255, 0.05]], { step: 1, seg: 1 })], X, Z), col, { rough, detail: lac ? 0.25 : 1 }));
    add(bakeAO(merge(noUV(parts)), { strength: 0.8, res: 44, reach: 6 }), propMaterial(tex, 'wood', { scale: 2.4, normal: lac ? 0.1 : 0.4, contrast: lac ? 0.3 : 0.75, physical: { clearcoat: lac ? 1 : 0.35, clearcoatRoughness: lac ? 0.08 : 0.32 } })); topY = H - 0.012;
  } else if (id === 'slab') {
    const W = 2 * hx + 0.75, D = 2 * hz + 0.6, H = 0.16, parts = [xf(box(W, 0.1, D, 0.025, { n: 28, step: 0.2, rings: 5 }), [0, 0.06, 0])]; for (const s of [-1, 1]) parts.push(xf(box(0.22, 0.065, D * 0.86, 0.015), [s * W * 0.34, 0, 0]));
    noUV(parts).forEach((g) => paint(g, (x, y, z, nx, ny) => mixc('#5a3a26', '#8a5e3e', clamp(0.45 + 0.6 * noise(x * 0.7, y * 8, z * 4) + (Math.abs(ny) > 0.3 && Math.abs(ny) < 0.85 ? 0.3 : 0))), { rough: 0.5 })); add(bakeAO(merge(parts), { strength: 0.7, res: 40 }), propMaterial(tex, 'wood', { scale: 2.6, normal: 0.5, contrast: 0.9, physical: { clearcoat: 0.2, clearcoatRoughness: 0.4 } })); topY = H;
  } else if (id === 'bamboo') {
    const W = 2 * hx + 1.1, D = 2 * hz + 0.8, n = Math.round(D / 0.085), r = rng(8), parts = [];
    for (let i = 0; i < n; i++) { const z = (i + 0.5 - n / 2) * 0.085, w = W * (1 + 0.008 * (r() - 0.5)), tint = r(), nodeX = (r() - 0.5) * W * 0.8, R = 0.039, us = [-1, -0.985, -0.5, 0, 0.5, 0.985, 1], extra = [nodeX - 0.03, nodeX, nodeX + 0.03], xs = [...us.map((u) => (u * w) / 2), ...extra].sort((a, b) => a - b), pos = [], idx = [], m = 6, off = (r() - 0.5) * 0.01; xs.forEach((x, q) => { const e = q === 0 || q === xs.length - 1 ? 0.75 : Math.abs(x - nodeX) < 0.005 ? 1.12 : 1; for (let a = 0; a < m; a++) { const t = (a / (m - 1)) * Math.PI * 1.12 - 0.06 * Math.PI; pos.push(x, Math.max(0.002, 0.012 + Math.sin(t) * R * e * 0.95), z + off + Math.cos(t) * R * e); } }); for (let q = 0; q < xs.length - 1; q++) for (let a = 0; a < m - 1; a++) { const A = q * m + a, B = A + m; idx.push(A, B, B + 1, A, B + 1, A + 1); } const g = geo(pos, idx); flip2(g); parts.push(paint(g, (x, y) => mulc(mixc(mixc('#c8a866', '#a88748', tint), '#7d5a2c', Math.abs(x - nodeX) < 0.012 ? 0.75 : smooth(0.2, 0.5, Math.abs(x) / W) * 0.12), lerp(0.55, 1.05, smooth(0.005, 0.045, y))), { rough: 0.48 })); }
    for (const x of [-0.42, -0.15, 0.15, 0.42]) for (const s of [-0.018, 0.018]) { const pts = []; for (let i = 0; i <= n * 2; i++) pts.push([x * W + s, 0.034 + 0.02 * Math.abs(Math.sin((i / 2) * Math.PI)), (i / 2 - n / 2) * 0.085]); parts.push(paint(tube(pts, 0.008, { seg: n * 2, radial: 3, cap: false }), '#4a3a28', { rough: 0.9, detail: 0.2 })); }
    for (const s of [-1, 1]) parts.push(paint(xf(box(0.16, 0.066, n * 0.085 + 0.02, 0.02), [s * (W / 2 - 0.02), 0, 0]), (x, y, z) => mulc('#2f4437', 0.9 + 0.25 * noise(x * 30, y * 30, z * 30)), { rough: 0.95, detail: 0.2 }));
    parts.forEach((g) => g.deleteAttribute('uv')); add(merge(parts), propMaterial(tex, 'wood', { scale: 1.4, normal: 0.25, contrast: 0.5 })); topY = 0.054;
  } else if (id === 'rootwood') {
    const X = hx + 0.55, Z = hz + 0.45, H = 0.3, t0 = 0.13, path = norm(polar((a) => { const s = Math.abs(Math.sin(a)); return (1 + 0.13 * noise(Math.sin(a) * 1.4, Math.cos(a) * 1.4, 3) + 0.045 * noise(Math.sin(a) * 4, Math.cos(a) * 4, 8) + 0.02 * noise(Math.sin(a) * 11, Math.cos(a) * 11, 1)) * lerp(1, 1.06, s ** 6); })), oa = outline((t) => { const p = path(t); return [p[0] * X, p[1] * Z]; }, 96, 0.1), ol = { pts: oa.pts.map((p) => [p[0] / X, p[1] / Z]), u: oa.u };
    const pr = [{ o: -0.1, y: t0, s: 0, bend: 0 }, { o: -0.1, y: t0, s: 0.6, bend: 0 }, ...profile([[-0.1, t0], [-0.03, t0 + 0.02, 0.02], [0.02, t0 + 0.08, 0.04], [-0.035, H, 0.03], [-0.09, H]], { step: 0.04, seg: 2 }), ...[0.92, 0.8, 0.65, 0.5, 0.33, 0.16, 0].map((s) => ({ o: -0.09, y: H, s, bend: 0 }))];
    const slab = loft(ol, pr, X, Z, { warp: (x, y, z, i, j, q) => { const e = q.s === 1 ? 1 : 0, side = e * smooth(t0, t0 + 0.05, y) * (1 - smooth(H - 0.03, H, y)); const n = 1 + side * 0.022 * noise(x * 7, y * 9, z * 7); return [x * n, y + (y >= H - 0.001 ? 0.006 * noise(x * 1.5, 0, z * 3) : 0), z * n]; } });
    const nP = ol.pts.length; paint(slab, (x, y, z, nx, ny, nz, i) => { const j = Math.floor(i / nP), q = pr[j], flat = ny > 0.75; if (flat) { const g = 0.5 + 0.5 * Math.sin((z * 7 + 0.9 * noise(x * 0.8, z * 1.2, 2) * 4 + 0.35 * x * x) * 1.6), sap = q.s === 1 ? 0.75 : smooth(0.78, 0.95, q.s) * 0.55; return mixc(mixc('#7b4c2c', '#9a6539', g), '#c79a62', sap); } return mixc('#3d2a1e', '#6d5139', clamp(0.4 + 0.8 * noise(x * 5, y * 8, z * 5))); }, { rough: (x, y, z, nx, ny) => (ny > 0.75 ? 0.45 : 0.9) }); const parts = [slab]; for (const [a, b, s] of [[-0.62, 0.35, 1], [0.64, 0.3, 1.1], [0.05, -0.6, 1.05]]) { const f = solid(circle(12), [[0.13 * s, 0, 0], [0.17 * s, 0.03, 0.03], [0.12 * s, 0.09, 0.03], [0.2 * s, t0 + 0.03]], { step: 0.05 }); displace(f, (x, y, z) => 0.02 * noise(x * 9 + a * 9, y * 6, z * 9)); parts.push(paint(xf(f, [a * X, 0, b * Z]), (x, y, z) => mixc('#3d2718', '#6b4529', clamp(0.5 + noise(x * 8, y * 4, z * 8))), { rough: 0.7, swap: 1 })); }
    add(bakeAO(merge(noUV(parts)), { strength: 0.75, res: 42 }), propMaterial(tex, 'wood', { scale: 2.2, normal: 0.7, contrast: 1, physical: { clearcoat: 0.12, clearcoatRoughness: 0.4 } })); topY = H + 0.002;
  } else if (id === 'stone') {
    const W = 2 * hx + 0.6, D = 2 * hz + 0.55, H = 0.34, g = box(W, H, D, 0.04, { n: 84, step: 0.06, rings: 7, seg: 2 }); displace(g, (x, y, z, nx, ny) => { const side = 1 - smooth(0.6, 0.95, Math.abs(ny)); return side * (0.045 * noise(x * 2.4, y * 3.4, z * 2.4) + 0.03 * (ridge(x * 3.2, y * 4.2, z * 3.2) - 0.5)) + 0.008 * noise(x * 3, y, z * 3); }); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.03) p.setY(i, 0); recomputeNormals(g); }
    paint(g, (x, y, z, nx, ny) => { const n = fbm(x * 2, y * 2, z * 2), sp = noise(x * 34, y * 34, z * 34); let c = mixc('#7d7b76', '#a9a59b', clamp(0.45 + n + (ny > 0.8 ? 0.15 : 0))); if (sp > 0.32) c = mulc(c, 0.72); const m = clamp(noise(x * 1.7 + 5, y * 3, z * 1.7) * 1.6 - 0.35 + (y < 0.1 ? 0.25 : 0)) * (ny > 0.8 ? 0.35 : 0.8); return mixc(c, '#5d6b36', m * 0.7); }, { rough: 0.88 }); noUV([g]); add(bakeAO(g, { strength: 0.6, res: 34 }), propMaterial(tex, 'rock', { scale: 1.3, normal: 0.9, contrast: 0.8 })); topY = H + 0.002;
  }
  return { object: group, topY, setSnow: addSnow(group, { amount: 0.72, minY: topY - 0.12 }) };
}
function flip2(g) { // make open strips face up/outward
  const n = g.attributes.normal; let s = 0; for (let i = 0; i < n.count; i++) s += n.getY(i); if (s < 0) { const i = g.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } g.computeVertexNormals(); }
}
