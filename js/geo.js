// Shared procedural-geometry helpers for pots.js and decor.js.
// Every "part" is an indexed BufferGeometry with position + normal; paint() adds
// color (linear rgb) and aMat (roughness, detail strength, grain swap) and merge() joins parts,
// so a whole prop is normally one draw call with a single "prop material".
import * as THREE from '../vendor/three.module.min.js';

// ---------- maths ----------
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const TAU = Math.PI * 2;

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P = new Uint8Array(512);
{
  const r = rng(77), p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
}
const grad = (h, x, y, z) => {
  h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
};
/** Perlin noise, about -1..1 */
export function noise(x, y = 0, z = 0) {
  const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
  const X = fx & 255, Y = fy & 255, Z = fz & 255; x -= fx; y -= fy; z -= fz;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
  const A = P[X] + Y, AA = P[A] + Z, AB = P[A + 1] + Z, B = P[X + 1] + Y, BA = P[B] + Z, BB = P[B + 1] + Z;
  return lerp(
    lerp(lerp(grad(P[AA], x, y, z), grad(P[BA], x - 1, y, z), u), lerp(grad(P[AB], x, y - 1, z), grad(P[BB], x - 1, y - 1, z), u), v),
    lerp(lerp(grad(P[AA + 1], x, y, z - 1), grad(P[BA + 1], x - 1, y, z - 1), u), lerp(grad(P[AB + 1], x, y - 1, z - 1), grad(P[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}
export function fbm(x, y = 0, z = 0, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.3; a *= 0.5; }
  return s;
}
/** ridged, 0..1 with sharp crests at 1 */
export function ridge(x, y = 0, z = 0, oct = 3) {
  let s = 0, a = 0.55;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(noise(x, y, z)) * 1.6; s += a * n * n; x = x * 2.1 + 5; y = y * 2.1 + 9; z = z * 2.1 + 2; a *= 0.45; }
  return clamp(s);
}

// ---------- colour ----------
const cc = new Map();
/** hex -> [r,g,b] linear */
export function rgb(hex) {
  if (Array.isArray(hex)) return hex;
  let v = cc.get(hex);
  if (!v) { const c = new THREE.Color(hex); v = [c.r, c.g, c.b]; cc.set(hex, v); }
  return v;
}
export const mixc = (a, b, t) => { a = rgb(a); b = rgb(b); return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; };
export const mulc = (a, k) => { a = rgb(a); return [a[0] * k, a[1] * k, a[2] * k]; };

// ---------- geometry ----------
export function geo(pos, idx, nor) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos instanceof Float32Array ? pos : new Float32Array(pos), 3));
  g.setIndex(idx);
  if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor instanceof Float32Array ? nor : new Float32Array(nor), 3));
  else g.computeVertexNormals();
  return g;
}

const Q = new THREE.Quaternion(), E = new THREE.Euler(), V = new THREE.Vector3(), S = new THREE.Vector3();
export function matrix(p = [0, 0, 0], r = [0, 0, 0], s = 1) {
  if (Array.isArray(s)) S.set(...s); else S.set(s, s, s);
  return new THREE.Matrix4().compose(V.set(...p), Q.setFromEuler(E.set(...r)), S);
}
export function flip(g) { const i = g.index.array; for (let k = 0; k < i.length; k += 3) { const t = i[k]; i[k] = i[k + 1]; i[k + 1] = t; } return g; }
/** move/rotate/scale a part in place */
export function xf(g, p, r, s) { g.applyMatrix4(matrix(p, r, s)); if (Array.isArray(s) && s[0] * s[1] * s[2] < 0) flip(g); return g; }

/** area weighted normals that also weld coincident vertices (keeps lathe seams invisible) */
export function recomputeNormals(g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, map = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 2e4) + '_' + Math.round(p.getY(i) * 2e4) + '_' + Math.round(p.getZ(i) * 2e4);
    const m = map.get(k); if (m) m.push(i); else map.set(k, [i]);
  }
  for (const m of map.values()) if (m.length > 1) {
    let x = 0, y = 0, z = 0; for (const i of m) { x += n.getX(i); y += n.getY(i); z += n.getZ(i); }
    const l = Math.hypot(x, y, z) || 1; for (const i of m) n.setXYZ(i, x / l, y / l, z / l);
  }
  return g;
}
/** displace along normals by fn(x,y,z,nx,ny,nz). Renormals. */
export function displace(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = n.getX(i), b = n.getY(i), c = n.getZ(i), d = fn(x, y, z, a, b, c);
    p.setXYZ(i, x + a * d, y + b * d, z + c * d);
  }
  return recomputeNormals(g);
}
/** free-form warp fn(x,y,z)->[x,y,z] */
export function warp(g, fn) {
  const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i), p.getY(i), p.getZ(i)));
  return recomputeNormals(g);
}

/** set color + aMat. col: hex | [r,g,b] | fn(x,y,z,nx,ny,nz,i)->[r,g,b]; rough may be a fn too */
export function paint(g, col, { rough = 0.8, detail = 1, swap = 0 } = {}) {
  const p = g.attributes.position, n = g.attributes.normal, N = p.count, C = new Float32Array(N * 3), A = new Float32Array(N * 3);
  const f = typeof col === 'function' ? col : null, k = f ? null : rgb(col), rf = typeof rough === 'function' ? rough : null;
  for (let i = 0; i < N; i++) {
    const c = f ? rgb(f(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), i)) : k;
    C[i * 3] = c[0]; C[i * 3 + 1] = c[1]; C[i * 3 + 2] = c[2];
    A[i * 3] = rf ? rf(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)) : rough; A[i * 3 + 1] = detail; A[i * 3 + 2] = swap;
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(A, 3));
  return g;
}

