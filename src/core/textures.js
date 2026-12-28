// Proceduralne tekstury. Obraz (canvas) jest liczony raz i trzymany w pamięci CPU,
// a CanvasTexture (zasób GPU) powstaje osobno dla każdej sceny i jest z nią zwalniana.
import * as THREE from 'three';
import { rng, noise2, fbm2, worley, clamp, smooth, mix } from './noise.js';

const cache = new Map();
export function cachedCanvas(key, build) {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key);
}

export function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function toTexture(cnv, { srgb = true, repeat = true, aniso = 4, premult = false, mip = true } = {}) {
  const t = new THREE.CanvasTexture(cnv);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  t.premultiplyAlpha = premult;
  t.generateMipmaps = mip;
  if (!mip) t.minFilter = THREE.LinearFilter;
  return t;
}

/** Liczy piksele funkcją fn(x, y, out) z wartościami 0..255. */
export function pixels(w, h, fn) {
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const o = [0, 0, 0, 255];
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      o[3] = 255;
      fn(x, y, o);
      img.data[i] = o[0];
      img.data[i + 1] = o[1];
      img.data[i + 2] = o[2];
      img.data[i + 3] = o[3];
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function normalFromHeight(w, h, H, strength, wrap = true) {
  const at = (x, y) => {
    if (wrap) {
      x = (x + w) % w;
      y = (y + h) % h;
    } else {
      x = clamp(x, 0, w - 1);
      y = clamp(y, 0, h - 1);
    }
    return H[y * w + x];
  };
  return pixels(w, h, (x, y, o) => {
    const dx = (at(x - 1, y) - at(x + 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = 127 / Math.sqrt(dx * dx + dy * dy + 1);
    o[0] = 128 + dx * l;
    o[1] = 128 + dy * l;
    o[2] = 128 + l;
  });
}

const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const rgb = hex;
const set = (o, a, b, t) => {
  o[0] = mix(a[0], b[0], t);
  o[1] = mix(a[1], b[1], t);
  o[2] = mix(a[2], b[2], t);
};

// ---------------------------------------------------------------- podłoże
/** R = gleba z kamykami, G = trawa/ściółka, B = skała. Średnia ok. 0.5. */
export const detailCanvas = () =>
  cachedCanvas('detail', () => {
    const N = 512;
    // źdźbła i ściółka rysowane kreskami
    const g = canvas(N);
    const c = g.getContext('2d');
    c.fillStyle = 'rgb(112,112,112)';
    c.fillRect(0, 0, N, N);
    const r = rng(5);
    c.lineCap = 'round';
    for (let i = 0; i < 5200; i++) {
      const x = r() * N;
      const y = r() * N;
      const a = r() * 6.283;
      const l = r.range(5, 17);
      const v = (r.range(60, 190) * (0.6 + (0.4 * i) / 5200)) | 0;
      c.strokeStyle = `rgba(${v},${v},${v},.75)`;
      c.lineWidth = r.range(0.8, 2.2);
      for (const ox of [0, x < 20 ? N : x > N - 20 ? -N : 0]) {
        for (const oy of [0, y < 20 ? N : y > N - 20 ? -N : 0]) {
          c.beginPath();
          c.moveTo(x + ox, y + oy);
          c.quadraticCurveTo(x + ox + Math.cos(a) * l * 0.5 + 2, y + oy + Math.sin(a) * l * 0.5, x + ox + Math.cos(a + 0.4) * l, y + oy + Math.sin(a + 0.4) * l);
          c.stroke();
        }
      }
    }
    const gd = c.getImageData(0, 0, N, N).data;
    return pixels(N, N, (x, y, o) => {
      const u = x / N;
      const v = y / N;
      const n = fbm2(u * 8, v * 8, 5, 8);
      const w = worley(u * 40, v * 40, 40, 1);
      const isPeb = w[2] > 0.8;
      const peb = isPeb ? smooth(0.36 * w[2], 0.2 * w[2], w[0]) : 0;
      const grain = noise2(u * 128, v * 128, 128);
      let soil = 112 + n * 82 + grain * 24;
      soil = mix(soil, 104 + 40 * ((w[2] * 977) % 1) - w[0] * 90 + n * 40, peb * 0.75);
      const rn = 1 - Math.abs(fbm2(u * 6 + 3.1, v * 6, 5, 6)) * 2;
      const w2 = worley(u * 9 + noise2(u * 9, v * 9, 9) * 0.35, v * 9, 9, 1);
      const crack = smooth(0.0, 0.09, w2[1] - w2[0]);
      const pit = worley(u * 40, v * 40, 40, 1);
      const pits = pit[2] > 0.72 ? smooth(0.12, 0.3, pit[0]) : 1;
      o[0] = clamp(soil, 0, 255);
      o[1] = clamp(gd[(y * N + x) * 4] * 1.02 + n * 34, 0, 255);
      o[2] = clamp((62 + rn * 58 + w2[2] * 34 + grain * 14) * (0.5 + 0.5 * crack) * (0.6 + 0.4 * pits), 0, 255);
    });
  });

/** Szum do chmur, mgły i koloru wody (kafelkowany). */
export const cloudCanvas = () =>
  cachedCanvas('cloud', () =>
    pixels(256, 256, (x, y, o) => {
      const u = x / 256;
      const v = y / 256;
      const n = fbm2(u * 4, v * 4, 6, 4);
      const m = fbm2(u * 8 + 5, v * 8, 5, 8);
      o[0] = clamp(128 + n * 165, 0, 255);
      o[1] = clamp(128 + m * 165, 0, 255);
      o[2] = clamp(255 * (1 - Math.abs(n) * 2.2), 0, 255);
    }),
  );

export const waterNormalCanvas = () =>
  cachedCanvas('waterN', () => {
    const N = 256;
    const H = new Float32Array(N * N);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N;
        const v = y / N;
        H[y * N + x] =
          fbm2(u * 6, v * 6, 4, 6) +
          0.35 * (1 - Math.abs(noise2(u * 9 + 4, v * 9, 9)));
      }
    return normalFromHeight(N, N, H, 9);
  });

export const causticCanvas = () =>
  cachedCanvas('caustic', () =>
    pixels(256, 256, (x, y, o) => {
      const u = x / 256;
      const v = y / 256;
      const wx = noise2(u * 6, v * 6, 6) * 0.45;
      const wy = noise2(u * 6 + 3, v * 6 + 1, 6) * 0.45;
      const w = worley(u * 7 + wx, v * 7 + wy, 7, 0.95);
      const e = 1 - smooth(0, 0.26, w[1] - w[0]);
      const q = 255 * Math.pow(e, 1.7);
      o[0] = o[1] = o[2] = q;
    }),
  );

/** Drobna faktura (pióra, futro, łuski) do modeli zwierząt i skał – mnożona przez kolor wierzchołków. */
export const grainCanvas = () =>
  cachedCanvas('grain', () =>
    pixels(256, 256, (x, y, o) => {
      const u = x / 256;
      const v = y / 256;
      const w = worley(u * 22, v * 22, 22, 0.8);
      const n = noise2(u * 64, v * 16, 64);
      const m = fbm2(u * 8, v * 8, 4, 8);
      const q = clamp(214 + n * 20 + m * 44 - smooth(0.3, 0.75, w[0]) * 16, 0, 255);
      o[0] = o[1] = o[2] = q;
    }),
  );

// ---------------------------------------------------------------- kora
function barkCanvas(key, { dark, mid, light, fx = 9, fy = 3, plates = 0.5, fiber = 0.5 }) {
  const D = hex(dark);
  const M = hex(mid);
  const L = hex(light);
  return cachedCanvas(`bark-${key}`, () =>
    pixels(256, 512, (x, y, o) => {
      const u = x / 256;
      const v = y / 512;
      const wob = noise2(u * 5, v * 5, 5) * 0.5 + noise2(u * 16, v * 16, 16) * 0.16;
      // długie, pionowe spękania
      const w = worley(u * fx + wob, v * fy + wob * 0.3, fx, 1, fy);
      const w2 = worley(u * fx * 2 + wob, v * fy * 3, fx * 2, 1, fy * 3);
      const crack = smooth(0.02, 0.3, w[1] - w[0]);
      const tone = w[2];
      const cr2 = smooth(0.0, 0.25, w2[1] - w2[0]);
      const fib = noise2(u * 48 + wob, v * 6, 48, 6) * 0.6 + noise2(u * 96, v * 14, 96, 14) * 0.4;
      const n = fbm2(u * 10, v * 10, 4, 10) * (1 - fiber * 0.8) + noise2(u * 14 + wob, v * 2, 14, 2) * fiber * 0.7;
      const t = clamp(0.16 + crack * 0.34 * (plates + 0.5) + cr2 * 0.16 * plates + (tone - 0.5) * 0.18 + fib * fiber * 0.5 + n * 0.4);
      if (t < 0.5) set(o, D, M, t * 2);
      else set(o, M, L, t * 2 - 1);
    }),
  );
}
export const barkPine = () => barkCanvas('pine', { dark: '#362a22', mid: '#75604e', light: '#a38c78', fx: 9, fy: 3, plates: 0.8, fiber: 0.6 });
export const barkCypress = () => barkCanvas('cypress', { dark: '#3b322a', mid: '#85735f', light: '#b9a78f', fx: 11, fy: 1, plates: 0.45, fiber: 0.8 });
export const barkLog = () => barkCanvas('log', { dark: '#30261c', mid: '#7b6750', light: '#b8a284', fx: 9, fy: 1, plates: 0.55, fiber: 1 });
export const barkOpuntia = () => barkCanvas('opuntia', { dark: '#4d3624', mid: '#8d6a49', light: '#b99a72', fx: 9, fy: 4, plates: 0.55, fiber: 0.75 });

/** Porowata skała wulkaniczna (odcień szarości mnożony przez kolor wierzchołków). */
export const rockCanvas = () =>
  cachedCanvas('rock', () =>
    pixels(256, 256, (x, y, o) => {
      const u = x / 256;
      const v = y / 256;
      const wb = noise2(u * 6, v * 6, 6) * 0.4;
      const w = worley(u * 5 + wb, v * 5 - wb, 5, 1);
      const p = worley(u * 26, v * 26, 26, 1);
      const n = fbm2(u * 6, v * 6, 5, 6);
      const pit = p[2] > 0.6 ? smooth(0.1, 0.34, p[0]) : 1;
      const q = clamp((190 + n * 110 + (w[2] - 0.5) * 40) * (0.62 + 0.38 * smooth(0, 0.1, w[1] - w[0])) * (0.55 + 0.45 * pit), 0, 255);
      o[0] = o[1] = o[2] = q;
    }),
  );
export const barkBirch = () =>
  cachedCanvas('bark-birch', () => {
    const r = rng(9);
    const c = pixels(256, 512, (x, y, o) => {
      const n = fbm2((x / 256) * 6, (y / 512) * 24, 4, 24);
      const q = 206 + n * 40;
      o[0] = q;
      o[1] = q - 3;
      o[2] = q - 12;
    });
    const g = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const x = r() * 256;
      const y = r() * 512;
      const w = r.range(14, 60);
      const h = r.range(2, 9);
      g.fillStyle = `rgba(28,24,20,${r.range(0.6, 0.95)})`;
      for (const o of [0, -256, 256]) {
        g.beginPath();
        g.ellipse(x + o, y, w / 2, h / 2, r.range(-0.1, 0.1), 0, 7);
        g.fill();
        if (i % 4 === 0) {
          g.beginPath();
          g.moveTo(x + o - w / 2, y);
          g.lineTo(x + o, y - 14);
          g.lineTo(x + o + w / 2, y);
          g.lineTo(x + o, y + 8);
          g.fill();
        }
      }
    }
    return c;
  });

// ---------------------------------------------------------------- liście (alfa)
function leaf(g, x, y, len, wid, a, col, rib = 'rgba(255,255,220,.22)') {
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.fillStyle = col;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(len * 0.45, -wid, len, 0);
  g.quadraticCurveTo(len * 0.45, wid, 0, 0);
  g.fill();
  if (rib) {
    g.strokeStyle = rib;
    g.lineWidth = Math.max(0.8, wid * 0.12);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len * 0.92, 0);
    g.stroke();
  }
  g.restore();
}
const shade = (c, k) => `rgb(${clamp(c[0] * k, 0, 255) | 0},${clamp(c[1] * k, 0, 255) | 0},${clamp(c[2] * k, 0, 255) | 0})`;

