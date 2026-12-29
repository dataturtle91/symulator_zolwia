// Płochliwość zdobyczy: zauważenie (pole widzenia, tempo żółwia, muł) -> znieruchomienie -> krótki zryw.
// Ryby i kijanki pływają ruchem ciągłym (updateSwim), raki i żaby uciekają odmierzonym zrywem (updateShy).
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

/** Narastanie i opadanie strachu. Zwraca { d, seen }. */
function sense(it, t, dt) {
  it.stamina = Math.min(1, (it.stamina ?? 1) + dt / C.rest);
  it.wary = Math.max(0, (it.wary ?? 0) - dt);
  const d = Math.hypot(t.x - it.x, t.y - it.y, t.z - it.z);
  if (it.flee) return { d, seen: true };
  const fear = it.fear ?? 0;
  const R = noticeRange(it, t) * (fear > 0 ? 1.15 : 1);
  const seen = d < R;
  it.fear = clamp(fear + (seen ? (dt / C.freeze) * (1 + C.panic * (1 - d / R)) * (it.wary > 0 ? C.alarmed : 1) : -dt / C.calm));
  return { d, seen };
}

/** Krok zachowania (raki, żaby). Zwraca true, gdy zwierzę jest zajęte strachem i nie wędruje. */
export function updateShy(it, t, dt, world, onFlee) {
  const k = C.kinds[it.def.shy];
  const { seen } = sense(it, t, dt);
  if (it.flee) {
    dash(it, k, dt, world);
    return true;
  }
  if (it.fear <= 0) return false;
  // zamiera i odwraca się w stronę żółwia
  it.ry += angleDelta(it.ry, Math.atan2(t.x - it.x, t.z - it.z)) * (1 - Math.exp(-(seen ? 6 : 1) * dt));
  it.a = it.ry;
  if (it.fear >= 1 && it.stamina > C.spent) start(it, k, t, world, onFlee);
  return true;
}

/**
 * Ciągły ruch ryb i kijanek. Wędrówka, czujność, zryw i odpływanie różnią się tylko pożądanym
 * kierunkiem i prędkością; ciało dochodzi do nich z ograniczonym skrętem i przyspieszeniem.
 * t = null: zwierzę nie zwraca uwagi na żółwia.
 */
