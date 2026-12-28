// Rośliny, drzewa, skały i kłody. Każda funkcja zwraca listę części { geo, mat } do instancjonowania.
import * as THREE from 'three';
import { loft, ball, rod, merge, paint, lin, mixc, mulc, xf, blade, card, setSway, rockGeo, boulderGeo } from '../core/geo.js';
import { foliageMaterial, leafTexture, propMaterial } from '../core/materials.js';
import * as T from '../core/textures.js';
import { rng, noise3, smooth, noise2 } from '../core/noise.js';

const TAU = Math.PI * 2;
const C = lin;

/** Zestaw materiałów roślinnych jednej sceny – tworzone na żądanie i współdzielone. */
export class PlantKit {
  constructor(U) {
    this.U = U;
    this.m = new Map();
  }

  get(key, fn) {
    if (!this.m.has(key)) this.m.set(key, fn());
    return this.m.get(key);
  }

  tex(key, fn) {
    return this.get(`t-${key}`, () => leafTexture(fn()));
  }

  solid(far = 60, sway = 1) {
    return this.get(`solid-${far}-${sway}`, () => foliageMaterial(this.U, { far, sway }));
  }

  leaf(key, fn, far = 90, sway = 1) {
    return this.get(`leaf-${key}-${far}-${sway}`, () => foliageMaterial(this.U, { map: this.tex(key, fn), far, sway }));
  }

  bark(key, fn, mossy = 0, far = 400) {
    return this.get(`bark-${key}-${mossy}-${far}`, () =>
      propMaterial(this.U, { map: this.get(`tb-${key}`, () => T.toTexture(fn(), { aniso: 4 })), mossy, far }));
  }

  rock(mossy = 0, far = 400) {
    return this.get(`rock-${mossy}-${far}`, () => propMaterial(this.U, { map: this.get('tb-rock', () => T.toTexture(T.rockCanvas())), mossy, far, solid: !mossy }));
  }
}

// ------------------------------------------------------------------ Galapagos
const padLeaf = (len, wid, thick, dir, at, roll, tint) => {
  const g = ball([wid / 2, len / 2, thick / 2], 8);
  // jajowaty kształt: szerszy u góry
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / (len / 2);
    p.setX(i, p.getX(i) * (1 + y * 0.18));
  }
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / wid + 0.5, p.getY(i) / len + 0.5);
  g.computeVertexNormals();
  paint(g, tint);
  g.translate(0, len / 2 - 0.02, 0);
  xf(g, { r: [dir[0], roll, dir[1]] });
  g.translate(...at);
  return g;
};

function growPads(r, { at, len, wid, depth, out, fruits, spread = 0.75, a0 = 0 }) {
  const grow = (pos, tiltX, tiltZ, roll, L, W, d) => {
    const k = 0.82 + r() * 0.35;
    const tint = d === 0 ? [0.86 * k, 0.74 * k, 0.55 * k] : [k * (1 + r() * 0.12), k, k * 0.92];
    out.push(padLeaf(L, W, L * 0.17, [tiltX, tiltZ], pos, roll, tint));
    const q = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(tiltX, roll, tiltZ, 'YXZ'));
    const rx = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(tiltX, roll, tiltZ, 'YXZ'));
    if (d >= depth) {
      const n = 1 + ((r() * 3) | 0);
      for (let i = 0; i < n; i++) {
        const s = (i - (n - 1) / 2) * 0.32;
        const e = pos.map((v, j) => v + q.getComponent(j) * L * (0.97 - Math.abs(s) * 0.2) + rx.getComponent(j) * s * W);
        const f = paint(ball([0.035, 0.05, 0.035], 6, { p: e }), r() < 0.25 ? '#d8b32e' : r() < 0.5 ? '#9a4a3a' : '#7f9a4c');
        fruits.push(f);
      }
      return;
    }
    const n = d === 0 ? 3 : r() < 0.6 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const s = n === 1 ? r.range(-0.3, 0.3) : (i / (n - 1) - 0.5) * 2;
      const e = pos.map((v, j) => v + q.getComponent(j) * L * (0.93 - Math.abs(s) * 0.2) + rx.getComponent(j) * s * W * 0.36);
      const nl = L * r.range(0.78, 0.98);
      grow(e, tiltX + r.range(-0.3, 0.3), tiltZ - s * spread * r.range(0.5, 1), roll + r.range(-0.9, 0.9), nl, nl * r.range(0.62, 0.74), d + 1);
    }
  };
  grow(at, r.range(-0.12, 0.12), a0, r() * TAU, len, wid, 0);
}

/** size: 'drzewo' | 'krzak' | 'niska' */
export function opuntia(K, size, seed) {
  const r = rng(seed);
  const pads = [];
  const extra = [];
  const mats = [];
  if (size === 'drzewo') {
    const H = 2.3;
    const trunk = loft(
      [
        { p: [0, -0.2, 0], rx: 0.34, ry: 0.34 },
        { p: [0, 0.25, 0], rx: 0.22, ry: 0.22 },
        { p: [0.04, H * 0.6, 0], rx: 0.18, ry: 0.18 },
        { p: [0, H, 0.02], rx: 0.17, ry: 0.17 },
        { p: [0, H + 0.2, 0.02], rx: 0.05, ry: 0.05 },
      ],
      { radial: 10, sub: 3, up: [0, 0, 1], uv: [2, 2], color: () => [1, 1, 1] },
    );
    mats.push({ geo: trunk, mat: K.bark('opuntia', T.barkOpuntia) });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + r() * 0.4;
      const t = i < 2 ? 0 : 1;
      const lean = i < 2 ? 0.25 : 0.95;
      const y = t ? H * 0.8 + r() * 0.3 : H;
      const base = [Math.cos(a) * 0.12, y, -Math.sin(a) * 0.12];
      const tmp = [];
      const tf = [];
      growPads(r, { at: [0, 0, 0], len: 0.72, wid: 0.46, depth: 2, out: tmp, fruits: tf, a0: -lean });
      for (const g of tmp) pads.push(xf(xf(g, { r: [0, a, 0] }), { p: base }));
      for (const g of tf) extra.push(xf(xf(g, { r: [0, a, 0] }), { p: base }));
    }
  } else {
    const n = size === 'krzak' ? 3 : 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r();
      const L = size === 'krzak' ? 0.66 : 0.42;
      const tmp = [];
      const tf = [];
      growPads(r, { at: [0, -0.06, 0], len: L, wid: L * 0.68, depth: size === 'krzak' ? 2 : 1, out: tmp, fruits: tf, a0: i === 0 ? 0 : -r.range(0.45, 0.85) });
      for (const g of tmp) pads.push(xf(g, { r: [0, a, 0] }));
      for (const g of tf) extra.push(xf(g, { r: [0, a, 0] }));
    }
  }
  const padMat = K.get('pad', () => foliageMaterial(K.U, { map: null, far: 120, sway: 0, soft: false, side: THREE.FrontSide }));
  if (!padMat.map) {
    padMat.map = K.get('tb-pad', () => T.toTexture(T.padCanvas()));
    padMat.needsUpdate = true;
  }
  mats.push({ geo: merge(pads), mat: padMat });
  mats.push({ geo: merge(extra), mat: K.solid(45, 0) });
  return mats;
}

