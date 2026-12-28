// Płochliwość zdobyczy: zauważenie (pole widzenia, tempo żółwia, muł) -> znieruchomienie -> krótki zryw.
import { CONFIG } from '../config.js';
import { clamp, damp, angleDelta, smooth } from '../core/noise.js';

const C = CONFIG.shy;

/** Z jakiej odległości od pyska zwierzę zauważy żółwia. t: { x, y, z, pace 0..1, silt 0..1, hidden } */
export function noticeRange(it, t) {
  const k = C.kinds[it.def.shy];
  const off = Math.abs(angleDelta(it.ry, Math.atan2(t.x - it.x, t.z - it.z)));
  // 1 z przodu i z boków, 0 od tyłu; świeżo spłoszone pilnuje też tyłów
  const view = Math.max(1 - smooth(C.view[0], C.view[1], off), it.wary > 0 ? 0.9 : 0);
  const quiet = C.quiet + (1 - C.quiet) * clamp(t.pace) ** 2;
  return (k.back + (k.front - k.back) * view) * quiet * (1 - C.silt * t.silt) * (t.hidden ? C.hidden : 1);
}

/** Krok zachowania. Zwraca true, gdy zwierzę jest zajęte strachem i nie wędruje. */
export function updateShy(it, t, dt, world, onFlee) {
  const k = C.kinds[it.def.shy];
  it.stamina = Math.min(1, (it.stamina ?? 1) + dt / C.rest);
  it.wary = Math.max(0, (it.wary ?? 0) - dt);
  if (it.flee) {
    dash(it, k, dt, world);
    return true;
  }
  const d = Math.hypot(t.x - it.x, t.y - it.y, t.z - it.z);
  const fear = it.fear ?? 0;
  const R = noticeRange(it, t) * (fear > 0 ? 1.15 : 1);
  const seen = d < R;
  it.fear = clamp(fear + (seen ? (dt / C.freeze) * (1 + C.panic * (1 - d / R)) * (it.wary > 0 ? C.alarmed : 1) : -dt / C.calm));
  if (it.fear <= 0) return false;
  // zamiera i odwraca się w stronę żółwia
  it.ry += angleDelta(it.ry, Math.atan2(t.x - it.x, t.z - it.z)) * (1 - Math.exp(-(seen ? 6 : 1) * dt));
  it.a = it.ry;
  if (it.fear >= 1 && it.stamina > C.spent) start(it, k, t, world, onFlee);
  return true;
}

function free(it, k, x, z, world) {
  const h = world.height(x, z);
  // zwierzę, które już jest płycej, może uciekać, byle nie jeszcze płycej
  const [lo, hi] = k.hop ? k.ground : [-99, Math.max(it.def.move.depth[1] - 0.12, world.height(it.x, it.z) + 0.02)];
  if (h < lo || h > hi || Math.hypot(x - it.hx, z - it.hz) > C.leash) return false;
  return !world.near(x, z).some((c) => it.y < c.top && it.y > c.bottom && (c.x - x) ** 2 + (c.z - z) ** 2 < (c.r + 0.12) ** 2);
}

function start(it, k, t, world, onFlee) {
  const away = Math.atan2(it.x - t.x, it.z - t.z);
  const D = k.dist * it.stamina;
  const side = Math.sin(it.t * 7 + it.i) > 0 ? 1 : -1;
  let dir = null;
  let len = D;
  // najpierw prosto od żółwia, potem coraz bardziej w bok; w ostateczności krócej
  for (const s of [1, 0.5]) {
    for (const o of [0.25, -0.35, 0.8, -0.8, 1.3, -1.3, 1.8, -1.8]) {
      const a = away + o * side;
      const ok = [0.35, 0.7, 1].every((q) => free(it, k, it.x + Math.sin(a) * D * s * q, it.z + Math.cos(a) * D * s * q, world));
      if (!ok) continue;
      dir = a;
      len = D * s;
      break;
    }
    if (dir !== null) break;
  }
  it.fear = 0;
  it.stamina *= C.tire;
  it.wary = C.wary;
  if (dir === null) return; // osaczone – nie ma dokąd uciec
  it.flee = { dir, len, t: 0, T: (k.hop ? 1 : 2) * (len / k.v), y: it.y };
  onFlee?.(it);
}

function dash(it, k, dt, world) {
  const f = it.flee;
  const t0 = f.t;
  f.t = Math.min(1, f.t + dt / f.T);
  // zryw szybko wytraca prędkość, skok ma stałą
  const e = (q) => (k.hop ? q : 1 - (1 - q) ** 2);
  const s = f.len * (e(f.t) - e(t0));
  const x = it.x + Math.sin(f.dir) * s;
  const z = it.z + Math.cos(f.dir) * s;
  if (free(it, k, x, z, world)) {
    it.x = x;
    it.z = z;
  }
  const h = world.height(it.x, it.z);
  if (k.hop) {
    const g = Math.max(h, -0.05);
    it.y = f.y + (g - f.y) * f.t + Math.sin(f.t * Math.PI) * 0.5 * f.len;
  } else {
    const mv = it.def.move;
    const lift = mv.bottom ? 0 : mv.low ? 0.3 : 0.2;
    it.y = mv.bottom ? damp(it.y, h, 12, dt) : clamp(it.y, h + lift, mv.depth[1]);
  }
  // rak ucieka tyłem, z uniesionymi szczypcami w stronę napastnika
  it.ry += angleDelta(it.ry, f.dir + (k.reverse ? Math.PI : 0)) * (1 - Math.exp(-14 * dt));
  it.a = it.ry;
  if (f.t >= 1) it.flee = null;
}
