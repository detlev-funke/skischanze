import { noControls, type Controls } from './types';

/** Zwei Touchpoints (links Füße/Ski, rechts Körper) plus Tastatur. */
export class Pad {
  x = 0; y = 0; active = false; private id = -1; private ox = 0; private oy = 0; private knob: HTMLElement; private ring: HTMLElement;
  constructor(public zone: HTMLElement) {
    this.ring = zone.querySelector('.ring')!; this.knob = zone.querySelector('.knob')!;
    zone.addEventListener('pointerdown', e => { if (this.id >= 0) return; e.preventDefault(); this.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch { /* synthetische Ereignisse */ } const r = this.ring.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const near = Math.hypot(e.clientX - cx, e.clientY - cy) < r.width * .7; this.ox = near ? cx : e.clientX; this.oy = near ? cy : e.clientY; if (!near) { this.ring.style.translate = `${e.clientX - cx}px ${e.clientY - cy}px`; } this.active = true; zone.classList.add('on'); this.move(e); });
    zone.addEventListener('pointermove', e => { if (e.pointerId === this.id) this.move(e); });
    const up = (e: PointerEvent) => { if (e.pointerId !== this.id) return; this.reset(); }; zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
  }
  reset() { this.id = -1; this.active = false; this.x = this.y = 0; this.zone.classList.remove('on'); this.ring.style.translate = ''; this.show(0, 0); }
  private move(e: PointerEvent) { const R = this.ring.offsetWidth * .42; let x = (e.clientX - this.ox) / R, y = (this.oy - e.clientY) / R; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } const dz = (v: number) => Math.abs(v) < .08 ? 0 : (v - Math.sign(v) * .08) / .92; this.x = dz(x); this.y = dz(y); this.show(x, y); }
  show(x: number, y: number) { const R = this.ring.offsetWidth * .3; this.knob.style.translate = `${x * R}px ${-y * R}px`; }
}
export class Input {
  keys = new Set<string>(); left: Pad; right: Pad; private jumpQ = false; land: 0 | 1 | 2 = 0; onKey: (k: string) => void = () => { }; look = { x: 0, y: 0 };
  constructor(l: HTMLElement, r: HTMLElement) {
    this.left = new Pad(l); this.right = new Pad(r);
    addEventListener('keydown', e => { if ((e.target as HTMLElement)?.matches?.('input,select,textarea')) return; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && document.body.dataset.mode === 'play') e.preventDefault(); if (!e.repeat) this.onKey(e.code); this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.left.reset(); this.right.reset(); });
  }
  jump() { this.jumpQ = true; }
  reset() { this.jumpQ = false; this.land = 0; this.left.reset(); this.right.reset(); }
  private ax(n: string, p: string) { return (this.keys.has(p) ? 1 : 0) - (this.keys.has(n) ? 1 : 0); }
  private sm = { lx: 0, ly: 0, rx: 0, ry: 0 };
  axes(dt: number) { // Tasten weich einblenden
    const t = { lx: this.ax('KeyA', 'KeyD') || this.left.x, ly: this.ax('KeyS', 'KeyW') || this.left.y, rx: this.ax('ArrowLeft', 'ArrowRight') || this.right.x, ry: this.ax('ArrowDown', 'ArrowUp') || this.right.y }, k = 1 - Math.exp(-dt * 14);
    for (const a of ['lx', 'ly', 'rx', 'ry'] as const) this.sm[a] += (t[a] - this.sm[a]) * k; return this.sm;
  }
  controls(dt: number): Controls {
    const a = this.axes(dt), c = noControls(); c.lean = a.ry; c.roll = a.rx; c.feet = a.ly; c.v = a.lx; c.jump = this.jumpQ; this.jumpQ = false; c.land = this.land; return c;
  }
}
