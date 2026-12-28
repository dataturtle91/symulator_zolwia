// Żółw gracza: ruch po lądzie, kłodach i w wodzie, obrona, wygrzewanie, orientacja ciała.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Turtle } from '../models/turtle.js';
import { REFLECT_LAYER } from '../core/water.js';
import { clamp, damp } from '../core/noise.js';

const FLOAT = 0.4; // zanurzenie przy pływaniu po powierzchni

export class Player {
  constructor(species, world, start, fx) {
    this.S = species;
    this.w = world;
    this.fx = fx;
    this.model = new Turtle(species.id);
    this.model.root.traverse((o) => o.layers.enable(REFLECT_LAYER));
    this.pos = new THREE.Vector3(start.x, 0, start.z);
    this.heading = start.heading;
    this.speed = 0;
    this.turn = 0;
    this.vy = 0;
    this.pitch = 0;
    this.roll = 0;
    this.swim = false;
    this.defend = false;
    this.onLog = false;
    this.still = 0;
    this.bask = false;
    this.snapCd = 0;
    this.silt = 0; // 0..1 – ile mułu leży na pancerzu
    this.lungeV = 0;
    this.busy = 0; // blokada na czas gryzienia
    this.shelter = null;
    this.lastDefend = false;
    this.pos.y = world.support(start.x, start.z, 5, 99);
    this.stepT = 0;
    this.sound = null;
    this.#place();
  }

  get depth() {
    return this.w.level - this.w.height(this.pos.x, this.pos.z);
  }

  /** Grzbiet pancerza pod powierzchnią. */
  get submerged() {
    return this.pos.y + this.S.bodyHeight * 0.95 < this.w.level && this.depth > this.S.bodyHeight + 0.25;
  }

  get inWater() {
    return this.pos.y < this.w.level - 0.12 && this.depth > 0.12;
  }

  mouth(out) {
    const m = this.S.mouth;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const cp = Math.cos(this.pitch);
    return out.set(this.pos.x + s * m.z * cp, this.pos.y + m.y - Math.sin(this.pitch) * m.z, this.pos.z + c * m.z * cp);
  }

  toLocal(p) {
    const dx = p.x - this.pos.x;
    const dz = p.z - this.pos.z;
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    return [dx * c - dz * s, p.y - this.pos.y + Math.sin(this.pitch) * 1.0, dx * s + dz * c];
  }

  enterShelter(s) {
    this.shelter = s;
    this.speed = 0;
    this.defend = false;
    this.bask = false;
  }

  leaveShelter() {
    const s = this.shelter;
    this.shelter = null;
    this.pos.set(s.out.x, 0, s.out.z);
    this.heading = s.dir;
    this.pos.y = this.w.support(s.out.x, s.out.z, s.y + 0.3, 0.8);
    this.vy = 0;
    this.speed = 0;
  }

  snap() {
    if (this.snapCd > 0 || this.defend || this.shelter) return false;
    this.snapCd = CONFIG.snap.cooldown;
    this.model.startSnap();
    if (this.inWater) this.lungeV = CONFIG.snap.lunge;
    return true;
  }

