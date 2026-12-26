// Modele kryjówek. Każda ma wejście, kierunek „na zewnątrz” i punkt wewnątrz.
import * as P from '../models/plants.js';
import * as T from '../core/textures.js';
import { merge, paint, loft, xf, card, setSway, blade, lin, mixc, ball, rod, rockGeo } from '../core/geo.js';
import { rng } from '../core/noise.js';

const TAU = Math.PI * 2;

/** Rejestruje schronienie: (x,z) środek kryjówki, dir – kąt wejścia (na zewnątrz), d – odległość wejścia od środka. */
function register(w, { name, x, z, dir, d, y, hide = 0.2 }) {
  const ex = x + Math.sin(dir) * d;
  const ez = z + Math.cos(dir) * d;
  const s = {
    name,
    x: ex,
    z: ez,
    y: y ?? w.height(ex, ez),
    dir,
    inside: { x: x + Math.sin(dir) * hide, z: z + Math.cos(dir) * hide },
    out: { x: x + Math.sin(dir) * (d + 0.7), z: z + Math.cos(dir) * (d + 0.7) },
    icon: { x: x + Math.sin(dir) * (d - 0.55), z: z + Math.cos(dir) * (d - 0.55) },
  };
  w.shelters.push(s);
  w.clear(x, z, 1.7);
  w.clear(ex, ez, 2);
  w.clear(s.out.x + Math.sin(dir) * 1.4, s.out.z + Math.cos(dir) * 1.4, 1.7);
  return s;
}

/** Ścianki kryjówki jako kolizje – łuk z przerwą na wejście. */
function arcColliders(w, x, z, dir, R, r, top, gap = 0.75, n = 9) {
  for (let i = 0; i < n; i++) {
    const a = dir + gap + ((TAU - gap * 2) * i) / (n - 1);
    w.addCollider(x + Math.sin(a) * R, z + Math.cos(a) * R, r, top);
  }
}

const dark = [0.045, 0.036, 0.028];
/** Ciemne wnętrze kryjówki: otwarta z przodu czasza, w której widać odpoczywającego żółwia. */
function cave(size, seg, p) {
  const g = paint(ball(size, seg, { p }), (x, y, z) => dark.map((v) => v * (1 + Math.max(0, y) * 0.7)));
  const ix = g.index.array;
  const P = g.attributes.position;
  const out = [];
  for (let i = 0; i < ix.length; i += 3) {
    const z = (P.getZ(ix[i]) + P.getZ(ix[i + 1]) + P.getZ(ix[i + 2])) / 3;
    if (z < p[2] + size[2] * 0.42) out.push(ix[i + 1], ix[i], ix[i + 2]);
  }
  g.setIndex(out);
  const N = g.attributes.normal;
  for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  return g;
}

/** Kopuła z krzewu z ciemnym tunelem (Galapagos). */
export function bushShelter(w, x, z, dir) {
  const r = rng((x * 13 + z * 7) | 0);
  const y = w.height(x, z);
  const cards = [];
  const wood = [];
  for (let i = 0; i < 190; i++) {
    const a = r() * TAU;
    const el = Math.acos(Math.sqrt(r()) * 0.97);
    let k = Math.atan2(Math.sin(a), Math.cos(a));
    const p = [Math.sin(a) * Math.cos(el) * 1.95, Math.sin(el) * 1.55 + 0.1, Math.cos(a) * Math.cos(el) * 1.95];
    if (Math.abs(k) < 0.52 && p[1] < 1.05) continue; // wejście w +Z
    const s = r.range(0.7, 1.05);
    const t = 0.42 + 0.5 * (p[1] / 1.6) + r.range(-0.1, 0.12);
    cards.push(setSway(card({ p, w: s, h: s, rot: [r.range(-0.8, 0.1) - el * 0.4, a + r.range(-0.7, 0.7), r() * TAU], center: [0, -0.3, 0], tint: [t * 0.92, t, t * 0.9] }), 0.3));
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const b = [s * (0.75 + i * 0.16), -0.1, 1.75 - i * 0.22];
      wood.push(loft([{ p: b, rx: 0.06, ry: 0.06 }, { p: [s * (0.66 + i * 0.1), 0.55, 1.5 - i * 0.2], rx: 0.045, ry: 0.045 }, { p: [s * 0.2, 1.12 + i * 0.05, 1.25 - i * 0.2], rx: 0.03, ry: 0.03 }], { radial: 5, sub: 3, color: () => lin('#6b5238') }));
    }
  const hollow = cave([1.25, 1.05, 1.5], 14, [0, 0.05, 0]);
  const at = [{ x, y, z, ry: dir, s: 1 }];
  w.scatter([{ geo: merge(cards), mat: w.K.leaf('krzew-schron', () => T.leafCluster('krzew', { col: '#6f9438', len: 25, wid: 10, n: 10, seed: 4 }), 160) }], at, { cast: true, tint: 0 });
  w.scatter([{ geo: merge([...wood, hollow]), mat: w.K.solid(160, 0) }], at, { cast: false, tint: 0 });
  arcColliders(w, x, z, dir, 1.55, 0.42, y + 1.4);
  return register(w, { name: 'gęsty krzew', x, z, dir, d: 2.0, hide: 0.35 });
}