export function merge(parts) {
  parts = parts.flat(9).filter(Boolean);
  const names = ['position', 'normal', 'color', 'aMat'], sz = { position: 3, normal: 3, color: 3, aMat: 3 };
  if (parts.every((g) => g.attributes.uv)) { names.push('uv'); sz.uv = 2; }
  let nv = 0, ni = 0; for (const g of parts) { nv += g.attributes.position.count; ni += g.index.count; }
  const out = new THREE.BufferGeometry(), arr = {}; for (const n of names) arr[n] = new Float32Array(nv * sz[n]);
  const idx = new (nv > 65535 ? Uint32Array : Uint16Array)(ni); let v = 0, k = 0;
  for (const g of parts) {
    const c = g.attributes.position.count;
    for (const n of names) { const a = g.attributes[n]; if (a) arr[n].set(a.array, v * sz[n]); else if (n === 'color') arr[n].fill(1, v * 3, (v + c) * 3); }
    const gi = g.index.array; for (let i = 0; i < gi.length; i++) idx[k++] = gi[i] + v;
    v += c; g.dispose();
  }
  for (const n of names) out.setAttribute(n, new THREE.BufferAttribute(arr[n], sz[n]));
  out.setIndex(new THREE.BufferAttribute(idx, 1)); return out;
}

// ---------- outlines (seam at the back, running left -> front -> right) ----------
/** Resample a closed curve fn(t)->[x,z] to N points, denser where it bends. {pts:N+1, u:N+1, len} */
export function outline(fn, N, bend = 0.25) {
  const M = 1440, d = []; for (let i = 0; i < M; i++) d.push(fn(i / M));
  const w = [0], L = [0];
  for (let i = 0; i < M; i++) {
    const a = d[(i + M - 1) % M], b = d[i], c = d[(i + 1) % M], e = d[(i + 2) % M];
    const s = Math.hypot(c[0] - b[0], c[1] - b[1]);
    let dt = Math.abs(Math.atan2(e[1] - c[1], e[0] - c[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); if (dt > Math.PI) dt = TAU - dt;
    L.push(L[i] + s); w.push(w[i] + s + bend * dt * 0.5);
  }
  const pts = [], u = []; let j = 0;
  for (let i = 0; i <= N; i++) {
    const g = (w[M] * i) / N; while (j < M - 1 && w[j + 1] < g) j++;
    const f = clamp((g - w[j]) / (w[j + 1] - w[j] || 1)), a = d[j], b = d[(j + 1) % M];
    pts.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]); u.push(lerp(L[j], L[j + 1], f) / L[M]);
  }
  pts[N] = pts[0].slice(); return { pts, u, len: L[M] };
}
export const circle = (N) => {
  const pts = [], u = [];
  for (let i = 0; i <= N; i++) { const a = -Math.PI + (TAU * (i % N)) / N; pts.push([Math.sin(a), Math.cos(a)]); u.push(i / N); }
  return { pts, u, len: TAU };
};
/** rounded polygon path from [[x,z,r]..] ordered back-left -> front -> back-right */
export function roundedPoly(corners) {
  const n = corners.length, poly = [];
  for (let i = 0; i < n; i++) {
    const [px, pz] = corners[(i + n - 1) % n], [x, z, r] = corners[i], [qx, qz] = corners[(i + 1) % n];
    let ax = px - x, az = pz - z, bx = qx - x, bz = qz - z;
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz); ax /= la; az /= la; bx /= lb; bz /= lb;
    const co = clamp(ax * bx + az * bz, -1, 1), cut = Math.min(r / Math.tan(Math.acos(co) / 2), la * 0.499, lb * 0.499), w = Math.sqrt(Math.max(0.05, (1 - co) / 2));
    for (let k = 0; k <= 14; k++) { // rational quadratic = true circular arc
      const t = k / 14, a = (1 - t) * (1 - t), b = 2 * t * (1 - t) * w, c = t * t, q = a + b + c;
      poly.push([(a * (x + ax * cut) + b * x + c * (x + bx * cut)) / q, (a * (z + az * cut) + b * z + c * (z + bz * cut)) / q]);
    }
  }
  const m = poly.length, L = [0];
  for (let i = 0; i < m; i++) { const a = poly[i], b = poly[(i + 1) % m]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const at = (l) => {
    l = ((l % L[m]) + L[m]) % L[m]; let i = 0, h = m; while (h - i > 1) { const k = (i + h) >> 1; if (L[k] <= l) i = k; else h = k; }
    const a = poly[i], b = poly[(i + 1) % m], f = (l - L[i]) / (L[i + 1] - L[i] || 1); return [lerp(a[0], b[0], f), lerp(a[1], b[1], f)];
  };
  let best = 0, bv = 1e9; for (let k = 0; k < 1440; k++) { const l = (L[m] * k) / 1440, p = at(l), v = p[1] + Math.abs(p[0]) * 0.5; if (v < bv) { bv = v; best = l; } }
  return (t) => at(best + t * L[m]);
}
/** regular n-gon, unit circumradius, flat side to the front when flat */
export function ngon(n, r = 0.08, flat = true) {
  const c = []; for (let i = 0; i < n; i++) { const a = -Math.PI + (TAU * (i + (flat ? 0.5 : 0))) / n; c.push([Math.sin(a), Math.cos(a), r]); }
  return roundedPoly(c);
}
export const rectPath = (hx, hz, r) => roundedPoly([[-hx, -hz, r], [-hx, hz, r], [hx, hz, r], [hx, -hz, r]]);

