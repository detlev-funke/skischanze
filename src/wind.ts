import type { Weather, WeatherId, WindMode } from './types';

export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export const LEVELS: { id: WeatherId; name: string; text: string }[] = [
  { id: 'sun', name: 'Sonnentag', text: 'Blauer Himmel, wenig Wind' },
  { id: 'sunwind', name: 'Sonne und Wind', text: 'Klar, aber böig' },
  { id: 'rain', name: 'Regen', text: 'Nasse Spur, schwere Anzüge' },
  { id: 'snow', name: 'Schneefall', text: 'Neuschnee bremst den Anlauf' },
  { id: 'storm', name: 'Sturm', text: 'Sehr starker Wind, viele Pausen' },
  { id: 'rainstorm', name: 'Regen und Sturm', text: 'Alles auf einmal' },
  { id: 'random', name: 'Zufall', text: 'Wetter wechselt im Wettkampf' },
];
export const WINDS: { id: WindMode; name: string; text: string }[] = [
  { id: 'random', name: 'Wechselnd', text: 'Dreht zufällig zwischen Aufwind und Rückenwind' },
  { id: 'head', name: 'Aufwind', text: 'Trägt weit' }, { id: 'tail', name: 'Rückenwind', text: 'Drückt nach unten' }, { id: 'calm', name: 'Fast windstill', text: 'Faire Bedingungen' },
];
const BASE: Record<Exclude<WeatherId, 'random'>, Omit<Weather, 'id' | 'mean' | 'cross' | 'seed' | 'name'> & { strength: number }> = {
  sun: { sky: 'sun', rain: 0, snow: 0, airTemp: -3, snowTemp: -5, fog: 0, gust: .35, strength: .8 },
  sunwind: { sky: 'sun', rain: 0, snow: 0, airTemp: -1, snowTemp: -3, fog: 0, gust: 1.1, strength: 1.9 },
  rain: { sky: 'cloud', rain: 1, snow: 0, airTemp: 3, snowTemp: 0, fog: .55, gust: .4, strength: .7 },
  snow: { sky: 'cloud', rain: 0, snow: 1, airTemp: -8, snowTemp: -9, fog: .75, gust: .4, strength: .6 },
  storm: { sky: 'storm', rain: 0, snow: .15, airTemp: -4, snowTemp: -5, fog: .3, gust: 1.7, strength: 2.7 },
  rainstorm: { sky: 'storm', rain: 1, snow: 0, airTemp: 2, snowTemp: 0, fog: .6, gust: 1.6, strength: 2.4 },
};
export function makeWeather(id: WeatherId, wind: WindMode, r: () => number): Weather {
  const ids = Object.keys(BASE) as (keyof typeof BASE)[];
  const k = id === 'random' ? ids[Math.floor(r() * ids.length)] : id;
  const b = BASE[k], amp = b.strength * (.55 + .6 * r());
  const dir = wind === 'head' ? 1 : wind === 'tail' ? -.6 : wind === 'calm' ? 0 : r() < .5 ? 1 : -.6;
  const { strength, ...rest } = b;
  return { ...rest, id: k, name: LEVELS.find(l => l.id === k)!.name, mean: dir * amp, cross: (r() - .5) * strength * (wind === 'calm' ? .2 : .8), gust: wind === 'calm' ? b.gust * .35 : b.gust, seed: Math.floor(r() * 1e9), airTemp: Math.round(b.airTemp + (r() - .5) * 3), snowTemp: Math.min(0, Math.round(b.snowTemp + (r() - .5) * 3)) };
}

/** Zeitlich und örtlich veränderlicher Wind. along > 0 = Aufwind, cross > 0 = von links nach rechts. */
export class Wind {
  private c: { a: number; f: number; k: number; p: number; q: number }[] = [];
  constructor(public w: Weather) {
    const r = rng(w.seed || 1);
    for (let i = 0; i < 7; i++) { const f = .035 * 1.75 ** i; this.c.push({ a: .75 / (1 + i * .45), f: f * (.8 + .4 * r()), k: .004 * (1 + i * .8), p: r() * 6.283, q: r() * 6.283 }); }
  }
  at(t: number, s: number) {
    let a = 0, b = 0;
    for (const c of this.c) { const x = 6.283 * c.f * t + c.k * s; a += c.a * Math.sin(x + c.p); b += c.a * Math.sin(x * 1.13 + c.q); }
    return { along: this.w.mean + this.w.gust * a * .75, cross: this.w.cross + this.w.gust * b * .5 };
  }
  /** Mittel über fünf Messpunkte am Hang, wie die Anzeige am Turm. */
  mean(t: number) { let a = 0, c = 0; for (const s of [15, 55, 95, 135, 175]) { const w = this.at(t, s); a += w.along / 5; c += w.cross / 5; } return { along: a, cross: c }; }
}
/** Windkorridor der Jury (m/s, relativ zum Mittel der Bedingungen). */
export function corridor(w: Weather): [number, number] {
  const half = .75 + w.gust * .42 + Math.abs(w.mean) * .12;
  return [w.mean - half, w.mean + half];
}
export type Light = 'red' | 'yellow' | 'green';
export function trafficLight(wd: Wind, t: number): Light {
  const [lo, hi] = corridor(wd.w), m = wd.mean(t), cr = Math.abs(m.cross);
  const e = Math.max(lo - m.along, m.along - hi, cr - (1.6 + wd.w.gust * .4));
  return e > 0 ? 'red' : e > -.18 ? 'yellow' : 'green';
}