/** Wgłębienie w bazaltowej skale (Galapagos). */
export function rockShelter(w, x, z, dir) {
  const y = w.height(x, z);
  const g = [];
  const R = (seed, s, p, ry) => g.push(xf(rockGeo({ seed, detail: 3, squash: 0.9, rough: 0.4 }), { s, p, r: [0, ry, 0] }));
  R(3, [1.0, 1.7, 1.7], [-1.55, 0.35, 0.05], 0.3);
  R(5, [1.0, 1.8, 1.7], [1.55, 0.35, 0.0], 1.2);
  R(8, [2.2, 1.9, 1.0], [0, 0.4, -1.5], 0.1);
  R(11, [2.3, 0.85, 1.8], [0, 1.6, -0.15], 0.5);
  const floor = paint(ball([1.4, 0.04, 1.6], 10, { p: [0, 0.03, -0.1] }), dark);
  w.scatter([{ geo: merge(g), mat: w.K.rock(0) }], [{ x, y, z, ry: dir, s: 1 }], { cast: true, tint: 0.03 });
  w.scatter([{ geo: floor, mat: w.K.solid(160, 0) }], [{ x, y, z, ry: dir, s: 1 }], { tint: 0 });
  arcColliders(w, x, z, dir, 1.7, 0.62, y + 2.2, 0.85, 8);
  return register(w, { name: 'wgłębienie w skale', x, z, dir, d: 1.9, hide: 0.35 });
}

/** Nora spleciona z trzcin przy brzegu (Polska). */
export function reedShelter(w, x, z, dir) {
  const r = rng((x * 5 + z * 11) | 0);
  const y = w.height(x, z);
  const g = [];
  // łuki z suchych łodyg nad wejściem i dalej w głąb
  for (let i = 0; i < 120; i++) {
    const t = r();
    const zz = 1.35 - t * 2.5;
    const R = (1.05 - t * 0.18) * r.range(0.92, 1.18);
    const off = r.range(-0.5, 0.5);
    const a0 = r.range(-0.15, 0.5);
    const a1 = a0 + r.range(1.2, 2.4);
    const pts = [];
    for (let k = 0; k <= 4; k++) {
      const a = a0 + ((a1 - a0) * k) / 4;
      pts.push({ p: [Math.cos(a) * R, Math.sin(a) * R * 1.02, zz + off * (k / 4 - 0.5)], rx: 0.022, ry: 0.022 });
    }
    const c = mixc(lin('#5d4526'), lin('#b0935a'), r());
    g.push(loft(pts, { radial: 4, sub: 2, color: () => c, cap: false }));
  }
  for (let i = 0; i < 70; i++) {
    const a = 0.45 + r() * (TAU - 0.9);
    const q = r.range(1.05, 1.9);
    const c0 = lin('#33501f');
    const c1 = mixc(lin('#7fa044'), lin('#a48d50'), r() * 0.8);
    const h = r.range(1.5, 2.5);
    g.push(setSway(blade({ base: [Math.sin(a) * q, -0.1, Math.cos(a) * q], h, w: 0.06, a: r() * TAU, lean: r.range(0.1, 0.4), seg: 3, c0, c1, up: 0.5 }), (px, py) => Math.max(0, py) * 0.22));
  }
  const hollow = cave([0.98, 1.0, 1.35], 12, [0, 0, -0.1]);
  g.push(hollow);
  w.scatter([{ geo: merge(g), mat: w.K.solid(160, 1) }], [{ x, y, z, ry: dir, s: 1 }], { cast: true, tint: 0, reflect: true });
  const ct = [];
  for (let i = 0; i < 9; i++) {
    const a = dir + 0.8 + (i / 8) * (TAU - 1.6);
    const q = r.range(1.6, 2.2);
    const px = x + Math.sin(a) * q;
    const pz = z + Math.cos(a) * q;
    ct.push({ x: px, y: w.height(px, pz), z: pz, ry: r() * TAU, s: r.range(0.85, 1.15) });
  }
  w.scatter(P.cattails(w.K, { seed: 41, plume: 1 }), ct, { cast: true, reflect: true, far: 90 });
  arcColliders(w, x, z, dir, 1.35, 0.34, y + 1.3, 0.8, 9);
  return register(w, { name: 'nora w trzcinach', x, z, dir, d: 1.7, hide: 0.35 });
}

