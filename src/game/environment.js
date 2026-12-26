// Doba i pogoda: zegary, oświetlenie, niebo, mgła, woda.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { createSky } from '../core/sky.js';
import { REFLECT_LAYER } from '../core/water.js';
import { clamp, smooth, mix } from '../core/noise.js';

const D = CONFIG.day;
export const CYCLE = D.day + D.dusk + D.night;

/** Zegar doby – niezależny od FPS. */
export class Clock {
  constructor() {
    this.t = 0;
    this.day = 1;
    this.weatherT = 0;
    this.weather = 0; // 0 pogodnie, 1 chmury/mgła
  }

  get phase() {
    return this.t < D.day ? 'day' : this.t < D.day + D.dusk ? 'dusk' : 'night';
  }

  get left() {
    return this.phase === 'day' ? D.day - this.t : this.phase === 'dusk' ? D.day + D.dusk - this.t : CYCLE - this.t;
  }

  /** Czas do najbliższej granicy fazy – pozwala nie „przeskoczyć” tyknięć nocy. */
  advance(dt) {
    const ev = [];
    while (dt > 1e-9) {
      const step = Math.min(dt, this.left);
      const before = this.phase;
      ev.push({ phase: before, dt: step });
      this.t += step;
      dt -= step;
      if (this.t >= CYCLE - 1e-7) {
        this.t = 0;
        this.day++;
        ev.push({ dawn: true });
      } else if (this.phase !== before || this.left < 1e-7) {
        if (this.left < 1e-7) this.t += 1e-6;
        ev.push({ change: this.phase });
      }
    }
    return ev;
  }

  tickWeather(dt) {
    this.weatherT += dt;
    if (this.weatherT >= CONFIG.weather.interval) {
      this.weatherT -= CONFIG.weather.interval;
      this.toggleWeather();
      return true;
    }
    return false;
  }

  toggleWeather() {
    this.weather = 1 - this.weather;
  }

  get timeName() {
    if (this.phase === 'night') return 'NOC';
    if (this.phase === 'dusk') return 'ZMIERZCH';
    return this.t < 32 ? 'PORANEK' : this.t < 95 ? 'POŁUDNIE' : 'POPOŁUDNIE';
  }
}

const c = (h) => new THREE.Color(h);
const SUN = { morning: c('#ffdcae'), noon: c('#fff1da'), evening: c('#ffcb88'), dusk: c('#ff8f4c'), night: c('#9dbdf2') };
const STOPS = [
  [0, 'morning'],
  [34, 'noon'],
  [98, 'noon'],
  [133, 'evening'],
  [160, 'dusk'],
  [179, 'night'],
  [190, 'night'],
];
const K_SUN = { morning: 2.9, noon: 3.5, evening: 3.0, dusk: 1.5, night: 0 };
const K_HEMI = { morning: 1.55, noon: 1.8, evening: 1.45, dusk: 1.35, night: 1.2 };

