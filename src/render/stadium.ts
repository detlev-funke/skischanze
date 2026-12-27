/** Alles rund um Hang und Auslauf: Richterturm, Trainerpodest, Aufzug, Tribüne, Flutlicht, Netze, Kameratürme, Zielgebäude. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { H, HS, K, OUTRUN_END, distAt, groundY, halfWidth, mapS, mapW, slopeAt } from '../hill';
import { chalet } from './inrun';
import { FONT, NOISE, sign, type Kit, type Mat } from './kit';

type P2 = [number, number];
/** Reihe von Fenstern oder Feldern als Band auf der Hangseite. */
const cx = () => 15.5 * H.coach, CS = -6;
export const coachPlace = (k: Kit) => { const x = cx(), y = H.style === 'kragarm' ? Math.max(k.T.height(x, CS) + 1, -1.6) : Math.max(k.T.height(x, CS) + 1, k.T.height(x + 4, CS) + 1, -1.6); return { x, y, s: CS }; };

export function buildStadium(k: Kit) {
  lift(k); judges(k); coaches(k); grandstand(k); lights(k); fences(k); cameras(k); finish(k);
}

/** Schrägaufzug: Schienen auf Betonstützen, Kabine, zwei Stationen (OSM: Tal- bis Bergstation). */
function lift(k: Kit) {
  const T = k.T, LS = H.lift, X1 = 33, S1 = mapS(LS < 0 ? 156 : 181), S0 = mapS(-44), a = [X1 * LS, T.height(X1 * LS, S1) + 1.2, S1], b = [12 * LS, T.height(12 * LS, S0) + 3, S0], n = 24, P = (t: number, dx = 0, dy = 0) => [a[0] + (b[0] - a[0]) * t + dx, a[1] + (b[1] - a[1]) * t + dy, a[2] + (b[2] - a[2]) * t];
  for (const o of [-.55, .55]) k.beam('steel', P(0, o), P(1, o), .14, .22); k.beam('concrete', P(0, 0, -.3), P(1, 0, -.3), 1.7, .3);
  for (let i = 0; i <= n; i++) { const p = P(i / n), h = p[1] - T.height(p[0], p[2]); if (h > .4) k.box('concrete', .55, h + 1, .55, p[0], p[1] - h / 2 - .75, p[2]); } k.thin(() => { for (let i = 0; i <= 90; i++) { const p = P(i / 90, 0, -.02); k.box('steel', 1.4, .08, .16, p[0], p[1], p[2]); } });
  const c = P(.62); k.box('red', 2.3, .5, 3.2, c[0], c[1] + .45, c[2]); k.box('glass', 2.2, 1.7, 3.1, c[0], c[1] + 1.55, c[2]); k.box('red', 2.35, .25, 3.3, c[0], c[1] + 2.5, c[2]); k.cap(2.3, 3.2, c[0], c[1] + 2.62, c[2], .14);
  const wood = H.id === 'bischofshofen' || H.id === 'klopfer', st = (x: number, s: number, w: number, d: number) => { const g = Math.min(T.height(x - 4, s), T.height(x + 4, s), T.height(x, s - 4), T.height(x, s + 4)) - 1, y = T.height(x, s); if (wood) { chalet(k, x, y + .4, s, w, d, 3.4, g); return; } k.box('concrete', w, y - g + 1, d, x, (y + g + 1) / 2, s); k.box('alu', w, 3.6, d, x, y + 2.8, s); k.box('glass', w * .8, 2, .1, x, y + 2.7, s + d / 2 + .02); k.box('glass', .1, 2, d * .7, x - LS * (w / 2 + .02), y + 2.7, s); k.box('anthra', w + .8, .35, d + .8, x, y + 4.75, s); k.cap(w + .8, d + .8, x, y + 4.92, s, .32); };
  st((X1 + 1) * LS, S1 + 7, 7, 8); st(15 * LS, S0 - 3, 7, 7);
}

