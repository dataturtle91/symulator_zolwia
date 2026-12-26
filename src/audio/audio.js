// Dźwięk w całości syntezowany w Web Audio: ambient trzech biomów i efekty interakcji.
import { clamp } from '../core/noise.js';

const R = Math.random;
const rr = (a, b) => a + R() * (b - a);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.on = true;
    this.paused = false;
    this.biome = null;
    this.stats = { ambients: 0 };
    this.s = { weather: 0, night: 0, under: 0, speed: 0 };
  }

  /** Wywoływane przy pierwszej interakcji użytkownika. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC());
      this.master = c.createGain();
      this.master.gain.value = this.on ? 0.8 : 0;
      const comp = c.createDynamicsCompressor();
      this.master.connect(comp).connect(c.destination);
      this.sfx = c.createGain();
      this.sfx.connect(this.master);
      const len = c.sampleRate * 4;
      this.white = c.createBuffer(1, len, c.sampleRate);
      this.brown = c.createBuffer(1, len, c.sampleRate);
      const w = this.white.getChannelData(0);
      const b = this.brown.getChannelData(0);
      let l = 0;
      for (let i = 0; i < len; i++) {
        w[i] = R() * 2 - 1;
        l = (l + 0.02 * w[i]) / 1.02;
        b[i] = l * 3.5;
      }
      // wygładzenie szwu pętli
      for (let i = 0; i < 2000; i++) {
        const k = i / 2000;
        w[len - 2000 + i] = w[len - 2000 + i] * (1 - k) + w[i] * k;
        b[len - 2000 + i] = b[len - 2000 + i] * (1 - k) + b[i] * k;
      }
    }
    if (!this.paused && this.ctx.state === 'suspended') this.ctx.resume();
    if (this.want && !this.biome) this.start(this.want);
  }

  setOn(v) {
    this.on = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  setPaused(v) {
    this.paused = v;
    if (!this.ctx) return;
    if (v) this.ctx.suspend();
    else this.ctx.resume();
  }

  // ------------------------------------------------------------ ambient
  start(biome) {
    this.stop();
    this.want = biome;
    if (!this.ctx) return;
    const c = this.ctx;
    const a = { nodes: [], out: c.createGain(), lp: c.createBiquadFilter(), next: 0, biome };
    a.lp.type = 'lowpass';
    a.lp.frequency.value = 18000;
    a.out.gain.value = 0;
    a.out.gain.linearRampToValueAtTime(1, c.currentTime + 1.6);
    a.lp.connect(a.out).connect(this.master);
    this.biome = a;
    this.stats.ambients++;
    a.wind = this.#loop(a, this.white, 'bandpass', 420, 0.6, 0);
    if (biome === 'ocean') {
      a.surf = this.#loop(a, this.brown, 'lowpass', 520, 0.3, 0.17);
      a.hiss = this.#loop(a, this.white, 'bandpass', 2600, 0.5, 0.02);
      this.#lfo(a, a.surf.g.gain, 0.105, 0.1);
      this.#lfo(a, a.hiss.g.gain, 0.105, 0.016);
      this.#lfo(a, a.surf.g.gain, 0.063, 0.045);
    } else {
      a.leaves = this.#loop(a, this.white, 'highpass', biome === 'forest' ? 3200 : 2400, 0.3, 0.012);
      this.#lfo(a, a.leaves.g.gain, 0.17, 0.007);
      a.water = this.#loop(a, this.brown, 'lowpass', 240, 0.4, biome === 'swamp' ? 0.14 : 0.07);
    }
    a.deep = this.#loop(a, this.brown, 'lowpass', 160, 0.7, 0);
  }

  #loop(a, buf, type, f, q, g) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = f;
    fl.Q.value = q;
    const gn = c.createGain();
    gn.gain.value = g;
    s.connect(fl).connect(gn).connect(a.lp);
    s.start(0, R() * 3);
    a.nodes.push(s);
    return { s, f: fl, g: gn };
  }

  #lfo(a, param, hz, depth) {
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.value = hz;
    g.gain.value = depth;
    o.connect(g).connect(param);
    o.start();
    a.nodes.push(o);
  }

  stop() {
    this.want = null;
    const a = this.biome;
    if (!a) return;
    this.biome = null;
    this.stats.ambients--;
    const c = this.ctx;
    a.out.gain.cancelScheduledValues(c.currentTime);
    a.out.gain.setTargetAtTime(0, c.currentTime, 0.08);
    for (const n of a.nodes) n.stop(c.currentTime + 0.5);
    setTimeout(() => a.out.disconnect(), 700);
  }

  update(dt, s) {
    Object.assign(this.s, s);
    const a = this.biome;
    if (!a || this.paused) return;
    const c = this.ctx;
    const t = c.currentTime;
    a.wind.g.gain.setTargetAtTime((a.biome === 'ocean' ? 0.02 + s.weather * 0.16 : 0.015 + s.weather * 0.02) * (1 - s.under * 0.9), t, 1.2);
    a.wind.f.frequency.setTargetAtTime(330 + s.weather * 220 + Math.sin(t * 0.4) * 110, t, 0.8);
    a.lp.frequency.setTargetAtTime(s.under > 0.5 ? 480 : a.biome !== 'ocean' && s.weather > 0.5 ? 6500 : 18000, t, 0.12);
    a.deep.g.gain.setTargetAtTime(s.under * 0.4, t, 0.2);
    a.next -= dt;
    if (a.next > 0) return;
    this[`_${a.biome}`](a, s);
  }

  // Pojedyncze głosy – planowane rzadko, zależnie od pory dnia i pogody
  _ocean(a, s) {
    a.next = rr(2.5, 7);
    if (s.night > 0.5) {
      if (R() < 0.5) this.#cricket(a, 3100, 0.012);
    } else if (R() < 0.6) this.#chirp(a, rr(2600, 3600), 3 + ((R() * 3) | 0), 0.03);
    else this.#gull(a);
  }

  _forest(a, s) {
    if (s.night > 0.5) {
      a.next = rr(0.5, 1.6);
      if (R() < 0.6) this.#cricket(a, rr(3900, 4400), 0.014);
      else if (R() < 0.3) this.#hoot(a);
      else this.#croak(a, rr(260, 330), 0.045, 5);
      return;
    }
    a.next = rr(0.7, 3) * (1 + s.weather);
    const q = R();
    if (q < 0.45) this.#chirp(a, rr(2400, 5200), 2 + ((R() * 6) | 0), 0.04);
    else if (q < 0.65) this.#whistle(a);
    else if (q < 0.72) this.#cuckoo(a);
    else if (q < 0.86) this.#croak(a, rr(280, 360), 0.03, 4);
    else this.#quack(a);
  }

  _swamp(a, s) {
    a.next = rr(0.35, 1.4) * (s.night > 0.5 ? 0.6 : 1);
    const q = R();
    if (q < 0.34) this.#bull(a);
    else if (q < 0.62) this.#croak(a, rr(420, 700), 0.035, 3 + ((R() * 4) | 0));
    else if (q < 0.86) this.#cricket(a, rr(4600, 5600), 0.013);
    else if (s.night < 0.5) this.#chirp(a, rr(1800, 2800), 3, 0.03);
    else this.#hoot(a);
  }

  #voice(out, type, t0, f, g, attack, dur, pan = 0) {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type;
    const gn = c.createGain();
    gn.gain.setValueAtTime(0, t0);
    gn.gain.linearRampToValueAtTime(g, t0 + attack);
    gn.gain.exponentialRampToValueAtTime(0.0002, t0 + dur);
    for (const [k, v] of f) k === 0 ? o.frequency.setValueAtTime(v, t0) : o.frequency.exponentialRampToValueAtTime(v, t0 + k);
    let last = o.connect(gn);
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      last = last.connect(p);
    }
    last.connect(out);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
    return o;
  }

  #chirp(a, f, n, g) {
    const p = rr(-0.8, 0.8);
    let t = this.ctx.currentTime + 0.02;
    const v = g * rr(0.35, 1);
    for (let i = 0; i < n; i++) {
      const k = rr(0.85, 1.2);
      const d = rr(0.05, 0.12);
      this.#voice(a.lp, 'sine', t, [[0, f * k], [d * 0.5, f * k * rr(1.1, 1.5)], [d, f * k * 0.85]], v, 0.01, d, p);
      t += d + rr(0.02, 0.09);
    }
  }

  #whistle(a) {
    const f = rr(1700, 2600);
    const p = rr(-0.8, 0.8);
    let t = this.ctx.currentTime + 0.02;
    for (const [k, d] of [[1, 0.22], [1.25, 0.16], [0.9, 0.34]]) {
      this.#voice(a.lp, 'sine', t, [[0, f * k], [d, f * k * 0.92]], 0.028, 0.03, d, p);
      t += d + 0.04;
    }
  }

  #cuckoo(a) {
    const t = this.ctx.currentTime + 0.02;
    const p = rr(-0.8, 0.8);
    for (let i = 0; i < 3; i++) {
      this.#voice(a.lp, 'sine', t + i * 1.15, [[0, 690], [0.2, 680]], 0.02, 0.03, 0.26, p);
      this.#voice(a.lp, 'sine', t + i * 1.15 + 0.36, [[0, 550], [0.3, 540]], 0.02, 0.03, 0.4, p);
    }
  }

  #gull(a) {
    const p = rr(-0.9, 0.2);
    let t = this.ctx.currentTime + 0.02;
    for (let i = 0; i < 3; i++) {
      this.#voice(a.lp, 'triangle', t, [[0, 900], [0.08, 1350], [0.3, 820]], 0.02, 0.04, 0.34, p);
      t += rr(0.35, 0.5);
    }
  }

  #cricket(a, f, g) {
    const p = rr(-0.9, 0.9);
    const t = this.ctx.currentTime + 0.02;
    const n = 8 + ((R() * 14) | 0);
    for (let i = 0; i < n; i++) this.#voice(a.lp, 'sine', t + i * 0.055, [[0, f]], g, 0.008, 0.035, p);
  }

  #croak(a, f, g, n) {
    const p = rr(-0.9, 0.9);
    let t = this.ctx.currentTime + 0.02;
    for (let i = 0; i < n; i++) {
      this.#voice(a.lp, 'sawtooth', t, [[0, f * 0.8], [0.05, f], [0.12, f * 0.75]], g * 0.55, 0.02, 0.14, p);
      this.#voice(a.lp, 'square', t, [[0, f * 2.02], [0.12, f * 1.7]], g * 0.16, 0.02, 0.11, p);
      t += rr(0.15, 0.2);
    }
  }

  #bull(a) {
    const t = this.ctx.currentTime + 0.02;
    const p = rr(-0.9, 0.9);
    const v = rr(0.05, 0.13);
    this.#voice(a.lp, 'sawtooth', t, [[0, 95], [0.18, 128], [0.75, 104]], v * 0.7, 0.12, 0.85, p);
    this.#voice(a.lp, 'triangle', t, [[0, 190], [0.18, 250], [0.75, 205]], v, 0.12, 0.8, p);
  }

  #hoot(a) {
    const t = this.ctx.currentTime + 0.02;
    const p = rr(-0.9, 0.9);
    for (const [o, d] of [[0, 0.3], [0.5, 0.16], [0.74, 0.55]]) this.#voice(a.lp, 'sine', t + o, [[0, 400], [d, 370]], 0.03, 0.05, d, p);
  }

  #quack(a) {
    let t = this.ctx.currentTime + 0.02;
    const p = rr(-0.8, 0.8);
    for (let i = 0; i < 3; i++) {
      this.#voice(a.lp, 'sawtooth', t, [[0, 420], [0.1, 300]], 0.018, 0.015, 0.14, p);
      t += 0.2;
    }
  }

  // ------------------------------------------------------------ efekty
  #ready() {
    return this.ctx && !this.paused && this.on && this.ctx.state === 'running';
  }

  #noise(t0, { type = 'bandpass', f = 1000, f1, q = 1, g = 0.3, attack = 0.004, dur = 0.12, buf }) {
    const c = this.ctx;
    const s = c.createBufferSource();
    s.buffer = buf ?? this.white;
    const fl = c.createBiquadFilter();
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t0);
    if (f1) fl.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const gn = c.createGain();
    gn.gain.setValueAtTime(0, t0);
    gn.gain.linearRampToValueAtTime(g, t0 + attack);
    gn.gain.exponentialRampToValueAtTime(0.0003, t0 + dur);
    s.connect(fl).connect(gn).connect(this.sfx);
    s.start(t0, R() * 3, dur + 0.05);
  }

  crunch() {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime;
    for (let b = 0; b < 3; b++)
      for (let i = 0; i < 6; i++) this.#noise(t + 0.18 + b * 0.24 + i * rr(0.008, 0.02), { f: rr(1100, 3600), q: 2.4, g: rr(0.6, 1.7) * (1 - b * 0.22), dur: rr(0.025, 0.06) });
  }

  snap() {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime + 0.1;
    this.#noise(t - 0.09, { f: 500, f1: 1500, q: 0.8, g: 0.1, attack: 0.05, dur: 0.1 });
    this.#noise(t, { type: 'highpass', f: 1500, q: 0.7, g: 0.75, attack: 0.001, dur: 0.055 });
    this.#voice(this.sfx, 'square', t, [[0, 420], [0.06, 85]], 0.4, 0.001, 0.09);
    this.#voice(this.sfx, 'sine', t, [[0, 170], [0.12, 60]], 0.6, 0.001, 0.16);
  }

  pop() {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime;
    this.#voice(this.sfx, 'sine', t, [[0, 210], [0.05, 470], [0.09, 380]], 0.17, 0.004, 0.11);
    this.#noise(t, { f: 700, q: 1.2, g: 0.05, dur: 0.07 });
  }

  splash(k = 1) {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime;
    this.#noise(t, { type: 'lowpass', f: 2600, f1: 380, q: 0.5, g: 0.28 * k, attack: 0.012, dur: 0.42 });
    for (let i = 0; i < 4; i++) this.#voice(this.sfx, 'sine', t + 0.06 + i * rr(0.03, 0.07), [[0, rr(300, 520)], [0.06, rr(700, 1100)]], 0.055 * k, 0.005, 0.08);
  }

  step(wet) {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime;
    if (wet) this.#noise(t, { type: 'lowpass', f: 900, f1: 300, q: 0.6, g: 0.045, attack: 0.03, dur: 0.2 });
    else this.#noise(t, { type: 'lowpass', f: rr(300, 420), q: 0.7, g: 0.07, attack: 0.012, dur: 0.12 });
  }

  warn() {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime;
    for (const o of [0, 0.24]) {
      this.#voice(this.sfx, 'triangle', t + o, [[0, 330], [0.18, 311]], 0.16, 0.02, 0.24);
      this.#voice(this.sfx, 'sine', t + o, [[0, 165]], 0.14, 0.02, 0.26);
    }
  }

  hit() {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime;
    this.#voice(this.sfx, 'sine', t, [[0, 150], [0.25, 55]], 0.45, 0.004, 0.3);
    this.#noise(t, { type: 'lowpass', f: 700, q: 0.6, g: 0.2, dur: 0.18 });
  }

  good() {
    if (!this.#ready()) return;
    const t = this.ctx.currentTime;
    [523, 659, 784].forEach((f, i) => this.#voice(this.sfx, 'sine', t + i * 0.1, [[0, f]], 0.09, 0.015, 0.4));
  }

  soft() {
    if (!this.#ready()) return;
    this.#voice(this.sfx, 'sine', this.ctx.currentTime, [[0, 520], [0.08, 560]], 0.05, 0.01, 0.12);
  }

  chill() {
    if (!this.#ready()) return;
    this.#voice(this.sfx, 'sine', this.ctx.currentTime, [[0, 880], [0.3, 590]], 0.06, 0.02, 0.4);
  }

  get running() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  level(v) {
    return clamp(v);
  }
}
