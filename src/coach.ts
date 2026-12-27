/** Trainer: kurze Zurufe während des Sprungs und eine Auswertung danach. Reine Rechenlogik ohne Darstellung. */
import { FALL_LINE, HS, K } from './hill';
import { gearOf, sensibleGear } from './gear';
import { Jump, LAND_LEAD, autopilot, type JumpResult } from './physics';
import type { Athlete, Controls } from './types';
import { rng } from './wind';

export type CoachMode = 'all' | 'after' | 'off';
export interface Tip { phase: string; text: string; /** Geschätzter Verlust in Metern. */ m?: number; good?: boolean }
export interface Review { tips: Tip[]; /** Weite, die mit gleichem Wind und gleicher Luke drin war. */ possible: number }

const V_BEST = 15;
const num = (x: number, d = 0) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

export class Coach {
  // Mittelwerte mit Vorzeichen über den Sprung
  private f = { n: 0, lean: 0, feet: 0, roll: 0, v: 0, early: 0, en: 0 }; private i = { n: 0, bal: 0, lat: 0, feet: 0 };
  private worst = { key: '', t: 0 }; private wait = 0; private said = ''; private praised = 0; private airEnd: '' | 'vor' | 'rück' | 'seite' = ''; private touchRoll = 0; private ttg = LAND_LEAD; private ob = 0; private ol = 0;

  /** Jeden Rechenschritt mitschreiben. */
  watch(j: Jump, c: Controls) {
    if (j.phase === 'inrun') { const i = this.i; i.n++; i.bal += j.bal; i.lat += j.latBal; i.feet += c.feet; }
    else if (j.phase === 'flight') {
      const d = j.dev, f = this.f; if (j.fallen === 'air' && !this.airEnd) this.airEnd = Math.abs(j.roll) > 52 ? 'seite' : j.aoaBody < 13 ? 'vor' : 'rück';
      if (!j.landing) { this.ttg = j.timeToGround; if (j.phaseT < .9) { f.en++; f.early += d.lean; } else { f.n++; f.lean += d.lean; f.feet += d.feet; f.roll += d.roll; f.v += j.vopen; } } this.touchRoll = j.roll;
    } else if (j.phase === 'outrun' && j.d < FALL_LINE) { if (Math.abs(j.bal) > Math.abs(this.ob)) this.ob = j.bal; if (Math.abs(j.latBal) > Math.abs(this.ol)) this.ol = j.latBal; }
  }

  /** Zuruf für jetzt oder null. Nur wenn ein Fehler kurz anhält, mit Pause dazwischen. */
  call(j: Jump, dt: number): string | null {
    this.wait -= dt; let key = '', hold = .3;
    if (j.phase === 'inrun' && j.phaseT > 1 && j.pressD === null && j.timeToLip > 1.9) {
      if (Math.abs(j.latBal) > .4 && Math.abs(j.latBal) >= Math.abs(j.bal)) key = j.latBal > 0 ? 'Mehr nach links, Ski in die Spur!' : 'Mehr nach rechts, Ski in die Spur!'; else if (Math.abs(j.bal) > .4) key = j.bal > 0 ? 'Gewicht zurück!' : 'Gewicht nach vorn!';
    } else if (j.phase === 'flight' && !j.landing && !j.fallen && j.phaseT > .7) {
      const d = j.dev, L = Math.abs(d.lean), F = Math.abs(d.feet), R = Math.abs(d.roll), m = Math.max(L, F, R);
      if (j.phaseT > 1.2 && j.timeToGround < LAND_LEAD + .35 && (j.dist > K * .6 || j.timeToGround < .6)) { key = 'Telemark!'; hold = .05; if (this.said !== key) this.wait = 0; }
      else if (m > 1.1) key = m === R ? (d.roll > 0 ? 'Du kippst, nach links!' : 'Du kippst, nach rechts!') : m === L ? (d.lean > 0 ? 'Zu weit vorn, Körper zurück!' : 'Leg dich weiter nach vorn!') : d.feet > 0 ? 'Skispitzen runter, du bremst!' : 'Skispitzen hoch, hol dir Luft!';
      else if (m < .6 && this.praised < 1 && j.phaseT > 1.6) { key = 'Gut so, ziehen lassen!'; hold = .8; }
    } else if (j.phase === 'outrun' && !j.fallen && !j.lateFall) {
      if (j.d < FALL_LINE) { const b = Math.abs(j.bal), l = Math.abs(j.latBal); if (Math.max(b, l) > .45) { key = l > b ? (j.latBal > 0 ? 'Nach links ausgleichen!' : 'Nach rechts ausgleichen!') : j.bal > 0 ? 'Gewicht zurück!' : 'Gewicht nach vorn!'; hold = .1; } }
    }
    if (key !== this.worst.key) this.worst = { key, t: 0 }; if (!key) return null; this.worst.t += dt;
    if (this.worst.t < hold || this.wait > 0 || key === this.said && this.wait > -1.2) return null;
    this.said = key; this.wait = 1.5; if (key.startsWith('Gut')) this.praised++; return key;
  }