/** Sprungrichterturm neben dem Hang: Kabinen mit Blick auf die Bahn, je Schanze eigene Bauform. */
function judges(k: Kit) {
  const J = H.judges.side, p = slopeAt(H.judges.w), s0 = p.s, x = H.judges.off * J, T = k.T, gy = Math.min(T.height(x, s0), T.height(x, s0 + 5), T.height(x + 3 * J, s0)), top = Math.max(gy + 12.5, p.y + 11), W = -J; // W = Richtung zur Bahn
  /** Baukörper mit Fensterband zur Bahn. */
  const room = (m: Mat, w: number, h: number, d: number, X: number, y: number, s: number, win = 1.35) => { k.box(m, w, h, d, X, y + h / 2, s); k.box('glass', .12, win, d - .5, X + W * (w / 2 + .02), y + h * .56, s); k.box('glass', w * .55, win, .12, X + W * w * .12, y + h * .56, s + d / 2 + .02); k.box('anthra', w + .5, .22, d + .3, X + W * .15, y + h + .1, s); k.cap(w + .5, d + .3, X + W * .15, y + h + .2, s, .24); };
  if (H.id === 'innsbruck') { // metallverkleidet, gestaffelt mit Pultdächern
    for (let i = 0; i < 3; i++) { const s = s0 - 5 + i * 5, y = top - 6 - i * 2.4, w = 6.4; k.at(x, 0, s, 0, () => { const u = w / 2; k.arch('alu', J > 0 ? [[-u, gy - 1], [u, gy - 1], [u, y + 3.4], [-u, y + 5.2]] : [[-u, gy - 1], [u, gy - 1], [u, y + 5.2], [-u, y + 3.4]], -2.5, 2.5); k.box('glass', .12, 1.6, 4.4, W * (u + .02), y + 3, 0); k.box('glass', .12, 1.6, 4.4, W * (u + .02), y + .4, 0); k.box('anthra', w + 1, .2, 5.1, 0, y + 4.5, 0, 0, 0); }); k.cap(6.2, 4.8, x, y + 4.55, s, .3); }
    return; }
  if (H.id === 'garmisch') { // weißer, auskragender Kasten
    k.box('concrete', 4.6, top - 5 - gy + 2, 6, x + J * 1.8, (top - 5 + gy) / 2 - 1, s0); k.box('white', 9, 5.6, 15, x + W * 1.4, top - 2.4, s0); for (const o of [-1.2, 1.35]) k.box('glass', .14, 1.5, 14.2, x + W * 5.92, top - 2.4 + o, s0); k.box('glass', 6, 4, .14, x + W * 1.6, top - 2.4, s0 + 7.52); k.box('anthra', 9.3, .3, 15.3, x + W * 1.4, top + .5, s0); k.cap(9.3, 15.3, x + W * 1.4, top + .65, s0, .34); k.rail([[x + W * 6.6, top - 5.3, s0 - 7.4], [x + W * 6.6, top - 5.3, s0 + 7.4]], { h: 1.1 }); k.box('concrete', 1.4, .3, 15, x + W * 6.2, top - 5.4, s0); return; }
  if (H.id === 'bischofshofen' || H.id === 'oberstdorf') { // Schaft mit breiteren Obergeschossen
    const m: Mat = H.id === 'oberstdorf' ? 'concrete' : 'plaster'; k.box(m, 5, top - 5.6 - gy + 2, 6.4, x + J, (top - 5.6 + gy) / 2 - 1, s0); k.box('glass', .1, top - gy - 9, 1.2, x + J + W * 2.52, (top + gy) / 2 - 3.4, s0 - 1.8);
    for (let i = 0; i < 2; i++) { const y = top - 5.6 + i * 2.9; k.box(m, 6.6 + i, 2.8, 12 + i * 1.4, x + W * i * .5, y + 1.4, s0); k.box('glass', .12, 1.45, 11.4 + i * 1.4, x + W * (3.33 + i), y + 1.6, s0); k.box('glass', 4.6, 1.45, .12, x + W * .4, y + 1.6, s0 + 6.02 + i * .7); k.box('anthra', 7 + i, .16, 12.4 + i * 1.4, x + W * i * .5, y + 2.86, s0); } k.cap(8.2, 13.9, x + W * .5, top + .22, s0, .34); k.beam('steel', [x + J * 2, top, s0 - 4], [x + J * 2, top + 7, s0 - 4], .12, .05, 6); return; }
  if (H.id === 'planica') { // Betonrahmen mit Lärchenlamellen
    for (const o of [-5.4, 0, 5.4]) k.box('concrete', 6.4, top - gy + 2, .5, x, (top + gy) / 2 - 1, s0 + o); for (let i = 0; i < 4; i++) { const y = top - 2.9 - i * 2.9; if (y < gy) break; k.box('concrete', 6.8, .3, 11.6, x, y, s0); for (const o of [-2.7, 2.7]) k.box('glass', 5.6, 2.5, 4.8, x, y + 1.4, s0 + o); k.thin(() => { for (let q = -5.2; q < 5.3; q += .55) k.box('wood', .1, 2.6, .12, x - W * 3.25, y + 1.4, s0 + q); }); } k.box('concrete', 7.2, .35, 12, x, top + .1, s0); k.cap(7.2, 12, x, top + .27, s0, .36); return; }
  // Gestaffelte Kabinen vor einem Treppenschacht (Klopfer aus Holz, Vikersund grau)
  const m: Mat = H.id === 'klopfer' ? 'wood' : 'anthra'; k.box('concrete', 3.4, top + 1 - gy, 4, x + 2.9 * J, (top + gy) / 2 - 1.2, s0); k.box('glass', .1, top - gy - 3, .9, x + 4.62 * J, (top + gy) / 2, s0); k.cap(3.4, 4, x + 2.9 * J, top - .72, s0, .26);
  for (let i = 0; i < 5; i++) { const y = top - .9 - i * 1.5, s = s0 - 6 + i * 3; room(m, 3.2, 2.55, 2.86, x, y - 1.3, s, 1.2); k.rail([[x + W * 2.4, y - 1.4, s - 1.4], [x + W * 2.4, y - 1.4, s + 1.4]], { h: 1, gap: 1.4, bars: 2, snow: false }); k.box('steel', .9, .1, 2.9, x + W * 2.0, y - 1.42, s); }
  for (const s of [-6, 0, 6]) for (const o of [-1.3, 1.3]) k.box('steel', .28, top - 5 - gy, .28, x + o, (top + gy) / 2 - 3.4 + (s < 0 ? 1 : 0), s0 + s); for (const [q, r] of [[-6, 0], [0, 6]]) { k.beam('steel', [x + 1.3 * W, gy, s0 + q], [x + 1.3 * W, top - 9, s0 + r], .16); k.beam('steel', [x + 1.3 * W, gy, s0 + r], [x + 1.3 * W, top - 9, s0 + q], .16); }
}

