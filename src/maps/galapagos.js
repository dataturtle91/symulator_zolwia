// Galapagos: wulkaniczne wybrzeże, plaża, klify, sucha strefa opuncji i zielone wyżyny.
import * as THREE from 'three';
import { World } from './world.js';
import * as P from '../models/plants.js';
import * as A from '../models/animals.js';
import { bushShelter, rockShelter } from './shelters.js';
import { fbm2, noise2, smooth, mix, clamp, rng } from '../core/noise.js';
import { lin, mixc, mulc } from '../core/geo.js';

const coast = (z) => -15 + 5.5 * Math.sin(z * 0.05 + 0.9) + 2.4 * Math.sin(z * 0.13) + noise2(z * 0.21, 3) * 1.6;
const trailX = (z) => 1.5 + 4.2 * Math.sin(z * 0.062 + 0.4);
const cliffK = (z) => smooth(13, 27, z) + smooth(-40, -52, z);

export function heightFn(x, z) {
  const s = x - coast(z); // >0 ląd
  const k = clamp(cliffK(z));
  const beach = s < 0 ? Math.max(-7, s * 0.13 - s * s * 0.004) : 0.1 * s - 0.0016 * s * s;
  const top = 4.1 + 0.8 * noise2(z * 0.09, 8);
  const cl = s < -1.5 ? Math.max(-7, -1.2 + (s + 1.5) * 0.35) : mix(-1.2, top, smooth(-1.5, 2.2, s + noise2(x * 0.5, z * 0.5) * 0.9));
  let h = mix(Math.max(beach, s < 0 ? -7 : Math.min(beach, 1.7)), cl, k);
  // wzniesienie w głąb wyspy – wyżyna
  if (s > 0) h += 6.2 * smooth(16, 46, x) + 1.3 * fbm2(x * 0.045, z * 0.045, 3) * smooth(3, 16, s);
  h += fbm2(x * 0.28, z * 0.28, 3) * 0.22 * smooth(-1, 4, s);
  // krawędź mapy: wał lawowy
  const e = Math.max(Math.abs(z) - 52, x - 52);
  if (s > -4 && e > 0) {
    // żleby i skalne żebra zamiast gładkiej ściany
    const along = Math.abs(z) - 52 > x - 52 ? x : z;
    const rib = 1 - Math.abs(noise2(along * 0.17 + 3, e * 0.05 + 7)) * 2;
    h += (8.5 * smooth(0, 6, e) * (1 + 0.35 * noise2(x * 0.16, z * 0.16)) + smooth(0.5, 3, e) * smooth(9, 4, e) * (rib * 1.5 + noise2(x * 0.36, z * 0.36) * 0.7)) * smooth(-4, 3, s);
  }
  return h;
}

