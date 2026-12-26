// Punkt wejścia: renderer, jedna pętla animacji, przełączanie menu <-> wyprawa, pauza i jakość.
import '@fontsource/roboto/latin-400.css';
import '@fontsource/roboto/latin-ext-400.css';
import '@fontsource/roboto/latin-500.css';
import '@fontsource/roboto/latin-ext-500.css';
import '@fontsource/roboto-condensed/latin-500.css';
import '@fontsource/roboto-condensed/latin-ext-500.css';
import '@fontsource/roboto-condensed/latin-700.css';
import '@fontsource/roboto-condensed/latin-ext-700.css';
import './ui/style.css';
import * as THREE from 'three';
import { CONFIG, SPECIES } from './config.js';
import { AudioEngine } from './audio/audio.js';
import { Menu } from './ui/menu.js';
import { Session } from './game/session.js';

const canvas = document.getElementById('scena');
const ui = document.getElementById('ui');
const TEST = new URLSearchParams(location.search).has('test');
const Q = CONFIG.quality;
const STEP = 1 / 30;

const store = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* tryb prywatny – ustawienie działa do końca sesji */
    }
  },
};

class App {
  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.12;
    r.info.autoReset = false;
    this.audio = new AudioEngine();
    this.menu = null;
    this.session = null;
    this.last = 0;
    this.loops = 0;
    this.active = 1;
    const m = store.get('zolw-jakosc');
    this.mode = m === null || m === 'auto' ? 'auto' : Math.min(Q.levels.length - 1, Math.max(0, +m || 0));
    this.level = this.mode === 'auto' ? 0 : this.mode;
    this.fps = { n: 0, t: 0, warm: 0, val: 60 };
    this.applyQuality();

