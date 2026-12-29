// Zwierzęta: modele z przekrojów, scalone do kilku ruchomych części. Przód modelu: +Z.
import * as THREE from 'three';
import { loft, ball, rod, merge, paint, lin, mixc, mulc, xf } from '../core/geo.js';
import { solidMaterial } from '../core/materials.js';
import { noise3, smooth, clamp, damp, rng } from '../core/noise.js';

const TAU = Math.PI * 2;
const C = lin;
const nz = (x, y, z, f = 8) => noise3(x * f, y * f, z * f);

/** Materiały wspólne dla wszystkich zwierząt jednej sceny. */
export class AnimalKit {
  constructor() {
    this.mat = solidMaterial({});
    this.wing = solidMaterial({ side: THREE.DoubleSide });
    this.plain = solidMaterial({ map: null }); // bez faktury – czysta biel piór
    this.gloss = solidMaterial({ gloss: 0.55 });
    this.glass = new THREE.MeshLambertMaterial({ color: '#dfeef2', transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false });
  }
}

export function part(parent, geo, mat, pos = [0, 0, 0], shadow = true) {
  const g = new THREE.Group();
  g.position.set(...pos);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = shadow;
  g.add(m);
  parent.add(g);
  return g;
}
export const eye = (x, y, z, r, iris = '#1a120a') => [
  paint(ball(r, 8, { p: [x, y, z] }), (px) => (Math.abs(px) > Math.abs(x) + r * 0.45 ? [0.005, 0.005, 0.005] : C(iris))),
  paint(ball(r * 0.25, 4, { p: [x + Math.sign(x) * r * 0.8, y + r * 0.4, z + r * 0.35] }), [2, 2, 2]),
];

// ------------------------------------------------------------------ skrzydło z lotkami
function wingGeometry({ span, chord, fingers = 6, tipSpread = 0.5, top, under, band, coverts, sweep = 0.1, pointed = 0 }) {
  // skrzydło prawe-lewe budowane wzdłuż +X; przód +Z; część wewnętrzna i zewnętrzna osobno
  const inner = [];
  const outer = [];
  const mid = span * 0.46;
  const feather = (arr, x0, z0, a, len, w, off, y = 0) => {
    const pos = [];
    const idx = [];
    const uv = [];
    const n = 4;
    const dx = Math.sin(a);
    const dz = -Math.cos(a);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const ww = w * (t < 0.75 ? 1 : 1 - (t - 0.75) * 2.9) * 0.5;
      for (const s of [-1, 1]) {
        pos.push(x0 + dx * len * t - dz * ww * s - off, y - t * 0.012, z0 + dz * len * t + dx * ww * s);
        uv.push(s * 0.5 + 0.5, t * 3);
      }
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    let q = 0;
    paint(g, () => {
      const i = (q++ / 2) | 0;
      const t = i / n;
      const base = mixc(C(under), C(top), smooth(0.35, 0.95, t));
      return band && i % 2 ? mulc(base, 0.6) : base;
    });
    arr.push(g);
  };
  const nS = 9;
  for (let i = 0; i < nS; i++) {
    const t = i / (nS - 1);
    feather(inner, t * mid, 0, 0.02 + t * 0.06, chord * (0.92 + 0.08 * Math.sin(t * 3)), (mid / nS) * 1.7, 0);
  }
  const nP = 6 + fingers;
  for (let i = 0; i < nP; i++) {
    const t = i / (nP - 1);
    const a = 0.08 + Math.pow(t, 1.25) * (1.25 + tipSpread * 0.2);
    const len = chord * (0.95 + t * (span - mid) * (0.62 / chord) * (1 - pointed * 0.0) * (t < 0.98 ? 1 : 0.94));
    feather(outer, mid + t * (span - mid) * 0.42, -t * 0.02, a, len, chord * (0.24 - t * 0.1), mid, t * 0.004);
  }
  // pokrywy i ramię
  const cov = (x0, x1, off, r0, r1, z1) =>
    loft(
      [
        { p: [x0 - off, 0.004, 0], rx: chord * 0.34, rt: r0, rb: r0 * 0.7 },
        { p: [(x0 + x1) / 2 - off, 0.01, chord * 0.05], rx: chord * 0.33, rt: r0 * 0.9, rb: r0 * 0.6 },
        { p: [x1 - off, 0, z1], rx: chord * 0.22, rt: r1, rb: r1 * 0.6 },
      ],
      { radial: 8, sub: 3, color: (x, y, z) => mulc(mixc(C(coverts ?? top), C(top), 0.5 + nz(x, y, z, 14) * 0.7), y < 0 ? 0.85 : 1) },
    );
  inner.push(xf(cov(-0.02, mid, 0, span * 0.03, span * 0.022, chord * 0.04), { p: [0, 0, -chord * 0.12] }));
  outer.push(xf(cov(mid, mid + (span - mid) * 0.5, mid, span * 0.022, span * 0.008, -chord * 0.16 - sweep * chord), { p: [0, 0, -chord * 0.1] }));
  return { inner: merge(inner), outer: merge(outer), mid };
}

function attachWings(kit, root, w, at) {
  const G = wingGeometry(w);
  const out = [];
  for (const s of [1, -1]) {
    const a = new THREE.Group();
    a.position.set(at[0] * s, at[1], at[2]);
    a.scale.x = s;
    const im = new THREE.Mesh(G.inner, kit.wing);
    const o = new THREE.Group();
    o.position.x = G.mid;
    const om = new THREE.Mesh(G.outer, kit.wing);
    im.castShadow = om.castShadow = true;
    o.add(om);
    a.add(im, o);
    root.add(a);
    out.push({ a, o, s });
  }
  return (up, fold = 0) => {
    for (const w2 of out) {
      w2.a.rotation.z = w2.s * up;
      w2.o.rotation.z = up * 0.35 - 0.1 + fold * 0.2;
      w2.o.rotation.y = fold;
    }
  };
}

function fan({ p, n, len, w, spread, c0, c1, band }) {
  const g = [];
  for (let i = 0; i < n; i++) {
    const a = (i / (n - 1) - 0.5) * spread;
    const q = new THREE.PlaneGeometry(w, len, 1, 5);
    q.rotateX(-Math.PI / 2);
    q.translate(0, 0, -len / 2);
    let k = 0;
    paint(q, () => {
      const r = 1 - ((k++ / 2) | 0) / 5;
      const b = mixc(C(c0), C(c1), r);
      return band && ((k / 2) | 0) % 2 ? mulc(b, 0.6) : b;
    });
    g.push(xf(q, { r: [0, -a, 0], p: [p[0], p[1] - Math.abs(a) * 0.02 - i * 0.0015, p[2]] }));
  }
  return g;
}

// ------------------------------------------------------------------ ptaki w locie: myszołów, fregata
export function hawk(kit) {
  const root = new THREE.Group();
  const col = (x, y, z) => mixc(C('#3a2718'), C('#8a5b34'), 0.28 + nz(x, y, z, 11) * 0.8 + (y < 0 ? 0.15 : 0));
  const body = merge([
    loft(
      [
        { p: [0, 0, -0.62], rx: 0.05, ry: 0.04 },
        { p: [0, 0, -0.35], rx: 0.13, ry: 0.12 },
        { p: [0, -0.01, 0.05], rx: 0.19, ry: 0.18 },
        { p: [0, 0.02, 0.33], rx: 0.14, ry: 0.14 },
        { p: [0, 0.05, 0.5], rx: 0.1, ry: 0.105 },
      ],
      { radial: 12, sub: 4, color: col },
    ),
    fan({ p: [0, 0.01, -0.42], n: 9, len: 0.62, w: 0.13, spread: 1.05, c0: '#8d7a62', c1: '#4a3a2b', band: true }),
    [-1, 1].flatMap((s) => [
      rod([s * 0.07, -0.12, -0.12], [s * 0.08, -0.27, -0.2], 0.05, 0.022, { color: () => C('#5b3a22') }),
      rod([s * 0.08, -0.26, -0.2], [s * 0.08, -0.34, -0.3], 0.02, 0.017, { color: () => C('#d9b13a') }),
      ...[-0.5, 0, 0.5].map((a) => rod([s * 0.08, -0.34, -0.3], [s * 0.08 + Math.sin(a) * 0.08, -0.38, -0.3 - Math.cos(a) * 0.08], 0.013, 0.006, { color: () => C('#d9b13a') })),
    ]),
  ]);
  part(root, body, kit.mat);
  const head = merge([
    paint(ball([0.115, 0.11, 0.135], 12), (x, y, z) => col(x + 3, y, z)),
    loft(
      [
        { p: [0, 0.01, 0.1], rx: 0.045, ry: 0.045 },
        { p: [0, 0.0, 0.17], rx: 0.032, ry: 0.036 },
        { p: [0, -0.045, 0.215], rx: 0.008, ry: 0.01 },
      ],
      { radial: 8, sub: 3, color: (x, y, z) => (z < 0.13 ? C('#e0b83c') : C('#39404a')) },
    ),
    ...eye(0.092, 0.03, 0.07, 0.024, '#7a3f16'),
    ...eye(-0.092, 0.03, 0.07, 0.024, '#7a3f16'),
  ]);
  const h = part(root, head, kit.mat, [0, 0.09, 0.56]);
  const flap = attachWings(kit, root, { span: 1.45, chord: 0.5, fingers: 3, top: '#3f2c1c', under: '#b3a48e', coverts: '#6b4527', band: true }, [0.12, 0.06, 0.12]);
  return {
    root,
    update(t, k = 1) {
      flap(0.2 + Math.sin(t * 2.2) * 0.1 * k + Math.sin(t * 9) * 0.35 * Math.max(0, k - 1));
      h.rotation.y = Math.sin(t * 0.8) * 0.25;
    },
  };
}

