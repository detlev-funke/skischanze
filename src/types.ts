export interface Controls { lean: number; roll: number; feet: number; v: number; jump: boolean; land: 0 | 1 | 2 } // land: 1 = Telemark, 2 = beidbeinig
export const noControls = (): Controls => ({ lean: 0, roll: 0, feet: 0, v: 0, jump: false, land: 0 });

/** Fähigkeiten und Stil eines Springers. Regler 0..100, bei Stilreglern ist 50 die Mitte. */
export interface Athlete {
  id: string; name: string; nation: string; cpu: boolean; sex: 'm' | 'w';
  suitColor: string; helmetColor: string; skiColor: string;
  power: number; inrun: number; flight: number; landing: number;
  crouch: number;      // 0 = tiefe Hocke, 100 = hohe Hocke
  aggression: number;  // 0 = zurückhaltend, 100 = sehr aggressiv nach vorn
  vstyle: number;      // 0 = H-Stil (parallel), 100 = weiter V-Stil
  side: number;        // 0 = zieht nach links, 50 = mittig, 100 = zieht nach rechts
  clean: number;       // 0 = wackelnd/wild, 100 = perfekt ruhig
  gear: Gear;
}
export interface Gear { suit: string; boots: string; skis: string; wax: string }

export type WeatherId = 'sun' | 'rain' | 'snow' | 'storm' | 'rainstorm' | 'sunwind' | 'random';
export type WindMode = 'random' | 'head' | 'tail' | 'calm';
export interface Weather {
  id: WeatherId; name: string; sky: 'sun' | 'cloud' | 'storm';
  rain: number; snow: number; airTemp: number; snowTemp: number; fog: number;
  mean: number; gust: number; cross: number; // m/s; mean > 0 = Aufwind
  seed: number;
}
