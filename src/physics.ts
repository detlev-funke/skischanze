/** Sprungsimulation: reine Rechenlogik ohne Darstellung, fester Zeitschritt. */
import { ALPHA, FALL_LINE, GATE_COUNT, HS, OUTRUN_END, distAt, gateDistance, halfWidth, inrunAt, inrunCurvature, slopeAt } from './hill';
import { friction, gearOf } from './gear';
import type { Athlete, Controls, Weather } from './types';
import { Wind, rng } from './wind';

const G = 9.81, RAD = Math.PI / 180, RHO = 1.13;
export const DT = 1 / 120;
export type Phase = 'gate' | 'inrun' | 'flight' | 'outrun' | 'done';
/** Bestwerte der Anstellwinkel gegen die Luftströmung (Grad). */
export const AOA_SKI = 31, AOA_BODY = 40;
export const PRESS_LEAD = 0.3; // Sekunden vor der Kante, zu denen der Absprung ideal ausgelöst wird
export const LAND_LEAD = 0.75;

export interface Marks { flight: number[]; vWob: number; rollSum: number; leanSum: number; feetSum: number; inputs: number }
export interface JumpResult {
  distance: number; takeoffKmh: number; landingKmh: number; timing: number | null; landType: 0 | 1 | 2; fall: null | 'landing' | 'outrun' | 'air';
  wind: number; gate: number; flightTime: number; maxHeight: number;
  dev: { lean: number; feet: number; roll: number; wobble: number; drift: number }; landQ: number; outrunQ: number;
}

