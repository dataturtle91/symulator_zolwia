// Deterministyczny generator losowy i szumy używane przez mapy, modele i tekstury.
export function rng(seed) {
  let a = seed >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = (arr) => arr[(f() * arr.length) | 0];
  return f;
}

const PERM = new Uint8Array(512);
{
  const r = rng(1337);
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    const j = (r() * (i + 1)) | 0;
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
const G2 = [1, 0, -1, 0, 0, 1, 0, -1, 0.7071, 0.7071, -0.7071, 0.7071, 0.7071, -0.7071, -0.7071, -0.7071];
const g2 = (h, x, y) => G2[(h & 7) * 2] * x + G2[(h & 7) * 2 + 1] * y;

/** Szum gradientowy 2D, ok. -1..1; `per` > 0 daje kafelkowanie. */
export function noise2(x, y, per = 0, perY = per) {
  let xi = Math.floor(x);
  let yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  let x1 = xi + 1;
  let y1 = yi + 1;
  if (per) {
    xi = ((xi % per) + per) % per;
    yi = ((yi % perY) + perY) % perY;
    x1 = ((x1 % per) + per) % per;
    y1 = ((y1 % perY) + perY) % perY;
  }
  const a = PERM[(PERM[xi & 255] + yi) & 511];
  const b = PERM[(PERM[x1 & 255] + yi) & 511];
  const c = PERM[(PERM[xi & 255] + y1) & 511];
  const d = PERM[(PERM[x1 & 255] + y1) & 511];
  const u = fade(xf);
  return 1.5 * lerp(
    lerp(g2(a, xf, yf), g2(b, xf - 1, yf), u),
    lerp(g2(c, xf, yf - 1), g2(d, xf - 1, yf - 1), u),
    fade(yf),
  );
}

export function fbm2(x, y, oct = 4, per = 0) {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y, per);
    x = x * 2 + (per ? 0 : 17.3);
    y = y * 2 + (per ? 0 : 9.1);
    per *= 2;
    a *= 0.5;
  }
  return s;
}

export function noise3(x, y, z) {
  const zi = Math.floor(z);
  const zf = fade(z - zi);
  return lerp(
    noise2(x + zi * 31.7, y + zi * 17.9),
    noise2(x + (zi + 1) * 31.7, y + (zi + 1) * 17.9),
    zf,
  );
}

export const hash2 = (x, y) => PERM[(PERM[x & 255] + y) & 511] / 255;

/** Kafelkowany Worley: zwraca [F1, F2, id komórki]. Współrzędne w komórkach. */
const W = [0, 0, 0];
export function worley(x, y, per, jitter = 0.9, perY = per) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let f1 = 9;
  let f2 = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = (((xi + i) % per) + per) % per;
      const cy = (((yi + j) % perY) + perY) % perY;
      const h = hash2(cx, cy);
      const h2 = hash2(cx + 91, cy + 47);
      const dx = xi + i + 0.5 + (h - 0.5) * jitter - x;
      const dy = yi + j + 0.5 + (h2 - 0.5) * jitter - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) {
        f2 = f1;
        f1 = d;
        id = hash2(cx + 13, cy + 101);
      } else if (d < f2) f2 = d;
    }
  }
  W[0] = f1;
  W[1] = f2;
  W[2] = id;
  return W;
}

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix = lerp;
/** Wygładzanie wykładnicze niezależne od FPS. */
export const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
export function angleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
