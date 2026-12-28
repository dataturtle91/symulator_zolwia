// Pokarm: instancje, ruch zdobyczy, wyszukiwanie porcji w zasięgu pyska, odrastanie.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { rng, clamp, damp, smooth } from '../core/noise.js';
import { updateShy } from './shy.js';

export class FoodSystem {
  constructor(world, defs, species) {
    this.w = world;
    this.S = species;
    this.items = [];
    this.threat = { x: 0, y: 0, z: 0, pace: 0, silt: 0, hidden: false };
    this.alerted = null; // najbardziej zaniepokojone zwierzę w pobliżu
    this.onFlee = null;
    this.mv = new THREE.Vector3();
    this.meshes = [];
    const r = rng(99);
    for (const d of defs) {
      const m = new THREE.InstancedMesh(d.geo, d.mat, d.items.length);
      m.frustumCulled = false;
      m.castShadow = !d.float;
      m.receiveShadow = true;
      m.instanceMatrix.setUsage(d.move ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage);
      m.name = `pokarm-${d.id}`;
      world.group.add(m);
      this.meshes.push(m);
      d.items.forEach((p, i) => {
        let y = p.y;
        if (y === 'log') y = world.support(p.x, p.z, 5, 99);
        const it = { def: d, mesh: m, i, x: p.x, y, z: p.z, hx: p.x, hy: y, hz: p.z, ry: p.ry ?? r() * 6.28, s: p.s ?? 1, k: 1, alive: true, timer: 0, a: r() * 6.28, t: r() * 20, vis: true };
        this.items.push(it);
        this.#write(it, 0);
      });
      m.instanceMatrix.needsUpdate = true;
    }
    this.m = new THREE.Matrix4();
  }

  #write(it, wob) {
    const m = (this.m ??= new THREE.Matrix4());
    const q = (this.q ??= new THREE.Quaternion());
    const e = (this.e ??= new THREE.Euler());
    const v = (this.v ??= new THREE.Vector3());
    const s = (this.sv ??= new THREE.Vector3());
    m.compose(v.set(it.x, it.y, it.z), q.setFromEuler(e.set(0, it.ry + wob, 0)), s.setScalar(Math.max(1e-4, it.s * it.k)));
    it.mesh.setMatrixAt(it.i, m);
    it.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Punkty za porcję: płochliwa zdobycz jest warta więcej. */
  points(it) {
    return this.S.points + (CONFIG.shy.kinds[it.def.shy]?.bonus ? CONFIG.shy.bonus : 0);
  }

  update(dt, pl) {
    const p = pl.pos;
    const T = this.threat;
    const m = pl.mouth(this.mv);
    T.x = m.x;
    T.y = m.y;
    T.z = m.z;
    T.pace = damp(T.pace, clamp(Math.abs(pl.speed) / this.S.speed.water), 9, dt);
    T.silt = pl.silt;
    T.hidden = pl.defend || !!pl.shelter;
    this.alerted = null;
    for (const it of this.items) {
      if (!it.alive) {
        it.timer -= dt;
        if (it.timer <= 0) {
          it.alive = true;
          it.x = it.hx;
          it.z = it.hz;
          it.y = it.hy;
          it.k = 0.01;
          it.fear = 0;
          it.flee = null;
          it.stamina = 1;
          it.wary = 0;
        }
        continue;
      }
      const grow = it.k < 1;
      if (grow) it.k = Math.min(1, it.k + dt * 1.4);
      const mv = it.def.move;
      const near = (it.x - p.x) ** 2 + (it.z - p.z) ** 2 < 900;
      if (it.def.shy && near && it.k >= 0.6) {
        if (!mv) it.t += dt;
        if (updateShy(it, T, dt, this.w, this.onFlee)) {
          if (mv) it.t += dt;
          if (it.fear > (this.alerted?.fear ?? 0)) this.alerted = it;
          this.#write(it, it.flee && mv?.fish ? Math.sin(it.t * 34) * 0.22 : 0);
          continue;
        }
      }
      if (mv && near) {
        it.t += dt;
        const dx = it.hx - it.x;
        const dz = it.hz - it.z;
        const far = Math.hypot(dx, dz);
        it.a += Math.sin(it.t * 0.7 + it.i) * dt * 0.9;
        if (far > mv.R) {
          const want = Math.atan2(dx, dz);
          it.a += Math.atan2(Math.sin(want - it.a), Math.cos(want - it.a)) * dt * 2.2;
        }
        const go = mv.fish ? 0.6 + 0.4 * Math.sin(it.t * 0.9 + it.i) : Math.max(0, Math.sin(it.t * 0.6 + it.i * 2));
        const v = mv.v * go;
        const nx = it.x + Math.sin(it.a) * v * dt;
        const nz = it.z + Math.cos(it.a) * v * dt;
        const h = this.w.height(nx, nz);
        if (h < mv.depth[1] - 0.12) {
          it.x = nx;
          it.z = nz;
        } else it.a += dt * 3;
        const hh = this.w.height(it.x, it.z);
        let ty = mv.bottom ? hh : mv.low ? clamp(hh + 0.38 + 0.14 * Math.sin(it.t * 0.4 + it.i), -9, mv.depth[1]) : clamp(it.hy + 0.25 * Math.sin(it.t * 0.35), hh + 0.18, mv.depth[1]);
        it.y = damp(it.y, ty, 3, dt);
        it.ry = it.a;
        this.#write(it, mv.fish ? Math.sin(it.t * (6 + 6 * go)) * 0.16 : 0);
      } else if (grow) this.#write(it, 0);
    }
  }

  /** Najbliższy jadalny obiekt przed pyskiem w zasięgu połowy długości pancerza. */
  find(player, mouth, bonus = 0) {
    const reach = this.S.shellLength * CONFIG.food.reachFactor + bonus;
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    let best = null;
    let bd = 1e9;
    for (const it of this.items) {
      if (!it.alive || it.k < 0.6) continue;
      const dx = it.x - mouth.x;
      const dz = it.z - mouth.z;
      if (dx * dx + dz * dz > 4) continue;
      const gap = Math.max(0, Math.hypot(dx, dz) - it.def.r);
      if (gap > reach) continue;
      const top = it.y + (it.def.bite ?? 0.05);
      if (Math.abs(top - mouth.y) > this.S.vReach) continue;
      // przed żółwiem – względem środka ciała
      const bx = it.x - player.pos.x;
      const bz = it.z - player.pos.z;
      const front = (bx * fx + bz * fz) / (Math.hypot(bx, bz) || 1);
      if (front < 0.5) continue;
      const score = gap + (1 - front) * 0.6;
      if (score < bd) {
        bd = score;
        best = it;
      }
    }
    return best;
  }

  eat(it) {
    it.alive = false;
    it.timer = CONFIG.food.respawn;
    it.k = 0;
    it.fear = 0;
    it.flee = null;
    this.#write(it, 0);
  }

  cull(cam, veg) {
    void cam;
    void veg;
    void smooth;
  }
}