/** Masse mit Ausrüstung (kg), Stirnfläche und Sprungkraft im Verhältnis zur ersten Zeile. */
const BODY = { m: { mass: 72, area: 1, power: 1 }, w: { mass: 58, area: .86, power: .91 } };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export class Jump {
  phase: Phase = 'gate';
  t = 0; phaseT = 0;
  d: number; v = 0;                 // Anlauf: Restweg bis zur Kante, Tempo
  s = 0; y = 0; x = 0; vs = 0; vy = 0; vx = 0;
  body = 60; bodyV = 0;             // Körperwinkel über der Waagerechten (Grad), 90 = aufrecht
  ski = 0;                          // Skiwinkel über der Waagerechten (Grad), Spitze hoch = +
  roll = 0; vopen = 0;              // Grad, V-Öffnung halb (Grad)
  crouch = 0; bal = 0; latBal = 0;  // Anlauf-Balance -1..1
  extend = 0;                       // 0 Hocke .. 1 gestreckt
  landing: 0 | 1 | 2 = 0; landT = 0; telemark = 0; comp = 0;
  pressD: number | null = null;
  fallen: JumpResult['fall'] = null; fallT = 0; tumble = 0;
  windNow = { along: 0, cross: 0 };
  aoaSki = 0; aoaBody = 0; height = 0;
  brake = 0; /** Bremsschwung: -1 links, 1 rechts, 0 = Schneepflug. */ swing = 0;
  result: JumpResult | null = null;
  touch: { s: number; y: number; w: number } | null = null;
  private g; private mu; private r; private n = 0;
  private acc = { lean: 0, feet: 0, roll: 0, wob: 0, windS: 0, n: 0, maxH: 0 };
  private lastIn = { lean: 0, roll: 0, feet: 0 };
  takeoffV = 0; landV = 0; private landQ = 0; private outBad = 0; private noise = { l: 0, r: 0, f: 0 };
  events: string[] = [];

  constructor(public a: Athlete, public wind: Wind, public gate: number, public t0 = 0, seed = 1, public assist = 0.5) {
    this.g = gearOf(a.gear); this.mu = friction(a.gear, wind.w); this.r = rng(seed);
    this.d = gateDistance(gate); const p = inrunAt(this.d); this.s = p.s; this.y = p.y;
  }
  start() { if (this.phase === 'gate') { this.phase = 'inrun'; this.phaseT = 0; this.v = .6; this.events.push('start'); } }
  get speedKmh() { return (this.phase === 'inrun' ? this.v : Math.hypot(this.vs, this.vy, this.vx)) * 3.6; }
  /** Zeit bis zur Tischkante. */
  get timeToLip() { return this.v > 1 ? this.d / this.v : 99; }
  /** Bahnneigung (Grad, positiv = abwärts). */
  get path() { return Math.atan2(-this.vy, this.vs) / RAD; }
  get dist() { return distAt(this.s); }
  /** Zeit bis zum Aufsetzen, linear geschätzt. */
  get timeToGround() {
    if (this.phase !== 'flight') return 99;
    const g = slopeAt(this.dist), close = -this.vy - this.vs * Math.tan(g.a);
    return close > .05 ? this.height / close : 99;
  }
  /** Abweichung von der Ideallage; |1| = Rand des grünen Bereichs. */
  get dev() {
    const early = Math.max(0, 1 - this.phaseT / 1.1);
    return { lean: (AOA_BODY + early * 12 - this.aoaBody) / 9, feet: (this.aoaSki - AOA_SKI) / 7, roll: this.roll / 7 };
  }

  step(c: Controls) {
    this.t += DT; this.phaseT += DT; this.n++;
    this.windNow = this.wind.at(this.t0 + this.t, Math.max(0, this.s));
    // Rauschen je nach Stil: wackelnde Springer müssen mehr korrigieren
    const wob = (100 - this.a.clean) / 100, k = Math.sqrt(DT);
    for (const q of ['l', 'r', 'f'] as const) this.noise[q] += -this.noise[q] * DT * 2.2 + (this.r() + this.r() + this.r() - 1.5) * k * 2;
    if (this.phase === 'gate') return;
    if (this.phase === 'inrun') this.inrun(c, wob);
    else if (this.phase === 'flight') this.flight(c, wob);
    else if (this.phase === 'outrun') this.outrun(c, wob);
    if (this.fallen) { this.fallT += DT; this.tumble += DT * clamp(Math.hypot(this.vs, this.vy) * 14, 0, 420); }
  }

  private inrun(c: Controls, wob: number) {
    const a = this.a, p = inrunAt(this.d), skill = a.inrun / 100;
    // Hocke: Stil gibt die Tiefe vor, linker Punkt verändert sie
    const depth = clamp((100 - a.crouch) / 100 + -c.feet * .35, 0, 1);
    this.crouch += (depth - this.crouch) * DT * 4;
    const curv = inrunCurvature(this.d);
    this.bal += (c.lean * 1.1 + this.noise.l * (.10 + wob * .22) * (1.3 - skill * .7) / this.g.boots.stab + (curv ? -.32 : 0) * (1.2 - skill * .6) + this.bal * .35) * DT;
    this.latBal += (c.roll * 1.1 + this.noise.r * (.10 + wob * .22) * (1.3 - skill * .7) / this.g.boots.stab + (a.side - 50) / 50 * .12 + this.latBal * .3) * DT;
    const h = .25 + .6 * this.assist;
    this.bal = clamp(this.bal - this.bal * h * DT * 2, -1.2, 1.2); this.latBal = clamp(this.latBal - this.latBal * h * DT * 2, -1.2, 1.2);
    const err = Math.min(1, Math.hypot(this.bal, this.latBal));
    const cda = (.215 - .045 * this.crouch - .012 * skill) * this.g.suit.inrun * (1 + err * .28) * (1 + this.extend * 1.2) * BODY[a.sex].area;
    const w = this.v + this.windNow.along * .35;
    const mu = this.mu * (1 + err * .5) * (1.06 - .06 * skill);
    this.v += (G * Math.sin(p.a) - mu * (G * Math.cos(p.a) + this.v * this.v * curv) - .5 * RHO * cda * w * w / BODY[a.sex].mass) * DT;
    this.d -= this.v * DT;
    this.comp = curv * this.v * this.v / G;
    if (c.jump && this.pressD === null && this.phaseT > .8) { this.pressD = this.timeToLip; this.events.push('press'); }
    if (this.pressD !== null) this.extend = Math.min(1, this.extend + DT / .32);
    const q = inrunAt(Math.max(0, this.d)); this.s = q.s; this.y = q.y; this.body = 28 + this.extend * 34 - this.bal * 8; this.ski = -q.a / RAD; this.roll = this.latBal * 4;
    if (this.d <= 0) this.takeoff();
  }

  private takeoff() {
    const a = this.a, tim = this.pressD === null ? null : this.pressD - PRESS_LEAD; // >0 zu früh, <0 zu spät
    const q = tim === null ? 0 : .22 + .5 * Math.exp(-((tim / .11) ** 2)) + .28 * Math.exp(-((tim / .32) ** 2));
    // tiefe Hocke ist schneller, verlangt aber mehr Kraft
    const vn = q * BODY[a.sex].power * (1.95 + .75 * a.power / 100) * this.g.boots.power * (1 - .07 * this.crouch * (1.25 - a.power / 100));
    this.takeoffV = this.v; this.timing = tim;
    this.vs = this.v * Math.cos(ALPHA) + vn * Math.sin(ALPHA); this.vy = -this.v * Math.sin(ALPHA) + vn * Math.cos(ALPHA);
    this.s = 0; this.y = 0; this.x = 0;
    const agg = (a.aggression - 50) / 50;
    this.vx = this.latBal * .6 + (a.side - 50) / 50 * .35;
    // zu früh = Oberkörper zu hoch, zu spät = Rücklage
    this.body = 56 - agg * 7 + (tim === null ? 12 : clamp(Math.abs(tim) * 45, 0, 14)) - this.bal * 5;
    this.ski = -6; this.roll = this.latBal * 7 + (a.side - 50) / 50 * 3; this.vopen = 1;
    this.phase = 'flight'; this.phaseT = 0; this.extend = 1; this.events.push('takeoff');
  }
  timing: number | null = null;

  private flight(c: Controls, wob: number) {
    const a = this.a, g = this.g, W = this.wind.w, sl = slopeAt(this.dist);
    const u = this.windNow.along * .65, cr = this.windNow.cross;
    // Aufwind weht den Hang hinauf
    const rs = this.vs + u * Math.cos(sl.a), ry = this.vy - u * Math.sin(sl.a), v2 = rs * rs + ry * ry, v = Math.sqrt(v2);
    const gam = Math.atan2(-ry, rs) / RAD;
    this.aoaSki = this.ski + gam; this.aoaBody = this.body + gam;
    const skill = a.flight / 100, agg = (a.aggression - 50) / 50, t = this.phaseT;
    const control = this.landing ? .5 : 1, gust = this.wind.w.gust * g.suit.gust;
    // --- Lage steuern: der Springer korrigiert je nach Können und Hilfe selbst mit
    const early = Math.max(0, 1 - t / 1.1);
    const auto = (.28 + .55 * skill + 1.25 * this.assist);
    const eLean = (AOA_BODY + early * (12 - 8 * this.assist) - agg * 2.2) - this.aoaBody, eFeet = AOA_SKI - this.aoaSki;
    const nL = this.noise.l * (2.2 + wob * 5 + gust * 2.6), nR = this.noise.r * (2 + wob * 5 + gust * 3), nF = this.noise.f * (1.6 + wob * 4 + gust * 1.6);
    // nach dem Absprung legt sich jeder Springer von selbst nach vorn, mit mehr Hilfe entschlossener
    const instinct = (.5 + 2.4 * this.assist) * Math.max(0, 1 - t / 1.7);
    if (!this.landing) {
      this.body += (-c.lean * 27 + eLean * (auto * .62 + instinct) + nL + (this.aoaBody - AOA_BODY) * .22) * DT * control;
      this.ski += (c.feet * 27 * g.boots.feet + eFeet * auto * .8 + nF) * DT;
    } else {
      this.landT += DT;
      this.body += (82 - this.body) * DT * 2.1; this.ski += (-(sl.a / RAD) + 5 - this.ski) * DT * 3.2;
    }
    this.roll += (c.roll * 30 * g.skis.roll - this.roll * auto * .75 + nR + cr * 2.4 * g.suit.gust + (a.side - 50) / 50 * 4.5 + this.roll * .28) * DT * (this.landing ? .7 : 1);
    this.body = clamp(this.body, -30, 100); this.ski = clamp(this.ski, -45, 45);
    const base = 5 + a.vstyle / 100 * 15; // halber Öffnungswinkel
    const vTarget = this.landing ? 1.5 : clamp(base + c.v * 6, 1, 24) * clamp(t / .7, 0, 1);
    this.vopen += (vTarget - this.vopen) * DT * 4;
    // --- Aerodynamik
    const vEff = .905 + .095 * Math.sin(clamp(this.vopen / 15, 0, 1.35) * Math.PI / 2); // V trägt mehr als H
    const pol = (al: number, st: number) => al <= 0 ? al / 30 * .4 : al < st ? Math.sin(al / st * Math.PI / 2) : Math.max(.35, 1 - ((al - st) / 26) ** 2);
    const wetL = 1 - g.suit.soak * W.rain * .035, m = (BODY[a.sex].mass - 1 + g.suit.soak * W.rain * 1.1) / BODY[a.sex].area;
    const cl = (.60 * pol(this.aoaSki, 34) * g.skis.lift + .40 * pol(this.aoaBody, 44) * g.suit.lift) * vEff * wetL * (.955 + .045 * skill) * Math.cos(this.roll * RAD);
    const sinS = Math.sin(clamp(this.aoaSki, 0, 90) * RAD), sinB = Math.sin(clamp(this.aoaBody, 0, 90) * RAD);
    const cd = .10 + (.55 * sinS * sinS * g.skis.drag + 1.03 * sinB * sinB * g.suit.drag) * (1.02 - .04 * skill) + (this.vopen > 17 ? (this.vopen - 17) * .012 : 0) - (this.vopen < 9 ? .012 : 0);
    const qd = .5 * RHO * v2 / m, L = qd * cl * LIFT * (this.fallen ? .4 : 1), D = qd * cd * DRAG;
    const es = rs / v, ey = ry / v;
    this.vs += (-D * es - L * ey) * DT; this.vy += (-G - D * ey + L * es) * DT;
    this.vx += (L * Math.sin(this.roll * RAD) * .55 + cr * .10 - this.vx * .12) * DT;
    this.s += this.vs * DT; this.y += this.vy * DT; this.x += this.vx * DT;
    const w = this.dist; this.height = this.y - slopeAt(w).y;
    // --- Bewertung sammeln
    const dv = this.dev, A = this.acc;
    if (t > .9 && !this.landing) {
      A.n++; A.lean += Math.max(0, Math.abs(dv.lean) - .5); A.feet += Math.max(0, Math.abs(dv.feet) - .5); A.roll += Math.max(0, Math.abs(dv.roll) - .45);
      A.wob += Math.abs(c.lean - this.lastIn.lean) + Math.abs(c.roll - this.lastIn.roll) + Math.abs(c.feet - this.lastIn.feet) + Math.abs(nL) * DT * .12;
    }
    this.lastIn = { lean: c.lean, roll: c.roll, feet: c.feet };
    A.windS += this.windNow.along * DT; A.maxH = Math.max(A.maxH, this.height);
    if (c.land === 2 && this.landing === 1 && this.landT < .25) this.landing = 2; // zweiter Daumen kam kurz nach dem ersten
    if (c.land && !this.landing && t > 1.2 && !this.fallen) { this.landing = c.land; this.landT = 0; this.events.push('land'); }
    if (!this.fallen && !this.landing && (Math.abs(this.roll) > 52 || this.aoaBody < 13 || this.aoaBody > 88)) { this.fallen = 'air'; this.events.push('fall'); }
    if (this.height <= 0 && t > .15) this.touchdown(cr);
  }

  private touchdown(cr: number) {
    const w = this.dist, sl = slopeAt(w), g = this.g, a = this.a;
    const vt = this.vs * Math.cos(sl.a) - this.vy * Math.sin(sl.a), vn = -(this.vy * Math.cos(sl.a) + this.vs * Math.sin(sl.a));
    this.landV = Math.hypot(this.vs, this.vy); this.touch = { s: this.s, y: sl.y, w };
    const land = a.landing / 100;
    // Vorbereitung: ideal etwa 0,75 s vor dem Aufsetzen
    const need = this.landing === 1 ? .5 : .28, prep = this.landing ? clamp(this.landT / need, 0, 1) : 0, lateEarly = Math.max(0, this.landT - 1.5);
    const hard = Math.max(0, vn - 4.1) / 4.2;
    const wetSnow = this.wind.w.snow * .06;
    let load = hard * (this.landing === 1 ? 1.2 : 1) + Math.abs(this.roll) / 24 + Math.abs(this.vx) / 9 + (1 - prep) * (this.landing ? .55 : .8) + lateEarly * .12 + wetSnow + Math.abs(cr) * .02 + Math.max(0, Math.abs(this.x) - halfWidth(w) + 3) * .4;
    if (this.landing === 1) load += .13;
    const hold = (.80 + .28 * land) * g.boots.land ** (this.landing === 1 ? .55 : .25) * g.skis.land ** .5 + this.assist * .28;
    const rnd = (this.r() - .5) * .12;
    this.landQ = clamp(1 - load / hold - (this.landing === 0 ? .3 : 0) + rnd, 0, 1);
    if (load + rnd > hold) this.fallen ??= 'landing';
    this.phase = 'outrun'; this.phaseT = 0; this.v = vt; this.s = clamp(this.s, 0, 1e3); this.y = sl.y; this.vy = -vt * Math.sin(sl.a); this.vs = vt * Math.cos(sl.a);
    this.comp = clamp(vn / 7, .15, 1); this.bal = clamp(-this.dev.lean * .12, -.4, .4); this.latBal = clamp(this.roll / 45, -.5, .5); this.d = w;
    this.landW = w; this.height = 0;
    this.events.push(this.fallen ? 'crash' : 'touch');
  }
  landW = 0;

  private outrun(c: Controls, wob: number) {
    let w = this.d; const p = slopeAt(w), a = this.a;
    const before = w < FALL_LINE;
    const mu = this.fallen ? .34 : .035 + this.wind.w.snow * .012 + this.brake * .62;
    this.v += (G * Math.sin(p.a) - mu * G * Math.cos(p.a) - .0035 * this.v * this.v) * DT;
    // Hinter der Sturzlinie: rechter Daumen nach unten bremst sofort und kräftiger, seitlich dazu als Schwung; sonst automatischer Schneepflug
    const pull = before || this.fallen ? 0 : clamp(-c.lean * 1.25, 0, 1);
    if (pull > .15) { this.brake = Math.min(1.35, this.brake + DT * 2.6 * pull); this.swing += (clamp(c.roll * 1.5, -1, 1) - this.swing) * DT * 6; } else if (w > FALL_LINE + 6) this.brake += (this.brake < 1.1 ? DT * 1.15 : 0);
    this.v = Math.max(0, this.v); w += this.v * DT; this.d = w;
    const q = slopeAt(w); this.s = q.s; this.y = q.y; this.vs = this.v * Math.cos(q.a); this.vy = -this.v * Math.sin(q.a);
    this.vx *= 1 - DT * .9; this.x += this.vx * DT; this.x = clamp(this.x, -halfWidth(w) + 3.2, halfWidth(w) - 3.2);
    const push = Math.max(0, (p.a - q.a) * 0 + (w > HS - 10 && w < FALL_LINE - 5 ? .24 : 0));
    this.comp += (push * 1.5 + (this.landing === 1 && this.phaseT < 1.3 ? .35 : .12) - this.comp) * DT * 3;
    this.telemark += ((this.landing === 1 && this.phaseT < 1.6 && !this.fallen ? 1 : 0) - this.telemark) * DT * (this.phaseT < 1.6 ? 9 : 2.2);
    if (!this.fallen) {
      const skill = a.landing / 100, h = .55 + .5 * skill + 1.3 * this.assist;
      this.bal += ((pull > .15 ? 0 : c.lean) * 1.3 + this.noise.l * (.16 + wob * .3) - push * (1.25 - skill * .6) + this.bal * .7 - this.bal * h) * DT;
      this.latBal += ((pull > .15 ? 0 : c.roll) * 1.3 + this.noise.r * (.16 + wob * .3) + this.latBal * .7 - this.latBal * h) * DT;
      const e = Math.hypot(this.bal, this.latBal);
      if (before) this.outBad = Math.max(this.outBad, e);
      if (e > 1) { this.fallen = before ? 'outrun' : null; this.lateFall = !before; if (!before && !this.lateDone) { this.lateDone = true; } this.fallT = 0; this.events.push('crash'); if (!before) { this.bal = this.latBal = 0; } }
    }
    this.body = 62 - this.bal * 22 + this.brake * 14; this.ski = -q.a / RAD; this.roll = this.latBal * 18 + this.swing * 20 * clamp(this.v / 10, 0, 1); this.vopen += ((this.brake * 3 * (1 - Math.abs(this.swing))) - this.vopen) * DT * 3;
    if (this.v < .25 || w > OUTRUN_END) { this.phase = 'done'; this.finish(); }
  }
  lateFall = false; private lateDone = false;

  /** Ergebnis; steht schon ab der Landung fest, endgültig nach der Sturzlinie. */
  finish(): JumpResult {
    const A = this.acc, n = Math.max(1, A.n), ft = this.touch ? Math.max(.1, A.n * DT) : 1;
    return this.result = {
      distance: Math.round(this.landW * 2) / 2, takeoffKmh: this.takeoffV * 3.6, landingKmh: this.landV * 3.6, timing: this.timing, landType: this.landing,
      fall: this.fallen, wind: A.windS / Math.max(.1, ft + .9), gate: this.gate, flightTime: ft, maxHeight: A.maxH,
      dev: { lean: A.lean / n, feet: A.feet / n, roll: A.roll / n, wobble: A.wob / ft, drift: Math.abs(this.x) }, landQ: this.landQ, outrunQ: clamp(1 - this.outBad, 0, 1),
    };
  }
}
export const LIFT = 0.93, DRAG = 0.80;