export function frigate(kit) {
  const root = new THREE.Group();
  const col = (x, y, z) => mixc(C('#0d0d10'), C('#2a2a30'), 0.4 + nz(x, y, z, 9) * 0.6);
  const body = merge([
    loft(
      [
        { p: [0, 0, -0.6], rx: 0.03, ry: 0.03 },
        { p: [0, 0, -0.2], rx: 0.1, ry: 0.1 },
        { p: [0, 0, 0.2], rx: 0.11, ry: 0.11 },
        { p: [0, 0.05, 0.42], rx: 0.07, ry: 0.075 },
        { p: [0, 0.07, 0.52], rx: 0.06, ry: 0.06 },
        { p: [0, 0.06, 0.6], rx: 0.02, ry: 0.02 },
        { p: [0, 0.05, 0.74], rx: 0.012, ry: 0.012 },
        { p: [0, 0.02, 0.77], rx: 0.004, ry: 0.004 },
      ],
      { radial: 8, sub: 2, color: (x, y, z) => (z > 0.58 ? C('#a9aeb2') : col(x, y, z)) },
    ),
    paint(ball([0.055, 0.07, 0.08], 8, { p: [0, -0.02, 0.46] }), '#c01f22'),
    ...[-0.16, 0.16].map((a) => xf(rod([0, 0, 0], [0, 0, -0.62], 0.05, 0.004, { color: () => C('#121215') }), { p: [0, 0, -0.42], r: [0, a, 0] })),
  ]);
  part(root, body, kit.mat, [0, 0, 0], false);
  const flap = attachWings(kit, root, { span: 1.55, chord: 0.3, fingers: 1, top: '#121216', under: '#2a2a30', sweep: 0.5 }, [0.07, 0.04, 0.12]);
  return { root, update: (t) => flap(0.24 + Math.sin(t * 1.7) * 0.12) };
}

/** Niewielka zięba Darwina – na ziemi skrzydła złożone przy ciele, w locie rozpostarte z lotkami. */
export function finch(kit) {
  const root = new THREE.Group();
  const col = (x, y, z) => mixc(C('#2e2620'), C('#7a6a55'), 0.35 + nz(x, y, z, 26) * 0.6 + (y < 0.1 ? 0.25 : 0));
  part(
    root,
    merge([
      loft(
        [
          { p: [0, 0.07, -0.2], rx: 0.018, ry: 0.01 },
          { p: [0, 0.09, -0.09], rx: 0.03, ry: 0.025 },
          { p: [0, 0.11, 0.0], rx: 0.058, ry: 0.06 },
          { p: [0, 0.15, 0.06], rx: 0.05, ry: 0.052 },
          { p: [0, 0.18, 0.09], rx: 0.042, ry: 0.042 },
          { p: [0, 0.18, 0.13], rx: 0.024, ry: 0.026 },
          { p: [0, 0.172, 0.165], rx: 0.004, ry: 0.004 },
        ],
        { radial: 8, sub: 3, color: (x, y, z) => (z > 0.128 ? C('#231d18') : col(x, y, z)) },
      ),
      ...eye(0.036, 0.19, 0.1, 0.009),
      ...eye(-0.036, 0.19, 0.1, 0.009),
    ]),
    kit.mat,
  );
  const legs = part(root, merge([-1, 1].map((s) => rod([s * 0.02, 0, 0], [s * 0.022, -0.06, 0.01], 0.006, 0.005, { color: () => C('#1d1814') }))), kit.mat, [0, 0.06, 0]);
  const air = new THREE.Group();
  air.position.set(0, 0.135, 0.045);
  root.add(air);
  const beat = attachWings(kit, air, { span: 0.27, chord: 0.12, fingers: 2, top: '#3d3228', under: '#8f7e68', coverts: '#5d4e3e' }, [0.03, 0, 0]);
  let open = 0;
  let power = 1;
  let ph = 0;
  const wings = [-1, 1].map((s) => {
    const g = part(root, paint(ball([0.016, 0.034, 0.09], 8, { p: [0, -0.01, -0.05] }), '#40362c'), kit.mat, [s * 0.052, 0.13, 0.02]);
    return [g, s];
  });
  return {
    root,
    /** flap: 1 – uderza skrzydłami, 0 – ślizg ze skrzydłami przy ciele. */
    update(t, fly, dt = 0.016, flap = 1) {
      open = damp(open, fly ? 1 : 0, 16, dt);
      power = damp(power, flap, 16, dt);
      ph += dt * 46;
      const spread = open * (0.35 + 0.65 * power);
      air.visible = spread > 0.08;
      air.scale.setScalar(Math.max(0.01, spread));
      beat(0.12 + Math.sin(ph) * 0.85 * power, (1 - power) * 1.2 + Math.max(0, Math.cos(ph)) * 0.35 * power);
      for (const [g] of wings) g.visible = spread < 0.6;
      legs.rotation.x = open * 1.35;
      root.children[0].rotation.x = fly ? 0.15 : Math.max(0, Math.sin(t * 2.1) - 0.8) * 2.2;
    },
  };
}

export function booby(kit) {
  const root = new THREE.Group();
  part(
    root,
    merge([
      loft(
        [
          { p: [0, 0.3, -0.52], rx: 0.03, ry: 0.02 },
          { p: [0, 0.4, -0.25], rx: 0.13, ry: 0.11 },
          { p: [0, 0.52, 0.0], rx: 0.17, ry: 0.19 },
          { p: [0, 0.74, 0.12], rx: 0.09, ry: 0.1 },
          { p: [0, 0.9, 0.14], rx: 0.065, ry: 0.07 },
        ],
        { radial: 10, sub: 4, color: (x, y, z) => (z < -0.22 || (Math.abs(x) > 0.1 && z < 0.06) ? mixc(C('#4b3a2a'), C('#7d664d'), nz(x, y, z, 14) + 0.4) : C('#eceae2')) },
      ),
      ...[-1, 1].flatMap((s) => [
        paint(ball([0.035, 0.12, 0.3], 8, { p: [s * 0.16, 0.48, -0.14], r: [0.35, 0, 0] }), (x, y, z) => mixc(C('#41301f'), C('#6e573f'), nz(x, y, z, 18) + 0.4)),
        rod([s * 0.07, 0.35, 0.02], [s * 0.08, 0.03, 0.05], 0.022, 0.018, { color: () => C('#3a9ccf') }),
        paint(ball([0.055, 0.012, 0.085], 8, { p: [s * 0.08, 0.015, 0.1] }), '#45aede'),
      ]),
    ]),
    kit.mat,
  );
  const head = part(
    root,
    merge([
      paint(ball([0.075, 0.08, 0.095], 10, { p: [0, 0.05, 0.03] }), (x, y, z) => mixc(C('#d8d0c0'), C('#8a7a64'), nz(x, y, z, 34) + 0.35)),
      rod([0, 0.045, 0.1], [0, 0.02, 0.3], 0.035, 0.006, { color: () => C('#7389a5') }),
      ...eye(0.06, 0.075, 0.075, 0.015, '#d9c65a'),
      ...eye(-0.06, 0.075, 0.075, 0.015, '#d9c65a'),
    ]),
    kit.mat,
    [0, 0.93, 0.14],
  );
  return {
    root,
    update(t) {
      head.rotation.y = Math.sin(t * 0.5) * 0.9 + Math.sin(t * 1.3) * 0.2;
      head.rotation.x = Math.sin(t * 0.7) * 0.15;
    },
  };
}