/** Leżące człony opuncji – porcja jedzenia. */
export function fallenPadsGeometry(seed = 1) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + r() * 0.5;
    const L = r.range(0.34, 0.46);
    const p = padLeaf(L, L * 0.7, L * 0.16, [0, 0], [0, 0, 0], 0, [1, 1, 1]);
    g.push(xf(p, { r: [Math.PI / 2 - 0.12, a, 0], p: [Math.sin(a) * 0.05, 0.05 + i * 0.022, Math.cos(a) * 0.05] }));
  }
  return merge(g);
}

export function opuntiaFruitGeometry() {
  const out = [];
  for (const [x, z, y, c] of [[0, 0, 0.05, '#a63a3a'], [0.11, 0.05, 0.045, '#c0533a'], [-0.06, 0.1, 0.045, '#b5923a'], [0.04, -0.1, 0.05, '#9a3040']]) {
    out.push(paint(ball([0.05, 0.05, 0.068], 8, { p: [x, y, z], r: [0, x * 20, 0.2] }), (px, py, pz) => mulc(C(c), 0.8 + noise3(px * 40, py * 40, pz * 40) * 0.5)));
    out.push(paint(ball([0.024, 0.024, 0.01], 6, { p: [x, y + 0.005, z + 0.064], r: [0, x * 20, 0] }), '#5f3b22'));
  }
  return merge(out);
}

/** Kaktus świecznikowy (Jasminocereus). */
export function candelabra(K, seed) {
  const r = rng(seed);
  const g = [];
  const col = (x, y, z) => mulc(mixc(C('#40562f'), C('#7d8f4e'), 0.4 + noise3(x * 5, y * 3, z * 5) * 0.8), 0.95);
  const rib = (f, a) => 1 + 0.12 * Math.cos(a * 9);
  const colm = (p0, p1, p2, R) => loft([{ p: p0, rx: R, ry: R }, { p: p1, rx: R * 1.05, ry: R * 1.05 }, { p: p2, rx: R, ry: R }, { p: [p2[0], p2[1] + R * 0.7, p2[2]], rx: R * 0.3, ry: R * 0.3 }], { radial: 18, sub: 4, up: [0, 0, 1], color: col, mod: rib });
  g.push(colm([0, -0.2, 0], [0, 1.5, 0], [0.03, 3.2, 0], 0.2));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + r() * 0.5;
    const y = r.range(0.7, 1.4);
    const d = r.range(0.42, 0.62);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    g.push(colm([Math.cos(a) * 0.1, y, Math.sin(a) * 0.1], [x, y + 0.32, z], [x * 1.05, y + r.range(1, 1.9), z * 1.05], 0.14));
  }
  return [{ geo: merge(g), mat: K.solid(200, 0) }];
}

/** Krzew liściasty z kart; arch = tunel (schronienie). */
export function shrub(K, { seed = 1, r: R = 0.8, h = 0.8, n = 46, tint = [1, 1, 1], key = 'krzew', far = 70, branches = true }) {
  const r = rng(seed);
  const cards = [];
  const wood = [];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const q = Math.sqrt(r());
    const el = Math.acos(q * 0.96);
    const rr = r.range(0.62, 0.94);
    const p = [Math.cos(a) * Math.cos(el) * R * rr, Math.sin(el) * h * rr + 0.06, Math.sin(a) * Math.cos(el) * R * rr];
    const s = r.range(0.5, 0.78) * R;
    const k = 0.55 + 0.55 * (p[1] / h) + r.range(-0.1, 0.12);
    const g = card({ p, w: s, h: s, rot: [r.range(-0.7, 0.2) - el * 0.4, Math.PI / 2 - a + r.range(-0.8, 0.8), r() * TAU], center: [0, -0.1 * h, 0], tint: tint.map((v) => v * k), upBias: 0.45 });
    cards.push(setSway(g, (x, y) => Math.max(0, y) * 0.35));
  }
  if (branches)
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + r();
      wood.push(rod([Math.cos(a) * 0.05, -0.05, Math.sin(a) * 0.05], [Math.cos(a) * R * 0.6, h * 0.6, Math.sin(a) * R * 0.6], 0.022 * (1 + R), 0.008, { radial: 4, color: () => C('#5b4631') }));
    }
  const out = [{ geo: merge(cards), mat: K.leaf(key, LEAF[key], far) }];
  if (wood.length) out.push({ geo: merge(wood), mat: K.solid(35, 0) });
  return out;
}

const LEAF = {
  krzew: () => T.leafCluster('krzew', { col: '#66863a', len: 25, wid: 10, n: 10, seed: 4 }),
  bagienny: () => T.leafCluster('bagienny', { col: '#557a34', len: 34, wid: 13, n: 8, seed: 6 }),
  las: () => T.leafCluster('las', { col: '#5f8a36', len: 30, wid: 13, n: 9, seed: 7 }),
};

/** Suchy, szary krzew bezlistny (palo santo zimą, suche gałęzie). */
export function dryShrub(K, seed, s = 1) {
  const r = rng(seed);
  const g = [];
  const grow = (p, a, e, len, rad, d) => {
    const q = [p[0] + Math.cos(a) * Math.cos(e) * len, p[1] + Math.sin(e) * len, p[2] + Math.sin(a) * Math.cos(e) * len];
    const c = mixc(C('#6b5f52'), C('#a39787'), r());
    g.push(rod(p, q, rad, rad * 0.62, { radial: d < 1 ? 5 : 3, color: () => c }));
    if (d >= 3) return;
    const n = d === 0 ? 3 : 2;
    for (let i = 0; i < n; i++) grow(q, a + r.range(-1.1, 1.1), Math.min(1.4, e + r.range(-0.45, 0.35)), len * r.range(0.62, 0.85), rad * 0.62, d + 1);
  };
  for (let i = 0; i < 5; i++) grow([0, -0.05, 0], (i / 5) * TAU + r(), r.range(0.7, 1.25), 0.34 * s, 0.03 * s, 0);
  return [{ geo: merge(g), mat: K.solid(70, 0) }];
}