export function build(scene, U) {
  const w = new World(scene, U, { level: 0, seed: 101 });
  const C = {
    soil: lin('#6e523f'), sand: lin('#574b43'), grass: lin('#a08a56'), high: lin('#7d8a45'), rock: lin('#4e4845'), rust: lin('#74503a'), sea: lin('#6f7c6c'), trail: lin('#7e6048'),
  };
  w.buildTerrain(
    heightFn,
    (x, z, h, sl, c, s) => {
      const cs = x - coast(z);
      const n = fbm2(x * 0.09 + 5, z * 0.09, 4);
      const n2 = noise2(x * 0.4, z * 0.4);
      let g = smooth(2, 9, cs) * smooth(0.75, 0.3, sl) * clamp(0.45 + n * 1.5);
      const tr = 1 - smooth(1.1, 2.8, Math.abs(x - trailX(z)) + n2 * 0.6);
      g *= 1 - tr * 0.92;
      const rk = clamp(smooth(0.6, 1.1, sl) + smooth(0.28, 0.5, noise2(x * 0.13, z * 0.13 + 9)) * 0.75 * smooth(3, 8, cs) * (1 - tr));
      const hi = smooth(24, 38, x);
      let col = mixc(C.sand, C.soil, smooth(1, 8, cs));
      col = mixc(col, C.trail, tr * 0.7);
      col = mixc(col, mixc(C.grass, C.high, hi), g);
      col = mixc(col, mixc(C.rock, C.rust, clamp(n2 * 0.8)), rk);
      if (h < 0) col = mixc(col, C.sea, smooth(0, -3, h) * 0.6);
      col = mulc(col, 1 + n * 0.25);
      c[0] = col[0];
      c[1] = col[1];
      c[2] = col[2];
      s[0] = (1 - rk) * (1 - g);
      s[1] = (1 - rk) * g;
      s[2] = rk;
    },
    { caustic: 0.5, wetColor: 0.42, steep: true },
  );

  const start = { x: 0.8, z: -24, heading: -0.12 };
  w.clear(start.x, start.z, 3.2);
  w.clear(start.x - 1, start.z + 5, 2.6);
  // schronienia – rozmieszczone tak, by do najbliższego dało się dojść w czasie zmierzchu
  bushShelter(w, 6.5, -11, -1.9);
  rockShelter(w, 12, -36, -1.2);
  bushShelter(w, 25, -24, -1.3);
  bushShelter(w, 11, 9, -2.2);
  rockShelter(w, 30, 6, -1.7);
  bushShelter(w, 6, 32, 2.6);
  rockShelter(w, 27, 34, -2.4);
  bushShelter(w, 42, -8, -1.4);
  rockShelter(w, 41, 25, -1.9);
  bushShelter(w, 38, -40, -0.9);
  bushShelter(w, 8, 46, 2.7);
  rockShelter(w, -4, -42, 0.7);
  for (let z = -50; z <= 50; z += 2.4) w.clear(trailX(z), z, 1.35);

  const K = w.K;
  const land = (x, z) => x - coast(z);
  const r = rng(7);
  const vary = (l, a, b) => l.map((p) => ({ ...p, s: r.range(a, b) }));
  const solidRocks = (list, k, geoR = 0.85) => {
    for (const p of list) w.addCollider(p.x, p.z, p.s * geoR, p.y + p.s * 0.62 * k * (p.ky ?? 1));
  };

  // opuncje drzewiaste i krzaczaste
  const trees = vary(w.place(46, { area: [-10, -52, 52, 52], min: 5.5, pad: 1.4, ok: (x, z, y) => land(x, z) > 5 && y > 0.7 && w.slope(x, z) < 0.7 && x < 40 }), 0.8, 1.25);
  for (let v = 0; v < 2; v++) w.scatter(P.opuntia(K, 'drzewo', 11 + v), trees.filter((_, i) => i % 2 === v), { cast: true, chunk: 40 });
  for (const p of trees) w.addCollider(p.x, p.z, 0.3 * p.s, p.y + 2.5);
  const bushes = vary(w.place(70, { area: [-12, -52, 50, 52], min: 3.6, pad: 0.7, avoid: 1, ok: (x, z, y) => land(x, z) > 4 && y > 0.5 && w.slope(x, z) < 0.8 }), 0.75, 1.2);
  for (let v = 0; v < 2; v++) w.scatter(P.opuntia(K, 'krzak', 21 + v), bushes.filter((_, i) => i % 2 === v), { cast: true, chunk: 40, far: 110 });
  for (const p of bushes) w.addCollider(p.x, p.z, 0.36 * p.s, p.y + 1.2);
  const low = vary(w.place(60, { area: [-12, -52, 50, 52], min: 2.4, pad: 0.4, avoid: 0.7, ok: (x, z, y) => land(x, z) > 3 && y > 0.4 }), 0.8, 1.2);
  w.scatter(P.opuntia(K, 'niska', 31), low, { cast: true, chunk: 40, far: 80 });
  for (const p of low) w.addCollider(p.x, p.z, 0.25 * p.s, p.y + 0.6);
  const cand = vary(w.place(12, { area: [2, -50, 44, 50], min: 9, pad: 1, avoid: 1, ok: (x, z) => land(x, z) > 8 }), 0.85, 1.3);
  w.scatter(P.candelabra(K, 3), cand, { cast: true, chunk: 64 });
  for (const p of cand) w.addCollider(p.x, p.z, 0.32 * p.s, p.y + 3);

  // krzewy zielone i suche
  const green = vary(w.place(210, { area: [-12, -56, 58, 56], min: 2.1, pad: 0.35, avoid: 0.55, ok: (x, z, y, q) => land(x, z) > 3.5 && y > 0.5 && (noise2(x * 0.1, z * 0.1 + 30) > -0.12 || q() < 0.15) }), 0.55, 1.25);
  for (let v = 0; v < 2; v++) w.scatter(P.shrub(K, { seed: 5 + v, r: 0.85, h: 0.75 + v * 0.18, n: 44, tint: v ? [1.05, 1, 0.82] : [0.92, 1, 0.95] }), green.filter((_, i) => i % 2 === v), { cast: true, chunk: 32, far: 95 });
  const dry = vary(w.place(120, { area: [-10, -56, 56, 56], min: 2.6, pad: 0.4, avoid: 0.5, ok: (x, z, y) => land(x, z) > 5 && y > 0.6 }), 0.8, 2.1);
  w.scatter(P.dryShrub(K, 9, 1), dry, { cast: true, chunk: 40, far: 80 });

  // trawy
  const gd = vary(w.place(1500, { area: [-14, -58, 58, 58], pad: -0.35, ok: (x, z, y, q) => land(x, z) > 2.5 && y > 0.35 && x < 34 + q() * 10 && (noise2(x * 0.16, z * 0.16) > 0 || q() < 0.22) }), 0.7, 1.5);
  w.scatter(P.grass(K, { seed: 3, n: 20, h: 0.42, seeds: 0, c0: '#7b6638', c1: '#d8c07a', far: 40 }), gd.filter((_, i) => i % 3), { chunk: 24, far: 40 });
  w.scatter(P.grass(K, { seed: 4, n: 24, h: 0.6, seeds: 3, c0: '#80693a', c1: '#dcc484', lean: 0.45, far: 48 }), gd.filter((_, i) => i % 3 === 0), { chunk: 24, far: 48, cast: true, castFar: 9 });
  const gh = vary(w.place(1100, { area: [24, -54, 58, 54], pad: -0.4, ok: (x, z, y, q) => q() < smooth(24, 36, x) }), 0.8, 1.6);
  w.scatter(P.grass(K, { seed: 6, n: 22, h: 0.42, c0: '#4a5a26', c1: '#a3b35a', far: 40 }), gh, { chunk: 24, far: 40 });

  // skały: plaża, wybrzeże, głazy lądowe, drobnica
  // dziesięć brył: kanciaste bloki, podłużne płyty i obłe głazy; dodatkowo różne proporcje i odcień
  const R = [
    [1, { planes: 10, round: 16, long: 0.78 }], [2, { planes: 16, round: 7, long: 0.92 }], [3, { planes: 9, round: 18, long: 0.6 }], [4, { planes: 20, round: 6, long: 0.85, rough: 0.16 }], [5, { planes: 12, round: 12, long: 0.7 }],
    [6, { planes: 14, round: 8, long: 1, rough: 0.14 }], [7, { planes: 8, round: 20, long: 0.86 }], [8, { planes: 18, round: 7, long: 0.66 }], [9, { planes: 11, round: 14, long: 0.95 }], [10, { planes: 13, round: 10, long: 0.55, rough: 0.13 }],
  ].map(([seed, o]) => P.boulder(K, seed, o));
  const q = rng(55);
  const TONES = [[1, 1, 1], [1.12, 1.02, 0.92], [0.82, 0.82, 0.86], [1.2, 0.96, 0.8], [0.92, 0.95, 0.9]];
  /** flat – zachowuje wysokość (na skałach przy brzegu siedzą zwierzęta). */
  const shape = (list, flat, sink) => {
    for (const p of list) {
      p.ky = flat ? 1 : q.range(0.72, 1.35);
      p.k = [p.s * q.range(0.82, 1.12), p.s * p.ky, p.s * q.range(0.82, 1.12)];
      p.tint = q.pick(TONES);
      p.form = (q() * R.length) | 0;
    }
    return w.settle(list, sink);
  };
  const scRock = (list, o) => R.forEach((g, v) => w.scatter(g, list.filter((p) => p.form === v), o));
  const shore = vary(w.place(150, { area: [-34, -56, 6, 56], min: 1.3, pad: 0.8, ok: (x, z, y, q) => Math.abs(land(x, z) + 1) < 4 && (cliffK(z) > 0.2 || noise2(z * 0.12, 5) > -0.1) && q() < 0.9 }), 0.4, 1.5);
  shape(shore, true, 0.1);
  scRock(shore, { cast: true, chunk: 48 });
  solidRocks(shore, 1);
  const inland = vary(w.place(95, { area: [-8, -54, 52, 54], min: 3, pad: 1.1, avoid: 0.9, ok: (x, z) => land(x, z) > 4 }), 0.35, 1.35);
  shape(inland, false, 0.16);
  scRock(inland, { cast: true, chunk: 48 });
  solidRocks(inland, 1);
  let ridge = vary(w.place(150, { area: [-22, -66, 66, 66], min: 2.4, clear: false, ok: (x, z) => Math.max(Math.abs(z) - 52, x - 52) > -1 && Math.max(Math.abs(z) - 52, x - 52) < 9 && land(x, z) > -4 }), 1.2, 3.2);
  // przewaga mniejszych głazów, kilka dużych
  for (const p of ridge) p.s = 0.7 + ((p.s - 1.2) / 2) ** 2 * 2.3;
  // na stromiźnie duży głaz by się nie utrzymał: zostaje u podnóża i na grani
  ridge = ridge.filter((p) => p.s < 0.95 || w.slope(p.x, p.z) < 1);
  shape(ridge, false, 0.26);
  scRock(ridge, { chunk: 64 });
  solidRocks(ridge, 1);
  // rumosz zsypany poniżej głazów
  const scree = [];
  for (const p of ridge)
    for (let i = 0; i < 4; i++) {
      const a = Math.atan2(p.up[0], p.up[2]) + (q() - 0.5) * 2.2;
      const d = p.s * q.range(0.9, 2);
      const x = p.x + Math.sin(a) * d;
      const z = p.z + Math.cos(a) * d;
      if (land(x, z) > 0) scree.push({ x, z, y: w.height(x, z), ry: q() * 6.28, s: q.range(0.12, 0.4) });
    }
  w.settle(scree, 0.12);
  for (let v = 0; v < 2; v++) w.scatter(P.boulder(K, 21 + v, { detail: 2, far: 110 }), scree.filter((_, i) => i % 2 === v), { chunk: 40, far: 110 });
  const peb = vary(w.place(900, { area: [-24, -56, 50, 56], pad: -0.7, ok: (x, z, y) => y > -0.4 && y < 14 && land(x, z) > -3 }), 0.04, 0.17);
  w.scatter(P.rock(K, 13, { detail: 1, far: 30 }), peb, { chunk: 24, far: 30, receive: false });

  // wyspy i wulkan na horyzoncie
  const far = mountains();
  w.group.add(far);

  return {
    world: w,
    start,
    env: {
      ocean: true,
      waterOpts: { size: 760, segs: 150, shallow: '#4fa39a', deep: '#17506e', clarity: 0.42, foam: 1, waves: 0.42, planar: false, underTint: '#2c6a78', center: [-40, 0] },
      mountains: far.material,
      sunAz: [2.0, -0.75], // azymut rano i o zachodzie (nad oceanem)
      moon: [-0.5, 0.36, 0.78],
      sky: {
        morning: ['#5f97cc', '#f1dfc4'], noon: ['#3f82c4', '#c9deea'], evening: ['#8fa3b8', '#ffc27a'], dusk: ['#5d6685', '#f59a5a'], night: ['#0c1f40', '#2f5078'],
      },
      ground: '#7d6450',
      fog: [0.0042, 0.0105],
      fogTint: '#b9c3c8',
      under: { color: '#2f7080', density: 0.09 },
      wind: [0.4, 1.15],
      mist: null,
    },
    foods: foods(w, land),
    fauna: fauna(w, shore, r),
    predators: [{ kind: 'myszolow', name: 'Myszołów galapagoski', make: () => A.hawk(w.A), fly: true, center: [8, 0], radius: 24, height: 10, detect: 13, attack: 3.2, speed: 6.2, scale: 1.25 }],
    audio: 'ocean',
  };
}

