// Proceduralny, animowany żółw. Pancerz: kopuła z układem tarczek (Voronoi) i pierścieniami wzrostu.
// Szyja, łapy i ogon: elastyczne rurki przeliczane co klatkę w jednym buforze (jedno wywołanie rysowania).
import * as THREE from 'three';
import * as T from '../core/textures.js';
import { loft, ball, merge, paint, lin, mixc, xf, rod } from '../core/geo.js';
import { noise2, fbm2, worley, hash2, clamp, smooth, mix, damp } from '../core/noise.js';

const TAU = Math.PI * 2;

// ------------------------------------------------------------------ chód
const OFF = [0, 0.5, 0.58, 0.08]; // przesunięcia faz: LP, PP, LT, PT (lewa = +X)
const V0 = 0.35; // prędkość, przy której krok osiąga połowę pełnej długości
const J = new THREE.Vector3();
const SETTLE = 0.75; // tempo dostawiania łap po zatrzymaniu (cykle/s)
/** Sprężyna o tłumieniu krytycznym: s = [wartość, prędkość]. Rozwiązanie ścisłe, stabilne dla każdego dt. */
function spring(s, target, w, dt) {
  const e = Math.exp(-w * dt);
  const d = s[0] - target;
  const k = (s[1] + w * d) * dt;
  s[0] = target + (d + k) * e;
  s[1] = (s[1] - w * k) * e;
  return s[0];
}
/** Przejście p0→p1 (g: 0..1) o zadanych prędkościach na końcach (m0, m1) i zerowych przyspieszeniach. */
function glide(p0, p1, m0, m1, g) {
  const g3 = g * g * g;
  const h = g3 * (10 + g * (6 * g - 15));
  return p0 + (p1 - p0) * h + m0 * (g + g3 * (-6 + g * (8 - 3 * g))) + m1 * g3 * (-4 + g * (7 - 3 * g));
}

