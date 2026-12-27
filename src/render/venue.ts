import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GATE_COUNT, H, HS, INRUN_LEN, K, OUTRUN_END, TABLE_H, distAt, gateDistance, groundY, halfWidth, inrunAt, mapS, mapW, slopeAt } from '../hill';
import { shared, type Engine } from './engine';
import type { Terrain } from './terrain';
import type { Light } from '../wind';

type Mat = keyof ReturnType<typeof mats>;
const mats = (cd: THREE.Texture, cn: THREE.Texture) => ({
  concrete: new THREE.MeshStandardMaterial({ map: cd, normalMap: cn, roughness: .9, color: 0xd9dad8 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x8b9299, roughness: .5, metalness: .55 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x3b434c, roughness: .72, metalness: .1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x7c6248, roughness: .85 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x1b2a38, roughness: .06, metalness: .85 }),
  snow: new THREE.MeshStandardMaterial({ color: 0xeef3fa, roughness: .8 }),
  ice: new THREE.MeshStandardMaterial({ color: 0xd5e6f5, roughness: .16 }),
  red: new THREE.MeshStandardMaterial({ color: 0xa3161c, roughness: .5 }),
  blue: new THREE.MeshStandardMaterial({ color: 0x1b4f9c, roughness: .5 }),
});