// ------------------------------------------------------------------ brodzące: bocian, czapla
export function wader(kit, kind) {
  const stork = kind === 'bocian';
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const W = C('#f1efe8');
  const legC = C(stork ? '#c8342c' : '#5c4a40');
  const grey = (x, y, z) => mixc(C('#6b7c8f'), C('#a4b1bd'), 0.4 + nz(x, y, z, 12) * 0.8);
  const LEG = 1.45;
  const bodyCol = (x, y, z) => {
    if (stork) return z < -0.28 - y * 0.0 && y < LEG + 0.5 ? mixc(C('#15161b'), C('#2c2e36'), nz(x, y, z, 14) + 0.3) : mulc(W, 0.94 + nz(x, y, z, 12) * 0.14);
    return y < LEG + 0.06 && z > 0 ? C('#d9d4cb') : grey(x, y, z);
  };
  part(
    body,
    merge([
      loft(
        [
          { p: [0, LEG - 0.02, -0.92], rx: 0.03, ry: 0.02 },
          { p: [0, LEG + 0.12, -0.62], rx: 0.14, ry: 0.11 },
          { p: [0, LEG + 0.26, -0.2], rx: 0.25, ry: 0.27 },
          { p: [0, LEG + 0.3, 0.2], rx: 0.22, ry: 0.25 },
          { p: [0, LEG + 0.38, 0.45], rx: 0.12, ry: 0.14 },
        ],
        { radial: 12, sub: 4, color: bodyCol },
      ),
      ...[-1, 1].flatMap((s) => [
        paint(ball([0.05, 0.2, 0.5], 10, { p: [s * 0.23, LEG + 0.27, -0.2], r: [0.28, s * 0.08, 0] }), (x, y, z) =>
          stork ? (y > LEG + 0.29 - z * 0.12 ? W : mixc(C('#101116'), C('#2a2c35'), nz(x, y, z, 16) + 0.3)) : z > 0.12 ? C('#25303c') : grey(x, y, z)),
        ...[0, 1, 2, 3].map((i) =>
          rod([s * (0.2 - i * 0.03), LEG + 0.2 - i * 0.03, -0.5], [s * (0.1 - i * 0.02), LEG + 0.02 - i * 0.012, -0.98 + i * 0.05], 0.045, 0.006, { color: () => C(stork ? '#14151a' : '#39434f') })),
      ]),
    ]),
    kit.mat,
  );
  // szyja z głową – obrót u podstawy i dodatkowy przegub
  const neckLen = 0.72;
  const neckC = (x, y, z) => (stork ? W : z > 0.09 && Math.abs(x) < 0.04 && Math.sin(y * 40) > 0.1 ? C('#2c343e') : C('#d5cfc6'));
  const neck = part(
    body,
    merge([
      loft(
        [
          { p: [0, -0.1, -0.06], rx: 0.12, ry: 0.13 },
          { p: [0, 0.12, 0.1], rx: 0.085, ry: 0.09 },
          { p: [0, 0.36, 0.09], rx: 0.055, ry: 0.06 },
          { p: [0, 0.58, 0.02], rx: 0.05, ry: 0.052 },
          { p: [0, neckLen, 0.06], rx: 0.055, ry: 0.055 },
        ],
        { radial: 9, sub: 4, up: [0, 0, 1], color: neckC },
      ),
      !stork &&
        [-0.03, 0, 0.03].map((x) => rod([x, 0.0, 0.14], [x * 2, -0.24, 0.24], 0.02, 0.003, { color: () => C('#cfcac0') })),
    ]),
    kit.mat,
    [0, LEG + 0.4, 0.42],
  );
  const beakC = stork ? '#d23a2a' : '#cf9a35';
  const head = part(
    neck,
    merge([
      paint(ball([0.075, 0.08, 0.12], 10, { p: [0, 0.03, 0.03] }), (x, y, z) => (!stork && y > 0.055 && Math.abs(x) > 0.018 ? C('#1c2430') : W)),
      loft(
        [
          { p: [0, 0.03, 0.11], rx: 0.036, ry: 0.036 },
          { p: [0, 0.015, 0.34], rx: 0.02, ry: 0.022 },
          { p: [0, 0.0, 0.62], rx: 0.004, ry: 0.004 },
        ],
        { radial: 7, sub: 3, color: (x, y) => (!stork && y > 0.028 ? C('#5a6570') : C(beakC)) },
      ),
      !stork && [-1, 1].map((s) => rod([s * 0.04, 0.09, -0.04], [s * 0.05, 0.05, -0.34], 0.014, 0.002, { color: () => C('#1c2430') })),
      ...eye(0.064, 0.045, 0.07, 0.016, stork ? '#120d0a' : '#e2c02f'),
      ...eye(-0.064, 0.045, 0.07, 0.016, stork ? '#120d0a' : '#e2c02f'),
    ]),
    kit.mat,
    [0, neckLen, 0.06],
  );
  const thigh = LEG * 0.48;
  const shin = LEG * 0.52;
  const gT = merge([rod([0, 0.05, 0], [0, -thigh, 0], 0.055, 0.024, { sub: 3, color: (x, y) => (y > -0.14 ? (stork ? W : C('#8b8f94')) : legC) }), paint(ball(0.033, 6, { p: [0, -thigh, 0] }), legC)]);
  const gS = merge([
    rod([0, 0, 0], [0, -shin, 0], 0.024, 0.019, { color: () => legC }),
    ...[-0.6, 0, 0.6, Math.PI].map((a) => rod([0, -shin + 0.01, 0], [Math.sin(a) * 0.17, -shin, Math.cos(a) * (a > 3 ? 0.1 : 0.19)], 0.015, 0.006, { color: () => legC })),
  ]);
  const legs = [-1, 1].map((s) => {
    const a = part(body, gT, kit.mat, [s * 0.1, LEG, -0.04]);
    const b = part(a, gS, kit.mat, [0, -thigh, 0]);
    return { a, b };
  });
  let ph = 0;
  return {
    root,
    height: 2.5,
    /** st: { speed, peck 0..1 } */
    update(t, st = {}, dt = 0.016) {
      const v = st.speed ?? 0;
      ph += v * dt * 2.1;
      const k = clamp(v * 1.6);
      legs.forEach((l, i) => {
        const p = ph + i * Math.PI;
        const s = Math.sin(p);
        l.a.rotation.x = -s * 0.42 * k - Math.max(0, Math.cos(p)) * 0.35 * k;
        l.b.rotation.x = Math.max(0, Math.cos(p)) * 1.0 * k;
      });
      body.position.y = Math.abs(Math.sin(ph)) * 0.03 * k;
      const peck = st.peck ?? 0;
      const idle = Math.max(0, Math.sin(t * 0.33)) * 0.4 * (1 - k);
      neck.rotation.x = 0.05 + idle * 0.7 + peck * 1.55 + Math.sin(ph * 2) * 0.05 * k;
      head.rotation.x = 0.12 + idle * 0.3 + peck * 0.15;
      head.rotation.y = Math.sin(t * 0.6) * 0.35 * (1 - peck);
      body.rotation.x = peck * 0.32;
    },
  };
}

// ------------------------------------------------------------------ czworonogi: lis, wydra
export function quadruped(kit, kind) {
  const fox = kind === 'lis';
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const H = fox ? 0.86 : 0.5;
  const pal = fox
    ? { a: '#a2552b', b: '#d48a4c', belly: '#e9ddcb', leg: '#1e1613', tip: '#efe6d8' }
    : { a: '#2e1d14', b: '#64442f', belly: '#a88f74', leg: '#23160f', tip: '#2e1d14' };
  const fur = (x, y, z) => mixc(C(pal.a), C(pal.b), 0.5 + nz(x, y, z, 13) * 0.75);
  const bodyC = (x, y, z, u, a, cy) => (cy < -0.62 ? mixc(fur(x, y, z), C(pal.belly), 0.85) : fur(x, y, z));
  const secs = fox
    ? [
        { p: [0, H - 0.02, -0.82], rx: 0.1, ry: 0.12 },
        { p: [0, H, -0.62], rx: 0.19, ry: 0.23 },
        { p: [0, H + 0.03, -0.2], rx: 0.19, ry: 0.23 },
        { p: [0, H + 0.01, 0.28], rx: 0.21, ry: 0.26 },
        { p: [0, H + 0.05, 0.6], rx: 0.17, ry: 0.21 },
        { p: [0, H + 0.13, 0.82], rx: 0.13, ry: 0.15 },
      ]
    : [
        { p: [0, H - 0.03, -0.95], rx: 0.14, ry: 0.13 },
        { p: [0, H + 0.06, -0.62], rx: 0.25, ry: 0.27 },
        { p: [0, H + 0.1, -0.15], rx: 0.25, ry: 0.27 },
        { p: [0, H + 0.08, 0.35], rx: 0.22, ry: 0.24 },
        { p: [0, H + 0.16, 0.72], rx: 0.18, ry: 0.19 },
        { p: [0, H + 0.24, 0.95], rx: 0.16, ry: 0.16 },
      ];
  part(body, merge([loft(secs, { radial: 14, sub: 4, color: bodyC })]), kit.mat);
  // głowa
  const hp = fox ? [0, H + 0.2, 0.94] : [0, H + 0.3, 1.04];
  const hs = fox
    ? [
        { p: [0, 0, -0.12], rx: 0.13, ry: 0.13 },
        { p: [0, 0.03, 0.04], rx: 0.155, ry: 0.13 },
        { p: [0, 0, 0.17], rx: 0.1, ry: 0.09 },
        { p: [0, -0.035, 0.32], rx: 0.05, ry: 0.048 },
        { p: [0, -0.04, 0.43], rx: 0.03, ry: 0.03 },
      ]
    : [
        { p: [0, 0, -0.14], rx: 0.15, ry: 0.15 },
        { p: [0, 0.02, 0.02], rx: 0.175, ry: 0.145 },
        { p: [0, 0, 0.15], rx: 0.15, ry: 0.11 },
        { p: [0, -0.02, 0.25], rx: 0.1, ry: 0.075 },
        { p: [0, -0.02, 0.3], rx: 0.04, ry: 0.04 },
      ];
  const head = part(
    body,
    merge([
      loft(hs, { radial: 12, sub: 4, color: (x, y, z, u, a, cy) => (cy < -0.1 && z > (fox ? 0.06 : -0.1) ? mixc(fur(x, y, z), C(pal.belly), 0.92) : fur(x, y, z)) }),
      paint(ball(fox ? 0.032 : 0.042, 8, { p: [0, fox ? -0.02 : 0.015, fox ? 0.445 : 0.3] }), '#0c0a0a'),
      ...eye(fox ? 0.088 : 0.098, 0.055, fox ? 0.155 : 0.17, fox ? 0.02 : 0.021, fox ? '#b0701c' : '#1a100a'),
      ...eye(fox ? -0.088 : -0.098, 0.055, fox ? 0.155 : 0.17, fox ? 0.02 : 0.021, fox ? '#b0701c' : '#1a100a'),
      ...[-1, 1].map((s) =>
        fox
          ? xf(paint(new THREE.ConeGeometry(0.075, 0.24, 5).scale(1, 1, 0.42), (x, y, z) => (z > 0.005 && y < 0.05 ? C('#e6d6c4') : y > 0.03 ? C('#1b1412') : C(pal.a))), { p: [s * 0.1, 0.23, -0.01], r: [-0.1, s * 0.35, -s * 0.18] })
          : paint(ball([0.035, 0.035, 0.02], 7, { p: [s * 0.155, 0.1, -0.01] }), '#3a2519')),
      !fox && [-1, 1].flatMap((s) => [0, 1, 2].map((i) => rod([s * 0.08, -0.03 - i * 0.012, 0.24], [s * 0.26, -0.06 - i * 0.035, 0.2], 0.003, 0.001, { radial: 3, color: () => C('#d8cdbd') }))),
    ]),
    kit.mat,
    hp,
  );
  // nogi
  const L = H - 0.06;
  const legR = fox ? [0.085, 0.045, 0.036] : [0.12, 0.085, 0.07];
  const legG = (hind) =>
    merge([
      loft(
        [
          { p: [0, 0.08, 0], rx: legR[0] * (hind ? 1.25 : 1), ry: legR[0] * (hind ? 1.7 : 1.2) },
          { p: [0, -L * 0.35, hind ? 0.03 : 0], rx: legR[1] * 1.25, ry: legR[1] * 1.4 },
          { p: [0, -L * 0.6, hind ? -0.09 : -0.01], rx: legR[1], ry: legR[1] },
          { p: [0, -L * 0.94, hind ? -0.03 : 0], rx: legR[2], ry: legR[2] },
        ],
        { radial: 8, sub: 3, up: [0, 0, 1], color: (x, y, z) => mixc(fur(x, y + 2, z), C(pal.leg), smooth(-L * 0.25, -L * 0.6, y)) },
      ),
      paint(ball([legR[2] * 1.3, 0.035, legR[2] * 1.9], 8, { p: [0, -L + 0.02, 0.03] }), pal.leg),
    ]);
  const gf = legG(false);
  const gh = legG(true);
  const w = fox ? 0.125 : 0.18;
  const zf = fox ? 0.42 : 0.42;
  const zh = fox ? -0.6 : -0.58;
  const legs = [[w, zf], [-w, zf], [w, zh], [-w, zh]].map(([x, z], i) => part(body, i < 2 ? gf : gh, kit.mat, [x, L, z]));
  const tail = part(
    body,
    loft(
      fox
        ? [
            { p: [0, 0, 0.05], rx: 0.06, ry: 0.06 },
            { p: [0, -0.1, -0.24], rx: 0.13, ry: 0.13 },
            { p: [0, -0.28, -0.56], rx: 0.15, ry: 0.15 },
            { p: [0, -0.42, -0.86], rx: 0.09, ry: 0.09 },
            { p: [0, -0.46, -1.02], rx: 0.01, ry: 0.01 },
          ]
        : [
            { p: [0, 0, 0.08], rx: 0.14, ry: 0.13 },
            { p: [0, -0.15, -0.35], rx: 0.1, ry: 0.08 },
            { p: [0, -0.3, -0.75], rx: 0.06, ry: 0.045 },
            { p: [0, -0.33, -1.1], rx: 0.012, ry: 0.012 },
          ],
      { radial: 10, sub: 4, color: (x, y, z) => (fox && z < -0.76 ? C(pal.tip) : mixc(fur(x, y, z), C(pal.leg), fox ? smooth(-0.35, -0.7, z) * 0.55 : 0)) },
    ),
    kit.mat,
    [0, H + 0.02, fox ? -0.78 : -0.95],
  );
  let ph = 0;
  return {
    root,
    height: H + 0.4,
    /** st: { speed, swim, lunge, crouch } */
    update(t, st = {}, dt = 0.016) {
      const v = st.speed ?? 0;
      ph += v * dt * (fox ? 3.1 : 4.2);
      const k = clamp(v * 1.2) * 0.62;
      const off = [0, Math.PI, Math.PI * 1.1, 0.1];
      legs.forEach((l, i) => {
        l.rotation.x = Math.sin(ph + off[i]) * k + (st.swim ? (i < 2 ? -0.5 : 0.9) : 0);
      });
      const cr = st.crouch ?? 0;
      body.position.y = Math.abs(Math.sin(ph)) * 0.025 * (v > 0.05 ? 1 : 0) - cr * 0.14;
      body.rotation.x = st.swim ? -0.06 : cr * 0.07;
      head.rotation.x = 0.1 + cr * 0.3 + (st.lunge ?? 0) * 0.35 + Math.sin(ph * 2) * 0.03;
      head.position.z = hp[2] + (st.lunge ?? 0) * 0.2;
      head.rotation.y = Math.sin(t * 0.7) * 0.4 * (1 - cr);
      tail.rotation.y = Math.sin(t * 1.6 + ph) * 0.25;
      tail.rotation.x = (fox ? 0.1 : 0.15) + Math.min(0.35, v * 0.16) + (st.swim ? 0.25 : 0);
    },
  };
}