// ------------------------------------------------------------------ tarczki
const RM = 0.8; // granica tarczek brzeżnych
const MARG = 24;
function seeds(apexBack) {
  const s = [];
  const add = (x, z, k = 1) => s.push({ x, z, ax: x, az: z - apexBack * k });
  for (const z of [0.6, 0.33, 0.02, -0.3, -0.59]) add(0, z);
  for (const [x, z] of [[0.4, 0.5], [0.52, 0.16], [0.5, -0.2], [0.37, -0.52]]) {
    add(x, z);
    add(-x, z);
  }
  return s;
}
const S_OUT = { t: 0, id: 0, dx: 0, dz: 0, marg: false, f: 0 };
function scute(S, x, z) {
  const r = Math.hypot(x, z);
  const o = S_OUT;
  if (r > RM) {
    const k = ((Math.atan2(x, z) / TAU + 1 + 0.5 / MARG) % 1) * MARG;
    const c = Math.floor(k);
    const f = k - c - 0.5;
    const rr = clamp((r - RM) / (1 - RM));
    o.t = Math.max(Math.abs(f) * 2, Math.abs(rr * 2 - 1) * (rr > 0.5 ? 0.6 : 1));
    o.id = 100 + c;
    o.dx = f;
    o.dz = rr - 0.8;
    o.f = f;
    o.marg = true;
    return o;
  }
  let bi = 0;
  let bd = 9;
  for (let i = 0; i < S.length; i++) {
    const d = (S[i].x - x) ** 2 + (S[i].z - z) ** 2;
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  const s = S[bi];
  const px = x - s.ax;
  const pz = z - s.az;
  let t = 0;
  for (let j = 0; j < S.length; j++) {
    if (j === bi) continue;
    let nx = S[j].x - s.x;
    let nz = S[j].z - s.z;
    const l = Math.hypot(nx, nz);
    if (l > 0.9) continue;
    nx /= l;
    nz /= l;
    const v = (px * nx + pz * nz) / (l / 2 - (s.ax - s.x) * nx - (s.az - s.z) * nz);
    if (v > t) t = v;
  }
  const ra = Math.hypot(s.ax, s.az);
  if (r > ra) t = Math.max(t, (r - ra) / (RM - ra));
  o.t = Math.min(1, t);
  o.id = bi;
  o.dx = px;
  o.dz = pz;
  o.marg = false;
  o.f = 0;
  return o;
}

const H = T.rgb;
const m3 = (o, a, b, t) => {
  t = clamp(t);
  o[0] = mix(a[0], b[0], t);
  o[1] = mix(a[1], b[1], t);
  o[2] = mix(a[2], b[2], t);
};

// ------------------------------------------------------------------ definicje gatunków
export const DEF = {
  galapagos: {
    shell: { W: 0.53, L: 0.625, H: 0.56, a: 0.78, b: 0.72, pyr: 0.05, pyrP: 1.15, apex: 0.0, rimFront: 0.13, rimBack: 0.03, flare: 0.05, serr: 0, sideDrop: 0.07, rough: 0.72 },
    lift: 0.4, liftDef: 0.15,
    torso: { y: 0.0, s: [0.46, 0.2, 0.55] },
    plastron: { y: -0.13, s: [0.36, 0.06, 0.47], col: '#5b4531' },
    neck: { base: [0, 0.4, 0.44], head: [0, 0.66, 0.9], r: [0.15, 0.115, 0.092, 0.088, 0.09], tuck: [0, 0.27, 0.36], pitch: 0.02, tuckPitch: 0.35 },
    hips: [[0.3, 0.36, 0.38], [-0.3, 0.36, 0.38], [0.31, 0.36, -0.36], [-0.31, 0.36, -0.36]],
    feet: [[0.4, 0.075, 0.47], [-0.4, 0.075, 0.47], [0.4, 0.075, -0.43], [-0.4, 0.075, -0.43]],
    tuck: [[0.17, 0.1, 0.5], [-0.17, 0.1, 0.5], [0.27, 0.1, -0.4], [-0.27, 0.1, -0.4]],
    bow: [0.1, 0.05], // łokieć: na zewnątrz, w przód/tył
    limbR: [[0.15, 0.145, 0.125, 0.112, 0.118], [0.155, 0.15, 0.125, 0.115, 0.12]],
    foot: 'slon', footS: 1,
    tail: { base: [0, 0.3, -0.52], end: [0, 0.2, -0.72], r: [0.06, 0.045, 0.03, 0.008] },
    stride: 0.28, liftH: 0.1, peel: 0.26, sway: 0.012,
    skin: { a: '#40382f', b: '#857763', cells: 9, spot: null, edge: 0.5 },
    limbUV: [1, 1],
    snout: 0.2,
  },
  polska: {
    shell: { W: 0.465, L: 0.6, H: 0.36, a: 0.9, b: 0.82, pyr: 0.01, pyrP: 1.4, apex: 0.0, rimFront: 0.03, rimBack: 0.0, flare: 0.035, serr: 0, sideDrop: 0.02, rough: 0.36 },
    lift: 0.25, liftDef: 0.1,
    torso: { y: -0.015, s: [0.41, 0.115, 0.53] },
    plastron: { y: -0.075, s: [0.36, 0.05, 0.5], col: '#a88446' },
    neck: { base: [0, 0.25, 0.44], head: [0, 0.4, 0.74], r: [0.13, 0.112, 0.1, 0.092, 0.088], tuck: [0, 0.16, 0.36], pitch: -0.05, tuckPitch: 0.05 },
    hips: [[0.29, 0.22, 0.37], [-0.29, 0.22, 0.37], [0.29, 0.22, -0.38], [-0.29, 0.22, -0.38]],
    feet: [[0.45, 0.045, 0.49], [-0.45, 0.045, 0.49], [0.45, 0.045, -0.53], [-0.45, 0.045, -0.53]],
    tuck: [[0.2, 0.1, 0.37], [-0.2, 0.1, 0.37], [0.22, 0.09, -0.36], [-0.22, 0.09, -0.36]],
    bow: [0.12, 0.05],
    limbR: [[0.095, 0.088, 0.074, 0.062, 0.058], [0.11, 0.1, 0.08, 0.062, 0.055]],
    foot: 'pletwa', footS: 0.9,
    tail: { base: [0, 0.22, -0.52], end: [0.04, 0.05, -1.05], r: [0.062, 0.045, 0.03, 0.016, 0.004] },
    stride: 0.265, liftH: 0.08, peel: 0.5, sway: 0.01,
    skin: { a: '#1a1c17', b: '#3c3e32', cells: 11, spot: '#c8a730', spotN: 0.72, edge: 0.55 },
    limbUV: [1, 1],
    snout: 0.2,
  },
  ameryka: {
    shell: { W: 0.485, L: 0.625, H: 0.35, a: 0.9, b: 0.86, pyr: 0.085, pyrP: 1.25, apex: 0.1, rimFront: 0.07, rimBack: 0.02, flare: 0.045, serr: 0.075, sideDrop: 0.01, rough: 0.7 },
    lift: 0.3, liftDef: 0.08,
    torso: { y: -0.03, s: [0.44, 0.155, 0.56] },
    plastron: { y: -0.12, s: [0.26, 0.05, 0.42], col: '#8d7a53' },
    neck: { base: [0, 0.28, 0.44], head: [0, 0.4, 0.79], r: [0.185, 0.165, 0.15, 0.14, 0.13], tuck: [0, 0.17, 0.58], pitch: -0.02, tuckPitch: 0.12 },
    hips: [[0.31, 0.27, 0.38], [-0.31, 0.27, 0.38], [0.32, 0.27, -0.38], [-0.32, 0.27, -0.38]],
    feet: [[0.49, 0.06, 0.52], [-0.49, 0.06, 0.52], [0.5, 0.06, -0.5], [-0.5, 0.06, -0.5]],
    tuck: [[0.52, 0.05, 0.42], [-0.52, 0.05, 0.42], [0.54, 0.05, -0.48], [-0.54, 0.05, -0.48]],
    bow: [0.13, 0.05],
    limbR: [[0.145, 0.135, 0.115, 0.09, 0.085], [0.16, 0.15, 0.12, 0.095, 0.085]],
    foot: 'pazury', footS: 1.12,
    tail: { base: [0, 0.27, -0.52], end: [0, 0.07, -1.38], r: [0.12, 0.098, 0.072, 0.045, 0.02, 0.004], crest: true },
    stride: 0.28, liftH: 0.095, peel: 0.45, sway: 0.014,
    skin: { a: '#3f3323', b: '#8b7651', cells: 10, spot: null, edge: 0.6 },
    limbUV: [1, 1],
    snout: 0.24,
  },
};

// ------------------------------------------------------------------ tekstury pancerza i skóry
function shellCanvases(id) {
  const D = DEF[id].shell;
  const S = seeds(D.apex);
  const N = 720;
  const Hh = new Float32Array(N * N);
  const color = T.cachedCanvas(`shell-${id}`, () => {
    const G = { d: H('#3a3633'), m: H('#665a4d'), o: H('#97795a'), c: H('#85807b'), s: H('#b09a7c') };
    const E = { d: H('#2c3027'), m: H('#525646'), y: H('#d8b844'), s: H('#8a7458') };
    const A = { d: H('#3d3625'), m: H('#75674a'), l: H('#b3a075'), g: H('#66703a'), s: H('#2a2318') };
    return T.pixels(N, N, (px, py, o) => {
      const x = ((px + 0.5) / N - 0.5) * 2.03;
      const z = -((py + 0.5) / N - 0.5) * 2.03;
      const n = fbm2(x * 3.2 + 9, z * 3.2, 3);
      const wx = x + noise2(x * 9, z * 9) * 0.006;
      const wz = z + noise2(x * 9 + 40, z * 9) * 0.006;
      const s = scute(S, wx, wz);
      const { t, id: cid } = s;
      const hc = hash2(cid, 7);
      const fine = noise2(x * 60, z * 60);
      const seam = smooth(0.955, 0.985, t);
      let h = 0;
      if (id === 'galapagos') {
        const rings = Math.sin(t * 62 + n * 5 + fine * 0.6);
        const wide = Math.sin(t * 17 + n * 3 + hc * 4);
        m3(o, G.d, G.m, 0.42 + rings * 0.34 + n * 0.5);
        const oc = clamp(0.18 + wide * 0.38 + rings * 0.22 + n * 0.4) * smooth(0.16, 0.4, t);
        const oo = [o[0], o[1], o[2]];
        m3(o, oo, G.o, oc * 0.95);
        const o2 = [o[0], o[1], o[2]];
        m3(o, o2, G.c, smooth(0.34, 0.05, t) * 0.65);
        const o3 = [o[0], o[1], o[2]];
        m3(o, o3, G.s, seam * 0.8);
        h = rings * 0.55 + (1 - t) * 1.2 - seam * 2.4 + fine * 0.35;
      } else if (id === 'polska') {
        const rings = Math.sin(t * 46 + n * 2);
        m3(o, E.d, E.m, 0.45 + n * 0.8 + rings * 0.12);
        // żółte promieniste kreski i cętki
        const ang = Math.atan2(s.dx, s.dz);
        const K = s.marg ? 9 : 30;
        const ka = ((ang / TAU + 1) % 1) * K;
        const kc = Math.floor(ka);
        const hs = hash2(kc + cid * 17, 3);
        const rad = t * 8.5 + hs * 5;
        const rc = Math.floor(rad);
        const hd = hash2(kc + cid * 31, rc + 11);
        const fa = (ka - kc - 0.5) * (0.35 + t) * 2.0;
        const fr = rad - rc - 0.5;
        const dash = smooth(0.34, 0.2, Math.hypot(fa * 0.95, fr * (hd > 0.9 ? 0.55 : 1.15)));
        const on = hd > (s.marg ? 0.66 : 0.7) && t > 0.12 ? 1 : 0;
        const oo = [o[0], o[1], o[2]];
        m3(o, oo, E.y, dash * on * (0.55 + hd * 0.45));
        const o2 = [o[0], o[1], o[2]];
        m3(o, o2, E.s, seam * 0.75);
        h = rings * 0.22 - seam * 1.9 + fine * 0.12;
      } else {
        const ang = Math.atan2(s.dx, s.dz);
        const ribs = Math.sin(ang * (s.marg ? 5 : 13) + n * 5 + hc * 6);
        const rings = Math.sin(t * 34 + n * 4);
        m3(o, A.d, A.m, 0.55 + n * 0.75 + rings * 0.14 + fine * 0.1);
        const oo = [o[0], o[1], o[2]];
        m3(o, oo, A.l, (smooth(0.35, 1, ribs) * 0.62 + smooth(0.3, 0.02, t) * 0.5) * (0.6 + n * 0.6));
        const o2 = [o[0], o[1], o[2]];
        const moss = smooth(0.08, 0.42, fbm2(x * 3.6 + 31, z * 3.6 + 5, 4)) * 0.55;
        m3(o, o2, A.g, moss);
        const o3 = [o[0], o[1], o[2]];
        m3(o, o3, A.l, smooth(0.86, 0.93, t) * (1 - smooth(0.93, 0.965, t)) * 0.5);
        const o4 = [o[0], o[1], o[2]];
        m3(o, o4, A.s, smooth(0.955, 0.985, t) * 0.85);
        h = ribs * 0.55 * smooth(0.05, 0.4, t) + rings * 0.35 - seam * 2.6 + fine * 0.5;
      }
      const g = 1 + fine * 0.05;
      o[0] = clamp(o[0] * g, 0, 255);
      o[1] = clamp(o[1] * g, 0, 255);
      o[2] = clamp(o[2] * g, 0, 255);
      Hh[py * N + px] = h;
    });
  });
  const normal = T.cachedCanvas(`shellN-${id}`, () => T.normalFromHeight(N, N, Hh, id === 'polska' ? 0.45 : 0.55, false));
  return { color, normal };
}

function skinCanvases(id) {
  const K = DEF[id].skin;
  const N = 256;
  const Hh = new Float32Array(N * N);
  const A = H(K.a);
  const B = H(K.b);
  const Y = K.spot ? H(K.spot) : null;
  const color = T.cachedCanvas(`skin-${id}`, () =>
    T.pixels(N, N, (x, y, o) => {
      const u = x / N;
      const v = y / N;
      const w = worley(u * K.cells, v * K.cells, K.cells, 0.75);
      const e = smooth(0.02, 0.24, w[1] - w[0]);
      const n = fbm2(u * 8, v * 8, 4, 8);
      m3(o, A, B, e * (0.4 + w[2] * K.edge) + n * 0.3);
      if (Y && w[2] > K.spotN) {
        const oo = [o[0], o[1], o[2]];
        m3(o, oo, Y, smooth(0.36, 0.2, w[0]) * 0.95);
      }
      Hh[y * N + x] = e * 1.4 - w[0] * 0.8 + n * 0.5;
    }),
  );
  const normal = T.cachedCanvas(`skinN-${id}`, () => T.normalFromHeight(N, N, Hh, 1.5));
  return { color, normal };
}

/** Tekstura głowy: u – kąt wokół (0 = bok, .25 = wierzch, .75 = spód), v – od karku do pyska. */
function headCanvas(id) {
  return T.cachedCanvas(`head-${id}`, () => {
    const C = {
      galapagos: [H('#564d42'), H('#8d7f6a'), H('#a3926f')],
      polska: [H('#2c2f24'), H('#565942'), H('#bda850')],
      ameryka: [H('#42361f'), H('#83704a'), H('#b5a06d')],
    }[id];
    return T.pixels(256, 256, (x, y, o) => {
      const u = x / 256;
      const v = 1 - y / 256;
      const up = Math.sin(u * TAU);
      const w = worley(u * 14, v * 14, 14, 0.8);
      const n = fbm2(u * 6, v * 6, 4, 6);
      const e = smooth(0.02, 0.2, w[1] - w[0]);
      if (id === 'polska') {
        m3(o, C[0], C[1], e * 0.5 + n);
        const lowk = smooth(-0.05, -0.55, up + n * 0.5);
        let oo = [o[0], o[1], o[2]];
        m3(o, oo, C[2], lowk * (0.75 + e * 0.2));
        const q = worley(u * 17, v * 17, 17, 0.95);
        if (q[2] > 0.5 && up < 0.8) {
          oo = [o[0], o[1], o[2]];
          m3(o, oo, H('#d2b23c'), smooth(0.34, 0.2, q[0]) * (1 - lowk * 0.5));
        }
      } else {
        m3(o, C[0], C[1], e * 0.55 + n * 0.9 + 0.12);
        const oo = [o[0], o[1], o[2]];
        const k = id === 'ameryka' ? smooth(0.1, 0.5, Math.sin(u * TAU * 3 + v * 7 + n * 4)) * 0.4 + smooth(-0.1, -0.8, up) * 0.45 : smooth(0.1, -0.7, up + n * 0.6) * 0.5;
        m3(o, oo, C[2], k);
      }
    });
  });
}

// ------------------------------------------------------------------ geometria
export function shellGeometry(id, rings = 38, sect = 120) {
  const D = DEF[id].shell;
  const S = seeds(D.apex);
  const pos = [];
  const uv = [];
  const idx = [];
  const w = sect + 1;
  for (let i = 0; i <= rings; i++) {
    const r = i / rings;
    const ph = r * Math.PI * 0.5;
    const ro = Math.pow(Math.sin(ph), D.a);
    const he = Math.pow(Math.max(0, Math.cos(ph)), D.b);
    for (let j = 0; j <= sect; j++) {
      const a = (j / sect) * TAU;
      const sx = Math.sin(a);
      const cz = Math.cos(a);
      const dx = sx * r;
      const dz = cz * r;
      // obrys: lekko prostokątny, szerszy z tyłu
      const sq = 1 + 0.045 * Math.sin(a * 2) ** 2;
      const widen = 1 - dz * 0.05;
      let x = sx * ro * D.W * sq * widen;
      let z = cz * ro * D.L * sq;
      const front = Math.exp(-((Math.atan2(sx, cz) / 0.62) ** 2));
      const back = Math.exp(-((Math.atan2(sx, -cz) / 0.7) ** 2));
      const side = sx * sx;
      const rk = smooth(0.35, 1, r);
      let y = D.H * he + rk * (front * D.rimFront + back * D.rimBack - side * D.sideDrop);
      // normalna bazowa elipsoidy
      let nx = x / (D.W * D.W);
      let ny = Math.max(0.0, y) / (D.H * D.H);
      let nz = z / (D.L * D.L);
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l;
      ny /= l;
      nz /= l;
      const s = scute(S, dx, dz);
      let dsp = 0;
      if (!s.marg) dsp = D.pyr * Math.pow(1 - s.t, D.pyrP) - D.pyr * 0.12;
      else {
        const lip = smooth(RM, 1, r);
        const fl = D.flare * lip * lip * (0.75 + 0.5 * front + 0.5 * back) * (1 - 0.3 * Math.abs(s.f * 2));
        x += sx * fl;
        z += cz * fl;
        y += fl * 0.25;
        if (D.serr && cz < 0.35) {
          const k = D.serr * smooth(0.35, -0.5, cz) * lip * (1 - Math.abs(s.f * 2));
          x += sx * k;
          z += cz * k;
          y += k * 0.2;
        }
        dsp = D.pyr * 0.1 * (1 - s.t);
      }
      pos.push(x + nx * dsp, y + ny * dsp, z + nz * dsp);
      uv.push(0.5 + dx / 2.03, 0.5 + dz / 2.03);
      if (i < rings && j < sect) {
        const q = i * w + j;
        idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
      }
    }
  }
  // wewnętrzna krawędź – ciemny spód okapu
  const base = pos.length / 3;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j <= sect; j++) {
      const q = (rings * w + j) * 3;
      const k = [1, 0.9, 0.72][i];
      pos.push(pos[q] * k, pos[q + 1] + [0, 0.012, 0.09][i], pos[q + 2] * k);
      uv.push(0.5 + (uv[(rings * w + j) * 2] - 0.5) * 0.98, 0.5 + (uv[(rings * w + j) * 2 + 1] - 0.5) * 0.98);
      if (i < 2 && j < sect) {
        const a = base + i * w + j;
        idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i <= rings; i++) {
    const a = i * w;
    const b = a + sect;
    const x = n.getX(a) + n.getX(b);
    const y = n.getY(a) + n.getY(b);
    const z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  for (let j = 0; j <= sect; j++) n.setXYZ(j, 0, 1, 0);
  return paint(g, (x, y, z, nx, ny) => (ny < -0.15 ? [0.32, 0.28, 0.24] : [1, 1, 1]));
}

function headGeometries(id) {
  // lokalnie: początek = koniec szyi, pysk w +Z, linia ust y≈0
  const L = { radial: 16, sub: 4 };
  const W = [1, 1, 1];
  const col = () => W;
  if (id === 'galapagos') {
    const up = loft(
      [
        { p: [0, 0.0, -0.09], rx: 0.07, rt: 0.075, rb: 0.07 },
        { p: [0, 0.0, -0.01], rx: 0.1, rt: 0.1, rb: 0.055 },
        { p: [0, 0.004, 0.08], rx: 0.112, rt: 0.108, rb: 0.02 },
        { p: [0, 0.004, 0.17], rx: 0.092, rt: 0.085, rb: 0.014 },
        { p: [0, 0.0, 0.235], rx: 0.066, rt: 0.062, rb: 0.02 },
        { p: [0, -0.004, 0.262], rx: 0.032, rt: 0.036, rb: 0.022 },
      ],
      { ...L, color: col },
    );
    const jaw = loft(
      [
        { p: [0, -0.012, -0.05], rx: 0.07, rt: 0.02, rb: 0.075 },
        { p: [0, -0.012, 0.06], rx: 0.098, rt: 0.006, rb: 0.07 },
        { p: [0, -0.012, 0.16], rx: 0.076, rt: 0.004, rb: 0.045 },
        { p: [0, -0.012, 0.232], rx: 0.036, rt: 0.004, rb: 0.024 },
      ],
      { ...L, color: col },
    );
    return { up, jaw, eye: { x: 0.092, y: 0.052, z: 0.115, r: 0.027, iris: '#4a3a22' }, brow: 0.9 };
  }
  if (id === 'polska') {
    const up = loft(
      [
        { p: [0, 0.0, -0.08], rx: 0.08, rt: 0.078, rb: 0.075 },
        { p: [0, 0.0, 0.0], rx: 0.1, rt: 0.09, rb: 0.05 },
        { p: [0, 0.002, 0.08], rx: 0.1, rt: 0.09, rb: 0.016 },
        { p: [0, 0.0, 0.16], rx: 0.074, rt: 0.074, rb: 0.01 },
        { p: [0, -0.002, 0.225], rx: 0.044, rt: 0.054, rb: 0.012 },
        { p: [0, -0.004, 0.25], rx: 0.022, rt: 0.032, rb: 0.012 },
      ],
      { ...L, color: col },
    );
    const jaw = loft(
      [
        { p: [0, -0.01, -0.05], rx: 0.075, rt: 0.02, rb: 0.075 },
        { p: [0, -0.01, 0.05], rx: 0.09, rt: 0.005, rb: 0.062 },
        { p: [0, -0.01, 0.15], rx: 0.064, rt: 0.004, rb: 0.038 },
        { p: [0, -0.01, 0.222], rx: 0.028, rt: 0.004, rb: 0.02 },
      ],
      { ...L, color: col },
    );
    return { up, jaw, eye: { x: 0.076, y: 0.05, z: 0.125, r: 0.024, iris: '#c69a2c' }, brow: 0.6 };
  }
  const up = loft(
    [
      { p: [0, 0.0, -0.12], rx: 0.115, rt: 0.11, rb: 0.11 },
      { p: [0, 0.0, -0.02], rx: 0.15, rt: 0.115, rb: 0.07 },
      { p: [0, 0.005, 0.08], rx: 0.15, rt: 0.108, rb: 0.02 },
      { p: [0, 0.002, 0.18], rx: 0.11, rt: 0.09, rb: 0.016 },
      { p: [0, 0.0, 0.265], rx: 0.064, rt: 0.066, rb: 0.02 },
      { p: [0, -0.004, 0.31], rx: 0.024, rt: 0.04, rb: 0.042 }, // hak dzioba
    ],
    { ...L, color: col },
  );
  const jaw = loft(
    [
      { p: [0, -0.014, -0.07], rx: 0.115, rt: 0.02, rb: 0.1 },
      { p: [0, -0.014, 0.06], rx: 0.138, rt: 0.006, rb: 0.085 },
      { p: [0, -0.014, 0.17], rx: 0.094, rt: 0.004, rb: 0.052 },
      { p: [0, -0.012, 0.262], rx: 0.034, rt: 0.012, rb: 0.026 },
    ],
    { ...L, color: col },
  );
  return { up, jaw, eye: { x: 0.1, y: 0.06, z: 0.165, r: 0.026, iris: '#a87f35' }, brow: 1.35 };
}

function footGeometry(kind, s, hind, wrist) {
  const parts = [];
  const claw = '#1d1712';
  if (kind === 'slon') {
    parts.push(
      paint(
        loft(
          [
            { p: [0, 0.06, 0], rx: 0.115, ry: 0.115 },
            { p: [0, -0.01, 0.006], rx: 0.122, ry: 0.13 },
            { p: [0, -0.075, 0.012], rx: 0.126, ry: 0.138 },
          ],
          { radial: 14, sub: 3, up: [0, 0, 1] },
        ),
        [0.85, 0.82, 0.8],
      ),
    );
    const n = hind ? 4 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 1.9;
      parts.push(paint(ball([0.026, 0.028, 0.036], 7, { p: [Math.sin(a) * 0.116, -0.05, 0.012 + Math.cos(a) * 0.126], r: [0.5, a, 0] }), mixc(lin(claw), lin('#6b5c49'), 0.7)));
    }
  } else {
    const web = kind === 'pletwa';
    const w = web ? 0.085 : 0.078;
    // staw: domyka koniec łapy, gdy stopa się obraca
    parts.push(paint(ball((wrist * 1.03) / s, 12, { p: [0, 0.03, 0] }), [0.88, 0.88, 0.88]));
    parts.push(
      paint(
        loft(
          [
            { p: [0, 0.02, -0.045], rx: 0.05, ry: 0.045 },
            { p: [0, -0.005, 0.03], rx: w * 0.86, ry: 0.036 },
            { p: [0, -0.022, 0.1], rx: w, ry: 0.018 },
            { p: [0, -0.028, 0.135], rx: w * 0.86, ry: 0.008 },
          ],
          { radial: 10, sub: 2 },
        ),
        [0.95, 0.95, 0.95],
      ),
    );
    for (let i = 0; i < 5; i++) {
      const f = i / 4 - 0.5;
      const a = f * (web ? 1.15 : 0.95);
      const x = f * w * 1.7;
      const l = 0.055 - Math.abs(f) * 0.03;
      const b = [x + Math.sin(a) * l, -0.018, 0.115 + Math.cos(a) * l];
      const e = [b[0] + Math.sin(a) * 0.055, -0.043, b[2] + Math.cos(a) * 0.06];
      parts.push(paint(rod([x * 0.8, -0.008, 0.07], b, 0.021, 0.0165), [0.95, 0.95, 0.95]));
      parts.push(paint(rod(b, e, 0.0125, 0.0015, { radial: 5 }), kind === 'pazury' ? '#5e4f38' : claw));
    }
  }
  const g = merge(parts);
  g.scale(s, s, s);
  return g;
}

// ------------------------------------------------------------------ elastyczne rurki
class Tubes {
  constructor(defs, material) {
    this.defs = defs;
    let v = 0;
    const idx = [];
    const uv = [];
    const col = [];
    for (const d of defs) {
      d.base = v;
      const w = d.radial + 1;
      for (let i = 0; i <= d.segs; i++)
        for (let j = 0; j <= d.radial; j++) {
          uv.push((j / d.radial) * d.uv[0], (i / d.segs) * d.uv[1]);
          const c = d.color ? d.color(i / d.segs, (j / d.radial) * TAU) : 1;
          if (Array.isArray(c)) col.push(...c);
          else col.push(c, c, c);
          if (i < d.segs && j < d.radial) {
            const a = v + i * w + j;
            idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
          }
        }
      v += (d.segs + 1) * w;
    }
    this.count = v;
    this.P = new Float32Array(v * 3);
    this.N = new Float32Array(v * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
  }

  /** Ustawia rurkę k na krzywej Béziera (a,b,c,d – tablice xyz). */
  set(k, a, b, c, d) {
    const def = this.defs[k];
    const { segs } = def;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const q = 1 - t;
      const w0 = q * q * q;
      const w1 = 3 * q * q * t;
      const w2 = 3 * q * t * t;
      const w3 = t * t * t;
      const x = a[0] * w0 + b[0] * w1 + c[0] * w2 + d[0] * w3;
      const y = a[1] * w0 + b[1] * w1 + c[1] * w2 + d[1] * w3;
      const z = a[2] * w0 + b[2] * w1 + c[2] * w2 + d[2] * w3;
      const e0 = q * q;
      const e1 = 2 * q * t;
      const e2 = t * t;
      const tx = (b[0] - a[0]) * e0 + (c[0] - b[0]) * e1 + (d[0] - c[0]) * e2;
      const ty = (b[1] - a[1]) * e0 + (c[1] - b[1]) * e1 + (d[1] - c[1]) * e2;
      const tz = (b[2] - a[2]) * e0 + (c[2] - b[2]) * e1 + (d[2] - c[2]) * e2;
      this.#ring(def, i, x, y, z, tx, ty, tz);
    }
  }

  /** Ustawia rurkę k wzdłuż gładkiej krzywej (Catmull-Rom) przez punkty pts. */
  setPath(k, pts) {
    const def = this.defs[k];
    const n = pts.length - 1;
    const c = [0, 0, 0];
    const v = [0, 0, 0];
    for (let i = 0; i <= def.segs; i++) {
      const f = (i / def.segs) * n;
      const q = Math.min(n - 1, f | 0);
      const t = f - q;
      const p1 = pts[q];
      const p2 = pts[q + 1];
      for (let j = 0; j < 3; j++) {
        const a = q > 0 ? pts[q - 1][j] : 2 * p1[j] - p2[j];
        const d = q < n - 1 ? pts[q + 2][j] : 2 * p2[j] - p1[j];
        const m = p2[j] - a;
        const u = 2 * a - 5 * p1[j] + 4 * p2[j] - d;
        const w = 3 * (p1[j] - p2[j]) + d - a;
        c[j] = p1[j] + 0.5 * t * (m + t * (u + t * w));
        v[j] = 0.5 * (m + t * (2 * u + 3 * t * w));
      }
      this.#ring(def, i, c[0], c[1], c[2], v[0], v[1], v[2]);
    }
  }

  /** Pierścień i rurki: środek (x,y,z), styczna (tx,ty,tz). */
  #ring(def, i, x, y, z, tx, ty, tz) {
    const { radial, r, mod, ref } = def;
    const P = this.P;
    const t = i / def.segs;
    let o = (def.base + i * (radial + 1)) * 3;
    let l = Math.hypot(tx, ty, tz) || 1;
    tx /= l;
    ty /= l;
    tz /= l;
    const dt = ref[0] * tx + ref[1] * ty + ref[2] * tz;
    let rx = ref[0] - tx * dt;
    let ry = ref[1] - ty * dt;
    let rz = ref[2] - tz * dt;
    l = Math.hypot(rx, ry, rz) || 1;
    rx /= l;
    ry /= l;
    rz /= l;
    const ux = ty * rz - tz * ry;
    const uy = tz * rx - tx * rz;
    const uz = tx * ry - ty * rx;
    const f = t * (r.length - 1);
    const fi = Math.min(r.length - 2, f | 0);
    const rad = mix(r[fi], r[fi + 1], f - fi);
    for (let j = 0; j <= radial; j++) {
      const an = (j / radial) * TAU;
      const m = rad * (mod ? mod(t, an, i) : 1);
      const cx = Math.cos(an) * m;
      const cy = Math.sin(an) * m;
      P[o++] = x + rx * cx + ux * cy;
      P[o++] = y + ry * cx + uy * cy;
      P[o++] = z + rz * cx + uz * cy;
    }
  }

  commit() {
    const { P, N } = this;
    for (const d of this.defs) {
      const w = d.radial + 1;
      for (let i = 0; i <= d.segs; i++)
        for (let j = 0; j <= d.radial; j++) {
          const at = (ii, jj) => (d.base + ii * w + ((jj + d.radial) % d.radial)) * 3;
          const a = at(i, j + 1);
          const b = at(i, j - 1);
          const c = at(Math.min(d.segs, i + 1), j);
          const e = at(Math.max(0, i - 1), j);
          const x1 = P[a] - P[b];
          const y1 = P[a + 1] - P[b + 1];
          const z1 = P[a + 2] - P[b + 2];
          const x2 = P[c] - P[e];
          const y2 = P[c + 1] - P[e + 1];
          const z2 = P[c + 2] - P[e + 2];
          const nx = y1 * z2 - z1 * y2;
          const ny = z1 * x2 - x1 * z2;
          const nz = x1 * y2 - y1 * x2;
          const l = Math.hypot(nx, ny, nz) || 1;
          const o = (d.base + i * w + j) * 3;
          N[o] = nx / l;
          N[o + 1] = ny / l;
          N[o + 2] = nz / l;
        }
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
  }
}

/** Muł osiadający z góry: gromadzi się na płaskich miejscach i w rowkach tarczek. u: { uSilt, uSiltCol } */
function siltLayer(mat, u, k) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSiltP; varying float vSiltUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSiltP = position; vSiltUp = normalize(objectNormal).y;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform float uSilt; uniform vec3 uSiltCol; varying vec3 vSiltP; varying float vSiltUp;
        float siltH(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float siltN(vec3 x) {
          vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(siltH(i), siltH(i + vec3(1,0,0)), f.x), mix(siltH(i + vec3(0,1,0)), siltH(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(siltH(i + vec3(0,0,1)), siltH(i + vec3(1,0,1)), f.x), mix(siltH(i + vec3(0,1,1)), siltH(i + vec3(1,1,1)), f.x), f.y), f.z);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        float silt = 0.;
        if (uSilt > .003) {
          float n = siltN(vSiltP * 9.) * .55 + siltN(vSiltP * 27.) * .3 + siltN(vSiltP * 90.) * .15;
          float groove = 0.;
          #ifdef USE_NORMALMAP
            groove = min(length(texture2D(normalMap, vNormalMapUv).xy - .5) * 1.5, .4);
          #endif
          float lie = smoothstep(-.15, .8, vSiltUp) * .6 + groove + n * 1.;
          silt = smoothstep(1.6 - uSilt * .85, 2.05 - uSilt * .7, lie) * ${k.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, uSiltCol * (.7 + n * .6), silt);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .95, silt);');
  };
  mat.customProgramCacheKey = () => `mul${k}`;
}

// ------------------------------------------------------------------ żółw
export class Turtle {
  constructor(id) {
    this.id = id;
    const D = (this.D = DEF[id]);
    this.root = new THREE.Group();
    this.root.name = `zolw-${id}`;
    this.body = new THREE.Group();
    this.root.add(this.body);

    const sc = shellCanvases(id);
    const sk = skinCanvases(id);
    const shellMat = new THREE.MeshStandardMaterial({
      map: T.toTexture(sc.color, { repeat: false, aniso: 8 }),
      normalMap: T.toTexture(sc.normal, { srgb: false, repeat: false, aniso: 4 }),
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: D.shell.rough,
      metalness: 0,
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    const skinTex = T.toTexture(sk.color);
    const skinN = T.toTexture(sk.normal, { srgb: false });
    this.skinMat = new THREE.MeshStandardMaterial({
      map: skinTex,
      normalMap: skinN,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: id === 'polska' ? 0.45 : 0.8,
      vertexColors: true,
    });
    const headMat = new THREE.MeshStandardMaterial({
      map: T.toTexture(headCanvas(id)),
      normalMap: skinN,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughness: id === 'polska' ? 0.45 : 0.75,
      vertexColors: true,
    });
    this.silt = { uSilt: { value: 0 }, uSiltCol: { value: new THREE.Color(id === 'ameryka' ? '#5b4d38' : '#7a6a4c') } };
    siltLayer(shellMat, this.silt, 0.6);
    siltLayer(this.skinMat, this.silt, 0.35);
    siltLayer(headMat, this.silt, 0.25);
    const mesh = (g, m, parent) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      parent.add(o);
      return o;
    };
    mesh(shellGeometry(id), shellMat, this.body);
    // tułów i plastron
    const torso = merge([
      paint(ball(D.torso.s, 18, { p: [0, D.torso.y, 0] }), (x, y, z) => (z > 0.3 ? [0.62, 0.6, 0.58] : [0.8, 0.78, 0.75])),
    ]);
    const uvT = torso.attributes.uv;
    for (let i = 0; i < uvT.count; i++) uvT.setXY(i, uvT.getX(i) * 3, uvT.getY(i) * 1.5);
    mesh(torso, this.skinMat, this.body);
    const pl = paint(ball(D.plastron.s, 16, { p: [0, D.plastron.y, 0] }), (x, y, z) => {
      const seam = Math.min(Math.abs(x) * 14, Math.abs(((z * 5 + 10) % 1) - 0.5) * 6 + 0.35, 1);
      return mixc(lin('#3a2a1b'), lin(D.plastron.col), 0.35 + 0.65 * seam);
    });
    mesh(pl, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), this.body);

    // głowa
    this.head = new THREE.Group();
    this.root.add(this.head);
    const hg = headGeometries(id);
    const mouthCol = lin('#c9796a');
    mesh(hg.up, headMat, this.head);
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -0.008, -0.02);
    const jawG = hg.jaw;
    jawG.translate(0, 0.008, 0.02);
    this.head.add(this.jaw);
    mesh(jawG, headMat, this.jaw);
    // wnętrze pyska
    const E = hg.eye;
    const len = D.snout;
    const inner = merge([
      paint(ball([E.x * 0.72, 0.004, len * 0.42], 10, { p: [0, -0.004, len * 0.52] }), mouthCol),
    ]);
    const mMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const tongue = mesh(inner, mMat, this.jaw);
    tongue.position.set(0, 0.006, 0.02);
    tongue.castShadow = false;
    // powieki i łuki brwiowe w kolorze skóry
    const brow = [];
    for (const s of [-1, 1]) {
      brow.push(paint(ball([E.r * 0.95, E.r * 0.62 * hg.brow, E.r * 1.55], 8, { p: [s * (E.x - 0.012), E.y + E.r * 0.86, E.z - 0.004], r: [0.1, 0, s * 0.25] }), [1.05, 1, 0.95]));
      brow.push(paint(ball([E.r * 0.8, E.r * 0.45, E.r * 1.35], 8, { p: [s * (E.x - 0.01), E.y - E.r * 0.95, E.z], r: [0, 0, s * -0.2] }), [0.95, 0.92, 0.88]));
      brow.push(paint(ball(0.006, 5, { p: [s * 0.018, id === 'ameryka' ? 0.036 : 0.03, len * 1.19] }), [0.05, 0.04, 0.03])); // nozdrza
    }
    mesh(merge(brow), headMat, this.head).castShadow = false;
    // oczy
    const eyes = [];
    for (const s of [-1, 1]) {
      const g = ball(E.r, 14);
      paint(g, (x, y, z) => {
        const d = Math.hypot(y, z - 0.004) / E.r;
        const out = x * s > 0;
        return !out ? lin('#0c0906') : d < 0.42 ? [0.004, 0.004, 0.004] : d < 0.74 ? lin(E.iris) : lin('#17110a');
      });
      xf(g, { p: [s * E.x, 0, E.z] });
      eyes.push(g);
      eyes.push(paint(ball(E.r * 0.17, 5, { p: [s * (E.x + E.r * 0.86), E.r * 0.36, E.z + E.r * 0.36] }), [2.4, 2.4, 2.3]));
    }
    this.eyes = mesh(merge(eyes), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12 }), this.head);
    this.eyes.position.y = E.y;
    this.eyes.castShadow = false;

    // kęs w pysku
    this.morsel = new THREE.Mesh(ball([0.06, 0.018, 0.09], 8), new THREE.MeshLambertMaterial({ color: '#7fae4a' }));
    this.morsel.position.set(0.02, -0.02, len * 1.15);
    this.morsel.visible = false;
    this.head.add(this.morsel);

    // rurki: 0 szyja, 1-4 łapy, 5 ogon
    const wrinkle = id === 'galapagos' ? 0.035 : id === 'ameryka' ? 0.05 : 0.02;
    const limb = (i) => ({
      segs: 9,
      radial: 12,
      r: D.limbR[i < 2 ? 0 : 1],
      ref: [0, 0, 1], // łapa wychodzi z pancerza w bok, więc oś X skręcałaby przekrój
      uv: D.limbUV,
      // pierwszy pierścień zamyka łapę w biodrze, żeby nie było widać jej wnętrza
      mod: (t, a, i) => (i === 0 ? 0.02 : 1 + wrinkle * Math.sin(t * 26 + Math.sin(a) * 2)),
      color: (t) => 1.05 - 0.18 * t,
    });
    const defs = [
      {
        segs: 14, radial: 14, r: D.neck.r, ref: [1, 0, 0], uv: [2, 1.4],
        mod: (t, a) => 1 + wrinkle * Math.sin(t * 40 + Math.cos(a) * 1.5) * (1 - t * 0.5),
        color: id === 'polska' ? (t, a) => (Math.sin(a) > 0.25 ? [2.4, 2.1, 1.1] : 1) : (t, a) => 1 + 0.18 * Math.sin(a),
      },
      limb(0), limb(1), limb(2), limb(3),
      {
        segs: D.tail.crest ? 26 : 10, radial: 10, r: D.tail.r, ref: [1, 0, 0], uv: [1, 2.2],
        mod: D.tail.crest
          ? (t, a, i) => 1 + (Math.sin(a) < -0.9 ? (i % 2 ? 0.62 : -0.05) * (1 - t * 0.35) : 0) + 0.04 * Math.sin(t * 60)
          : undefined,
        color: () => 0.95,
      },
    ];
    this.tubes = new Tubes(defs, this.skinMat);
    this.root.add(this.tubes.mesh);
    // stopy
    const fg = [footGeometry(D.foot, D.footS, false, D.limbR[0].at(-1)), footGeometry(D.foot, D.footS * (D.foot === 'slon' ? 1 : 1.12), true, D.limbR[1].at(-1))];
    this.feet = [0, 1, 2, 3].map((i) => mesh(fg[i < 2 ? 0 : 1], this.skinMat, this.root));

    this.phase = 0;
    this.sPhase = 0;
    this.time = Math.random() * 10;
    this.a = { amp: 0, def: 0, swim: 0, turn: 0, bask: 0, lookY: 0, lookP: 0, eat: 0, flinch: 0, bob: 0 };
    this.eatT = -1;
    this.snapT = -1;
    this.glowMats = [];
    this.root.traverse((o) => {
      const m = o.material;
      if (!m?.isMeshStandardMaterial || !m.map || this.glowMats.includes(m)) return;
      m.emissiveMap = m.map;
      m.emissive.set('#a9c4ee');
      m.emissiveIntensity = 0;
      this.glowMats.push(m);
    });
    this.eatDir = [0, 0, 0];
    // łapy: położenie stopy względem ciała, obrót względem spoczynku, stan kroku
    this.cadence = 0;
    this.pace = 0;
    this.aim = [0, 0]; // wygładzona prędkość – z niej wynika cel łapy w powietrzu
    this.duty = 0.72; // część cyklu, w której stopa stoi
    this.legs = D.feet.map((f) => ({ x: f[0], z: f[2], yaw: 0, lift: 0, swing: false, g0: 0, from: [0, 0, 0], vel: [0, 0, 0], ground: [0, 0] }));
    // ogon: łańcuch członów, każdy ze sprężyną na skręt w bok i w pionie
    const joints = D.tail.end[2] < -0.9 ? 6 : 4;
    this.tail = {
      yaw: Array.from({ length: joints }, () => [0, 0]),
      bend: Array.from({ length: joints }, () => [0, 0]),
      pts: Array.from({ length: joints + 1 }, () => [0, 0, 0]),
      ground: [0, 0],
    };
    this.swimS = [0, 0];
    this.blink = 2;
    this.update(0.016, {});
  }

  /** Punkt pyska w układzie lokalnym (stały – używany przez logikę interakcji). */
  startEat(localTarget, color) {
    this.eatT = 0;
    this.eatDir = localTarget;
    this.morsel.material.color.set(color ?? '#7fae4a');
  }

  startSnap() {
    this.snapT = 0;
  }

  flinch() {
    this.a.flinch = 1;
  }

  /** st: { speed, turn, swim(0/1), defend(0/1), bask(0/1), vy, ground(fx,fz)->dy, lookYaw } */
  update(dt, st) {
    const D = this.D;
    const a = this.a;
    this.time += dt;
    const time = this.time;
    const speed = st.speed ?? 0;
    const turn = st.turn ?? 0;
    const pace = Math.hypot(speed, turn * 0.7); // średnia prędkość stóp względem ciała
    a.amp = damp(a.amp, clamp(pace / 0.45), 6, dt);
    a.def = damp(a.def, st.defend ? 1 : 0, st.defend ? 11 : 6, dt);
    a.swim = clamp(spring(this.swimS, st.swim ? 1 : 0, 9, dt));
    a.turn = damp(a.turn, turn, 5, dt);
    a.bask = damp(a.bask, st.bask ? 1 : 0, 1.6, dt);
    a.flinch = damp(a.flinch, 0, 4, dt);
    this.#gait(dt, st, speed, turn, pace);
    this.sPhase += dt * (1.1 + Math.min(3, Math.abs(speed)) * 1.5 + Math.abs(st.vy ?? 0));
    const def = a.def;
    const breath = Math.sin(time * 1.7) * 0.006;

    // --- postęp jedzenia / kłapnięcia
    let reach = 0;
    let jaw = 0;
    this.morsel.visible = false;
    if (this.eatT >= 0) {
      this.eatT += dt / 0.95;
      const e = this.eatT;
      reach = e < 0.26 ? smooth(0, 0.22, e) : 1 - smooth(0.32, 0.58, e);
      jaw = e < 0.24 ? smooth(0.02, 0.18, e) * 0.5 : e < 0.32 ? 0.5 * (1 - smooth(0.24, 0.32, e)) : Math.max(0, Math.sin((e - 0.36) * 32)) * 0.22 * (e < 0.98 ? 1 : 0);
      if (e > 0.24 && e < 0.94) {
        this.morsel.visible = true;
        this.morsel.scale.setScalar(1.15 - smooth(0.3, 0.94, e) * 0.95);
      }
      if (e >= 1) this.eatT = -1;
    }
    let lunge = 0;
    if (this.snapT >= 0) {
      this.snapT += dt / 0.42;
      const e = this.snapT;
      lunge = e < 0.28 ? smooth(0, 0.24, e) : 1 - smooth(0.34, 1, e);
      jaw = Math.max(jaw, e < 0.24 ? smooth(0, 0.12, e) * 0.95 : 0.95 * (1 - smooth(0.24, 0.32, e)));
      if (e >= 1) this.snapT = -1;
    }
    if (a.bask > 0.5) jaw = Math.max(jaw, 0.06 + 0.05 * Math.sin(time * 0.8));

    // --- tułów
    const gait = this.phase * TAU;
    const land = 1 - a.swim;
    const bodyY = mix(mix(D.lift, D.lift * 0.86, a.bask), D.liftDef, def * land) + breath + Math.sin(gait) ** 2 * D.sway * a.amp * land - a.flinch * 0.04;
    this.body.position.set(Math.sin(gait) * D.sway * a.amp * land, bodyY, 0);
    this.body.rotation.set(Math.sin(gait * 2) * 0.012 * a.amp * land, 0, Math.sin(gait) * 0.028 * a.amp * land + a.turn * 0.02 * a.swim);
    const dyBody = bodyY - D.lift;
    const swayX = this.body.position.x;
    const rollZ = this.body.rotation.z;

    // --- głowa i szyja
    this.blink -= dt;
    if (this.blink < -0.14) this.blink = 1.5 + Math.random() * 4;
    const lid = this.blink < 0 ? 0.12 : mix(1, 0.35, Math.max(a.bask, def * 0.5));
    this.eyes.scale.y = lid;
    a.lookY = damp(a.lookY, clamp(a.turn * 0.38 + (a.amp < 0.2 ? Math.sin(time * 0.43) * 0.34 + Math.sin(time * 0.19 + 2) * 0.2 : 0) * (1 - def), -0.6, 0.6) * (1 - reach), 3, dt);
    const N = D.neck;
    const nod = Math.sin(gait * 2 + 0.6) * 0.014 * a.amp * land;
    const idle = Math.sin(time * 0.9) * 0.012;
    let hx = Math.sin(a.lookY) * 0.2;
    let hy = N.head[1] + nod + idle + dyBody * 0.6 + a.bask * 0.09 - a.swim * (this.id === 'polska' ? 0.05 : 0);
    let hz = N.head[2] - Math.abs(hx) * 0.2;
    let pitch = N.pitch - a.bask * 0.32 + a.swim * 0.02;
    let yaw = a.lookY * 1.25;
    if (reach > 0) {
      const [ex, ey, ez] = this.eatDir;
      const k = reach * 0.92;
      hx = mix(hx, ex, k);
      hy = mix(hy, ey + 0.02, k);
      hz = mix(hz, Math.min(ez - D.snout * 0.95, N.head[2] + 0.3), k);
      pitch = mix(pitch, clamp((N.head[1] - ey) * 1.3, -0.5, 0.95), reach);
      yaw = mix(yaw, clamp(ex * 1.4, -0.7, 0.7), reach);
    }
    hz += lunge * 0.36;
    hy += lunge * 0.03;
    const tk = def * (1 - lunge);
    hx = mix(hx, N.tuck[0], tk);
    hy = mix(hy, N.tuck[1], tk);
    hz = mix(hz, N.tuck[2], tk);
    pitch = mix(pitch, N.tuckPitch, tk);
    yaw *= 1 - tk;
    this.head.position.set(hx, hy, hz);
    this.head.rotation.set(pitch, yaw, 0, 'YXZ');
    this.jaw.rotation.x = jaw * 0.75;
    const cp = Math.cos(pitch);
    const fx = Math.sin(yaw) * cp;
    const fy = -Math.sin(pitch);
    const fz = Math.cos(yaw) * cp;
    const nb = [N.base[0], N.base[1] + dyBody, N.base[2] - tk * 0.16];
    const d = Math.hypot(hx - nb[0], hy - nb[1], hz - nb[2]) * 0.38;
    this.tubes.set(0, nb, [nb[0], nb[1] + d * 0.12, nb[2] + d], [hx - fx * d, hy - fy * d, hz - fz * d], [hx + fx * 0.02, hy + fy * 0.02, hz + fz * 0.02]);

    // --- łapy
    for (let i = 0; i < 4; i++) {
      const front = i < 2;
      const side = i % 2 === 0 ? 1 : -1;
      const hip = D.hips[i];
      const ft = D.feet[i];
      const leg = this.legs[i];
      // dopasowanie do podłoża
      const tgt = st.ground && a.swim < 0.5 ? clamp(st.ground(leg.x, leg.z), -0.14, 0.16) : 0;
      spring(leg.ground, tgt, 24, dt);
      const peel = this.#peel(i) * D.peel * a.amp * land;
      let x = leg.x;
      let z = leg.z;
      // przy odbiciu stopa obraca się na palcach, więc nadgarstek idzie w górę
      let y = ft[1] + leg.lift + leg.ground[0] * (1 - def * 0.5) + Math.sin(Math.max(0, peel)) * 0.1 * D.footS;
      let fpitch = peel;
      let froll = 0;
      let fyaw = side * (front ? 0.22 : 0.35) + leg.yaw;
      if (a.swim > 0.01) {
        // wiosłowanie: przeciwległe łapy na przemian
        const sp0 = this.sPhase * 1.6 + (i === 0 || i === 3 ? 0 : Math.PI);
        const sp = sp0 - 0.3 * Math.cos(sp0); // szybsze odepchnięcie, wolniejszy powrót
        const blade = sp - 0.4; // dłoń podąża za ramieniem
        const pw = 0.35 + 0.65 * Math.min(1, a.amp + 0.15);
        const sx = ft[0] * 1.12 + side * 0.05 * Math.cos(sp);
        const sy = D.lift - 0.2 + 0.07 * Math.sin(sp + 0.6) * pw;
        const sz = ft[2] + (front ? 0.02 : -0.12) + Math.cos(sp) * 0.17 * pw;
        x = mix(x, sx, a.swim);
        y = mix(y, sy, a.swim);
        z = mix(z, sz, a.swim);
        fpitch = mix(fpitch, front ? 0.5 + Math.sin(blade) * 0.5 : 1.0 + Math.sin(blade) * 0.45, a.swim);
        fyaw = mix(fyaw, side * (front ? 0.9 : 1.9), a.swim);
        froll = -side * 0.35 * a.swim;
      }
      if (a.bask > 0.01 && !front) {
        z -= a.bask * 0.13;
        x += side * a.bask * 0.04;
        fyaw += side * a.bask * 0.9;
      }
      if (def > 0.001) {
        const tu = D.tuck[i];
        x = mix(x, tu[0], def);
        y = mix(y, tu[1], def);
        z = mix(z, tu[2], def);
        if (this.id === 'galapagos' && front) {
          fyaw = mix(fyaw, -side * 0.75, def);
          fpitch = mix(fpitch, 0.35, def);
        } else if (this.id === 'polska') fyaw = mix(fyaw, front ? -side * 0.7 : side * 0.4, def);
        else fyaw = mix(fyaw, side * (front ? 0.65 : 1.1), def);
      }
      const foot = this.feet[i];
      foot.position.set(x, y, z);
      foot.rotation.set(fpitch, fyaw, froll, 'YXZ');
      const hy2 = hip[1] + dyBody + rollZ * hip[0];
      const h0 = [hip[0] * (1 - def * 0.12) + swayX, hy2, hip[2]];
      const fold = (leg.lift / D.liftH) * land * (1 - def); // zgięcie łokcia i kolana w powietrzu
      const kx = side * D.bow[0] * (1 + def * (this.id === 'ameryka' ? 0.3 : 0.6) + fold * 0.3);
      const kz = (front ? 1 : -1) * D.bow[1];
      const mx = mix(h0[0], x, 0.45) + kx;
      const mz = mix(h0[2], z, 0.4) + kz;
      // staw obraca się razem ze stopą, a łapa wchodzi w niego od góry
      const w = J.set(0, 0.03, 0).applyQuaternion(foot.quaternion);
      const ex = x + w.x;
      const ey = y + w.y;
      const ez = z + w.z;
      const v = (D.foot === 'slon' ? 0.75 : 0.2) * (1 - def) * land;
      const rise = Math.max(0.05, (h0[1] - y) * 0.42);
      this.tubes.set(
        1 + i,
        [h0[0] - side * 0.1, h0[1] + 0.02, h0[2]],
        [mx, mix(h0[1], y, 0.25) + 0.05 * (1 - def) + fold * 0.03, mz],
        [mix(mix(mx, x, 0.7), ex, v), mix(mix(h0[1], y, 0.65), ey + rise, v), mix(mix(mz, z, 0.7), ez + (w.z / 0.03) * rise, v)],
        [ex, ey, ez],
      );
    }

    // --- ogon
    this.#tail(dt, gait, dyBody, swayX);
    this.tubes.commit();
  }

  /**
   * Krok: stopa w podporze stoi nieruchomo w świecie (względem ciała cofa się dokładnie o ruch żółwia),
   * a w przeniesieniu płynie łukiem do miejsca kolejnego podparcia. Po zatrzymaniu łapy same się dostawiają.
   */
  #gait(dt, st, speed, turn, pace) {
    const D = this.D;
    const legs = this.legs;
    // na stromym brzegu chwilowa prędkość drga co klatkę; podpora musi ją śledzić, łuk w powietrzu nie
    const vAim = spring(this.aim, speed, 14, dt);
    if (st.swim) {
      for (let i = 0; i < 4; i++) {
        const l = legs[i];
        l.swing = false;
        l.x = damp(l.x, D.feet[i][0], 5, dt);
        l.z = damp(l.z, D.feet[i][2], 5, dt);
        l.yaw = damp(l.yaw, 0, 5, dt);
        l.lift = damp(l.lift, 0, 5, dt);
      }
      return;
    }
    this.pace = damp(this.pace, pace, 8, dt);
    const duty = (this.duty = mix(0.72, 0.61, smooth(0.1, 1.1, this.pace)));
    const moving = pace > 0.03;
    const loose = legs.some((l, i) => l.swing || Math.hypot(l.x - D.feet[i][0], l.z - D.feet[i][2]) > 0.02 || Math.abs(l.yaw) > 0.04);
    const goal = moving ? Math.max(SETTLE, Math.min(2.5, (duty * (this.pace + V0)) / (2 * D.stride))) : loose ? SETTLE : 0;
    this.cadence = moving || loose ? Math.max(0.4, damp(this.cadence, goal, 8, dt)) : 0;
    this.phase += this.cadence * dt;
    if (!this.cadence) return;
    const tStance = duty / this.cadence;
    const tSwing = (1 - duty) / this.cadence;
    const reach = D.stride * 1.35;
    for (let i = 0; i < 4; i++) {
      const l = legs[i];
      const [rx, , rz] = D.feet[i];
      const f = (this.phase + OFF[i]) % 1;
      const air = (f - duty) / (1 - duty); // postęp przeniesienia
      if (l.swing && f < duty) {
        l.swing = false;
        l.lift = 0;
      } else if (!l.swing && air >= 0 && air < 0.4) {
        // krok może ruszyć w trakcie fazy (np. po wyjściu z wody) – łuk liczymy od tego miejsca
        l.swing = true;
        l.g0 = air;
        l.from[0] = l.x;
        l.from[1] = l.z;
        l.from[2] = l.yaw;
        l.vel[0] = -turn * l.z;
        l.vel[1] = turn * l.x - speed;
        l.vel[2] = -turn;
      }
      if (!l.swing) {
        const vx = -turn * l.z;
        const vz = turn * l.x - speed;
        l.x += vx * dt;
        l.z += vz * dt;
        l.yaw = clamp(l.yaw - turn * dt, -0.7, 0.7);
        const d = Math.hypot(l.x - rx, l.z - rz);
        if (d > reach) {
          l.x = rx + ((l.x - rx) * reach) / d;
          l.z = rz + ((l.z - rz) * reach) / d;
        }
        continue;
      }
      // cel: tak daleko przed spoczynkiem, by środek podporu wypadł dokładnie w nim
      const ux = -turn * rz;
      const uz = turn * rx - vAim;
      let ax = (-ux * tStance) / 2;
      let az = (-uz * tStance) / 2;
      const k = Math.min(1, (D.stride * 1.15) / (Math.hypot(ax, az) || 1));
      ax *= k;
      az *= k;
      const g = clamp((air - l.g0) / (1 - l.g0));
      const tAir = tSwing * (1 - l.g0);
      const tx = rx + ax;
      const tz = rz + az;
      l.x = glide(l.from[0], tx, l.vel[0] * tAir, ux * tAir, g);
      l.z = glide(l.from[1], tz, l.vel[1] * tAir, uz * tAir, g);
      l.yaw = glide(l.from[2], clamp((turn * tStance) / 2, -0.45, 0.45), l.vel[2] * tAir, -turn * tAir, g);
      const far = smooth(0, D.stride, Math.hypot(tx - l.from[0], tz - l.from[1]) + Math.abs(l.from[2]) * 0.2);
      l.lift = Math.sin(g * Math.PI) ** 2 * D.liftH * far;
    }
  }

  /** Obrót stopy w kroku (−1..1): odbicie z palców, a przed postawieniem lekko uniesione palce. */
  #peel(i) {
    const duty = this.duty;
    const f = (this.phase + OFF[i]) % 1;
    if (f < duty) return smooth(duty * 0.7, duty, f);
    const g = (f - duty) / (1 - duty);
    return 1 - smooth(0, 0.6, g) - 0.4 * smooth(0.35, 0.75, g) * (1 - smooth(0.75, 1, g));
  }

  /** Ogon: fala biegnąca od nasady ku końcowi; dalsze człony reagują później, więc ogon wlecze się w zakręcie. */
  #tail(dt, gait, dyBody, swayX) {
    const { D, a, time } = this;
    const { yaw, bend, pts, ground } = this.tail;
    const def = a.def;
    const tl = D.tail;
    const n = yaw.length;
    const per = 6 / n;
    const live = 1 - def * 0.85;
    // kształt spoczynkowy: krzywa od nasady do końca
    spring(ground, (this.legs[2].ground[0] + this.legs[3].ground[0]) * 0.4, 9, dt);
    const by = tl.base[1] + dyBody;
    const bz = tl.base[2];
    const ex = tl.end[0];
    const ey = mix(tl.end[1], D.lift - 0.08, a.swim) + def * (0.05 - tl.end[1]) * 0.6 + ground[0];
    const ez = mix(tl.end[2], tl.end[2] * 0.8, def);
    const L = bz - ez;
    const curl = def * (this.id === 'galapagos' ? 0.1 : 0.17);
    let px = 0;
    let py = 0;
    let pz = 0;
    let ang = 0;
    for (let j = 0; j <= n; j++) {
      const t = j / n;
      const q = 1 - t;
      const w1 = 3 * q * q * t;
      const w2 = 3 * q * t * t;
      const w3 = t * t * t;
      const x = tl.base[0] * q * q * q + ex * w3;
      const y = by * q * q * q + (by - 0.03) * w1 + mix(by, ey, 0.75) * w2 + ey * w3;
      const z = bz * q * q * q + (bz - L * 0.33) * w1 + (bz - L * 0.7) * w2 + ez * w3;
      const p = pts[j];
      if (j === 0) {
        p[0] = x + swayX;
        p[1] = y;
        p[2] = z;
      } else {
        const k = j - 1;
        const grow = 0.55 + 0.45 * t;
        const wave =
          Math.sin(gait + 0.5 - k * 0.75 * per) * 0.075 * a.amp * (1 - a.swim) +
          Math.sin(this.sPhase * 1.6 - k * 0.75 * per) * 0.085 * a.swim +
          Math.sin(time * 0.8 - k * 0.5 * per) * 0.03 +
          Math.sin(time * 0.33 + 1 - k * 0.3 * per) * 0.025;
        const w = 15 - 9 * t;
        ang += spring(yaw[k], per * (wave * grow * live + a.turn * 0.05 * live + curl), w, dt);
        const lift = spring(bend[k], per * live * Math.sin(gait * 2 - k * 0.6 * per) * 0.01 * a.amp, w, dt);
        const s = Math.sin(ang);
        const c = Math.cos(ang);
        const dx = x - px;
        const dz = z - pz;
        // dodatni kąt odchyla ogon w stronę +X
        p[0] = pts[k][0] + dx * c - dz * s;
        p[1] = pts[k][1] + (y - py) + Math.max(0, lift) * L * 0.5;
        p[2] = pts[k][2] + dx * s + dz * c;
      }
      px = x;
      py = y;
      pz = z;
    }
    this.tubes.setPath(5, pts);
  }

  /** Delikatne rozjaśnienie nocą, aby żółw pozostał czytelny. */
  setGlow(v) {
    for (const m of this.glowMats) m.emissiveIntensity = v;
  }

  setShadow(v) {
    this.root.traverse((o) => {
      if (o.isMesh && o !== this.eyes) o.castShadow = v;
    });
  }
}
