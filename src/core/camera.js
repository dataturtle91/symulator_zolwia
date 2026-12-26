// Kamera trzecioosobowa: podąża nad i za żółwiem, omija przeszkody, płynnie przechodzi pod wodę.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { damp, clamp, angleDelta } from './noise.js';

const C = CONFIG.camera;

export class ChaseCamera {
  constructor(world, aspect) {
    this.cam = new THREE.PerspectiveCamera(C.fov, aspect, 0.12, 900);
    this.world = world;
    this.yaw = 0;
    this.off = C.yawOffset; // odchylenie ustawione myszą
    this.pitch = 0.27;
    this.basePitch = 0.27;
    this.dist = C.distance;
    this.curDist = C.distance;
    this.idle = 99;
    this.raise = 0;
    this.under = 0;
    this.t = new THREE.Vector3();
    this.want = new THREE.Vector3();
    this.first = true;
  }

  snapTo(yaw) {
    this.yaw = yaw;
    this.first = true;
  }

  /** Wolna odległość wzdłuż promienia od punktu nad żółwiem. */
  #free(a, pitch, dist) {
    const cp = Math.cos(pitch);
    const dx = -Math.sin(a) * cp;
    const dy = Math.sin(pitch);
    const dz = -Math.cos(a) * cp;
    const N = 22;
    for (let i = 1; i <= N; i++) {
      const q = 0.45 + ((dist - 0.45) * i) / N;
      if (this.world.solidAt(this.t.x + dx * q, this.t.y + dy * q, this.t.z + dz * q, 0.24)) return Math.max(0.75, q - (dist - 0.45) / N);
    }
    return dist;
  }

  update(dt, input, target) {
    const { pos, heading, speed, submerged, shelter } = target;
    const w = this.world;
    const d = input.drag;
    if (d.dx || d.dy) {
      this.off -= d.dx * 0.0052;
      this.pitch = clamp(this.pitch + d.dy * 0.004, -0.12, 1.15);
      d.dx = d.dy = 0;
      this.idle = 0;
    } else if (!d.active) this.idle += dt;
    if (input.wheel) {
      this.dist = clamp(this.dist * Math.exp(input.wheel * 0.12), C.min, C.max);
      input.wheel = 0;
    }
    // powrót za żółwia, gdy gracz idzie i nie rusza myszą
    if (this.idle > C.recenterDelay && Math.abs(speed) > 0.15) {
      this.off += angleDelta(this.off, C.yawOffset) * (1 - Math.exp(-1.1 * dt));
      this.pitch = damp(this.pitch, this.basePitch, 1.1, dt);
    }
    const k = this.first ? 1 : 1 - Math.exp(-3.6 * dt);
    this.yaw += angleDelta(this.yaw, shelter ? shelter.dir + Math.PI : heading) * k;

    const a = this.yaw + (shelter ? this.off * 0.6 : this.off);
    const ahead = shelter ? 0 : 0.55;
    const tx = pos.x + Math.sin(heading) * ahead * 0.6;
    const tz = pos.z + Math.cos(heading) * ahead * 0.6;
    const ty = pos.y + C.height * (submerged ? 0.72 : 1);
    if (this.first) this.t.set(tx, ty, tz);
    else {
      this.t.x = damp(this.t.x, tx, 9, dt);
      this.t.z = damp(this.t.z, tz, 9, dt);
      this.t.y = damp(this.t.y, ty, 6, dt);
    }
    const dist = shelter ? Math.max(this.dist, submerged ? 3.6 : 5) : this.dist;
    // przy przeszkodzie tuż za żółwiem kamera najpierw się unosi, dopiero potem podjeżdża bliżej
    let hit = 0;
    let raise = 0;
    const need = Math.min(dist, 2.3);
    for (const up of [0, 0.22, 0.44, 0.66, 0.88]) {
      if (this.pitch + up > 1.25) break;
      const h = this.#free(a, this.pitch + up, dist);
      if (h > hit + 0.12) {
        hit = h;
        raise = up;
      }
      if (hit >= need) break;
    }
    this.raise = this.first ? raise : damp(this.raise, raise, raise > this.raise ? 7 : 1.6, dt);
    const pitch = this.pitch + this.raise;
    const cp = Math.cos(pitch);
    const dir = this.want.set(-Math.sin(a) * cp, Math.sin(pitch), -Math.cos(a) * cp);
    hit = Math.min(hit, Math.max(0.9, this.#free(a, pitch, dist)));
    this.curDist = hit < this.curDist || this.first ? damp(this.curDist, hit, this.first ? 999 : 18, dt) : damp(this.curDist, hit, 2.4, dt);
    this.curDist = Math.min(this.curDist, hit + 0.25);
    const p = this.cam.position;
    p.set(this.t.x + dir.x * this.curDist, this.t.y + dir.y * this.curDist, this.t.z + dir.z * this.curDist);
    // teren pod kamerą
    const g = w.height(p.x, p.z) + 0.24;
    if (p.y < g) p.y = g;
    // tafla: kamera trzyma się wyraźnie jednej strony lustra wody
    const L = w.level;
    if (L > -100 && w.height(p.x, p.z) < L + 0.1) {
      const m = 0.17;
      const goal = submerged ? 1 : 0;
      this.under = this.first ? goal : damp(this.under, goal, 5, dt);
      const lo = Math.min(p.y, L - m);
      const hi = Math.max(p.y, L + m);
      const s = this.under;
      p.y = hi + (lo - hi) * (s * s * (3 - 2 * s));
      if (p.y < g) p.y = Math.min(g, L - 0.1);
    } else this.under = damp(this.under, 0, 5, dt);
    // punkt patrzenia nieco nad żółwiem – żółw w dolnej części kadru
    const lift = -0.02 + 0.03 * this.curDist * Math.max(0, 1 - Math.max(0, pitch - 0.3) * 1.6);
    this.cam.lookAt(this.t.x + Math.sin(a) * 0.4, this.t.y + lift, this.t.z + Math.cos(a) * 0.4);
    this.first = false;
  }

  /** 0 nad wodą … 1 pod wodą – płynne przejście koloru. */
  get submersion() {
    const L = this.world.level;
    const p = this.cam.position;
    if (this.world.height(p.x, p.z) > L) return 0;
    return clamp((L + 0.05 - p.y) / 0.16);
  }
}
