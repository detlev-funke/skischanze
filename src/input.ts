import { Tilt } from './tilt';
import { noControls, type Controls } from './types';

/** Zwei Touchpoints (links Füße/Ski, rechts Körper) plus Tastatur. */
export class Pad {
  x = 0; y = 0; active = false; private id = -1; private ox = 0; private oy = 0; /** Absprung scharf: schnell nach oben schieben oder neu antippen löst aus. */ armed = false; onJump: () => void = () => { }; /** Landung scharf: schnell nach unten ziehen löst aus. */ pull = false; onPull: (t: number) => void = () => { }; private tr: [number, number][] = []; private knob: HTMLElement; private ring: HTMLElement;
  constructor(public zone: HTMLElement) {
    this.ring = zone.querySelector('.ring')!; this.knob = zone.querySelector('.knob')!;
    zone.addEventListener('pointerdown', e => { if (this.id >= 0) return; e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* synthetische Ereignisse */ } const r = this.ring.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const near = Math.hypot(e.clientX - cx, e.clientY - cy) < r.width * .7; this.ox = near ? cx : e.clientX; this.oy = near ? cy : e.clientY; if (!near) { this.ring.style.translate = `${e.clientX - cx}px ${e.clientY - cy}px`; } this.active = true; zone.classList.add('on'); this.tr = []; this.move(e); if (this.armed) this.fire(e); });
    zone.addEventListener('pointermove', e => { if (e.pointerId !== this.id) return; this.move(e); const y = (this.oy - e.clientY) / (this.ring.offsetWidth * .42), t = e.timeStamp; this.tr.push([t, y]); while (this.tr.length > 1 && t - this.tr[0][0] > 160) this.tr.shift(); if (this.armed && y - Math.min(...this.tr.map(q => q[1])) > .45) this.fire(e); if (this.pull && Math.max(...this.tr.map(q => q[1])) - y > .5) { this.pull = false; this.onPull(t); this.recenter(e); } });
    const up = (e: PointerEvent) => { if (e.pointerId !== this.id) return; this.reset(); }; zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
  }
  reset() { this.id = -1; this.armed = this.pull = false; this.active = false; this.x = this.y = 0; this.zone.classList.remove('on'); this.ring.style.translate = ''; this.show(0, 0); }
  private move(e: PointerEvent) { const R = this.ring.offsetWidth * .42; let x = (e.clientX - this.ox) / R, y = (this.oy - e.clientY) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } const dz = (v: number) => Math.abs(v) < .08 ? 0 : (v - Math.sign(v) * .08) / .92; this.x = dz(x); this.y = dz(y); this.show(x, y); }
  /** Absprung melden und den Touchpoint unter dem Daumen neu zentrieren, damit der Flug neutral beginnt. */
  private fire(e: PointerEvent) { this.armed = false; this.onJump(); this.recenter(e); }
  private recenter(e: PointerEvent) { const r = this.zone.querySelector('.ring')!.getBoundingClientRect(), t = this.ring.style.translate.split(' ').map(parseFloat); this.ox = e.clientX; this.oy = e.clientY; this.ring.style.translate = `${(t[0] || 0) + e.clientX - r.left - r.width / 2}px ${(t[1] || 0) + e.clientY - r.top - r.height / 2}px`; this.tr = []; this.move(e); }
  show(x: number, y: number) { const R = this.ring.offsetWidth * .3; this.knob.style.translate = `${x * R}px ${-y * R}px`; }
}
export class Input {
  keys = new Set<string>(); left: Pad; right: Pad; tilt = new Tilt(); private jumpQ = false; land: 0 | 1 | 2 = 0; onKey: (k: string) => void = () => { }; look = { x: 0, y: 0 };
  constructor(l: HTMLElement, r: HTMLElement) {
    this.left = new Pad(l); this.right = new Pad(r); this.right.onJump = () => this.jump();
    // Rechts runter = Telemark, beide runter = beidbeinig; der zweite Daumen darf bis 0,25 s später kommen
    this.right.onPull = t => { this.pulled.r = t; this.land = t - this.pulled.l < 250 ? 2 : 1; }; this.left.onPull = t => { this.pulled.l = t; if (t - this.pulled.r < 250) this.land = 2; };
    addEventListener('keydown', e => { if ((e.target as HTMLElement)?.matches?.('input,select,textarea')) return; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && document.body.dataset.mode === 'play') e.preventDefault(); if (!e.repeat) this.onKey(e.code); this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.left.reset(); this.right.reset(); });
  }
  private pulled = { l: -1e9, r: -1e9 };
  /** Landung in den Touchpoints: scharf schalten und grün färben, wenn der Moment passt. */
  landHint(on: boolean, hot: boolean) { for (const p of [this.left, this.right]) { p.zone.classList.toggle('land', on); p.zone.classList.toggle('hot', on && hot); p.pull = on; } }
  jump() { this.jumpQ = true; }
  /** k: null = kein Absprung möglich, sonst Zeit bis zum besten Moment (s). */
  jumpHint(t: number | null, done: boolean) { const z = this.right.zone, on = t !== null; z.classList.toggle('jump', on); z.classList.toggle('did', done); z.classList.toggle('hot', on && !done && Math.abs(t) < .09); this.right.armed = on && !done && t < 1.1; return on; }
  reset() { this.jumpQ = false; this.land = 0; this.pulled = { l: -1e9, r: -1e9 }; this.left.reset(); this.right.reset(); }
  private ax(n: string, p: string) { return (this.keys.has(p) ? 1 : 0) - (this.keys.has(n) ? 1 : 0); }
  private sm = { lx: 0, ly: 0, rx: 0, ry: 0 };
  axes(dt: number) { // Tasten weich einblenden
    const t = { lx: this.ax('KeyA', 'KeyD') || this.left.x, ly: this.ax('KeyS', 'KeyW') || this.left.y, rx: this.ax('ArrowLeft', 'ArrowRight') || this.right.x, ry: this.ax('ArrowDown', 'ArrowUp') || this.right.y }, k = 1 - Math.exp(-dt * 14);
    for (const a of ['lx', 'ly', 'rx', 'ry'] as const) this.sm[a] += (t[a] - this.sm[a]) * k; return this.sm;
  }
  controls(dt: number): Controls {
    const a = this.axes(dt), c = noControls(); const k = this.tilt.read(), cl = (v: number) => Math.max(-1, Math.min(1, v)); c.lean = cl(a.ry + k.lean); c.roll = cl(a.rx + k.roll); c.feet = a.ly; c.v = a.lx; c.jump = this.jumpQ; this.jumpQ = false; c.land = this.land; return c;
  }
}