/** Verwitterung: Schalungsfugen, Laufspuren, Holzmaserung und Schnee auf allem, was nach oben zeigt. */
function weather(m: THREE.MeshStandardMaterial, kind: Mat) {
  const body = kind === 'concrete' ? `float g = dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ); vec3 c = vec3( .50, .505, .50 ) * ( .72 + g * .85 ); vec2 j = abs( fract( vMapUv * vec2( 2., 2.5 ) + .5 ) - .5 ) / fwidth( vMapUv * vec2( 2., 2.5 ) ); float jt = 1. - smoothstep( .4, 1.4, min( j.x, j.y ) ); c *= 1. - jt * .28;
      float st = vnW( vec2( ( vWp.x + vWp.z ) * 1.7, vWp.y * .11 ) ); c *= mix( 1., .62, smoothstep( .5, .85, st ) * ( 1. - abs( vWn.y ) ) ); c *= .84 + .3 * vnW( vWp.xz * .23 + vWp.y * .19 ); diffuseColor.rgb = c;`
    : kind === 'wood' ? 'float a = vnW( vec2( vWp.x * .9 + vWp.z * .3, vWp.y * 38. + vWp.z * 21. ) ), b = vnW( vWp.xz * .7 + vWp.y ); diffuseColor.rgb *= ( .62 + .6 * a ) * ( .75 + .45 * b );'
    : 'float a = vnW( vWp.xz * 1.3 + vWp.y * 2.1 ), b = vnW( vec2( ( vWp.x + vWp.z ) * 5., vWp.y * .5 ) ); diffuseColor.rgb *= .74 + .3 * a + .14 * b;';
  m.onBeforeCompile = s => {
    s.uniforms.uWet = shared.wet; s.uniforms.uFresh = shared.fresh;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp, vWn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = ( modelMatrix * vec4( position, 1. ) ).xyz; vWn = mat3( modelMatrix ) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp, vWn; uniform float uWet, uFresh; float sno = 0.;
float hW( vec2 p ){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vnW( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( hW( i ), hW( i + vec2( 1, 0 ) ), f.x ), mix( hW( i + vec2( 0, 1 ) ), hW( i + vec2( 1, 1 ) ), f.x ), f.y ); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
{ ${body} float nn = vnW( vWp.xz * 3.1 ) * .6 + vnW( vWp.xz * 11. ) * .4; sno = smoothstep( .55, .85, normalize( vWn ).y ) * smoothstep( .30 - uFresh * .25, .5 - uFresh * .25, nn ) * ( 1. - uWet * .7 ); diffuseColor.rgb = mix( diffuseColor.rgb * ( 1. - uWet * .3 ), vec3( .87, .895, .93 ), sno ); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( mix( roughnessFactor, .28, uWet * .6 ), .85, sno );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - sno;');
  }; m.customProgramCacheKey = () => 'venue-' + kind;
}

export interface Venue { setLight(l: Light): void; setGate(g: number): void; waveFlag(k: number, at?: THREE.Vector3): void; board(lines: string[]): void; coachPos: THREE.Vector3; barPos(g: number): THREE.Vector3 }

export async function buildVenue(e: Engine, T: Terrain): Promise<Venue> {
  const [cd, cn] = await Promise.all([e.load('concrete_d.webp', { srgb: true, repeat: true }), e.load('concrete_n.webp', { repeat: true })]);
  const M = mats(cd, cn); for (const k of ['concrete', 'steel', 'dark', 'wood', 'red', 'blue'] as const) weather(M[k], k);
  const parts: Record<string, THREE.BufferGeometry[]> = {};
  const add = (m: Mat, g: THREE.BufferGeometry) => { const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k); (parts[m] ??= []).push(h); };
  /** Quader; Textur in Metern. */
  const box = (m: Mat, w: number, h: number, d: number, x: number, y: number, s: number, rx = 0, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const X = Math.abs(n.getX(i)) > .5, Y = Math.abs(n.getY(i)) > .5; uv.setXY(i, uv.getX(i) * (X ? d : w) / 6, uv.getY(i) * (Y ? d : h) / 6); }
    g.rotateX(rx); g.rotateY(ry); g.translate(x, y, -s); add(m, g);
  };
  /** Querschnitt entlang der Anlaufspur ziehen: pts = [x, Abstand senkrecht zur Bahn]. */
  const sweep = (m: Mat, d0: number, d1: number, f: (d: number, t: number) => [number, number][], step = 1.5, close = true) => {
    const n = Math.ceil((d1 - d0) / step), P: number[] = [], U: number[] = [], I: number[] = []; let c = 0;
    for (let i = 0; i <= n; i++) { const d = d0 + (d1 - d0) * i / n, p = inrunAt(d), q = f(d, i / n); if (close) q.push(q[0]); c = q.length; let u = 0; q.forEach(([x, o], j) => { if (j) u += Math.hypot(x - q[j - 1][0], o - q[j - 1][1]); P.push(x, p.y + o * Math.cos(p.a), -(p.s + o * Math.sin(p.a))); U.push(u / 6, d / 6); }); }
    for (let i = 0; i < n; i++) for (let j = 0; j < c - 1; j++) { const a = i * c + j; I.push(a, a + 1, a + c, a + 1, a + c + 1, a + c); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); add(m, g);
  };
  const L = INRUN_LEN + 7, ground = H.style === 'hang' || H.style === 'fluegel';
  // Pfeiler unter frei stehenden Anläufen
  if (H.style !== 'kragarm' && !ground) for (let d = 18; d < L; d += 15) { const p = inrunAt(d), g = T.height(0, p.s) - 1, h = p.y - 2.6 - g; if (h > 1.5) box('concrete', 2.6, h, 1.1, 0, g + h / 2, p.s); }
  // --- Turm: schräg auskragender Spannbetonträger ("Schiefer Turm von Oberstdorf")
  sweep('concrete', 0, L, (d, t) => { const h = ground ? 2.4 : H.style !== 'kragarm' ? 2.9 : 3.3 + 2.6 * Math.sin(Math.min(1, t * 1.6) * Math.PI) * .6 + (1 - t) * .6, b = 1.7; return [[-2.9, -.45], [2.9, -.45], [2.9, -1.15], [b, -1.7], [b * .85, -h], [-b * .85, -h], [-b, -1.7], [-2.9, -1.15]].reverse() as [number, number][]; });
  // Anlaufspur: Schneebett mit zwei Eisrinnen
  const TR = .165; const bed: [number, number][] = [[-1.55, -.45], [-1.55, .02], [-TR - .09, .02], [-TR - .065, -.03], [-TR + .065, -.03], [-TR + .09, .02], [TR - .09, .02], [TR - .065, -.03], [TR + .065, -.03], [TR + .09, .02], [1.55, .02], [1.55, -.45]];
  sweep('snow', 0, INRUN_LEN + 1, () => [...bed].reverse(), 1.2, false);
  for (const x of [-TR, TR]) sweep('ice', 0, INRUN_LEN, () => [[x + .064, -.027], [x - .064, -.027]], 1.5, false);
  for (const sd of [-1, 1]) {
    sweep('dark', .3, INRUN_LEN + 3, () => sd < 0 ? [[-1.62, -.45], [-1.62, .62], [-1.55, .62], [-1.55, -.45]] : [[1.55, -.45], [1.55, .62], [1.62, .62], [1.62, -.45]], 2.5);
    sweep('steel', 2, L, () => [[sd * 2.84 - .03, .62], [sd * 2.84 - .03, .68], [sd * 2.84 + .03, .68], [sd * 2.84 + .03, .62]], 2.5);
    sweep('steel', 2, L, () => [[sd * 2.84 - .015, .2], [sd * 2.84 - .015, .23], [sd * 2.84 + .015, .23], [sd * 2.84 + .015, .2]], 3);
    for (let d = 3; d < L; d += 2.4) { const p = inrunAt(d); box('steel', .05, 1.15, .05, sd * 2.84, p.y + .1, p.s); }
    for (let d = 10; d < INRUN_LEN + 4; d += .9) { const p = inrunAt(d); box('steel', 1.1, .04, .28, sd * 2.22, p.y - .28, p.s); } // Treppen
  }
  // Turmkopf
  const top = inrunAt(INRUN_LEN + 3.5), ty = top.y, ts = top.s;
  box('concrete', 7.4, .5, 9, 0, ty - .5, ts - 3.6); box('concrete', 7, 6.6, 7.4, 0, ty - 4, ts - 4.2); box('concrete', 5, 3, 5.4, 0, ty - 8.6, ts - 3.2);
  for (const o of [-1.6, -4.2]) { box('glass', 7.08, 1.35, 6.6, 0, ty + o, ts - 4.2); box('glass', 6.2, 1.35, 7.5, 0, ty + o, ts - 4.2); }
  box('dark', 6.4, 2.9, 4.6, 0, ty + 1.2, ts - 5.4); box('glass', 6.44, 1.3, 3.8, 0, ty + 1.5, ts - 5.4); box('glass', 5.4, 1.3, 4.66, 0, ty + 1.5, ts - 5.4); box('steel', 7.8, .22, 6.4, 0, ty + 2.8, ts - 5); box('snow', 7.7, .2, 6.3, 0, ty + 3, ts - 5);
  for (const sd of [-1, 1]) { box('steel', .05, .05, 8.6, sd * 3.6, ty + .85, ts - 3.6); box('steel', .05, .05, 8.6, sd * 3.6, ty + .4, ts - 3.6); for (let i = 0; i < 6; i++) box('steel', .05, 1.1, .05, sd * 3.6, ty + .3, ts + .6 - i * 1.7); }
  box('steel', .09, 6.5, .09, 2.6, ty + 6, ts - 6.4); box('steel', .09, 6.5, .09, -2.6, ty + 6, ts - 6.4);
  // Startluken seitlich
  for (let g = 1; g <= GATE_COUNT; g++) { const p = inrunAt(gateDistance(g)); for (const sd of [-1, 1]) box(g % 5 ? 'steel' : 'red', .075, .05, .2, sd * 1.585, p.y + .64, p.s); }
  // Schanzentisch: Stirnwand und Seiten
  box('concrete', 6.4, TABLE_H + .3, .5, 0, -TABLE_H / 2 - .32, -.45); for (const sd of [-1, 1]) { box('concrete', .5, TABLE_H + 3, 20, sd * 3.1, -TABLE_H / 2 - .1, -10.2); }
  box('red', 3.1, .12, .06, 0, -.1, .02);
  // --- Schrägaufzug rechts (OSM: Talstation bis Bergstation)
  { const LS = H.lift, S1 = mapS(181), S0 = mapS(-44); const a = new THREE.Vector3(33 * LS, T.height(33 * LS, S1) + 1.2, -S1), b = new THREE.Vector3(12 * LS, T.height(12 * LS, S0) + 3, -S0), n = 24, dir = b.clone().sub(a), len = dir.length();
    for (const o of [-.55, .55]) { const g = new THREE.BoxGeometry(.12, .2, len); g.lookAt(dir.clone().normalize()); const c = a.clone().lerp(b, .5); g.translate(c.x + o, c.y, c.z); add('steel', g); }
    for (let i = 0; i <= n; i++) { const p = a.clone().lerp(b, i / n), h = p.y - T.height(p.x, -p.z); if (h > .3) box('concrete', .5, h + 1, .5, p.x, p.y - h / 2 - .6, -p.z); }
    const c = a.clone().lerp(b, .62); box('red', 2.1, 2.3, 3, c.x, c.y + 1.4, -c.z); box('glass', 2.14, 1, 2.6, c.x, c.y + 1.7, -c.z);
    box('concrete', 7, 5, 8, 34 * LS, T.height(34 * LS, S1 + 5) + 2, S1 + 7); box('snow', 7.4, .35, 8.4, 34 * LS, T.height(34 * LS, S1 + 5) + 4.7, S1 + 7); box('glass', 7.05, 1.5, 5, 34 * LS, T.height(34 * LS, S1 + 5) + 2.8, S1 + 7);
    box('concrete', 8, 5, 8, 15 * LS, T.height(15 * LS, S0 - 2) + 2, S0 - 3); box('snow', 8.4, .35, 8.4, 15 * LS, T.height(15 * LS, S0 - 2) + 4.7, S0 - 3); }
  // --- Sprungrichterturm rechts neben dem Hang: fünf Kabinen gestaffelt
  { const J = H.judges.side, s0 = slopeAt(H.judges.w).s, x = H.judges.off * J, gy = T.height(x, s0); box('concrete', 3.4, 15, 4, x + 2.4 * J, gy + 5, s0); for (let i = 0; i < 5; i++) { const y = gy + 13.2 - i * 1.5, s = s0 - 6 + i * 3; box('wood', 3.2, 2.7, 2.9, x, y, s); box('glass', .1, 1.25, 2.5, x - 1.62 * J, y + .25, s); box('snow', 3.6, .25, 3.05, x, y + 1.5, s); }
    for (const s of [-6, 0, 6]) box('steel', .3, 13, .3, x, gy + 5, s0 + s); }
  // --- Trainertribüne links neben dem Schanzentisch
  const cx = 15.5 * H.coach, cs = -6, cy = Math.max(T.height(cx, cs) + 1, -1.6);
  { for (let i = 0; i < 4; i++) { box('wood', 9, .18, 1.5, cx, cy + i * .55, cs - i * 1.5); box('steel', 9, .06, .06, cx, cy + i * .55 + 1.05, cs - i * 1.5 + .7); }
    for (const X of [-4.4, 0, 4.4]) for (const S of [.6, -5]) box('steel', .14, 7, .14, cx + X, cy - 3, cs + S); }
  // --- Tribüne rechts am Auslauf mit Dach
  { const G = mapS(258), gx = halfWidth(distAt(G)) + 13, y = groundY(G) + 5.4; for (let i = 0; i < 8; i++) box('concrete', .9, .6 + i * .62, 41, gx + i * .85, y - .4 + i * .31, G); box('concrete', 7.4, 6, 41, gx + 3.4, y - 3.3, G); box('steel', 8.6, .25, 43, gx + 2.4, y + 8.4, G); box('snow', 8.4, .3, 42.8, gx + 2.4, y + 8.65, G); for (let s = G - 19; s < G + 22; s += 6.5) box('steel', .25, 9, .25, gx + 6.4, y + 4, s); box('blue', .15, .9, 41, gx - .7, y + .1, G); }
  // --- Flutlicht, Masten
  for (const [x, r] of [[-26, 25], [-30, 95], [-38, 165], [26, 40], [34, 150], [-58, 310], [50, 312]] as const) { const s = mapS(r), y = T.height(x, s); box('steel', .35, 24, .35, x, y + 11.5, s); box('dark', 3.2, 1.6, .5, x, y + 23.5, s, -.35, x < 0 ? -.9 : .9); }
  // --- Weitentafeln und Banden
  const sign = (draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const nums = [...Array(30)].map((_, i) => i * 10).filter(n => n >= K * .4 && n < HS - 3).concat(K % 10 ? [K] : [], [HS]), nn = nums.length, at = sign((c, w, h) => { nums.forEach((n, i) => { c.fillStyle = n === K ? '#b3141a' : n === HS ? '#12408c' : '#f4f6f8'; c.fillRect(0, i * 64, w, 64); c.fillStyle = n === K || n === HS ? '#fff' : '#14181d'; c.font = 'bold 50px "Barlow Condensed", Arial Narrow, sans-serif'; c.textAlign = 'center'; c.fillText(n === K ? 'K ' + n : String(n), w / 2, i * 64 + 50); }); }, 128, 64 * nn);
  const bg: THREE.BufferGeometry[] = []; nums.forEach((n, i) => { const p = slopeAt(n), hw = halfWidth(n) + 2; for (const sd of [-1, 1]) { const g = new THREE.PlaneGeometry(1.7, .85), u = g.attributes.uv; for (let k = 0; k < 4; k++) u.setY(k, 1 - (i + 1 - u.getY(k)) / nn); g.rotateY(-sd * .55); g.translate(sd * hw, p.y + 1.35, -p.s); bg.push(g); box('steel', .06, 1.4, .06, sd * hw, p.y + .4, p.s + .05); } });
  e.world.add(new THREE.Mesh(mergeGeometries(bg), new THREE.MeshStandardMaterial({ map: at, side: THREE.DoubleSide, roughness: .6 })));
  const ban = sign((c, w, h) => { [['#0d4fa0', '#fff', H.banner[0]], ['#f2f4f7', '#0d4fa0', H.banner[1]], ['#b3141a', '#fff', H.banner[2]], ['#f2f4f7', '#b3141a', H.banner[3]]].forEach(([b, f, t], i) => { c.fillStyle = b; c.fillRect(i * w / 4, 0, w / 4, h); c.fillStyle = f; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold ${t.length > 12 ? 44 : 76}px "Barlow Condensed", Arial Narrow, sans-serif`; c.fillText(t, (i + .5) * w / 4, h / 2 + 4); }); }, 2048, 96);
  ban.wrapS = THREE.RepeatWrapping; const P: number[] = [], U: number[] = [], I: number[] = []; let vi = 0;
  for (const sd of [-1, 1]) { let first = true, u = 0; for (let w = mapW(150); w <= OUTRUN_END; w += 3) { const p = slopeAt(w), hw = halfWidth(w) + 1.7; P.push(sd * hw, p.y + .05, -p.s, sd * hw, p.y + 1.05, -p.s); U.push(u, 0, u, 1); if (!first) I.push(vi - 2, vi, vi - 1, vi, vi + 1, vi - 1); first = false; vi += 2; u += (sd > 0 ? -1 : 1) * 3 / 21; } }
  const last = slopeAt(OUTRUN_END), hwL = halfWidth(OUTRUN_END) + 1.7; P.push(-hwL, last.y, -last.s, -hwL, last.y + 1.1, -last.s, hwL, last.y, -last.s, hwL, last.y + 1.1, -last.s); U.push(0, 0, 0, 1, 3, 0, 3, 1); I.push(vi, vi + 2, vi + 1, vi + 2, vi + 3, vi + 1);
  const bG = new THREE.BufferGeometry(); bG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bG.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); bG.setIndex(I); bG.computeVertexNormals(); const bM = new THREE.Mesh(bG, new THREE.MeshStandardMaterial({ map: ban, side: THREE.DoubleSide, roughness: .55 })); bM.castShadow = true; bM.receiveShadow = true; e.world.add(bM);

  // --- Anzeigetafel im Auslauf
  const bc = document.createElement('canvas'); bc.width = 512; bc.height = 288; const btx = new THREE.CanvasTexture(bc); btx.colorSpace = THREE.SRGBColorSpace;
  const bs = mapS(338), by = groundY(mapS(330)) + 6.2; box('dark', 13.4, 7.8, .5, -44, by, bs, 0, -2.5); for (const o of [-4, 4]) box('steel', .4, 9, .4, -44 + o * .8, by - 5, bs - o * .6);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 7.1), new THREE.MeshBasicMaterial({ map: btx, toneMapped: false })); scr.position.set(-44, by, -bs); scr.rotation.y = -2.5 + Math.PI; scr.translateZ(.3); e.world.add(scr);
  const board = (l: string[]) => { const c = bc.getContext('2d')!; c.fillStyle = '#071326'; c.fillRect(0, 0, 512, 288); c.fillStyle = '#e8f0fa'; c.textAlign = 'left'; l.slice(0, 5).forEach((t, i) => { c.font = `bold ${i ? 40 : 46}px "Barlow Condensed", Arial Narrow, sans-serif`; c.fillStyle = i ? '#e8f0fa' : '#ffd23a'; c.fillText(t, 24, 56 + i * 54); }); btx.needsUpdate = true; };
  board([H.place.toUpperCase(), H.name, `HS ${HS}  K ${K}`]);

  // --- Ampel neben der Spur und am Tisch, Startbalken
  const lampM = (['red', 'yellow', 'green'] as const).map(k => new THREE.MeshBasicMaterial({ color: { red: 0xff2a1c, yellow: 0xffc21c, green: 0x28ff62 }[k], toneMapped: false })), off = new THREE.MeshStandardMaterial({ color: 0x111315, roughness: .4 }), lamps: THREE.Mesh[][] = [[], [], []];
  const mast = (x: number, y: number, s: number, k: number) => { box('dark', .5 * k, 1.5 * k, .3 * k, x, y, s); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.CircleGeometry(.17 * k, 20), off); m.position.set(x, y + (.46 - i * .46) * k, -s + .16 * k); lamps[i].push(m); e.world.add(m); } };
  for (const d of [60, 100 - 42]) { const p = inrunAt(d); mast(-2.3, p.y + 2, p.s, 1.2); box('steel', .1, 2.2, .1, -2.3, p.y + .6, p.s); break; }
  mast(3.6, 2.6, .3, 1.6); box('steel', .14, 3.4, .14, 3.6, .6, .3);
  const bar = new THREE.Group(); { const b = new THREE.Mesh(new THREE.BoxGeometry(3.1, .09, .2), M.wood), a = new THREE.Mesh(new THREE.BoxGeometry(3.2, .06, .06), M.steel); a.position.set(0, -.12, .02); bar.add(b, a); b.castShadow = true; } e.world.add(bar);
  const barPos = (g: number) => { const p = inrunAt(gateDistance(g) + .28); return new THREE.Vector3(0, p.y + .52, -p.s); };

  for (const [k, l] of Object.entries(parts)) { const m = new THREE.Mesh(mergeGeometries(l), M[k as Mat]); m.castShadow = true; m.receiveShadow = true; e.world.add(m); }
  for (const k of ['snow', 'ice'] as const) M[k].envMapIntensity = 1;

  // --- Trainer mit Fahne (Körper aus derselben Figur wie der Springer, in main gesetzt) – hier nur die Fahne
  const flag = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, 1.3, 6), M.wood); pole.position.y = .65;
  const fc = sign((c, w, h) => { c.fillStyle = '#ffd400'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8102e'; c.fillRect(0, h * .36, w, h * .28); }, 64, 48), cloth = new THREE.Mesh(new THREE.PlaneGeometry(.85, .6, 10, 3), new THREE.MeshStandardMaterial({ map: fc, side: THREE.DoubleSide, roughness: .8 })); cloth.position.set(.43, .98, 0);
  const base = (cloth.geometry.attributes.position.array as Float32Array).slice(); flag.add(pole, cloth); flag.position.set(cx + 4, cy + 1.55, -cs - .1); e.world.add(flag); flag.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return {
    coachPos: new THREE.Vector3(cx + 4.3, cy + .1, -cs), barPos, board,
    setLight: l => { const i = { red: 0, yellow: 1, green: 2 }[l]; lamps.forEach((g, j) => g.forEach(m => { m.material = i === j ? lampM[j] : off; })); },
    setGate: g => { bar.position.copy(barPos(g)); bar.rotation.x = -inrunAt(gateDistance(g)).a * 0; },
    /** k: 0 = Fahne oben gehalten, 1 = nach unten gewunken */
    waveFlag: (k, at) => { if (at) flag.position.copy(at); flag.rotation.z = .15 - k * 2.35; flag.rotation.x = .15; const t = shared.time.value, p = cloth.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = base[i * 3] + .43; p.setZ(i, Math.sin(x * 7 - t * 9) * .09 * x * 1.4); } p.needsUpdate = true; cloth.geometry.computeVertexNormals(); },
  };
}
