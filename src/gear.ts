import type { Gear, Weather } from './types';

export interface Item { id: string; name: string; text: string; stats: [string, number][] }
export interface Suit extends Item { lift: number; drag: number; inrun: number; gust: number; soak: number }
export interface Boots extends Item { power: number; feet: number; stab: number; land: number }
export interface Skis extends Item { lift: number; drag: number; roll: number; glide: number; land: number }
export interface Wax extends Item { temp: [number, number]; wet: number; fresh: number }

export const SUITS: Suit[] = [
  { id: 'allround', name: 'Allround', text: 'Ausgewogen, verzeiht viel.', lift: 1, drag: 1, inrun: 1, gust: 1, soak: .6, stats: [['Auftrieb', 3], ['Tempo', 3], ['Ruhe', 3], ['Nässe', 3]] },
  { id: 'segel', name: 'Segel', text: 'Trägt lange, fängt aber jede Böe ein.', lift: 1.045, drag: 1.03, inrun: 1.07, gust: 1.4, soak: .85, stats: [['Auftrieb', 5], ['Tempo', 2], ['Ruhe', 1], ['Nässe', 2]] },
  { id: 'pfeil', name: 'Pfeil', text: 'Eng und schnell, braucht Aufwind.', lift: .968, drag: .94, inrun: .88, gust: .7, soak: .5, stats: [['Auftrieb', 2], ['Tempo', 5], ['Ruhe', 5], ['Nässe', 3]] },
  { id: 'regen', name: 'Regenhaut', text: 'Imprägniert, bleibt auch im Regen leicht.', lift: .988, drag: 1, inrun: .99, gust: .95, soak: .08, stats: [['Auftrieb', 2.5], ['Tempo', 3], ['Ruhe', 3], ['Nässe', 5]] },
];
export const BOOTS: Boots[] = [
  { id: 'mittel', name: 'Medium', text: 'Solider Kompromiss.', power: 1, feet: 1, stab: 1, land: 1, stats: [['Absprung', 3], ['Fußgefühl', 3], ['Landung', 3]] },
  { id: 'hart', name: 'Hart', text: 'Viel Kraft am Tisch, träge Füße.', power: 1.08, feet: .72, stab: 1.15, land: .95, stats: [['Absprung', 5], ['Fußgefühl', 1.5], ['Landung', 2.5]] },
  { id: 'weich', name: 'Weich', text: 'Ski lassen sich fein führen.', power: .95, feet: 1.35, stab: .9, land: 1, stats: [['Absprung', 2], ['Fußgefühl', 5], ['Landung', 3]] },
  { id: 'telemark', name: 'Telemark', text: 'Knickt weich ab, sicherer Ausfallschritt.', power: .97, feet: 1, stab: 1, land: 1.35, stats: [['Absprung', 2.5], ['Fußgefühl', 3], ['Landung', 5]] },
];
export const SKIS: Skis[] = [
  { id: 'flug', name: 'Flugski 252', text: 'Standard fürs Skifliegen.', lift: 1, drag: 1, roll: 1, glide: 1, land: 1, stats: [['Auftrieb', 3], ['Gleiten', 3], ['Wendigkeit', 3], ['Landung', 3]] },
  { id: 'lang', name: 'Langski 260', text: 'Mehr Fläche, reagiert träge.', lift: 1.028, drag: 1.012, roll: .72, glide: .98, land: .92, stats: [['Auftrieb', 5], ['Gleiten', 2.5], ['Wendigkeit', 1.5], ['Landung', 2]] },
  { id: 'kurz', name: 'Kurzski 238', text: 'Sehr wendig, gut bei Seitenwind.', lift: .974, drag: .98, roll: 1.4, glide: 1, land: 1.15, stats: [['Auftrieb', 2], ['Gleiten', 3], ['Wendigkeit', 5], ['Landung', 4]] },
  { id: 'renn', name: 'Rennbelag 248', text: 'Schnellster Belag in der Spur.', lift: .988, drag: .99, roll: 1, glide: 1.16, land: 1, stats: [['Auftrieb', 2.5], ['Gleiten', 5], ['Wendigkeit', 3], ['Landung', 3]] },
];
export const WAXES: Wax[] = [
  { id: 'kalt', name: 'Kalt (blau)', text: 'Trockener Schnee, −15 bis −7 °C.', temp: [-15, -7], wet: 0, fresh: .8, stats: [['Kälte', 5], ['Nässe', 1], ['Neuschnee', 4]] },
  { id: 'univ', name: 'Universal (violett)', text: 'Schnee von −8 bis −2 °C.', temp: [-8, -2], wet: .3, fresh: .5, stats: [['Kälte', 3], ['Nässe', 2], ['Neuschnee', 3]] },
  { id: 'warm', name: 'Warm (rot)', text: 'Weicher Schnee, −3 bis +1 °C.', temp: [-3, 1], wet: .6, fresh: .3, stats: [['Kälte', 1], ['Nässe', 4], ['Neuschnee', 2]] },
  { id: 'hydro', name: 'Hydro (gelb)', text: 'Nasse Spur und Regen.', temp: [-1, 5], wet: 1, fresh: .1, stats: [['Kälte', 1], ['Nässe', 5], ['Neuschnee', 1]] },
];
const pick = <T extends Item>(l: T[], id: string) => l.find(x => x.id === id) ?? l[0];
export const gearOf = (g: Gear) => ({ suit: pick(SUITS, g.suit), boots: pick(BOOTS, g.boots), skis: pick(SKIS, g.skis), wax: pick(WAXES, g.wax) });

/** Gleitreibung aus Wachs, Schneetemperatur, Nässe und Neuschnee. */
export function friction(g: Gear, w: Weather): number {
  const { wax, skis } = gearOf(g);
  const out = Math.max(0, wax.temp[0] - w.snowTemp, w.snowTemp - wax.temp[1]);
  const wet = w.rain, fresh = w.snow;
  return (0.021 + Math.min(.016, out * 0.0021) + wet * (1 - wax.wet) * 0.011 + fresh * (1 - wax.fresh) * 0.007 + wet * .002) / skis.glide;
}
/** Material, das ein Computergegner bzw. die Jury-Referenz wählen würde. */
export function sensibleGear(w: Weather): Gear {
  const wax = WAXES.map(x => x.id).sort((a, b) => friction({ suit: '', boots: '', skis: 'flug', wax: a }, w) - friction({ suit: '', boots: '', skis: 'flug', wax: b }, w))[0];
  return { wax, suit: w.rain > .3 ? 'regen' : w.gust > 1.2 ? 'allround' : w.mean > 1 ? 'pfeil' : 'segel', boots: 'mittel', skis: Math.abs(w.cross) > 1 ? 'kurz' : 'flug' };
}
