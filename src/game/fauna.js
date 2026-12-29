// Fauna neutralna: porusza się lub odpoczywa w swoich miejscach. Nie ma wpływu na punkty ani alarm.
import * as THREE from 'three';
import { REFLECT_LAYER } from '../core/water.js';
import { rng, clamp, damp, smooth, angleDelta } from '../core/noise.js';

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
const V = new THREE.Vector3();
const S = new THREE.Vector3();
const put = (mesh, i, x, y, z, ry, s = 1, rx = 0) => {
  M.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, 0, 'YXZ')), S.set(s, s, s));
  mesh.setMatrixAt(i, M);
};

export class Fauna {
  constructor(world, defs) {
    this.w = world;
    this.t = 0;
    this.r = rng(1234);
    this.list = defs.map((d) => this.#make(d));
  }

  #make(d) {
    const w = this.w;
    const r = this.r;
    const o = { ...d, t: r() * 50, a: d.ry ?? r() * 6.28, sp: 0 };
    if (d.model) {
      const root = d.model.root;
      root.scale.setScalar(d.scale ?? 1);
      w.group.add(root);
      if (d.reflect || d.type === 'krazy') root.traverse((m) => m.layers.enable(REFLECT_LAYER));
      o.root = root;
      if (d.y === 'dno' || d.type === 'chodzi') o.y = w.height(d.x, d.z);
      root.position.set(d.x ?? 0, o.y ?? 0, d.z ?? 0);
      root.rotation.y = o.a;
      if (d.r) o.col = w.addCollider(d.x, d.z, d.r, o.y + 2);
      o.hx = d.x;
      o.hz = d.z;
    } else {
      const n = d.n ?? d.items.length;
      const m = (o.mesh = new THREE.InstancedMesh(d.geo, d.mat, n));
      m.frustumCulled = false;
      m.castShadow = d.type !== 'lawica';
      m.name = `fauna-${d.type}`;
      w.group.add(m);
      if (d.type === 'malowane') {
        m.layers.enable(REFLECT_LAYER);
        d.items.forEach((p, i) => put(m, i, p.x, p.y, p.z, p.ry, 1.25));
      }
      if (d.type === 'lawica') o.f = Array.from({ length: n }, () => ({ a: r() * 0.9, R: r.range(0.72, 1.18), y: r.range(-0.55, 0.55), k: r() * 9, s: r.range(0.8, 1.2) }));
      if (d.type === 'zaby') o.f = d.items.map((p) => ({ x: p.x, z: p.z, a: r() * 6.28, hop: 0, w: r.range(2, 9), hx: p.x, hz: p.z }));
      if (d.type === 'kraby') o.f = d.items.map((p) => ({ x: p.x, z: p.z, a: r() * 6.28, v: 0, w: r.range(0, 4), hx: p.x, hz: p.z, y: 0 }));
    }
    return o;
  }

