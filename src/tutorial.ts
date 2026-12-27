/** Einführung in die Steuerung: ein Übungssprung, der in Anlauf und Luft anhält, bis jede Bewegung ausprobiert ist. Ohne Darstellung. */
import { FALL_LINE, inrunAt } from './hill';
import { AOA_BODY, DT, LAND_LEAD, type Jump } from './physics';
import type { Controls } from './types';

export type Dir = 'u' | 'd' | 'l' | 'r' | 'lr' | '';
export interface Step {
  id: string; title: string; text: string; /** Tasten am Computer. */ key: string; pad: '' | 'L' | 'R'; dir: Dir;
  /** Blick: von der Seite, von hinten oder normale Kamera. */ view: '' | 'side' | 'back'; /** Der Springer bleibt an der Stelle, die Haltung reagiert weiter. */ hold: boolean;
}
const S = (id: string, title: string, text: string, key: string, pad: Step['pad'], dir: Dir, view: Step['view'] = '', hold = false): Step => ({ id, title, text, key, pad, dir, view, hold });
export const STEPS: Step[] = [
  S('start', 'Auf dem Balken', 'Im Wettkampf wartest du auf die grüne Ampel und den Trainer mit der Fahne. Jetzt ist frei: Tippe auf „Los“.', 'Leertaste', '', ''),
  S('hocke', 'Tiefe Hocke', 'Zieh den linken Daumen nach unten und halte ihn. In der tiefen Hocke wirst du schneller.', 'S', 'L', 'd', 'side', true),
  S('spur', 'Gleichgewicht', 'Der rechte Daumen ist dein Körper. Schieb ihn einmal nach links und einmal nach rechts. So hältst du dich in der Spur.', 'Pfeil links, rechts', 'R', 'lr', 'back', true),
  S('sprung', 'Absprung', 'Der rechte Punkt wird rot und ein Ring zieht sich zusammen. Liegt er genau auf dem Rand, schieb den Daumen schnell nach oben.', 'Leertaste', 'R', 'u'),
  S('hoch', 'Skispitzen hoch', 'Linker Daumen nach oben: Du ziehst die Fußspitzen an. Die Ski tragen mehr, aber zu viel bremst dich.', 'W', 'L', 'u', 'side', true),
  S('tief', 'Skispitzen tief', 'Linker Daumen nach unten: Du streckst die Füße. Das bremst weniger, aber zu viel nimmt dir den Auftrieb.', 'S', 'L', 'd', 'side', true),
  S('auf', 'V öffnen', 'Linker Daumen nach rechts: Die Ski gehen weiter auseinander. Ein offenes V trägt dich weiter.', 'D', 'L', 'r', 'back', true),
  S('zu', 'V schließen', 'Linker Daumen nach links: Die Ski gehen zusammen, bis fast zum H-Stil. Das trägt weniger.', 'A', 'L', 'l', 'back', true),
  S('vor', 'Nach vorn legen', 'Rechter Daumen nach oben: Du legst dich flach über die Ski. Das macht schnell, aber zu weit vorn überschlägst du dich.', 'Pfeil hoch', 'R', 'u', 'side', true),
  S('rück', 'Aufrichten', 'Rechter Daumen nach unten: Der Körper kommt hoch und bremst. Das brauchst du, wenn du zu weit vorn bist.', 'Pfeil runter', 'R', 'd', 'side', true),
  S('seite', 'Seitlich ausgleichen', 'Rechter Daumen nach links und nach rechts. Damit fängst du Seitenwind ab.', 'Pfeil links, rechts', 'R', 'lr', 'back', true),
  S('grün', 'Im Grünen bleiben', 'Unten siehst du deine Lage. Der weiße Punkt ist dein Körper, der gelbe Balken sind deine Ski. Halte beide im Grünen. Loslassen ist erlaubt.', '', '', '', '', true),
  S('landung', 'Telemark', 'Gleich werden beide Punkte erst blau, dann grün. Zieh bei Grün den rechten Daumen schnell nach unten. Ziehst du beide, landest du beidbeinig und sicherer.', 'Leertaste oder X', 'R', 'd'),
  S('stehen', 'Stehen bleiben', 'Halte den rechten Daumen ruhig in der Mitte, bis die rote Sturzlinie hinter dir liegt.', '', '', ''),
  S('bremsen', 'Bremsen', 'Rechter Daumen nach unten bremst. Schräg zur Seite wird daraus ein Bremsschwung.', 'Pfeil runter', 'R', 'd'),
];
const REF = ['a', 'wind', 'g', 'r', 'events', 'result'];
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export class Tutorial {
  i = 0; /** 0..1 Fortschritt des Schritts. */ progress = 0; /** Rückmeldung nach einem Fehlversuch. */ note = ''; done = false; retries = 0;
  private held = 0; private side = { l: 0, r: 0 }; private pos: Record<string, any> | null = null; private snap: Record<string, any> | null = null; private tries = 0; private phase = 'gate'; private lastTtg = 99;
  get step() { return STEPS[this.i]; }
  /** Tempo der Simulation: vor Absprung und Landung Zeitlupe. */
  speed(j: Jump) {
    if (this.step.hold && this.pos) return 1;
    if (j.phase === 'inrun') return this.step.id === 'sprung' && j.timeToLip < 2.4 ? .4 : 1.5;
    if (j.phase === 'flight') return this.step.id === 'landung' ? (j.timeToGround < LAND_LEAD + 1 ? .4 : 1.2) : .8;
    return this.step.id === 'bremsen' ? .7 : 1;
  }
  next() { this.i = Math.min(STEPS.length - 1, this.i + 1); this.progress = this.held = 0; this.side = { l: 0, r: 0 }; this.note = ''; this.tries = 0; if (!this.step.hold) this.pos = null; }
  private keep(j: Jump) { const o: Record<string, any> = {}; for (const [k, v] of Object.entries(j)) if (!REF.includes(k) && typeof v !== 'function') o[k] = v && typeof v === 'object' ? { ...v } : v; return o; }
  private back(j: Jump, s: Record<string, any>) { for (const [k, v] of Object.entries(s)) (j as any)[k] = v && typeof v === 'object' ? { ...v } : v; j.events.length = 0; this.phase = j.phase; }
  private again(j: Jump, note: string) { if (!this.snap || this.tries >= 4) return false; this.tries++; this.retries++; this.back(j, this.snap); this.note = note; return true; }

  /** Nach jedem Rechenschritt aufrufen. */
  after(j: Jump, c: Controls) {
    const st = this.step, was = this.phase; this.phase = j.phase;
    if (st.id === 'start') { if (j.phase === 'inrun') this.next(); return; }
    if (st.hold) {
      const ready = j.phase === 'inrun' ? j.phaseT > 1.1 : j.phase === 'flight' && j.phaseT > 1.5; if (!this.pos) { if (!ready) return; this.pos = this.keep(j); }
      const p = this.pos; for (const k of ['d', 'v', 's', 'y', 'x', 'vs', 'vy', 'vx', 'phaseT', 'height', 'acc']) (j as any)[k] = k === 'acc' ? { ...p[k] } : p[k];
      if (j.phase === 'inrun') { const q = inrunAt(j.d); j.s = q.s; j.y = q.y; j.bal = clamp(j.bal, -.7, .7); j.latBal = clamp(j.latBal, -.8, .8); }
      else { const g = j.aoaBody - j.body; j.body = clamp(j.body, AOA_BODY - 22 - g, AOA_BODY + 30 - g); j.ski = clamp(j.ski, -20, 34); j.roll = clamp(j.roll, -32, 32); j.landing = 0; }
      const x = st.pad === 'L' ? c.v : c.roll, y = st.pad === 'L' ? c.feet : c.lean, on = .4;
      if (st.dir === 'lr') { if (x < -on) this.side.l += DT; if (x > on) this.side.r += DT; this.progress = (Math.min(.5, this.side.l) + Math.min(.5, this.side.r)); }
      else if (st.dir === '') { const d = j.dev; this.held = Math.max(Math.abs(d.lean), Math.abs(d.feet), Math.abs(d.roll)) < 1 ? this.held + DT : 0; this.progress = this.held / 2; }
      else { const v = { u: y, d: -y, l: -x, r: x }[st.dir]; if (v > on) this.held += DT; this.progress = this.held / .9; }
      if (this.progress >= 1) this.next(); return;
    }
    if (st.id === 'sprung') {
      if (j.phase === 'inrun') { if (!this.snap && j.timeToLip < 2.4) this.snap = this.keep(j); }
      else if (was === 'inrun') { const t = j.timing; if ((t === null || Math.abs(t) > .13) && this.again(j, t === null ? 'Nicht ausgelöst. Noch einmal: schnell nach oben schieben.' : t > 0 ? 'Zu früh. Warte, bis der Ring auf dem Rand liegt.' : 'Zu spät. Schieb etwas eher.')) return; this.snap = null; this.next(); }
    } else if (st.id === 'landung') {
      if (j.phase === 'flight') { if (!this.snap && this.lastTtg < LAND_LEAD + 1.2 && j.phaseT > 1.6) this.snap = this.keep(j); this.lastTtg = j.timeToGround; }
      else { if ((!j.landing || j.fallen) && this.again(j, !j.landing ? 'Noch nicht gelandet. Zieh den rechten Daumen schnell nach unten, sobald er grün ist.' : 'Gestürzt. Halte dich gerade und zieh erst bei Grün.')) return; this.snap = null; this.next(); }
    } else if (st.id === 'stehen') { this.progress = clamp((j.d - j.landW) / Math.max(1, FALL_LINE - j.landW), 0, 1); if (j.d > FALL_LINE + 1) this.next(); }
    else if (st.id === 'bremsen') { if (c.lean < -.3) this.held += DT; this.progress = this.held / .8; if (j.phase === 'done') this.done = true; }
    if (j.phase === 'done') this.done = true;
  }
}