// ------------------------------------------------------------------ jaszczury: aligator, legwany
export function reptile(kit, kind) {
  const gator = kind === 'aligator';
  const marine = kind === 'morski';
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const pal = gator
    ? { a: '#353d37', b: '#6f7765', belly: '#a69a72' }
    : marine
      ? { a: '#2d2a29', b: '#6e584b', belly: '#4a3f38' }
      : { a: '#8d5a22', b: '#dba845', belly: '#d8b46a' };
  const k = gator ? 1 : 0.42;
  const skin = (x, y, z, u, a, cy) => {
    const b = mixc(C(pal.a), C(pal.b), 0.35 + nz(x / k, y / k, z / k, 7) * 0.9);
    const band = gator && Math.sin((z / k) * 11) > 0.72 && Math.abs(cy) < 0.6 ? 0.35 : 0;
    return mixc(b, C(pal.belly), cy < -0.45 ? 0.85 : band);
  };
  const S = (arr) => arr.map((s) => ({ p: s[0].map((v) => v * k), rx: s[1] * k, rt: s[2] * k, rb: (s[3] ?? s[2]) * k, e: 0.9 }));
  const ridge = (z0, z1, n, xs, y, h) => {
    const out = [];
    for (const x of xs)
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const z = z0 + (z1 - z0) * t;
        out.push(paint(xf(new THREE.ConeGeometry(0.055, 1, 4), { s: [k, h * k, k * 1.5], p: [x * k, (typeof y === 'function' ? y(t, x) : y) * k, z * k], r: [-0.35, 0, 0] }), mixc(C(pal.a), C(pal.b), 0.35)));
      }
    return out;
  };
  part(
    body,
    merge([
      loft(
        S([
          [[0, 0.42, -1.15], 0.2, 0.2],
          [[0, 0.42, -0.6], 0.4, 0.27],
          [[0, 0.43, 0.0], 0.46, 0.3],
          [[0, 0.43, 0.6], 0.4, 0.27],
          [[0, 0.44, 1.05], 0.3, 0.22],
          ...(gator ? [] : [[[0, 0.49, 1.24], 0.2, 0.17]]),
        ]),
        { radial: gator ? 14 : 20, sub: gator ? 4 : 6, cap: gator, color: skin },
      ),
      gator ? ridge(-1.1, 1.0, 13, [-0.24, -0.08, 0.08, 0.24], (t, x) => 0.755 - Math.abs(x) * 0.3 - Math.abs(t - 0.5) * 0.2, 0.12) : ridge(-1.1, 1.0, 15, [0], (t) => 0.74 - Math.abs(t - 0.5) * 0.2, marine ? 0.26 : 0.2),
    ]),
    gator ? kit.gloss : kit.mat,
  );
  // ogon w trzech członach
  const tail = [];
  let par = body;
  let z0 = -1.1;
  const TW = [[0.21, 0.2], [0.15, 0.17], [0.08, 0.12], [0.01, 0.02]];
  // faktura biegnie przez człony bez przerwy, a otwarte końce chowają się jeden w drugim
  const run = (i) => (gator ? skin : (x, y, z, u, a, cy) => skin(x, y, z + (z0 - i * TL) * k, u, a, cy));
  const TL = gator ? 0.85 : marine ? 0.95 : 0.7;
  for (let i = 0; i < 3; i++) {
    const g = merge([
      loft(
        [
          !gator && { p: [0, 0.01 * k, 0.2 * k], rx: TW[i][0] * 0.8 * k, ry: TW[i][1] * 0.8 * k },
          { p: [0, 0, 0.04 * k], rx: TW[i][0] * k, ry: TW[i][1] * k },
          { p: [0, -0.04 * k, (-TL / 2) * k], rx: ((TW[i][0] + TW[i + 1][0]) / 2) * k, ry: ((TW[i][1] + TW[i + 1][1]) / 2) * k },
          { p: [0, -0.08 * k, -TL * k], rx: TW[i + 1][0] * k, ry: TW[i + 1][1] * k },
        ].filter(Boolean),
        { radial: gator ? 9 : 16, sub: gator ? 3 : 5, cap: gator || i === 2, color: run(i) },
      ),
      ridge(-0.05, -TL + 0.1, 6, gator && i < 2 ? [-0.06, 0.06] : [0], (t) => TW[i][1] * (1 - t * 0.4) - t * 0.08 + 0.02, gator ? 0.17 : 0.14),
    ]);
    const p = part(par, g, gator ? kit.gloss : kit.mat, i ? [0, -0.08 * k, -TL * k] : [0, 0.42 * k, z0 * k]);
    tail.push(p);
    par = p;
  }
  // głowa i żuchwa
  let head;
  let jaw;
  if (gator) {
    const teeth = (y, d) => {
      const o = [];
      for (const s of [-1, 1])
        for (let i = 0; i < 9; i++) {
          const t = i / 8;
          o.push(paint(xf(new THREE.ConeGeometry(0.014, 0.06, 4), { p: [s * (0.17 - t * 0.06), y, 0.25 + t * 0.62], r: [d > 0 ? 0 : Math.PI, 0, 0] }), '#e9e2cc'));
        }
      return o;
    };
    head = part(
      body,
      merge([
        loft(
          [
            { p: [0, 0, -0.12], rx: 0.27, rt: 0.17, rb: 0.12 },
            { p: [0, 0.02, 0.12], rx: 0.27, rt: 0.16, rb: 0.05 },
            { p: [0, 0, 0.38], rx: 0.2, rt: 0.11, rb: 0.02 },
            { p: [0, 0, 0.75], rx: 0.16, rt: 0.07, rb: 0.02 },
            { p: [0, 0.01, 0.95], rx: 0.13, rt: 0.075, rb: 0.02 },
            { p: [0, 0, 1.02], rx: 0.05, rt: 0.03, rb: 0.02 },
          ],
          { radial: 14, sub: 4, color: skin },
        ),
        ...[-1, 1].flatMap((s) => [paint(ball([0.06, 0.06, 0.09], 8, { p: [s * 0.13, 0.17, 0.14] }), pal.a), ...eye(s * 0.155, 0.185, 0.16, 0.034, '#c79a3a'), paint(ball([0.025, 0.02, 0.03], 6, { p: [s * 0.045, 0.08, 0.95] }), '#15110e')]),
        teeth(-0.03, -1),
      ]),
      kit.gloss,
      [0, 0.46, 1.1],
    );
    jaw = part(
      head,
      merge([
        loft(
          [
            { p: [0, -0.05, -0.1], rx: 0.24, rt: 0.03, rb: 0.13 },
            { p: [0, -0.05, 0.3], rx: 0.18, rt: 0.012, rb: 0.08 },
            { p: [0, -0.05, 0.75], rx: 0.13, rt: 0.01, rb: 0.05 },
            { p: [0, -0.045, 0.97], rx: 0.06, rt: 0.01, rb: 0.03 },
          ],
          { radial: 12, sub: 3, color: (x, y, z, u, a, cy) => (cy > 0.2 ? C('#c98a76') : mixc(C(pal.b), C(pal.belly), 0.7)) },
        ),
        teeth(-0.015, 1),
      ]),
      kit.gloss,
    );
  } else {
    head = part(
      body,
      merge([
        loft(
          [
            { p: [0, -0.02 * k, -0.2 * k], rx: 0.24 * k, ry: 0.2 * k },
            { p: [0, 0.12 * k, 0.12 * k], rx: 0.21 * k, ry: 0.2 * k },
            { p: [0, 0.16 * k, 0.36 * k], rx: 0.17 * k, ry: 0.16 * k },
            { p: [0, 0.12 * k, 0.56 * k], rx: 0.09 * k, ry: 0.1 * k },
          ],
          { radial: 10, sub: 3, color: (x, y, z, u, a, cy) => skin(x, y, z, u, a, cy + 0.2) },
        ),
        ridge(-0.2, 0.25, 5, [0], (t) => 0.2 + t * 0.12, marine ? 0.3 : 0.22),
        ...eye(0.15 * k, 0.21 * k, 0.32 * k, 0.035 * k, '#5a3a1a'),
        ...eye(-0.15 * k, 0.21 * k, 0.32 * k, 0.035 * k, '#5a3a1a'),
      ]),
      kit.mat,
      [0, 0.5 * k, 1.12 * k],
    );
  }
  // łapy rozstawione na boki
  const legG = merge([
    loft(
      [
        { p: [0, 0, 0], rx: 0.13 * k, ry: 0.13 * k },
        { p: [0.3 * k, -0.02 * k, 0.02 * k], rx: 0.09 * k, ry: 0.09 * k },
        { p: [0.4 * k, -0.2 * k, 0.05 * k], rx: 0.07 * k, ry: 0.07 * k },
        { p: [0.44 * k, -0.36 * k, 0.1 * k], rx: 0.055 * k, ry: 0.055 * k },
      ],
      { radial: 8, sub: 3, color: (x, y, z) => skin(x, y, z, 0, 0, 0.5) },
    ),
    ...[-0.7, -0.35, 0, 0.35, 0.7].map((a) => rod([0.44 * k, -0.37 * k, 0.1 * k], [(0.44 + Math.sin(a + 0.3) * 0.17) * k, -0.4 * k, (0.12 + Math.cos(a + 0.3) * 0.2) * k], 0.03 * k, 0.008 * k, { color: () => C(pal.a) })),
  ]);
  const legs = [[1, 0.62], [-1, 0.62], [1, -0.72], [-1, -0.72]].map(([s, z]) => {
    const p = part(body, legG, gator ? kit.gloss : kit.mat, [s * 0.3 * k, 0.4 * k, z * k]);
    p.scale.x = s;
    return p;
  });
  let ph = Math.random() * 6;
  /** Legwan: stopa stoi w miejscu przez większość kroku, tułów wygina się na boki, ogon idzie falą za nim. */
  const own = ph; // każdy osobnik rozgląda się w innym rytmie
  let amp = 0;
  let look = 0;
  const DUTY = 0.66;
  const REACH = 0.5;
  const lizard = (t, v, turn, dt) => {
    const drive = v + Math.abs(turn) * 0.09;
    amp += (clamp(drive * 9) - amp) * (1 - Math.exp(-6 * dt));
    // długość cyklu wynika z zasięgu stopy, więc łapy nie ślizgają się po ziemi
    ph = (ph + (drive * dt * DUTY) / (2 * 0.44 * k * Math.sin(REACH))) % 1;
    const wave = ph * TAU;
    body.rotation.y = -Math.cos(wave) * 0.13 * amp;
    body.rotation.z = Math.sin(wave) * 0.03 * amp;
    const breath = Math.sin(t * 1.5 + own);
    body.rotation.x = -0.07 * (1 - amp) - 0.03 + breath * 0.006 * (1 - amp);
    body.position.y = Math.abs(Math.sin(wave)) * 0.012 * amp;
    legs.forEach((l, i) => {
      const s = i % 2 ? -1 : 1;
      const p = (ph + (i === 0 || i === 3 ? 0 : 0.5) + (i > 1 ? 0.06 : 0)) % 1;
      const st1 = p < DUTY;
      const f = st1 ? p / DUTY : (p - DUTY) / (1 - DUTY);
      const e = f * f * (3 - 2 * f);
      const a = st1 ? -REACH + 2 * REACH * f : REACH - 2 * REACH * e;
      l.rotation.y = s * a * amp - body.rotation.y * 0.6;
      l.rotation.z = s * (st1 ? 0 : Math.sin(f * Math.PI) * 0.42) * amp - body.rotation.z;
    });
    tail.forEach((q, i) => {
      q.rotation.y = Math.cos(wave - 0.7 - i * 0.95) * (0.13 + i * 0.05) * amp + (Math.sin(t * 0.45 + own - i * 0.8) * 0.06 + 0.1 * Math.sin(own + i)) * (1 - amp) - turn * 0.12;
      q.rotation.x = i === 0 ? 0.17 : -0.05;
    });
    // głowa trzyma kierunek marszu; w spoczynku krótkie zwroty i serie skinień
    const slot = Math.floor(t * 0.38 + own);
    const goal = (1 - amp) * Math.sin(slot * 12.9898 + own) * 0.55 + turn * 0.3;
    look += (goal - look) * (1 - Math.exp(-5 * dt));
    head.rotation.y = look - body.rotation.y * 0.9;
    const nod = Math.sin(t * 0.31 + own * 3) > 0.86 ? Math.max(0, Math.sin(t * 9)) * 0.2 : 0;
    head.rotation.x = -0.08 - nod * (1 - amp) - body.rotation.x * 0.6;
  };
  return {
    root,
    height: gator ? 0.9 : 0.4,
    update(t, st = {}, dt = 0.016) {
      const v = st.speed ?? 0;
      if (!gator) {
        lizard(t, v, st.turn ?? 0, dt);
        return;
      }
      ph += (v * dt * 3.2) / Math.sqrt(k);
      const a = clamp(v * 1.5);
      const w = st.swim ? 0.3 : 0.1 * a + 0.03;
      tail.forEach((q, i) => {
        q.rotation.y = Math.sin(t * (st.swim ? 2.6 : 0.6) + ph - i * 0.9) * w * (1 + i * 0.35) + (gator || st.swim ? 0 : 0.12);
        q.rotation.x = st.swim ? 0 : i === 0 ? 0.16 : -0.05;
      });
      body.rotation.y = Math.sin(ph) * 0.05 * a;
      const off = [0, Math.PI, Math.PI, 0];
      legs.forEach((l, i) => {
        l.rotation.y = (i % 2 ? -1 : 1) * Math.sin(ph + off[i]) * 0.5 * a * (st.swim ? 0 : 1) + (st.swim ? (i % 2 ? -1 : 1) * 1.0 : 0);
        l.rotation.z = (i % 2 ? -1 : 1) * Math.max(0, Math.cos(ph + off[i])) * 0.25 * a;
      });
      jaw.rotation.x = 0.05 + (st.jaw ?? 0) * 0.55;
      head.rotation.x = -(st.jaw ?? 0) * 0.28;
    },
  };
}

