// Wspólna baza map: mapa wysokości, kolizje, rozrzucanie instancji, kłody i schronienia.
import * as THREE from 'three';
import { terrainMaterial } from '../core/materials.js';
import { PlantKit } from '../models/plants.js';
import { AnimalKit } from '../models/animals.js';
import { REFLECT_LAYER } from '../core/water.js';
import { rng, clamp } from '../core/noise.js';
import { mulc } from '../core/geo.js';

const CELL = 6;
const key = (i, j) => i * 4096 + j;

export class World {
  constructor(scene, U, opts) {
    this.scene = scene;
    this.U = U;
    this.level = opts.level ?? 0;
    this.size = opts.size ?? 192;
    this.seg = opts.seg ?? 160;
    this.step = this.size / this.seg;
    this.K = new PlantKit(U);
    this.A = new AnimalKit();
    this.group = new THREE.Group();
    this.group.name = 'mapa';
    scene.add(this.group);
    this.colliders = [];
    this.grid = new Map();
    this.logs = [];
    this.clearings = [];
    this.shelters = [];
    this.batches = [];
    this.rand = rng(opts.seed ?? 1);
  }

  // ---------------------------------------------------------------- teren
  buildTerrain(heightFn, colorFn, matOpts) {
    const n = this.seg + 1;
    const H = (this.H = new Float32Array(n * n));
    const half = this.size / 2;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = heightFn(i * this.step - half, j * this.step - half);
    const hAt = (i, j) => H[clamp(j, 0, n - 1) * n + clamp(i, 0, n - 1)];
    const mat = terrainMaterial(this.U, { water: this.level, ...matOpts });
    const CH = 4;
    const cs = this.seg / CH;
    const c = [0, 0, 0];
    const s = [0, 0, 0];
    for (let cj = 0; cj < CH; cj++)
      for (let ci = 0; ci < CH; ci++) {
        const w = cs + 1;
        const pos = new Float32Array(w * w * 3);
        const nor = new Float32Array(w * w * 3);
        const col = new Float32Array(w * w * 3);
        const spl = new Float32Array(w * w * 3);
        for (let j = 0; j < w; j++)
          for (let i = 0; i < w; i++) {
            const gi = ci * cs + i;
            const gj = cj * cs + j;
            const o = (j * w + i) * 3;
            const x = gi * this.step - half;
            const z = gj * this.step - half;
            const h = hAt(gi, gj);
            const dx = (hAt(gi - 1, gj) - hAt(gi + 1, gj)) / (2 * this.step);
            const dz = (hAt(gi, gj - 1) - hAt(gi, gj + 1)) / (2 * this.step);
            const l = 1 / Math.hypot(dx, 1, dz);
            pos[o] = x;
            pos[o + 1] = h;
            pos[o + 2] = z;
            nor[o] = dx * l;
            nor[o + 1] = l;
            nor[o + 2] = dz * l;
            colorFn(x, z, h, Math.hypot(dx, dz), c, s);
            col.set(c, o);
            spl.set(s, o);
          }
        const idx = [];
        for (let j = 0; j < cs; j++)
          for (let i = 0; i < cs; i++) {
            const a = j * w + i;
            idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
          }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.setAttribute('splat', new THREE.BufferAttribute(spl, 3));
        g.setIndex(idx);
        const m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        m.name = 'teren';
        m.layers.enable(REFLECT_LAYER);
        this.group.add(m);
      }
    // tekstura głębokości dla wody
    const d = new Uint16Array(n * n);
    for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(H[i]);
    this.heightTex = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.HalfFloatType);
    this.heightTex.magFilter = this.heightTex.minFilter = THREE.LinearFilter;
    this.heightTex.needsUpdate = true;
  }

  height(x, z) {
    const n = this.seg + 1;
    const half = this.size / 2;
    const fx = clamp((x + half) / this.step, 0, this.seg - 0.0001);
    const fz = clamp((z + half) / this.step, 0, this.seg - 0.0001);
    const i = fx | 0;
    const j = fz | 0;
    const u = fx - i;
    const v = fz - j;
    const H = this.H;
    const a = H[j * n + i];
    const b = H[j * n + i + 1];
    const c = H[(j + 1) * n + i];
    const d = H[(j + 1) * n + i + 1];
    // zgodnie z podziałem na trójkąty (przekątna b–c)
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  slope(x, z, e = 0.7) {
    return Math.hypot(this.height(x + e, z) - this.height(x - e, z), this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
  }

  // ---------------------------------------------------------------- kolizje
  addCollider(x, z, r, top = 99, bottom = -99) {
    const c = { x, z, r, top, bottom };
    this.colliders.push(c);
    const i0 = Math.floor((x - r) / CELL);
    const i1 = Math.floor((x + r) / CELL);
    const j0 = Math.floor((z - r) / CELL);
    const j1 = Math.floor((z + r) / CELL);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = key(i + 500, j + 500);
        if (!this.grid.has(k)) this.grid.set(k, []);
        this.grid.get(k).push(c);
      }
    return c;
  }

  near(x, z) {
    return this.grid.get(key(Math.floor(x / CELL) + 500, Math.floor(z / CELL) + 500)) ?? [];
  }

  /** Wypycha okrąg (p.x, p.z, r) z przeszkód; zwraca true przy kontakcie. Sprawdza sąsiednie komórki. */
  resolve(p, r, y, h) {
    let hit = false;
    for (let it = 0; it < 2; it++) {
      const ci = Math.floor(p.x / CELL) + 500;
      const cj = Math.floor(p.z / CELL) + 500;
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const list = this.grid.get(key(ci + i, cj + j));
          if (!list) continue;
          for (const c of list) {
            if (y > c.top || y + h < c.bottom) continue;
            const dx = p.x - c.x;
            const dz = p.z - c.z;
            const R = r + c.r;
            const d2 = dx * dx + dz * dz;
            if (d2 < R * R) {
              const d = Math.sqrt(d2) || 0.001;
              p.x = c.x + (dx / d) * R;
              p.z = c.z + (dz / d) * R;
              hit = true;
            }
          }
        }
    }
    return hit;
  }

  addLog(a, b, r) {
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    this.logs.push({ a, b, r, dx, dz, l2: dx * dx + dz * dz });
  }

  /** Wierzch kłody w (x,z) lub null. */
  logTop(l, x, z) {
    const t = ((x - l.a[0]) * l.dx + (z - l.a[2]) * l.dz) / l.l2;
    if (t < 0 || t > 1) return null;
    const px = l.a[0] + l.dx * t - x;
    const pz = l.a[2] + l.dz * t - z;
    const d2 = px * px + pz * pz;
    const r = l.r * 0.98;
    if (d2 > r * r) return null;
    const ax = l.a[1] + (l.b[1] - l.a[1]) * t;
    return { top: ax + Math.sqrt(r * r - d2), axis: ax };
  }

  /** Podłoże pod żółwiem: teren albo kłoda, na którą da się wejść z wysokości y. */
  support(x, z, y, climb) {
    let h = this.height(x, z);
    let log = false;
    for (const l of this.logs) {
      const t = this.logTop(l, x, z);
      if (t && t.top > h && t.top - y <= climb) {
        h = t.top;
        log = true;
      }
    }
    this.onLog = log;
    return h;
  }

  /** Czy kłoda blokuje przejście (za wysoka do wejścia, za nisko, by przejść pod nią). */
  logBlocks(x, z, y, h, climb) {
    for (const l of this.logs) {
      const t = this.logTop(l, x, z);
      if (t && t.top - y > climb && t.axis - l.r < y + h) return true;
    }
    return false;
  }

  /** Test punktu dla kamery: true = w środku przeszkody. */
  solidAt(x, y, z, m) {
    if (y < this.height(x, z) + m) return true;
    for (const c of this.near(x, z)) {
      if (y < c.top + m && y > c.bottom - m) {
        const dx = x - c.x;
        const dz = z - c.z;
        const R = c.r + m;
        if (dx * dx + dz * dz < R * R) return true;
      }
    }
    for (const l of this.logs) {
      const t = clamp(((x - l.a[0]) * l.dx + (z - l.a[2]) * l.dz) / l.l2, 0, 1);
      const dx = l.a[0] + l.dx * t - x;
      const dy = l.a[1] + (l.b[1] - l.a[1]) * t - y;
      const dz = l.a[2] + l.dz * t - z;
      const R = l.r + m;
      if (dx * dx + dy * dy + dz * dz < R * R) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- rozmieszczanie
  clear(x, z, r) {
    this.clearings.push({ x, z, r });
  }

  isClear(x, z, pad = 0) {
    for (const c of this.clearings) if ((x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2) return false;
    return true;
  }

  place(n, { area, ok = () => true, min = 0, pad = 0, clear = true, avoid = 0, tries = 14, seed }) {
    const r = seed ? rng(seed) : this.rand;
    const [x0, z0, x1, z1] = area ?? [-60, -60, 60, 60];
    const out = [];
    const cell = Math.max(min, 0.5);
    const g = new Map();
    for (let i = 0; i < n * tries && out.length < n; i++) {
      const x = r.range(x0, x1);
      const z = r.range(z0, z1);
      if (clear && !this.isClear(x, z, pad)) continue;
      const y = this.height(x, z);
      if (!ok(x, z, y, r)) continue;
      if (avoid && this.near(x, z).some((c) => (c.x - x) ** 2 + (c.z - z) ** 2 < (c.r + avoid) ** 2)) continue;
      if (min) {
        const ci = Math.floor(x / cell) + 500;
        const cj = Math.floor(z / cell) + 500;
        let bad = false;
        for (let a = -1; a <= 1 && !bad; a++)
          for (let b = -1; b <= 1 && !bad; b++) for (const p of g.get(key(ci + a, cj + b)) ?? []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < min * min) bad = true;
        if (bad) continue;
        const k = key(ci, cj);
        if (!g.has(k)) g.set(k, []);
        g.get(k).push({ x, z });
      }
      out.push({ x, y, z, ry: r() * 6.283, s: 1 });
    }
    return out;
  }

  /**
   * Osadza kamienie w gruncie: pochyla je wraz ze zboczem i wkopuje tak, by żadna krawędź nie wisiała.
   * p.s – promień, p.k – opcjonalna skala [x,y,z].
   */
  settle(list, sink = 0.2) {
    for (const p of list) {
      const R = p.s * 0.75;
      const gx = (this.height(p.x + R, p.z) - this.height(p.x - R, p.z)) / (2 * R);
      const gz = (this.height(p.x, p.z + R) - this.height(p.x, p.z - R)) / (2 * R);
      const l = Math.hypot(gx, 1, gz);
      const up = (p.up = [-gx / l, 1 / l, -gz / l]);
      // największe zagłębienie terenu pod płaszczyzną podstawy
      let gap = 0;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const dx = Math.cos(a) * R;
        const dz = Math.sin(a) * R;
        gap = Math.max(gap, p.y + gx * dx + gz * dz - this.height(p.x + dx, p.z + dz));
      }
      const d = sink * p.s + Math.min(gap, p.s * 0.45);
      p.x -= up[0] * d;
      p.y -= up[1] * d;
      p.z -= up[2] * d;
    }
    return list;
  }

  /** Instancje podzielone na kafle (odrzucanie poza kadrem i w oddali). */
  scatter(parts, list, { chunk = 32, far = 400, cast = false, receive = true, reflect = false, castFar = 24, tint = 0.12 } = {}) {
    if (!list.length) return;
    const chunks = new Map();
    for (const p of list) {
      const k = `${Math.floor(p.x / chunk)},${Math.floor(p.z / chunk)}`;
      if (!chunks.has(k)) chunks.set(k, []);
      chunks.get(k).push(p);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const tilt = new THREE.Quaternion();
    const Y = new THREE.Vector3(0, 1, 0);
    const e = new THREE.Euler();
    const v = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    for (const arr of chunks.values()) {
      for (const part of parts) {
        const im = new THREE.InstancedMesh(part.geo, part.mat, arr.length);
        arr.forEach((p, i) => {
          q.setFromEuler(e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ'));
          if (p.up) q.premultiply(tilt.setFromUnitVectors(Y, v.set(...p.up)));
          const k = p.k ?? p.s ?? 1;
          m.compose(v.set(p.x, p.y, p.z), q, Array.isArray(k) ? s.set(...k) : s.set(k, k, k));
          im.setMatrixAt(i, m);
          const t = 1 + (this.rand() - 0.5) * 2 * tint;
          const w = p.tint ?? [1, 1, 1];
          im.setColorAt(i, c.setRGB(...mulc(w, t)));
        });
        im.computeBoundingSphere();
        im.receiveShadow = receive && !part.crown;
        im.castShadow = cast && !part.noShadow;
        if (reflect && !part.noReflect) im.layers.enable(REFLECT_LAYER);
        this.group.add(im);
        const b = im.boundingSphere;
        this.batches.push({ im, x: b.center.x, z: b.center.z, r: b.radius, far, cast: im.castShadow, castFar });
      }
    }
  }

  mesh(geo, mat, { cast = true, receive = true, reflect = false, p } = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = cast;
    m.receiveShadow = receive;
    if (p) m.position.set(...p);
    if (reflect) m.layers.enable(REFLECT_LAYER);
    this.group.add(m);
    return m;
  }

  /** Odrzuca odległe kafle oraz ogranicza rzucanie cieni do okolicy gracza. */
  cull(cam, focus, veg) {
    for (const b of this.batches) {
      const d = Math.hypot(b.x - cam.x, b.z - cam.z) - b.r;
      b.im.visible = d < b.far * veg;
      if (b.cast) b.im.castShadow = Math.hypot(b.x - focus.x, b.z - focus.z) - b.r < b.castFar;
    }
  }

  dispose() {
    this.heightTex?.dispose();
    for (const m of [...this.K.m.values(), ...Object.values(this.A)]) {
      m?.map?.dispose?.();
      m?.dispose?.();
    }
    this.batches.length = 0;
    this.grid.clear();
  }
}
