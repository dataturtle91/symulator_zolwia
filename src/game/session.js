// Jedna wyprawa: scena, stan gry, reguły i HUD. Tworzona po wyborze gatunku, zwalniana przy wyjściu.
import * as THREE from 'three';
import { CONFIG, SPECIES } from '../config.js';
import { sceneUniforms } from '../core/materials.js';
import { createWater, PlanarReflection, REFLECT_LAYER } from '../core/water.js';
import { Effects } from '../core/effects.js';
import { Post } from '../core/post.js';
import { disposeTree } from '../core/geo.js';
import * as T from '../core/textures.js';
import { Input } from '../core/input.js';
import { ChaseCamera } from '../core/camera.js';
import { clamp, damp, angleDelta } from '../core/noise.js';
import { Clock, Environment } from './environment.js';
import { Player } from './player.js';
import { FoodSystem } from './food.js';
import { PredatorSystem } from './predators.js';
import { Fauna } from './fauna.js';
import { Hud } from '../ui/hud.js';
import { ICON } from '../ui/icons.js';
import * as galapagos from '../maps/galapagos.js';
import * as polska from '../maps/polska.js';
import * as ameryka from '../maps/ameryka.js';

const MAPS = { galapagos, polska, ameryka };
const SC = CONFIG.score;

export class Session {
  constructor({ id, renderer, canvas, ui, audio, onMenu, onPause }) {
    this.id = id;
    this.S = SPECIES[id];
    this.renderer = renderer;
    this.audio = audio;
    this.onPause = onPause;
    this.scene = new THREE.Scene();
    this.U = sceneUniforms();
    const m = (this.map = MAPS[id].build(this.scene, this.U));
    const w = (this.world = m.world);
    this.env = new Environment(this.scene, this.U, m.env);
    this.fx = new Effects(this.scene, this.U, {
      level: w.level,
      under: m.env.under.ray ? { rayColor: m.env.under.ray, dust: m.env.under.dust, rayK: m.env.under.rayK } : null,
      mist: m.env.mist,
      fireflies: m.env.fireflies,
    });
    this.water = createWater({ level: w.level, heightTex: w.heightTex, heightSize: w.size, center: [0, 0], ...m.env.waterOpts });
    this.scene.add(this.water.mesh);
    this.refl = m.env.waterOpts.planar ? new PlanarReflection(w.level) : null;
    this.player = new Player(this.S, w, m.start, this.fx);
    this.player.sound = audio;
    this.scene.add(this.player.model.root);
    this.food = new FoodSystem(w, m.foods, this.S);
    this.food.onFlee = (it) => this.#fled(it);
    this.fauna = new Fauna(w, m.fauna);
    this.pred = new PredatorSystem(w, m.predators, this.player, this.fx, {
      alert: (d) => this.#alert(d),
      blocked: (d) => this.#outcome(d, 'obrona'),
      escape: (d) => this.#outcome(d, 'ucieczka'),
      hit: (d) => this.#outcome(d, 'trafienie'),
    });
    this.#shelterIcons();
    this.cam = new ChaseCamera(w, innerWidth / innerHeight);
    this.cam.snapTo(m.start.heading);
    this.input = new Input(canvas);
    this.clock = new Clock();
    this.score = 0;
    this.food0 = 0;
    this.eaten = 0;
    this.nightAcc = 0;
    this.goalDone = false;
    this.target = null;
    this.debug = false;
    this.paused = false;
    this.under = 0;
    this.time = 0;
    this.alarm = null;
    this.mouthV = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.log = []; // zdarzenia – diagnostyka
    this.onMenu = onMenu;
    this.hud = new Hud(ui, this.S, { menu: onMenu, pauza: () => onPause(true), dzwiek: () => this.toggleSound() });
    this.hud.sound(audio.on);
    this.hudT = 0;
    audio.start(m.audio);
    this.shadowTick = 0;
    this.#hud(1);
    this.hud.toast(`Wyprawa: ${this.S.cardTitle.toLowerCase()} – dzień 1`);
  }

  toggleSound() {
    this.audio.unlock();
    this.audio.setOn(!this.audio.on);
    this.hud.sound(this.audio.on);
  }