// ---------- profiles ----------
/** anchors [offset, y, filletRadius?] -> dense list {o,y,s,bend}; bend>0 on convex edges, <0 in concave corners */
export function profile(anch, { step = 0.12, seg = 3 } = {}) {
  const out = [];
  const push = (o, y, bend) => {
    const l = out[out.length - 1];
    if (l) {
      const lo = l.o, ly = l.y, d = Math.hypot(o - lo, y - ly), k = Math.min(12, Math.floor(d / step)); if (d < 1e-6) return;
      for (let i = 1; i <= k; i++) { const t = i / (k + 1); out.push({ o: lerp(lo, o, t), y: lerp(ly, y, t), s: 1, bend: 0 }); }
    }
    out.push({ o, y, s: 1, bend });
  };
  for (let i = 0; i < anch.length; i++) {
    const [po, py, r] = anch[i], a = anch[i - 1], b = anch[i + 1];
    if (!r || !a || !b) { push(po, py, 0); continue; }
    let ax = a[0] - po, ay = a[1] - py, bx = b[0] - po, by = b[1] - py; const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1; ax /= la; ay /= la; bx /= lb; by /= lb;
    const c = Math.min(r, la * 0.49, lb * 0.49), bend = -(ax * by - ay * bx);
    for (let k = 0; k <= seg; k++) { const t = k / seg, u = (1 - t) * (1 - t), w = t * t; push(po + ax * c * u + bx * c * w, py + ay * c * u + by * c * w, bend); }
  }
  return out;
}
/** Sweep a profile round an outline: x = ox*(hx+o)*s. uv = (u, arc length up the profile) */
export function loft(ol, prof, hx = 0, hz = hx, { warp: wf } = {}) {
  const N = ol.pts.length - 1, M = prof.length, pos = new Float32Array((N + 1) * M * 3), uv = new Float32Array((N + 1) * M * 2), idx = []; let v = 0;
  for (let j = 0; j < M; j++) {
    const q = prof[j]; if (j) v += Math.hypot(q.o - prof[j - 1].o, q.y - prof[j - 1].y);
    for (let i = 0; i <= N; i++) {
      const k = j * (N + 1) + i; let x = ol.pts[i][0] * (hx + q.o) * q.s, y = q.y, z = ol.pts[i][1] * (hz + q.o) * q.s;
      if (wf) [x, y, z] = wf(x, y, z, i % N, j, q, ol.u[i % N]);
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z; uv[k * 2] = ol.u[i]; uv[k * 2 + 1] = v;
      if (j < M - 1 && i < N) { const a = k, b = k + 1, c = k + N + 2, d = k + N + 1; if (q.s) idx.push(a, b, c); if (prof[j + 1].s) idx.push(a, c, d); }
    }
  }
  const g = geo(pos, idx); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return recomputeNormals(g);
}
const capRings = (o, y, rings, up) => { const p = []; for (let i = 0; i < rings; i++) p.push({ o, y, s: i / rings, bend: 0 }); return up ? p.reverse() : p; };
/** closed turned / prismatic form from [radius, y, fillet] anchors */
export function solid(ol, anch, { sx = 1, sz = 1, step = 0.2, seg = 2, warp: wf, rings = 1, capless = false } = {}) {
  const a = anch[0], b = anch[anch.length - 1];
  const p = [...(capless ? [] : capRings(a[0], a[1], rings, false)), ...profile(anch, { step, seg }), ...capRings(b[0], b[1], rings, true)];
  const g = loft(ol, p, 0, 0, { warp: wf }); if (sx !== 1 || sz !== 1) { g.scale(sx, 1, sz); recomputeNormals(g); } return g;
}
/** bevelled box centred on x,z with its base at y=0 */
export function box(w, h, d, r = 0.02, { n = 20, seg = 2, step = 99, rings = 1, taper = 0 } = {}) {
  r = Math.min(r, h * 0.45, w * 0.3, d * 0.3);
  const ol = outline(rectPath(w / 2, d / 2, r * 1.2), n, 1.2 * Math.min(w, d));
  const norm = { pts: ol.pts.map(([x, z]) => [x / (w / 2), z / (d / 2)]), u: ol.u };
  const p = [...capRings(-r * 1.5, 0, rings, false), ...profile([[-r * 1.5, 0], [0, 0, r], [-taper, h, r], [-taper - r * 1.5, h]], { step, seg }), ...capRings(-taper - r * 1.5, h, rings, true)];
  return loft(norm, p, w / 2, d / 2);
}

