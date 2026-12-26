// Klawiatura i mysz. Nasłuchiwanie jest zakładane na czas wyprawy i zdejmowane w dispose().
const PREVENT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'F3', 'F6', 'F7', 'Tab']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.down = new Set();
    this.pressed = [];
    this.drag = { active: false, dx: 0, dy: 0 };
    this.wheel = 0;
    this.click = false;
    this.off = [];
    const on = (t, e, f, o) => {
      t.addEventListener(e, f, o);
      this.off.push(() => t.removeEventListener(e, f, o));
    };
    on(window, 'keydown', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.repeat || this.down.has(e.code)) return;
      this.down.add(e.code);
      this.pressed.push(e.code);
    });
    on(window, 'keyup', (e) => this.down.delete(e.code));
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    on(canvas, 'mousedown', (e) => {
      if (e.button === 2) this.drag.active = true;
      if (e.button === 0) this.click = true;
    });
    on(window, 'mouseup', (e) => {
      if (e.button === 2) this.drag.active = false;
    });
    on(window, 'mousemove', (e) => {
      if (!this.drag.active) return;
      this.drag.dx += e.movementX;
      this.drag.dy += e.movementY;
    });
    on(canvas, 'wheel', (e) => {
      e.preventDefault();
      this.wheel += Math.sign(e.deltaY);
    }, { passive: false });
  }

  is(...codes) {
    return codes.some((c) => this.down.has(c));
  }

  get forward() {
    return (this.is('KeyW', 'ArrowUp') ? 1 : 0) - (this.is('KeyS', 'ArrowDown') ? 1 : 0);
  }

  get turn() {
    return (this.is('KeyA', 'ArrowLeft') ? 1 : 0) - (this.is('KeyD', 'ArrowRight') ? 1 : 0);
  }

  get shift() {
    return this.is('ShiftLeft', 'ShiftRight');
  }

  /** Zwraca i czyści zdarzenia jednorazowe. */
  take() {
    const p = this.pressed;
    const click = this.click;
    this.pressed = [];
    this.click = false;
    return { p, click };
  }

  reset() {
    this.down.clear();
    this.pressed.length = 0;
    this.click = false;
    this.drag.active = false;
    this.drag.dx = this.drag.dy = 0;
    this.wheel = 0;
  }

  dispose() {
    for (const f of this.off) f();
    this.off.length = 0;
  }
}