/** Kępa trawy. */
export function grass(K, { seed = 1, n = 16, h = 0.45, w = 0.03, c0 = '#6d5a30', c1 = '#cdb56e', lean = 0.55, spread = 0.12, seg = 2, seeds: sd = 0, far = 42, sway = 1 }) {
  const r = rng(seed);
  const a0 = C(c0);
  const a1 = C(c1);
  const g = [];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const q = Math.sqrt(r()) * spread;
    const hh = h * r.range(0.6, 1.1);
    const k = r.range(0.8, 1.2);
    const b = blade({ base: [Math.cos(a) * q, -0.03, Math.sin(a) * q], h: hh, w: w * r.range(0.8, 1.3), a: a + r.range(-0.6, 0.6), lean: lean * r.range(0.35, 1.25), seg, c0: mulc(a0, k), c1: mulc(a1, k) });
    g.push(setSway(b, (x, y) => Math.max(0, y) * 0.9));
  }
  for (let i = 0; i < sd; i++) {
    const a = r() * TAU;
    const hh = h * r.range(1.15, 1.45);
    const e = [Math.cos(a) * hh * 0.3, hh * 0.92, Math.sin(a) * hh * 0.3];
    g.push(setSway(rod([0, 0, 0], e, 0.006, 0.004, { radial: 3, color: () => a1 }), (x, y) => y * 0.9));
    g.push(setSway(paint(ball([0.016, 0.085, 0.016], 5, { p: [e[0] * 1.04, e[1] + 0.05, e[2] * 1.04], r: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3] }), mulc(a1, 0.85)), (x, y) => y * 0.9));
  }
  return [{ geo: merge(g), mat: K.solid(far, sway) }];
}

export function rock(K, seed, { detail = 3, squash = 0.72, rough = 0.42, mossy = 0, color, far = 400 } = {}) {
  return [{ geo: rockGeo({ seed, detail, squash, rough, color }), mat: K.rock(mossy, far) }];
}

/** Głaz wulkaniczny; każdy seed to inna bryła. */
export function boulder(K, seed, { far = 400, ...o } = {}) {
  return [{ geo: boulderGeo({ seed, ...o }), mat: K.rock(0, far) }];
}

// ------------------------------------------------------------------ Polska i moczary – brzeg i woda
export function cattails(K, { seed = 1, n = 11, h = 2.1, heads = 3, far = 85, plume = 0, brown = 0.12 }) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const q = Math.sqrt(r()) * 0.26;
    const hh = h * r.range(0.62, 1.05);
    const dry = r() < brown;
    const c0 = dry ? C('#6a5a2e') : C('#33501f');
    const c1 = dry ? C('#a08a4c') : mixc(C('#7fa044'), C('#5f8a36'), r());
    g.push(setSway(blade({ base: [Math.cos(a) * q, -0.4, Math.sin(a) * q], h: hh + 0.4, w: 0.058, a: a + r.range(-0.8, 0.8), lean: r.range(0.08, 0.42), seg: 4, c0, c1, up: 0.45 }), (x, y) => Math.max(0, y) * 0.26));
  }
  for (let i = 0; i < heads; i++) {
    const a = (i / heads) * TAU + r();
    const q = r.range(0.04, 0.2);
    const hh = h * r.range(0.86, 1.08);
    const x = Math.cos(a) * q;
    const z = Math.sin(a) * q;
    const lx = x * 1.7;
    const lz = z * 1.7;
    const S = (o) => setSway(o, (px, y) => Math.max(0, y) * 0.26);
    g.push(S(rod([x, -0.3, z], [lx, hh, lz], 0.014, 0.01, { radial: 4, color: () => C('#7d8c46') })));
    if (i < plume) {
      for (let k = 0; k < 9; k++) g.push(S(paint(ball([0.012, 0.09, 0.02], 4, { p: [lx + r.range(-0.05, 0.05), hh + 0.02 + k * 0.034, lz + r.range(-0.05, 0.05)], r: [r.range(-0.5, 0.5), 0, r.range(-0.6, 0.2)] }), mixc(C('#8d6b4c'), C('#c4a57f'), r()))));
    } else {
      g.push(S(loft([{ p: [lx, hh - 0.02, lz], rx: 0.02, ry: 0.02 }, { p: [lx, hh + 0.02, lz], rx: 0.043, ry: 0.043 }, { p: [lx, hh + 0.27, lz], rx: 0.043, ry: 0.043 }, { p: [lx, hh + 0.31, lz], rx: 0.015, ry: 0.015 }], { radial: 7, sub: 1, up: [0, 0, 1], color: () => C('#5c3218') })));
      g.push(S(rod([lx, hh + 0.3, lz], [lx, hh + 0.48, lz], 0.007, 0.003, { radial: 3, color: () => C('#a88b52') })));
    }
  }
  return [{ geo: merge(g), mat: K.solid(far, 1) }];
}

export function fern(K, { seed = 1, n = 10, len = 0.95, tint = [1, 1, 1], far = 60 }) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r.range(-0.25, 0.25);
    const L = len * r.range(0.75, 1.1);
    const p = new THREE.PlaneGeometry(L, L * 0.42, 6, 1);
    p.rotateX(-Math.PI / 2);
    p.translate(L / 2, 0, 0);
    const P = p.attributes.position;
    const lift = r.range(0.75, 1.25);
    for (let k = 0; k < P.count; k++) {
      const t = P.getX(k) / L;
      const e = lift * (1 - t * 0.35);
      P.setX(k, L * t * Math.cos(e * (1 - t * 0.55)) * 0.96);
      P.setY(k, L * (Math.sin(lift) * t - 0.85 * t * t * Math.sin(lift) * 0.72) - Math.abs(P.getZ(k)) * 0.12);
    }
    p.computeVertexNormals();
    const N = p.attributes.normal;
    for (let k = 0; k < N.count; k++) {
      const v = new THREE.Vector3(N.getX(k) * 0.35, Math.abs(N.getY(k)) + 0.55, N.getZ(k) * 0.35).normalize();
      N.setXYZ(k, v.x, v.y, v.z);
    }
    const k = r.range(0.78, 1.15);
    paint(p, (x, y) => tint.map((v) => v * k * (0.6 + Math.min(0.5, y * 0.9))));
    xf(p, { r: [0, a, 0] });
    g.push(setSway(p, (x, y, z) => Math.hypot(x, z) * 0.35));
  }
  return [{ geo: merge(g), mat: K.leaf('paproc', () => T.frond('paproc', { col: '#6f9c3e', serr: true, wid: 7, len: 56, pairs: 21, droop: 0.2 }), far) }];
}