/** Trainerpodest: Gerüst mit Bohlen, Planen und Treppe. */
function coaches(k: Kit) {
  const { x, y } = coachPlace(k), T = k.T, W = 9.4;
  for (let i = 0; i < 4; i++) { const Y = y + i * .55, S = CS - i * 1.5; k.box('wood', W, .1, 1.42, x, Y, S); k.box('steel', W, .16, .08, x, Y - .13, S + .7); k.rail([[x - W / 2, Y, S + .7], [x + W / 2 - (i ? 1.6 : 0), Y, S + .7]], { h: i ? 1.08 : .95, gap: 2.35, bars: 2, snow: i % 2 === 0 }); }
  for (const X of [-W / 2, -W / 4, 0, W / 4, W / 2]) { let q: number[] | null = null; for (const S of [.66, -2.2, -5.2]) { const g = T.height(x + X, CS + S) - .6, t = y + (S < 0 ? -S * .366 : 0); k.beam('steel', [x + X, g, CS + S], [x + X, t, CS + S], .1, .1, 6); if (q) k.thin(() => { k.beam('steel', q!, [x + X, t - .3, CS + S], .06); k.beam('steel', [q![0], y - .4, q![2]], [x + X, g + .6, CS + S], .06); }); q = [x + X, g + .6, CS + S]; } }
  k.rail([[x - W / 2, y, CS + .7], [x - W / 2, y + 1.65, CS - 5.2]], { h: 1.1, gap: 1.5 }); k.rail([[x + W / 2, y + 1.1, CS - 3.2], [x + W / 2, y + 1.65, CS - 5.2]], { h: 1.1, gap: 1.5 }); // beim Trainer offen: dort schaut das Zusatzbild hinein
  k.rail([[x - W / 2, y + 1.65, CS - 5.2], [x + W / 2, y + 1.65, CS - 5.2]], { h: 1.1, gap: 2.3 });
  k.box('blue', W, .8, .04, x, y - .62, CS + .72); k.cap(W * .4, .5, x - W * .25, y + 1.7, CS - 4.9, .12);
}