export const leafCluster = (key, { col, twig = '#4b3a26', len = 30, wid = 11, n = 9, seed = 1 }) =>
  cachedCanvas(`leaf-${key}`, () => {
    const N = 256;
    const cv = canvas(N);
    const g = cv.getContext('2d');
    const r = rng(seed);
    const base = hex(col);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + r.range(-0.3, 0.3) + pass * 0.35;
        const L = r.range(0.62, 0.95) * 108;
        const x1 = 128 + Math.cos(a) * L;
        const y1 = 128 + Math.sin(a) * L;
        g.strokeStyle = twig;
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(128, 128);
        g.lineTo(x1, y1);
        g.stroke();
        for (let t = 0.22; t <= 1; t += 0.13) {
          const px = mix(128, x1, t);
          const py = mix(128, y1, t);
          for (const s of [-1, 1]) {
            leaf(g, px, py, len * r.range(0.7, 1.1), wid * r.range(0.8, 1.1), a + s * r.range(0.5, 1.1), shade(base, r.range(0.55, 1.0) + pass * 0.22));
          }
        }
        leaf(g, x1, y1, len * 0.8, wid * 0.9, a, shade(base, 1.2));
      }
    }
    return cv;
  });

export const needleTuft = () =>
  cachedCanvas('needles', () => {
    const cv = canvas(256);
    const g = cv.getContext('2d');
    const r = rng(3);
    const base = hex('#4d6b38');
    for (let b = 0; b < 11; b++) {
      const a = (b / 11) * 6.283 + r.range(-0.2, 0.2);
      const L = r.range(60, 112);
      g.strokeStyle = '#4a3725';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(128, 128);
      g.lineTo(128 + Math.cos(a) * L * 0.85, 128 + Math.sin(a) * L * 0.85);
      g.stroke();
      for (let i = 0; i < 60; i++) {
        const t = r.range(0.15, 0.95);
        const x = 128 + Math.cos(a) * L * t;
        const y = 128 + Math.sin(a) * L * t;
        const q = a + r.range(-1.1, 1.1);
        const l = r.range(14, 27);
        g.strokeStyle = shade(base, r.range(0.6, 1.45));
        g.lineWidth = r.range(1.3, 2.4);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(q) * l, y + Math.sin(q) * l);
        g.stroke();
      }
    }
    return cv;
  });