function mountains() {
  const pos = [];
  const col = [];
  const idx = [];
  const N = 220;
  for (let i = 0; i <= N; i++) {
    const a = -0.95 + (i / N) * 4.6; // od oceanu przez północ i wschód
    const land = smooth(-0.95, -0.35, a) * smooth(3.65, 3.1, a);
    const v = Math.exp(-(((a - 0.12) / 0.3) ** 2)) * 52 - Math.exp(-(((a - 0.13) / 0.07) ** 2)) * 7;
    const v2 = Math.exp(-(((a - 1.6) / 0.5) ** 2)) * 34 + Math.exp(-(((a - 0.75) / 0.2) ** 2)) * 17;
    const h = land * (9 + v + v2 + fbm2(a * 7, 2, 4) * 9);
    for (const t of [0, 0.45, 1]) {
      const R = 430 + (1 - t) * -40;
      pos.push(Math.sin(a) * R, -2 + h * t, Math.cos(a) * R);
      const k = 0.8 + 0.35 * t + fbm2(a * 40, t * 4, 3) * 0.35;
      col.push(k, k, k);
    }
    if (i < N) for (const q of [0, 1]) {
      const b = i * 3 + q;
      idx.push(b, b + 1, b + 3, b + 1, b + 4, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  m.frustumCulled = false;
  m.renderOrder = -5;
  m.name = 'gory';
  return m;
}

function foods(w, land) {
  const K = w.K;
  const walk = (x, z, y) => y > 0.35 && land(x, z) > 2.5 && w.slope(x, z) < 0.6 && x < 50 && Math.abs(z) < 49;
  const S = (n, o) => w.place(n, { area: [-14, -49, 50, 49], min: 3.2, avoid: 1.1, clear: false, seed: o.seed, ok: (x, z, y, r) => walk(x, z, y) && w.shelters.every((s) => Math.hypot(s.x - x, s.z - z) > 3.2) && (!o.ok || o.ok(x, z, y, r)) });
  const nearTrail = (x, z, y, r) => Math.abs(x - trailX(z)) < 7 || r() < 0.42;
  const at = (x, z, ry = 0) => ({ x, y: w.height(x, z), z, ry, s: 1 });
  const padMat = K.get('pad', () => null);
  return [
    { id: 'pad', name: 'człon opuncji', plant: true, geo: P.fallenPadsGeometry(2), mat: padMat, color: '#7fae4a', r: 0.3, items: [at(0.2, -21.4), at(3.4, -19, 1), at(-2.6, -16.5, 2), ...S(34, { seed: 71, ok: nearTrail })] },
    { id: 'owoc', name: 'owoc opuncji', plant: true, geo: P.opuntiaFruitGeometry(), mat: K.solid(45, 0), color: '#c0483a', r: 0.18, items: [at(-1.6, -20), at(2.4, -14.5, 1), ...S(26, { seed: 72, ok: nearTrail })] },
    {
      id: 'lisc', name: 'liście krzewu', plant: true,
      ...(({ geo, mat }) => ({ geo, mat }))(P.shrub(K, { seed: 77, r: 0.34, h: 0.42, n: 20, branches: false, tint: [1.25, 1.3, 0.8] })[0]), color: '#8dbb45', r: 0.3,
      items: [at(3.6, -23, 1), at(-0.6, -12.5, 2), ...S(26, { seed: 73 })],
    },
    { id: 'trawa', name: 'trawa wyżynna', plant: true, geo: P.grass(K, { seed: 88, n: 34, h: 0.52, w: 0.04, c0: '#4c7a22', c1: '#b6db5c', spread: 0.2, seeds: 2 })[0].geo, mat: K.solid(48, 1), color: '#9ac24a', r: 0.25, items: S(24, { seed: 74, ok: (x) => x > 27 }) },
  ];
}

function fauna(w, shore, r) {
  const A2 = w.A;
  const big = shore.filter((p) => p.s > 0.85 && p.y > -0.7).sort((a, b) => Math.hypot(a.x, a.z + 10) - Math.hypot(b.x, b.z + 10));
  const top = (p) => p.y + p.s * 0.6;
  const out = [];
  for (const p of big.slice(0, 2)) out.push({ type: 'stoi', model: A.reptile(A2, 'morski'), x: p.x, y: top(p), z: p.z, ry: r() * 6.28, scale: 1.35 });
  for (const p of big.slice(4, 6)) out.push({ type: 'stoi', model: A.booby(A2), x: p.x, y: top(p) - 0.04, z: p.z, ry: r() * 6.28, scale: 1 });
  out.push({ type: 'chodzi', model: A.reptile(A2, 'ladowy'), x: 18, z: 14, area: 6, speed: 0.25, scale: 1.4, r: 0.5 });
  const crabs = [];
  for (const p of shore.filter((q) => q.y > -0.9 && q.s < 1.1).slice(0, 16)) crabs.push({ x: p.x + r.range(-1.2, 1.2), z: p.z + r.range(-1.2, 1.2) });
  for (let i = 0; i < 6; i++) crabs.push({ x: coast(-14 + i * 2) + r.range(0.5, 3), z: -14 + i * 2 });
  out.push({ type: 'kraby', geo: A.crabGeometry(), mat: A2.gloss, items: crabs, rocks: shore });
  for (let i = 0; i < 4; i++) out.push({ type: 'zieba', model: A.finch(A2), x: 2 + i * 3, z: -20 + i * 6, scale: 1.3 });
  for (let i = 0; i < 3; i++) out.push({ type: 'krazy', model: A.frigate(A2), cx: -42 - i * 9, cz: 6 + i * 16, R: 17 + i * 6, h: 13 + i * 4, speed: 0.17 - i * 0.03, scale: 1.5, ph: i * 2 });
  return out;
}