/** cheap chamfered block (44 tris), base at y=0; for slats, beams and frames */
export function bar(w, h, d, r = 0.004) {
  r = Math.min(r, w * 0.3, h * 0.3, d * 0.3); const p = [], ix = [], H = [w / 2, h / 2, d / 2], id = (sx, sy, sz, ax) => ((sx > 0 ? 1 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 4 : 0)) * 3 + ax;
  for (let c = 0; c < 8; c++) for (let ax = 0; ax < 3; ax++) { const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]; p.push(...s.map((v, i) => v * (H[i] - (i === ax ? 0 : r)))); }
  const tri = (a, b, c) => { const A = p.slice(a * 3, a * 3 + 3), B = p.slice(b * 3, b * 3 + 3), C = p.slice(c * 3, c * 3 + 3), u = B.map((v, i) => v - A[i]), v = C.map((q, i) => q - A[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (n[0] * (A[0] + B[0] + C[0]) + n[1] * (A[1] + B[1] + C[1]) + n[2] * (A[2] + B[2] + C[2]) < 0) ix.push(a, c, b); else ix.push(a, b, c); }, quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  for (let ax = 0; ax < 3; ax++) { const o1 = (ax + 1) % 3, o2 = (ax + 2) % 3, at = (a, b, c, k) => { const s = [0, 0, 0]; s[ax] = a; s[o1] = b; s[o2] = c; return id(...s, k); }; for (const a of [-1, 1]) quad(at(a, -1, -1, ax), at(a, 1, -1, ax), at(a, 1, 1, ax), at(a, -1, 1, ax)); for (const b of [-1, 1]) for (const c of [-1, 1]) quad(at(-1, b, c, o1), at(1, b, c, o1), at(1, b, c, o2), at(-1, b, c, o2)); }
  for (let c = 0; c < 8; c++) tri(c * 3, c * 3 + 1, c * 3 + 2); for (let i = 1; i < p.length; i += 3) p[i] += h / 2; return geo(p, ix);
}

/** tube through points; rad = number | [r..] | fn(t); rounded caps; squash flattens along the binormal */
export function tube(points, rad, { seg = 12, radial = 7, cap = true, closed = false, squash = 1, tension = 0.5 } = {}) {
  const c = new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p))), closed, 'catmullrom', tension);
  const fr = c.computeFrenetFrames(seg, closed), R = typeof rad === 'function' ? rad : Array.isArray(rad) ? (t) => { const f = t * (rad.length - 1), i = Math.min(rad.length - 2, Math.floor(f)); return lerp(rad[i], rad[i + 1], f - i); } : () => rad;
  const rings = [], v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) rings.push({ c: c.getPoint(i / seg), n: fr.normals[i], b: fr.binormals[i], r: R(i / seg) });
  if (cap && !closed) {
    const a = rings[0], z = rings[seg], ta = fr.tangents[0], tz = fr.tangents[seg];
    const mk = (q, t, s, k) => ({ c: q.c.clone().addScaledVector(t, s * q.r * k), n: q.n, b: q.b, r: q.r * Math.sqrt(Math.max(0, 1 - k * k)) });
    rings.unshift(mk(a, ta, -1, 1), mk(a, ta, -1, 0.7)); rings.push(mk(z, tz, 1, 0.7), mk(z, tz, 1, 1));
  }
  const pos = [], idx = [], n = rings.length;
  rings.forEach((q, j) => {
    for (let i = 0; i < radial; i++) {
      const a = (TAU * i) / radial; v.copy(q.c).addScaledVector(q.n, Math.cos(a) * q.r).addScaledVector(q.b, Math.sin(a) * q.r * squash); pos.push(v.x, v.y, v.z);
      if (j < n - 1) { const i2 = (i + 1) % radial, A = j * radial + i, B = j * radial + i2, C = B + radial, D = A + radial; idx.push(A, B, C, A, C, D); }
    }
  });
  return geo(pos, idx);
}

/** welded unit icosphere, d subdivisions (20*4^d tris) */
export function ico(d = 2) {
  const t = (1 + Math.sqrt(5)) / 2;
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => { const l = Math.hypot(...p); return p.map((c) => c / l); });
  let f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  for (let k = 0; k < d; k++) {
    const m = new Map(), nf = [];
    const mid = (a, b) => { const key = a < b ? a * 1e6 + b : b * 1e6 + a; let i = m.get(key); if (i === undefined) { const p = [0, 1, 2].map((c) => v[a][c] + v[b][c]), l = Math.hypot(...p); i = v.push(p.map((c) => c / l)) - 1; m.set(key, i); } return i; };
    for (let i = 0; i < f.length; i += 3) { const [a, b, c] = [f[i], f[i + 1], f[i + 2]], x = mid(a, b), y = mid(b, c), z = mid(c, a); nf.push(a, x, z, b, y, x, c, z, y, x, y, z); }
    f = nf;
  }
  const p = v.flat(); return geo(p, f, p.slice());
}
export const ball = (p, r, d = 1) => xf(ico(d), p, [0, 0, 0], r);