/** Computersteuerung: hält die Lage, Fehler je nach Können. */
export function autopilot(j: Jump, skill: number, r: () => number, mem: { err?: number; land?: number }): Controls {
  const c: Controls = { lean: 0, roll: 0, feet: 0, v: 0, jump: false, land: 0 };
  const k = .4 + .6 * skill;
  if (j.phase === 'inrun') {
    mem.err ??= (r() + r() + r() - 1.5) * .16 * (1.15 - skill);
    c.lean = clamp(-j.bal * 3 * k, -1, 1); c.roll = clamp(-j.latBal * 3 * k, -1, 1);
    c.jump = j.timeToLip <= PRESS_LEAD + mem.err + DT;
  } else if (j.phase === 'flight') {
    const d = j.dev; c.lean = clamp(-d.lean * 1.1 * k, -1, 1); c.feet = clamp(-d.feet * 1.1 * k, -1, 1); c.roll = clamp(-d.roll * 1.2 * k, -1, 1);
    c.v = clamp((14 - (5 + j.a.vstyle / 100 * 15)) / 6, -1, 1) * k;
    mem.land ??= LAND_LEAD + (r() - .5) * .5 * (1.1 - skill);
    if (j.timeToGround < mem.land && j.phaseT > 2) c.land = j.dist > HS + 7 && r() < .5 ? 2 : 1;
  } else if (j.phase === 'outrun') { c.lean = clamp(-j.bal * 3 * k, -1, 1); c.roll = clamp(-j.latBal * 3 * k, -1, 1); }
  return c;
}
export function simulate(j: Jump, skill: number, seed: number): JumpResult {
  const r = rng(seed), mem = {}; j.start();
  for (let i = 0; i < 120 * 60 && j.phase !== 'done'; i++) j.step(autopilot(j, skill, r, mem));
  return j.result ?? j.finish();
}

const refAthlete = (gear: Athlete['gear'], sex: Athlete['sex']): Athlete => ({ id: '', name: '', nation: '', cpu: true, sex, suitColor: '', helmetColor: '', skiColor: '', power: 80, inrun: 80, flight: 80, landing: 80, crouch: 40, aggression: 55, vstyle: 60, side: 50, clean: 90, gear });
/** Jury: höchste Luke, bei der ein sehr guter Sprung knapp vor HS landet. */
export function juryGate(w: Weather, gear: Athlete['gear'], sex: Athlete['sex'] = 'm', target = HS * .962): number {
  const wd = new Wind({ ...w, gust: Math.min(.2, w.gust), cross: 0 }), ok = (g: number) => simulate(new Jump(refAthlete(gear, sex), wd, g, 0, 5, .5), .92, 4).distance <= target;
  let lo = 1, hi = GATE_COUNT; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ok(m)) lo = m; else hi = m - 1; } return lo;
}
