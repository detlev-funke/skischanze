import { describe, expect, it } from 'vitest';
import { FALL_LINE, HILLS, HS, K, OUTRUN_END, useHill, distAt, gateDistance, inrunAt, slopeAt } from '../src/hill';
import { AOA_BODY, Jump, PRESS_LEAD, autopilot, juryGate, simulate, DT } from '../src/physics';
import { friction, sensibleGear, WAXES } from '../src/gear';
import { Wind, corridor, makeWeather, rng, trafficLight } from '../src/wind';
import { meterValue, scoreJump, windFactor } from '../src/scoring';
import { defaults, upgrade } from '../src/store';
import { tiltAngles } from '../src/tilt';
import { noControls, type Athlete, type Weather } from '../src/types';

const ath = (n: number, w: Weather, x: Partial<Athlete> = {}): Athlete => ({ id: 'a', name: 'A', nation: 'GER', cpu: true, sex: 'm', suitColor: '#fff', helmetColor: '#fff', skiColor: '#fff', power: n, inrun: n, flight: n, landing: n, crouch: 40, aggression: 55, vstyle: 60, side: 50, clean: n, gear: sensibleGear(w), ...x });
const W = (mean = 0, gust = .15): Weather => ({ ...makeWeather('sun', 'calm', rng(1)), mean, gust, cross: 0 });
const dist = (w: Weather, gate: number, x: Partial<Athlete> = {}) => simulate(new Jump(ath(85, w, x), new Wind(w), gate, 0, 5, .5), .92, 4);