export function updateSwim(it, t, dt, world, onFlee) {
  const k = C.kinds[it.def.shy];
  const mv = it.def.move;
  const W = C.swim;
  it.t += dt;
  const s = t && k ? sense(it, t, dt) : null;
  const away = s ? Math.atan2(it.x - t.x, it.z - t.z) : 0;
  if (s && !it.flee && it.fear >= 1 && it.stamina > C.spent) {
    const len = k.dist * it.stamina;
    it.fear = 0;
    it.stamina *= C.tire;
    it.wary = C.wary;
    if (steer(it, away, world) !== null) {
      it.flee = { t: 0, T: (2.5 * len) / k.v };
      onFlee?.(it);
    }
  }
  const cruise = Math.max(mv.v, Math.min(W.cruise, k ? k.v * 0.35 : 0));
  let want;
  let v;
  let turn = W.turn;
  let accel = 2.5;
  if (it.flee) {
    const f = it.flee;
    f.t = Math.min(1, f.t + dt / f.T);
    want = away;
    v = cruise + (k.v * 0.8 - cruise) * (1 - f.t);
    turn = W.burstTurn;
    accel = 8;
    if (f.t >= 1) it.flee = null;
  } else if (s && it.wary > 0 && s.d < k.front * 1.3 && !t.hidden) {
    // po zrywie nie zamiera, tylko spokojnie odpływa
    want = away;
    v = cruise;
    turn = W.evadeTurn;
  } else if (s && it.fear > 0) {
    // zamiera: wytraca prędkość i ustawia się bokiem, gotowe do ucieczki
    const to = away + Math.PI;
    want = to + (angleDelta(to, it.a) < 0 ? -1.5 : 1.5);
    v = mv.v * 0.15;
    turn = W.alertTurn;
    accel = 5;
  } else {
    const dx = it.hx - it.x;
    const dz = it.hz - it.z;
    want = Math.hypot(dx, dz) > mv.R ? Math.atan2(dx, dz) : it.a + Math.sin(it.t * 0.7 + it.i) * 0.18;
    v = mv.v * (0.6 + 0.4 * Math.sin(it.t * 0.9 + it.i));
  }
  want = steer(it, want, world) ?? Math.atan2(it.hx - it.x, it.hz - it.z);
  const err = angleDelta(it.a, want);
  it.w = damp(it.w ?? 0, clamp(err * 5, -turn, turn), 10, dt);
  it.a += it.w * dt;
  it.ry = it.a;
  // w ostrym skręcie płynie wolniej, więc zawraca ciasnym łukiem
  it.sp = damp(it.sp ?? 0, v * Math.max(0.25, Math.cos(err)), accel, dt);
  const sx = Math.sin(it.a) * it.sp * dt;
  const sz = Math.cos(it.a) * it.sp * dt;
  if (canSwim(it, it.x + sx, it.z + sz, world)) {
    it.x += sx;
    it.z += sz;
  } else if (canSwim(it, it.x + sx, it.z, world)) {
    // ociera się o przeszkodę: płynie wzdłuż niej i traci resztę prędkości
    it.x += sx;
    it.sp *= Math.abs(Math.sin(it.a));
  } else if (canSwim(it, it.x, it.z + sz, world)) {
    it.z += sz;
    it.sp *= Math.abs(Math.cos(it.a));
  } else it.sp = damp(it.sp, 0, 12, dt);
  const h = world.height(it.x, it.z);
  // na płyciźnie trzyma się tuż nad dnem, nawet powyżej zwykłej głębokości
  const top = Math.max(mv.depth[1], Math.min(h + 0.18, -0.1));
  const y = mv.low ? clamp(h + 0.38 + 0.14 * Math.sin(it.t * 0.4 + it.i), -9, top) : clamp(it.hy + 0.25 * Math.sin(it.t * 0.35), Math.min(h + 0.18, top), top);
  it.y = Math.max(damp(it.y, y, 3, dt), Math.min(h + 0.08, top));
  // faza ogona narasta z prędkością, więc zmiana tempa nie szarpie ciałem
  it.tail = (it.tail ?? it.i) + (5 + Math.min(17, it.sp * 7)) * dt;
  it.wob = mv.fish ? Math.sin(it.tail) * (0.07 + 0.09 * clamp(it.sp / 1.5)) : 0;
}

/** Wolny kierunek najbliższy pożądanemu (z lekką preferencją obecnego kursu) albo null. */
const TRY = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 3];
function steer(it, want, world) {
  const look = 0.45 + (it.sp ?? 0) * 0.35;
  let best = null;
  let bc = 1e9;
  for (const o of TRY) {
    const a = want + o;
    const cost = Math.abs(o) + 0.3 * Math.abs(angleDelta(it.a, a));
    if (cost >= bc) continue;
    const x = Math.sin(a) * look;
    const z = Math.cos(a) * look;
    if (!canSwim(it, it.x + x * 0.5, it.z + z * 0.5, world) || !canSwim(it, it.x + x, it.z + z, world)) continue;
    best = a;
    bc = cost;
  }
  return best;
}

function canSwim(it, x, z, world) {
  if (world.height(x, z) > Math.max(it.def.move.depth[1] - 0.12, world.height(it.x, it.z))) return false;
  const home = Math.hypot(x - it.hx, z - it.hz);
  if (home > C.leash && home > Math.hypot(it.x - it.hx, it.z - it.hz)) return false;
  // z przeszkody, w której już tkwi, wolno wypłynąć
  return !world.near(x, z).some((c) => {
    const d = Math.hypot(c.x - x, c.z - z);
    return it.y < c.top && it.y > c.bottom && d < c.r + 0.12 && d <= Math.hypot(c.x - it.x, c.z - it.z);
  });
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
    it.y = damp(it.y, h, 12, dt);
  }
  // rak ucieka tyłem, z uniesionymi szczypcami w stronę napastnika
  it.ry += angleDelta(it.ry, f.dir + (k.reverse ? Math.PI : 0)) * (1 - Math.exp(-14 * dt));
  it.a = it.ry;
  if (f.t >= 1) it.flee = null;
}