    addEventListener('resize', () => this.resize());
    addEventListener('blur', () => this.lostFocus());
    document.addEventListener('visibilitychange', () => document.hidden && this.lostFocus());
    canvas.addEventListener('webglcontextlost', () => this.contextLost());
    canvas.addEventListener('webglcontextrestored', () => this.contextRestored());
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => this.audio.unlock(), { capture: true });
    this.toMenu();
    requestAnimationFrame((t) => this.loop(t));
  }

  get quality() {
    return Q.levels[this.level];
  }

  qualityLabel() {
    return this.mode === 'auto' ? 'automatyczna' : this.quality.name.toLowerCase();
  }

  cycleQuality() {
    this.mode = this.mode === 'auto' ? 0 : this.mode + 1 >= Q.levels.length ? 'auto' : this.mode + 1;
    store.set('zolw-jakosc', String(this.mode));
    if (this.mode !== 'auto') this.level = this.mode;
    this.fps.warm = 0;
    this.applyQuality();
  }

  applyQuality() {
    const q = this.quality;
    // wymagane ograniczenie do 1,5, dodatkowo zmniejszane przez poziom jakości
    const cap = Math.min(window.devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(this.session ? Math.min(cap, q.pixelRatio) : cap);
    this.renderer.setSize(innerWidth, innerHeight);
    this.session?.applyQuality(q);
  }

  resize() {
    this.renderer.setSize(innerWidth, innerHeight);
    this.session?.resize(innerWidth, innerHeight);
    this.menu?.resize();
  }

  // ------------------------------------------------------------ stany
  toMenu() {
    this.closePause();
    if (this.session) {
      this.session.dispose();
      this.session = null;
      this.renderer.renderLists.dispose();
    }
    this.audio.setPaused(false);
    document.body.className = 'w-menu';
    this.applyQuality();
    this.menu = new Menu({
      renderer: this.renderer,
      ui,
      audio: this.audio,
      active: this.active,
      settings: { label: () => this.qualityLabel() },
      onQuality: () => this.cycleQuality(),
      onChoose: (id, i) => this.start(id, i),
    });
    document.fonts?.ready.then(() => this.menu?.measure());
  }

  start(id, i) {
    if (this.lost) return;
    this.active = i;
    this.audio.unlock();
    const cover = document.createElement('div');
    cover.className = 'wczytywanie';
    cover.innerHTML = `<div><b>${SPECIES[id].cardTitle}</b><span>Przygotowuję mapę: ${SPECIES[id].location}</span><i></i></div>`;
    ui.append(cover);
    this.busy = true;
    // dwie klatki na pokazanie planszy, potem synchroniczne budowanie mapy
    requestAnimationFrame(() => requestAnimationFrame(() => {
      this.menu.dispose();
      this.menu = null;
      const t0 = performance.now();
      this.session = new Session({ id, renderer: this.renderer, canvas, ui, audio: this.audio, onMenu: () => (this.wantMenu = true), onPause: (v) => this.pause(v) });
      document.body.className = 'w-grze';
      this.applyQuality();
      this.session.resize(innerWidth, innerHeight);
      this.session.frame(0.016, this.quality);
      this.renderer.info.reset();
      this.session.renderFrame();
      this.buildMs = performance.now() - t0;
      this.fps.warm = 0;
      this.busy = false;
      this.last = performance.now();
      canvas.focus();
      cover.classList.add('znika');
      setTimeout(() => cover.remove(), 450);
      if (!document.hasFocus() && !TEST) this.pause(true);
    }));
  }

  pause(v, auto = false) {
    const s = this.session;
    if (!s || s.paused === v || (!v && this.lost)) return;
    s.paused = v;
    s.input.reset();
    this.audio.setPaused(v);
    if (!v) {
      this.closePause();
      this.fps.warm = 0;
      canvas.focus();
      return;
    }
    const p = (this.pauseEl = document.createElement('div'));
    p.className = 'pauza';
    p.innerHTML = `<div class="okno" role="dialog" aria-label="Pauza">
      <h2>Pauza</h2>
      <p>${auto ? 'Okno gry straciło fokus. Wyprawa czeka na Ciebie.' : 'Czas, pogoda i zwierzęta stoją w miejscu.'}</p>
      <button data-a="wznow" class="glowny">Wróć do wyprawy <kbd>P</kbd></button>
      <button data-a="dzwiek"></button>
      <button data-a="jakosc"></button>
      <button data-a="menu">Zakończ wyprawę <kbd>Esc</kbd></button>
      <dl>${s.S.hud[s.S.hud.water ? 'water' : 'land'].map(([k, t]) => `<div><dt><kbd>${k}</kbd></dt><dd>${t}</dd></div>`).join('')}
        <div><dt><kbd>PPM</kbd></dt><dd>Obrót kamery</dd></div><div><dt><kbd>Kółko</kbd></dt><dd>Przybliżenie</dd></div>
      </dl></div>`;
    const paint = () => {
      p.querySelector('[data-a=dzwiek]').textContent = `Dźwięk: ${this.audio.on ? 'włączony' : 'wyłączony'}`;
      p.querySelector('[data-a=jakosc]').textContent = `Jakość obrazu: ${this.qualityLabel()}`;
    };
    paint();
    p.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'wznow') this.pause(false);
      if (a === 'dzwiek') s.toggleSound();
      if (a === 'jakosc') this.cycleQuality();
      if (a === 'menu') this.wantMenu = true;
      if (a === 'dzwiek' || a === 'jakosc') paint();
    });
    ui.append(p);
    p.querySelector('.glowny').focus();
  }

  closePause() {
    this.pauseEl?.remove();
    this.pauseEl = null;
  }

  lostFocus() {
    const s = this.session;
    if (!s) return;
    s.input.reset();
    if (!s.paused) this.pause(true, true);
  }

  /** Reset sterownika grafiki: ekran jest pusty, więc wyprawa musi czekać. */
  contextLost() {
    this.lost = true;
    this.session?.input.reset();
    this.pause(true);
    if (this.lostEl) return;
    const p = (this.lostEl = document.createElement('div'));
    p.className = 'pauza';
    p.innerHTML = `<div class="okno" role="alertdialog" aria-label="Przerwa w wyświetlaniu obrazu">
      <h2>Karta graficzna przerwała pracę</h2>
      <p>Obraz zwykle wraca sam po chwili. Jeśli nie wróci, odśwież stronę. Wyprawa zacznie się wtedy od nowa.</p>
      <button class="glowny">Odśwież stronę</button></div>`;
    p.querySelector('button').addEventListener('click', () => location.reload());
    ui.append(p);
  }

  contextRestored() {
    this.lost = false;
    this.lostEl?.remove();
    this.lostEl = null;
    // w trybie automatycznym lżejsze ustawienia po awarii
    if (this.mode === 'auto' && this.level < Q.levels.length - 1) this.level++;
    this.fps.warm = 0;
    this.applyQuality();
    this.pauseEl?.querySelector('.glowny').focus();
  }

  // ------------------------------------------------------------ pętla
  loop(t) {
    this.loops++;
    requestAnimationFrame((n) => this.loop(n));
    const raw = Math.max(0, (t - this.last) / 1000);
    this.last = t;
    if (this.busy || this.lost) return;
    if (this.wantMenu) {
      this.wantMenu = false;
      if (this.session) this.toMenu();
    }
    const dt = Math.min(raw, 0.25);
    this.renderer.info.reset();
    if (this.menu) {
      this.menu.frame(Math.min(dt, 0.05));
      return;
    }
    const s = this.session;
    if (!s) return;
    s.handleInput();
    if (this.wantMenu) return;
    if (s.paused) {
      s.frame(0, this.quality);
      s.renderFrame();
      return;
    }
    if (!this.manual) this.advance(dt);
    s.frame(this.manual ? 0.016 : dt, this.quality);
    s.renderFrame();
    this.#measure(raw, s);
  }

  /** Symulacja w podkrokach ≤ 1/30 s – wynik nie zależy od FPS. */
  advance(dt) {
    const n = Math.max(1, Math.ceil(dt / STEP - 1e-6));
    for (let i = 0; i < n; i++) this.session.step(dt / n);
  }

  #measure(raw, s) {
    const f = this.fps;
    f.n++;
    f.t += raw;
    f.warm += raw;
    if (f.t < 0.5) return;
    f.val = f.n / f.t;
    const i = this.renderer.info.render;
    s.stats = { fps: f.val.toFixed(0), ms: ((1000 * f.t) / f.n).toFixed(1), calls: i.calls, tris: Math.round(i.triangles / 1000), quality: this.quality.name };
    f.n = f.t = 0;
    if (this.mode !== 'auto' || f.warm < 2.5) return;
    f.low = f.val < Q.minFps ? (f.low ?? 0) + 1 : 0;
    if (f.low >= 4 && this.level < Q.levels.length - 1) {
      this.level++;
      f.low = 0;
      f.warm = 0;
      this.applyQuality();
    }
  }
}

const app = new App();
if (TEST) window.__zolw = { app, THREE, CONFIG };
