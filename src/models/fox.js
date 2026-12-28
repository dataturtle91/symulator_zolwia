// Lis rudy: gęste przekroje, łapy z dwoma stawami i warstwowa sierść. Przód modelu: +Z.
import * as THREE from 'three';
import { loft, ball, rod, merge, paint, lin as C, mixc, mulc } from '../core/geo.js';
import { part, eye } from './animals.js';
import * as T from '../core/textures.js';
import { noise3, smooth, clamp, rng } from '../core/noise.js';

const SHELLS = 8;

/** Sierść: kolejne powłoki geometrii, w których losowa tekstura zostawia coraz mniej włosów. */
function furMaterial() {
  const cnv = T.cachedCanvas('siersc', () => {
    const r = rng(71);
    return T.pixels(128, 128, (x, y, o) => {
      o[0] = o[1] = o[2] = r() * 255;
    });
  });
  const m = new THREE.MeshLambertMaterial({ map: T.toTexture(cnv, { srgb: false }), vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shell; varying float vShell;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShell = shell;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShell;').replace(
      '#include <map_fragment>',
      `float hair = texture2D(map, vMapUv).r;
      if (vShell > .01 && hair < .22 + vShell * .5) discard;
      diffuseColor.rgb *= mix(.62, 1.16, vShell) * (.82 + hair * .36);`,
    );
  };
  m.customProgramCacheKey = () => 'siersc';
  return m;
}

/** Powiela geometrię w powłokach; len(x,y,z) to długość włosa. Włos kładzie się do tyłu i w dół. */
function furry(g, len, n = SHELLS) {
  const src = g.attributes;
  const N = src.position.count;
  const mk = (k) => new Float32Array(N * n * k);
  const [pos, nor, uv, col, sh] = [mk(3), mk(3), mk(2), mk(3), mk(1)];
  const idx = [];
  const from = g.index.array;
  for (let s = 0; s < n; s++) {
    const t = s / (n - 1);
    nor.set(src.normal.array, s * N * 3);
    uv.set(src.uv.array, s * N * 2);
    col.set(src.color.array, s * N * 3);
    for (let i = 0; i < N; i++) {
      const x = src.position.getX(i);
      const y = src.position.getY(i);
      const z = src.position.getZ(i);
      const L = len(x, y, z) * t;
      const o = (s * N + i) * 3;
      pos[o] = x + src.normal.getX(i) * L * 0.8;
      pos[o + 1] = y + src.normal.getY(i) * L * 0.8 - L * t * 0.25;
      pos[o + 2] = z + src.normal.getZ(i) * L * 0.8 - L * t * 0.75;
      sh[s * N + i] = t;
    }
    for (const q of from) idx.push(q + s * N);
  }
  const out = new THREE.BufferGeometry();
  const add = (k, a, c) => out.setAttribute(k, new THREE.BufferAttribute(a, c));
  add('position', pos, 3);
  add('normal', nor, 3);
  add('uv', uv, 2);
  add('color', col, 3);
  add('shell', sh, 1);
  out.setIndex(idx);
  g.dispose();
  return out;
}

