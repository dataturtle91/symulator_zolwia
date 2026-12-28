// Polska: las mieszany, leśny staw ze starorzeczem, trzcinowiska, lilie i powalone pnie.
import { World } from './world.js';
import * as P from '../models/plants.js';
import * as A from '../models/animals.js';
import { fox as foxModel } from '../models/fox.js';
import { stork as storkModel } from '../models/stork.js';
import * as T from '../core/textures.js';
import { reedShelter, rootShelter } from './shelters.js';
import { fbm2, noise2, smooth, clamp, rng } from '../core/noise.js';
import { lin, mixc, mulc, merge, xf } from '../core/geo.js';

const OX = [[17, 15], [30, 11], [38, -3], [34, -18], [21, -28], [5, -31]];
function segDist(x, z) {
  let m = 1e9;
  for (let i = 0; i < OX.length - 1; i++) {
    const [ax, az] = OX[i];
    const [bx, bz] = OX[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    m = Math.min(m, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return m;
}
const smin = (a, b, k) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return b + (a - b) * h - k * h * (1 - h);
};
/** Odległość ze znakiem od brzegu: <0 woda. */
export function shore(x, z) {
  const e1 = (Math.hypot(x / 25, (z - 9) / 17) - 1) * 18;
  const e2 = segDist(x, z) - 5.4;
  const e3 = Math.hypot(x + 33, z + 24) - 8.5;
  return smin(smin(e1, e2, 4), e3, 3) + noise2(x * 0.13, z * 0.13) * 1.3;
}
export function heightFn(x, z) {
  const d = shore(x, z);
  let h;
  if (d > 0) h = 0.06 + 0.62 * (1 - Math.exp(-d / 2.4)) + 0.022 * d + fbm2(x * 0.09, z * 0.09, 3) * 1.5 * smooth(2, 12, d) + fbm2(x * 0.3, z * 0.3, 2) * 0.16;
  else {
    const t = -d;
    h = 0.06 - 0.21 * Math.min(t, 3.2) - 4.3 * smooth(2.4, 10, t) * (1 + noise2(x * 0.1, z * 0.1) * 0.25) + fbm2(x * 0.35, z * 0.35, 2) * 0.18 * smooth(1, 4, t);
  }
  const e = Math.max(Math.abs(x), Math.abs(z)) - 53;
  h += (7.6 + 1.1 * noise2(x * 0.1, z * 0.1)) * smooth(0, 5.5, e) + Math.max(0, -Math.min(0, h)) * smooth(-3, 1, e);
  return h;
}
/** Punkt na brzegu: od (x,z) w kierunku a, aż odległość osiągnie `target`. */
function edge(x, z, a, target) {
  for (let i = 0; i < 400; i++) {
    if (shore(x, z) >= target) break;
    x += Math.sin(a) * 0.2;
    z += Math.cos(a) * 0.2;
  }
  return [x, z];
}

export function build(scene, U) {
  const w = new World(scene, U, { level: 0, seed: 202 });
  const C = { mud: lin('#5b4a35'), soil: lin('#604a33'), moss: lin('#6f7d3a'), grass: lin('#76883f'), needles: lin('#7a5f40'), bed: lin('#8a7f55'), deep: lin('#5a5a3c') };
  w.buildTerrain(
    heightFn,
    (x, z, h, sl, c, s) => {
      const d = shore(x, z);
      const n = fbm2(x * 0.1, z * 0.1, 4);
      const n2 = noise2(x * 0.45, z * 0.45);
      const g = smooth(0.5, 3, d) * clamp(0.55 + n * 1.4 + n2 * 0.2);
      let col = mixc(C.mud, C.needles, smooth(5, 14, d) * clamp(0.6 + n2));
      col = mixc(col, mixc(C.grass, C.moss, clamp(0.5 + n2)), g * 0.95);
      if (h < 0.05) col = mixc(C.mud, mixc(C.bed, C.deep, smooth(-2, -5, h)), smooth(0.05, -0.9, h));
      if (h < -0.8 && n > 0.12) col = mixc(col, lin('#5d6b34'), (n - 0.12) * 2.4);
      col = mulc(col, 1 + n * 0.3);
      c[0] = col[0];
      c[1] = col[1];
      c[2] = col[2];
      const gg = clamp(g + smooth(5, 14, d) * 0.6);
      s[0] = 1 - gg;
      s[1] = gg;
      s[2] = 0;
    },
    { caustic: 0.85, wetColor: 0.3, dapple: 0.5 },
  );
  const K = w.K;
  const r = rng(17);
  const barkLog = () => K.bark('log', T.barkLog, 0.95);

  // kłody: [A, B, promień]; pierwsza jest miejscem startu
  const L = [
    { a: [2.4, 0, -14.2], b: [-4.6, -0.5, -1.2], r: 0.66, ya: -0.26, seed: 3, stubs: 5 },
    { a: [-14, -0.32, 6], b: [-5.5, -0.2, 11.5], r: 0.6, seed: 5, stubs: 4 },
    { a: [10, -0.3, 6], b: [16.5, 0, -6.2], r: 0.62, yb: -0.22, seed: 8, stubs: 5 },
    { a: [30, 0, -8.5], b: [38, -0.45, -13.5], r: 0.6, ya: -0.2, seed: 9, stubs: 3 },
    { a: [-24, 0, 21.5], b: [-13, -0.55, 17], r: 0.62, ya: -0.22, seed: 12, stubs: 5 },
    { a: [-14, 0, -30], b: [-21, 0, -36], r: 0.55, ya: 0.1, yb: 0.1, seed: 14, stubs: 3 },
    { a: [4, 0, 33], b: [12, 0, 38], r: 0.55, ya: 0.1, yb: 0.1, seed: 15, stubs: 3 },
  ];
  for (const l of L) {
    if (l.ya !== undefined) l.a[1] = w.height(l.a[0], l.a[2]) + l.ya;
    if (l.yb !== undefined) l.b[1] = w.height(l.b[0], l.b[2]) + l.yb;
    w.addLog(l.a, l.b, l.r);
    w.mesh(P.logGeometry(l), barkLog(), { reflect: true });
    for (let t = 0; t <= 1; t += 0.12) w.clear(l.a[0] + (l.b[0] - l.a[0]) * t, l.a[2] + (l.b[2] - l.a[2]) * t, 1.1);
  }
  const sl = L[0];
  const t0 = 0.4;
  const start = { x: sl.a[0] + (sl.b[0] - sl.a[0]) * t0, z: sl.a[2] + (sl.b[2] - sl.a[2]) * t0, heading: Math.atan2(sl.b[0] - sl.a[0], sl.b[2] - sl.a[2]) };
  w.clear(start.x, start.z, 2.2);
  // zatopione konary
  for (const [a, b, rr, sd] of [[[-8, -2.6, 12], [2, -3.6, 16], 0.34, 21], [[8, -1.9, 1], [3, -3.4, 7], 0.3, 22], [[-15, -2.4, 13], [-20, -1.6, 8], 0.3, 23]]) {
    a[1] = w.height(a[0], a[2]) + rr * 0.6;
    b[1] = w.height(b[0], b[2]) + rr * 0.6;
    w.addLog(a, b, rr);
    w.mesh(P.logGeometry({ a, b, r: rr, seed: sd, stubs: 4 }), barkLog());
  }

  // schronienia
  const rs = (x, z, a, turn = 0) => {
    const [ex, ez] = edge(x, z, a, 1.9);
    reedShelter(w, ex, ez, a + Math.PI + turn);
  };
  rs(0, 9, -2.55, 0.5);
  rs(0, 9, 2.45, -0.5);
  rs(0, 9, -1.35, 0.5);
  rs(0, 9, -0.35, 0.5);
  rs(12, 14, 0.55, -0.5);
  rs(37, -3, 1.4, 0.5);
  rs(-33, -24, 1.2, 0.4);
  rs(10, -31, 2.7, 0.4);
  rs(-33, -24, -1.6, 0.4);
  reedShelter(w, -44, 34, 2.4);
  reedShelter(w, 40, 40, -2.3);
  rootShelter(w, -2, 13.5, 2.8, { name: 'zamulone dno pod korzeniami', trunk: false, bark: 'log' });
  rootShelter(w, 36.5, -8, -2.2, { name: 'zamulone dno pod korzeniami', trunk: false, bark: 'log', scale: 0.95 });

  // las
  const dry = (min) => (x, z) => shore(x, z) > min;
  const spots = w.place(165, { area: [-55, -55, 55, 55], min: 4.4, pad: 1.4, ok: dry(3.4) });
  const kinds = [[], [], [], [], []];
  for (const p of spots) {
    p.s = r.range(0.82, 1.15);
    const d = shore(p.x, p.z);
    const q = r();
    kinds[d < 7 ? (q < 0.45 ? 2 + (q < 0.2 ? 1 : 0) : q < 0.85 ? 0 : 1) : q < 0.42 ? 0 : q < 0.66 ? 1 : q < 0.8 ? 2 : 4].push(p);
    w.addCollider(p.x, p.z, 0.5 * p.s, p.y + 20);
  }
  const back = w.place(290, { area: [-86, -86, 86, 86], min: 4, clear: false, ok: (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 56 });
  for (const p of back) {
    p.s = r.range(0.95, 1.4);
    kinds[r.pick([0, 0, 1, 1, 2, 4, 4])].push(p);
  }
  const O = { cast: true, chunk: 44, reflect: true, castFar: 14 };
  w.scatter(P.pine(K, 1), kinds[0], O);
  w.scatter(P.pine(K, 8), kinds[1], O);
  w.scatter(P.birch(K, 2), kinds[2], O);
  w.scatter(P.birch(K, 6), kinds[3], O);
  w.scatter(P.spruce(K, 3), kinds[4], O);
  const wil = [edge(0, 9, 0.75, 1.6), edge(33, -14, 1.9, 1.6), edge(-10, 9, -1.1, 2.6)].map(([x, z]) => ({ x, z, y: w.height(x, z), s: 1.05, ry: r() * 6 }));
  w.scatter(P.willow(K, 4), wil, O);
  for (const p of wil) w.addCollider(p.x, p.z, 0.75, 12);
  // gęste zarośla przy krawędzi
  const V = (l, a, b) => l.map((p) => ({ ...p, s: r.range(a, b) }));
  const thick = V(w.place(175, { area: [-62, -62, 62, 62], min: 2.6, clear: false, ok: (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 52.5 }), 1.4, 2.4);
  w.scatter(P.shrub(K, { seed: 8, r: 0.95, h: 1.05, n: 46, key: 'las' }), thick, { chunk: 44, far: 110 });
  for (const p of thick) w.addCollider(p.x, p.z, 0.8 * p.s, p.y + 2);

  // podszyt
  const under = V(w.place(105, { area: [-53, -53, 53, 53], min: 3, pad: 0.7, avoid: 0.6, ok: dry(2.6) }), 0.6, 1.3);
  w.scatter(P.shrub(K, { seed: 9, r: 0.85, h: 0.95, n: 42, key: 'las', tint: [1, 1.05, 0.9] }), under, { cast: true, chunk: 36, far: 85 });
  const ferns = V(w.place(330, { area: [-54, -54, 54, 54], min: 1.3, pad: 0.2, avoid: 0.2, ok: (x, z, y, q) => shore(x, z) > 1 && (noise2(x * 0.12, z * 0.12 + 4) > 0 || q() < 0.12) }), 0.7, 1.5);
  w.scatter(P.fern(K, { seed: 3, n: 11 }), ferns, { cast: true, chunk: 30, far: 58, castFar: 4 });
  const gr = V(w.place(2300, { area: [-54, -54, 54, 54], pad: -0.6, ok: (x, z, y, q) => { const d = shore(x, z); return d > 0.15 && (d < 5 || noise2(x * 0.2, z * 0.2) > -0.05 || q() < 0.2); } }), 0.65, 1.5);
  const G = { c0: '#3a5320', c1: '#93b04c' };
  w.scatter(P.grass(K, { seed: 3, n: 20, h: 0.42, ...G, far: 36 }), gr.filter((_, i) => i % 4), { chunk: 24, far: 36 });
  w.scatter(P.grass(K, { seed: 5, n: 24, h: 0.75, seeds: 3, lean: 0.5, ...G, far: 46 }), gr.filter((_, i) => i % 4 === 0), { chunk: 24, far: 46 });
  const lit = V(w.place(420, { area: [-54, -54, 54, 54], ok: dry(1.5) }), 0.8, 1.4);
  w.scatter(P.litter(K, 2), lit, { chunk: 24, far: 22 });
  const st = V(w.place(26, { area: [-50, -50, 50, 50], min: 5, pad: 0.8, avoid: 0.8, ok: (x, z) => shore(x, z) > -3 }), 0.25, 0.7);
  w.scatter(P.rock(K, 4, { mossy: 0.8, color: { top: '#8b8a80', bot: '#55534b', rust: '#6d6a55' } }), st, { cast: true, chunk: 60, far: 90 });
  for (const p of st) w.addCollider(p.x, p.z, p.s * 0.85, p.y + p.s * 0.6);
  const stumps = V(w.place(9, { area: [-46, -46, 46, 46], min: 10, pad: 1.4, avoid: 1.2, ok: (x, z) => shore(x, z) > 2 && shore(x, z) < 12 }), 0.75, 1.05);
  w.scatter([{ geo: P.stumpGeometry(3), mat: barkLog() }], stumps, { cast: true, chunk: 60, far: 120 });
  for (const p of stumps) w.addCollider(p.x, p.z, 0.75 * p.s, p.y + 1);

  // pas trzcin i turzyc
  const reeds = V(w.place(520, { area: [-46, -46, 46, 46], min: 0.62, pad: 0.35, ok: (x, z, y, q) => { const d = shore(x, z); return d < 0.7 && d > -2.9 && (noise2(x * 0.11 + 7, z * 0.11) > -0.02 || q() < 0.05); } }), 0.8, 1.35).map((p) => ({ ...p, y: Math.max(p.y, -0.55) }));
  w.scatter(P.cattails(K, { seed: 1 }), reeds.filter((_, i) => i % 2), { cast: true, chunk: 30, reflect: true, far: 90, castFar: 10 });
  w.scatter(P.cattails(K, { seed: 7, plume: 2, h: 2.3, heads: 2, brown: 0.3 }), reeds.filter((_, i) => i % 2 === 0), { cast: true, chunk: 30, reflect: true, far: 90, castFar: 10 });

  // lilie i rzęsa
  const lil = V(w.place(62, { area: [-44, -44, 44, 44], min: 3.1, pad: 0.8, ok: (x, z) => { const d = shore(x, z); return d < -2 && d > -9.5; } }), 0.85, 1.35).map((p) => ({ ...p, y: 0.004 }));
  w.scatter(P.lilies(K, { seed: 2, n: 8, depth: 5 }), lil.filter((_, i) => i % 2), { chunk: 30, far: 90, tint: 0.08 });
  w.scatter(P.lilies(K, { seed: 6, n: 7, depth: 5, flower: null, raised: 1 }), lil.filter((_, i) => i % 2 === 0), { chunk: 30, far: 90, tint: 0.08 });
  const dw = V(w.place(95, { area: [-46, -46, 46, 46], min: 1.9, pad: -0.4, ok: (x, z) => { const d = shore(x, z); return d < -0.5 && d > -7; } }), 0.8, 1.7).map((p) => ({ ...p, y: 0.002 }));
  // trzy kształty płatów, a odcień zmienia się łagodnie po stawie
  for (const p of dw) {
    const n = noise2(p.x * 0.09 + 3, p.z * 0.09 + 60);
    p.tint = [1 + n * 0.22, 1 + n * 0.06, 1 - n * 0.25];
  }
  for (let i = 0; i < 3; i++) w.scatter(P.duckweed(K, { seed: i }), dw.filter((_, j) => j % 3 === i), { chunk: 30, far: 90, tint: 0.07 });

  // dno
  const we = V(w.place(360, { area: [-46, -46, 46, 46], min: 0.8, pad: -0.2, ok: (x, z, y, q) => y < -0.75 && (noise2(x * 0.17, z * 0.17 + 40) > 0.02 || q() < 0.12) }), 0.6, 1.25);
  w.scatter(P.weed(K, { seed: 1, h: 1.25 }), we.filter((_, i) => i % 3), { chunk: 24, far: 40 });
  w.scatter(P.pondweed(K, { seed: 2, h: 1.3 }), we.filter((_, i) => i % 3 === 0), { chunk: 24, far: 40 });
  // korzenie drzew schodzące do wody
  const rg = [];
  for (let i = 0; i < 7; i++) rg.push(xf(P.rootGeometry([[0, 0.55, -0.6], [r.range(-0.4, 0.4), 0.35, 0.5], [r.range(-1, 1), -0.35, 1.4], [r.range(-1.6, 1.6), -1.3, 2.4]], 0.16, 0.035, i), { r: [0, (i - 3) * 0.24, 0], p: [(i - 3) * 0.3, 0, 0] }));
  const rootSpots = [];
  for (const [x, z, a] of [[0, 9, 2.9], [0, 9, -2.2], [0, 9, 0.2], [0, 9, 1.0], [35, -12, 1.2], [-10, 9, -0.9]]) {
    const [ex, ez] = edge(x, z, a, 0.1);
    if (w.isClear(ex, ez, 0.4)) rootSpots.push({ x: ex, z: ez, y: 0, ry: a + Math.PI, s: 1.15 });
  }
  w.scatter([{ geo: merge(rg), mat: barkLog() }], rootSpots, { cast: true, chunk: 60, far: 70 });

  return {
    world: w,
    start,
    env: {
      waterOpts: { size: 190, shallow: '#6f7a45', deep: '#1f3a2c', clarity: 0.55, planar: true, underTint: '#3d6a50' },
      sunAz: [2.6, -0.9],
      moon: [-0.42, 0.38, 0.8],
      sky: {
        morning: ['#6fa3d0', '#dfe6d2'], noon: ['#5595cc', '#d3e2dc'], evening: ['#87a0b4', '#f3cf96'], dusk: ['#56607e', '#e8a06a'], night: ['#0b1a36', '#2a4660'],
      },
      ground: '#5d5a3c',
      fog: [0.0105, 0.036],
      fogTint: '#c4cfc4',
      under: { color: '#4f8063', density: 0.085, ray: '#dff0b4', rayK: 0.2, dust: '#e0e4b4' },
      wind: [0.35, 0.18],
      mist: w.place(20, { area: [-40, -36, 42, 28], min: 7, clear: false, ok: (x, z) => shore(x, z) < 1.5, seed: 5 }).map((p, i) => ({ x: p.x, z: p.z, y: 0.75 + (i % 3) * 0.35, s: 5 + (i % 4) * 1.6 })),
      fireflies: { n: 34, area: 26, center: [0, 4], y: [0.5, 2.2] },
    },
    foods: foods(w, start, sl),
    fauna: fauna(w, L, r),
    predators: predators(w),
    audio: 'forest',
  };
}

function foods(w, start, log) {
  const K = w.K;
  const okS = (x, z) => w.shelters.every((s) => Math.hypot(s.x - x, s.z - z) > 2.6);
  const S = (n, seed, d0, d1, min = 3) => w.place(n, { area: [-46, -46, 46, 46], min, seed, clear: false, avoid: 0.7, ok: (x, z) => { const d = shore(x, z); return d > d0 && d < d1 && okS(x, z) && w.logs.every((l) => !w.logTop(l, x, z)); } });
  // punkty względem kłody startowej: wzdłuż osi t, odsunięcie boczne o
  const L2 = Math.hypot(log.dx ?? log.b[0] - log.a[0], log.b[2] - log.a[2]);
  const ux = (log.b[0] - log.a[0]) / L2;
  const uz = (log.b[2] - log.a[2]) / L2;
  const by = (f, o) => ({ x: start.x + ux * f + uz * o, z: start.z + uz * f - ux * o, ry: 1, s: 1 });
  const withY = (l, fn) => l.map((p) => ({ ...p, y: fn(p, w.height(p.x, p.z)) }));
  return [
    { id: 'kaczeniec', name: 'kaczeniec', plant: true, geo: P.marigoldGeometry(1), mat: K.solid(60, 0), color: '#6da53a', r: 0.42, bite: 0.25, items: withY([by(2.9, -1.05), by(5.2, 1.15), ...S(17, 31, -0.9, 0.7, 2.6)], (p, h) => Math.max(h, -0.24)) },
    { id: 'rzesa', name: 'rzęsa wodna', plant: true, geo: P.duckweedFoodGeometry(), mat: P.duckweedFoodMaterial(K), color: '#9cc53e', r: 0.34, float: true, items: withY([by(9.6, -1.2), by(10.5, 1.4), ...S(24, 32, -9, -1.6, 2.4)], () => 0.004) },
    { id: 'slimak', name: 'ślimak wodny', geo: A.snailGeometry(), mat: w.A.mat, color: '#a07a44', r: 0.1, items: withY([...S(20, 33, -8, -1.4, 2.4)], (p, h) => h + 0.0).concat([{ ...by(4.1, 0.05), y: 'log', ry: 0.4, s: 1.15 }]) },
    { id: 'larwa', name: 'larwy ważek', geo: A.larvaeGeometry(), mat: w.A.mat, color: '#a57d3c', r: 0.16, items: withY(S(20, 34, -11, -2.4, 2.4), (p, h) => h + 0.22).map((p) => ({ ...p, s: 1.5 })) },
    { id: 'kijanka', name: 'kijanki', shy: 'kijanka', geo: A.tadpolesGeometry(), mat: w.A.mat, color: '#3a3626', r: 0.18, move: { v: 0.16, R: 0.7, depth: [-2.4, -0.35] }, items: withY(S(18, 35, -5, -1.3, 2.4), (p, h) => Math.min(-0.2, h + 0.35)).map((p) => ({ ...p, s: 1.4 })) },
    { id: 'ukleja', name: 'ukleja', shy: 'ukleja', geo: A.fishGeometry({ back: '#56745f', side: '#d5dcd8', belly: '#f2f3ec', fin: '#9aa58e', deep: 0.72, len: 0.42 }), mat: w.A.mat, color: '#cdd6d0', r: 0.16, move: { v: 0.42, R: 1.9, depth: [-3.6, -0.5], fish: true }, items: withY(S(20, 36, -14, -4, 3), (p, h) => Math.max(h + 0.4, -1.1 - (Math.abs(p.x * 7) % 1) * 1.4)) },
  ];
}

function fauna(w, L, r) {
  const A2 = w.A;
  const out = [];
  const swim = (d) => (x, z) => shore(x, z) < d;
  for (let i = 0; i < 4; i++) out.push({ type: 'plywa', model: A.waterfowl(A2, 'krzyzowka'), x: -9 + i * 5, z: 15 + (i % 2) * 3, ok: swim(-3), speed: 0.45, scale: 1.05, reflect: true });
  out.push({ type: 'plywa', model: A.waterfowl(A2, 'krzyzowka'), x: 35, z: -8, ok: swim(-2.5), speed: 0.4, scale: 1.05, reflect: true });
  out.push({ type: 'plywa', model: A.waterfowl(A2, 'labedz'), x: 7, z: 14, ok: swim(-4), speed: 0.35, scale: 1.1, reflect: true });
  // żaby zielone siedzą na brzegu (neutralne)
  const frogs = w.place(9, { area: [-30, -34, 42, 30], min: 6, seed: 61, ok: (x, z) => { const d = shore(x, z); return d > 0.1 && d < 1.2; } });
  out.push({ type: 'zaby', geo: A.frogGeometry({ s: 1.15 }), mat: A2.mat, items: frogs });
  const df = [[-3, -3], [4, 2], [-10, 8], [14, 2], [30, -4], [-31, -20], [2, 20]];
  df.forEach(([x, z], i) => out.push({ type: 'wazka', model: A.dragonfly(A2, i % 2), x, z, y: 0.75, scale: 1.25 }));
  // płocie – ławica w tle
  out.push({ type: 'lawica', geo: A.fishGeometry({ back: '#4f6468', side: '#b9c4c0', belly: '#e4e6dc', fin: '#c0452c', deep: 1.05, len: 0.6 }), mat: A2.mat, n: 16, cx: 3, cz: 9, R: 6.5, y: -1.9 });
  out.push({ type: 'lawica', geo: A.fishGeometry({ back: '#4f6468', side: '#b9c4c0', belly: '#e4e6dc', fin: '#c0452c', deep: 1.05, len: 0.6 }), mat: A2.mat, n: 8, cx: -9, cz: 9, R: 3.5, y: -1.7 });
  void L;
  void r;
  return out;
}

function predators(w) {
  // trasa lisa: wzdłuż brzegu; trasa bociana: przez płycizny
  const ring = (target, a0, a1, n) => {
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(edge(0, 9, a0 + ((a1 - a0) * i) / n, target));
    return pts;
  };
  const fox = ring(3.4, Math.PI * 1.02, Math.PI * 1.78, 9);
  const stork = ring(-1.5, 2.2, 3.7, 8);
  return [
    { kind: 'lis', name: 'Lis rudy', make: () => foxModel(w.A), path: [...fox, ...fox.slice(1, -1).reverse()], speed: 1.15, chase: 2.7, detect: 8.5, attack: 2.0, scale: 1.45, minH: -0.35, maxH: 9 },
    { kind: 'bocian', name: 'Bocian biały', make: () => storkModel(w.A), path: [...stork, ...stork.slice(1, -1).reverse()], speed: 0.5, chase: 1.7, detect: 7.5, attack: 2.0, scale: 1.25, minH: -1.0, maxH: 0.7, noDeep: -1.4 },
  ];
}
