// Bocian biały: opływowy tułów, pióra ułożone warstwami na skrzydłach, szyja z dwoma przegubami. Przód: +Z.
import * as THREE from 'three';
import { loft, ball, merge, paint, lin as C, mixc, mulc } from '../core/geo.js';
import { part, eye } from './animals.js';
import * as T from '../core/textures.js';
import { noise3, smooth, clamp, rng } from '../core/noise.js';

/** Dachówkowo ułożone drobne pióra. */
const featherCanvas = () =>
  T.cachedCanvas('piora', () => {
    const N = 256;
    const c = T.canvas(N);
    const g = c.getContext('2d');
    g.fillStyle = '#eee';
    g.fillRect(0, 0, N, N);
    const step = 32;
    for (let row = 8; row >= -1; row--)
      for (let i = -1; i <= 8; i++) {
        const x = i * step + (row % 2 ? step / 2 : 0);
        const y = row * step;
        const f = g.createLinearGradient(0, y, 0, y + step * 1.5);
        f.addColorStop(0, '#dcdad6');
        f.addColorStop(0.75, '#fdfdfb');
        f.addColorStop(1, '#d3d1cc');
        g.fillStyle = f;
        g.beginPath();
        g.ellipse(x, y + step * 0.6, step * 0.56, step * 0.85, 0, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(120,118,112,.16)';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x, y + step * 1.4);
        g.stroke();
      }
    return c;
  });

export function stork(kit) {
  kit.plumage ??= new THREE.MeshLambertMaterial({ map: T.toTexture(featherCanvas()), vertexColors: true, side: THREE.DoubleSide });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const LEG = 1.45;
  const torso = new THREE.Group();
  torso.position.y = LEG;
  body.add(torso);
  const nz = (x, y, z, f) => noise3(x * f, y * f, z * f);
  const white = (x, y, z) => mulc(C('#f0ede4'), 0.95 + nz(x, y, z, 7) * 0.12);
  const black = (x, y, z) => mixc(C('#121318'), C('#30323c'), 0.35 + nz(x, y, z, 11) * 0.6);
  const RED = C('#a3352a');
  const leg = (x, y, z) => mulc(RED, 0.9 + nz(x, y, z, 40) * 0.3);
  const R = { radial: 24, sub: 6 };

  // powierzchnia złożonego skrzydła: u od barku do lotek, v od grzbietu w dół
  const wingAt = (s, u, v, out) => {
    const z = 0.36 - u * 1.3;
    const h = 0.055 + 0.15 * Math.sin(Math.PI * clamp(0.14 + u * 0.8));
    const x = 0.262 * Math.sqrt(Math.max(0.03, 1 - ((z + 0.14) / 0.97) ** 2)) * (0.68 + 0.32 * Math.sin(Math.PI * clamp(0.1 + v * 0.75)));
    return [s * (x + out), 0.33 - u * 0.27 + h * (1 - 2 * v), z];
  };
  const isBlack = (u, v) => u > 0.74 - v * 0.42;
  const strip = (s, nu, nv, f, col) => {
    const pos = [];
    const uv = [];
    const idx = [];
    const cl = [];
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        const p = f(i / nu, j / nv);
        pos.push(...p);
        uv.push(j / nv, i / nu);
        cl.push(...col(i / nu, j / nv, p));
        if (i < nu && j < nv) {
          const a = i * (nv + 1) + j;
          if (s > 0) idx.push(a, a + nv + 1, a + 1, a + 1, a + nv + 1, a + nv + 2);
          else idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const r = rng(12);
  const feathers = [];
  const feather = (s, u, v, du, dv, w, out, dark) => {
    const tone = 0.88 + r() * 0.2;
    feathers.push(
      strip(
        s, 5, 2,
        (t, q) => {
          const ww = w * Math.sqrt(Math.max(0.02, 1 - Math.pow(t, 3.2))) * (0.55 + 0.45 * Math.min(1, t * 3));
          const p = wingAt(s, u + du * t, v + dv * t, out + t * 0.01 + (q === 0.5 ? 0.006 : 0));
          p[1] += (0.5 - q) * ww;
          return p;
        },
        (t, q, p) => mulc((dark ? black : white)(...p), tone * (q === 0.5 ? 0.9 : 1) * (0.8 + 0.2 * smooth(0, 0.5, t))),
      ),
    );
  };
  for (const s of [-1, 1]) {
    feathers.push(strip(s, 16, 6, (u, v) => wingAt(s, u, v, 0), (u, v, p) => (isBlack(u, v) ? black : white)(...p)));
    // lotki, potem pokrywy od tyłu do przodu – jak dachówki
    for (let i = 0; i < 11; i++) feather(s, 0.42 + i * 0.022, 0.95 - i * 0.08, 0.5 + i * 0.012, -0.1 + i * 0.02, 0.062, 0.008 + i * 0.0016, true);
    for (let row = 4; row >= 0; row--)
      for (let i = 0; i < 6; i++) {
        const u = 0.03 + row * 0.12 + (i % 2) * 0.03;
        const v = 0.06 + i * 0.165;
        feather(s, u, v, 0.21, 0.02, 0.085, 0.03 - row * 0.003, isBlack(u + 0.12, v));
      }
  }
  // sterówki
  for (let i = -3; i <= 3; i++)
    feathers.push(strip(1, 4, 2, (t, q) => [i * 0.022 + i * 0.016 * t + (q - 0.5) * 0.06, 0.03 - t * 0.09 - Math.abs(i) * 0.006 + (q === 0.5 ? 0.004 : 0), -0.66 - t * 0.27 * Math.sqrt(1 - i * i * 0.02)], (t, q, p) => white(...p)));
  part(
    torso,
    merge([
      loft(
        [
          { p: [0, 0.03, -0.8], rx: 0.03, ry: 0.02 },
          { p: [0, 0.08, -0.64], rx: 0.095, ry: 0.07 },
          { p: [0, 0.17, -0.4], rx: 0.18, rt: 0.16, rb: 0.18 },
          { p: [0, 0.23, -0.12], rx: 0.225, rt: 0.21, rb: 0.24 },
          { p: [0, 0.27, 0.16], rx: 0.215, rt: 0.19, rb: 0.24 },
          { p: [0, 0.32, 0.36], rx: 0.155, rt: 0.14, rb: 0.19 },
          { p: [0, 0.38, 0.48], rx: 0.09, rt: 0.09, rb: 0.1 },
        ],
        { ...R, uv: [2, 2], color: white },
      ),
      feathers,
    ]),
    kit.plumage,
  );

  // szyja: dwa człony, więc wygina się w „S”
  const low = part(
    torso,
    merge([
      loft(
        [
          { p: [0, -0.12, -0.13], rx: 0.15, ry: 0.15 },
          { p: [0, 0.02, 0.01], rx: 0.122, ry: 0.125 },
          { p: [0, 0.17, 0.09], rx: 0.084, ry: 0.088 },
          { p: [0, 0.3, 0.1], rx: 0.064, ry: 0.066 },
          { p: [0, 0.42, 0.06], rx: 0.054, ry: 0.056 },
          { p: [0, 0.46, 0.04], rx: 0.046, ry: 0.048 },
        ],
        { radial: 20, sub: 6, up: [0, 0, 1], uv: [2, 2], cap: false, color: white },
      ),
      // wydłużone pióra na piersi
      Array.from({ length: 22 }, () => {
        const a = (r() - 0.5) * 1.9;
        const y0 = 0.16 - r() * 0.16;
        const q = 0.085 + (0.16 - y0) * 0.24;
        const l = 0.14 + r() * 0.1;
        return strip(1, 4, 2, (t, k) => {
          const b = a + (k - 0.5) * 0.24 * (1 - t * 0.9);
          return [Math.sin(b) * (q + t * 0.015), y0 - l * t, 0.09 - (0.16 - y0) * 0.5 - t * l * 0.42 + Math.cos(b) * (q + 0.006 + Math.sin(t * 3) * 0.02)];
        }, (t, k, p) => mulc(white(...p), 0.9 + t * 0.1));
      }),
    ]),
    kit.plumage,
    [0, 0.35, 0.36],
  );
  const up = part(
    low,
    loft(
      [
        { p: [0, -0.03, 0.01], rx: 0.055, ry: 0.057 },
        { p: [0, 0.12, -0.035], rx: 0.049, ry: 0.051 },
        { p: [0, 0.26, -0.03], rx: 0.047, ry: 0.049 },
        { p: [0, 0.37, 0.02], rx: 0.052, ry: 0.052 },
      ],
      { radial: 20, sub: 6, up: [0, 0, 1], uv: [2, 2], cap: false, color: white },
    ),
    kit.plumage,
    [0, 0.41, 0.063],
  );
  const beak = (x, y, z, u, a, cy) => mulc(mixc(C('#ad382a'), C('#7a2219'), smooth(0.12, 0.02, Math.abs(cy + 0.1)) * 0.8 + smooth(0.35, 0.7, z) * 0.25), 0.95 + nz(x, y, z, 30) * 0.2);
  const head = part(
    up,
    merge([
      loft(
        [
          { p: [0, -0.005, -0.09], rx: 0.03, ry: 0.03 },
          { p: [0, 0.012, -0.045], rx: 0.058, ry: 0.058 },
          { p: [0, 0.022, 0.02], rx: 0.065, ry: 0.064 },
          { p: [0, 0.018, 0.085], rx: 0.05, ry: 0.05 },
          { p: [0, 0.012, 0.135], rx: 0.033, ry: 0.036 },
        ],
        { radial: 20, sub: 6, color: white },
      ),
      loft(
        [
          { p: [0, 0.012, 0.115], rx: 0.031, ry: 0.035 },
          { p: [0, 0.007, 0.25], rx: 0.0225, ry: 0.027 },
          { p: [0, 0.0, 0.45], rx: 0.0135, ry: 0.017 },
          { p: [0, -0.004, 0.64], rx: 0.003, ry: 0.004 },
        ],
        { radial: 14, sub: 5, color: beak },
      ),
      ...[-1, 1].flatMap((s) => [paint(ball([0.008, 0.014, 0.028], 10, { p: [s * 0.0565, 0.032, 0.062], r: [0.15, s * 0.35, 0] }), '#17120f'), ...eye(s * 0.0575, 0.033, 0.058, 0.0115, '#1d130c')]),
    ]),
    kit.plain,
    [0, 0.37, 0.025],
  );

  // nogi: upierzone uda, zgrubiałe stawy, palce ze stawami
  const thigh = LEG * 0.48;
  const shin = LEG * 0.52;
  const gT = merge([
    loft(
      [
        { p: [0, 0.1, 0.01], rx: 0.075, ry: 0.11 },
        { p: [0, -0.06, 0.01], rx: 0.07, ry: 0.092 },
        { p: [0, -0.2, 0], rx: 0.045, ry: 0.052 },
        { p: [0, -0.29, 0], rx: 0.02, ry: 0.022 },
      ],
      { radial: 14, sub: 5, up: [0, 0, 1], color: white },
    ),
    loft([{ p: [0, -0.25, 0], rx: 0.018, ry: 0.019 }, { p: [0, -thigh + 0.07, 0], rx: 0.017, ry: 0.018 }, { p: [0, -thigh, 0], rx: 0.029, ry: 0.032 }], { radial: 10, sub: 5, up: [0, 0, 1], color: leg }),
  ]);
  const gS = merge([
    loft([{ p: [0, 0.03, 0], rx: 0.022, ry: 0.024 }, { p: [0, -0.03, 0], rx: 0.026, ry: 0.029 }, { p: [0, -0.11, 0], rx: 0.0165, ry: 0.018 }, { p: [0, -shin + 0.05, 0], rx: 0.015, ry: 0.017 }, { p: [0, -shin + 0.012, 0], rx: 0.022, ry: 0.022 }], { radial: 10, sub: 5, up: [0, 0, 1], color: leg }),
    ...[-0.55, 0, 0.55, Math.PI].map((a) => {
      const l = a > 3 ? 0.09 : 0.19;
      const at = (t, y) => [Math.sin(a) * l * t, -shin + y, Math.cos(a) * l * t];
      return loft([{ p: at(0, 0.018), rx: 0.014, ry: 0.013 }, { p: at(0.45, 0.02), rx: 0.0125, ry: 0.0115 }, { p: at(0.85, 0.01), rx: 0.0105, ry: 0.009 }, { p: at(1, 0.004), rx: 0.003, ry: 0.003 }], { radial: 8, sub: 3, color: leg });
    }),
  ]);
  const legs = [-1, 1].map((s) => {
    const a = part(body, gT, kit.plain, [s * 0.095, LEG, -0.04]);
    const b = part(a, gS, kit.plain, [0, -thigh, 0]);
    return { a, b };
  });

  let ph = 0;
  return {
    root,
    height: 2.5,
    /** st: { speed, peck 0..1 } */
    update(t, st = {}, dt = 0.016) {
      const v = st.speed ?? 0;
      ph += v * dt * 2.7;
      const k = clamp(v * 2.4);
      legs.forEach((l, i) => {
        const p = ph + i * Math.PI;
        const lift = Math.max(0, Math.cos(p)) ** 1.4 * k;
        l.a.rotation.x = -Math.sin(p) * 0.38 * k - lift * 0.42;
        l.b.rotation.x = lift * 1.05;
      });
      body.position.y = -(Math.sin(ph) ** 2) * 0.045 * k;
      const peck = st.peck ?? 0;
      const idle = Math.max(0, Math.sin(t * 0.33)) * (1 - k) * (1 - peck);
      const step = Math.sin(ph * 2) * k; // szyja cofa się i wysuwa w rytm kroku
      torso.rotation.x = peck * 0.42 + step * 0.012;
      torso.rotation.z = Math.sin(ph) * 0.02 * k;
      low.rotation.x = -0.05 + idle * 0.45 + peck * 1.15 + step * 0.06;
      up.rotation.x = 0.02 + idle * 0.35 + peck * 0.35 - step * 0.09;
      head.rotation.x = 0.16 - idle * 0.25 + peck * 0.1 + step * 0.03;
      head.rotation.y = Math.sin(t * 0.6) * 0.4 * (1 - peck);
    },
  };
}