/** Gałąź z igłami / piórkowatymi pędami (świerk, cypryśnik): oś poziomo, nasada po lewej. */
export const needleBranch = (key, { col, twigs = 15, nl = 11, density = 26, hang = 0.2, lw = 1.8, seed = 4 }) =>
  cachedCanvas(`nb-${key}`, () => {
    const W = 256;
    const H = 192;
    const cv = canvas(W, H);
    const g = cv.getContext('2d');
    const r = rng(seed);
    const base = hex(col);
    const needles = (x0, y0, x1, y1, n, k) => {
      const a = Math.atan2(y1 - y0, x1 - x0);
      g.strokeStyle = shade(base, 0.45);
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
      for (let i = 0; i < n; i++) {
        const t = i / n;
        const x = mix(x0, x1, t);
        const y = mix(y0, y1, t);
        for (const s of [-1, 1]) {
          const q = a + s * r.range(0.55, 1.05);
          const l = nl * r.range(0.7, 1.15) * (1 - t * 0.35);
          g.strokeStyle = shade(base, k * r.range(0.65, 1.35));
          g.lineWidth = lw;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(q) * l, y + Math.sin(q) * l);
          g.stroke();
        }
      }
    };
    for (let i = 0; i < twigs; i++) {
      const t = (i + 0.4) / twigs;
      const x = 4 + t * 212;
      const env = Math.sin(Math.min(1, t * 2.6 + 0.3) * 1.57) * (1 - t * 0.72);
      for (const s of [-1, 1]) {
        const l = 88 * env * r.range(0.75, 1.05);
        const a = s * (1.12 - t * 0.45);
        needles(x, H / 2, x + Math.cos(a) * l, H / 2 + Math.sin(a) * l + hang * l * 0.4, Math.max(4, (density * env) | 0), 0.8 + r() * 0.4);
      }
    }
    needles(2, H / 2, W - 14, H / 2, 40, 1);
    return cv;
  });