const lilyPad = (R, notch, cTop, wob) => {
  const n = 14;
  const pos = [0, 0, 0];
  const col = [...cTop];
  const uv = [0.5, 0.5];
  const nor = [0, 1, 0];
  const idx = [];
  for (let i = 0; i <= n; i++) {
    const a = notch + (i / n) * (TAU - notch * 2);
    pos.push(Math.cos(a) * R, 0.012 + Math.sin(a * 3 + wob) * 0.008, Math.sin(a) * R);
    col.push(...mulc(cTop, 0.72 + (i % 2) * 0.16));
    uv.push(0.5, 0.5);
    nor.push(0, 1, 0);
    if (i < n) idx.push(0, i + 2, i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
};

/** Grzybienie / grążele: liście na tafli (y=0), łodygi w dół do `depth`. */
export function lilies(K, { seed = 1, n = 7, flower = 'biala', depth = 4, R = 1.5, far = 90, size = 0.36, raised = 0 }) {
  const r = rng(seed);
  const g = [];
  const place = [];
  for (let i = 0; i < n * 6 && place.length < n; i++) {
    const a = r() * TAU;
    const q = Math.sqrt(r()) * R;
    const s = size * r.range(0.72, 1.2);
    const x = Math.cos(a) * q;
    const z = Math.sin(a) * q;
    if (place.some((p) => Math.hypot(p.x - x, p.z - z) < (p.s + s) * 0.85)) continue;
    place.push({ x, z, s });
  }
  const stem = (x, y, z, c) => rod([x, y, z], [x * 0.3, -depth, z * 0.3], 0.013, 0.02, { radial: 4, sub: 1, color: () => C(c) });
  place.forEach((p, i) => {
    const up = i < raised ? r.range(0.12, 0.3) : 0.012 + i * 0.0015;
    const c = mixc(C('#48712c'), C('#86a544'), r());
    g.push(xf(lilyPad(p.s, 0.16, r() < 0.12 ? C('#8b7138') : c, r() * 9), { r: [up > 0.1 ? 0.25 : 0, r() * TAU, 0], p: [p.x, up, p.z] }));
    g.push(stem(p.x, up, p.z, '#6d7a3a'));
  });
  if (flower) {
    for (let k = 0; k < 2; k++) {
      const a = r() * TAU;
      const p = [Math.cos(a) * R * 0.5, flower === 'biala' ? 0.04 : 0.14, Math.sin(a) * R * 0.5];
      if (flower === 'biala') {
        for (let ring = 0; ring < 3; ring++)
          for (let i = 0; i < 8; i++) {
            const b = (i / 8) * TAU + ring * 0.4;
            const e = 0.35 + ring * 0.42;
            g.push(xf(paint(ball([0.034, 0.012, 0.095], 6, { p: [0, 0, 0.085] }), (x, y, z) => mixc(C('#f7f3ee'), C('#edc3cf'), z < 0.04 ? 0.6 : 0)), { r: [-e, b, 0], p }));
          }
        g.push(paint(ball([0.035, 0.03, 0.035], 7, { p: [p[0], p[1] + 0.045, p[2]] }), '#e6b72c'));
      } else {
        g.push(paint(ball([0.07, 0.06, 0.07], 9, { p }), (x, y) => (y > p[1] + 0.035 ? C('#c79a22') : C('#ecc62f'))));
        g.push(stem(p[0], p[1], p[2], '#6f8a3a'));
      }
    }
  }
  return [{ geo: merge(g), mat: K.solid(far, 0.05) }];
}

export function duckweed(K, { seed = 1, R = 1.1, far = 90 }) {
  const p = new THREE.PlaneGeometry(R * 2, R * 2);
  p.rotateX(-Math.PI / 2);
  p.rotateY(seed);
  p.translate(0, 0.01, 0);
  paint(p, [1, 1, 1]);
  const i = seed % T.DUCKWEED_KINDS;
  const mat = R < 0.6 ? duckweedFoodMaterial(K, far) : K.leaf(`rzesa-${i}`, () => T.duckweedPatch(i), far, 0);
  mat.map.anisotropy = 8; // tafla jest oglądana pod małym kątem
  return [{ geo: p, mat }];
}
export const duckweedFoodMaterial = (K, far = 90) => K.leaf('rzesa-kepka', T.duckweedTuft, far, 0);
export const duckweedFoodGeometry = () => {
  const p = new THREE.PlaneGeometry(0.75, 0.75);
  p.rotateX(-Math.PI / 2);
  return paint(p.translate(0, 0.022, 0), [1.2, 1.18, 0.95]);
};

/** Kaczeniec (knieć błotna). */
export function marigoldGeometry(seed = 1) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * TAU + r.range(-0.2, 0.2);
    const q = r.range(0.12, 0.34);
    const y = r.range(0.1, 0.34) * (1.25 - q);
    const x = Math.cos(a) * q;
    const z = Math.sin(a) * q;
    g.push(rod([x * 0.2, -0.04, z * 0.2], [x, y, z], 0.009, 0.007, { radial: 3, color: () => C('#5d8a34') }));
    g.push(xf(lilyPad(r.range(0.085, 0.135), 0.22, mixc(C('#3f7a2c'), C('#74a840'), r()), i), { r: [r.range(-0.2, 0.55), a + Math.PI, 0], p: [x, y, z] }));
  }
  for (let i = 0; i < 7; i++) {
    const a = r() * TAU;
    const q = r.range(0.04, 0.22);
    const y = r.range(0.38, 0.52);
    const p = [Math.cos(a) * q, y, Math.sin(a) * q];
    g.push(rod([p[0] * 0.3, 0, p[2] * 0.3], p, 0.008, 0.006, { radial: 3, color: () => C('#6a9a3a') }));
    for (let k = 0; k < 5; k++) g.push(xf(paint(ball([0.032, 0.01, 0.042], 6, { p: [0, 0, 0.042] }), '#f3c51b'), { r: [-0.45, (k / 5) * TAU, 0], p }));
    g.push(paint(ball([0.022, 0.014, 0.022], 6, { p: [p[0], p[1] + 0.014, p[2]] }), '#d69a12'));
  }
  return merge(g).scale(1.05, 1.05, 1.05);
}