// ------------------------------------------------------------------ ptactwo wodne
export function waterfowl(kit, kind) {
  if (kind === 'labedz') return swan(kit);
  const root = new THREE.Group();
  const s = 0.82;
  const col = (x, y, z) => {
    const q = z / s;
    if (q > 0.3) return mixc(C('#4a2217'), C('#6e3a26'), nz(x, y, z, 20) + 0.4);
    if (q < -0.52) return C('#17181c');
    if (y / s > 0.2) return mixc(C('#5d4a39'), C('#8d7a64'), nz(x, y, z, 16) + 0.4);
    return mixc(C('#a9a49b'), C('#c9c4ba'), nz(x, y, z, 24) + 0.4);
  };
  const P = (a) => a.map((v) => v * s);
  part(
    root,
    merge([
      loft(
        [
          { p: P([0, 0.24, -0.78]), rx: 0.03 * s, ry: 0.02 * s },
          { p: P([0, 0.12, -0.5]), rx: 0.17 * s, ry: 0.13 * s },
          { p: P([0, 0.08, -0.1]), rx: 0.27 * s, ry: 0.22 * s },
          { p: P([0, 0.08, 0.28]), rx: 0.23 * s, ry: 0.2 * s },
          { p: P([0, 0.14, 0.5]), rx: 0.11 * s, ry: 0.13 * s },
        ],
        { radial: 14, sub: 4, color: col },
      ),
      ...[-1, 1].flatMap((q) => [
        paint(ball([0.07 * s, 0.13 * s, 0.4 * s], 10, { p: P([q * 0.21, 0.2, -0.14]), r: [0.18, q * -0.12, 0] }), (x, y, z) => (Math.abs(z / s + 0.32) < 0.05 && y / s < 0.2 ? C('#2c4fa8') : mixc(C('#5a4837'), C('#97846c'), nz(x, y, z, 18) + 0.4))),
      ]),
    ]),
    kit.mat,
  );
  const head = part(
    root,
    merge([
      loft(
        [
          { p: P([0, -0.08, -0.04]), rx: 0.12 * s, ry: 0.12 * s },
          { p: P([0, 0.08, 0.02]), rx: 0.085 * s, ry: 0.085 * s },
          { p: P([0, 0.2, 0.04]), rx: 0.085 * s, ry: 0.09 * s },
        ],
        { radial: 10, sub: 4, up: [0, 0, 1], color: (x, y) => (y / s < 0.0 ? C('#5a2c1d') : y / s < 0.06 ? C('#efeee8') : C('#0d5138')) },
      ),
      paint(ball([0.08 * s, 0.078 * s, 0.11 * s], 10, { p: P([0, 0.23, 0.08]) }), '#0f5f40'),
      loft(
        [
          { p: P([0, 0.22, 0.15]), rx: 0.045 * s, ry: 0.04 * s },
          { p: P([0, 0.195, 0.25]), rx: 0.038 * s, ry: 0.02 * s },
          { p: P([0, 0.185, 0.32]), rx: 0.026 * s, ry: 0.01 * s },
        ],
        { radial: 8, sub: 2, color: () => C('#d8b232') },
      ),
      ...eye(0.066 * s, 0.255 * s, 0.12 * s, 0.013 * s),
      ...eye(-0.066 * s, 0.255 * s, 0.12 * s, 0.013 * s),
    ]),
    kit.mat,
    P([0, 0.2, 0.44]),
  );
  return {
    root,
    update(t) {
      root.children[0].position.y = Math.sin(t * 1.3) * 0.012;
      const dip = smooth(0.86, 0.97, Math.sin(t * 0.31));
      head.rotation.x = dip * 1.35 + Math.sin(t * 1.9) * 0.05;
      head.rotation.y = Math.sin(t * 0.45) * 0.45;
    },
  };
}