/** Pierzasta gałązka (cypryśnik, świerk, paproć): oś w poziomie od lewej do prawej. */
export const frond = (key, { col, pairs = 24, len = 60, wid = 5, taper = 0.9, serr = false, seed = 2, droop = 0.35 }) =>
  cachedCanvas(`frond-${key}`, () => {
    const W = 256;
    const H = 128;
    const cv = canvas(W, H);
    const g = cv.getContext('2d');
    const r = rng(seed);
    const base = hex(col);
    g.strokeStyle = shade(base, 0.6);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, H / 2);
    g.lineTo(W - 6, H / 2);
    g.stroke();
    for (let i = 0; i < pairs; i++) {
      const t = (i + 0.5) / pairs;
      const x = 6 + t * (W - 16);
      const env = Math.sin(Math.min(1, t * 3.2 + 0.25) * 1.57) * (1 - Math.pow(t, 1.6) * taper);
      const l = Math.min(len, 62) * env;
      for (const s of [-1, 1]) {
        const a = s * (1.45 - droop - t * 0.3);
        const c = shade(base, r.range(0.75, 1.2));
        if (serr) {
          // pinna z ząbkami
          g.save();
          g.translate(x, H / 2);
          g.rotate(a);
          g.fillStyle = c;
          g.beginPath();
          g.moveTo(0, -wid * 0.4);
          const k = 6;
          for (let q = 0; q <= k; q++) {
            const f = q / k;
            const w = wid * (1 - f * 0.85);
            g.lineTo(l * f, -w);
            g.lineTo(l * (f + 0.07), -w * 0.55);
          }
          g.lineTo(l * 1.05, 0);
          for (let q = k; q >= 0; q--) {
            const f = q / k;
            const w = wid * (1 - f * 0.85);
            g.lineTo(l * (f + 0.07), w * 0.55);
            g.lineTo(l * f, w);
          }
          g.fill();
          g.restore();
        } else leaf(g, x, H / 2, l, wid, a, c, null);
      }
    }
    return cv;
  });