  /** Wysokość z uwzględnieniem wierzchów skał (kraby). */
  #rockTop(x, z) {
    let h = this.w.height(x, z);
    for (const c of this.w.near(x, z)) {
      const d2 = (c.x - x) ** 2 + (c.z - z) ** 2;
      if (d2 < c.r * c.r && c.top < h + 2) h = Math.max(h, h + (c.top - h) * Math.sqrt(1 - d2 / (c.r * c.r)));
    }
    return h;
  }

  update(dt, player) {
    this.t += dt;
    for (const o of this.list) {
      o.t += dt;
      this[`_${o.type}`](o, dt, player);
    }
  }

  _stoi(o) {
    if (this.#far(o)) return;
    o.model.update(o.t, { speed: 0 }, 0.016);
  }

  #far(o, d = 85) {
    const c = this.focus;
    const v = !c || Math.hypot(o.root.position.x - c.x, o.root.position.z - c.z) < d;
    o.root.visible = v;
    return !v;
  }

  _chodzi(o, dt, player) {
    const p = o.root.position;
    const dx = o.hx - p.x;
    const dz = o.hz - p.z;
    const px = p.x - player.pos.x;
    const pz = p.z - player.pos.z;
    // schodzi żółwiowi z drogi, zanim ten do niego dojdzie
    const flee = Math.hypot(px, pz) < (o.flee ? 5 : 3.4);
    o.flee = flee;
    const go = flee || Math.sin(o.t * 0.23) > 0.1;
    o.sp = damp(o.sp, go ? o.speed * (flee ? 3 : 1) : 0, 2.5, dt);
    let turn = Math.sin(o.t * 0.4) * 0.25;
    if (flee) turn = clamp(angleDelta(o.a, Math.atan2(px, pz)) * 2, -1.6, 1.6);
    else if (Math.hypot(dx, dz) > o.area) turn = clamp(angleDelta(o.a, Math.atan2(dx, dz)), -0.8, 0.8);
    o.turn = damp(o.turn ?? 0, go ? turn : 0, 4, dt);
    o.a += o.turn * dt;
    const c = { x: p.x + Math.sin(o.a) * o.sp * dt, z: p.z + Math.cos(o.a) * o.sp * dt };
    if (o.col) o.col.top = -999; // nie zderzaj się z własną kolizją
    if (this.w.resolve(c, 0.5, p.y, 0.6)) o.a += dt * 1.5;
    p.x = c.x;
    p.z = c.z;
    p.y = damp(p.y, this.w.height(p.x, p.z), 6, dt);
    if (o.col) {
      // kolizja podąża za zwierzęciem w obrębie sąsiednich komórek siatki
      o.col.x = p.x;
      o.col.z = p.z;
      o.col.top = p.y + 0.8;
    }
    o.root.rotation.y = o.a;
    if (!this.#far(o)) o.model.update(o.t, { speed: o.sp / (o.scale ?? 1), turn: o.turn }, dt);
  }

  _krazy(o, dt) {
    o.ph += o.speed * dt;
    const p = o.root.position;
    p.set(o.cx + Math.sin(o.ph) * o.R, o.h + Math.sin(o.t * 0.4) * 1.2, o.cz + Math.cos(o.ph) * o.R);
    o.root.rotation.set(0, o.ph + Math.PI / 2, -0.32, 'YXZ');
    o.model.update(o.t);
  }

  /** Trasa lotu zięby: łuk (krzywa Béziera) nad przeszkodami z miejsca p do nowego lądowiska albo null. */
  #route(o, p, player, scared) {
    const w = this.w;
    const r = this.r;
    const away = Math.atan2(p.x - player.pos.x, p.z - player.pos.z);
    for (let i = 0; i < 20; i++) {
      const a = r() * 6.28;
      const d = Math.sqrt(r()) * 11;
      const x = o.hx + Math.sin(a) * d;
      const z = o.hz + Math.cos(a) * d;
      const L = Math.hypot(x - p.x, z - p.z);
      const dir = Math.atan2(x - p.x, z - p.z);
      if (L < 6 || w.height(x, z) < 0.3 || Math.hypot(player.pos.x - x, player.pos.z - z) < 5) continue;
      if (scared && i < 14 && Math.abs(angleDelta(away, dir)) > 1.3) continue;
      if (w.near(x, z).some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.3)) continue;
      const bend = r.range(-0.6, 0.6);
      const f = { u: 0, L, H: 1.4 + 0.1 * L + i * 0.08, x0: p.x, y0: p.y, z0: p.z, x3: x, y3: w.height(x, z), z3: z };
      f.x1 = p.x + Math.sin(dir + bend) * L * 0.35;
      f.z1 = p.z + Math.cos(dir + bend) * L * 0.35;
      f.x2 = x - Math.sin(dir - bend) * L * 0.35;
      f.z2 = z - Math.cos(dir - bend) * L * 0.35;
      let ok = true;
      for (let u = 0.04; u < 0.98 && ok; u += 0.04) {
        const q = this.#onRoute(f, u);
        const m = u > 0.15 && u < 0.85 ? 0.4 : 0.05;
        ok = q.y > w.height(q.x, q.z) + (m > 0.1 ? 0.4 : -0.05) && !w.near(q.x, q.z).some((c) => q.y < c.top + m && Math.hypot(c.x - q.x, c.z - q.z) < c.r + m && Math.hypot(c.x - p.x, c.z - p.z) > c.r);
      }
      if (ok) return f;
    }
    return null;
  }

  /** Punkt trasy, pochodna pozioma (dx, dz) i udział wysokości przelotowej env. */
  #onRoute(f, u) {
    const v = 1 - u;
    const b = (k) => v * v * v * f[k + 0] + 3 * v * v * u * f[k + 1] + 3 * v * u * u * f[k + 2] + u * u * u * f[k + 3];
    const g = (k) => 3 * (v * v * (f[k + 1] - f[k + 0]) + 2 * v * u * (f[k + 2] - f[k + 1]) + u * u * (f[k + 3] - f[k + 2]));
    const env = smooth(0, 0.36, u) * (1 - smooth(0.55, 1, u));
    return { x: b('x'), z: b('z'), y: f.y0 + (f.y3 - f.y0) * u + f.H * env, dx: g('x'), dz: g('z'), env };
  }

  _zieba(o, dt, player) {
    const p = o.root.position;
    o.wait = (o.wait ?? 2 + this.r() * 5) - dt;
    o.retry = (o.retry ?? 0) - dt;
    const scared = Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 2.4;
    if (!o.fly && o.retry < 0 && (o.wait < 0 || scared)) {
      o.fly = this.#route(o, p, player, scared);
      o.retry = 0.4;
      o.sp = 1.6;
      o.cyc = 0;
    }
    let pitch = 0;
    let bank = 0;
    let flap = 1;
    if (o.fly) {
      const f = o.fly;
      // rozpęd po starcie, hamowanie przed lądowaniem
      o.sp = Math.min(f.u > 0 ? damp(o.sp, 6.2, 2.5, dt) : o.sp, Math.sqrt(0.8 + 9 * (1 - f.u) * f.L));
      const at = this.#onRoute(f, f.u);
      const turn = angleDelta(o.a, Math.atan2(at.dx, at.dz));
      // najpierw obraca się na ziemi w stronę lotu, potem się odbija
      if (f.u > 0 || Math.abs(turn) < 0.5) f.u = Math.min(1, f.u + (o.sp * dt) / Math.max(0.3 * f.L, Math.hypot(at.dx, at.dz)));
      const q = this.#onRoute(f, f.u);
      // lot falisty: seria uderzeń skrzydeł, potem krótki ślizg ze złożonymi
      o.cyc = (o.cyc + dt / 0.8) % 1;
      if (q.env > 0.8 && o.cyc > 0.62) flap = 0;
      const y = q.y - Math.cos((o.cyc - 0.06) * 6.283) * 0.12 * q.env * q.env;
      const vy = dt > 0 ? (y - p.y) / dt : 0;
      p.set(q.x, y, q.z);
      const da = clamp(turn * (1 - Math.exp(-9 * dt)), -9 * dt, 9 * dt);
      o.a += da;
      bank = dt > 0 && f.u > 0 ? -clamp((da / dt) * 0.3, -0.7, 0.7) : 0;
      // tuż przed ziemią unosi pierś i hamuje skrzydłami
      const flare = smooth(0.86, 0.97, f.u);
      pitch = clamp(Math.atan2(vy, o.sp) * 0.8, -0.45, 0.75) * (1 - flare) + 0.6 * flare;
      if (f.u >= 1) {
        o.fly = null;
        o.wait = 4 + this.r() * 8;
      }
    } else p.y = this.w.height(p.x, p.z);
    o.pitch = damp(o.pitch ?? 0, pitch, 9, dt);
    o.bank = damp(o.bank ?? 0, bank, 6, dt);
    o.root.rotation.set(-o.pitch, o.a, o.bank, 'YXZ');
    if (!this.#far(o, 45)) o.model.update(o.t, !!o.fly, dt, flap);
  }

  _plywa(o, dt, player) {
    const p = o.root.position;
    o.a += Math.sin(o.t * 0.33 + o.hx) * 0.35 * dt;
    const look = 1.8;
    if (!o.ok(p.x + Math.sin(o.a) * look, p.z + Math.cos(o.a) * look)) o.a += angleDelta(o.a, Math.atan2(o.hx - p.x, o.hz - p.z)) * dt * 1.6 + dt * 0.4;
    let v = o.speed * (0.6 + 0.4 * Math.sin(o.t * 0.27));
    const d = Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
    if (d < 2.4) {
      o.a += angleDelta(o.a, Math.atan2(p.x - player.pos.x, p.z - player.pos.z)) * dt * 3;
      v = o.speed * 2.4;
    }
    o.sp = damp(o.sp, v, 2, dt);
    const nx = p.x + Math.sin(o.a) * o.sp * dt;
    const nz = p.z + Math.cos(o.a) * o.sp * dt;
    if (o.ok(nx, nz)) {
      p.x = nx;
      p.z = nz;
    }
    p.y = this.w.level;
    o.root.rotation.y = o.a;
    if (!this.#far(o)) o.model.update(o.t);
  }

  _wazka(o, dt) {
    const p = o.root.position;
    o.wait = (o.wait ?? 1) - dt;
    if (o.wait < 0) {
      o.wait = 0.8 + this.r() * 2.4;
      o.tx = o.hx + this.r.range(-3.5, 3.5);
      o.tz = o.hz + this.r.range(-3.5, 3.5);
      o.ty = Math.max(this.w.height(o.tx, o.tz), 0) + this.r.range(0.4, 1.3);
    }
    if (o.tx !== undefined) {
      const dx = o.tx - p.x;
      const dz = o.tz - p.z;
      if (Math.hypot(dx, dz) > 0.2) o.a += angleDelta(o.a, Math.atan2(dx, dz)) * (1 - Math.exp(-6 * dt));
      p.x = damp(p.x, o.tx, 3.2, dt);
      p.z = damp(p.z, o.tz, 3.2, dt);
      p.y = damp(p.y, o.ty + Math.sin(o.t * 3) * 0.05, 3, dt);
    }
    o.root.rotation.y = o.a;
    if (!this.#far(o, 40)) o.model.update(o.t);
  }

  _lawica(o, dt, player) {
    o.ph = (o.ph ?? 0) + dt * 0.11;
    const d = Math.hypot(player.pos.x - o.cx, player.pos.z - o.cz);
    o.push = damp(o.push ?? 0, d < 5 && player.pos.y < -0.8 ? 1 : 0, 1.2, dt);
    o.f.forEach((f, i) => {
      const a = o.ph + f.a;
      const R = o.R * f.R * (1 + 0.12 * Math.sin(o.t * 0.5 + f.k)) * (1 + o.push * 0.25);
      const x = o.cx + Math.sin(a) * R;
      const z = o.cz + Math.cos(a) * R * 0.75;
      const y = clamp(o.y + f.y + Math.sin(o.t * 0.6 + f.k) * 0.12, this.w.height(x, z) + 0.35, -0.45);
      put(o.mesh, i, x, y, z, a + Math.PI / 2 + Math.sin(o.t * 7 + f.k) * 0.13, f.s);
    });
    o.mesh.instanceMatrix.needsUpdate = true;
  }

  _malowane() {}

  _zaby(o, dt, player) {
    let ch = !o.init;
    o.f.forEach((f, i) => {
      f.w -= dt;
      const near = Math.hypot(player.pos.x - f.x, player.pos.z - f.z) < 1.8;
      if (f.hop <= 0 && (f.w < 0 || (near && f.w < 6))) {
        f.a = near ? Math.atan2(f.x - player.pos.x, f.z - player.pos.z) : Math.atan2(f.hx - f.x, f.hz - f.z) + this.r.range(-1.5, 1.5);
        const nx = f.x + Math.sin(f.a) * 0.9;
        const nz = f.z + Math.cos(f.a) * 0.9;
        const h = this.w.height(nx, nz);
        if (h > -0.12 && h < 1.2) f.hop = 1;
        f.w = 3 + this.r() * 8;
      }
      if (f.hop > 0) {
        const q = Math.min(f.hop, dt / 0.42);
        f.hop -= dt / 0.42;
        f.x += Math.sin(f.a) * 0.9 * q;
        f.z += Math.cos(f.a) * 0.9 * q;
        ch = true;
      }
      const j = f.hop > 0 ? Math.sin(f.hop * Math.PI) * 0.4 : 0;
      put(o.mesh, i, f.x, Math.max(-0.05, this.w.height(f.x, f.z)) + j, f.z, f.a, 1.2, -j * 0.8);
    });
    o.init = true;
    if (ch) o.mesh.instanceMatrix.needsUpdate = true;
  }

  _kraby(o, dt, player) {
    o.f.forEach((f, i) => {
      f.w -= dt;
      const near = Math.hypot(player.pos.x - f.x, player.pos.z - f.z) < 2.4;
      if (f.w < 0 || (near && f.v < 0.1)) {
        f.go = near || this.r() < 0.6 ? 1 : 0;
        const home = Math.hypot(f.hx - f.x, f.hz - f.z) > 2.2;
        f.a = near ? Math.atan2(f.x - player.pos.x, f.z - player.pos.z) + 1.57 : home ? Math.atan2(f.hx - f.x, f.hz - f.z) + 1.57 : this.r() * 6.28;
        f.w = 0.6 + this.r() * 2.6;
      }
      f.v = damp(f.v, f.go ? (near ? 1.5 : 0.55) : 0, 8, dt);
      // kraby chodzą bokiem
      const nx = f.x + Math.sin(f.a - 1.57) * f.v * dt;
      const nz = f.z + Math.cos(f.a - 1.57) * f.v * dt;
      if (this.w.height(nx, nz) > -1.1) {
        f.x = nx;
        f.z = nz;
      } else f.w = 0;
      f.y = damp(f.y, this.#rockTop(f.x, f.z), 12, dt);
      put(o.mesh, i, f.x, f.y + Math.abs(Math.sin(o.t * 22 + i)) * 0.012 * f.v, f.z, f.a, 1.5);
    });
    o.mesh.instanceMatrix.needsUpdate = true;
  }
}
