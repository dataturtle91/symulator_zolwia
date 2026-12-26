// Drapieżniki: patrol -> ostrzeżenie (3 s) -> pojedynczy atak -> odejście (≥30 s).
import { CONFIG } from '../config.js';
import { REFLECT_LAYER } from '../core/water.js';
import { clamp, damp, angleDelta, smooth } from '../core/noise.js';

const P = CONFIG.predator;

class Predator {
  constructor(def, world, sys) {
    this.def = def;
    this.w = world;
    this.sys = sys;
    this.model = def.make();
    this.model.root.scale.setScalar(def.scale);
    if (def.reflect || def.fly || def.kind === 'bocian') this.model.root.traverse((o) => o.layers.enable(REFLECT_LAYER));
    world.group.add(this.model.root);
    this.t = 0;
    this.state = 'patrol';
    this.cool = 0;
    this.i = 0;
    this.speed = 0;
    this.lunge = 0;
    this.a = 0;
    if (def.fly) {
      this.x = def.center[0];
      this.z = def.center[1] + def.radius;
      this.y = def.height;
    } else {
      // start w połowie trasy, z dala od gracza
      let best = 0;
      let bd = -1;
      def.path.forEach(([x, z], i) => {
        const d = Math.hypot(x - sys.player.pos.x, z - sys.player.pos.z);
        if (d > bd) {
          bd = d;
          best = i;
        }
      });
      this.i = best;
      [this.x, this.z] = def.path[best];
      this.y = this.#ground(this.x, this.z);
    }
  }