/** Podwodne: rogatek (karty) i rdestnica (wstęgi). */
export function weed(K, { seed = 1, h = 1.2, n = 5, far = 40, tint = [1, 1, 1] }) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const q = r() * 0.3;
    const hh = h * r.range(0.55, 1.1);
    const b = r() * Math.PI;
    for (const o of [0, Math.PI / 2]) {
      const c = card({ p: [Math.cos(a) * q, 0, Math.sin(a) * q], w: hh * 0.36, h: hh, rot: [r.range(-0.12, 0.12), b + o, r.range(-0.15, 0.15)], center: [0, -1, 0], tint: tint.map((v) => v * r.range(0.8, 1.15)), pivot: 0 });
      g.push(setSway(c, (x, y) => Math.max(0, y) * 0.9));
    }
  }
  return [{ geo: merge(g), mat: K.leaf('rogatek', T.waterWeed, far, 1.1) }];
}
export function pondweed(K, { seed = 1, h = 1.1, far = 40, c0 = '#3f4f1f', c1 = '#8ba045' }) {
  const r = rng(seed);
  const g = [];
  for (let s = 0; s < 4; s++) {
    const a = r() * TAU;
    const x = Math.cos(a) * 0.16;
    const z = Math.sin(a) * 0.16;
    const hh = h * r.range(0.6, 1.1);
    g.push(setSway(rod([x, -0.05, z], [x * 1.6, hh, z * 1.6], 0.01, 0.006, { radial: 3, sub: 4, color: () => C(c0) }), (px, y) => y));
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const b = blade({ base: [x * (1 + 0.6 * t), hh * t, z * (1 + 0.6 * t)], h: 0.24 * (1.2 - t * 0.5), w: 0.075, a: i * 2.4 + s, lean: 1.4, seg: 3, c0: C(c0), c1: mulc(C(c1), r.range(0.8, 1.2)) });
      g.push(setSway(b, (px, y) => y));
    }
  }
  return [{ geo: merge(g), mat: K.solid(far, 0.8) }];
}

// ------------------------------------------------------------------ drzewa
const barkCol = () => [1, 1, 1];

/** Drzewo iglaste/liściaste. Zwraca [pień+gałęzie, korona]. */
export function pine(K, seed) {
  const r = rng(seed);
  const H = r.range(17, 21);
  const R = r.range(0.42, 0.56);
  const lx = r.range(-0.6, 0.6);
  const wood = [
    loft(
      [
        { p: [0, -0.6, 0], rx: R * 1.75, ry: R * 1.75 },
        { p: [0, 0.5, 0], rx: R * 1.12, ry: R * 1.12 },
        { p: [lx * 0.3, H * 0.4, 0], rx: R * 0.86, ry: R * 0.86 },
        { p: [lx, H * 0.8, 0], rx: R * 0.5, ry: R * 0.5 },
        { p: [lx, H, 0], rx: 0.06, ry: 0.06 },
      ],
      { radial: 10, sub: 3, up: [0, 0, 1], uv: [2, 9], color: (x, y) => mixc([1, 1, 1], [1.55, 1.05, 0.72], smooth(H * 0.35, H * 0.7, y)), mod: (f, a) => (f < 0.2 ? 1 + 0.12 * Math.cos(a * 5 + seed) * (1 - f * 5) : 1) },
    ),
  ];
  const cards = [];
  const cc = [lx, H * 0.72, 0];
  for (let i = 0; i < 17; i++) {
    const t = i / 16;
    const y = H * (0.5 + t * 0.48);
    const a = i * 2.4 + r();
    const L = (3.3 - t * 2.2) * r.range(0.75, 1.1);
    const e = [lx * 0.9 + Math.cos(a) * L, y + L * 0.12, Math.sin(a) * L];
    wood.push(rod([lx * 0.9, y - 0.2, 0], e, 0.09, 0.03, { radial: 4, color: () => [1.3, 0.95, 0.7] }));
    for (let k = 0; k < 6; k++) {
      const q = 0.34 + k * 0.15;
      const s = r.range(1.9, 2.7) * (1.1 - t * 0.35);
      const p = [lx * 0.9 + Math.cos(a) * L * q + r.range(-0.4, 0.4), y + L * 0.12 * q + r.range(-0.1, 0.4), Math.sin(a) * L * q + r.range(-0.4, 0.4)];
      cards.push(setSway(card({ p, w: s, h: s, rot: [r.range(-1.5, -0.7) + (k % 2) * 0.8, r() * TAU, r() * TAU], center: cc, tint: mulc([1, 1, 1], 0.62 + t * 0.35 + r() * 0.2), upBias: 0.5 }), 0.25));
    }
  }
  // suche kikuty na pniu
  for (let i = 0; i < 5; i++) {
    const y = H * r.range(0.2, 0.48);
    const a = r() * TAU;
    wood.push(rod([lx * 0.4, y, 0], [lx * 0.4 + Math.cos(a) * 0.9, y + 0.1, Math.sin(a) * 0.9], 0.04, 0.01, { radial: 3, color: () => [0.8, 0.75, 0.7] }));
  }
  return [
    { geo: merge(wood), mat: K.bark('pine', T.barkPine, 0.35), trunk: true },
    { geo: merge(cards), mat: K.leaf('igly', T.needleTuft, 400, 1), crown: true },
  ];
}

export function birch(K, seed) {
  const r = rng(seed);
  const H = r.range(13, 16);
  const R = r.range(0.24, 0.32);
  const lx = r.range(-1.4, 1.4);
  const lz = r.range(-1, 1);
  const axis = (t) => [lx * t * t, H * t, lz * t * t];
  const wood = [
    loft(
      [0, 0.04, 0.35, 0.7, 1].map((t, i) => {
        const p = axis(t);
        if (!i) p[1] = -0.5;
        const q = R * [1.6, 1.08, 0.85, 0.5, 0.08][i];
        return { p, rx: q, ry: q };
      }),
      { radial: 9, sub: 3, up: [0, 0, 1], uv: [1, 5], color: (x, y) => (y < 0.7 ? mixc([0.25, 0.22, 0.2], [1, 1, 1], y / 0.7) : [1, 1, 1]) },
    ),
  ];
  const cards = [];
  for (let i = 0; i < 20; i++) {
    const t = 0.36 + (i / 19) * 0.62;
    const b = axis(t);
    const a = i * 2.4 + r();
    const L = (3 - t * 1.9) * r.range(0.8, 1.15);
    const e = [b[0] + Math.cos(a) * L, b[1] + L * 0.5, b[2] + Math.sin(a) * L];
    wood.push(rod(b, e, 0.05, 0.015, { radial: 3, color: () => [0.55, 0.5, 0.48] }));
    for (let k = 0; k < 6; k++) {
      const q = 0.25 + k * 0.17;
      const s = r.range(1.6, 2.6);
      cards.push(
        setSway(
          card({ p: [b[0] + Math.cos(a) * L * q + r.range(-0.3, 0.3), b[1] + L * 0.5 * q - s * 0.25, b[2] + Math.sin(a) * L * q + r.range(-0.3, 0.3)], w: s * 0.85, h: s * 1.15, rot: [r.range(-0.2, 0.2), r() * TAU, r.range(-0.15, 0.15)], center: [b[0], H * 0.6, b[2]], tint: mulc([1, 1, 1], 0.7 + r() * 0.45), upBias: 0.5 }),
          0.55,
        ),
      );
    }
  }
  return [
    { geo: merge(wood), mat: K.bark('birch', T.barkBirch), trunk: true },
    { geo: merge(cards), mat: K.leaf('brzoza', T.birchSpray, 400, 1), crown: true },
  ];
}

