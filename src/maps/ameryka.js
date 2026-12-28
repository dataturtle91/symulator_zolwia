// Ameryka Północna: zatopiony las cyprysowy, leniwa rzeka, błotniste wysepki i kłody.
import { World } from './world.js';
import * as P from '../models/plants.js';
import * as A from '../models/animals.js';
import * as T from '../core/textures.js';
import { rootShelter, fallenTrunkShelter } from './shelters.js';
import { fbm2, noise2, smooth, clamp, rng } from '../core/noise.js';
import { lin, mixc, mulc } from '../core/geo.js';

export const river = (z) => 7 * Math.sin(z * 0.052 + 2.2) + 3 * Math.sin(z * 0.13 + 1);
const ISL = [[-9.5, -24, 6.5, 1.1], [-16, -6, 6, 1.0], [17, -14, 7, 1.1], [16, 12, 6.5, 1.05], [-13, 17, 7, 1.1], [30, 34, 8, 1.2], [-34, -30, 8, 1.2], [-36, 12, 8, 1.1], [36, -34, 8, 1.2], [36, 2, 7, 1.0], [-26, 40, 8, 1.2], [6, 42, 5, 0.9]];
export function heightFn(x, z) {
  const dc = Math.abs(x - river(z));
  let h = -0.72 + fbm2(x * 0.055 + 3, z * 0.055, 3) * 1.25;
  h = Math.min(h, 0.5) + fbm2(x * 0.24, z * 0.24, 3) * 0.24;
  let isl = 0;
  for (const [ix, iz, r, k] of ISL) {
    const d = Math.hypot(x - ix, z - iz) + noise2(x * 0.2, z * 0.2) * 1.3;
    isl = Math.max(isl, k * smooth(r, r * 0.35, d));
  }
  h = Math.max(h, -0.75 + isl * 1.12);
  const c = smooth(8.2, 2.6, dc + noise2(x * 0.12, z * 0.12) * 1.2);
  h = h * (1 - c) + c * (-3.5 + noise2(x * 0.15, z * 0.15) * 0.45);
  const e = Math.max(Math.abs(x), Math.abs(z)) - 53;
  const up = smooth(0, 5, e);
  return h * (1 - up) + up * (6.2 + noise2(x * 0.1, z * 0.1) * 0.8);
}