/** Jama pod korzeniami na zamulonym dnie (Polska – pod wodą; Ameryka – błoto pod pniem). */
export function rootShelter(w, x, z, dir, { name, trunk = true, bark = 'cypress', scale = 1 } = {}) {
  const r = rng((x * 3 + z * 17) | 0);
  const y = w.height(x, z);
  const g = [];
  const fan = 15;
  for (let i = 0; i < fan; i++) {
    const a = 0.62 + (i / (fan - 1)) * (TAU - 1.24);
    const R = r.range(1.45, 1.95);
    const sx = Math.sin(a);
    const cz = Math.cos(a);
    g.push(P.rootGeometry([[sx * 0.22, 1.55, cz * 0.22 - 0.3], [sx * 0.85, 1.12 + r() * 0.25, cz * 0.85 - 0.15], [sx * R * 0.86, 0.5 + r() * 0.2, cz * R * 0.86], [sx * R, -0.25, cz * R]], 0.2, 0.08, i));
  }
  for (const s of [-1, 1]) g.push(P.rootGeometry([[s * 0.1, 1.55, -0.2], [s * 0.55, 1.3, 0.8], [s * 0.98, 0.7, 1.35], [s * 1.1, -0.25, 1.5]], 0.2, 0.09, s + 3));
  if (trunk)
    g.push(loft([{ p: [0, 1.15, -0.25], rx: 1.25, rt: 1.25, rb: 1.25 }, { p: [0, 1.5, -0.25], rx: 0.95, ry: 0.95 }, { p: [0, 2.1, -0.25], rx: 0.62, ry: 0.62 }, { p: [0.1, 3.2, -0.3], rx: 0.5, ry: 0.5 }], { radial: 16, sub: 3, up: [0, 0, 1], uv: [2, 1.4], color: () => [1, 1, 1], mod: (f, a) => 1 + 0.12 * Math.cos(a * 6) * (1 - f) }));
  else {
    // zatopiony pień leżący na splątanych korzeniach, dno zasypane mułem
    g.push(P.logGeometry({ a: [-2.7, 1.32, -0.75], b: [2.5, 1.62, -0.35], r: 0.74, seed: 6, stubs: 4 }));
    g.push(P.rootGeometry([[-1.5, -0.2, 1.05], [-1.0, 0.95, 1.1], [0, 1.32, 1.0], [1.0, 1.0, 1.1], [1.55, -0.2, 0.95]], 0.17, 0.13, 71));
    for (let i = 0; i < 7; i++) g.push(P.rootGeometry([[-1.1 + i * 0.36, 1.35, -0.2], [-1.0 + i * 0.33, 1.42, 0.45], [-0.9 + i * 0.3, 1.18 + (i % 2) * 0.12, 1.05]], 0.13, 0.07, 80 + i));
  }
  const hollow = cave([1.2, 1.12, 1.3], 12, [0, 0.05, -0.12]);
  w.scatter([{ geo: merge(g), mat: w.K.bark(bark, bark === 'log' ? T.barkLog : T.barkCypress, 0.6) }], [{ x, y, z, ry: dir, s: scale }], { cast: true, tint: 0.03, reflect: true });
  w.scatter([{ geo: hollow, mat: w.K.solid(160, 0) }], [{ x, y, z, ry: dir, s: scale }], { tint: 0 });
  arcColliders(w, x, z, dir, 1.55 * scale, 0.36, y + 1.9 * scale, 0.72, 10);
  return register(w, { name, x, z, dir, d: 1.95 * scale, hide: 0.35 });
}