/** Łabędź niemy: smukła szyja w kształcie S, uniesione skrzydła z warstwami piór, czarna maska z naroślą i pomarańczowy dziób. */
function swan(kit) {
  const root = new THREE.Group();
  const s = 1.55;
  const S = (list) => list.map((q) => ({ p: q[0].map((v) => v * s), rx: q[1] * s, rt: q[2] * s, rb: (q[3] ?? q[2]) * s }));
  const white = C('#f7f6f1');
  const shade = C('#b9c2c6'); // chłodny cień między piórami i przy wodzie
  const cream = C('#f3ead2'); // głowa i kark mają lekko kremowy nalot
  const down = (x, y, z) => mixc(white, shade, clamp(0.12 + nz(x, y, z, 5) * 0.12 + smooth(0.16, -0.05, y / s) * 0.45));

  // --- skrzydła: elipsoida pokryta zachodzącymi na siebie piórami
  const c0 = new THREE.Vector3(0.165, 0.19, -0.13);
  const R = new THREE.Vector3(0.115, 0.175, 0.47);
  const n = new THREE.Vector3();
  const d = new THREE.Vector3();
  const w = new THREE.Vector3();
  const o = new THREE.Vector3();
  const m = new THREE.Matrix4();
  const feather = (len, wid, lift) => {
    // płaskie, zaokrąglone pióro o wypukłym środku, widoczne z obu stron
    const N = 16;
    const pos = [];
    const nor = [];
    const idx = [];
    for (const side of [1, -1]) {
      const b = pos.length / 3;
      pos.push(0, 0.007, 0);
      nor.push(0, side, 0);
      for (let i = 0; i < N; i++) {
        const a = (i / N) * TAU;
        const x = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.8;
        const z = Math.cos(a);
        pos.push((x * wid * (0.86 + 0.14 * z)) / 2, 0, (z * len) / 2);
        nor.push(x * 0.45 * side, side, z * 0.12 * side);
        const e = b + 1 + ((i + 1) % N);
        idx.push(b, ...(side > 0 ? [b + 1 + i, e] : [e, b + 1 + i]));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
    g.setIndex(idx);
    g.normalizeNormals();
    paint(g, (x, y, z) => mixc(shade, white, smooth(-0.5, 0.05, z / len)));
    d.addScaledVector(n, lift).normalize();
    w.crossVectors(n, d).normalize();
    n.crossVectors(d, w);
    o.addScaledVector(d, len * 0.3).addScaledVector(n, 0.004);
    return g.applyMatrix4(m.makeBasis(w, n, d).setPosition(o)).scale(s, s, s);
  };
  const wing = (q) => {
    const g = [paint(ball(R.toArray().map((v) => v * 0.97 * s), 14, { p: [q * c0.x * s, c0.y * s, c0.z * s] }), (x, y, z) => mixc(white, shade, 0.3))];
    const rows = 9;
    for (let i = 0; i < rows; i++) {
      const t = 0.84 - (i / (rows - 1)) * 1.62; // od barku do ogona
      const k = i / (rows - 1);
      const cols = 6;
      for (let j = 0; j < cols; j++) {
        const f = -0.62 + ((j + (i % 2) * 0.5) / (cols - 0.5)) * 2.35;
        const u = Math.sqrt(1 - t * t);
        n.set(q * Math.cos(f) * u, Math.sin(f) * u, t);
        o.copy(n).multiply(R);
        o.x += q * c0.x;
        o.y += c0.y;
        o.z += c0.z;
        n.divide(R).normalize();
        d.set(-q * 0.1 * k, 0.1 + 0.3 * k, -1);
        d.addScaledVector(n, -d.dot(n)).normalize();
        g.push(feather(0.13 + 0.2 * k * k + 0.05 * k, 0.085 + 0.025 * k, 0.05 + 0.05 * k));
      }
    }
    return g;
  };
  const tail = [-2, -1, 0, 1, 2].map((i) => {
    n.set(i * 0.12, 1, 0.35).normalize();
    d.set(i * 0.16, 0.3, -1).normalize();
    o.set(i * 0.03, 0.2 - Math.abs(i) * 0.012, -0.7);
    return feather(0.3 - Math.abs(i) * 0.025, 0.085, 0);
  });
  const body = part(
    root,
    merge([
      loft(
        S([
          [[0, 0.22, -0.84], 0.03, 0.02],
          [[0, 0.17, -0.68], 0.11, 0.06, 0.08],
          [[0, 0.12, -0.42], 0.205, 0.16],
          [[0, 0.1, -0.08], 0.265, 0.215],
          [[0, 0.11, 0.22], 0.25, 0.21],
          [[0, 0.125, 0.4], 0.205, 0.175, 0.185],
          [[0, 0.135, 0.5], 0.155, 0.135, 0.15],
          [[0, 0.14, 0.565], 0.1, 0.09, 0.1],
          [[0, 0.142, 0.6], 0.052, 0.047, 0.052],
          [[0, 0.143, 0.613], 0.012, 0.012],
        ]),
        { radial: 22, sub: 5, color: down },
      ),
      ...wing(1),
      ...wing(-1),
      ...tail,
    ]),
    kit.plain,
  );
  const neck = part(
    root,
    loft(
      S([
        [[0, -0.12, -0.17], 0.17, 0.15],
        [[0, -0.02, -0.045], 0.15, 0.14],
        [[0, 0.1, 0.035], 0.1, 0.1],
        [[0, 0.24, 0.058], 0.067, 0.07],
        [[0, 0.39, 0.02], 0.053, 0.055],
        [[0, 0.52, -0.025], 0.046, 0.048],
        [[0, 0.62, -0.015], 0.045, 0.047],
        [[0, 0.675, 0.02], 0.046, 0.047],
        [[0, 0.695, 0.06], 0.045, 0.045],
      ]),
      { radial: 18, sub: 6, up: [0, 0, 1], color: (x, y, z) => mixc(down(x, y + 0.4, z), cream, smooth(0.25, 0.7, y / s) * 0.55) },
    ),
    kit.plain,
    [0, 0.2 * s, 0.42 * s],
  );
  // --- głowa, narośl i dziób z jednej bryły: narośl to zgrubienie nasady dzioba, nie osobna kula
  const orange = C('#e2702a');
  const black = C('#17130f');
  const headColor = (x, y, z) => {
    const Y = y / s;
    const Z = z / s;
    const lore = Math.exp(-(((Y - 0.014) / 0.017) ** 2)); // czarny klin od dzioba do oka
    const mask = 0.112 - 0.042 * lore + 0.006 * smooth(0.02, 0.05, Y);
    // czerń schodzi na dziób po narośli, a na bokach kończy się wąskim paskiem
    const end = 0.136 + 0.034 * smooth(-0.004, 0.018, Y);
    const e = 0.0035;
    const bill = mixc(mulc(orange, 0.92 + 0.2 * smooth(-0.05, 0.02, Y)), black, smooth(0.266 - e, 0.266 + e, Z));
    return mixc(mixc(mixc(white, cream, 0.6), black, smooth(mask - e, mask + e, Z)), bill, smooth(end - e, end + e, Z));
  };
  const head = part(
    neck,
    merge([
      loft(
        S([
          [[0, -0.012, -0.066], 0.02, 0.02],
          [[0, -0.004, -0.045], 0.045, 0.042, 0.044],
          [[0, 0.004, -0.005], 0.057, 0.052, 0.052],
          [[0, 0.006, 0.045], 0.057, 0.051, 0.05],
          [[0, 0.001, 0.088], 0.047, 0.043, 0.041],
          [[0, -0.004, 0.112], 0.04, 0.044, 0.035],
          [[0, -0.01, 0.13], 0.036, 0.053, 0.03], // narośl
          [[0, -0.015, 0.146], 0.033, 0.05, 0.026],
          [[0, -0.021, 0.163], 0.031, 0.032, 0.022],
          [[0, -0.032, 0.2], 0.029, 0.018, 0.018],
          [[0, -0.044, 0.25], 0.029, 0.011, 0.013],
          [[0, -0.05, 0.28], 0.021, 0.008, 0.009],
          [[0, -0.053, 0.292], 0.006, 0.003],
        ]),
        { radial: 44, sub: 7, color: headColor },
      ),
      ...[-1, 1].flatMap((q) => [
        ...eye(q * 0.0495 * s, 0.02 * s, 0.062 * s, 0.0095 * s),
        paint(ball([0.003 * s, 0.003 * s, 0.009 * s], 6, { p: [q * 0.0165 * s, -0.0125 * s, 0.193 * s], r: [0.3, 0, 0] }), '#2a120a'), // nozdrza
      ]),
    ]),
    kit.plain,
    [0, 0.695 * s, 0.062 * s],
  );
  const y0 = neck.position.y;
  return {
    root,
    update(t) {
      const bob = Math.sin(t * 1.3) * 0.012;
      body.position.y = bob;
      neck.position.y = y0 + bob;
      // szyja płynie wolno, a głowa rozgląda się niezależnie
      neck.rotation.set(Math.sin(t * 0.7) * 0.03, Math.sin(t * 0.45) * 0.2, Math.sin(t * 0.38 + 1) * 0.025);
      head.rotation.set(0.04 + Math.sin(t * 0.9 + 0.5) * 0.06, Math.sin(t * 0.45 - 0.6) * 0.35 + Math.sin(t * 0.17) * 0.2, 0);
    },
  };
}

// ------------------------------------------------------------------ ważka
export function dragonfly(kit, tone = 0) {
  const root = new THREE.Group();
  const A = tone ? '#2f6fae' : '#2f7fc4';
  const T2 = tone ? '#3f7a3a' : '#5a9a34';
  part(
    root,
    merge([
      paint(ball([0.035, 0.035, 0.055], 8, { p: [0, 0, 0.02] }), T2),
      paint(ball([0.038, 0.032, 0.028], 8, { p: [0, 0.004, 0.09] }), '#2c6d70'),
      loft([{ p: [0, 0, -0.02], rx: 0.016, ry: 0.016 }, { p: [0, 0.004, -0.17], rx: 0.013, ry: 0.013 }, { p: [0, -0.004, -0.34], rx: 0.009, ry: 0.009 }], {
        radial: 6, sub: 4, color: (x, y, z) => (Math.sin(z * 90) > 0.6 ? C('#16222e') : C(A)),
      }),
    ]),
    kit.mat,
    [0, 0, 0],
    false,
  );
  const g = new THREE.CircleGeometry(1, 10);
  g.scale(0.17, 0.032, 1);
  g.translate(0.17, 0, 0);
  g.rotateX(-Math.PI / 2);
  const wings = [];
  for (const s of [1, -1])
    for (const z of [0.03, -0.025]) {
      const m = new THREE.Mesh(g, kit.glass);
      const p = new THREE.Group();
      p.position.set(s * 0.02, 0.028, z);
      p.scale.x = s;
      m.rotation.y = z > 0 ? 0.14 : -0.2;
      p.add(m);
      root.add(p);
      wings.push([p, s, z]);
    }
  return {
    root,
    update(t) {
      for (const [p, s, z] of wings) p.rotation.z = s * Math.sin(t * 46 + (z > 0 ? 0 : 1.6)) * 0.55;
    },
  };
}

// ------------------------------------------------------------------ geometrie jednoczęściowe (instancje)
/** Krab skalny: szeroki, płaski karapaks z rysunkiem, stawowe odnóża i szczypce z dwoma palcami. */
export function crabGeometry() {
  const DARK = C('#7d1710');
  const RED = C('#c93a1c');
  const ORANGE = C('#e8742c');
  const SPOT = C('#f0b45a');
  const PALE = C('#d9c3a4');
  const shell = ball(1, 26);
  const P = shell.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i);
    const y = P.getY(i);
    const z = P.getZ(i);
    const side = Math.abs(x);
    // najszerszy tuż za oczami, zwężony ku tyłowi, z ząbkowanym przednim brzegiem
    const wid = 0.118 * (1 + 0.1 * z - 0.16 * Math.max(0, -z) ** 2);
    const rim = 1 + 0.035 * Math.sin(Math.atan2(z, x) * 22) * smooth(0.35, 0.05, Math.abs(y)) * smooth(-0.1, 0.3, z);
    const relief = y > 0 ? 0.0035 * noise3(x * 4 + 2, y * 4, z * 4) - 0.004 * smooth(0.12, 0, Math.abs(side - 0.36 - z * 0.12)) : 0;
    P.setXYZ(i, Math.sign(x) * Math.pow(side, 0.86) * wid * rim, 0.082 + (y > 0 ? y * 0.036 : y * 0.03) + relief, z * (z > 0 ? 0.076 : 0.088) * rim);
  }
  shell.computeVertexNormals();
  paint(shell, (x, y, z) => {
    if (y < 0.072) return mixc(PALE, RED, smooth(0.055, 0.072, y) * 0.8);
    const n = nz(x, y, z, 26);
    const base = mixc(mixc(DARK, RED, 0.45 + n * 0.8), ORANGE, smooth(0.06, 0.115, Math.abs(x)) * 0.7);
    return mixc(base, SPOT, smooth(0.42, 0.62, nz(x + 3, y, z, 62)) * 0.85);
  });
  const limb = (x, y, z, u) => mixc(mixc(RED, ORANGE, 0.35 + nz(x, y, z, 40) * 0.6), DARK, smooth(0.8, 1, u) * 0.75);
  const g = [shell];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const a = 0.42 - i * 0.44; // wachlarz od przodu do tyłu
      const len = [0.93, 1.06, 1.04, 0.86][i];
      const at = (r, y, t = 0) => [s * (0.08 + Math.cos(a + t) * r * len), y, 0.012 - i * 0.014 + Math.sin(a + t) * r * len];
      g.push(
        loft(
          [
            { p: at(0, 0.075), rx: 0.01, ry: 0.013 },
            { p: at(0.055, 0.108), rx: 0.0115, ry: 0.0185 },
            { p: at(0.098, 0.128), rx: 0.009, ry: 0.012 },
            { p: at(0.142, 0.084, -0.08), rx: 0.0075, ry: 0.0115 },
            { p: at(0.165, 0.05, -0.12), rx: 0.0058, ry: 0.0075 },
            { p: at(0.186, 0.0, -0.16), rx: 0.0015, ry: 0.0018 },
          ],
          { radial: 7, sub: 2, color: limb },
        ),
      );
    }
    // szczypce trzymane przed ciałem
    const claw = (x, y, z) => mixc(C('#a92a1c'), C('#e0603a'), 0.45 + nz(x, y, z, 34) * 0.7);
    const tip = (x, y, z, u) => mixc(claw(x, y, z), PALE, smooth(0.55, 1, u) * 0.8);
    g.push(
      loft([{ p: [s * 0.07, 0.075, 0.05], rx: 0.013, ry: 0.013 }, { p: [s * 0.118, 0.09, 0.082], rx: 0.0155, ry: 0.0165 }, { p: [s * 0.122, 0.078, 0.112], rx: 0.0125, ry: 0.0135 }], { radial: 8, sub: 3, color: limb }),
      loft([{ p: [s * 0.124, 0.074, 0.106], rx: 0.011, ry: 0.012 }, { p: [s * 0.112, 0.074, 0.13], rx: 0.0185, ry: 0.026 }, { p: [s * 0.094, 0.072, 0.156], rx: 0.0165, ry: 0.023 }, { p: [s * 0.08, 0.07, 0.172], rx: 0.011, ry: 0.014 }], { radial: 10, sub: 3, color: claw }),
      loft([{ p: [s * 0.082, 0.081, 0.164], rx: 0.0088, ry: 0.0095 }, { p: [s * 0.064, 0.092, 0.187], rx: 0.0068, ry: 0.0072 }, { p: [s * 0.046, 0.078, 0.201], rx: 0.0016, ry: 0.0016 }], { radial: 7, sub: 3, color: tip }),
      loft([{ p: [s * 0.084, 0.063, 0.164], rx: 0.0098, ry: 0.0085 }, { p: [s * 0.066, 0.06, 0.186], rx: 0.0072, ry: 0.006 }, { p: [s * 0.046, 0.071, 0.2], rx: 0.0016, ry: 0.0016 }], { radial: 7, sub: 3, color: tip }),
      loft([{ p: [s * 0.03, 0.092, 0.062], rx: 0.0055, ry: 0.0055 }, { p: [s * 0.036, 0.118, 0.074], rx: 0.0048, ry: 0.0048 }], { radial: 6, sub: 2, up: [0, 0, 1], color: () => ORANGE }),
      paint(ball([0.0088, 0.0098, 0.0088], 9, { p: [s * 0.0365, 0.122, 0.076] }), '#1a0a10'),
    );
  }
  return merge(g);
}

