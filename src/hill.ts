/**
 * Profil der Heini-Klopfer-Skiflugschanze (HS 235 / K 200).
 * s = waagerechte Entfernung ab Tischkante in Sprungrichtung, y = Höhe relativ zur Tischkante (m).
 * Belegte Maße: Anlauf 118 m, 38,7°, Tisch 8,5 m bei 11,2°, Tischhöhe 3,4 m, Aufsprung 33,9° am K-Punkt, 28° bei HS.
 * Radien sind nicht veröffentlicht und so gewählt, dass Tempo (108 km/h) und Talhöhe passen.
 */
export const HS = 235, K = 200, RECORD = 242.5;
export const INRUN_LEN = 118, TABLE_LEN = 8.5, TABLE_H = 3.4;
const RAD = Math.PI / 180;
export const GAMMA = 38.7 * RAD, ALPHA = 11.2 * RAD;
const R1 = 112;
const ARC1 = R1 * (GAMMA - ALPHA);
export const GATE_COUNT = 30;
/** Weg vom Balken bis zur Tischkante für eine Luke (1 = unterste). */
export const gateDistance = (gate: number) => 88 + (Math.min(GATE_COUNT, Math.max(1, gate)) - 1) * (30 / (GATE_COUNT - 1));

export interface P { s: number; y: number; a: number }

/** Anlauf: d = Weglänge zurück ab Tischkante. a = Gefällewinkel (rad, positiv = bergab). */
export function inrunAt(d: number): P {
  if (d <= TABLE_LEN) return { s: -d * Math.cos(ALPHA), y: d * Math.sin(ALPHA), a: ALPHA };
  let s = -TABLE_LEN * Math.cos(ALPHA), y = TABLE_LEN * Math.sin(ALPHA);
  const e = d - TABLE_LEN;
  if (e <= ARC1) {
    const a = ALPHA + e / R1;
    return { s: s - R1 * (Math.sin(a) - Math.sin(ALPHA)), y: y + R1 * (Math.cos(ALPHA) - Math.cos(a)), a };
  }
  s -= R1 * (Math.sin(GAMMA) - Math.sin(ALPHA)); y += R1 * (Math.cos(ALPHA) - Math.cos(GAMMA));
  const f = e - ARC1;
  return { s: s - f * Math.cos(GAMMA), y: y + f * Math.sin(GAMMA), a: GAMMA };
}
export const inrunCurvature = (d: number) => (d > TABLE_LEN && d < TABLE_LEN + ARC1 ? 1 / R1 : 0);

// ---- Aufsprunghang: Gefällewinkel als Funktion der Bogenlänge (= gemessene Weite) ----
const KEYS: [number, number][] = [
  [0, 9], [18, 14], [40, 21.5], [65, 28.5], [90, 33], [115, 35.4], [140, 36.2], [170, 35.8], [K, 33.9], [HS, 28],
  [255, 21.5], [275, 13.6], [295, 5.8], [310, 0.8], [322, -1.2], [345, -2.6], [375, -4], [420, -5], [470, -5],
];
function slopeDeg(w: number): number {
  let i = 0; while (i < KEYS.length - 2 && w > KEYS[i + 1][0]) i++;
  const t = (j: number) => { // Catmull-Rom-Tangente
    const a = KEYS[Math.max(0, j - 1)], b = KEYS[Math.min(KEYS.length - 1, j + 1)];
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const [x0, y0] = KEYS[i], [x1, y1] = KEYS[i + 1], h = x1 - x0, u = Math.min(1, Math.max(0, (w - x0) / h));
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * t(i) + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * t(i + 1);
}
const DW = 0.25, N = 420 / DW;
const LS = new Float64Array(N + 1), LY = new Float64Array(N + 1), LA = new Float64Array(N + 1);
LY[0] = -TABLE_H; LA[0] = slopeDeg(0) * RAD;
for (let i = 1; i <= N; i++) {
  const a = slopeDeg((i - 0.5) * DW) * RAD;
  LS[i] = LS[i - 1] + Math.cos(a) * DW; LY[i] = LY[i - 1] - Math.sin(a) * DW; LA[i] = slopeDeg(i * DW) * RAD;
}
export const PROFILE_END = LS[N];
/** Punkt auf dem Hang bei Weite w (Bogenlänge). */
export function slopeAt(w: number): P {
  const f = Math.min(N - 1e-6, Math.max(0, w / DW)), i = Math.floor(f), t = f - i;
  return { s: LS[i] + (LS[i + 1] - LS[i]) * t, y: LY[i] + (LY[i + 1] - LY[i]) * t, a: LA[i] + (LA[i + 1] - LA[i]) * t };
}
/** Weite (Bogenlänge) zu waagerechter Position s. */
export function distAt(s: number): number {
  if (s <= 0) return 0; if (s >= PROFILE_END) return N * DW;
  let lo = 0, hi = N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (LS[m] <= s) lo = m; else hi = m; }
  return (lo + (s - LS[lo]) / (LS[hi] - LS[lo])) * DW;
}
export const groundY = (s: number) => s >= PROFILE_END ? LY[N] + (s - PROFILE_END) * Math.tan(5 * RAD) * 0 : slopeAt(distAt(s)).y;
/** Halbe Breite der präparierten Fläche. */
export function halfWidth(w: number): number {
  const k: [number, number][] = [[0, 7], [60, 9.5], [120, 12], [200, 15.5], [235, 17], [290, 22], [330, 29], [370, 31], [420, 24]];
  let i = 0; while (i < k.length - 2 && w > k[i + 1][0]) i++;
  const t = Math.min(1, Math.max(0, (w - k[i][0]) / (k[i + 1][0] - k[i][0])));
  return k[i][1] + (k[i + 1][1] - k[i][1]) * t;
}
/** Sturzlinie: ab hier zählt ein Sturz nicht mehr. */
export const FALL_LINE = 305;
export const OUTRUN_END = 372;
