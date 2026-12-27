/**
 * Schanzenprofile. s = waagerechte Entfernung ab Tischkante in Sprungrichtung, y = Höhe relativ zur Tischkante (m),
 * w = Weite (Bogenlänge auf dem Hang). Alle Werte gelten für die mit useHill() gewählte Schanze.
 * Maße aus den FIS-Zertifikaten; b0, e und r2 sind so bestimmt, dass Höhe und Länge am K-Punkt sowie die Talhöhe zum Zertifikat passen.
 */
import { HILLS, type HillDef } from './hills';
export { HILLS, type HillDef };
const RAD = Math.PI / 180;

export let H: HillDef = HILLS[0];
export let HS = 235, K = 200, INRUN_LEN = 118, TABLE_LEN = 8.5, TABLE_H = 3.4, GAMMA = 0, ALPHA = 0, GATE_COUNT = 30;
/** Sturzlinie: ab hier zählt ein Sturz nicht mehr. */
export let FALL_LINE = 305;
export let OUTRUN_END = 372;
/** Letzte Weite des gebauten Profils und ihre waagerechte Lage. */
export let W_END = 420, PROFILE_END = 0;
let R1 = 112, ARC1 = 0, WK: [number, number][] = [];

/** Weg vom Balken bis zur Tischkante für eine Luke (1 = unterste). */
export const gateDistance = (gate: number) => INRUN_LEN - H.gateSpan + (Math.min(GATE_COUNT, Math.max(1, gate)) - 1) * (H.gateSpan / (GATE_COUNT - 1));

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
/** Wie inrunAt, aber zur waagerechten Lage s (s < 0). */
export function inrunAtS(s: number): P {
  const s1 = -TABLE_LEN * Math.cos(ALPHA), s2 = s1 - R1 * (Math.sin(GAMMA) - Math.sin(ALPHA)), y1 = TABLE_LEN * Math.sin(ALPHA);
  if (s >= s1) return { s, y: -s * Math.tan(ALPHA), a: ALPHA };
  if (s >= s2) { const a = Math.asin(Math.sin(ALPHA) + (s1 - s) / R1); return { s, y: y1 + R1 * (Math.cos(ALPHA) - Math.cos(a)), a }; }
  return { s, y: y1 + R1 * (Math.cos(ALPHA) - Math.cos(GAMMA)) + (s2 - s) * Math.tan(GAMMA), a: GAMMA };
}
export const inrunCurvature = (d: number) => (d > TABLE_LEN && d < TABLE_LEN + ARC1 ? 1 / R1 : 0);

