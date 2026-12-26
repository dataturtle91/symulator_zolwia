// Ekran wyboru gatunku: karty DOM nad dioramami 3D.
import { SPECIES, SPECIES_ORDER } from '../config.js';
import { MenuScene } from './menu3d.js';
import { ICON } from './icons.js';

const ROWS = (s) => [
  ['Lokacja', s.location],
  ['Styl', s.style],
  ['Poziom', s.level],
  ['Sterowanie', s.controls],
];

export class Menu {
  constructor({ renderer, ui, audio, onChoose, settings, onQuality, active = 1 }) {
    this.active = active;
    this.onChoose = onChoose;
    this.scene = new MenuScene(renderer, SPECIES_ORDER);
    const r = (this.root = document.createElement('div'));
    r.className = 'menu';
    r.innerHTML = `
      <header><h1>Symulator żółwia: wybór gatunku</h1><p>Wybierz swojego żółwia i wyrusz na spokojną wyprawę</p></header>
      <main>${SPECIES_ORDER.map((id, i) => {
        const s = SPECIES[id];
        return `<section class="wybor" data-i="${i}">
          <div class="diorama"></div>
          <article class="karta">
            <h2>${s.cardTitle} <span>${s.cardRegion}</span></h2>
            <dl>${ROWS(s).map(([k, v]) => `<div><dt>${k}:</dt><dd>${v}</dd></div>`).join('')}</dl>
          </article>
          <button class="wybierz" data-i="${i}">Wybierz</button>
        </section>`;
      }).join('')}</main>
      <footer>
        <div class="lewa"><button data-a="dzwiek" aria-label="Dźwięk" title="Dźwięk (M)"></button><button data-a="jakosc" title="Jakość obrazu"></button></div>
        <div class="legenda"><kbd>A</kbd><kbd>D</kbd> lub mysz: wybór <i></i> <kbd>Enter</kbd> start</div>
      </footer>`;
    ui.append(r);
    this.cards = [...r.querySelectorAll('.wybor')];
    this.dio = [...r.querySelectorAll('.diorama')];
    const snd = r.querySelector('[data-a=dzwiek]');
    const qual = r.querySelector('[data-a=jakosc]');
    const paint = () => {
      snd.innerHTML = audio.on ? ICON.dzwiek : ICON.cisza;
      qual.innerHTML = `Jakość: ${settings.label()}`;
    };
    paint();
    const sound = () => {
      audio.setOn(!audio.on);
      paint();
    };
    this.off = [];
    const on = (t, e, f) => {
      t.addEventListener(e, f);
      this.off.push(() => t.removeEventListener(e, f));
    };
    on(r, 'click', (e) => {
      const a = e.target.closest('[data-a]');
      if (a) {
        a.blur();
        if (a.dataset.a === 'dzwiek') sound();
        else {
          onQuality();
          paint();
        }
        return;
      }
      const c = e.target.closest('.wybor');
      if (!c) return;
      const i = +c.dataset.i;
      this.select(i);
      if (e.target.closest('.wybierz')) this.choose();
    });
    on(r, 'pointermove', (e) => {
      const c = e.target.closest?.('.wybor');
      if (c && e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.select(+c.dataset.i);
    });
    on(window, 'keydown', (e) => {
      if (e.repeat) return;
      if (['KeyA', 'ArrowLeft'].includes(e.code)) this.select((this.active + 2) % 3);
      else if (['KeyD', 'ArrowRight'].includes(e.code)) this.select((this.active + 1) % 3);
      else if (['Enter', 'NumpadEnter'].includes(e.code)) {
        if (e.target.closest?.('footer')) return;
        e.preventDefault();
        const b = e.target.closest?.('.wybierz');
        if (b) this.select(+b.dataset.i);
        this.choose();
      } else if (e.code === 'KeyM') sound();
    });
    this.select(active);
    this.measure();
  }

  select(i) {
    this.active = i;
    this.cards.forEach((c, k) => c.classList.toggle('aktywna', k === i));
  }

  choose() {
    if (this.done) return;
    this.done = true;
    this.onChoose(SPECIES_ORDER[this.active], this.active);
  }

  measure() {
    this.rects = this.dio.map((d) => {
      const b = d.getBoundingClientRect();
      return { x: b.left, y: b.top, w: b.width, h: b.height };
    });
  }

  resize() {
    this.measure();
  }

  frame(dt) {
    this.scene.update(dt, this.active);
    this.scene.render(this.rects);
  }

  dispose() {
    for (const f of this.off) f();
    this.root.remove();
    this.scene.dispose();
  }
}