export const birchSpray = () =>
  cachedCanvas('birchspray', () => {
    const cv = canvas(256);
    const g = cv.getContext('2d');
    const r = rng(21);
    const base = hex('#6d9440');
    for (let b = 0; b < 15; b++) {
      const e = r.range(-1, 1);
      let x = 128 + e * 84;
      let y = 12 + Math.abs(e) * 54 + r() * 34;
      let vx = e * 0.7 + r.range(-0.5, 0.5);
      const yMax = 246 - Math.abs(e) * 90 - r() * 55;
      g.strokeStyle = '#4c3b2c';
      g.lineWidth = 1.6;
      for (let i = 0; i < 26 && y < yMax; i++) {
        const nx = x + vx * 4;
        const ny = y + 8.5;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(nx, ny);
        g.stroke();
        for (const s of [-1, 1])
          leaf(g, nx, ny, r.range(12, 19), r.range(6, 9), 1.57 + s * r.range(0.4, 1.2), shade(base, r.range(0.65, 1.3)));
        x = nx;
        y = ny;
        vx *= 0.93;
      }
    }
    return cv;
  });

export const mossStrands = () =>
  cachedCanvas('moss', () => {
    const cv = canvas(128, 256);
    const g = cv.getContext('2d');
    const r = rng(33);
    const base = hex('#97a084');
    for (let i = 0; i < 74; i++) {
      let x = r.range(12, 116);
      const edge = 1 - Math.abs(x - 64) / 64;
      const L = r.range(0.35, 1) * 252 * (0.45 + 0.55 * edge);
      g.strokeStyle = shade(base, r.range(0.55, 1.15));
      g.lineWidth = r.range(1.4, 3.2);
      g.beginPath();
      g.moveTo(x, 0);
      for (let y = 0; y < L; y += 14) {
        const nx = x + r.range(-5, 5);
        g.quadraticCurveTo(x + r.range(-5, 5), y + 7, nx, y + 14);
        x = nx;
      }
      g.stroke();
    }
    return cv;
  });