/** Überdachte Tribüne rechts am Auslauf. Die Stufen passen zu den Zuschauern in crowd.ts. */
function grandstand(k: Kit) {
  const G = mapS(258), gx = halfWidth(distAt(G)) + 13, y = groundY(G) + 5.4, L = 41, T = k.T; for (let i = 0; i < 8; i++) { k.box('concrete', .87, .6 + i * .62, L, gx + i * .85, y - .4 + i * .31, G); k.box('blue', .3, .06, L - 2, gx + i * .85 + .22, y - .06 + i * .62, G); }
  const g = Math.min(...[-20, 0, 20].map(o => T.height(gx + 7, G + o))) - 2; k.box('concrete', 7.6, y - .6 - g, L, gx + 3.4, (y - .6 + g) / 2, G); const bx = gx + 7.4, h1 = y + 9.6; k.box('anthra', .3, h1 - y + .4, L, bx, (h1 + y) / 2, G); k.box('glass', .1, 1.6, L - 3, bx + .22, y + 7.2, G); k.box('glass', .1, 1.6, L - 3, bx - .2, y + 7.2, G);
  for (let i = 0; i <= 6; i++) { const s = G - 20 + i * 40 / 6; k.box('steel', .34, h1 - y + 1.6, .3, bx - .4, (h1 + y) / 2 + .6, s); k.loft('steel', [[[bx - .3, h1 + .2, s - .1], [bx - .3, h1 + .2, s + .1], [bx - .3, h1 + 1.2, s + .1], [bx - .3, h1 + 1.2, s - .1]], [[gx - 1.1, h1 - .35, s - .1], [gx - 1.1, h1 - .35, s + .1], [gx - 1.1, h1 - .1, s + .1], [gx - 1.1, h1 - .1, s - .1]]], { close: true, caps: true }); k.beam('steel', [bx - .3, h1 + 2.4, s], [gx + .6, h1 + .4, s], .08, .08, 5); k.beam('steel', [bx - .3, h1 + 1, s], [bx - .3, h1 + 2.5, s], .16); }
  const roof = (m: Mat, a: number, b: number) => k.loft(m, [[bx + .6, h1 + 1.0], [gx - 1.4, h1 - .3]].map(([X, Y]) => [[X, Y + a, G - 21.6], [X, Y + a, G + 21.6], [X, Y + b, G + 21.6], [X, Y + b, G - 21.6]]), { close: true, caps: true }); roof('alu', .1, .26); roof('snow', .27, .6);
  for (const sd of [-1, 1]) k.box('glass', 6.6, 4.2, .1, gx + 3.6, y + 4.4, G + sd * 20.6); k.box('blue', .15, .95, L, gx - .72, y + .1, G); k.rail([[gx - .7, y + .5, G - 20.4], [gx - .7, y + .5, G + 20.4]], { h: .6, gap: 3, bars: 1 }); k.thin(() => { for (let i = 0; i < 6; i++) k.box('lamp', .3, .08, 1.4, gx + 1, h1 - .1, G - 16.6 + i * 6.67); });
}

/** Flutlichtmasten mit Podest und Strahlerfeld. */
function lights(k: Kit) {
  for (const [x, r] of [[-26, 25], [-30, 95], [-38, 165], [26, 40], [34, 150], [-58, 310], [50, 312]] as const) { const s = mapS(r), g = k.T.height(x, s), h = 25; k.beam('steel', [x, g - 1, s], [x, g + h, s], .56, .3, 8); k.box('concrete', 1.5, 1.2, 1.5, x, g, s); const a = x < 0 ? -.9 : .9;
    k.at(x, g + h, s, a, () => { k.box('dark', 4.4, 2.5, .22, 0, .6, 0, .3); k.rail([[-2, -.9, -1], [2, -.9, -1]], { h: 1, gap: 1.3, bars: 2, snow: false }); k.box('steel', 4.4, .08, 1.2, 0, -.9, -.6); k.thin(() => { for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.box('lamp', .86, .6, .2, -1.55 + i * 1.03, -.2 + j * .8, .2 - (j - 1) * .24, .3); }); k.cap(4.4, .5, 0, 1.86, -.3, .14); }); }
}

