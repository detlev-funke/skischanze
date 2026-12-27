import type { Athlete, WeatherId, WindMode } from './types';
import type { Quality } from './render/engine';
import type { TiltMode } from './tilt';
export interface Settings { quality: Quality | 'auto'; assist: number; mute: boolean; tilt: TiltMode; cam: 'ich' | 'aussen' | 'tv'; weather: WeatherId; wind: WindMode; rounds: number; field: string[] }
export interface Save { athletes: Athlete[]; settings: Settings; best: number }
const KEY = 'skiflug.v1';
const G = { suit: 'allround', boots: 'mittel', skis: 'flug', wax: 'univ' };
const mk = (id: string, name: string, nation: string, cpu: boolean, c: [string, string, string], v: number[]): Athlete => ({ id, name, nation, cpu, suitColor: c[0], helmetColor: c[1], skiColor: c[2], power: v[0], inrun: v[1], flight: v[2], landing: v[3], crouch: v[4], aggression: v[5], vstyle: v[6], side: v[7], clean: v[8], gear: { ...G } });
/** Alle Namen sind erfunden. */
export const defaults = (): Save => ({
  athletes: [
    mk('p1', 'Springer 1', 'GER', false, ['#1b5fbf', '#e9b61c', '#d81e28'], [75, 72, 75, 72, 35, 55, 65, 50, 75]), mk('p2', 'Springer 2', 'GER', false, ['#c2202b', '#f1f3f5', '#1d6fd0'], [72, 75, 74, 75, 45, 50, 60, 50, 78]),
    mk('c1', 'Matthias Hochegger', 'AUT', true, ['#b51f2a', '#ffffff', '#f0f0f0'], [84, 78, 82, 80, 30, 60, 70, 50, 82]), mk('c2', 'Eirik Solvang', 'NOR', true, ['#17305e', '#c8202c', '#ff7a1a'], [78, 86, 76, 70, 20, 72, 80, 58, 60]),
    mk('c3', 'Luka Zupanc', 'SLO', true, ['#2f8f5b', '#e8f040', '#12b5a5'], [88, 74, 88, 74, 40, 78, 75, 46, 70]), mk('c4', 'Ryo Takahara', 'JPN', true, ['#e6e9ee', '#c8202c', '#c8202c'], [74, 82, 90, 88, 25, 48, 55, 50, 95]),
    mk('c5', 'Piotr Halny', 'POL', true, ['#d6d9de', '#b01c2e', '#ffd21c'], [80, 70, 72, 78, 55, 40, 40, 40, 74]), mk('c6', 'Antti Koskimaa', 'FIN', true, ['#dfe6ef', '#1553a8', '#1553a8'], [68, 78, 70, 82, 60, 35, 20, 52, 85]),
  ],
  settings: { quality: 'auto', assist: .6, mute: false, tilt: 'off', cam: 'aussen', weather: 'sun', wind: 'random', rounds: 2, field: ['p1', 'c1', 'c2', 'c3', 'c4', 'c5'] }, best: 0,
});
export function loadSave(): Save { const d = defaults(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s?.athletes?.length) return { ...d, ...s, athletes: s.athletes.map((a: Athlete) => ({ ...d.athletes[0], ...a, gear: { ...G, ...a.gear } })), settings: { ...d.settings, ...s.settings } }; } catch { /* Speicher nicht verfügbar */ } return d; }
export function writeSave(s: Save) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ohne Speicher weiterspielen */ } }
export const NATIONS = ['GER', 'AUT', 'SUI', 'NOR', 'SLO', 'POL', 'JPN', 'FIN', 'CZE', 'ITA', 'USA', 'FRA', 'EST', 'KAZ', 'CAN'];