// ---------- modelling clay: smooth-blended SDF primitives meshed by surface nets ----------
export class Clay {
  constructor() { this.pr = []; }
  _add(d, k, col, rough, sub) { this.pr.push({ d, k, col: rgb(col || '#888888'), rough, sub }); return this; }
  /** ellipsoid */
  egg(c, r, col, { k = 0.03, rot, rough = 0.7, sub } = {}) {
    if (!Array.isArray(r)) r = [r, r, r];
    const m = rot ? new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).invert().elements : null, [a, b, e] = r, [cx, cy, cz] = c, mn = Math.min(a, b, e);
    return this._add((x, y, z) => {
      x -= cx; y -= cy; z -= cz;
      if (m) { const X = m[0] * x + m[4] * y + m[8] * z, Y = m[1] * x + m[5] * y + m[9] * z; z = m[2] * x + m[6] * y + m[10] * z; x = X; y = Y; }
      const k0 = Math.hypot(x / a, y / b, z / e), k1 = Math.hypot(x / (a * a), y / (b * b), z / (e * e)); return k1 < 1e-6 ? -mn : (k0 * (k0 - 1)) / k1;
    }, k, col, rough, sub);
  }
  /** tapered capsule a->b */
  limb(a, b, r1, r2, col, { k = 0.03, rough = 0.7, sub } = {}) {
    const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, bb = bx * bx + by * by + bz * bz || 1e-9;
    return this._add((x, y, z) => { x -= ax; y -= ay; z -= az; const h = clamp((x * bx + y * by + z * bz) / bb); return Math.hypot(x - bx * h, y - by * h, z - bz * h) - lerp(r1, r2, h); }, k, col, rough, sub);
  }
  /** chain of tapered capsules through points [x,y,z,r] */
  rope(pts, col, o) { for (let i = 0; i < pts.length - 1; i++) this.limb(pts[i].slice(0, 3), pts[i + 1].slice(0, 3), pts[i][3], pts[i + 1][3], col, o); return this; }
  raw(d, col, o = {}) { return this._add(d, o.k ?? 0.03, col, o.rough ?? 0.7, o.sub); }
  at(x, y, z) {
    let d = 1e3;
    for (const p of this.pr) {
      const e = p.d(x, y, z), k = p.k;
      if (p.sub) { const h = clamp(0.5 - (0.5 * (e + d)) / k); d = lerp(d, -e, h) + k * h * (1 - h); } else { const h = clamp(0.5 + (0.5 * (d - e)) / k); d = lerp(d, e, h) - k * h * (1 - h); }
    }
    return d;
  }
  tint(x, y, z) {
    let d = 1e3, c = [0.5, 0.5, 0.5], r = 0.7;
    for (const p of this.pr) {
      const e = p.d(x, y, z), k = p.k; if (p.sub) { const h = clamp(0.5 - (0.5 * (e + d)) / k); d = lerp(d, -e, h) + k * h * (1 - h); continue; }
      const h = clamp(0.5 + (0.5 * (d - e)) / k), hc = clamp(0.5 + (0.5 * (d - e)) / Math.min(k, 0.02)); d = lerp(d, e, h) - k * h * (1 - h); c = mixc(c, p.col, hc); r = lerp(r, p.rough, hc);
    }
    return [c[0], c[1], c[2], r];
  }
  /** surface nets. b=[minx,miny,minz,maxx,maxy,maxz]; bump(x,y,z)->height; colour(x,y,z,nx,ny,nz,c)->[r,g,b,rough?] */
  mesh(b, cell, { bump, colour, detail = 0.35, floor = true } = {}) {
    const nx = Math.ceil((b[3] - b[0]) / cell) + 1, ny = Math.ceil((b[4] - b[1]) / cell) + 1, nz = Math.ceil((b[5] - b[2]) / cell) + 1;
    const f = (x, y, z) => { const d = this.at(x, y, z); return floor ? Math.max(d, 0.002 - y) : d; }, D = new Float32Array(nx * ny * nz), id = (i, j, k) => i + nx * (j + ny * k);
    // coarse pass skips cells that are far from the surface
    const st = 3;
    for (let k = 0; k < nz; k += st) for (let j = 0; j < ny; j += st) for (let i = 0; i < nx; i += st) {
      const d = f(b[0] + (i + 1) * cell, b[1] + (j + 1) * cell, b[2] + (k + 1) * cell), far = Math.abs(d) > cell * 5;
      for (let c = k; c < Math.min(nz, k + st); c++) for (let q = j; q < Math.min(ny, j + st); q++) for (let a = i; a < Math.min(nx, i + st); a++) D[id(a, q, c)] = far ? d : f(b[0] + a * cell, b[1] + q * cell, b[2] + c * cell);
    }
    const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
    const ed = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]], v = new Float32Array(8);
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let m = 0; for (let c = 0; c < 8; c++) { v[c] = D[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) m++; } if (m === 0 || m === 8) continue;
      let x = 0, y = 0, z = 0, n = 0; for (const [p, q] of ed) if (v[p] < 0 !== v[q] < 0) { const t = v[p] / (v[p] - v[q]); x += lerp(p & 1, q & 1, t); y += lerp((p >> 1) & 1, (q >> 1) & 1, t); z += lerp(p >> 2, q >> 2, t); n++; }
      vid[id(i, j, k)] = pos.length / 3; pos.push(b[0] + (i + x / n) * cell, b[1] + (j + y / n) * cell, b[2] + (k + z / n) * cell);
    }
    const quad = (a, b2, c, d, fl) => { if (a < 0 || b2 < 0 || c < 0 || d < 0) return; if (fl) idx.push(a, c, b2, a, d, c); else idx.push(a, b2, c, a, c, d); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = D[id(i, j, k)] < 0;
      if (s !== D[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !s);
      if (s !== D[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !s);
      if (s !== D[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !s);
    }
    const N = pos.length / 3, nor = new Float32Array(N * 3), C = new Float32Array(N * 3), A = new Float32Array(N * 3), h = cell * 0.35;
    for (let i = 0; i < N; i++) {
      let x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], gx, gy, gz, l;
      for (let q = 0; q < 2; q++) {
        const d = f(x, y, z); gx = f(x + h, y, z) - f(x - h, y, z); gy = f(x, y + h, z) - f(x, y - h, z); gz = f(x, y, z + h) - f(x, y, z - h); l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
        const s = l / (2 * h) > 0.3 ? clamp(d, -cell, cell) * 0.8 : 0; x -= gx * s; y -= gy * s; z -= gz * s;
      }
      if (bump) { const e = h, b0 = bump(x, y, z), ax = (bump(x + e, y, z) - b0) / e, ay = (bump(x, y + e, z) - b0) / e, az = (bump(x, y, z + e) - b0) / e; x += gx * b0; y += gy * b0; z += gz * b0; gx -= ax; gy -= ay; gz -= az; l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; }
      pos[i * 3] = x; pos[i * 3 + 1] = floor ? Math.max(0, y) : y; pos[i * 3 + 2] = z; nor.set([gx, gy, gz], i * 3);
      let c = this.tint(x, y, z); if (colour) { const q = rgb(colour(x, y, z, gx, gy, gz, c)); c = [q[0], q[1], q[2], q[3] ?? c[3]]; }
      C.set([c[0], c[1], c[2]], i * 3); A.set([c[3], detail, 0], i * 3);
    }
    const g = geo(pos, idx, nor); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aMat', new THREE.BufferAttribute(A, 3)); return g;
  }
}