  update(dt, input) {
    const { S, w } = this;
    this.snapCd = Math.max(0, this.snapCd - dt);
    this.busy = Math.max(0, this.busy - dt);
    if (this.shelter) {
      this.#inShelter(dt);
      return;
    }
    const p = this.pos;
    this.defend = input.shift;
    if (this.defend !== this.lastDefend) {
      this.lastDefend = this.defend;
      if (this.defend) this.#defendFx();
    }
    // --- prędkości
    const blocked = this.defend;
    const f = blocked ? 0 : input.forward;
    const tr = blocked ? 0 : input.turn;
    const V = this.swim || (S.canSnap && this.inWater) ? S.speed.water : S.speed.land;
    let goal = f > 0 ? V : f < 0 ? -S.speed.back : 0;
    if (this.busy > 0) goal *= 0.25;
    this.speed += clamp(goal - this.speed, -S.accel * dt * (blocked ? 2.5 : 1), S.accel * dt);
    this.turn = damp(this.turn, tr * S.speed.turn, 7, dt);
    this.heading += this.turn * dt;
    this.lungeV = damp(this.lungeV, 0, 7, dt);

    // --- ruch poziomy
    const v = this.speed + this.lungeV;
    let climbSlow = 1;
    const floorNow = w.support(p.x, p.z, p.y, S.climbStep);
    if (floorNow - p.y > 0.2) climbSlow = 0.35;
    const dx = Math.sin(this.heading) * v * dt * climbSlow;
    const dz = Math.cos(this.heading) * v * dt * climbSlow;
    const x0 = p.x;
    const z0 = p.z;
    if (dx || dz) {
      if (!this.#tryMove(dx, dz) && !this.#tryMove(dx, 0) && !this.#tryMove(0, dz)) {
        this.speed = damp(this.speed, 0, 6, dt);
        this.lungeV = 0;
      }
    }
    const c = { x: p.x, z: p.z };
    if (w.resolve(c, S.radius, p.y, S.bodyHeight)) {
      if (this.#allowed(c.x, c.z, p.x, p.z)) {
        p.x = c.x;
        p.z = c.z;
      } else {
        p.x = x0;
        p.z = z0;
      }
    }
    const real = Math.hypot(p.x - x0, p.z - z0) / Math.max(dt, 1e-5);

    // --- pion
    const floor = w.support(p.x, p.z, p.y, S.climbStep);
    this.onLog = w.onLog;
    const wasSwim = this.swim;
    if (S.canSwim) {
      const top = w.level - FLOAT;
      this.swim = floor < top - 0.03 && p.y <= top + 0.08;
      if (this.swim) {
        let goalV = 0;
        if (this.defend) goalV = -S.speed.hide;
        else if (input.is('KeyC')) goalV = -1.35;
        else if (input.is('Space')) goalV = 1.5;
        else if (p.y > top - 0.35) goalV = clamp((top - p.y) * 2.4, 0, 0.5);
        this.vy = damp(this.vy, goalV, 4, dt);
        p.y += this.vy * dt;
        const bottom = floor - (this.defend ? 0.09 : -0.02);
        if (p.y < bottom) {
          if (this.vy < -0.8) this.fx.mud({ x: p.x, y: floor + 0.15, z: p.z }, 14);
          p.y = Math.max(bottom, p.y);
          this.vy = Math.max(0, this.vy);
        }
        if (p.y > top) {
          p.y = damp(p.y, top, 10, dt);
          this.vy = Math.min(0, this.vy);
        }
      }
    }
    if (!this.swim) {
      const sink = S.canSnap && this.defend ? 0.05 : 0;
      const g = floor - sink;
      if (p.y < g) {
        // wchodzenie – ograniczone tempo zapobiega „przeskokom” na kłodę
        p.y = Math.min(g, p.y + Math.max(1.5 * dt, (g - p.y) * 7 * dt));
        this.vy = 0;
      } else if (p.y - g < 0.1 && this.vy <= 0.01) {
        p.y = damp(p.y, g, 16, dt);
        this.vy = 0;
      } else {
        this.vy -= (this.inWater ? 2.2 : 7.5) * dt;
        const was = p.y;
        p.y = Math.max(g, p.y + this.vy * dt);
        const surf = w.level - 0.15;
        if (was > surf && p.y <= surf && this.depth > 0.35) {
          this.fx.splash(p.x, p.z, 1);
          this.sound?.splash(0.9);
        }
        if (p.y === g) this.vy = 0;
      }
    }
    if (this.swim !== wasSwim && this.swim) this.vy *= 0.35;

    // --- nachylenie ciała
    let tp = 0;
    let tr2 = 0;
    if (this.swim) tp = clamp(-this.vy * 0.26, -0.55, 0.5);
    else {
      const s = Math.sin(this.heading);
      const co = Math.cos(this.heading);
      const e = 0.5;
      const hF = w.support(p.x + s * e, p.z + co * e, p.y, S.climbStep);
      const fl = w.onLog;
      const hB = w.support(p.x - s * e, p.z - co * e, p.y, S.climbStep);
      const lim = this.onLog && (!fl || !w.onLog) ? 0.3 : 0.75;
      tp = clamp(-Math.atan2(hF - hB, 2 * e), -lim, lim);
      if (!this.onLog) {
        const hL = w.height(p.x + co * 0.42, p.z - s * 0.42);
        const hR = w.height(p.x - co * 0.42, p.z + s * 0.42);
        tr2 = clamp(Math.atan2(hL - hR, 0.84), -0.55, 0.55);
      }
    }
    this.pitch = damp(this.pitch, tp, 7, dt);
    this.roll = damp(this.roll, tr2 + (this.swim ? this.turn * 0.12 : 0), 7, dt);

    // --- wygrzewanie
    const moving = Math.abs(this.speed) > 0.05 || Math.abs(this.turn) > 0.08 || this.defend || this.busy > 0;
    this.still = moving ? 0 : this.still + dt;
    this.bask = S.id === 'polska' && this.onLog && p.y > w.level - 0.1 && this.still > CONFIG.bask.delay;

    this.#wake(dt, real);
    this.#settle(dt, floor, real);
    this.model.update(dt, {
      speed: Math.sign(this.speed || 1) * Math.min(Math.abs(this.speed), real + 0.05),
      turn: this.turn,
      swim: this.swim ? 1 : 0,
      defend: this.defend,
      bask: this.bask,
      vy: this.vy,
      ground: this.swim ? null : (fx, fz) => this.#footGround(fx, fz),
    });
    this.#place();
  }

