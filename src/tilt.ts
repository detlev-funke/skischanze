/** Lage des Handys als Zusatzsteuerung: wie ein Lenkrad kippen = Balance, vor und zurück kippen = Vorlage. */
const RAD = Math.PI / 180;
/** Kippwinkel (Grad) aus den Browserwerten; screen = Drehung des Bildschirms. roll > 0 = rechte Kante tiefer, pitch 0 = aufrecht, 90 = flach. */
export function tiltAngles(beta: number, gamma: number, screen: number) {
  const b = beta * RAD, g = gamma * RAD, a = screen * RAD;
  const dx = Math.cos(b) * Math.sin(g), dy = -Math.sin(b), dz = -Math.cos(b) * Math.cos(g); // Lotrichtung im Gerät
  const sx = dx * Math.cos(a) - dy * Math.sin(a), sy = dx * Math.sin(a) + dy * Math.cos(a);
  return { roll: Math.asin(Math.max(-1, Math.min(1, sx))) / RAD, pitch: Math.atan2(-dz, -sy) / RAD };
}
const soft = (deg: number, full: number) => { const v = Math.max(0, Math.abs(deg) - 1.5) / (full - 1.5); return Math.sign(deg) * Math.min(1, v); };
export type TiltMode = 'off' | 'roll' | 'both';
export class Tilt {
  mode: TiltMode = 'off'; alive = false; private cur = { roll: 0, pitch: 0 }; private zero = { roll: 0, pitch: 0 }; private on = false;
  private ev = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    const t = tiltAngles(e.beta, e.gamma, screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0);
    if (!this.alive) { this.alive = true; this.cur = t; this.zero = { ...t }; return; }
    this.cur.roll += (t.roll - this.cur.roll) * .5; let d = t.pitch - this.cur.pitch; if (d > 180) d -= 360; if (d < -180) d += 360; this.cur.pitch += d * .5;
  };
  private listen() { if (!this.on) { this.on = true; addEventListener('deviceorientation', this.ev); } }
  /** Muss aus einem Tippen heraus aufgerufen werden, weil das iPhone nur dann nach der Erlaubnis fragt. */
  async ask(): Promise<'ok' | 'denied' | 'none'> {
    const D = (window as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } }).DeviceOrientationEvent; if (!D) return 'none';
    if (D.requestPermission) { try { if (await D.requestPermission() !== 'granted') return 'denied'; } catch { return 'denied'; } }
    this.listen(); for (let i = 0; i < 12 && !this.alive; i++) await new Promise(r => setTimeout(r, 100));
    return this.alive ? 'ok' : 'none';
  }
  /** Aktuelle Haltung ist neutral. */
  center() { this.zero = { ...this.cur }; }
  read() {
    if (this.mode === 'off' || !this.alive) return { roll: 0, lean: 0 };
    let p = this.cur.pitch - this.zero.pitch; if (p > 180) p -= 360; if (p < -180) p += 360;
    return { roll: soft(this.cur.roll - this.zero.roll, 24), lean: this.mode === 'both' ? soft(p, 20) : 0 };
  }
}