export function spruce(K, seed) {
  const r = rng(seed);
  const H = r.range(13, 18);
  const wood = [loft([{ p: [0, -0.5, 0], rx: 0.5, ry: 0.5 }, { p: [0, 1, 0], rx: 0.34, ry: 0.34 }, { p: [0, H, 0], rx: 0.04, ry: 0.04 }], { radial: 7, sub: 3, up: [0, 0, 1], uv: [2, 7], color: () => [0.8, 0.8, 0.8] })];
  const cards = [];
  const n = 58;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = H * (0.1 + t * 0.89);
    const a = i * 2.4 + r() * 0.5;
    const L = (3.7 * (1 - t) + 0.5) * r.range(0.85, 1.1);
    for (const flat of [1, 0]) {
      const c = card({ p: [L * 0.55, flat ? 0 : -L * 0.12, 0], w: L * 1.2, h: L * (flat ? 0.95 : 0.6), rot: [flat ? -Math.PI / 2 : 0, 0, 0], center: [0, -1.4, 0], tint: mulc([1, 1, 1], 0.62 + t * 0.35 + r() * 0.2) });
      xf(c, { r: [0, 0, -0.34 + t * 0.2] });
      xf(c, { r: [0, -a, 0], p: [0, y, 0] });
      cards.push(setSway(c, 0.2));
    }
  }
  return [
    { geo: merge(wood), mat: K.bark('pine', T.barkPine, 0.35), trunk: true },
    { geo: merge(cards), mat: K.leaf('swierk', () => T.needleBranch('swierk', { col: '#4b6d42', seed: 3 }), 400, 0.6), crown: true },
  ];
}

export function willow(K, seed) {
  const r = rng(seed);
  const H = 9;
  const wood = [loft([{ p: [0, -0.5, 0], rx: 0.9, ry: 0.9 }, { p: [0.1, 1.2, 0], rx: 0.55, ry: 0.55 }, { p: [0.3, 4, 0.2], rx: 0.45, ry: 0.45 }, { p: [0.2, 5.4, 0.1], rx: 0.2, ry: 0.2 }], { radial: 9, sub: 3, up: [0, 0, 1], uv: [2, 3], color: () => [0.85, 0.85, 0.8] })];
  const cards = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + r() * 0.3;
    const L = r.range(1.6, 4.2);
    const e = [Math.cos(a) * L, H - L * 0.42 + r(), Math.sin(a) * L];
    wood.push(rod([0.25, 4.4, 0.1], e, 0.14, 0.03, { radial: 4, color: () => [0.8, 0.8, 0.75] }));
    for (let k = 0; k < 6; k++) {
      const q = 0.45 + r() * 0.65;
      const h = r.range(3.2, 5.6);
      cards.push(setSway(card({ p: [e[0] * q + r.range(-0.5, 0.5), 4.4 + (e[1] - 4.4) * q - h * 0.36, e[2] * q + r.range(-0.5, 0.5)], w: 1.9, h, rot: [0, r() * TAU, 0], center: [0, 4, 0], tint: mulc([1.05, 1.12, 0.9], 0.7 + r() * 0.45), upBias: 0.6 }), (x, y) => (e[1] - y) * 0.16));
    }
  }
  return [
    { geo: merge(wood), mat: K.bark('pine', T.barkPine, 0.35), trunk: true },
    { geo: merge(cards), mat: K.leaf('brzoza', T.birchSpray, 400, 1), crown: true },
  ];
}

/** Cypryśnik błotny: żłobkowana, rozszerzona podstawa, pierzaste gałęzie i oplątwa. */
/** lod: 0 – drzewa na mapie, 1 – uproszczone drzewa tła za skarpą. */
export function cypress(K, seed, lod = 0) {
  const r = rng(seed);
  const H = r.range(17, 22);
  const R = r.range(0.62, 0.86);
  const lobes = 7 + ((r() * 3) | 0);
  const ph = r() * 6;
  const wood = [
    loft(
      [
        { p: [0, -4.2, 0], rx: R * 3.3, ry: R * 3.3 },
        { p: [0, -0.4, 0], rx: R * 2.45, ry: R * 2.45 },
        { p: [0, 1.2, 0], rx: R * 1.62, ry: R * 1.62 },
        { p: [0, 3.4, 0], rx: R * 1.08, ry: R * 1.08 },
        { p: [r.range(-0.3, 0.3), H * 0.55, 0], rx: R * 0.72, ry: R * 0.72 },
        { p: [r.range(-0.5, 0.5), H, 0], rx: 0.1, ry: 0.1 },
      ],
      {
        radial: lod ? 11 : 24, sub: lod ? 1 : 3, up: [0, 0, 1], uv: [4, 9], color: (x, y) => mulc([1, 1, 1], 0.78 + smooth(0, 6, y) * 0.3),
        mod: (f, a) => {
          const k = Math.max(0, 1 - f * 2.0);
          return 1 + k * (0.24 * Math.abs(Math.cos((a * lobes) / 2 + ph)) - 0.1 + 0.05 * Math.sin(a * 3 + ph));
        },
      },
    ),
  ];
  const cards = [];
  const moss = [];
  for (let i = 0; i < 17; i++) {
    const t = i / 16;
    const y = H * (0.36 + t * 0.6);
    const a = i * 2.4 + r() * 0.7;
    const L = (5 - t * 3.6) * r.range(0.75, 1.1);
    const e = [Math.cos(a) * L, y + L * 0.1, Math.sin(a) * L];
    if (!lod) wood.push(rod([0, y - 0.3, 0], e, 0.13, 0.03, { radial: 4, color: () => [0.85, 0.85, 0.85] }));
    for (let k = 0; k < 7; k++) {
      const q = 0.3 + k * 0.13;
      const s = r.range(2.0, 3.0) * (1.08 - t * 0.3);
      const flat = k % 3 !== 0;
      const c = card({ p: [Math.cos(a) * L * q + r.range(-0.6, 0.6), y + L * 0.1 * q + r.range(-0.25, 0.45), Math.sin(a) * L * q + r.range(-0.6, 0.6)], w: s, h: s * 0.75, rot: [flat ? -1.0 + r.range(-0.45, 0.45) : r.range(-0.4, 0.1), r() * TAU, r.range(-0.5, 0.2)], center: [0, y - 2.4, 0], tint: mulc([1, 1, 1], 0.6 + t * 0.3 + r() * 0.3), upBias: 0.6 });
      cards.push(setSway(c, 0.25));
    }
    if (t < 0.8)
      for (let k = 0; k < 2; k++) {
        const q = r.range(0.35, 0.95);
        const h = r.range(1.4, 3);
        moss.push(setSway(card({ p: [Math.cos(a) * L * q, y + L * 0.1 * q + 0.05, Math.sin(a) * L * q], w: h * 0.45, h, rot: [0, r() * TAU, 0], center: [0, y, 0], tint: mulc([1, 1, 1], 0.7 + r() * 0.4), pivot: 1, upBias: 0.4 }), (x, yy) => (y + 0.5 - yy) * 0.3));
      }
  }
  return [
    { geo: merge(wood), mat: K.bark('cypress', T.barkCypress, 0.55), trunk: true },
    { geo: merge(cards), mat: K.leaf('cyprys', () => T.needleBranch('cyprys', { col: '#7a9a4c', nl: 13, twigs: 13, density: 20, lw: 2.2, seed: 9 }), 400, 0.8), crown: true },
    { geo: merge(moss), mat: K.leaf('oplatwa', T.mossStrands, 130, 1), crown: true, noShadow: true },
  ];
}

