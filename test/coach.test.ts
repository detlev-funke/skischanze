import { describe, expect, it } from 'vitest';
import { Coach } from '../src/coach';
import { sensibleGear } from '../src/gear';
import { HILLS, useHill } from '../src/hill';
import { DT, Jump, autopilot, juryGate, simulate } from '../src/physics';
import { defaults } from '../src/store';
import { STEPS, Tutorial } from '../src/tutorial';
import type { Controls } from '../src/types';
import { Wind, makeWeather, rng } from '../src/wind';

const setup = (wax?: string) => { const w = makeWeather('sun', 'calm', rng(3)), g = sensibleGear(w); return new Jump({ ...defaults().athletes[0], gear: wax ? { ...g, wax } : g }, new Wind(w), juryGate(w, g), 20, 9, .6); };
/** Springt mit einem eingebauten Fehler und gibt Zurufe und Auswertung zurück. */
function jump(o: { err?: number; land?: number; lean?: number; feet?: number; wax?: string } = {}) {
  const j = setup(o.wax), co = new Coach(), mem = { err: o.err ?? .01, land: o.land ?? .75 }, r = rng(2), calls: string[] = []; j.start();
  while (j.phase !== 'done') { const c = autopilot(j, .8, r, mem); if (j.phase === 'flight' && !j.landing && j.phaseT > .5) { c.lean += o.lean ?? 0; c.feet += o.feet ?? 0; } if (o.land === -1) c.land = 0; j.step(c); co.watch(j, c); const t = co.call(j, DT); if (t) calls.push(t); }
  return { calls, res: j.result!, ...co.review(j, j.result!) };
}
describe('Trainer', () => {
  const first = (o: Parameters<typeof jump>[0]) => jump(o).tips[0];
  it('erkennt Absprungfehler und schätzt den Verlust', () => { const a = first({ err: .12 }), b = first({ err: -.1 }), c = first({ err: -99 }); expect(a.text).toContain('früh'); expect(a.m).toBeGreaterThan(5); expect(b.text).toContain('spät'); expect(c.text).toContain('nicht ausgelöst'); });
  it('erkennt Fluglage, Landung und Wachs', () => { expect(first({ lean: -.5 }).text).toContain('aufrecht'); expect(first({ feet: .6 }).text).toContain('Skispitzen standen zu hoch'); expect(first({ land: 1.8 }).phase).toBe('Landung'); expect(first({ land: -1 }).text).toContain('Kein Telemark'); expect(first({ wax: 'hydro' }).phase).toBe('Material'); });
  it('lobt gute Sprünge und schreit nicht ständig', () => { const g = jump(); expect(g.tips.some(t => t.good)).toBe(true); expect(g.calls.length).toBeLessThan(5); expect(g.calls.at(-1)).toBe('Telemark!'); expect(g.possible).toBeGreaterThanOrEqual(g.res.distance); });
  it('verändert den Sprung nicht', () => { const a = setup(); a.start(); simulate(a, .8, 2); expect(jump().res.distance).toBeGreaterThan(100); });
});
describe('Einführung', () => {
  /** Spielt den aktuellen Schritt so, wie die Karte es verlangt. */
  const obey = (t: Tutorial, j: Jump, n: number): Controls => {
    const s = t.step, c: Controls = { lean: 0, roll: 0, feet: 0, v: 0, jump: false, land: 0 }, v = { u: 1, d: -1, r: 1, l: -1, lr: Math.sin(n / 60) > 0 ? 1 : -1, '': 0 }[s.dir];
    if (s.hold) { const up = s.dir === 'u' || s.dir === 'd'; if (s.pad === 'L') { if (up) c.feet = v; else c.v = v; } if (s.pad === 'R') { if (up) c.lean = v; else c.roll = v; } }
    if (s.id === 'sprung') c.jump = j.phase === 'inrun' && j.timeToLip < .305; if (s.id === 'landung' && j.phase === 'flight') { c.lean = -j.dev.lean; if (j.timeToGround < .8) c.land = 1; } if (s.id === 'bremsen') c.lean = -1; return c;
  };
  for (const h of HILLS) it(`läuft auf ${h.name} durch alle Schritte`, () => {
    try { useHill(h.id); const j = setup(), t = new Tutorial(), seen = new Set<string>(); j.assist = .8; j.start(); let n = 0; while (!t.done && n++ < 120 * 120) { seen.add(t.step.id); const c = obey(t, j, n); j.step(c); t.after(j, c); } expect(t.done).toBe(true); expect([...seen]).toEqual(STEPS.map(s => s.id)); expect(j.fallen).toBeNull(); expect(t.retries).toBe(0); } finally { useHill('klopfer'); }
  });
  it('verpasster Absprung und verpasste Landung werden wiederholt, danach geht es trotzdem weiter', () => {
    const j = setup(), t = new Tutorial(); j.assist = .8; j.start(); let n = 0, notes = new Set<string>(); while (!t.done && n++ < 120 * 300) { const c = obey(t, j, n); if (t.step.id === 'sprung' && t.retries < 1) c.jump = false; if (t.step.id === 'landung') c.land = 0; j.step(c); t.after(j, c); if (t.note) notes.add(t.note); }
    expect(t.done).toBe(true); expect(notes.size).toBeGreaterThanOrEqual(2); expect(t.retries).toBeGreaterThan(2);
  });
});
