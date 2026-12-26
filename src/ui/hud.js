// HUD wyprawy. Aktualizuje DOM tylko wtedy, gdy zmienia się treść.
import { ICON } from './icons.js';
import { CONFIG } from '../config.js';

const el = (cls, html = '', tag = 'div') => {
  const e = document.createElement(tag);
  e.className = cls;
  if (html) e.innerHTML = html;
  return e;
};

export class Hud {
  constructor(root, species, actions) {
    this.S = species;
    this.cache = new Map();
    this.root = el(`hud hud-${species.id}`);
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="tablica" aria-label="Wynik">
          <div class="wiersz">${ICON.punkty}<span>Punkty</span><b data-k="punkty">0</b></div>
          <div class="wiersz">${ICON.pokarm}<span>Pokarm</span><b data-k="pokarm">0/${CONFIG.score.goal}</b></div>
          <div class="cel" data-k="cel" hidden>Cel dnia osiągnięty</div>
          <div class="zmiany" data-k="zmiany"></div>
        </div>
        <div class="srodek">
          <div class="schronienie-hud" data-k="zmierzch" hidden>
            <div class="odlicz"><i data-k="ikona-doby"></i><b data-k="czas">45</b><span>s do nocy</span></div>
            <div class="kierunek"><i data-k="strzalka">${ICON.strzalka}</i><span data-k="odleglosc"></span></div>
            <p data-k="wskazowka"></p>
          </div>
          <div class="alarm" data-k="alarm" role="alert" hidden>${ICON.uwaga}<div><b data-k="alarm-t"></b><span data-k="alarm-o"></span></div><i class="pasek"><i data-k="alarm-p"></i></i></div>
        </div>
        <div class="prawa">
          <div class="stan-swiata"><span data-k="pogoda"></span><span data-k="pora"></span></div>
          <button data-a="dzwiek" title="Dźwięk (M)" aria-label="Dźwięk"></button>
          <button data-a="pauza" title="Pauza (P)" aria-label="Pauza">${ICON.pauza}</button>
          <button data-a="menu" class="b-menu" title="Menu (Esc)">${ICON.menu}<span>Menu</span></button>
        </div>
      </div>
      <div class="komunikaty" data-k="komunikaty" aria-live="polite"></div>
      <div class="podpowiedz" data-k="podpowiedz" hidden></div>
      <div class="celownik" data-k="celownik" hidden></div>
      <div class="hud-dol">
        <div class="stan" data-k="stan"><b data-k="stan-t"></b><span data-k="stan-o"></span></div>
        <div class="obrona" data-k="obrona">${ICON.tarcza}<span data-k="obrona-t"></span></div>
        <div class="skroty" data-k="skroty"></div>
      </div>
      <div class="debug" data-k="debug" hidden></div>
      <div class="chlod" data-k="chlod"></div>`;
    root.append(this.root);
    this.k = {};
    this.root.querySelectorAll('[data-k]').forEach((e) => (this.k[e.dataset.k] = e));
    this.onClick = (e) => {
      const b = e.target.closest('[data-a]');
      if (!b) return;
      b.blur();
      actions[b.dataset.a]?.();
    };
    this.root.addEventListener('click', this.onClick);
    this.timers = new Set();
  }

  set(k, html) {
    if (this.cache.get(k) === html) return;
    this.cache.set(k, html);
    this.k[k].innerHTML = html;
  }

  show(k, v) {
    if (this.cache.get(`h${k}`) === v) return;
    this.cache.set(`h${k}`, v);
    this.k[k].hidden = !v;
  }

  cls(k, c, v) {
    const key = `c${k}${c}`;
    if (this.cache.get(key) === v) return;
    this.cache.set(key, v);
    this.k[k].classList.toggle(c, v);
  }

  sound(on) {
    this.root.querySelector('[data-a=dzwiek]').innerHTML = on ? ICON.dzwiek : ICON.cisza;
  }

  #later(f, ms) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      f();
    }, ms);
    this.timers.add(t);
  }

  delta(n, label = '') {
    const e = el(`zmiana ${n >= 0 ? 'plus' : 'minus'}`, `${n >= 0 ? '+' : '−'}${Math.abs(n)}${label ? ` <small>${label}</small>` : ''}`);
    this.k.zmiany.append(e);
    while (this.k.zmiany.children.length > 3) this.k.zmiany.firstChild.remove();
    this.#later(() => e.remove(), 1700);
  }

  toast(text, kind = '') {
    const e = el(`komunikat ${kind}`, text);
    this.k.komunikaty.append(e);
    while (this.k.komunikaty.children.length > 2) this.k.komunikaty.firstChild.remove();
    this.#later(() => e.remove(), 3600);
  }

  prompt(html, x, y) {
    this.show('podpowiedz', !!html);
    if (!html) return;
    this.set('podpowiedz', html);
    this.k.podpowiedz.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }

  aim(x, y) {
    const v = x !== undefined;
    this.show('celownik', v);
    if (v) this.k.celownik.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
  }

  shortcuts(list) {
    this.set('skroty', list.map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join(''));
  }

  dispose() {
    for (const t of this.timers) clearTimeout(t);
    this.root.removeEventListener('click', this.onClick);
    this.root.remove();
  }
}