  /** Auswertung: rechnet denselben Sprung (Wind, Luke, Startzeit) mit einzelnen Verbesserungen nach. */
  review(j: Jump, res: JumpResult): Review {
    const T: (Tip & { w: number })[] = [], add = (phase: string, text: string, w: number, m?: number) => T.push({ phase, text, w, m: m && m >= 1.5 ? Math.round(m) : undefined });
    const flown = (o: { err?: number; land?: number; gear?: Athlete['gear']; feet?: number }) => {
      const s = new Jump(o.gear ? { ...j.a, gear: o.gear } : j.a, j.wind, j.gate, j.t0, 5, j.assist), mem = { err: o.err ?? 0, land: o.land ?? LAND_LEAD }, r = rng(4); s.start();
      for (let i = 0; i < 120 * 40 && s.phase !== 'outrun' && s.phase !== 'done'; i++) { const c = autopilot(s, .95, r, mem); if (o.feet !== undefined && s.phase === 'inrun') c.feet = o.feet; s.step(c); } return s.landW;
    };
    const f = this.f, n = Math.max(1, f.n), i = this.i, iN = Math.max(1, i.n), own = i.feet / iN, tm = res.timing, late = j.landing ? j.landT : LAND_LEAD, best = flown({ feet: own });
    let sum = best; // von hier aus einen Fehler nach dem anderen einrechnen
    // --- Absprung
    const withT = flown({ feet: own, err: tm ?? -99 }), lossT = sum - withT; sum = withT;
    if (tm === null) add('Absprung', 'Du hast den Absprung nicht ausgelöst. Schieb den rechten Daumen nach oben, sobald der Ring auf dem Rand liegt.', 100, lossT);
    else if (Math.abs(tm) >= .05) add('Absprung', `${num(Math.abs(tm) * 1000)} Tausendstel zu ${tm > 0 ? 'früh. Warte, bis der Ring auf dem Rand liegt.' : 'spät. Schieb den Daumen etwas eher hoch.'}`, 8 + lossT * 2, lossT);
    // --- Landung zu früh eingeleitet
    let lossL = 0; if (j.landing && late > .68 && !res.fall) { const x = flown({ feet: own, err: tm ?? -99, land: this.ttg }); lossL = Math.max(0, sum - x); sum = Math.min(sum, x); }
    // --- Flug
    const lossF = sum - res.distance, L = f.lean / n, F = f.feet / n, R = f.roll / n, V = f.v / n, D = res.dev;
    if (res.fall !== 'air' && f.n > 60) {
      const c: [number, string][] = [
        [Math.max(Math.abs(L), D.lean), Math.abs(L) < .3 ? 'Dein Oberkörper pendelt vor und zurück. Bewege den rechten Daumen kleiner und ruhiger.' : L > 0 ? 'Du lagst zu weit vorn. Nimm den Körper etwas zurück, sonst fehlt der Auftrieb.' : 'Du warst zu aufrecht. Leg dich weiter nach vorn, das bremst weniger.'],
        [Math.max(Math.abs(F), D.feet), Math.abs(F) < .3 ? 'Deine Ski schwanken auf und ab. Führe den linken Daumen ruhiger.' : F > 0 ? 'Die Skispitzen standen zu hoch und haben gebremst. Linker Daumen etwas nach unten.' : 'Die Skispitzen hingen zu tief. Linker Daumen etwas nach oben, dann tragen die Ski mehr.'],
        [Math.max(Math.abs(R), D.roll) * 1.1, Math.abs(R) < .3 ? 'Du bist hin und her gekippt. Gleiche früher und dafür kleiner aus.' : `Du hingst nach ${R > 0 ? 'rechts' : 'links'}. Halte mit dem rechten Daumen leicht nach ${R > 0 ? 'links' : 'rechts'} dagegen.`],
      ];
      c.sort((a, b) => b[0] - a[0]); if (c[0][0] > .4) add('Flug', c[0][1], 5 + c[0][0] * 6 + Math.max(0, lossF), lossF); if (c[1][0] > .8) add('Flug', c[1][1], 3 + c[1][0] * 4);
      if (V < V_BEST - 4.5) add('Flug', 'Mach das V weiter auf (linker Daumen nach rechts), das trägt besser.', 4 + (V_BEST - V) * .5); else if (V > V_BEST + 4) add('Flug', 'Dein V war sehr weit offen und bremst. Linker Daumen etwas nach links.', 4);
      if (D.wobble > 1.5) add('Flug', 'Viele hektische Korrekturen sehen die Punktrichter. Steuere weicher.', 4 + D.wobble);
      if (D.drift > 4) add('Flug', `Du bist ${num(D.drift)} m aus der Mitte geflogen. Gleiche Seitenwind früher aus.`, 5);
    }
    // --- Sturz und Landung
    if (res.fall === 'air') add('Flug', this.airEnd === 'vor' ? 'Du hast dich überschlagen, weil du zu weit vorn lagst. Nimm den Druck früher zurück.' : this.airEnd === 'rück' ? 'Du bist nach hinten weggekippt. Bleib nach dem Absprung aktiv vorn.' : 'Du bist seitlich weggekippt. Gleiche sofort aus, wenn der Punkt zur Seite wandert.', 200);
    else if (res.fall === 'landing') add('Landung', !j.landing ? 'Du hast die Landung nicht vorbereitet. Zieh den rechten Daumen kurz vor dem Boden nach unten.' : late < .36 ? 'Du hast zu spät zur Landung angesetzt. Zieh früher nach unten, sobald der Punkt leuchtet.' : Math.abs(this.touchRoll) > 7 ? 'Du bist schief gelandet. Richte dich vor dem Aufsetzen gerade aus.' : res.landType === 1 ? 'Der Druck war zu groß für einen Telemark. Lande so weit unten lieber beidbeinig.' : 'Der Aufprall war zu hart. Komm ruhiger und gerade zum Boden.', 200);
    else if (res.fall === 'outrun') add('Ausfahrt', `Sturz vor der Sturzlinie: ${Math.abs(this.ol) > Math.abs(this.ob) ? `Du bist nach ${this.ol > 0 ? 'rechts' : 'links'} gekippt.` : this.ob > 0 ? 'Du bist nach vorn gekippt.' : 'Du bist nach hinten gekippt.'} Gleiche mit dem rechten Daumen aus, bis die rote Linie hinter dir liegt.`, 200);
    else if (!j.landing) add('Landung', 'Kein Telemark, das kostet mindestens 9 Punkte. Zieh den rechten Daumen kurz vor dem Boden schnell nach unten.', 30);
    else if (late > .68) add('Landung', `Du hast ${num(late, 1)} Sekunden vor dem Boden aufgemacht, das bremst. Warte, bis der Punkt leuchtet.`, 7 + lossL * 2, lossL);
    else if (res.landType === 2 && res.distance < HS) add('Landung', 'Beidbeinig gelandet, das kostet mindestens 6 Punkte. Bei dieser Weite geht ein Telemark.', 14);
    else if (late < .36) add('Landung', 'Knapp vorbereitet. Zieh etwas früher nach unten, dann steht der Telemark ruhiger.', 8);
    else if (Math.abs(this.touchRoll) > 7) add('Landung', 'Du bist schief gelandet. Richte dich vor dem Aufsetzen gerade aus.', 7);
    if (!res.fall && Math.max(Math.abs(this.ob), Math.abs(this.ol)) > .6) add('Ausfahrt', 'Nach der Landung hat es gewackelt. Halte den rechten Daumen bis zur roten Linie ruhig in der Mitte.', 6);
    // --- Anlauf und Material: vergleicht mit tieferer Hocke und passenderer Wahl
    const deep = own > -.5 ? flown({ feet: -1 }) - best : 0; if (deep >= 1.5) add('Anlauf', 'Geh tiefer in die Hocke: linker Daumen im Anlauf nach unten. Das macht schneller.', 3 + deep, deep);
    if (Math.abs(i.bal / iN) > .3 || Math.abs(i.lat / iN) > .3) add('Anlauf', 'Du warst nicht im Gleichgewicht und hast Tempo verloren. Halte den rechten Daumen im Anlauf mittig.', 6);
    const sg = sensibleGear(j.wind.w), g = { ...j.a.gear, wax: sg.wax }; if (g.wax !== j.a.gear.wax) { const x = flown({ feet: own, gear: g }) - best; if (x >= 1.5) add('Material', `Das Wachs passt nicht zum Schnee. Nimm „${gearOf(g).wax.name}“.`, 5 + x * 1.5, x); }
    if (j.a.gear.suit !== sg.suit) { const x = flown({ feet: own, gear: { ...j.a.gear, suit: sg.suit } }) - best; if (x >= 2) add('Material', `Bei diesem Wetter trägt der Anzug „${gearOf(sg).suit.name}“ besser.`, 4 + x, x); }
    T.sort((a, b) => b.w - a.w);
    const tips: Tip[] = T.slice(0, 3).map(({ w: _, ...t }) => t);
    // --- Lob, damit man weiß, was man beibehalten soll
    if (tips.length < 3 && !res.fall) { const good = tm !== null && Math.abs(tm) < .05 ? ['Absprung', 'Genau getroffen, so lassen.'] : f.n > 60 && Math.max(D.lean, D.feet, D.roll) < .2 ? ['Flug', 'Sehr ruhige Fluglage.'] : res.landType === 1 && res.landQ > .55 ? ['Landung', 'Sauberer Telemark.'] : null; if (good) tips.push({ phase: good[0], text: good[1], good: true }); }
    return { tips, possible: Math.round(Math.max(best + (deep >= 1.5 ? deep : 0), res.distance) * 2) / 2 };
  }
}