/** Pneumatofory („kolana”) cypryśnika – kępa. */
export function knees(K, seed, n = 4) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + r() * 0.8;
    const q = i === 0 ? 0 : r.range(0.45, 0.9);
    const h = r.range(0.65, 1.55) * (i ? 0.75 : 1.1);
    const x = Math.cos(a) * q;
    const z = Math.sin(a) * q;
    const w = 0.13 + h * 0.1;
    g.push(loft([{ p: [x, -0.8, z], rx: w * 2.1, ry: w * 2.1 }, { p: [x, 0.02, z], rx: w * 1.45, ry: w * 1.45 }, { p: [x + r.range(-0.04, 0.04), h * 0.55, z], rx: w * 0.72, ry: w * 0.72 }, { p: [x, h * 0.92, z], rx: w * 0.52, ry: w * 0.52 }, { p: [x, h, z], rx: w * 0.2, ry: w * 0.2 }], {
      radial: 14, sub: 4, up: [0, 0, 1], uv: [1.4, h * 0.8], mod: (f, b) => 1 + (0.16 * Math.cos(b * 5 + i) * (1 - f) + 0.05 * Math.sin(f * 14)), color: (px, y) => mixc([0.8, 0.72, 0.66], [1.35, 1.0, 0.85], smooth(0, h, y)),
    }));
  }
  return [{ geo: merge(g), mat: K.bark('cypress', T.barkCypress, 0.35) }];
}

export function pistiaGeometry(seed = 1) {
  const r = rng(seed);
  const g = [];
  for (let ring = 0; ring < 3; ring++) {
    const n = 7 - ring;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + ring * 0.5 + r() * 0.2;
      const L = [0.26, 0.2, 0.13][ring];
      const p = new THREE.PlaneGeometry(L * 0.85, L, 4, 3);
      p.translate(0, L / 2, 0);
      const P = p.attributes.position;
      for (let k = 0; k < P.count; k++) {
        const t = P.getY(k) / L;
        P.setX(k, P.getX(k) * (0.35 + 0.75 * Math.sin(Math.min(1, t * 0.95) * 1.75)));
        P.setZ(k, Math.cos((P.getX(k) / L) * 9) * 0.012 + t * t * 0.03);
      }
      p.computeVertexNormals();
      paint(p, (x, y, z) => mulc(mixc(C('#5f8f35'), C('#a3c763'), y / L), 0.88 + 0.16 * Math.cos((x / L) * 22)));
      g.push(xf(p, { r: [[1.25, 0.8, 0.35][ring], a, 0], p: [Math.sin(a) * 0.02, 0.01 + ring * 0.015, Math.cos(a) * 0.02] }));
    }
  }
  for (let i = 0; i < 7; i++) g.push(rod([0, 0, 0], [r.range(-0.12, 0.12), -r.range(0.2, 0.45), r.range(-0.12, 0.12)], 0.006, 0.002, { radial: 3, color: () => C('#8a7d55') }));
  const m = merge(g);
  const N = m.attributes.normal;
  for (let i = 0; i < N.count; i++) if (N.getY(i) < 0) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  return m;
}
export const pistia = (K, seed, far = 60) => [{ geo: pistiaGeometry(seed), mat: K.solid(far, 0) }];

/** Strzałkowate liście (Peltandra). */
export function arum(K, seed) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + r();
    const h = r.range(0.55, 1.05);
    const x = Math.cos(a) * 0.3;
    const z = Math.sin(a) * 0.3;
    g.push(setSway(rod([x * 0.2, -0.05, z * 0.2], [x, h, z], 0.018, 0.01, { radial: 4, color: () => C('#5d8038') }), (px, y) => y * 0.3));
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.36);
    sh.quadraticCurveTo(0.17, 0.1, 0.14, -0.2);
    sh.quadraticCurveTo(0.06, -0.1, 0, 0);
    sh.quadraticCurveTo(-0.06, -0.1, -0.14, -0.2);
    sh.quadraticCurveTo(-0.17, 0.1, 0, 0.36);
    const p = new THREE.ShapeGeometry(sh, 4);
    paint(p, (px, py) => mulc(mixc(C('#3d6e2a'), C('#82ab4c'), 0.4 + Math.abs(px) * 3), 1.05));
    xf(p, { r: [1.0, Math.PI / 2 - a, 0], p: [x, h, z] });
    const N = p.attributes.normal;
    for (let k = 0; k < N.count; k++) N.setXYZ(k, Math.cos(a) * 0.3, 0.92, Math.sin(a) * 0.3);
    g.push(setSway(p, () => h * 0.3));
  }
  return [{ geo: merge(g), mat: K.solid(55, 1) }];
}