// ---------- soft voxel ambient occlusion baked into vertex colours ----------
const DIRS = (() => { const o = []; for (let i = 0; i < 20; i++) { const y = 1 - (2 * (i + 0.5)) / 20, r = Math.sqrt(1 - y * y), a = i * 2.39996; o.push([Math.cos(a) * r, y, Math.sin(a) * r]); } return o; })();
/** tint(x,y,z,nx,ny,nz,ao,c)->colour lets callers grow moss / dirt in crevices before darkening */
export function bakeAO(g, { strength = 0.75, res = 30, ground = true, reach = 7, tint } = {}) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, ix = g.index.array; g.computeBoundingBox();
  const b = g.boundingBox, sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z, cell = Math.max(sx, sy, sz) / res, W = Math.ceil(sx / cell) + 3, H = Math.ceil(sy / cell) + 3, D = Math.ceil(sz / cell) + 3, vox = new Uint8Array(W * H * D);
  const cx = (x) => Math.floor((x - b.min.x) / cell + 1), cy = (y) => Math.floor((y - b.min.y) / cell + 1), cz = (z) => Math.floor((z - b.min.z) / cell + 1);
  for (let t = 0; t < ix.length; t += 3) {
    const A = ix[t], B = ix[t + 1], C = ix[t + 2], ax = p.getX(A), ay = p.getY(A), az = p.getZ(A), ux = p.getX(B) - ax, uy = p.getY(B) - ay, uz = p.getZ(B) - az, vx = p.getX(C) - ax, vy = p.getY(C) - ay, vz = p.getZ(C) - az;
    const k = Math.max(1, Math.min(30, Math.ceil((Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / cell) * 1.4)));
    for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const s = i / k, q = j / k; vox[cx(ax + ux * s + vx * q) + W * (cy(ay + uy * s + vy * q) + H * cz(az + uz * s + vz * q))] = 1; }
  }
  for (let i = 0; i < p.count; i++) {
    const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i), ox = p.getX(i) + nx * cell * 1.4, oy = p.getY(i) + ny * cell * 1.4, oz = p.getZ(i) + nz * cell * 1.4; let occ = 0, w = 0;
    for (const d of DIRS) {
      const dt = d[0] * nx + d[1] * ny + d[2] * nz; if (dt < 0.2) continue; w += dt;
      for (let s = 0.6; s < reach; s += 1.05) {
        const y = oy + d[1] * s * cell; if (ground && y < b.min.y) { occ += dt * 0.5 * (1 - s / reach); break; }
        const X = cx(ox + d[0] * s * cell), Y = cy(y), Z = cz(oz + d[2] * s * cell); if (X < 0 || Y < 0 || Z < 0 || X >= W || Y >= H || Z >= D) break;
        if (vox[X + W * (Y + H * Z)]) { occ += dt * (1 - (s / reach) * 0.7); break; }
      }
    }
    const ao = w ? occ / w : 0;
    if (tint) { const q = tint(p.getX(i), p.getY(i), p.getZ(i), nx, ny, nz, ao, [c.getX(i), c.getY(i), c.getZ(i)]); if (q) c.setXYZ(i, q[0], q[1], q[2]); }
    const k = 1 - strength * ao; c.setXYZ(i, c.getX(i) * k, c.getY(i) * k * 0.995, c.getZ(i) * k * 0.985);
  }
  return g;
}