export const waterWeed = () =>
  cachedCanvas('weed', () => {
    // rogatek / wywłócznik: oś pionowa z okółkami
    const cv = canvas(128, 256);
    const g = cv.getContext('2d');
    const r = rng(44);
    const base = hex('#7c9a3f');
    g.strokeStyle = shade(base, 0.6);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(64, 256);
    g.lineTo(64, 8);
    g.stroke();
    for (let y = 250; y > 4; y -= 8) {
      const t = 1 - y / 256;
      const L = 56 * Math.sin(Math.min(1, 1.15 - t) * 1.6) * r.range(0.85, 1);
      for (let k = 0; k < 4; k++) {
        for (const s of [-1, 1]) {
          g.strokeStyle = shade(base, r.range(0.6, 1.3) + t * 0.3);
          g.lineWidth = r.range(1.6, 2.8);
          g.beginPath();
          g.moveTo(64, y);
          g.quadraticCurveTo(64 + s * L * 0.55, y - 2 - k * 3, 64 + s * L * r.range(0.7, 1), y - 10 - k * 6);
          g.stroke();
        }
      }
    }
    return cv;
  });

/** Pojedyncze listki rzęsy (widok z góry): ciemny brzeg, jaśniejszy środek, nerw i połysk. */
const FROND = 40;
const duckweedFronds = () =>
  cachedCanvas('rzesa-listki', () => {
    const r = rng(17);
    const make = (color, k, len) => {
      const c = canvas(FROND);
      const g = c.getContext('2d');
      const m = FROND / 2;
      const base = hex(color);
      const a = m * 0.86;
      const b = a * len;
      const f = g.createRadialGradient(m + a * 0.1, m, 0, m, m, a);
      f.addColorStop(0, shade(base, k * 1.06));
      f.addColorStop(0.72, shade(base, k));
      f.addColorStop(0.92, shade(base, k * 0.84));
      f.addColorStop(1, shade(base, k * 0.6));
      g.fillStyle = f;
      g.beginPath();
      // jajowaty zarys, węższy przy nasadzie (−X)
      g.moveTo(m - a, m);
      g.bezierCurveTo(m - a * 0.75, m - b * 1.15, m + a * 0.75, m - b * 1.45, m + a, m);
      g.bezierCurveTo(m + a * 0.75, m + b * 1.45, m - a * 0.75, m + b * 1.15, m - a, m);
      g.fill();
      g.globalAlpha = 0.5;
      g.strokeStyle = shade(base, k * 1.25);
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(m - a * 0.75, m);
      g.lineTo(m + a * 0.55, m);
      g.stroke();
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(255,255,236,.2)';
      g.beginPath();
      g.ellipse(m + a * 0.22, m - b * 0.42, a * 0.26, b * 0.15, 0.3, 0, 7);
      g.fill();
      return c;
    };
    const set3 = (color) => [0.84, 0.98, 1.12].map((k) => make(color, k, r.range(0.68, 0.84)));
    return {
      zielone: ['#557d30', '#678e34', '#7b9d3a', '#91ad45', '#a6ba52'].map(set3), // od starych do młodych
      zolte: set3('#b2ae4a'),
      brazowe: set3('#857540'),
      spodnie: set3('#42602a'),
      czerwone: set3('#75503c'), // spirodela – większa, z czerwonawym brzegiem
    };
  });