export class Environment {
  constructor(scene, U, env) {
    this.scene = scene;
    this.U = U;
    this.env = env;
    this.sky = createSky();
    this.sky.mesh.layers.enable(REFLECT_LAYER);
    scene.add(this.sky.mesh);
    this.sun = new THREE.DirectionalLight('#fff', 3);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    this.box = 15;
    Object.assign(sc, { left: -this.box, right: this.box, top: this.box, bottom: -this.box, near: 1, far: 90 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.035;
    this.sun.layers.enable(REFLECT_LAYER);
    this.hemi = new THREE.HemisphereLight('#cfe0f0', env.ground, 1);
    this.hemi.layers.enable(REFLECT_LAYER);
    scene.add(this.sun, this.sun.target, this.hemi);
    this.fog = new THREE.FogExp2('#ccd', 0.01);
    scene.fog = this.fog;
    this.pal = {};
    for (const [k, v] of Object.entries(env.sky)) this.pal[k] = { top: c(v[0]), hor: c(v[1]) };
    this.w = 0;
    this.moon = new THREE.Vector3(...env.moon).normalize();
    this.dir = new THREE.Vector3(0, 1, 0);
    this.tint = c(env.fogTint);
    this.underC = c(env.under.color);
    this.gray = c('#8d979d');
    this.top = c('#fff');
    this.hor = c('#fff');
    this.light = c('#fff');
    this.sunC = c('#fff');
    this.tmp = c('#fff');
    this.night = 0;
    this.level = 1;
    this.sun.shadow.mapSize.set(1024, 1024);
  }

  setShadow(size) {
    const s = this.sun.shadow;
    if (s.mapSize.x === size) return;
    s.mapSize.set(size, size);
    s.map?.dispose();
    s.map = null;
  }

  #sample(t) {
    let i = 0;
    while (i < STOPS.length - 2 && t >= STOPS[i + 1][0]) i++;
    const [t0, a] = STOPS[i];
    const [t1, b] = STOPS[i + 1];
    const f = clamp((t - t0) / (t1 - t0));
    this.top.lerpColors(this.pal[a].top, this.pal[b].top, f);
    this.hor.lerpColors(this.pal[a].hor, this.pal[b].hor, f);
    this.sunC.lerpColors(SUN[a], SUN[b], f);
    return { sun: mix(K_SUN[a], K_SUN[b], f), hemi: mix(K_HEMI[a], K_HEMI[b], f) };
  }

  update(dt, clock, focus, under, water, mountains) {
    const { env } = this;
    const t = clock.t;
    this.w += clamp(clock.weather - this.w, -dt / CONFIG.weather.blend, dt / CONFIG.weather.blend);
    const w = this.w;
    const s = this.#sample(t);
    // świt po nocy
    const dawn = clock.day > 1 ? 1 - smooth(0, 6, t) : 0;
    this.night = Math.max(smooth(166, 180, t), dawn);
    const n = this.night;
    if (dawn > 0) {
      this.top.lerp(this.pal.night.top, dawn);
      this.hor.lerp(this.pal.night.hor, dawn);
      s.hemi = mix(s.hemi, K_HEMI.night, dawn);
    }
    // słońce / księżyc
    const el = t < 67 ? mix(0.42, 1.05, smooth(0, 67, t)) : t < 135 ? mix(1.05, 0.36, smooth(60, 135, t)) : mix(0.36, -0.03, (t - 135) / 40);
    const f = clamp(t / 172);
    const az = mix(env.sunAz[0], env.sunAz[1], f);
    const moonK = dawn > 0 ? Math.max(0, dawn - 0.5) * 2 : smooth(173, 181, t);
    const sunK = dawn > 0 ? Math.max(0, 0.5 - dawn) * 2 : smooth(173, 160, t);
    const useMoon = moonK > 0;
    const sunDir = this.dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const L = useMoon ? this.moon : sunDir;
    let I = useMoon ? 2.3 * moonK : s.sun * sunK;
    if (useMoon) this.sunC.copy(SUN.night);
    I *= 1 - w * 0.68;
    const hemiI = s.hemi * (1 - w * 0.06);
    this.level = clamp((I * 0.6 + hemiI) / 3.4 + 0.02);

    // światło ustawione względem gracza, przyciągane do tekseli mapy cieni
    const tex = (this.box * 2) / this.sun.shadow.mapSize.x;
    const fx = Math.round(focus.x / tex) * tex;
    const fz = Math.round(focus.z / tex) * tex;
    this.sun.target.position.set(fx, focus.y, fz);
    const ly = Math.max(L.y, 0.16);
    this.sun.position.set(fx + L.x * 45, focus.y + ly * 45, fz + L.z * 45);
    this.sun.intensity = I * (1 - under * 0.1);
    this.sun.color.copy(this.sunC);
    // chmury szarzeją niebo
    this.gray.set('#93a0a8').multiplyScalar(mix(1, 0.11, n));
    this.top.lerp(this.gray, w * 0.72);
    this.tmp.copy(this.tint).multiplyScalar(mix(mix(0.86, 0.6, smooth(140, 170, t)), 0.12, n));
    if (n > 0.02) this.tmp.lerp(this.pal.night.hor, n * 0.7);
    this.hor.lerp(this.tmp, w * 0.72);
    this.hemi.intensity = hemiI * (1 + under * 0.4);
    this.hemi.color.copy(this.top).lerp(this.hor, 0.55).lerp(this.tmp.set('#ffffff'), 0.32);
    if (n > 0) this.hemi.color.lerp(this.tmp.set('#5f86bd'), n * 0.85);
    this.hemi.groundColor.set(env.ground).multiplyScalar(mix(0.8, 0.42, n));

    // światło ogólne dla wody i cząstek
    this.light.copy(this.sunC).multiplyScalar(I * 0.17).add(this.tmp.copy(this.hemi.color).multiplyScalar(hemiI * 0.36));

    // mgła
    const fd = mix(env.fog[0], env.fog[1], w) * (1 + n * 0.35);
    const uc = this.tmp.copy(this.underC).multiplyScalar(0.2 + 0.95 * this.level);
    if (n > 0) uc.lerp(this.gray.set('#1c4252'), n * 0.45);
    this.fog.color.copy(this.hor).lerp(uc, under);
    this.fog.density = mix(fd, env.under.density, under);

    const k = this.sky.u;
    k.top.value.copy(this.top);
    k.horizon.value.copy(this.hor);
    k.sunDir.value.copy(sunDir);
    k.sunCol.value.copy(useMoon ? SUN.dusk : this.sunC);
    k.glow.value = sunK * (1 - w * 0.75) * mix(0.55, 1.25, smooth(100, 160, t));
    k.moonDir.value.copy(this.moon);
    k.night.value = n * (1 - w * 0.55);
    k.cover.value = mix(0.34, 1.02, w);
    k.cloudCol.value.copy(this.hor).lerp(this.tmp.set('#ffffff'), 0.4 * (1 - n)).multiplyScalar(mix(1.05, mix(0.8, 0.75, n), w));
    k.under.value = under;
    k.underCol.value.copy(this.fog.color);
    k.time.value = this.U.uTime.value;

    this.U.uWind.value = mix(env.wind[0], env.wind[1], w);
    this.U.uSunI.value = clamp(I / 3.2);

    if (water) {
      const u = water.u;
      u.time.value = this.U.uTime.value;
      u.skyTop.value.copy(this.top);
      u.skyHor.value.copy(this.hor);
      u.sunDir.value.copy(L);
      u.sunCol.value.copy(this.sunC).multiplyScalar((I / 3) * (1 - w * 0.7));
      u.light.value.copy(this.light);
      u.ripple.value = 0.16 + this.U.uWind.value * (env.ocean ? 0.42 : 0.3);
      u.waves.value = env.waterOpts.waves ? env.waterOpts.waves * mix(1, 1.7, w) : 0;
      u.fogCol.value.copy(this.fog.color);
      u.fogD.value = this.fog.density;
      u.underCol.value.set(env.waterOpts.underTint).multiplyScalar(0.25 + this.level);
    }
    if (mountains) mountains.color.copy(this.hor).multiplyScalar(0.62).add(this.tmp.set('#5e5d66').multiplyScalar(0.3 * this.level + 0.02));
  }
}