// ---------- fallback / utility textures ----------
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function texFrom(data, W, H, srgb) {
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
/** height array -> tangent-space normal map; rows run from v=0 upward */
export function normalFromHeight(h, W, H, strength) {
  const o = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const yu = Math.min(H - 1, y + 1) * W, yd = Math.max(0, y - 1) * W;
    for (let x = 0; x < W; x++) {
      const dx = (h[y * W + (x + 1 === W ? 0 : x + 1)] - h[y * W + (x ? x - 1 : W - 1)]) * strength, dy = (h[yu + x] - h[yd + x]) * strength, l = 1 / Math.sqrt(dx * dx + dy * dy + 1), i = (y * W + x) * 4;
      o[i] = (-dx * l * 0.5 + 0.5) * 255; o[i + 1] = (-dy * l * 0.5 + 0.5) * 255; o[i + 2] = (l * 0.5 + 0.5) * 255; o[i + 3] = 255;
    }
  }
  return texFrom(o, W, H, false);
}
/** tileable value noise with integer periods px,py: 0..1 */
export const pnoise = (x, y, px, py, s = 0) => {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), x0 = ((X % px) + px) % px, x1 = (x0 + 1) % px, y0 = ((Y % py) + py) % py, y1 = (y0 + 1) % py;
  const a = P[(x0 + s) & 255], b = P[(x1 + s) & 255];
  return lerp(lerp(P[(a + y0) & 255], P[(b + y0) & 255], u), lerp(P[(a + y1) & 255], P[(b + y1) & 255], u), v) / 255;
};
const fb = {};
export function fallback(kind) {
  if (fb[kind]) return fb[kind];
  const W = 256, h = new Float32Array(W * W), d = new Uint8Array(W * W * 4);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / W; let a = 0;
    if (kind === 'wood') { const w = pnoise(u * 3, v * 4, 3, 4, 9) * 1.4, r = Math.abs((((v * 14 + w * 1.6) % 1) + 1) % 1 - 0.5) * 2; a = 0.55 * r + 0.3 * pnoise(u * 6, v * 128, 6, 128, 3) + 0.15 * pnoise(u * 20, v * 200, 20, 200, 5); }
    else if (kind === 'clay') a = 0.5 * pnoise(u * 90, v * 90, 90, 90, 1) + 0.3 * pnoise(u * 40, v * 40, 40, 40, 7) + 0.2 * pnoise(u * 8, v * 8, 8, 8, 4);
    else if (kind === 'grit') { for (const [f, w] of [[24, 0.45], [48, 0.35], [100, 0.2]]) a += w * Math.abs(pnoise(u * f, v * f, f, f, f) * 2 - 1); a = 1 - a; }
    else for (const [f, w] of [[4, 0.3], [9, 0.25], [21, 0.2], [50, 0.15], [110, 0.1]]) a += w * pnoise(u * f, v * f, f, f, f);
    h[y * W + x] = a; const g = clamp(kind === 'wood' ? 0.5 + a * 0.5 : kind === 'clay' ? 0.8 + a * 0.2 : 0.35 + a * 0.7) * 235, i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255;
  }
  return (fb[kind] = { c: texFrom(d, W, W, true), n: normalFromHeight(h, W, W, kind === 'wood' ? 2 : kind === 'clay' ? 1.6 : 4) });
}

const avgCache = new WeakMap();
/** average linear colour of a texture, so it can be used as pure detail on top of vertex colours */
export function average(t) {
  const im = t && t.image; if (!im) return [0.4, 0.4, 0.4]; if (avgCache.has(im)) return avgCache.get(im); let r = [0.4, 0.4, 0.4];
  try {
    let d; if (im.data) d = im.data; else { const c = canvas(32, 32), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, 32, 32); d = x.getImageData(0, 0, 32, 32).data; }
    const s = [0, 0, 0], st = Math.max(4, Math.floor(d.length / 4 / 1024) * 4); let n = 0;
    for (let i = 0; i < d.length; i += st, n++) for (let k = 0; k < 3; k++) { const v = d[i + k] / 255; s[k] += v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    r = s.map((v) => Math.max(0.02, v / n));
  } catch (e) { /* unreadable image: keep the default */ }
  avgCache.set(im, r); return r;
}

/** Vertex-coloured, triplanar-detailed material. kind picks textures; the texture only adds variation
 *  (it is divided by its own mean) so colours stay under artistic control. hue keeps some texture hue. */