/** Netz als halbdurchsichtige Fläche; Maschen lösen sich in der Ferne in einen gleichmäßigen Schleier auf. */
function net(k: Kit, G: THREE.BufferGeometry[], color: number, mesh: number, key: string) {
  if (!G.length) return; const m = new THREE.MeshStandardMaterial({ color, roughness: .8, side: THREE.DoubleSide, transparent: true, depthWrite: false }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vT;\n' + NOISE).replace('#include <map_fragment>', `float nt = max( ln( vT.x, ${mesh.toFixed(3)}, ${(mesh * .17).toFixed(4)} ), ln( vT.y, ${mesh.toFixed(3)}, ${(mesh * .17).toFixed(4)} ) ); float fd = smoothstep( ${(mesh * .16).toFixed(4)}, ${(mesh * .5).toFixed(4)}, max( fwidth( vT.x ), fwidth( vT.y ) ) ); diffuseColor.a = mix( nt * .9, .34, fd );`); }; m.customProgramCacheKey = () => 'netz' + key;
  const q = new THREE.Mesh(mergeGeometries(G), m); q.renderOrder = 3; k.e.world.add(q);
}
const strip = (R: number[][][]) => { const P: number[] = [], U: number[] = [], I: number[] = []; let u = 0; R.forEach(([a, b], i) => { if (i) u += Math.hypot(a[0] - R[i - 1][0][0], a[1] - R[i - 1][0][1], a[2] - R[i - 1][0][2]); P.push(a[0], a[1], -a[2], b[0], b[1], -b[2]); U.push(u, 0, u, b[1] - a[1]); if (i) { const j = i * 2; I.push(j - 2, j, j - 1, j, j + 1, j - 1); } }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); return g; };

/** Fangzäune neben dem Hang, Windnetz, Wellenbrecher auf den Rängen, Weitentafel-Pfosten in venue.ts. */
function fences(k: Kit) {
  const T = k.T, N: THREE.BufferGeometry[] = [], w1 = mapW(150); for (const sd of [-1, 1]) { const R: number[][][] = []; for (let w = 6; w <= w1; w += 3) { const p = slopeAt(w), x = sd * (halfWidth(w) + 2.7), g = T.height(x, p.s); R.push([[x, g + .05, p.s], [x, g + 1.25, p.s]]); k.thin(() => k.beam('steel', [x, g - .2, p.s], [x, g + 1.3, p.s], .055, .055, 5)); } N.push(strip(R)); } net(k, N, 0xc4541c, .1, 'fang');
  if (H.id === 'garmisch' || H.id === 'planica') { const R: number[][][] = [], s1 = slopeAt(H.judges.w).s - 10; for (let s = 1; s <= s1; s += 7) { const w = distAt(s), x = -(halfWidth(w) + 11.5), g = T.height(x, s), h = 7.5 + 2 * Math.sin(s / s1 * 3.14); R.push([[x, g + .4, s], [x, g + h, s]]); k.beam('steel', [x, g - 1, s], [x, g + h + .2, s], .24, .16, 7); k.thin(() => k.beam('steel', [x, g + h, s], [x - 3.4, T.height(x - 3.4, s), s], .04)); } for (let i = 1; i < R.length; i++) k.thin(() => { for (const j of [0, 1]) k.beam('steel', R[i - 1][j], R[i][j], .05); }); net(k, [strip(R)], 0x27343c, .16, 'wind'); }
  // Wellenbrecher zwischen den Zuschauern
  for (const [sd, a, b, wd] of [[-1, mapS(176), mapS(322), H.stands[0]], [1, mapS(200), mapS(318), H.stands[1]]] as const) for (let e = 6.2; e < wd - 1; e += 5.2) for (let s = a + 6, i = 0; s < b - 8; s += 9.5, i++) { const S = s + (Math.round(e) % 2) * 4, y = (q: number) => T.height(sd * (halfWidth(distAt(q)) + 1.2 + e), q), x = (q: number) => sd * (halfWidth(distAt(q)) + 1.2 + e); k.rail([[x(S), y(S), S], [x(S + 5), y(S + 5), S + 5]], { h: 1.1, gap: 2.5, bars: 2, snow: false }); }
}

/** Kameratürme aus Gerüst mit Zeltdach. */
function cameras(k: Kit) {
  const T = k.T; for (const [x, s, h] of [[-(halfWidth(mapW(52)) + 13), mapS(50), 6], [halfWidth(mapW(205)) + 19, mapS(196), 5], [halfWidth(OUTRUN_END) + 5, slopeAt(OUTRUN_END).s + 5, 5]] as const) { const g = T.height(x, s), y = g + h; for (const i of [-1.3, 1.3]) for (const j of [-1.3, 1.3]) k.beam('steel', [x + i, T.height(x + i, s + j) - .4, s + j], [x + i, y + 3, s + j], .11, .11, 6);
    k.thin(() => { for (let q = 0; q < 3; q++) for (const i of [-1.3, 1.3]) { const a = g + q * h / 3, b = g + (q + 1) * h / 3; k.beam('steel', [x + i, a, s - 1.3], [x + i, b, s + 1.3], .06); k.beam('steel', [x - 1.3, b, s + i], [x + 1.3, a, s + i], .06); k.beam('steel', [x + i, b, s - 1.3], [x + i, b, s + 1.3], .06); k.beam('steel', [x - 1.3, b, s + i], [x + 1.3, b, s + i], .06); } });
    k.box('wood', 2.9, .14, 2.9, x, y, s); k.rail([[x - 1.35, y, s - 1.35], [x + 1.35, y, s - 1.35], [x + 1.35, y, s + 1.35], [x - 1.35, y, s + 1.35], [x - 1.35, y, s - 1.35]], { h: 1.05, gap: 1.4 }); k.box('blue', 2.8, .85, .05, x, y + .5, s + 1.42); k.box('blue', .05, .85, 2.8, x - Math.sign(x) * 1.42, y + .5, s);
    const q = [x, y + 3.9, s]; k.loft('white', [[[x - 1.6, y + 2.9, s - 1.6], [x + 1.6, y + 2.9, s - 1.6], [x + 1.6, y + 2.9, s + 1.6], [x - 1.6, y + 2.9, s + 1.6]], [q, q, q, q].map((v, i) => [v[0] + (i % 3 ? .05 : -.05), v[1], v[2] + (i > 1 ? .05 : -.05)])], { close: true });
    k.beam('dark', [x, y, s], [x, y + 1.35, s], .16, .1, 6); k.at(x, y + 1.5, s, Math.atan2(x, s - 10) + (s > 0 ? 0 : Math.PI), () => { k.box('dark', .32, .36, .95, 0, 0, 0); k.beam('dark', [0, 0, -.4], [0, 0, -1], .24, .3, 10); }); }
}

/** Fahnenmast mit wehendem Tuch. */
function flagpole(k: Kit, x: number, y: number, s: number, m: Mat, h = 9) { k.beam('steel', [x, y - .5, s], [x, y + h, s], .14, .07, 6); k.thin(() => k.loft(m, [...Array(8)].map((_, i) => { const t = i / 7, z = Math.sin(t * 5 + x) * .22 * t; return [[x + t * 2.3, y + h - .15 - t * .35, s + z], [x + t * 2.3, y + h - 1.6 - t * .45, s + z]]; }), { smooth: true })); k.thin(() => k.loft(m, [...Array(8)].map((_, i) => { const t = i / 7, z = Math.sin(t * 5 + x) * .22 * t; return [[x + t * 2.3, y + h - 1.6 - t * .45, s + z], [x + t * 2.3, y + h - .15 - t * .35, s + z]]; }), { smooth: true })); }

/** Weißes Pagodenzelt. */
function tent(k: Kit, x: number, s: number, w: number, d: number, ry = 0) { const y = Math.max(k.T.height(x, s), k.T.height(x + w / 2, s), k.T.height(x - w / 2, s)) - .1; k.at(x, y, s, ry, () => { k.box('white', w, 2.8, d, 0, 1.2, 0); k.box('glass', w * .8, 1.7, .08, 0, 1.4, d / 2 + .02); const n = Math.max(1, Math.round(w / 6)); for (let i = 0; i < n; i++) { const q = w / n, c = -w / 2 + q * (i + .5), R = (u: number, h: number) => [[c - q / 2 * u, h, -d / 2 * u], [c + q / 2 * u, h, -d / 2 * u], [c + q / 2 * u, h, d / 2 * u], [c - q / 2 * u, h, d / 2 * u]]; k.loft('white', [R(1.06, 2.55), R(.5, 3.7), R(.14, 4.7), R(.02, 5.4)], { close: true }); k.loft('snow', [R(1.04, 2.68), R(.55, 3.68)], { close: true }); } }); }

/** Auslaufende: Abschluss des Stadions nach Vorbild der jeweiligen Anlage. */
function finish(k: Kit) {
  const T = k.T, S = slopeAt(OUTRUN_END).s, hw = halfWidth(OUTRUN_END), id = H.id, col: Record<string, Mat[]> = { GER: ['dark', 'red', 'white'], AUT: ['red', 'white', 'red'], SLO: ['white', 'blue', 'red'], NOR: ['red', 'blue', 'white'] };
  // Absperrung und Durchgang hinter der Bande
  { const pts: number[][] = []; for (let i = 0; i <= 14; i++) { const x = -hw - 4 + (2 * hw + 8) * i / 14, s = S + 7; pts.push([x, T.height(x, s), s]); } k.rail(pts, { h: 1.1, gap: 2.4, bars: 3, snow: false }); }
  const arc = (r: number, c: number, a: number): [number, number, number] => [r * Math.sin(a), c + r * Math.cos(a), a];
  if (id === 'innsbruck') { // Kessel: ansteigende Betonränge um das kurze, steigende Auslaufende, darüber zwei Feuerschalen
    const c = S - 30, R0 = 43, n = 28, A = 1.12, y0 = groundY(S) + .6, at = (r: number, y: number) => [...Array(n + 1)].map((_, i) => { const [x, s] = arc(r, c, -A + 2 * A * i / n); return [x, y, s]; });
    for (let j = 0; j < 7; j++) { k.loft('concrete', [at(R0 + j * 1.5, y0 + j * .52 - .9), at(R0 + j * 1.5, y0 + j * .52), at(R0 + j * 1.5 + 1.5, y0 + j * .52)], {}); } const rt = R0 + 10.5, yt = y0 + 3.4; k.loft('concrete', [at(rt, yt), at(rt, yt + 1), at(rt + .5, yt + 1), at(rt + .5, yt - 34)], {}); k.loft('snow', [at(rt - .06, yt + 1), at(rt + .1, yt + 1.2), at(rt + .4, yt + 1.2), at(rt + .56, yt + 1)], {});
    for (const a of [-.62, .62]) { const [x, s] = arc(rt - 2, c, a); k.box('concrete', 2.4, 7, 2.4, x, yt + 1, s); k.beam('concrete', [x, yt + 4, s], [x, yt + 11, s], .9, 1.3, 14); const L = (r: number, y: number) => [...Array(24)].map((_, i) => { const q = i / 24 * 6.2832; return [x + r * Math.cos(q), yt + 11 + y, s + r * Math.sin(q)]; }); k.loft('alu', [L(.5, -.4), L(1.8, .05), L(3, .9), L(3.4, 1.7), L(3.25, 1.7), L(2.6, .9)], { close: true, smooth: true }); k.loft('snow', [L(2.9, 1.25), L(.05, 1.4)], { close: true, smooth: true }); }
    for (let i = 0; i < 9; i++) { const [x, s] = arc(rt + .2, c, -.42 + i * .105); flagpole(k, x, yt + .8, s, col.AUT[i % 3]); } return; }
  if (id === 'garmisch') { // Stadiongebäude von 1936: gebogener weißer Bau mit Arkaden und zwei Kopfbauten
    const c = S - 26, R = 62, n = 15, w = 6.6, A = (n - 1) / 2 * w / R; for (let i = 0; i < n; i++) { const [x, s, a] = arc(R, c, -A + 2 * A * i / (n - 1)), y = T.height(x, s) - 1.5; k.at(x, y, s, -a, () => { const u = w / 2 + .12, hole: P2[] = [[1.9, 1.6]]; for (let j = 0; j <= 8; j++) { const q = j / 8 * Math.PI; hole.push([1.9 * Math.cos(q), 4.6 + 1.9 * Math.sin(q)]); } hole.push([-1.9, 1.6]); k.arch('plaster', [[-u, 0], [u, 0], [u, 9.4], [-u, 9.4]], -4, -3.2, [hole]); k.box('glass', w, 7, .2, 0, 4, -1.6); k.box('plaster', w + .2, 9.4, 4, 0, 4.7, .6); k.box('plaster', w + .4, .5, 8.6, 0, 9.4, -.7); k.box('glass', 1.3, 1.3, .1, -1.6, 7.7, -4.02); k.box('glass', 1.3, 1.3, .1, 1.6, 7.7, -4.02); k.box('glass', 1.3, 1.6, .1, -1.6, 6.2, 2.66); k.box('glass', 1.3, 1.6, .1, 1.6, 6.2, 2.66); k.box('glass', 1.3, 1.6, .1, -1.6, 2.6, 2.66); k.box('glass', 1.3, 1.6, .1, 1.6, 2.6, 2.66); k.cap(w + .5, 8.6, 0, 9.65, -.7, .34); }); }
    for (const sd of [-1, 1]) { const [x, s, a] = arc(R, c, sd * (A + .13)), y = T.height(x, s) - 2; k.at(x, y, s, -a, () => { k.box('plaster', 8.4, 15, 9, 0, 7.5, 0); for (let j = 0; j < 3; j++) for (const o of [-2.3, 0, 2.3]) { k.box('glass', 1.1, 1.8, .1, o, 4 + j * 3.7, -4.52); k.box('glass', 1.1, 1.8, .1, o, 4 + j * 3.7, 4.52); } const e = 15, r = 18.4; k.loft('snow', [[[-4.9, e, -5.2], [4.9, e, -5.2], [4.9, e, 5.2], [-4.9, e, 5.2]], [[-.2, r, -.3], [.2, r, -.3], [.2, r, .3], [-.2, r, .3]]], { close: true }); k.box('anthra', 9.8, .24, 10.4, 0, e, 0); }); flagpole(k, x * .86, T.height(x * .86, s - 7), s - 7, col.GER[sd > 0 ? 1 : 2], 12); } return; }
  if (id === 'oberstdorf' || id === 'bischofshofen') { // moderner Zielbau aus Glas und Holz mit Dachterrasse
    const c = S - 34, R = 62, n = 9, w = 7.4, A = (n - 1) / 2 * w / R; for (let i = 0; i < n; i++) { const [x, s, a] = arc(R, c, -A + 2 * A * i / (n - 1)), y = Math.max(T.height(x, s - 3), T.height(x, s)), g = T.height(x, s + 4) - 2, mid = i > 2 && i < 6; k.at(x, 0, s, -a, () => { k.box('concrete', w + .35, y - g + .5, 9, 0, (y + g + .5) / 2, 0); k.box('glass', w + .2, 3, 7.6, 0, y + 2, 0); k.box('wood', w + .55, 1, 9.4, 0, y + 4, 0); k.rail([[-w / 2 - .1, y + 4.5, -4.5], [w / 2 + .1, y + 4.5, -4.5]], { h: 1.1, gap: 1.9 }); for (const o of [-w / 2, w / 2]) k.box('concrete', .4, 3.2, 8.6, o, y + 1.9, 0); if (mid) { k.box('glass', w + .1, 3, 5.4, 0, y + 6, 1); k.box('anthra', w + .5, .4, 8, 0, y + 7.7, .3); k.cap(w + .5, 8, 0, y + 7.9, .3, .32); } else k.cap(w + .5, 6, 0, y + 4.5, 1.4, .26); }); }
    for (let i = 0; i < 6; i++) { const x = -12.5 + i * 5, s = S + 11; flagpole(k, x, T.height(x, s), s, col[H.nation][i % 3]); } if (id === 'bischofshofen') for (const x of [-38, 40]) tent(k, x, S - 6, 12, 8, x < 0 ? .3 : -.3); return; }
  // Skiflugschanzen: Zeltdorf, Holzhäuser und Fahnen im Talboden
  for (let i = 0; i < 7; i++) { const x = -18 + i * 6, s = S + 12; flagpole(k, x, T.height(x, s), s, col[H.nation][i % 3]); }
  if (id === 'planica') { for (const [x, d, w] of [[-34, 22, 24], [2, 30, 30], [38, 20, 18]] as const) tent(k, x, S + d, w, 10, -x * .006); for (const [x, s] of [[-58, S + 44], [48, S + 52], [70, S + 26]] as const) chalet(k, x, T.height(x, s) + .5, s, 11, 14, 5, T.height(x, s) - 2, 'wood', x * .01); return; }
  if (id === 'vikersund') { for (const [x, d, w] of [[-26, 24, 18], [20, 26, 24]] as const) tent(k, x, S + d, w, 9); for (const [x, s, m] of [[48, S + 30, 'red'], [-52, S + 34, 'red'], [64, S + 52, 'white']] as const) chalet(k, x, T.height(x, s) + .6, s, 9, 12, 4.8, T.height(x, s) - 2, m, x * .008); return; }
  // Oberstdorf, Stillachtal: ein paar Hütten am Auslauf
  for (const [x, s, w, d, r] of [[-50, S + 22, 8, 10, .3], [-64, S + 40, 7, 8, -.4], [54, S + 26, 9, 11, -.25], [36, S + 48, 7, 9, .5], [72, S + 8, 6, 7, .1]] as const) chalet(k, x, T.height(x, s) + .5, s, w, d, 3.2, T.height(x, s) - 2, 'wood', r); tent(k, 4, S + 30, 18, 8);
}