export function fishGeometry({ back = '#4f6468', side = '#b9c4c0', belly = '#e4e6dc', fin = '#b0452c', deep = 1, spots = null, len = 0.5 }) {
  const k = len / 0.5;
  const c = (x, y, z, u, a, cy) => {
    let b = cy > 0.45 ? C(back) : cy < -0.5 ? C(belly) : mixc(C(side), C(back), 0.25 + cy * 0.4);
    if (spots && nz(x, y, z, 26 / k) > 0.12) b = mixc(b, C(spots), 0.75);
    return b;
  };
  const f = (pts, col) => {
    const g = new THREE.BufferGeometry();
    const P = [];
    for (const p of pts) P.push(...p.map((v) => v * k));
    g.setAttribute('position', new THREE.Float32BufferAttribute([...P, ...P], 3));
    const n = pts.length;
    const id = [];
    for (let i = 1; i < n - 1; i++) id.push(0, i, i + 1, n, n + i + 1, n + i);
    g.setIndex(id);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(n * 4).fill(0.5), 2));
    g.computeVertexNormals();
    return paint(g, col);
  };
  return merge([
    loft(
      [
        { p: [0, 0, -0.2 * k], rx: 0.012 * k, ry: 0.026 * deep * k },
        { p: [0, 0, -0.08 * k], rx: 0.026 * k, ry: 0.06 * deep * k },
        { p: [0, 0, 0.06 * k], rx: 0.036 * k, ry: 0.078 * deep * k },
        { p: [0, 0, 0.17 * k], rx: 0.028 * k, ry: 0.05 * deep * k },
        { p: [0, -0.004 * k, 0.24 * k], rx: 0.008 * k, ry: 0.012 * k },
      ],
      { radial: 10, sub: 3, color: c },
    ),
    f([[0, 0.012, -0.19], [0, 0.085 * deep, -0.33], [0, 0.02, -0.28], [0, -0.02, -0.28], [0, -0.085 * deep, -0.33], [0, -0.012, -0.19]], fin),
    f([[0, 0.068 * deep, 0.06], [0, 0.125 * deep, -0.0], [0, 0.05 * deep, -0.09]], fin),
    f([[0, -0.055 * deep, -0.03], [0, -0.1 * deep, -0.09], [0, -0.035 * deep, -0.12]], fin),
    f([[0.032, -0.03, 0.1], [0.075, -0.07, 0.03], [0.034, -0.045, 0.05]], fin),
    f([[-0.032, -0.03, 0.1], [-0.075, -0.07, 0.03], [-0.034, -0.045, 0.05]], fin),
    ...eye(0.024 * k, 0.012 * k, 0.185 * k, 0.012 * k, '#d8b050'),
    ...eye(-0.024 * k, 0.012 * k, 0.185 * k, 0.012 * k, '#d8b050'),
  ]);
}

export function catfishGeometry() {
  const g = fishGeometry({ back: '#3a3a30', side: '#6f6b56', belly: '#b8b093', fin: '#4a4636', deep: 0.75, len: 0.62 });
  const w = [];
  for (const s of [-1, 1])
    for (const a of [0.4, 0.9]) w.push(rod([s * 0.02, -0.01, 0.29], [s * 0.12 * a * 1.4, -0.03 - a * 0.04, 0.3 + 0.06 / a], 0.004, 0.001, { radial: 3, color: () => C('#3a3528') }));
  return merge([g, ...w]);
}