  #shelterIcons() {
    const tex = T.toTexture(T.shelterIcon(), { repeat: false });
    this.iconMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false, opacity: 0 });
    this.icons = this.world.shelters.map((s) => {
      const p = new THREE.Sprite(this.iconMat);
      p.scale.setScalar(0.75);
      p.position.set(s.x, s.y + 1.75, s.z);
      p.renderOrder = 20;
      p.visible = false;
      this.scene.add(p);
      return p;
    });
    this.mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.toTexture(T.alertIcon(), { repeat: false }), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.mark.renderOrder = 21;
    this.mark.visible = false;
    this.scene.add(this.mark);
    this.glow = new THREE.PointLight('#ffb45e', 0, 6, 1.6);
    this.scene.add(this.glow);
  }

  // ---------------------------------------------------------------- reguły
  addScore(n, label) {
    const before = this.score;
    this.score = Math.max(0, this.score + n);
    const d = this.score - before;
    if (n > 0 || d < 0) this.hud.delta(n > 0 ? n : d, label);
    else if (n < 0) this.hud.delta(0, label);
  }

  #alert(d) {
    this.alarm = d;
    this.audio.warn();
    this.log.push(`alarm:${d.kind}`);
  }

  #outcome(d, res) {
    this.alarm = null;
    this.log.push(`${res}:${d.kind}`);
    if (res === 'trafienie') {
      this.player.model.flinch();
      this.audio.hit();
      this.addScore(-SC.predatorHit, d.name.toLowerCase());
      this.hud.toast(`${d.name} zaskoczył żółwia. Następnym razem przytrzymaj Shift.`.replace('Wydra kanadyjska zaskoczył ', 'Wydra kanadyjska zaskoczyła '), 'zle');
    } else if (res === 'obrona') {
      this.audio.soft();
      this.hud.toast(`Obrona udana. ${d.name} rezygnuje.`, 'dobre');
    } else this.hud.toast(`${d.name} traci cel i odchodzi.`, 'dobre');
  }

  #eat(it, viaSnap) {
    const pl = this.player;
    const loc = pl.toLocal(it);
    this.food.eat(it);
    if (!viaSnap) {
      pl.model.startEat(loc, it.def.color);
      pl.busy = CONFIG.food.eatTime;
    }
    this.audio.crunch();
    if (pl.inWater) this.fx.bubbles({ x: it.x, y: Math.min(it.y + 0.2, -0.05), z: it.z }, 5);
    this.eaten++;
    this.food0++;
    this.log.push(`zjedzono:${it.def.id}`);
    this.addScore(this.food.points(it), it.def.name);
    if (this.food0 === SC.goal) {
      this.audio.good();
      this.hud.toast('Cel dnia osiągnięty. Możesz dalej jeść i zdobywać punkty.', 'dobre');
    }
  }

  /** Zdobycz uciekła: ślad w wodzie i jednorazowa podpowiedź, jak podejść następnym razem. */
  #fled(it) {
    this.log.push(`spłoszone:${it.def.id}`);
    if (it.y < this.world.level - 0.15) {
      this.fx.bubbles({ x: it.x, y: it.y + 0.1, z: it.z }, 4);
      if (it.def.move?.bottom) this.fx.mud({ x: it.x, y: it.y + 0.06, z: it.z }, 4);
    } else if (this.world.height(it.x, it.z) < this.world.level) this.fx.ring(it.x, it.z, 0.9, 1);
    if (this.shyHint) return;
    this.shyHint = true;
    this.hud.toast('Zdobycz Cię zauważyła. Podejdź powoli i od tyłu.');
  }

  /** Wykrzyknik nad zwierzęciem, które znieruchomiało i zaraz ucieknie. */
  #alertMark() {
    const it = this.food.alerted;
    this.mark.visible = !!it && !this.player.shelter;
    if (!it) return;
    this.mark.position.set(it.x, it.y + 0.42, it.z);
    this.mark.scale.setScalar(0.2 + it.fear * 0.12);
    this.mark.material.opacity = 0.35 + it.fear * 0.65;
  }

  #shelterNear() {
    if (this.clock.phase === 'day' || this.player.shelter) return null;
    const p = this.player.pos;
    let best = null;
    let bd = CONFIG.shelter.range;
    for (const s of this.world.shelters) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < bd && Math.abs(s.y - p.y) < CONFIG.shelter.vertical) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  nearestShelter() {
    const p = this.player.pos;
    let best = null;
    let bd = 1e9;
    for (const s of this.world.shelters) {
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return { s: best, d: bd };
  }

  #interact() {
    const pl = this.player;
    if (pl.shelter) {
      pl.leaveShelter();
      this.log.push('wyjście');
      this.hud.toast(this.clock.phase === 'day' ? 'Żółw wychodzi z kryjówki.' : 'Żółw opuszcza schronienie. Na zewnątrz jest chłodno.');
      this.cam.snapTo(pl.heading);
      return;
    }
    const s = this.#shelterNear();
    if (s) {
      if (pl.defend) return;
      pl.enterShelter(s);
      this.nightAcc = 0;
      this.log.push('wejście');
      this.audio.soft();
      return;
    }
    if (pl.defend || pl.busy > 0) return;
    const it = this.target;
    if (it) this.#eat(it, false);
  }

  #snap() {
    const pl = this.player;
    if (pl.shelter || pl.busy > 0 || !pl.snap()) return;
    this.audio.snap();
    this.log.push('kłapnięcie');
    if (pl.inWater) {
      this.fx.bubbles({ x: this.mouthV.x, y: Math.min(this.mouthV.y, -0.08), z: this.mouthV.z }, 9);
      if (!pl.submerged) this.fx.splash(this.mouthV.x, this.mouthV.z, 0.8);
      else this.fx.mud({ x: pl.pos.x, y: pl.pos.y + 0.1, z: pl.pos.z }, 8);
    }
    const it = this.food.find(pl, pl.mouth(this.mouthV), pl.inWater ? 0.35 : 0.12);
    if (it?.def.prey) this.#eat(it, true);
    const r = this.pred.scare();
    if (r?.ok) this.hud.toast(`${r.def.name}: intruz przepłoszony kłapnięciem.`, 'dobre');
    else if (r) this.hud.toast(`${r.def.name} nie boi się kłapnięcia. Przytrzymaj Shift.`, 'zle');
    if (r?.ok && this.alarm === r.def) this.alarm = null;
  }

  key(code) {
    if (code === 'KeyP') return this.onPause(!this.paused);
    if (code === 'Escape') return this.onMenu();
    if (code === 'KeyM') return this.toggleSound();
    if (code === 'F3') {
      this.debug = !this.debug;
      this.hud.show('debug', this.debug);
      return;
    }
    if (this.paused) return;
    if (code === 'KeyE') this.#interact();
    if (code === 'Space' && this.S.canSnap) this.#snap();
    if (this.debug && code === 'F6') {
      this.clock.toggleWeather();
      this.log.push('F6');
    }
    if (this.debug && code === 'F7') this.startDusk();
  }

  startDusk() {
    if (this.clock.phase === 'day') this.clock.t = CONFIG.day.day;
  }

  /** Zdarzenia jednorazowe są zbierane raz na klatkę, niezależnie od liczby podkroków. */
  handleInput() {
    const { p, click } = this.input.take();
    for (const c of p) this.key(c);
    if (click && this.S.mouseEat && !this.paused) {
      // LPM służy tylko do jedzenia – schronienie wymaga E
      const pl = this.player;
      if (!pl.shelter && !pl.defend && pl.busy <= 0 && !this.#shelterNear() && this.target) this.#eat(this.target, false);
    }
  }

  /** Stały krok symulacji. */
  step(dt) {
    this.time += dt;
    this.U.uTime.value += dt;
    if (this.clock.tickWeather(dt)) this.log.push(`pogoda:${this.clock.weather}`);
    for (const e of this.clock.advance(dt)) {
      if (e.dawn) this.#dawn();
      else if (e.change === 'dusk') this.hud.toast('Zapada zmierzch. Poszukaj schronienia.');
      else if (e.change === 'night') {
        this.nightAcc = 0;
        if (!this.player.shelter) this.hud.toast('Noc. Żółw wychładza się poza schronieniem.', 'zle');
      } else if (e.phase === 'night' && !this.player.shelter) {
        this.nightAcc += e.dt;
        while (this.nightAcc >= SC.nightInterval - 1e-6) {
          this.nightAcc -= SC.nightInterval;
          this.addScore(-SC.nightTick, 'wychłodzenie');
          this.audio.chill();
          this.log.push('chłód');
        }
      }
    }
    const pl = this.player;
    pl.update(dt, this.input);
    this.food.update(dt, pl);
    this.pred.update(dt, true);
    this.fauna.focus = pl.pos;
    this.fauna.update(dt, pl);
  }

  #dawn() {
    this.food0 = 0;
    this.nightAcc = 0;
    this.log.push('świt');
    if (this.player.shelter) {
      this.player.leaveShelter();
      this.cam.snapTo(this.player.heading);
    }
    this.hud.toast(`Świt – dzień ${this.clock.day}. Nowy cel: ${SC.goal} porcji.`, 'dobre');
  }

  // ---------------------------------------------------------------- klatka
  /** Aktualizacja obrazu; dt=0 podczas pauzy. */
  frame(dt, q) {
    const pl = this.player;
    this.cam.update(dt, this.input, { pos: pl.pos, heading: pl.heading, speed: pl.speed, submerged: pl.shelter ? pl.shelter.y < this.world.level - 1.2 : pl.submerged, shelter: pl.shelter });
    const cam = this.cam.cam;
    this.under = this.cam.submersion;
    this.target = pl.shelter || pl.defend || pl.busy > 0 ? null : this.food.find(pl, pl.mouth(this.mouthV));
    this.U.uFocus.value.copy(pl.pos);
    this.U.uVeg.value = q.veg;
    this.U.uUnder.value = this.under;
    this.env.update(dt, this.clock, pl.pos, this.under, this.water, this.map.env.mountains);
    pl.model.setGlow(this.env.night * 0.5 + this.under * 0.1);
    this.water.u.body4.value.set(pl.pos.x, pl.pos.y + this.S.bodyHeight * 0.75, pl.pos.z, 1.15);
    this.fx.update(dt, {
      camPos: cam.position,
      yaw: this.cam.yaw,
      under: this.under,
      night: this.env.night,
      fog: this.env.w,
      light: this.env.level,
      sun: this.U.uSunI.value,
      mistCol: this.env.hor,
      viewH: this.renderer.domElement.height,
      rays: q.rays,
    });
    this.world.cull(cam.position, pl.pos, q.veg);
    this.#icons(dt);
    this.#alertMark();
    this.#hud(dt);
    this.audio.update(dt, { weather: this.env.w, night: this.env.night, under: this.under });
  }

  #icons(dt) {
    const vis = this.clock.phase !== 'day';
    this.iconMat.opacity = damp(this.iconMat.opacity, vis ? 1 : 0, 3, dt);
    const on = this.iconMat.opacity > 0.02;
    const p = this.player.pos;
    let best = null;
    let bd = 1e9;
    this.icons.forEach((ic, i) => {
      const s = this.world.shelters[i];
      const d = Math.hypot(s.x - p.x, s.z - p.z);
      ic.visible = on && d < 60 && this.player.shelter !== s;
      ic.scale.setScalar(0.72 * (1 + 0.05 * Math.sin(this.time * 2.4)) * (1 + clamp((d - 8) / 40) * 1.1));
      ic.position.y = Math.max(s.y + 1.75, 0) + 0.05 * Math.sin(this.time * 1.7 + i);
      if (s.y < -1.2) ic.position.y = s.y + 1.75;
      if (d < bd) {
        bd = d;
        best = s;
      }
    });
    if (best) this.glow.position.set(best.x, best.y + 0.95, best.z);
    this.glow.intensity = this.iconMat.opacity * (0.6 + 2.6 * this.env.night) * (bd < 40 ? 1 : 0);
  }

  #screen(x, y, z) {
    this.v.set(x, y, z).project(this.cam.cam);
    if (this.v.z > 1) return null;
    return [(this.v.x * 0.5 + 0.5) * innerWidth, (-this.v.y * 0.5 + 0.5) * innerHeight];
  }

  #hud(dt) {
    const h = this.hud;
    const pl = this.player;
    const ck = this.clock;
    // podpowiedź i celownik – co klatkę, reszta 10×/s
    const sh = this.#shelterNear();
    let prompt = null;
    let pos = null;
    if (!pl.shelter && sh) {
      prompt = `<kbd>E</kbd> Wejdź do schronienia`;
      pos = [sh.x, Math.max(sh.y, pl.pos.y) + 1.15, sh.z];
    } else if (this.target) {
      const d = this.target.def;
      prompt = this.S.canSnap && d.prey ? `<kbd>SPACJA</kbd> Kłapnij <i>/</i> <kbd>E</kbd> Zjedz: ${d.name}` : `<kbd>E</kbd> Zjedz: ${d.name}`;
      pos = [this.target.x, this.target.y + 0.62, this.target.z];
    }
    const sp = pos && this.#screen(...pos);
    if (sp) h.prompt(prompt, clamp(sp[0], 170, innerWidth - 170), clamp(sp[1], 150, innerHeight - 170));
    else h.prompt(null);
    const aim = this.S.canSnap && this.target?.def.prey && !sh ? this.#screen(this.target.x, this.target.y + 0.12, this.target.z) : null;
    if (aim) h.aim(...aim);
    else h.aim();

    this.hudT -= dt || 0.02;
    if (this.hudT > 0) return;
    this.hudT = 0.1;
    h.set('punkty', String(this.score));
    h.set('pokarm', `${this.food0}/${SC.goal}`);
    h.show('cel', this.food0 >= SC.goal);
    const fog = this.id !== 'galapagos';
    const wn = ck.weather ? (fog ? [ICON.mgla, 'Mgła'] : [ICON.chmury, 'Chmury i wiatr']) : ck.phase === 'night' ? [ICON.noc, 'Pogodnie'] : [ICON.slonce, fog ? 'Przejaśnienia' : 'Słonecznie'];
    h.set('pogoda', wn[0] + wn[1]);
    const tn = { NOC: 'Noc', ZMIERZCH: 'Zmierzch', PORANEK: 'Poranek', POŁUDNIE: 'Południe', POPOŁUDNIE: 'Popołudnie' }[ck.timeName];
    h.set('pora', `${tn}, dzień ${ck.day}`);

    // zmierzch / noc
    const dusk = ck.phase !== 'day';
    h.show('zmierzch', dusk && !this.alarm);
    if (dusk) {
      const night = ck.phase === 'night';
      h.set('ikona-doby', night ? ICON.noc : ICON.zmierzch);
      h.set('czas', `${Math.ceil(ck.left)}`);
      this.hud.k.czas.nextElementSibling.textContent !== (night ? 's do świtu' : 's do nocy') && (this.hud.k.czas.nextElementSibling.textContent = night ? 's do świtu' : 's do nocy');
      const { s, d } = this.nearestShelter();
      const inside = !!pl.shelter;
      h.cls('strzalka', 'ukryta', inside);
      if (inside) {
        h.set('odleglosc', 'Bezpieczne schronienie');
        h.set('wskazowka', night ? 'Żółw odpoczywa do świtu' : 'Kryjówka zajęta. [E] – wyjście');
      } else {
        const a = angleDelta(this.cam.yaw + this.cam.off, Math.atan2(s.x - pl.pos.x, s.z - pl.pos.z));
        this.hud.k.strzalka.style.transform = `rotate(${((-a * 180) / Math.PI).toFixed(0)}deg)`;
        h.set('odleglosc', `${s.name[0].toUpperCase()}${s.name.slice(1)}, ${Math.max(1, Math.round(d))} m${pl.pos.y - s.y > CONFIG.shelter.vertical ? ', zanurkuj' : ''}`);
        h.set('wskazowka', night ? `Wychłodzenie: −${SC.nightTick} pkt co ${String(SC.nightInterval).replace('.', ',')} s` : this.S.shelterHint);
      }
      h.cls('zmierzch', 'zimno', night && !inside);
      h.cls('zmierzch', 'bezpiecznie', inside);
    }
    h.cls('chlod', 'widoczny', ck.phase === 'night' && !pl.shelter);

    // alarm
    h.show('alarm', !!this.alarm);
    if (this.alarm) {
      const p = this.pred.active;
      h.set('alarm-t', { myszolow: 'Myszołów krąży nad żółwiem', lis: 'Lis rudy podchodzi', bocian: 'Bocian biały poluje w pobliżu', aligator: 'Aligator zbliża się', wydra: 'Wydra kanadyjska krąży wokół żółwia' }[this.alarm.kind]);
      const how = { galapagos: 'Przytrzymaj Shift, aby schować się w skorupie', polska: pl.inWater ? 'Przytrzymaj Shift, aby zanurkować i ukryć się' : 'Przytrzymaj Shift, aby schować się w pancerz', ameryka: this.alarm.small ? 'Przytrzymaj Shift lub odstrasz ją Spacją' : 'Przytrzymaj Shift i przywrzyj do dna' }[this.id];
      h.set('alarm-o', pl.defend ? 'Trzymaj Shift do końca ataku' : how);
      h.cls('alarm', 'chroniony', pl.defend);
      if (p) this.hud.k['alarm-p'].style.transform = `scaleX(${clamp(p.timer / CONFIG.predator.warning).toFixed(3)})`;
    }

    // stan żółwia
    const [st, so] = this.#state();
    h.set('stan-t', st);
    h.set('stan-o', so);
    h.cls('stan', 'cieplo', pl.bask);
    h.cls('obrona', 'aktywna', pl.defend);
    h.set('obrona-t', pl.defend ? 'Obrona aktywna' : 'Obrona: Shift');
    const set = this.S.hud;
    h.shortcuts(pl.shelter ? [['E', 'Wyjdź ze schronienia']] : dusk && !(this.S.canSwim && pl.inWater) ? set.night : pl.inWater && set.water ? set.water : set.land);

    if (this.debug) {
      const i = this.stats ?? {};
      const p = pl.pos;
      h.set('debug', `<b>Debug (F3)</b><br>FPS: ${i.fps ?? '–'} (${i.ms ?? '–'} ms)<br>Wywołania rysowania: ${i.calls ?? '–'}<br>Trójkąty: ${i.tris ?? '–'} tys.<br>Pozycja: x ${p.x.toFixed(1)}, y ${p.y.toFixed(2)}, z ${p.z.toFixed(1)}<br>Shift: ${pl.defend ? 'wciśnięty' : 'zwolniony'}<br>Pogoda: ${wn[1]}<br>Pora: ${tn}, ${ck.t.toFixed(0)} s<br>Jakość: ${i.quality ?? '–'}<br><kbd>F6</kbd> zmień pogodę<br><kbd>F7</kbd> rozpocznij zmierzch`);
    }
  }

  #state() {
    const p = this.player;
    const id = this.id;
    if (p.shelter) return ['Bezpieczne schronienie', this.clock.phase === 'night' ? 'Żółw śpi' : 'Żółw odpoczywa'];
    if (p.defend) {
      if (id === 'galapagos') return ['W skorupie', 'Głowa i łapy schowane'];
      if (id === 'polska') return p.inWater ? (p.vy < -0.4 ? ['Szybkie nurkowanie', 'Kierunek: dno'] : ['Ukryty w mule', 'Drapieżnik traci cel']) : ['W pancerzu', 'Głowa i łapy schowane'];
      return [p.inWater ? 'Przywarty do dna' : 'Przywarty do błota', 'Trudniejszy do wykrycia'];
    }
    if (p.busy > 0) return ['Je', 'Chrup, chrup'];
    if (p.bask) return ['Wygrzewa się', 'Żółw nabiera ciepła na pniu'];
    if (p.onLog && id === 'polska' && Math.abs(p.speed) < 0.05) return ['Na pniu', 'Zostań w bezruchu, aby się wygrzać'];
    if (p.onLog) return ['Na pniu', 'Wspinaczka'];
    if (p.swim) return p.submerged ? ['Pod wodą', `Głębokość ${Math.max(0, -p.pos.y).toFixed(1).replace('.', ',')} m`] : ['Płynie', 'Przy powierzchni'];
    if (p.inWater) return p.submerged ? ['Na dnie', 'Idzie po mulistym dnie'] : ['Brodzi', 'Płycizna'];
    return Math.abs(p.speed) > 0.08 ? ['Idzie', id === 'galapagos' ? 'Ciężki, spokojny krok' : 'Marsz po lądzie'] : ['Stoi', 'Rozgląda się'];
  }

  renderFrame() {
    const r = this.renderer;
    if (this.refl) this.refl.render(r, this.scene, this.cam.cam, this.water);
    // mapa cieni odświeżana co drugą klatkę – to najdroższy element obrazu na zintegrowanej grafice
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = this.shadowTick++ % 2 === 0;
    if (this.post) this.post.render(r, this.scene, this.cam.cam);
    else r.render(this.scene, this.cam.cam);
  }

  applyQuality(q) {
    this.env.setShadow(q.shadow);
    this.shadowTick = 0;
    this.refl?.setSize(q.reflect);
    if (q.post) this.post ??= new Post(this.world.level);
    else {
      this.post?.dispose();
      this.post = null;
    }
  }

  resize(w, h) {
    this.cam.cam.aspect = w / h;
    this.cam.cam.updateProjectionMatrix();
  }

  dispose() {
    this.input.dispose();
    this.hud.dispose();
    this.audio.stop();
    this.refl?.dispose();
    this.post?.dispose();
    this.env.sun.shadow.map?.dispose();
    this.env.sun.dispose();
    this.renderer.shadowMap.autoUpdate = true;
    this.world.dispose();
    disposeTree(this.scene);
    this.scene.clear();
  }
}
void REFLECT_LAYER;