describe('Schanze', () => {
  it('trifft die belegten Maße', () => {
    expect(slopeAt(0).y).toBeCloseTo(-3.4); expect(slopeAt(K).a * 57.2958).toBeCloseTo(33.9, 1); expect(slopeAt(HS).a * 57.2958).toBeCloseTo(28, 1);
    expect(inrunAt(gateDistance(30)).a * 57.2958).toBeCloseTo(38.7, 1); expect(gateDistance(30)).toBe(118);
  });
  it('Weite und Position sind umkehrbar', () => { for (const w of [10, 99, 200, 301]) expect(distAt(slopeAt(w).s)).toBeCloseTo(w, 3); });
  it('Profil ist ohne Knick', () => { for (let w = 1; w < 400; w++) expect(Math.abs(slopeAt(w).a - slopeAt(w - 1).a)).toBeLessThan(.012); });
});
describe('Physik', () => {
  it('Absprungtempo liegt um 105 km/h, guter Sprung am K-Punkt oder weiter', () => {
    const w = W(), g = juryGate(w, sensibleGear(w)), r = dist(w, g);
    expect(r.takeoffKmh).toBeGreaterThan(101); expect(r.takeoffKmh).toBeLessThan(110); expect(r.distance).toBeGreaterThan(205); expect(r.distance).toBeLessThan(242); expect(r.fall).toBeNull();
  });
  it('Aufwind trägt weiter, Rückenwind kürzer', () => { const g = 24; expect(dist(W(1), g).distance).toBeGreaterThan(dist(W(0), g).distance + 3); expect(dist(W(-1), g).distance).toBeLessThan(dist(W(0), g).distance - 3); });
  it('Hocke, Absprungkraft und Wachs wirken', () => {
    const w = W(); expect(dist(w, 24, { crouch: 0 }).takeoffKmh).toBeGreaterThan(dist(w, 24, { crouch: 100 }).takeoffKmh + .4); expect(dist(w, 24, { power: 100 }).distance).toBeGreaterThan(dist(w, 24, { power: 40 }).distance);
    const wrong = { ...sensibleGear(w), wax: 'hydro' }; expect(dist(w, 24, { gear: wrong }).takeoffKmh).toBeLessThan(dist(w, 24).takeoffKmh - .3);
  });
  it('für jedes Wetter ist ein anderes Wachs sinnvoll', () => {
    const best = (id: 'sun' | 'rain' | 'snow') => { const w = makeWeather(id, 'calm', rng(2)); return WAXES.map(x => x.id).sort((a, b) => friction({ suit: '', boots: '', skis: '', wax: a }, w) - friction({ suit: '', boots: '', skis: '', wax: b }, w))[0]; };
    expect(best('snow')).toBe('kalt'); expect(best('rain')).toBe('hydro'); expect(best('sun')).toBe('univ');
  });
  it('schlechtes Timing kostet Weite', () => {
    const run = (off: number) => { const w = W(), j = new Jump(ath(80, w), new Wind(w), 25, 0, 3, 1); j.start(); while (j.phase !== 'done') { const c = noControls(); c.jump = j.phase === 'inrun' && j.timeToLip <= PRESS_LEAD + off; c.land = j.phase === 'flight' && j.timeToGround < .8 && j.phaseT > 2 ? 1 : 0; j.step(c); } return j.result!; };
    expect(run(0).distance).toBeGreaterThan(run(.2).distance + 8); expect(run(0).distance).toBeGreaterThan(run(-.2).distance + 8);
  });
  it('zu viel Vorlage führt zum Sturz', () => { const w = W(), j = new Jump(ath(60, w), new Wind(w), 25, 0, 3, 0); j.start(); while (j.phase !== 'done') { const c = noControls(); c.jump = j.phase === 'inrun' && j.timeToLip <= PRESS_LEAD; if (j.phase === 'flight') c.lean = 1; j.step(c); } expect(j.result!.fall).not.toBeNull(); });
  it('ein Sturz nach der Sturzlinie zählt nicht', () => { const w = W(), j = new Jump(ath(90, w), new Wind(w), 24, 0, 3, 1); j.start(); while (j.phase !== 'done') { const c = noControls(); c.jump = j.phase === 'inrun' && j.timeToLip <= PRESS_LEAD; if (j.phase === 'flight' && j.timeToGround < .75 && j.phaseT > 2) c.land = 1; if (j.phase === 'outrun' && j.d > 306) c.lean = 1; j.step(c); } expect(j.result!.fall).toBeNull(); });
});
describe('Bremsen', () => {
  const stop = (lean: number, roll: number) => { const w = W(), j = new Jump(ath(90, w), new Wind(w), 24, 0, 3, 1), r = rng(4), mem = {}; j.start(); while (j.phase !== 'done') { const c = autopilot(j, .9, r, mem); if (j.phase === 'outrun' && j.d > FALL_LINE) { c.lean = lean; c.roll = roll; } j.step(c); } return j; };
  it('Runterziehen bremst kürzer als der automatische Schneepflug', () => { const auto = stop(0, 0), man = stop(-1, 0), sw = stop(-.8, .8); expect(auto.v).toBeLessThan(.3); expect(man.d).toBeLessThan(auto.d - 8); expect(sw.swing).toBeGreaterThan(.8); expect(man.result!.fall).toBeNull(); });
});
describe('Wind und Jury', () => {
  it('Ampel wird in jedem Wetter innerhalb von zwei Minuten grün', () => { for (const id of ['sun', 'rain', 'snow', 'storm', 'rainstorm', 'sunwind'] as const) for (let s = 1; s < 25; s++) { const wd = new Wind(makeWeather(id, 'random', rng(s))); let ok = false; for (let t = 0; t < 120; t += .25) ok ||= trafficLight(wd, t) === 'green'; expect(ok, id + s).toBe(true); const [a, b] = corridor(wd.w); expect(b).toBeGreaterThan(a); } });
});
describe('Wertung', () => {
  const base = { distance: 200, takeoffKmh: 105, landingKmh: 120, timing: 0, landType: 1 as const, fall: null, wind: 0, gate: 10, flightTime: 6, maxHeight: 5, dev: { lean: 0, feet: 0, roll: 0, wobble: 0, drift: 0 }, landQ: 1, outrunQ: 1 };
  it('K-Punkt gibt 120 Punkte, je Meter 1,2', () => { expect(scoreJump(base, 10, 1).distPts).toBe(120); expect(scoreJump({ ...base, distance: 210 }, 10, 1).distPts).toBeCloseTo(120 + 10 * meterValue()); });
  it('perfekter Sprung bringt fast 60 Stilpunkte, Noten höchstens 20', () => { const s = scoreJump(base, 10, 1); expect(s.style).toBeGreaterThan(57); for (const j of s.judges) expect(j.total).toBeLessThanOrEqual(20); expect(s.judges.filter(j => j.dropped)).toHaveLength(2); });
  it('ohne Telemark mindestens zwei Punkte Abzug, Sturz viel mehr', () => { for (const j of scoreJump({ ...base, landType: 2 }, 10, 1).judges) expect(j.landing).toBeGreaterThanOrEqual(2); expect(scoreJump({ ...base, fall: 'landing', landQ: 0 }, 10, 1).style).toBeLessThan(27); });
  it('Rückenwind bringt Punkte, Aufwind kostet', () => { expect(scoreJump({ ...base, wind: 1 }, 10, 1).windPts).toBeCloseTo(-windFactor(), 1); expect(scoreJump({ ...base, wind: -1 }, 10, 1).windPts).toBeGreaterThan(windFactor()); });
});
describe('Handy neigen', () => {
  it('Hochformat: rechte Kante tiefer gibt positiven Kippwinkel', () => { const t = tiltAngles(0, 20, 0); expect(t.roll).toBeCloseTo(20); expect(tiltAngles(60, 0, 0).roll).toBeCloseTo(0); });
  it('Hochformat: aufrecht 0 Grad, flach 90 Grad', () => { expect(tiltAngles(90, 0, 0).pitch).toBeCloseTo(0); expect(tiltAngles(0, 0, 0).pitch).toBeCloseTo(90); });
  it('Querformat: beide Drehrichtungen liefern dasselbe Vorzeichen', () => { // aufrecht gehalten, obere Gerätekante links (90) bzw. rechts (270)
    expect(tiltAngles(0, -90, 90).pitch).toBeCloseTo(0); expect(tiltAngles(0, 90, 270).pitch).toBeCloseTo(0);
    expect(tiltAngles(15, -50, 90).roll).toBeGreaterThan(5); expect(tiltAngles(-15, 50, 270).roll).toBeGreaterThan(5);
  });
});
describe('Alle Schanzen', () => {
  const REF: Record<string, [number, number]> = { oberstdorf: [59.52, 103.51], garmisch: [62.32, 107.64], innsbruck: [59.85, 103.32], bischofshofen: [62.36, 107.61], planica: [102, 170.45], vikersund: [102.24, 170.47] };
  for (const h of HILLS) it(`${h.place} (HS ${h.HS}): Profil, Luken, Weiten, Wertung`, () => {
    try {
      useHill(h.id); if (REF[h.id]) { const p = slopeAt(h.K); expect(-p.y).toBeCloseTo(REF[h.id][0], -0.5); expect(Math.abs(p.s - REF[h.id][1])).toBeLessThan(1); }
      expect(gateDistance(h.gates)).toBeCloseTo(h.inrunLen); const e = inrunAt(h.inrunLen); expect(e.y).toBeGreaterThan(h.inrunLen * .35);
      const w = W(), g = sensibleGear(w); for (const sex of ['m', 'w'] as const) { const gate = juryGate(w, g, sex); expect(gate).toBeGreaterThan(3); expect(gate).toBeLessThan(h.gates - 3); const j = new Jump({ ...ath(80, w), sex }, new Wind(w), gate, 0, 5, .5), r = simulate(j, .92, 4); expect(r.distance).toBeGreaterThan(h.HS * .88); expect(r.distance).toBeLessThan(h.HS * 1.03); expect(j.v).toBeLessThan(.5); expect(j.d).toBeLessThan(OUTRUN_END); }
      expect(scoreJump({ distance: h.K, takeoffKmh: 0, landingKmh: 0, timing: 0, landType: 1, fall: null, wind: 0, gate: 10, flightTime: 5, maxHeight: 4, dev: { lean: 0, feet: 0, roll: 0, wobble: 0, drift: 0 }, landQ: 1, outrunQ: 1 }, 10, 1).distPts).toBe(h.fly ? 120 : 60);
    } finally { useHill('klopfer'); }
  });
});
describe('Gespeicherter Stand', () => {
  it('alter Stand bekommt neue Namen und Springerinnen, eigene Einträge und Bestweite bleiben', () => {
    const own = { ...defaults().athletes[0], name: 'Mein Springer' } as any; delete own.sex; const s = upgrade({ athletes: [own, { ...own, id: 'c1', name: 'Matthias Hochegger', cpu: true }, { ...own, id: 'c2', name: 'Umbenannt', cpu: true }], settings: { field: ['p1', 'c1', 'c2'] }, best: 231.5 });
    const n = s.athletes.map(a => a.name); expect(n).toContain('Mein Springer'); expect(n).toContain('Umbenannt'); expect(n).not.toContain('Matthias Hochegger'); expect(s.athletes.filter(a => a.sex === 'w').length).toBeGreaterThan(8); expect(s.bests.klopfer).toBe(231.5); expect(s.settings.field.every(i => s.athletes.some(a => a.id === i))).toBe(true); expect(upgrade(structuredClone(s)).athletes).toHaveLength(s.athletes.length);
  });
});
