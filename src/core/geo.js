// Narzędzia do budowy geometrii: bryły z przekrojów (loft), malowanie wierzchołków, scalanie.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { noise3, rng } from './noise.js';

const _c = new THREE.Color();
const colorCache = new Map();
/** Kolor sRGB (hex) -> tablica liniowa [r,g,b]. */
export function lin(hex) {
  let v = colorCache.get(hex);
  if (!v) {
    _c.set(hex);
    v = [_c.r, _c.g, _c.b];
    colorCache.set(hex, v);
  }
  return v;
}
export const mixc = (a, b, t) => {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
export const mulc = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/**
 * Bryła rozpięta na przekrojach.
 * Przekrój: { p:[x,y,z], rx, ry, rt?, rb?, e? } – rt/rb osobny promień w górę/dół, e – wykładnik superelipsy.
 * opts: radial, sub (podział między przekrojami), up, color(x,y,z,u,v,ny), mod(u,ang) mnożnik promienia, uv:[u,v]
 */
export function loft(sections, opts = {}) {
  const { radial = 10, sub = 3, up = [0, 1, 0], color, mod, uv = [1, 1], cap = true } = opts;
  const pts = sections.map((s) => V(...s.p));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const n = sections.length;
  const rows = (n - 1) * sub + 1;
  const pos = [];
  const uvs = [];
  const col = [];
  const idx = [];
  const T = V();
  const R = V();
  const U = V();
  const P = V();
  const upV = V(...up);
  const get = (s, k) => (k === 'rt' || k === 'rb' ? (s[k] ?? s.ry ?? s.rx) : k === 'e' ? (s.e ?? 1) : s[k]);
  const cr = (k, i, t) => {
    const a = get(sections[Math.max(0, i - 1)], k);
    const b = get(sections[i], k);
    const c = get(sections[Math.min(n - 1, i + 1)], k);
    const d = get(sections[Math.min(n - 1, i + 2)], k);
    const v = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    return Math.max(Math.min(b, c) * 0.92, Math.min(Math.max(b, c) * 1.04, v));
  };
  const ring = [];
  for (let r = 0; r < rows; r++) {
    const f = r / (rows - 1);
    const i = Math.min(n - 2, Math.floor(r / sub));
    const t = (r - i * sub) / sub;
    const cu = (i + t) / (n - 1);
    curve.getPoint(cu, P);
    curve.getTangent(cu, T);
    R.crossVectors(upV, T);
    if (R.lengthSq() < 1e-6) R.set(1, 0, 0);
    R.normalize();
    U.crossVectors(T, R).normalize();
    const rx = cr('rx', i, t);
    const rt = cr('rt', i, t);
    const rb = cr('rb', i, t);
    const e = cr('e', i, t);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      let cx = Math.cos(a);
      let cy = Math.sin(a);
      if (e !== 1) {
        cx = Math.sign(cx) * Math.pow(Math.abs(cx), e);
        cy = Math.sign(cy) * Math.pow(Math.abs(cy), e);
      }
      const m = mod ? mod(f, a) : 1;
      const lx = cx * rx * m;
      const ly = cy * (cy > 0 ? rt : rb) * m;
      const x = P.x + R.x * lx + U.x * ly;
      const y = P.y + R.y * lx + U.y * ly;
      const z = P.z + R.z * lx + U.z * ly;
      pos.push(x, y, z);
      uvs.push((j / radial) * uv[0], f * uv[1]);
      if (color) col.push(...color(x, y, z, f, a, cy));
      ring.push(0);
    }
  }
  const w = radial + 1;
  for (let r = 0; r < rows - 1; r++)
    for (let j = 0; j < radial; j++) {
      const a = r * w + j;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  if (cap) {
    for (const [r, flip] of [[0, 1], [rows - 1, 0]]) {
      const base = pos.length / 3;
      const p = r ? pts[n - 1] : pts[0];
      pos.push(p.x, p.y, p.z);
      uvs.push(0.5, r ? uv[1] : 0);
      if (color) col.push(...color(p.x, p.y, p.z, r ? 1 : 0, 0, 0));
      for (let j = 0; j < radial; j++) {
        const a = r * w + j;
        if (flip) idx.push(base, a + 1, a);
        else idx.push(base, a, a + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // zszycie normalnych na szwie
  const N = g.attributes.normal;
  for (let r = 0; r < rows; r++) {
    const a = r * w;
    const b = a + radial;
    const x = N.getX(a) + N.getX(b);
    const y = N.getY(a) + N.getY(b);
    const z = N.getZ(a) + N.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    N.setXYZ(a, x / l, y / l, z / l);
    N.setXYZ(b, x / l, y / l, z / l);
  }
  return g;
}

/** Prosty walec/stożek od a do b. */
export function rod(a, b, r0, r1, opts = {}) {
  return loft(
    [
      { p: a, rx: r0, ry: r0 },
      { p: b, rx: r1, ry: r1 },
    ],
    { radial: 6, sub: 1, up: Math.abs(b[1] - a[1]) > Math.hypot(b[0] - a[0], b[2] - a[2]) ? [0, 0, 1] : [0, 1, 0], cap: false, ...opts },
  );
}

/** Nadaje kolor wierzchołkom: stały hex/tablica albo funkcja (x,y,z,nx,ny,nz)->[r,g,b]. */
export function paint(g, c) {
  if (typeof c === 'string') c = lin(c);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = typeof c === 'function' ? c(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)) : c;
    out[i * 3] = v[0];
    out[i * 3 + 1] = v[1];
    out[i * 3 + 2] = v[2];
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
  return g;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
/** Przesunięcie / obrót / skala geometrii w miejscu. */
export function xf(g, { p = [0, 0, 0], r = [0, 0, 0], s = 1 } = {}) {
  const sc = Array.isArray(s) ? V(...s) : V(s, s, s);
  _m.compose(V(...p), _q.setFromEuler(_e.set(r[0], r[1], r[2], 'YXZ')), sc);
  g.applyMatrix4(_m);
  return g;
}

export function ball(r, seg = 10, opts = {}) {
  const g = new THREE.SphereGeometry(1, seg, Math.max(4, (seg * 0.7) | 0));
  return xf(g, { s: r, ...opts });
}

export function merge(list) {
  const arr = list.flat(9).filter(Boolean).map((g) => {
    if (!g.index) g = mergeVertices(g);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'sway'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.color) paint(g, [1, 1, 1]);
    return g;
  });
  const hasSway = arr.some((g) => g.attributes.sway);
  if (hasSway) for (const g of arr) if (!g.attributes.sway) setSway(g, 0);
  const out = mergeGeometries(arr, false);
  for (const g of arr) g.dispose();
  return out;
}

/** Atrybut siły kołysania na wietrze: liczba albo funkcja (x,y,z). */
export function setSway(g, f) {
  const p = g.attributes.position;
  const a = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) a[i] = typeof f === 'function' ? f(p.getX(i), p.getY(i), p.getZ(i)) : f;
  g.setAttribute('sway', new THREE.BufferAttribute(a, 1));
  return g;
}

/** Zakrzywiona wstęga (źdźbło): zwęża się ku końcowi. Normalna skierowana w górę dla miękkiego światła. */
export function blade({ base = [0, 0, 0], h = 1, w = 0.05, a = 0, lean = 0.3, seg = 3, c0, c1, up = 0.75, tip = 0.08 }) {
  const pos = [];
  const nor = [];
  const uv = [];
  const col = [];
  const idx = [];
  const dx = Math.cos(a);
  const dz = Math.sin(a);
  const nx = -dz;
  const nz = dx;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const off = lean * h * t * t;
    const y = base[1] + h * (t - 0.32 * lean * t * t);
    const ww = w * (1 - Math.pow(t, 1.6) * (1 - tip)) * 0.5;
    const cx = base[0] + dx * off;
    const cz = base[2] + dz * off;
    const c = mixc(c0, c1, t);
    for (const s of [-1, 1]) {
      pos.push(cx + nx * ww * s, y, cz + nz * ww * s);
      const k = 1 - up;
      const n = V(dx * k + nx * s * 0.25, up, dz * k + nz * s * 0.25).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push(s * 0.5 + 0.5, t);
      col.push(...c);
    }
    if (i < seg) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Karta z teksturą liści. center – środek korony do wyliczenia miękkich normalnych. */
export function card({ p, w, h, rot = [0, 0, 0], center = [0, 0, 0], tint = [1, 1, 1], pivot = 0.5, uv = null, upBias = 0.35 }) {
  const g = new THREE.PlaneGeometry(w, h);
  g.translate(0, h * (0.5 - pivot), 0);
  xf(g, { p, r: rot });
  const P = g.attributes.position;
  const N = g.attributes.normal;
  for (let i = 0; i < P.count; i++) {
    const n = V(P.getX(i) - center[0], P.getY(i) - center[1], P.getZ(i) - center[2]).normalize();
    n.y = n.y * 0.5 + 0.42 + upBias * 0.4;
    n.normalize();
    N.setXYZ(i, n.x, n.y, n.z);
  }
  if (uv) {
    const u = g.attributes.uv;
    for (let i = 0; i < u.count; i++) u.setXY(i, uv[0] + u.getX(i) * (uv[2] - uv[0]), uv[1] + u.getY(i) * (uv[3] - uv[1]));
  }
  return paint(g, tint);
}

/** Kamień: ikosaedr przemieszczony szumem. */
export function rockGeo({ seed = 1, detail = 3, squash = 0.7, rough = 0.42, color }) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const a = noise3(x * 1.1 + seed * 7.1, y * 1.1, z * 1.1 + seed);
    const b = noise3(x * 2.7 + seed * 3.3, y * 2.7, z * 2.7);
    // spłaszczone ściany bazaltu
    const c = Math.abs(noise3(x * 4.6 + seed, y * 4.6, z * 4.6 + seed * 2.1));
    const k = 1 + a * rough + b * rough * 0.45 - c * rough * 0.4;
    const f = 0.87;
    x = Math.sign(x) * Math.min(Math.abs(x), f) * k;
    z = Math.sign(z) * Math.min(Math.abs(z), f) * k;
    y = Math.max(-0.45, Math.min(y, 0.88)) * k * squash;
    p.setXYZ(i, x, y, z);
    uv[i * 2] = x * 0.62 + z * 0.3 + y * 0.35;
    uv[i * 2 + 1] = z * 0.62 - x * 0.3 + y * 0.95;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const top = lin(color?.top ?? '#8a837e');
  const bot = lin(color?.bot ?? '#544d49');
  const rust = lin(color?.rust ?? '#8d6349');
  paint(g, (x, y, z, nx, ny) => {
    const n = noise3(x * 2 + seed, y * 2, z * 2);
    return mixc(mixc(bot, top, 0.35 + ny * 0.5 + n * 0.3), rust, n > 0.24 ? (n - 0.24) * 1.4 : 0);
  });
  return g;
}

/**
 * Głaz: bryła ścięta losowymi płaszczyznami, o zaokrąglonych krawędziach i szorstkiej powierzchni.
 * Mieści się w promieniu 1, wierzch na środku jest na wysokości 0.62, spód głęboko pod środkiem (do wkopania).
 */
export function boulderGeo({ seed = 1, detail = 4, planes = 13, round = 9, long = 0.8, rough = 0.1, color }) {
  const r = rng(seed * 7919);
  const cuts = [];
  for (let i = 0; i < planes; i++) {
    const y = 1 - (2 * (i + r())) / planes;
    const a = i * 2.39996 + r() * 1.1;
    const q = Math.sqrt(Math.max(0, 1 - y * y));
    cuts.push([Math.cos(a) * q, y, Math.sin(a) * q, r.range(0.66, 1)]);
  }
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position;
  let top = 0;
  let bot = 0;
  let rad = 0;
  for (let i = 0; i < p.count; i++) {
    const d = [p.getX(i), p.getY(i), p.getZ(i)];
    let s = 0;
    for (const c of cuts) s += Math.pow(Math.max(0, (d[0] * c[0] + d[1] * c[1] + d[2] * c[2]) / c[3]), round);
    const n = noise3(d[0] * 2.3 + seed, d[1] * 2.3, d[2] * 2.3) + 0.5 * noise3(d[0] * 5.5, d[1] * 5.5 + seed, d[2] * 5.5) + 0.22 * noise3(d[0] * 12, d[1] * 12, d[2] * 12 + seed);
    const k = Math.pow(s, -1 / round) * (1 + n * rough);
    p.setXYZ(i, d[0] * k, d[1] * k, d[2] * k * long);
    if (d[1] > 0.96) top = Math.max(top, d[1] * k);
    bot = Math.min(bot, d[1] * k);
    rad = Math.max(rad, Math.hypot(d[0] * k, d[2] * k * long));
  }
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setXYZ(i, p.getX(i) / rad, y > 0 ? (y / top) * 0.62 : (y / -bot) * 0.6, p.getZ(i) / rad);
    uv[i * 2] = p.getX(i);
    uv[i * 2 + 1] = p.getZ(i);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const cT = lin(color?.top ?? '#8a837e');
  const cB = lin(color?.bot ?? '#544d49');
  const rust = lin(color?.rust ?? '#8d6349');
  const soil = lin(color?.soil ?? '#6b5140');
  return paint(g, (x, y, z, nx, ny) => {
    const n = noise3(x * 2 + seed, y * 2, z * 2);
    const c = mixc(mixc(cB, cT, 0.35 + ny * 0.45 + n * 0.4), rust, n > 0.2 ? (n - 0.2) * 1.5 : 0);
    return mixc(c, soil, 0.75 * Math.min(1, Math.max(0, (0.12 + n * 0.15 - y) / 0.3))); // przyprószony ziemią przy gruncie
  });
}

/** Zwalnia geometrie, materiały i tekstury całego poddrzewa. */
export function disposeTree(root) {
  const seen = new Set();
  const free = (o) => {
    if (o && typeof o.dispose === 'function' && !seen.has(o)) {
      seen.add(o);
      o.dispose();
    }
  };
  root.traverse((o) => {
    free(o.geometry);
    for (const m of [].concat(o.material ?? [], o.customDepthMaterial ?? [])) {
      for (const k of Object.keys(m)) if (m[k]?.isTexture) free(m[k]);
      for (const u of Object.values(m.uniforms ?? {})) if (u.value?.isTexture) free(u.value);
      for (const u of Object.values(m.userData?.uniforms ?? {})) if (u.value?.isTexture) free(u.value);
      free(m);
    }
    if (o.isInstancedMesh) o.dispose();
    if (o.isLight) o.dispose?.();
  });
  root.clear();
}