  /** Muł opada na zakopanego żółwia, a potem spłukuje go ruch w wodzie. Na lądzie zasycha i trzyma się dłużej. */
  #settle(dt, floor, real) {
    const p = this.pos;
    this.buried = this.defend && !this.onLog && p.y - floor < 0.02 && (this.inWater || this.S.canSnap);
    if (this.buried) this.silt = Math.min(1, this.silt + dt / 3.5);
    else if (this.silt > 0) {
      const rate = this.inWater ? 0.03 + Math.min(real, 1.5) * 0.07 : 0.008;
      if (this.inWater && real > 0.3 && this.silt > 0.25 && Math.random() < dt * 5 * this.silt)
        this.fx.mud({ x: p.x - Math.sin(this.heading) * 0.35, y: p.y + this.S.bodyHeight * 0.7, z: p.z - Math.cos(this.heading) * 0.35 }, 1);
      this.silt = Math.max(0, this.silt - rate * dt);
    }
    this.model.silt.uSilt.value = this.silt;
  }

  #footGround(fx, fz) {
    const s = Math.sin(this.heading);
    const c = Math.cos(this.heading);
    const x = this.pos.x + c * fx + s * fz;
    const z = this.pos.z - s * fx + c * fz;
    const h = this.w.support(x, z, this.pos.y, 0.5);
    const plane = this.pos.y - Math.sin(this.pitch) * fz + Math.sin(this.roll) * fx;
    return h - plane;
  }

  #allowed(nx, nz, ox, oz) {
    const { S, w, pos: p } = this;
    if (w.logBlocks(nx, nz, p.y, S.bodyHeight, S.climbStep)) return false;
    const h0 = w.height(ox, oz);
    const h1 = w.height(nx, nz);
    const d = Math.hypot(nx - ox, nz - oz) || 1e-6;
    // ostateczne zabezpieczenie za naturalną skarpą na skraju mapy
    if (Math.max(Math.abs(nx), Math.abs(nz)) > 60 && Math.max(Math.abs(nx), Math.abs(nz)) > Math.max(Math.abs(ox), Math.abs(oz))) return false;
    if (!S.canSwim && !S.canSnap && w.level - h1 > S.maxWade && h1 < h0) return false;
    // stromizny blokują marsz (pod wodą też – nie wpływamy w ścianę)
    if (h1 > p.y - 0.15) {
      const e = 0.35;
      const ux = (nx - ox) / d;
      const uz = (nz - oz) / d;
      const up = (w.height(nx + ux * e, nz + uz * e) - w.height(nx - ux * e, nz - uz * e)) / (2 * e);
      if (up > S.maxSlope) return false;
      if (!S.canSwim && !S.canSnap && up < -1.35) return false;
    }
    return true;
  }

  #tryMove(dx, dz) {
    if (!dx && !dz) return false;
    const p = this.pos;
    if (!this.#allowed(p.x + dx, p.z + dz, p.x, p.z)) return false;
    p.x += dx;
    p.z += dz;
    return true;
  }

  #defendFx() {
    if (this.inWater) {
      const m = { x: this.pos.x, y: Math.max(this.pos.y, this.w.height(this.pos.x, this.pos.z)) + 0.12, z: this.pos.z };
      if (this.submerged || this.S.canSnap) this.fx.mud(m, 16);
      if (!this.submerged) this.fx.splash(this.pos.x, this.pos.z, 0.8);
      this.fx.bubbles({ x: this.pos.x, y: this.pos.y + 0.4, z: this.pos.z }, 8);
      this.sound?.splash(0.7);
    } else this.sound?.pop();
  }

  #wake(dt, real) {
    const { pos: p, w } = this;
    this.stepT -= dt * (0.25 + real);
    if (this.stepT > 0) return;
    this.stepT = 0.5;
    if (real < 0.15) {
      if (this.submerged && Math.random() < 0.12) this.fx.bubbles({ x: p.x + Math.sin(this.heading), y: p.y + 0.45, z: p.z + Math.cos(this.heading) }, 2);
      return;
    }
    const near = p.y + this.S.bodyHeight > w.level - 0.05 && p.y < w.level && this.depth > 0.08;
    if (near) this.fx.ring(p.x + Math.sin(this.heading) * 0.35, p.z + Math.cos(this.heading) * 0.35, 1.25, 1.5);
    else if (this.inWater && !this.swim && Math.random() < 0.6) this.fx.mud({ x: p.x - Math.sin(this.heading) * 0.5, y: p.y + 0.08, z: p.z - Math.cos(this.heading) * 0.5 }, 3);
    if (!this.swim) this.sound?.step(this.inWater);
  }

  #inShelter(dt) {
    const s = this.shelter;
    const p = this.pos;
    p.x = damp(p.x, s.inside.x, 2.6, dt);
    p.z = damp(p.z, s.inside.z, 2.6, dt);
    const near = Math.hypot(p.x - s.inside.x, p.z - s.inside.z);
    p.y = damp(p.y, this.w.height(p.x, p.z), 5, dt);
    if (near < 0.7) this.heading += Math.atan2(Math.sin(s.dir - this.heading), Math.cos(s.dir - this.heading)) * (1 - Math.exp(-2.5 * dt));
    this.pitch = damp(this.pitch, 0, 5, dt);
    this.roll = damp(this.roll, 0, 5, dt);
    this.swim = false;
    this.model.update(dt, { speed: near > 0.25 ? 0.9 : 0, turn: 0, swim: 0, defend: near < 0.3, bask: 0 });
    this.#place();
  }

  #place() {
    const r = this.model.root;
    r.position.copy(this.pos);
    r.rotation.set(this.pitch, this.heading, this.roll, 'YXZ');
  }
}