  #ground(x, z) {
    const h = this.w.height(x, z);
    return this.def.swims !== undefined ? Math.max(h, this.def.swims * this.def.scale * 0.62) : h;
  }

  get dist() {
    const p = this.sys.player.pos;
    return Math.hypot(this.x - p.x, this.z - p.z);
  }

  canReach() {
    const { def, sys } = this;
    if (def.fly) return !sys.player.submerged;
    const h = this.w.height(sys.player.pos.x, sys.player.pos.z);
    if (def.kind === 'lis') return h > -0.75 || sys.player.onLog;
    if (def.kind === 'bocian') return h > -1.9 && h < 1.2;
    if (def.kind === 'aligator') return h < 0.45;
    return h < 0.9;
  }

  sees() {
    const { def, sys } = this;
    const pl = sys.player;
    if (pl.shelter) return false;
    let r = def.detect;
    if (pl.defend) r *= pl.S.canSnap ? 0.35 : 0; // schowany żółw jest trudny do wykrycia
    else if (pl.submerged && !def.reflect) r *= 0.6;
    return this.dist < r && this.canReach();
  }

  alert() {
    this.state = 'alert';
    this.timer = P.warning;
    this.sys.onAlert(this);
  }

  retreat(cool = P.retreat) {
    this.state = 'retreat';
    this.cool = cool;
    const p = this.sys.player.pos;
    this.ra = Math.atan2(this.x - p.x, this.z - p.z);
    this.sys.gap = P.globalGap;
    this.sys.active = null;
    if (!this.def.fly) {
      let bd = -1;
      this.def.path.forEach(([x, z], i) => {
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > bd) {
          bd = d;
          this.i = i;
        }
      });
    }
  }

  update(dt, canHunt) {
    this.t += dt;
    const { sys } = this;
    this.lunge = damp(this.lunge, 0, 3.4, dt);
    if (this.state === 'patrol') {
      this.#patrol(dt, 1);
      if (canHunt && !sys.active && sys.gap <= 0 && this.sees()) this.alert();
    } else if (this.state === 'alert') {
      this.timer -= dt;
      this.#hunt(dt);
      const p = sys.player;
      if (p.shelter || this.dist > this.def.detect * 1.7) {
        sys.onEscape(this);
        this.retreat();
      } else if (this.timer <= 0) this.#resolve();
    } else {
      this.cool -= dt;
      this.#patrol(dt, this.cool > P.retreat - 9 ? 2 : 1.15);
      if (this.cool <= 0) this.state = 'patrol';
    }
    this.#pose(dt);
  }

  #resolve() {
    const { sys, def } = this;
    const p = sys.player;
    this.lunge = 1;
    const reach = def.fly ? true : this.dist <= def.attack + p.S.radius && this.canReach();
    if (p.defend) sys.onBlocked(this);
    else if (!reach || (def.fly && !this.canReach())) sys.onEscape(this);
    else sys.onHit(this);
    this.retreat();
  }

  #patrol(dt, k) {
    const { def } = this;
    if (def.fly) {
      this.a += (dt * def.speed * 0.8) / def.radius;
      const cx = def.center[0];
      const cz = def.center[1];
      // powolne przesuwanie kręgu w stronę gracza, po ataku – wyraźne oddalenie
      const p = this.sys.player.pos;
      const away = this.state === 'retreat' ? 1 : 0;
      this.ox = damp(this.ox ?? 0, away ? 0 : (p.x - cx) * 0.75, 0.12, dt);
      this.oz = damp(this.oz ?? 0, away ? 0 : (p.z - cz) * 0.75, 0.12, dt);
      this.R = damp(this.R ?? def.radius, away ? def.radius * 1.9 : def.radius * (0.62 + 0.38 * Math.sin(this.t * 0.11)), 0.35, dt);
      const tx = cx + this.ox + Math.sin(this.a) * this.R;
      const tz = cz + this.oz + Math.cos(this.a) * this.R;
      const g = Math.max(0, this.w.height(this.x, this.z));
      this.#fly(tx, g + def.height + Math.sin(this.t * 0.3) * 1.5 + away * 5, tz, def.speed * (0.9 + (k - 1) * 0.6), dt);
      return;
    }
    const [tx, tz] = def.path[this.i];
    const d = Math.hypot(tx - this.x, tz - this.z);
    if (d < 0.8) this.i = (this.i + 1) % def.path.length;
    const pause = this.state === 'patrol' && Math.sin(this.t * 0.35) > 0.72;
    this.#walk(tx, tz, pause ? 0 : def.speed * k, dt);
  }

  #hunt(dt) {
    const { def, sys } = this;
    const p = sys.player.pos;
    if (def.fly) {
      const k = 1 - clamp(this.timer / P.warning);
      if (k < 0.6) {
        this.a += dt * 1.2;
        const R = 4.6;
        this.#fly(p.x + Math.sin(this.a) * R, p.y + 5.2 - k * 2.4, p.z + Math.cos(this.a) * R, def.speed * 1.35, dt);
      } else this.#fly(p.x, p.y + 1.55, p.z, def.speed * 1.7, dt);
      return;
    }
    const d = this.dist;
    const stop = def.attack * 0.72;
    this.#walk(p.x, p.z, d > stop ? def.chase : 0, dt, true);
  }

  #fly(tx, ty, tz, v, dt) {
    const want = Math.atan2(tx - this.x, tz - this.z);
    this.h ??= want;
    const da = clamp(angleDelta(this.h, want), -1, 1) * 2.4 * dt;
    this.h += da;
    this.bank = damp(this.bank ?? 0, clamp((-da / Math.max(dt, 1e-4)) * 0.38, -0.8, 0.8), 3, dt);
    this.x += Math.sin(this.h) * v * dt;
    this.z += Math.cos(this.h) * v * dt;
    const oy = this.y;
    this.y = damp(this.y, ty, 1.7, dt);
    this.climb = damp(this.climb ?? 0, clamp((this.y - oy) / Math.max(dt, 1e-4) / v, -0.7, 0.7), 4, dt);
    this.speed = v;
  }

  #walk(tx, tz, v, dt, face) {
    const { def } = this;
    const want = Math.atan2(tx - this.x, tz - this.z);
    this.h ??= want;
    if (v > 0 || face) this.h += clamp(angleDelta(this.h, want), -1, 1) * (face ? 4 : 2.4) * dt;
    this.speed = damp(this.speed, v, 4, dt);
    const nx = this.x + Math.sin(this.h) * this.speed * dt;
    const nz = this.z + Math.cos(this.h) * this.speed * dt;
    const c = { x: nx, z: nz };
    this.w.resolve(c, 0.5 * def.scale, this.y, 1.2);
    const h = this.w.height(c.x, c.z);
    if (h > def.minH && h < def.maxH) {
      const moved = Math.hypot(c.x - this.x, c.z - this.z);
      if (moved < this.speed * dt * 0.3 && this.state !== 'alert') this.stuck = (this.stuck ?? 0) + dt;
      else this.stuck = 0;
      this.x = c.x;
      this.z = c.z;
    } else {
      this.stuck = (this.stuck ?? 0) + dt;
      this.speed = damp(this.speed, 0, 8, dt);
    }
    if (this.stuck > 1.2 && this.state !== 'alert') {
      this.i = (this.i + 1) % def.path.length;
      this.stuck = 0;
    }
    this.y = damp(this.y, this.#ground(this.x, this.z), 7, dt);
  }

  #pose(dt) {
    const r = this.model.root;
    const { def } = this;
    const L = this.lunge;
    const fwd = def.fly ? 0 : L * 0.75;
    r.position.set(this.x + Math.sin(this.h ?? 0) * fwd, this.y, this.z + Math.cos(this.h ?? 0) * fwd);
    if (def.fly) {
      r.rotation.set(-(this.climb ?? 0) * 0.9, this.h ?? 0, this.bank ?? 0, 'YXZ');
      this.model.update(this.t, this.state === 'alert' ? 1.7 : 1);
      return;
    }
    r.rotation.set(0, this.h ?? 0, 0);
    const wet = def.swims !== undefined && this.w.height(this.x, this.z) < def.swims * def.scale * 0.62 - 0.05;
    const al = this.state === 'alert' ? 1 - clamp(this.timer / P.warning) : 0;
    this.model.update(this.t, { speed: this.speed / def.scale, swim: wet, lunge: L, crouch: al, peck: Math.max(L, al * 0.12), jaw: Math.max(L, smooth(0.4, 1, al) * 0.7) }, dt);
    if (def.swims !== undefined && wet && this.speed > 0.3) {
      this.rt = (this.rt ?? 0) - dt;
      if (this.rt < 0) {
        this.rt = 0.7;
        this.sys.fx.ring(this.x + Math.sin(this.h) * 1.2, this.z + Math.cos(this.h) * 1.2, 1.7, 1.7);
      }
    }
  }
}

export class PredatorSystem {
  /** cb: { alert, blocked, escape, hit } */
  constructor(world, defs, player, fx, cb) {
    this.w = world;
    this.player = player;
    this.fx = fx;
    this.cb = cb;
    this.gap = P.startGrace;
    this.active = null;
    this.list = defs.map((d) => new Predator(d, world, this));
  }

  onAlert(p) {
    this.active = p;
    this.cb.alert(p.def);
  }

  onBlocked(p) {
    this.cb.blocked(p.def);
  }

  onEscape(p) {
    this.cb.escape(p.def);
  }

  onHit(p) {
    this.cb.hit(p.def);
  }

  /** Kłapnięcie: odstrasza małych intruzów, aligator jest nieustraszony. */
  scare() {
    for (const p of this.list) {
      if (p.dist > CONFIG.snap.scareRange || p.state === 'retreat') continue;
      if (p.def.small) {
        p.retreat();
        return { def: p.def, ok: true };
      }
      if (p.def.fearless) return { def: p.def, ok: false };
    }
    return null;
  }

  update(dt, canHunt) {
    this.gap -= dt;
    for (const p of this.list) p.update(dt, canHunt);
  }
}