export function propMaterial(tex = {}, kind = 'rock', { scale = 1, normal = 1, contrast = 0.8, hue = 0.35, side = THREE.FrontSide, physical = null } = {}) {
  const f = () => fallback({ rock: 'stone', wood: 'wood', clay: 'clay' }[kind] || 'grit'), t = tex || {}, c = t[kind + '_c'] || f().c, n = t[kind + '_n'] || f().n, a = average(c);
  const m = physical ? new THREE.MeshPhysicalMaterial({ vertexColors: true, side, ...physical }) : new THREE.MeshStandardMaterial({ vertexColors: true, side });
  if (c.colorSpace === THREE.NoColorSpace) { c.colorSpace = THREE.SRGBColorSpace; c.needsUpdate = true; }
  const U = { tpC: { value: c }, tpN: { value: n }, tpInv: { value: new THREE.Vector3(1 / a[0], 1 / a[1], 1 / a[2]) }, tpK: { value: new THREE.Vector4(1 / scale, normal, contrast, hue) }, uWet: { value: 0 } };
  m.userData.uWet = U.uWet;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aMat; varying vec3 vTp; varying vec3 vTn; varying vec3 vMat;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMat=aMat; vTp=mix(position,position.yxz,aMat.z); vTn=mix(normal,normal.yxz,aMat.z);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vTp; varying vec3 vTn; varying vec3 vMat; uniform sampler2D tpC; uniform sampler2D tpN; uniform vec3 tpInv; uniform vec4 tpK; uniform float uWet; uniform mat3 normalMatrix;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 tpW=pow(abs(normalize(vTn))+1e-3,vec3(5.)); tpW/=tpW.x+tpW.y+tpW.z; vec3 tpP=vTp*tpK.x; vec2 tpX=tpP.zy+vec2(.37,.11), tpY=tpP.xz, tpZ=tpP.xy+vec2(.71,.53);
      vec3 tpT=(texture2D(tpC,tpX).rgb*tpW.x+texture2D(tpC,tpY).rgb*tpW.y+texture2D(tpC,tpZ).rgb*tpW.z)*tpInv;
      float tpL=dot(tpT,vec3(.3,.55,.15)); tpT=mix(vec3(tpL),tpT,tpK.w); diffuseColor.rgb*=max(vec3(.05),mix(vec3(1.),tpT,tpK.z*vMat.y))*(1.-.42*uWet);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(vMat.x+(1.-tpL)*.12*vMat.y,.04,1.); roughnessFactor=mix(roughnessFactor,roughnessFactor*.42,uWet);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 a=texture2D(tpN,tpX).xy*2.-1., b=texture2D(tpN,tpY).xy*2.-1., c=texture2D(tpN,tpZ).xy*2.-1.; vec3 d=vec3(0.,a.y,a.x)*tpW.x+vec3(b.x,0.,b.y)*tpW.y+vec3(c.xy,0.)*tpW.z; d=mix(d,d.yxz,vMat.z);
        normal=normalize(normal+normalMatrix*d*tpK.y*vMat.y); }`);
  };
  m.customProgramCacheKey = () => 'prop-v1'; return m;
}

/** two-sided leaf material that never flips the normal, so thin leaves light softly from both sides */
export function foliageMaterial(roughness = 0.7) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0')); };
  m.customProgramCacheKey = () => 'foliage-v1'; return m;
}

/** Adds a snow cover to every opaque material under obj (call before first render) and returns setSnow(v 0..1).
 *  Only a uniform changes, so it can be animated every frame. amount scales cover; lift raises 'soil-surface'. */
export function addSnow(obj, { amount = 1, lift = 0, minY = -1 } = {}) {
  const u = { value: 0 }, seen = new Set();
  obj.traverse((o) => { if (!o.isMesh || o.name === 'water' || o.name === 'glow' || o.name === 'koi') return; const m = o.material; if (seen.has(m)) return; seen.add(m); patch(m, m.userData.snowK ?? amount, o.name === 'soil-surface' ? lift : 0); });
  function patch(m, k, up) {
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m)(), K = { value: k }, L = { value: up }, Y = { value: minY };
    m.onBeforeCompile = (s, r) => {
      prev.call(m, s, r); Object.assign(s.uniforms, { uSnow: u, uSnowK: K, uSnowL: L, uSnowY: Y });
      s.vertexShader = 'varying vec3 vSn; uniform float uSnow; uniform float uSnowL;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vSn=position;
        #ifdef USE_INSTANCING
        vSn=(instanceMatrix*vec4(position,1.)).xyz;
        #endif
        transformed.y+=uSnow*uSnowL;`);
      s.fragmentShader = `varying vec3 vSn; uniform float uSnow; uniform float uSnowK; uniform float uSnowY;
        float snH(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
        float snN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(snH(i),snH(i+vec2(1.,0.)),f.x),mix(snH(i+vec2(0.,1.)),snH(i+vec2(1.,1.)),f.x),f.y); }\n` + s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float snow=0.;
        if(uSnow>.001){
          vec2 q=vSn.xz+vSn.y*.37; float n=.5*snN(q*5.+3.1)+.32*snN(q*13.)+.18*snN(q*41.);
          float up=inverseTransformDirection(normalize(mix(normal,nonPerturbedNormal,.6)),viewMatrix).y;
          snow=smoothstep(0.,.22,uSnow*uSnowK*1.25-n*.95)*smoothstep(.3,.68,up+.1*(n-.5))*step(uSnowY,vSn.y);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.74,.785,.845)*(.92+.14*n),snow*.97); roughnessFactor=mix(roughnessFactor,.82,snow); metalnessFactor*=1.-snow;
          normal=normalize(mix(normal,nonPerturbedNormal,snow*.75));
        }`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat*=1.-snow;
        #endif`);
    };
    m.customProgramCacheKey = () => key + '|snow1';
  }
  return (v) => { u.value = clamp(v); };
}

export function mesh(g, m) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; return o; }

/** Free geometries, materials and the textures a prop made for itself (never the shared tex.*) */
export function disposeObject(obj) {
  if (!obj) return; if (obj.parent) obj.parent.remove(obj);
  obj.traverse((o) => {
    if (o.isInstancedMesh) o.dispose(); if (o.geometry) o.geometry.dispose();
    for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) { for (const t of m.userData.own || []) t.dispose(); m.dispose(); }
  });
}
export { THREE };