export function frogGeometry({ a = '#4c8a2a', b = '#8fc04a', belly = '#dfe0b8', s = 1, stripe = true }) {
  const col = (x, y, z, u, ang, cy) => {
    const n = nz(x / s, y / s, z / s, 24);
    if (cy < -0.4) return C(belly);
    if (stripe && Math.abs(x) < 0.012 * s && cy > 0.4) return C('#c9dc7a');
    return n > 0.16 ? mulc(C(a), 0.5) : mixc(C(a), C(b), 0.4 + n);
  };
  const g = merge([
    loft(
      [
        { p: [0, 0.055, -0.14], rx: 0.04, ry: 0.03 },
        { p: [0, 0.085, -0.05], rx: 0.09, ry: 0.07 },
        { p: [0, 0.12, 0.05], rx: 0.088, ry: 0.07 },
        { p: [0, 0.14, 0.12], rx: 0.07, ry: 0.045 },
        { p: [0, 0.135, 0.175], rx: 0.03, ry: 0.02 },
      ],
      { radial: 12, sub: 3, color: (x, y, z, u, q, cy) => col(x * s, y * s, z * s, u, q, cy) },
    ),
    ...[-1, 1].flatMap((q) => [
      paint(ball(0.028, 8, { p: [q * 0.05, 0.178, 0.09] }), a),
      ...eye(q * 0.058, 0.185, 0.095, 0.021, '#c7a02e'),
      rod([q * 0.075, 0.09, 0.05], [q * 0.115, 0.05, 0.08], 0.024, 0.017, { color: (x, y, z) => col(x, y, z, 0, 0, 0.5) }),
      rod([q * 0.115, 0.05, 0.08], [q * 0.11, 0.004, 0.13], 0.017, 0.012, { color: (x, y, z) => col(x, y, z, 0, 0, 0.5) }),
      paint(ball([0.05, 0.036, 0.085], 8, { p: [q * 0.1, 0.055, -0.07], r: [0, q * 0.5, 0] }), (x, y, z) => col(x, y, z, 0, 0, 0.5)),
      paint(ball([0.03, 0.01, 0.07], 6, { p: [q * 0.135, 0.01, -0.02], r: [0, q * 0.45, 0] }), b),
    ]),
  ]);
  g.scale(s, s, s);
  return g;
}

export function crayfishGeometry() {
  const c = (x, y, z) => mixc(C('#4a1f12'), C('#a5502a'), 0.45 + nz(x, y, z, 26) * 0.8);
  return merge([
    loft([{ p: [0, 0.045, -0.05], rx: 0.036, ry: 0.034 }, { p: [0, 0.055, 0.04], rx: 0.045, ry: 0.042 }, { p: [0, 0.055, 0.13], rx: 0.02, ry: 0.02 }, { p: [0, 0.06, 0.16], rx: 0.003, ry: 0.003 }], { radial: 9, sub: 3, color: c }),
    ...[0, 1, 2, 3, 4].map((i) => paint(ball([0.036 - i * 0.003, 0.03 - i * 0.003, 0.024], 8, { p: [0, 0.045 - i * 0.004, -0.065 - i * 0.032] }), i % 2 ? '#6e2f1a' : '#8f4424')),
    ...[-0.6, 0, 0.6].map((a) => paint(ball([0.018, 0.006, 0.036], 6, { p: [Math.sin(a) * 0.035, 0.022, -0.23 - Math.cos(a) * 0.015], r: [0, a + Math.PI, 0] }), '#8f4424')),
    ...[-1, 1].flatMap((s) => [
      rod([s * 0.035, 0.05, 0.09], [s * 0.1, 0.06, 0.15], 0.012, 0.014, { color: c }),
      paint(ball([0.026, 0.018, 0.055], 7, { p: [s * 0.105, 0.06, 0.205], r: [0, -s * 0.25, 0] }), c),
      paint(ball([0.01, 0.01, 0.04], 5, { p: [s * 0.075, 0.06, 0.215], r: [0, s * 0.25, 0] }), c),
      ...[0, 1, 2, 3].map((i) => rod([s * 0.035, 0.04, 0.06 - i * 0.03], [s * 0.105, 0.0, 0.08 - i * 0.045], 0.008, 0.003, { radial: 4, color: c })),
      rod([s * 0.012, 0.065, 0.14], [s * 0.075, 0.12, 0.32], 0.003, 0.001, { radial: 3, color: () => C('#7a3a20') }),
      paint(ball(0.008, 5, { p: [s * 0.02, 0.076, 0.13] }), '#080606'),
    ]),
  ]);
}

/** Kilka kijanek w jednej grupce (jedna porcja). */
export function tadpolesGeometry() {
  const r = rng(12);
  const out = [];
  for (let i = 0; i < 6; i++) {
    const p = [r.range(-0.14, 0.14), r.range(-0.06, 0.1), r.range(-0.14, 0.14)];
    const a = r() * TAU;
    const one = merge([
      paint(ball([0.03, 0.026, 0.038], 8), '#1c1a14'),
      loft([{ p: [0, 0, -0.03], rx: 0.007, ry: 0.018 }, { p: [0.01, 0, -0.08], rx: 0.003, ry: 0.02 }, { p: [-0.006, 0, -0.13], rx: 0.001, ry: 0.003 }], { radial: 6, sub: 3, color: () => C('#3a3626') }),
    ]);
    out.push(xf(one, { p, r: [0, a, 0] }));
  }
  return merge(out);
}

/** Larwy ważek na łodydze podwodnej rośliny. */
export function larvaeGeometry() {
  const out = [];
  const one = () =>
    merge([
      loft([{ p: [0, 0, -0.09], rx: 0.006, ry: 0.006 }, { p: [0, 0, -0.03], rx: 0.022, ry: 0.016 }, { p: [0, 0.002, 0.03], rx: 0.018, ry: 0.016 }, { p: [0, 0, 0.065], rx: 0.02, ry: 0.014 }], { radial: 7, sub: 3, color: (x, y, z) => (Math.sin(z * 130) > 0.3 ? C('#4a3516') : C('#a57d3c')) }),
      ...[-1, 1].flatMap((s) => [0, 1, 2].map((i) => rod([s * 0.015, 0, 0.03 - i * 0.018], [s * 0.06, -0.025, 0.055 - i * 0.045], 0.004, 0.0015, { radial: 3, color: () => C('#6e5122') }))),
    ]);
  out.push(xf(one(), { p: [0.03, 0.05, 0], r: [0.3, 0.6, 0] }));
  out.push(xf(one(), { p: [-0.06, 0.12, 0.05], r: [-0.4, 2.2, 0] }));
  out.push(xf(one(), { p: [0.05, 0.19, -0.04], r: [0.2, -1.1, 0.3], s: 0.85 }));
  return merge(out);
}

export function snailGeometry() {
  const shell = [];
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    const a = t * TAU * 2.4;
    const r = 0.055 * (1 - t * 0.85);
    shell.push(paint(ball(0.034 * (1 - t * 0.78), 6, { p: [0.006 + t * 0.03, 0.075 + Math.sin(a) * r, -0.01 + Math.cos(a) * r] }), mixc(C('#7a4a22'), C('#c98f4a'), t)));
  }
  return merge([
    ...shell,
    loft([{ p: [0, 0.008, -0.1], rx: 0.006, ry: 0.004 }, { p: [0, 0.014, 0], rx: 0.03, ry: 0.014 }, { p: [0, 0.03, 0.08], rx: 0.02, ry: 0.016 }, { p: [0, 0.045, 0.105], rx: 0.01, ry: 0.01 }], { radial: 8, sub: 3, color: () => C('#5c5240') }),
    ...[-1, 1].map((s) => rod([s * 0.008, 0.05, 0.1], [s * 0.025, 0.085, 0.125], 0.003, 0.002, { radial: 3, color: () => C('#5c5240') })),
  ]);
}

/** Żółw malowany wygrzewający się na kłodzie – jedna scalona bryła. */
export function paintedTurtleGeometry() {
  const shell = ball([0.24, 0.17, 0.32], 20, { p: [0, 0.1, 0] });
  const P = shell.attributes.position;
  for (let i = 0; i < P.count; i++) if (P.getY(i) < 0.08) P.setY(i, 0.08 + (P.getY(i) - 0.08) * 0.22);
  shell.computeVertexNormals();
  paint(shell, (x, y, z) => {
    if (y < 0.075) return C('#d0902e');
    if (y < 0.115) return Math.sin(Math.atan2(x, z) * 24) > 0.2 ? C('#b7281d') : C('#22281c');
    const seam = Math.min(Math.abs(((z * 7 + 10) % 1) - 0.5) * 2, Math.abs(Math.abs(x) - 0.09) * 16);
    return seam < 0.14 ? C('#8d8a50') : mixc(C('#1d241a'), C('#39432c'), nz(x, y, z, 16) + 0.5);
  });
  const str = (x, y, z) => (Math.sin(Math.atan2(x, y - 0.18) * 8) > 0.35 ? C('#d8c23c') : C('#20261a'));
  return merge([
    shell,
    loft([{ p: [0, 0.11, 0.24], rx: 0.055, ry: 0.05 }, { p: [0, 0.17, 0.36], rx: 0.045, ry: 0.045 }, { p: [0, 0.225, 0.43], rx: 0.055, ry: 0.05 }, { p: [0, 0.235, 0.51], rx: 0.03, ry: 0.03 }], { radial: 9, sub: 3, color: str }),
    ...eye(0.045, 0.25, 0.455, 0.011, '#c8b040'),
    ...eye(-0.045, 0.25, 0.455, 0.011, '#c8b040'),
    ...[-1, 1].flatMap((s) => [
      rod([s * 0.16, 0.08, 0.19], [s * 0.29, 0.015, 0.27], 0.045, 0.03, { color: (x, y, z) => (Math.sin(z * 80) > 0.5 ? C('#c23a24') : C('#1f2419')) }),
      rod([s * 0.16, 0.08, -0.2], [s * 0.28, 0.015, -0.31], 0.05, 0.03, { color: (x, y, z) => (Math.sin(z * 80) > 0.5 ? C('#c23a24') : C('#1f2419')) }),
    ]),
    rod([0, 0.07, -0.29], [0.02, 0.02, -0.42], 0.022, 0.004, { color: () => C('#22271b') }),
  ]);
}
