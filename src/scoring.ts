/** Wertung nach FIS-Regeln: Weite, fünf Punktrichter (beste/schlechteste Note gestrichen), Wind- und Lukenausgleich. */
import { H, HS, K } from './hill';
import type { JumpResult } from './physics';
import { rng } from './wind';

/** Skifliegen: K-Punkt 120 Punkte, je Meter 1,2. Großschanze: K-Punkt 60 Punkte, je Meter 1,8. */
export const meterValue = () => H.fly ? 1.2 : 1.8, kPoints = () => H.fly ? 120 : 60;
export const windFactor = () => meterValue() * (HS - 36) / 20; // Punkte je m/s
export const TAIL_BONUS = 1.21;
export interface Judge { nation: string; flight: number; landing: number; outrun: number; total: number; dropped: boolean }
export interface Score { distance: number; distPts: number; judges: Judge[]; style: number; windPts: number; gatePts: number; total: number; notes: string[] }

const half = (x: number) => Math.round(x * 2) / 2;
export function scoreJump(r: JumpResult, refGate: number, seed: number): Score {
  const rand = rng(seed ^ 0x51ed), notes: string[] = [], d = r.dev;
  // Flug: höchstens 5 Punkte Abzug
  const fl = Math.min(5, d.lean * 2.2 + d.feet * 1.9 + d.roll * 2.4 + Math.max(0, d.wobble - .5) * .75 + Math.max(0, d.drift - 3) * .12 + (r.distance < K * .6 ? 1.5 : r.distance < K * .8 ? .8 : 0));
  if (d.lean > .35) notes.push('Körperlage war oft zu steil oder zu flach'); if (d.feet > .35) notes.push('Ski standen unruhig in der Luft'); if (d.roll > .3) notes.push('Seitlich gekippt');
  if (d.wobble > 1.5) notes.push('Viele sichtbare Korrekturen im Flug');
  // Landung: höchstens 5 Punkte Abzug; ohne Telemark mindestens 2
  let la = (1 - r.landQ) * 1.9;
  if (r.fall === 'landing' || r.fall === 'air') { la = 5; notes.push('Sturz bei der Landung'); }
  else if (r.landType !== 1) { la = Math.min(5, la + (r.landType === 2 ? 2 : 3)); notes.push(r.landType === 2 ? 'Kein Telemark' : 'Landung nicht vorbereitet'); }
  else notes.push(r.landQ > .55 ? 'Sauberer Telemark' : 'Telemark, aber wacklig');
  // Ausfahrt bis zur Sturzlinie: höchstens 7 Punkte Abzug
  let ou = Math.max(0, .55 - r.outrunQ) * 3.2;
  if (r.fall) ou = 7; if (r.fall === 'outrun') notes.push('Sturz vor der Sturzlinie');
  if (r.timing === null) notes.push('Kein Absprung ausgelöst'); else if (Math.abs(r.timing) < .05) notes.push('Absprung perfekt getroffen'); else notes.push(r.timing > 0 ? `Absprung ${(r.timing * 1000).toFixed(0)} ms zu früh` : `Absprung ${(-r.timing * 1000).toFixed(0)} ms zu spät`);
  const judges: Judge[] = ['GER', 'AUT', 'NOR', 'SLO', 'POL'].map(nation => {
    const j = () => (rand() + rand() - 1) * .55, flight = half(Math.min(5, Math.max(0, fl + j()))), landing = half(Math.min(5, Math.max(r.landType === 1 && !r.fall ? 0 : r.landType === 0 ? 3 : 2, la + j()))), outrun = r.fall ? 7 : half(Math.max(0, ou + j() * .4));
    return { nation, flight, landing, outrun, total: 20 - flight - landing - outrun, dropped: false };
  });
  const o = [...judges].sort((a, b) => a.total - b.total); o[0].dropped = o[4].dropped = true;
  const style = o[1].total + o[2].total + o[3].total;
  const distPts = kPoints() + (r.distance - K) * meterValue();
  const windPts = Math.round(-r.wind * windFactor() * (r.wind < 0 ? TAIL_BONUS : 1) * 10) / 10;
  const gatePts = Math.round((refGate - r.gate) * H.gateFactor * 10) / 10;
  return { distance: r.distance, distPts, judges, style, windPts, gatePts, total: Math.max(0, Math.round((distPts + style + windPts + gatePts) * 10) / 10), notes };
}
