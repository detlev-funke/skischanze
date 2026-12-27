import type { CoachMode } from './coach';
import type { Athlete, WeatherId, WindMode } from './types';
import type { Quality } from './render/engine';
import type { TiltMode } from './tilt';
export interface Settings { quality: Quality | 'auto'; assist: number; mute: boolean; tilt: TiltMode; coach: CoachMode; intro: boolean; cam: 'ich' | 'aussen' | 'tv'; weather: WeatherId; wind: WindMode; rounds: number; hill: string; field: string[] }
export interface Save { athletes: Athlete[]; settings: Settings; bests: Record<string, number>; v: number }
const KEY = 'skiflug.v1';
const G = { suit: 'allround', boots: 'mittel', skis: 'flug', wax: 'univ' };
const mk = (id: string, sex: 'm' | 'w', name: string, nation: string, cpu: boolean, c: [string, string, string], v: number[]): Athlete => ({ id, sex, name, nation, cpu, suitColor: c[0], helmetColor: c[1], skiColor: c[2], power: v[0], inrun: v[1], flight: v[2], landing: v[3], crouch: v[4], aggression: v[5], vstyle: v[6], side: v[7], clean: v[8], gear: { ...G } });
/** Alle Namen sind erfunden, passen aber zur jeweiligen Nation. */
export const defaults = (): Save => ({ v: 2, bests: {},
  athletes: [
    mk('p1', 'm', 'Springer 1', 'GER', false, ['#1b5fbf', '#e9b61c', '#d81e28'], [75, 72, 75, 72, 35, 55, 65, 50, 75]), mk('p2', 'm', 'Springer 2', 'GER', false, ['#c2202b', '#f1f3f5', '#1d6fd0'], [72, 75, 74, 75, 45, 50, 60, 50, 78]),
    mk('p3', 'w', 'Springerin 1', 'GER', false, ['#0f7f86', '#f4f5f7', '#f08a1d'], [74, 74, 76, 73, 35, 52, 66, 50, 77]), mk('p4', 'w', 'Springerin 2', 'GER', false, ['#7a2f8f', '#f2c53d', '#f4f5f7'], [73, 73, 75, 75, 42, 50, 62, 50, 78]),
    mk('m1', 'm', 'Lukas Brenner', 'GER', true, ['#20262e', '#d9b52a', '#c8202c'], [80, 82, 79, 77, 32, 55, 68, 50, 80]), mk('m2', 'm', 'Tobias Leitner', 'AUT', true, ['#b51f2a', '#ffffff', '#f0f0f0'], [84, 78, 82, 80, 30, 60, 70, 50, 82]),
    mk('m3', 'm', 'Henrik Nygård', 'NOR', true, ['#17305e', '#c8202c', '#ff7a1a'], [78, 86, 76, 70, 20, 72, 80, 58, 60]), mk('m4', 'm', 'Matej Kovač', 'SLO', true, ['#2f8f5b', '#e8f040', '#12b5a5'], [88, 74, 88, 74, 40, 78, 75, 46, 70]),
    mk('m5', 'm', 'Haruto Ishikawa', 'JPN', true, ['#e6e9ee', '#c8202c', '#c8202c'], [74, 82, 90, 88, 25, 48, 55, 50, 95]), mk('m6', 'm', 'Paweł Zieliński', 'POL', true, ['#d6d9de', '#b01c2e', '#ffd21c'], [80, 70, 72, 78, 55, 40, 40, 40, 74]),
    mk('m7', 'm', 'Mikko Lehtonen', 'FIN', true, ['#dfe6ef', '#1553a8', '#1553a8'], [68, 78, 70, 82, 60, 35, 20, 52, 85]), mk('m8', 'm', 'Simon Keller', 'SUI', true, ['#a8202a', '#f4f5f7', '#20262e'], [76, 80, 74, 84, 48, 42, 50, 50, 86]),
    mk('m9', 'm', 'Davide Moretti', 'ITA', true, ['#1d6fb8', '#1f8a4c', '#f0f0f0'], [73, 71, 71, 73, 38, 66, 72, 56, 64]),
    mk('w1', 'w', 'Johanna Seidel', 'GER', true, ['#20262e', '#d9b52a', '#c8202c'], [81, 80, 81, 79, 30, 54, 66, 50, 84]), mk('w2', 'w', 'Magdalena Steiner', 'AUT', true, ['#b51f2a', '#f4f5f7', '#ffffff'], [83, 79, 80, 82, 34, 58, 70, 50, 80]),
    mk('w3', 'w', 'Ingrid Haugen', 'NOR', true, ['#17305e', '#c8202c', '#f4f5f7'], [79, 84, 78, 74, 24, 66, 76, 54, 68]), mk('w4', 'w', 'Tjaša Zupan', 'SLO', true, ['#2f8f5b', '#e8f040', '#1d6fd0'], [87, 78, 90, 78, 32, 70, 74, 48, 80]),
    mk('w5', 'w', 'Yuna Matsumoto', 'JPN', true, ['#e6e9ee', '#c8202c', '#c8202c'], [74, 84, 87, 90, 26, 46, 56, 50, 94]), mk('w6', 'w', 'Emilia Nowak', 'POL', true, ['#d6d9de', '#b01c2e', '#ffd21c'], [74, 72, 71, 76, 50, 44, 48, 44, 74]),
    mk('w7', 'w', 'Camille Laurent', 'FRA', true, ['#1c3f94', '#e8eaee', '#d81e28'], [77, 77, 78, 80, 40, 52, 62, 52, 82]), mk('w8', 'w', 'Emily Parker', 'CAN', true, ['#c2202b', '#f4f5f7', '#20262e'], [82, 73, 76, 72, 42, 74, 72, 58, 62]),
    mk('w9', 'w', 'Sara Virtanen', 'FIN', true, ['#dfe6ef', '#1553a8', '#1553a8'], [70, 78, 72, 81, 56, 38, 30, 50, 86]),
  ],
  settings: { quality: 'auto', assist: .6, mute: false, tilt: 'off', coach: 'all', intro: false, cam: 'aussen', weather: 'sun', wind: 'random', rounds: 2, hill: 'klopfer', field: ['p1', 'm1', 'm2', 'm3', 'm4', 'm5'] },
});
const OLD: Record<string, string> = { c1: 'Matthias Hochegger', c2: 'Eirik Solvang', c3: 'Luka Zupanc', c4: 'Ryo Takahara', c5: 'Piotr Halny', c6: 'Antti Koskimaa' };
/** Gespeicherten Stand laden; ältere Stände bekommen die neuen Springerinnen und Springer, eigene Einträge bleiben. */
export function upgrade(s: any): Save {
  const d = defaults(), out: Save = { ...d, ...s, v: 2, bests: s.bests ?? (s.best ? { klopfer: s.best } : {}), athletes: s.athletes.map((a: Athlete) => ({ ...d.athletes[0], ...a, sex: a.sex === 'w' ? 'w' : 'm', gear: { ...G, ...a.gear } })), settings: { ...d.settings, ...s.settings } };
  delete (out as any).best; if ((s.v ?? 1) < 2) { out.athletes = out.athletes.filter(a => OLD[a.id] !== a.name); const have = new Set(out.athletes.map(a => a.id)); out.athletes.push(...d.athletes.filter(a => !have.has(a.id))); const ids = new Set(out.athletes.map(a => a.id)); const f = out.settings.field.filter(i => ids.has(i)); out.settings.field = f.length > 2 ? f : [...new Set([...f, ...d.settings.field.slice(1)])]; }
  return out;
}
export function loadSave(): Save { try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s?.athletes?.length) return upgrade(s); } catch { /* Speicher nicht verfügbar */ } return defaults(); }
export function writeSave(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ohne Speicher weiterspielen */ } }
export const NATIONS = ['GER', 'AUT', 'SUI', 'NOR', 'SLO', 'POL', 'JPN', 'FIN', 'CZE', 'ITA', 'USA', 'FRA', 'EST', 'KAZ', 'CAN'];