/**
 * Płat rzęsy wodnej: kożuch z tysięcy listków po 2–4 w kępce, rzednący ku brzegom.
 * Odcień zmienia się plamami (młoda, stara, żółknąca), a każdy `seed` ma własny kształt.
 * N – bok obrazu w pikselach, cell – rozstaw kępek.
 */
const duckweedCanvas = (key, { seed, N, cell, R, fresh = 0, holes = 1 }) =>
  cachedCanvas(key, () => {
    const cv = canvas(N);
    const g = cv.getContext('2d');
    const r = rng(seed);
    const F = duckweedFronds();
    const o = seed * 13.7;
    const put = (img, x, y, s, a) => {
      const c = (Math.cos(a) * s * 2.3) / FROND;
      const d = (Math.sin(a) * s * 2.3) / FROND;
      g.setTransform(c, d, -d, c, x, y);
      g.drawImage(img, -FROND / 2, -FROND / 2);
    };
    const pick = (list) => list[(r() * list.length) | 0];
    const spots = [];
    const n = Math.ceil(N / cell);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5 + r.range(-0.55, 0.55)) * cell;
        const y = (j + 0.5 + r.range(-0.55, 0.55)) * cell;
        const u = (x / N) * 2 - 1;
        const v = (y / N) * 2 - 1;
        const q = Math.hypot(u, v);
        const a = Math.atan2(v, u);
        const edge = 0.68 + 0.3 * noise2(Math.cos(a) * 1.3 + o, Math.sin(a) * 1.3 + 3) + 0.12 * noise2(Math.cos(a) * 4 + o, Math.sin(a) * 4);
        // gęstość: zwarty środek, postrzępiony brzeg, okna wody i pojedyncze kępki na zewnątrz
        let k = smooth(edge + 0.1, edge - 0.16, q + noise2(u * 6 + o, v * 6) * 0.13);
        k *= 1 - holes * smooth(0.16, 0.42, noise2(u * 2.7 + 20, v * 2.7 + o));
        k = Math.max(k, 0.07 * smooth(0.97, 0.8, q));
        if (q > 0.95 || r() > k) continue;
        spots.push([x, y, u, v, k]);
      }
    // spodnia warstwa daje kożuchowi głębię
    for (const [x, y, , , k] of spots) if (k > 0.5) put(pick(F.spodnie), x + r.range(-3, 3), y + r.range(-3, 3), R * 1.25, r() * 6.283);
    for (let i = spots.length - 1; i > 0; i--) {
      const j = (r() * (i + 1)) | 0;
      [spots[i], spots[j]] = [spots[j], spots[i]];
    }
    for (const [x, y, u, v, k] of spots) {
      const age = clamp(0.5 + fresh + noise2(u * 2.1 + o, v * 2.1 + 9) * 0.75 + noise2(u * 9, v * 9 + o) * 0.3 + r.range(-0.16, 0.16));
      const sick = noise2(u * 3.4 + 50, v * 3.4 + o) > 0.3 ? 0.2 : 0.025;
      const t = r();
      const set = t < sick * 0.75 ? F.zolte : t < sick ? F.brazowe : F.zielone[Math.min(4, (age * 5) | 0)];
      const a0 = r() * 6.283;
      if (r() < 0.045) {
        put(pick(F.czerwone), x, y, R * 1.75, a0);
        put(pick(set), x, y, R * 1.5, a0);
        continue;
      }
      const m = k < 0.4 ? 2 + ((r() * 2) | 0) : 3 + ((r() * 1.6) | 0);
      const s = R * r.range(0.78, 1.15);
      for (let l = 0; l < m; l++) {
        const b = a0 + (l / m) * 6.283 + r.range(-0.3, 0.3);
        const z = s * (l === 0 ? 1 : r.range(0.62, 1));
        put(pick(set), x + Math.cos(b) * z * 0.92, y + Math.sin(b) * z * 0.92, z, b);
      }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    return cv;
  });