/** Małżowina: zwężający się, otwarty do przodu rożek. */
function ear(s, r, h, color) {
  const pos = [];
  const uv = [];
  const idx = [];
  const A = 10;
  const B = 7;
  for (let j = 0; j <= B; j++)
    for (let i = 0; i <= A; i++) {
      const t = j / B;
      const a = (i / A - 0.5) * 4.1;
      const q = r * Math.pow(1 - t, 0.72) * (1 + 0.25 * Math.sin(t * Math.PI));
      pos.push(Math.sin(a) * q + s * t * t * 0.012, h * t, -Math.cos(a) * q * 0.62 - t * t * 0.02);
      uv.push(i / A, t);
      if (i < A && j < B) {
        const k = j * (A + 1) + i;
        idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return paint(g, color);
}

export function fox(kit) {
  kit.fur ??= furMaterial();
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const H = 0.86;
  const nz = (x, y, z, f) => noise3(x * f, y * f, z * f);
  const DARK = C('#6b3a20');
  const RUST = C('#9c552d');
  const GOLD = C('#b98352');
  const CREAM = C('#e8dccb');
  const BLACK = C('#1a1311');
  const coat = (x, y, z) => mixc(mixc(RUST, GOLD, 0.35 + nz(x, y, z, 5) * 0.7), DARK, clamp(nz(x + 4, y, z, 17) * 0.5));
  const R = { radial: 26, sub: 6 };
  const skin = (parent, g, len, pos, n) => {
    const p = part(parent, furry(g, len, n), kit.fur, pos, false);
    p.children[0].receiveShadow = true;
    return p;
  };
  // cień rzuca prosta bryła, bez kosztownych powłok
  const shade = (parent, g) => {
    const m = new THREE.Mesh(g, kit.mat);
    m.castShadow = true;
    m.scale.setScalar(0.97);
    parent.add(m);
  };

  const trunk = (o) =>
    loft(
      [
        { p: [0, H + 0.03, -0.8], rx: 0.05, ry: 0.06 },
        { p: [0, H + 0.02, -0.71], rx: 0.12, rt: 0.13, rb: 0.14 },
        { p: [0, H + 0.02, -0.52], rx: 0.155, rt: 0.17, rb: 0.19 },
        { p: [0, H + 0.03, -0.22], rx: 0.135, rt: 0.16, rb: 0.14 },
        { p: [0, H + 0.02, 0.08], rx: 0.15, rt: 0.16, rb: 0.19 },
        { p: [0, H + 0.02, 0.36], rx: 0.16, rt: 0.18, rb: 0.24 },
        { p: [0, H + 0.07, 0.58], rx: 0.135, rt: 0.16, rb: 0.2 },
        { p: [0, H + 0.18, 0.76], rx: 0.11, rt: 0.12, rb: 0.14 },
        { p: [0, H + 0.27, 0.9], rx: 0.09, rt: 0.09, rb: 0.09 },
      ],
      o,
    );
  const bodyC = (x, y, z, u, a, cy) => {
    const c = mixc(coat(x, y, z), DARK, smooth(0.75, 1, cy) * 0.45);
    return mixc(c, CREAM, smooth(-0.55 + smooth(0.3, 0.8, z) * 0.35, -0.9 + smooth(0.3, 0.8, z) * 0.35, cy + nz(x, y, z, 9) * 0.2));
  };
  skin(body, trunk({ ...R, uv: [2, 1.1], color: bodyC }), (x, y, z) => 0.045 + 0.035 * smooth(0.25, 0.6, z) + 0.02 * smooth(-0.5, -0.75, z));
  shade(body, trunk({ radial: 10, sub: 2, color: () => RUST }));

  // głowa: klin z policzkami, wąska kufa, duże uszy
  const hp = [0, H + 0.31, 0.93];
  const head = new THREE.Group();
  head.position.set(...hp);
  body.add(head);
  const headC = (x, y, z, u, a, cy) => {
    const white = smooth(0.12, -0.18, cy + nz(x, y, z, 16) * 0.2 - smooth(0.18, 0.3, z) * 0.12) * smooth(-0.1, 0.04, z);
    const tear = smooth(0.03, 0, Math.abs(cy - 0.15)) * smooth(0.14, 0.2, z) * smooth(0.36, 0.28, z);
    return mixc(mixc(coat(x, y, z), CREAM, white), BLACK, tear * 0.55);
  };
  skin(
    head,
    loft(
      [
        { p: [0, -0.01, -0.15], rx: 0.085, ry: 0.085 },
        { p: [0, 0.015, -0.05], rx: 0.125, rt: 0.11, rb: 0.105 },
        { p: [0, 0.012, 0.05], rx: 0.132, rt: 0.1, rb: 0.098 },
        { p: [0, -0.002, 0.14], rx: 0.092, rt: 0.078, rb: 0.072 },
        { p: [0, -0.026, 0.23], rx: 0.052, rt: 0.046, rb: 0.046 },
        { p: [0, -0.038, 0.34], rx: 0.036, rt: 0.03, rb: 0.034 },
        { p: [0, -0.042, 0.42], rx: 0.024, rt: 0.022, rb: 0.022 },
      ],
      { ...R, uv: [2, 0.8], color: headC },
    ),
    (x, y, z) => (z > 0.1 ? 0.012 - 0.006 * smooth(0.1, 0.3, z) : 0.014 + 0.042 * smooth(0.02, 0.12, Math.abs(x)) * smooth(0.05, -0.08, y)),
  );
  const detail = [paint(ball([0.021, 0.018, 0.019], 12, { p: [0, -0.033, 0.436] }), '#0d0a0a')];
  for (const s of [-1, 1]) {
    detail.push(paint(ball([0.012, 0.021, 0.03], 10, { p: [s * 0.083, 0.04, 0.128], r: [0.3, s * 0.55, 0] }), '#15100e'));
    detail.push(...eye(s * 0.087, 0.041, 0.132, 0.0155, '#b8781f'));
    for (let i = 0; i < 4; i++) detail.push(rod([s * 0.03, -0.045 - i * 0.004, 0.34 - i * 0.014], [s * 0.15, -0.05 - i * 0.022, 0.27 - i * 0.02], 0.0014, 0.0005, { radial: 3, color: () => BLACK }));
  }
  part(head, merge(detail), kit.mat, undefined, false);
  const ears = [-1, 1].map((s) => {
    const g = merge([
      ear(s, 0.068, 0.21, (x, y) => mixc(coat(x, y, 0), BLACK, smooth(0.03, 0.09, y))),
      ear(s, 0.06, 0.185, (x, y) => mulc(CREAM, 0.6 + y * 1.6)).translate(0, 0.004, 0.007),
    ]);
    const e = part(head, g, kit.wing, [s * 0.078, 0.07, -0.02]);
    e.rotation.set(-0.12, s * 0.4, -s * 0.24, 'YXZ');
    return e;
  });

  // łapy: człon górny i dolny
  const L = 0.8;
  const legC = (k) => (x, y, z) => mixc(coat(x, y + k, z), BLACK, smooth(k ? 0.1 : -0.16, k ? -0.04 : -0.36, y));
  const seg = (secs, k) => loft(secs, { radial: 14, sub: 5, up: [0, 0, 1], uv: [1, 0.4], color: legC(k) });
  const paw = (y, z) =>
    merge([
      paint(ball([0.036, 0.026, 0.05], 10, { p: [0, y + 0.024, z + 0.012] }), '#1a1311'),
      ...[-1, 0, 1].map((i) => paint(ball([0.0135, 0.018, 0.026], 7, { p: [i * 0.021, y + 0.018, z + 0.052 - Math.abs(i) * 0.008] }), '#221916')),
    ]);
  const kinds = {
    front: {
      up: () => seg([{ p: [0, 0.1, 0], rx: 0.05, ry: 0.1 }, { p: [0, -0.06, -0.01], rx: 0.062, ry: 0.085 }, { p: [0, -0.22, -0.02], rx: 0.044, ry: 0.052 }, { p: [0, -0.4, 0], rx: 0.03, ry: 0.034 }], 0),
      lo: () => seg([{ p: [0, 0.02, 0], rx: 0.03, ry: 0.034 }, { p: [0, -0.16, 0], rx: 0.024, ry: 0.027 }, { p: [0, -0.33, 0], rx: 0.025, ry: 0.027 }, { p: [0, -0.385, 0.012], rx: 0.03, ry: 0.034 }], 1),
      knee: -0.4, paw: [-0.4, 0.012],
    },
    hind: {
      up: () => seg([{ p: [0, 0.12, -0.02], rx: 0.06, ry: 0.13 }, { p: [0, -0.05, 0.01], rx: 0.075, ry: 0.135 }, { p: [0, -0.2, 0.05], rx: 0.055, ry: 0.085 }, { p: [0, -0.34, 0.02], rx: 0.034, ry: 0.044 }], 0),
      lo: () => seg([{ p: [0, 0.03, 0.02], rx: 0.036, ry: 0.046 }, { p: [0, -0.1, -0.05], rx: 0.026, ry: 0.034 }, { p: [0, -0.19, -0.1], rx: 0.024, ry: 0.03 }, { p: [0, -0.33, -0.075], rx: 0.022, ry: 0.024 }, { p: [0, -0.44, -0.055], rx: 0.028, ry: 0.032 }], 1),
      knee: -0.34, paw: [-0.46, -0.05],
    },
  };
  const legs = [['front', 1, 0.4], ['front', -1, 0.4], ['hind', 1, -0.52], ['hind', -1, -0.52]].map(([k, s, z]) => {
    const d = kinds[k];
    d.gu ??= furry(d.up(), (x, y) => 0.022 * smooth(-0.4, 0, y) + 0.005, 6);
    d.gl ??= furry(d.lo(), () => 0.006, 3);
    d.gp ??= paw(...d.paw);
    const a = part(body, d.gu, kit.fur, [s * (k === 'front' ? 0.088 : 0.092), L, z]);
    const b = part(a, d.gl, kit.fur, [0, d.knee, 0]);
    const m = new THREE.Mesh(d.gp, kit.mat);
    m.castShadow = true;
    b.add(m);
    return { a, b, front: k === 'front' };
  });

  // puszysta kita w trzech członach
  const tail = [];
  let par = body;
  [
    [[0.05, 0.05], [-0.15, 0.062], [-0.31, 0.082]],
    [[0.05, 0.078], [-0.16, 0.094], [-0.32, 0.094]],
    [[0.05, 0.092], [-0.16, 0.08], [-0.33, 0.046], [-0.42, 0.008]],
  ].forEach((secs, i) => {
    const color = (x, y, z) => (i === 2 ? mixc(mixc(coat(x, y, z), BLACK, 0.4), CREAM, smooth(-0.1, -0.2, z + nz(x, y, z, 14) * 0.08)) : mixc(coat(x, y, z - i), BLACK, 0.08 + i * 0.18));
    const g = () => loft(secs.map(([z, r]) => ({ p: [0, 0, z], rx: r, ry: r })), { radial: 18, sub: 5, uv: [2, 0.4], color });
    const p = skin(par, g(), () => 0.05 + (i === 1 ? 0.03 : 0.015), i ? [0, 0, -0.3] : [0, H + 0.04, -0.76]);
    shade(p, g());
    tail.push(p);
    par = p;
  });

  let ph = 0;
  return {
    root,
    height: H + 0.4,
    /** st: { speed, lunge, crouch } */
    update(t, st = {}, dt = 0.016) {
      const v = st.speed ?? 0;
      const cr = st.crouch ?? 0;
      const lu = st.lunge ?? 0;
      ph += v * dt * 5;
      const k = clamp(v * 1.6);
      const off = [0, Math.PI, Math.PI * 1.08, 0.08 * Math.PI];
      legs.forEach((l, i) => {
        const p = ph + off[i];
        const flex = Math.max(0, -Math.cos(p)) * k;
        const bend = cr * 0.32; // przyczajony ugina łapy, stopy zostają na ziemi
        l.a.rotation.x = Math.sin(p) * 0.38 * k - flex * 0.16 - bend * (l.front ? 1 : 1.1);
        l.b.rotation.x = flex * (l.front ? 0.95 : 0.75) + bend * 2;
      });
      body.position.y = Math.sin(ph * 2) * 0.012 * k - cr * 0.05;
      body.rotation.z = Math.sin(ph) * 0.02 * k;
      head.rotation.x = 0.12 + cr * 0.22 + lu * 0.35 + Math.sin(ph * 2 + 0.7) * 0.025 * k;
      head.position.set(hp[0], hp[1] - cr * 0.1, hp[2] + lu * 0.12);
      head.rotation.y = Math.sin(t * 0.7) * 0.35 * (1 - cr);
      ears.forEach((e, i) => {
        e.rotation.x = -0.12 - lu * 0.5 + Math.max(0, Math.sin(t * 1.3 + i * 2.1) - 0.93) * 3;
      });
      tail.forEach((q, i) => {
        q.rotation.y = Math.sin(t * 1.3 + ph * 0.5 - i * 0.8) * (0.08 + i * 0.05);
        q.rotation.x = [-0.62, 0.12, 0.3][i] + Math.min(0.35, v * 0.2) * (i ? 0.2 : 1);
      });
    },
  };
}