/** Powalony pień z tarczą korzeni na płyciźnie (Ameryka) – wejście pod korzeniami. */
export function fallenTrunkShelter(w, x, z, dir) {
  const r = rng((x * 9 + z) | 0);
  const y = w.height(x, z);
  const g = [];
  // pień biegnie w prawo od wejścia (lokalnie +X), pusty w środku przy korzeniach
  g.push(P.logGeometry({ a: [0.75, 1.0, -0.45], b: [6.4, 0.35, -1.6], r: 0.92, seed: 4, stubs: 5 }));
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * TAU;
    if (Math.sin(a) < -0.82) continue;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const R = r.range(1.35, 2.1);
    g.push(P.rootGeometry([[0.5 + 0.0, 1.0 + s * 0.35, -0.4 + c * 0.35], [-0.05, 1.05 + s * R * 0.55, -0.3 + c * R * 0.55], [-0.45, 0.9 + s * R * 0.9, -0.2 + c * R * 0.9 + r.range(-0.2, 0.2)], [-0.8 - r() * 0.4, 0.8 + s * R * 1.1, -0.1 + c * R * 1.15]], 0.2, 0.035, i));
  }
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    const a = 0.75 + t * (TAU - 1.5);
    g.push(P.rootGeometry([[0.3, 1.75, -0.4], [Math.sin(a) * 0.9, 1.45, Math.cos(a) * 0.9 - 0.2], [Math.sin(a) * 1.5, 0.7, Math.cos(a) * 1.45], [Math.sin(a) * 1.7, -0.3, Math.cos(a) * 1.65]], 0.22, 0.09, i + 30));
  }
  g.push(P.rootGeometry([[-1.45, -0.3, 1.1], [-1.05, 0.95, 1.15], [0, 1.5, 1.15], [1.05, 1.0, 1.1], [1.5, -0.3, 1.0]], 0.15, 0.13, 77));
  g.push(loft([{ p: [0, 1.12, -0.25], rx: 1.3, ry: 1.3 }, { p: [0.1, 1.55, -0.3], rx: 0.9, ry: 0.9 }, { p: [0.2, 1.9, -0.3], rx: 0.3, ry: 0.3 }], { radial: 14, sub: 3, up: [0, 0, 1], uv: [2, 1], color: () => [0.95, 0.9, 0.85] }));
  const hollow = cave([1.25, 1.12, 1.3], 12, [0, 0.05, -0.12]);
  w.scatter([{ geo: merge(g), mat: w.K.bark('log', T.barkLog, 0.7) }], [{ x, y, z, ry: dir, s: 1 }], { cast: true, tint: 0.02, reflect: true });
  w.scatter([{ geo: hollow, mat: w.K.solid(160, 0) }], [{ x, y, z, ry: dir, s: 1 }], { tint: 0 });
  arcColliders(w, x, z, dir, 1.55, 0.36, y + 1.9, 0.75, 10);
  // pień jako łańcuch kolizji
  for (let i = 0; i < 7; i++) {
    const lx = 1.3 + i * 0.82;
    const lz = -0.55 - (i / 6) * 1.05;
    w.addCollider(x + Math.cos(dir) * lx + Math.sin(dir) * lz, z - Math.sin(dir) * lx + Math.cos(dir) * lz, 0.86, y + 1.8);
  }
  return register(w, { name: 'jama pod korzeniami', x, z, dir, d: 1.95, hide: 0.35 });
}
void rod;