export const DUCKWEED_KINDS = 3;
export const duckweedPatch = (i = 0) => duckweedCanvas(`duckweed-${i}`, { seed: [55, 21, 34][i], N: 1024, cell: 13, R: 6.6 });
/** Mały, świeży płat: pokarm i makieta w menu. */
export const duckweedTuft = () => duckweedCanvas('duckweed-kepka', { seed: 8, N: 512, cell: 17, R: 9, fresh: 0.3, holes: 0.35 });

export const padCanvas = () =>
  cachedCanvas('pad', () => {
    // człon opuncji: areole z cierniami w siatce ukośnej
    const N = 256;
    const A = hex('#4e7440');
    const B = hex('#86a45a');
    const cv = pixels(N, N, (x, y, o) => {
      const n = fbm2((x / N) * 5, (y / N) * 5, 4, 5) * 0.5 + 0.5;
      set(o, A, B, clamp(n * 1.1));
      if (n > 0.72) set(o, o.slice(), hex('#a08a4e'), (n - 0.72) * 1.1);
    });
    const g = cv.getContext('2d');
    const r = rng(8);
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 9; i++) {
        const x = (i + (j % 2) * 0.5 + 0.25) * (N / 9);
        const y = (j + 0.5) * (N / 9);
        g.fillStyle = 'rgba(38,52,26,.75)';
        g.beginPath();
        g.arc(x, y + 1, 4.2, 0, 7);
        g.fill();
        g.fillStyle = '#c9a65a';
        g.beginPath();
        g.arc(x, y, 2.6, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(240,222,170,.9)';
        g.lineWidth = 1.1;
        for (let k = 0; k < 4; k++) {
          const a = r() * 6.283;
          g.beginPath();
          g.moveTo(x, y);
          g.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
          g.stroke();
        }
      }
    return cv;
  });

export const softDot = () =>
  cachedCanvas('dot', () => {
    const c = canvas(64);
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.35, 'rgba(255,255,255,.55)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  });

/** Wykrzyknik – zaniepokojona zdobycz. */
export const alertIcon = () =>
  cachedCanvas('alert', () => {
    const c = canvas(128);
    const g = c.getContext('2d');
    g.lineCap = 'round';
    for (const [w, col] of [[30, 'rgba(30,22,10,.75)'], [16, '#ffd25a']]) {
      g.strokeStyle = col;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(64, 26);
      g.lineTo(64, 72);
      g.moveTo(64, 102);
      g.lineTo(64, 102.1);
      g.stroke();
    }
    return c;
  });

/** Ciepły półksiężyc z listkiem – znacznik schronienia. */
export const shelterIcon = () =>
  cachedCanvas('shelter', () => {
    const c = canvas(256);
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 6, 128, 128, 126);
    gr.addColorStop(0, 'rgba(255,196,96,.75)');
    gr.addColorStop(0.45, 'rgba(255,160,60,.28)');
    gr.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, 256, 256);
    g.save();
    g.translate(120, 122);
    g.rotate(-0.35);
    g.shadowColor = 'rgba(255,200,110,1)';
    g.shadowBlur = 18;
    g.fillStyle = '#ffe9b0';
    g.beginPath();
    g.arc(0, 0, 50, 0.9, 5.4, false);
    g.quadraticCurveTo(-16, 0, Math.cos(0.9) * 50, Math.sin(0.9) * 50);
    g.fill();
    g.restore();
    g.save();
    g.translate(134, 178);
    g.rotate(-0.6);
    g.fillStyle = '#8fc858';
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(26, -28, 58, 0);
    g.quadraticCurveTo(26, 24, 0, 0);
    g.fill();
    g.strokeStyle = '#4f8a34';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-6, 2);
    g.lineTo(50, 0);
    g.stroke();
    g.restore();
    return c;
  });