export function build(scene, U) {
  const w = new World(scene, U, { level: 0, seed: 303 });
  const C = { mud: lin('#5c4933'), wet: lin('#4d3d2b'), moss: lin('#68703a'), grass: lin('#6f7f3d'), bed: lin('#7a6440'), deep: lin('#55472c') };
  w.buildTerrain(
    heightFn,
    (x, z, h, sl, c, s) => {
      const n = fbm2(x * 0.1, z * 0.1, 4);
      const n2 = noise2(x * 0.4, z * 0.4);
      const g = smooth(0.12, 0.42, h + n * 0.2) * clamp(0.55 + n * 1.5);
      let col = mixc(C.wet, C.mud, smooth(-0.1, 0.3, h));
      col = mixc(col, mixc(C.grass, C.moss, clamp(0.5 + n2)), g * 0.9);
      if (h < 0) col = mixc(col, mixc(C.bed, C.deep, smooth(-1.5, -3.4, h)), smooth(0, -0.7, h));
      col = mulc(col, 1 + n * 0.35);
      c[0] = col[0];
      c[1] = col[1];
      c[2] = col[2];
      s[0] = 1 - g * 0.9;
      s[1] = g * 0.9;
      s[2] = 0;
    },
    { caustic: 0.5, wetColor: 0.34 },
  );
  const K = w.K;
  const r = rng(27);
  const V = (l, a, b) => l.map((p) => ({ ...p, s: r.range(a, b) }));
  const start = { x: -8.2, z: -22.6, heading: 0.62 };
  w.clear(start.x, start.z, 2.6);
  w.clear(start.x + 2.4, start.z + 3.2, 2.2);
  w.clear(start.x + 4.5, start.z + 6, 1.8);

  const L = [
    { a: [-9.5, -0.35, -13], b: [-1.5, -0.1, -9.5], r: 0.55, seed: 3, stubs: 5 },
    { a: [12, 0, -20], b: [5.5, -0.5, -25], r: 0.58, ya: -0.15, seed: 6, stubs: 4 },
    { a: [9, -0.3, 6], b: [15.5, 0, 9.5], r: 0.55, yb: -0.12, seed: 9, stubs: 4 },
    { a: [-12, 0, 13.5], b: [-4.5, -0.55, 9], r: 0.58, ya: -0.1, seed: 11, stubs: 5 },
    { a: [22, -0.25, -4], b: [28, -0.2, 1], r: 0.5, seed: 13, stubs: 3 },
    { a: [-28, -0.25, -14], b: [-22, -0.3, -19], r: 0.5, seed: 15, stubs: 3 },
    { a: [-2.5, 0, -17], b: [3.5, 0, -13.5], r: 0.38, ya: 0.25, yb: 0.25, seed: 17, stubs: 4, dno: true },
    { a: [4, 0, 2], b: [8, 0, -3.5], r: 0.4, ya: 0.25, yb: 0.25, seed: 19, stubs: 4, dno: true },
    { a: [2, 0, 21], b: [-3, 0, 26], r: 0.4, ya: 0.25, yb: 0.25, seed: 23, stubs: 3, dno: true },
  ];
  const bark = K.bark('log', T.barkLog, 0.8);
  for (const l of L) {
    if (l.ya !== undefined) l.a[1] = w.height(l.a[0], l.a[2]) + l.ya;
    if (l.yb !== undefined) l.b[1] = w.height(l.b[0], l.b[2]) + l.yb;
    w.addLog(l.a, l.b, l.r);
    w.mesh(P.logGeometry(l), bark, { reflect: !l.dno });
    for (let t = 0; t <= 1; t += 0.14) w.clear(l.a[0] + (l.b[0] - l.a[0]) * t, l.a[2] + (l.b[2] - l.a[2]) * t, 1.1);
  }

  // schronienia: powalony pień jak na referencji nocnej + jamy pod korzeniami i w błocie
  fallenTrunkShelter(w, -10.5, -33.5, 0.45);
  const root = (x, z, dir, o) => rootShelter(w, x, z, dir, { name: 'jama pod korzeniami cypryśnika', ...o });
  root(-13, -5, 1.6);
  root(18, -9, -1.5);
  fallenTrunkShelter(w, 14, 18.5, 3.6);
  root(-15.5, 21.5, 1.3);
  root(33, 33, -2.4);
  root(-32, -27, 0.9);
  root(-33, 14, 1.6);
  root(34, -31, -0.8);
  root(35, 5, -1.6);
  root(-24, 36.5, 2.4);
  root(river(3) - 1, 3, 0.4, { name: 'błoto pod zatopionym pniem', trunk: false, bark: 'log' });
  root(river(35) + 1, 35, 2.9, { name: 'błoto pod zatopionym pniem', trunk: false, bark: 'log' });

  // cypryśniki
  const cy = w.place(118, { area: [-54, -54, 54, 54], min: 6, pad: 2.2, ok: (x, z) => Math.abs(x - river(z)) > 5.4 });
  const cy2 = w.place(9, { area: [-14, -50, 14, 50], min: 11, pad: 2.4, seed: 44, ok: (x, z) => { const d = Math.abs(x - river(z)); return d > 2.6 && d < 5; } });
  const all = [...cy, ...cy2];
  for (const p of all) {
    p.s = r.range(0.72, 1.12);
    p.gy = p.y;
    p.y = Math.max(p.y, -0.35) - 0.05;
    const depth = Math.max(0, p.y - p.gy);
    w.addCollider(p.x, p.z, (1.32 + Math.min(1, depth * 0.35)) * p.s, 30);
  }
  const back = w.place(250, { area: [-86, -86, 86, 86], min: 4.6, clear: false, ok: (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 56.5 });
  for (const p of back) p.s = r.range(0.85, 1.3);
  const O = { cast: true, chunk: 44, reflect: true, castFar: 14 };
  [5, 9, 14].forEach((sd, k) => {
    w.scatter(P.cypress(K, sd), all.filter((_, i) => i % 3 === k), O);
    if (k < 2) w.scatter(P.cypress(K, sd, 1), back.filter((_, i) => i % 2 === k), { ...O, chunk: 60, cast: false });
  });
  const thick = V(w.place(130, { area: [-63, -63, 63, 63], min: 2.6, clear: false, ok: (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 53.5 }), 1.4, 2.5);
  w.scatter(P.shrub(K, { seed: 8, r: 0.95, h: 1.05, n: 46, key: 'bagienny' }), thick, { chunk: 44, far: 110 });
  for (const p of thick) w.addCollider(p.x, p.z, 0.8 * p.s, p.y + 2);

  // kolana cypryśników wokół pni
  const kn = [];
  for (const p of all) {
    const n = r() < 0.75 ? 1 + ((r() * 2) | 0) : 0;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28;
      const d = r.range(2.3, 3.6) * p.s;
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      if (!w.isClear(x, z, 0.9)) continue;
      const y = w.height(x, z);
      kn.push({ x, y: Math.max(y, -0.7), z, ry: r() * 6, s: r.range(0.7, 1.25) * (y < -0.5 ? 1.2 : 1) });
    }
  }
  for (const p of kn) w.addCollider(p.x, p.z, 0.62 * p.s, p.y + 1.2 * p.s);
  w.scatter(P.knees(K, 1, 5), kn.filter((_, i) => i % 2), { cast: true, chunk: 36, reflect: true, far: 90 });
  w.scatter(P.knees(K, 6, 4), kn.filter((_, i) => i % 2 === 0), { cast: true, chunk: 36, reflect: true, far: 90 });
  const st = V(w.place(12, { area: [-48, -48, 48, 48], min: 10, pad: 1.4, avoid: 1.2, ok: (x, z, y) => y > -0.8 && y < 0.5 }), 0.85, 1.2);
  w.scatter([{ geo: P.stumpGeometry(3), mat: K.bark('cypress', T.barkCypress, 0.6) }], st, { cast: true, chunk: 60, far: 120, reflect: true });
  for (const p of st) w.addCollider(p.x, p.z, 0.85 * p.s, p.y + 1.2);

  // roślinność lądowa i brzegowa
  const sh = V(w.place(80, { area: [-53, -53, 53, 53], min: 3, pad: 0.7, avoid: 0.6, ok: (x, z, y) => y > 0.18 }), 0.6, 1.25);
  w.scatter(P.shrub(K, { seed: 9, r: 0.85, h: 0.95, n: 42, key: 'bagienny' }), sh, { cast: true, chunk: 36, far: 80 });
  const fe = V(w.place(270, { area: [-54, -54, 54, 54], min: 1.2, pad: 0.2, avoid: 0.25, ok: (x, z, y) => y > 0.1 }), 0.8, 1.6);
  w.scatter(P.fern(K, { seed: 3, n: 11, tint: [0.95, 1.02, 0.9] }), fe, { cast: true, chunk: 30, far: 58, castFar: 4 });
  const ar = V(w.place(120, { area: [-52, -52, 52, 52], min: 1.5, pad: 0.1, avoid: 0.2, ok: (x, z, y) => y > -0.25 && y < 0.35 }), 0.7, 1.2);
  w.scatter(P.arum(K, 2), ar, { cast: true, chunk: 30, far: 55, castFar: 10 });
  const gr = V(w.place(1500, { area: [-55, -55, 55, 55], pad: -0.7, ok: (x, z, y, q) => y > -0.12 && (y > 0.15 || q() < 0.4) }), 0.65, 1.5);
  w.scatter(P.grass(K, { seed: 3, n: 20, h: 0.45, c0: '#3c5320', c1: '#8ea94a', far: 36 }), gr.filter((_, i) => i % 4), { chunk: 24, far: 36 });
  w.scatter(P.grass(K, { seed: 5, n: 24, h: 0.85, seeds: 2, lean: 0.5, c0: '#3c5320', c1: '#98ab50', far: 46 }), gr.filter((_, i) => i % 4 === 0), { chunk: 24, far: 46 });
  const lit = V(w.place(330, { area: [-54, -54, 54, 54], ok: (x, z, y) => y > 0.02 }), 0.8, 1.4);
  w.scatter(P.litter(K, 5), lit, { chunk: 24, far: 22 });
  const reeds = V(w.place(260, { area: [-53, -53, 53, 53], min: 0.8, pad: 0.4, avoid: 0.2, ok: (x, z, y, q) => y > -0.8 && y < 0.1 && (noise2(x * 0.1 + 7, z * 0.1) > 0.14 || q() < 0.02) }), 0.8, 1.3).map((p) => ({ ...p, y: Math.max(p.y, -0.6) }));
  w.scatter(P.cattails(K, { seed: 4, plume: 1 }), reeds, { cast: true, chunk: 30, reflect: true, far: 90, castFar: 10 });

  // tafla: pistia, rzęsa, grążele
  const pi = V(w.place(230, { area: [-52, -52, 52, 52], min: 0.7, pad: -0.4, avoid: 0.1, ok: (x, z, y, q) => y < -0.2 && (noise2(x * 0.14, z * 0.14 + 20) > 0.08 || q() < 0.06) }), 0.8, 1.7).map((p) => ({ ...p, y: 0.005 }));
  w.scatter(P.pistia(K, 1), pi, { chunk: 30, far: 60 });
  const dw = V(w.place(130, { area: [-52, -52, 52, 52], min: 1.8, pad: -0.4, ok: (x, z, y) => y < -0.2 && y > -2.6 }), 0.8, 1.8).map((p) => ({ ...p, y: 0.002 }));
  // trzy kształty płatów, a odcień zmienia się łagodnie po rozlewisku
  for (const p of dw) {
    const n = noise2(p.x * 0.09 + 3, p.z * 0.09 + 60);
    p.tint = [1 + n * 0.22, 1 + n * 0.06, 1 - n * 0.25];
  }
  for (let i = 0; i < 3; i++) w.scatter(P.duckweed(K, { seed: i }), dw.filter((_, j) => j % 3 === i), { chunk: 30, far: 90, tint: 0.07 });
  const li = V(w.place(48, { area: [-50, -50, 50, 50], min: 3.2, pad: 0.6, avoid: 0.6, ok: (x, z, y) => y < -0.5 }), 0.85, 1.3).map((p) => ({ ...p, y: 0.004 }));
  w.scatter(P.lilies(K, { seed: 5, n: 7, depth: 4, flower: 'zolta', raised: 2 }), li, { chunk: 30, far: 80, tint: 0.08 });
  const we = V(w.place(300, { area: [-50, -52, 50, 52], min: 0.8, pad: -0.2, avoid: 0.1, ok: (x, z, y, q) => y < -0.65 && (noise2(x * 0.17, z * 0.17 + 40) > 0.05 || q() < 0.1) }), 0.5, 1.15);
  const wt = { c0: '#4a3f1c', c1: '#8f8d42' };
  w.scatter(P.weed(K, { seed: 1, h: 1, tint: [0.95, 0.82, 0.62] }), we.filter((_, i) => i % 3), { chunk: 24, far: 34 });
  w.scatter(P.pondweed(K, { seed: 2, h: 1, ...wt }), we.filter((_, i) => i % 3 === 0), { chunk: 24, far: 34 });

  return {
    world: w,
    start,
    env: {
      waterOpts: { size: 190, shallow: '#6b5a36', deep: '#2b2a18', clarity: 0.5, planar: true, underTint: '#5c5a30' },
      sunAz: [2.4, -0.8],
      moon: [0.1, 0.42, 0.9],
      sky: {
        morning: ['#8aa9bd', '#d9ddc8'], noon: ['#7ba4bf', '#d2dccd'], evening: ['#8d9aa3', '#ecc58c'], dusk: ['#545a70', '#db9560'], night: ['#0b1830', '#27425a'],
      },
      ground: '#54492f',
      fog: [0.015, 0.042],
      fogTint: '#bfc8bd',
      under: { color: '#5f5c33', density: 0.135, ray: '#e6dc9a', rayK: 0.17, dust: '#cbbd84' },
      wind: [0.25, 0.14],
      mist: w.place(24, { area: [-44, -44, 44, 44], min: 8, clear: false, ok: (x, z) => w.height(x, z) < -0.2, seed: 5 }).map((p, i) => ({ x: p.x, z: p.z, y: 0.8 + (i % 3) * 0.4, s: 5 + (i % 4) * 1.6 })),
      fireflies: { n: 90, area: 34, center: [0, -8], y: [0.4, 3] },
    },
    foods: foods(w, start),
    fauna: fauna(w, L),
    predators: predators(w),
    audio: 'swamp',
  };
}

function foods(w, start) {
  const K = w.K;
  const okS = (x, z) => w.shelters.every((s) => Math.hypot(s.x - x, s.z - z) > 2.8);
  const S = (n, seed, h0, h1, min = 3) => w.place(n, { area: [-49, -49, 49, 49], min, seed, clear: false, avoid: 0.75, ok: (x, z, y) => y > h0 && y < h1 && okS(x, z) && w.logs.every((l) => !w.logTop(l, x, z)) });
  const by = (f, o) => {
    const s = Math.sin(start.heading);
    const c = Math.cos(start.heading);
    return { x: start.x + s * f + c * o, z: start.z + c * f - s * o, ry: 1.2, s: 1 };
  };
  const Y = (l, fn) => l.map((p) => ({ ...p, y: fn(p, w.height(p.x, p.z)) }));
  return [
    { id: 'zaba', name: 'żaba rycząca', prey: true, shy: 'zaba', geo: A.frogGeometry({ a: '#5c6b2c', b: '#9aa04c', belly: '#e0ddb4', s: 1.55, stripe: false }), mat: w.A.mat, color: '#7d8c3c', r: 0.24, items: Y([{ ...by(2.5, 0.25), ry: 3.6 }, ...S(16, 41, -0.12, 0.35)], (p, h) => Math.max(h, -0.05)) },
    { id: 'grazel', name: 'liść grążela', plant: true, geo: P.lilies(K, { seed: 9, n: 3, R: 0.4, depth: 0.5, size: 0.24, flower: 'zolta', raised: 1 })[0].geo, mat: K.solid(90, 0.05), color: '#7fa044', r: 0.34, items: Y([by(4.6, -0.7), ...S(18, 42, -0.7, -0.22, 2.6)], () => 0.006) },
    { id: 'rzesa', name: 'rzęsa wodna', plant: true, geo: P.duckweedFoodGeometry(), mat: P.duckweedFoodMaterial(K), color: '#9cc53e', r: 0.34, items: Y([by(3.8, 1.3), ...S(18, 43, -0.75, -0.2, 2.6)], () => 0.004) },
    { id: 'rak', name: 'rak', prey: true, shy: 'rak', geo: A.crayfishGeometry(), mat: w.A.mat, color: '#a5502a', r: 0.2, move: { v: 0.14, R: 0.8, depth: [-4, -0.2], bottom: true }, items: Y([by(6.2, 0.4), ...S(24, 44, -3.7, -0.35, 2.6)], (p, h) => h).map((p) => ({ ...p, s: 1.35 })) },
    { id: 'sum', name: 'mały sum', prey: true, shy: 'sum', geo: A.catfishGeometry(), mat: w.A.mat, color: '#6f6b56', r: 0.2, move: { v: 0.4, R: 1.7, depth: [-3.4, -0.9], low: true, fish: true }, items: Y(S(12, 45, -3.9, -1.7, 3.2), (p, h) => h + 0.35) },
    { id: 'okon', name: 'okoń słoneczny', prey: true, shy: 'okon', geo: A.fishGeometry({ back: '#4a5a2c', side: '#b09a48', belly: '#d9803a', fin: '#6d7a45', deep: 1.5, spots: '#3f6a6a', len: 0.46 }), mat: w.A.mat, color: '#b98a45', r: 0.2, move: { v: 0.45, R: 1.8, depth: [-3.2, -0.45], low: true, fish: true }, items: Y(S(16, 46, -3.9, -0.85, 3), (p, h) => h + 0.55) },
    { id: 'larwa', name: 'wodne bezkręgowce', prey: true, geo: A.larvaeGeometry(), mat: w.A.mat, color: '#a57d3c', r: 0.16, items: Y(S(16, 47, -3.6, -0.5, 2.8), (p, h) => h + 0.12).map((p) => ({ ...p, s: 1.5 })) },
  ];
}

function fauna(w, L) {
  const A2 = w.A;
  const out = [];
  out.push({ type: 'stoi', model: A.wader(A2, 'czapla'), x: river(-2) + 7.5, z: -2, y: 'dno', ry: -1.9, scale: 1.45, reflect: true, r: 0.4 });
  out.push({ type: 'stoi', model: A.wader(A2, 'czapla'), x: -22, z: 24, y: 'dno', ry: 1.2, scale: 1.45, reflect: true, r: 0.4 });
  const g = A.paintedTurtleGeometry();
  const items = [];
  for (const [i, ts] of [[4, [0.25, 0.5, 0.74]], [5, [0.3, 0.6]], [2, [0.35]]]) {
    const l = L[i];
    for (const t of ts) items.push({ x: l.a[0] + (l.b[0] - l.a[0]) * t, y: l.a[1] + (l.b[1] - l.a[1]) * t + l.r * 0.96, z: l.a[2] + (l.b[2] - l.a[2]) * t, ry: Math.atan2(l.b[0] - l.a[0], l.b[2] - l.a[2]) + t * 3 });
  }
  out.push({ type: 'malowane', geo: g, mat: A2.mat, items });
  [[-3, -17], [2, -11], [-14, -10], [13, 3], [-8, 12], [21, -8], [8, -26]].forEach(([x, z], i) => out.push({ type: 'wazka', model: A.dragonfly(A2, i % 2), x, z, y: 0.85, scale: 1.4 }));
  return out;
}

function predators(w) {
  const gator = [];
  for (let z = -26; z <= 30; z += 8) gator.push([river(z), z]);
  const otter = [[river(-20) + 5, -20], [river(-12) - 5, -12], [river(-6) + 4.5, -6], [river(4) - 5, 4], [river(12) + 5, 12], [river(18) - 5, 18]];
  return [
    { kind: 'aligator', name: 'Aligator amerykański', make: () => A.reptile(w.A, 'aligator'), path: [...gator, ...gator.slice(1, -1).reverse()], speed: 0.95, chase: 2.3, detect: 9.5, attack: 3.0, scale: 1.7, swims: -0.62, minH: -9, maxH: 0.12, fearless: true, reflect: true },
    { kind: 'wydra', name: 'Wydra kanadyjska', make: () => A.quadruped(w.A, 'wydra'), path: [...otter, ...otter.slice(1, -1).reverse()], speed: 1.3, chase: 2.8, detect: 7.5, attack: 2.0, scale: 1.05, swims: -0.42, minH: -9, maxH: 0.6, small: true, reflect: true },
  ];
}