// ---- Aufsprunghang: Gefällewinkel als Funktion der Bogenlänge (= gemessene Weite) ----
function spline(k: readonly (readonly [number, number])[], w: number): number {
  let i = 0; while (i < k.length - 2 && w > k[i + 1][0]) i++;
  const t = (j: number) => { const a = k[Math.max(0, j - 1)], b = k[Math.min(k.length - 1, j + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); }; // Catmull-Rom-Tangente
  const [x0, y0] = k[i], [x1, y1] = k[i + 1], h = x1 - x0, u = Math.min(1, Math.max(0, (w - x0) / h));
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * h * t(i) + (-2 * u3 + 3 * u2) * y1 + (u3 - u2) * h * t(i + 1);
}
/** Gefälle (Grad) nach Zertifikat: Vorbau, Radius P bis L, Übergangsbogen r2, Auslauf. */
export function certSlope(h: HillDef, w: number): number {
  const c = h.cert!, mix = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
  if (w <= c.P) return c.b0 + (c.bP - c.b0) * (1 - (1 - Math.max(0, w) / c.P) ** c.e);
  if (w <= h.K) return mix(c.bP, c.bK, (w - c.P) / (h.K - c.P));
  if (w <= c.L) return mix(c.bK, c.bL, (w - h.K) / (c.L - h.K));
  return Math.max(c.out, c.bL - (w - c.L) / c.r2 / RAD);
}
/** Weite, an der der Übergangsbogen den Auslauf erreicht (Punkt U). */
export const transitionEnd = (h: HillDef) => h.cert ? h.cert.L + (h.cert.bL - h.cert.out) * RAD * h.cert.r2 : 310;

const DW = 0.25; let N = 0, LS = new Float64Array(1), LY = LS, LA = LS;
export function useHill(id: string): HillDef {
  const h = H = HILLS.find(x => x.id === id) ?? HILLS[0]; HS = h.HS; K = h.K; INRUN_LEN = h.inrunLen; TABLE_LEN = h.tableLen; TABLE_H = h.tableH; GAMMA = h.gamma * RAD; ALPHA = h.alpha * RAD; GATE_COUNT = h.gates; R1 = h.r1; ARC1 = R1 * (GAMMA - ALPHA);
  if (h.cert) { const U = transitionEnd(h); FALL_LINE = Math.round(U + 4); OUTRUN_END = Math.round(Math.max(FALL_LINE + 66, U + h.cert.a - 6)); W_END = OUTRUN_END + 46; } else { FALL_LINE = 305; OUTRUN_END = 372; W_END = 420; }
  const raw = h.keys ? (w: number) => spline(h.keys!, w) : (w: number) => { let s = 0; for (let i = -4; i <= 4; i++) s += certSlope(h, Math.max(0, w + i * 1.2)); return s / 9; }; // Knicke zwischen den Radien leicht glätten
  N = Math.round(W_END / DW); LS = new Float64Array(N + 1); LY = new Float64Array(N + 1); LA = new Float64Array(N + 1); LY[0] = -TABLE_H; LA[0] = raw(0) * RAD;
  for (let i = 1; i <= N; i++) { const a = raw((i - 0.5) * DW) * RAD; LS[i] = LS[i - 1] + Math.cos(a) * DW; LY[i] = LY[i - 1] - Math.sin(a) * DW; LA[i] = raw(i * DW) * RAD; }
  PROFILE_END = LS[N];
  const [k, u] = h.halfW; WK = h.keys ? [[0, 7], [60, 9.5], [120, 12], [200, 15.5], [235, 17], [290, 22], [330, 29], [370, 31], [420, 24]] : [[0, k * .5], [K * .3, k * .64], [K * .6, k * .8], [K, k], [HS, k * 1.05], [FALL_LINE - 8, u], [FALL_LINE + 24, u * 1.3], [OUTRUN_END, u * 1.4], [W_END, u * 1.1]];
  return h;
}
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
export const groundY = (s: number) => s >= PROFILE_END ? LY[N] : slopeAt(distAt(s)).y;
/** Halbe Breite der präparierten Fläche. */
export function halfWidth(w: number): number {
  const k = WK; let i = 0; while (i < k.length - 2 && w > k[i + 1][0]) i++;
  const t = Math.min(1, Math.max(0, (w - k[i][0]) / (k[i + 1][0] - k[i][0])));
  return k[i][1] + (k[i + 1][1] - k[i][1]) * t;
}
/** Überträgt eine Weite der Heini-Klopfer-Schanze auf dieselbe Stelle der gewählten Schanze (K-Punkt auf K-Punkt usw.). */
export function mapW(w: number): number {
  const a = [0, 200, 235, 305, 372, 420], b = [0, K, HS, FALL_LINE, OUTRUN_END, W_END]; let i = 0; while (i < 4 && w > a[i + 1]) i++;
  return b[i] + (w - a[i]) / (a[i + 1] - a[i]) * (b[i + 1] - b[i]);
}
let RS: Float64Array | null = null;
/** Wie mapW, aber für die waagerechte Entfernung s (auch im Anlauf, s < 0). */
export function mapS(s: number): number {
  if (H.id === HILLS[0].id) return s; if (s < 0) return s * INRUN_LEN / 118; const r = RS!, n = r.length - 1; if (s >= r[n]) return PROFILE_END + s - r[n];
  let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r[m] <= s) lo = m; else hi = m; } return slopeAt(mapW((lo + (s - r[lo]) / (r[hi] - r[lo])) * DW)).s;
}
/** Zuschauerränge neben dem Auslauf: Beginn, Ende, Breite. */
export const banks = () => ({ left: { s0: mapS(176), s1: mapS(322), width: H.stands[0] }, right: { s0: mapS(200), s1: mapS(318), width: H.stands[1] } });
useHill(HILLS[0].id); RS = LS;