// ------------------------------------------------------------------ kłody, korzenie, karcze
/** Kłoda od a do b; zwraca siatki (nieinstancjonowane). */
export function logGeometry({ a, b, r: R = 0.5, seed = 1, stubs = 4, hollow = false }) {
  const rr = rng(seed);
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const n = 5;
  const secs = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = A.clone().lerp(B, t);
    const w = R * (1 - t * 0.12) * rr.range(0.94, 1.05);
    secs.push({ p: [p.x + (i % n ? rr.range(-0.05, 0.05) : 0), p.y, p.z + (i % n ? rr.range(-0.05, 0.05) : 0)], rx: w, ry: w });
  }
  const jag = (f, q) => 1 + 0.05 * Math.cos(q * 9 + seed) + 0.035 * Math.cos(q * 23) + noise2(q * 3 + seed, f * L * 0.8) * 0.06;
  const parts = [loft(secs, { radial: 18, sub: 4, uv: [2.2, L * 0.36], color: () => [1, 1, 1], mod: jag, cap: false })];
  for (const [P, D, s] of [[A, -1, secs[0].rx], [B, 1, secs[n].rx]]) {
    const dir = B.clone().sub(A).normalize().multiplyScalar(D);
    const q = P.clone().addScaledVector(dir, hollow ? -0.5 : -0.12);
    parts.push(loft([{ p: q.toArray(), rx: s * (hollow ? 0.72 : 0.1), ry: s * (hollow ? 0.72 : 0.1) }, { p: P.clone().addScaledVector(dir, 0.0).toArray(), rx: s * 1.0, ry: s * 1.0 }], { radial: 18, sub: 1, uv: [1, 0.3], mod: (f, w) => jag(0, w), color: (x, y, z, f) => mulc([1.25, 1.1, 0.9], hollow ? 0.25 + f * 0.8 : 1.05 - f * 0.25), cap: true }));
    const last = parts[parts.length - 1];
    // widoczne od zewnątrz: odwróć nawinięcie dla końca A
    if (D === 1) {
      const ix = last.index.array;
      for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
      const N = last.attributes.normal;
      for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
    } else {
      const N = last.attributes.normal;
      const ix = last.index.array;
      for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
      for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
    }
  }
  const dir = B.clone().sub(A).normalize();
  const sideV = new THREE.Vector3(0, 1, 0).cross(dir).normalize();
  for (let i = 0; i < stubs; i++) {
    const t = rr.range(0.12, 0.9);
    const s = i % 2 ? 1 : -1;
    const p = A.clone().lerp(B, t).addScaledVector(sideV, s * R * 0.75).add(new THREE.Vector3(0, R * 0.35, 0));
    const e = p.clone().addScaledVector(sideV, s * rr.range(0.35, 0.8)).addScaledVector(dir, rr.range(0.1, 0.5)).add(new THREE.Vector3(0, rr.range(0.3, 0.75), 0));
    const base = p.clone().addScaledVector(sideV, -s * R * 0.4).add(new THREE.Vector3(0, -R * 0.2, 0));
    parts.push(loft([{ p: base.toArray(), rx: 0.2, ry: 0.2 }, { p: p.toArray(), rx: 0.13, ry: 0.13 }, { p: e.toArray(), rx: 0.075, ry: 0.075 }], { radial: 7, sub: 2, uv: [1, 0.6], color: () => [1.05, 1, 0.92] }));
  }
  return merge(parts);
}

/** Wijący się korzeń wzdłuż punktów. */
export function rootGeometry(pts, r0, r1, seed = 1) {
  const secs = pts.map((p, i) => {
    const q = r0 + ((r1 - r0) * i) / (pts.length - 1);
    return { p, rx: q, ry: q };
  });
  return loft(secs, { radial: 8, sub: 4, uv: [1, pts.length * 0.6], color: () => [0.95, 0.9, 0.82], mod: (f, a) => 1 + 0.1 * Math.sin(a * 3 + seed + f * 6) });
}

/** Spękany karcz z korzeniami (początek układu przy ziemi). */
export function stumpGeometry(seed = 1, s = 1) {
  const r = rng(seed);
  const g = [
    loft([{ p: [0, -0.3, 0], rx: 0.72, ry: 0.72 }, { p: [0, 0.25, 0], rx: 0.46, ry: 0.46 }, { p: [0, 0.8, 0], rx: 0.36, ry: 0.36 }, { p: [0.03, 1.35, 0], rx: 0.34, ry: 0.34 }], {
      radial: 20, sub: 4, up: [0, 0, 1], uv: [2, 1], cap: false, color: () => [1, 1, 1], mod: (f, a) => 1 + 0.12 * Math.cos(a * 6 + seed) * (1.2 - f),
    }),
  ];
  const P = g[0].attributes.position;
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i);
    if (y > 0.75) {
      const a = Math.atan2(P.getZ(i), P.getX(i));
      P.setY(i, y - ((y - 0.75) / 0.6) * (0.28 + 0.26 * Math.sin(a * 4 + seed) + 0.12 * Math.sin(a * 11)));
    }
  }
  g[0].computeVertexNormals();
  g.push(paint(ball([0.33, 0.1, 0.33], 10, { p: [0, 0.62, 0] }), [0.2, 0.17, 0.14]));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + r() * 0.4;
    const L = r.range(0.9, 1.5);
    const c = Math.cos(a);
    const q = Math.sin(a);
    g.push(rootGeometry([[c * 0.2, 0.34, q * 0.2], [c * 0.62, 0.16, q * 0.62], [c * L * 0.8, -0.02 + r() * 0.06, q * L * 0.8 + r.range(-0.15, 0.15)], [c * L * 1.1, -0.35, q * L * 1.1]], 0.17, 0.05, i));
  }
  const m = merge(g);
  m.scale(s, s, s);
  return m;
}

/** Suche liście na ziemi. */
export function litter(K, seed = 1) {
  const r = rng(seed);
  const g = [];
  for (let i = 0; i < 7; i++) {
    const s = r.range(0.05, 0.1);
    const p = new THREE.CircleGeometry(s, 6);
    p.scale(1, 0.6, 1);
    p.rotateX(-Math.PI / 2 + r.range(-0.3, 0.3));
    paint(p, mixc(C('#5a3a1c'), C('#b0823a'), r()));
    const N = p.attributes.normal;
    for (let k = 0; k < N.count; k++) N.setXYZ(k, 0, 1, 0);
    g.push(xf(p, { r: [0, r() * TAU, 0], p: [r.range(-0.5, 0.5), 0.02 + r() * 0.015, r.range(-0.5, 0.5)] }));
  }
  return [{ geo: merge(g), mat: K.solid(22, 0) }];
}
