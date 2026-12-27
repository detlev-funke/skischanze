/** Schanzenanlage: setzt Anlauf, Stadion und Ort zusammen und liefert die beweglichen Teile (Ampel, Balken, Fahne, Anzeigetafel). */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { H, HS, INRUN_LEN, K, OUTRUN_END, gateDistance, groundY, halfWidth, inrunAt, mapS, mapW, slopeAt } from '../hill';
import type { Light } from '../wind';
import { shared, type Engine } from './engine';
import { buildInrun } from './inrun';
import { Kit, sign } from './kit';
import { buildStadium, coachPlace } from './stadium';
import type { Terrain } from './terrain';
import { buildTown } from './town';

export interface Venue { setLight(l: Light): void; setGate(g: number): void; waveFlag(k: number, at?: THREE.Vector3): void; board(lines: string[]): void; coachPos: THREE.Vector3; barPos(g: number): THREE.Vector3 }

/** true = hier steht ein Bauwerk, kein Baum. Ergänzt die Freiflächen aus nature.ts. */
export function venueClear(x: number, s: number): boolean {
  const L = INRUN_LEN, S = slopeAt(OUTRUN_END).s, near = (a: number, b: number, r: number) => Math.hypot(x - a, s - b) < r, top = inrunAt(L + 3.5).s;
  if (near(0, top - 4, H.style === 'fluegel' ? 24 : 17)) return true; // Turmkopf
  if (H.id === 'oberstdorf' && x > -44 && x < -22 && s > top - 6 && s < 24) return true; // Nachbarschanze
  if (near(H.judges.off * H.judges.side, slopeAt(H.judges.w).s, 15) || near(15.5 * H.coach, -7, 11) || near(15 * H.lift, mapS(-44) - 3, 8) || near(34 * H.lift, mapS(H.lift < 0 ? 156 : 181) + 7, 9)) return true;
  if ((H.id === 'garmisch' || H.id === 'planica') && x < 0 && x > -36 && s > -4 && s < slopeAt(H.judges.w).s) return true; // Windnetz
  if (near(-(halfWidth(mapW(52)) + 13), mapS(50), 5) || near(halfWidth(mapW(205)) + 19, mapS(196), 5)) return true; // Kameratürme
  return s > S - 12 && s < S + 64 && Math.abs(x) < 82; // Zielgebäude, Zelte, Hütten
}

export async function buildVenue(e: Engine, T: Terrain): Promise<Venue> {
  const [cd, cn] = await Promise.all([e.load('concrete_d.webp', { srgb: true, repeat: true }), e.load('concrete_n.webp', { repeat: true })]), k = new Kit(e, T, cd, cn);
  buildInrun(k); buildStadium(k);
  // --- Weitentafeln und Banden
  const nums = [...Array(30)].map((_, i) => i * 10).filter(n => n >= K * .4 && n < HS - 3).concat(K % 10 ? [K] : [], [HS]), nn = nums.length, at = sign((c, w, h) => { nums.forEach((n, i) => { c.fillStyle = n === K ? '#b3141a' : n === HS ? '#12408c' : '#f4f6f8'; c.fillRect(0, i * 64, w, 64); c.fillStyle = n === K || n === HS ? '#fff' : '#14181d'; c.font = 'bold 50px "Barlow Condensed", Arial Narrow, sans-serif'; c.textAlign = 'center'; c.fillText(n === K ? 'K ' + n : String(n), w / 2, i * 64 + 50); }); }, 128, 64 * nn);
  const bg: THREE.BufferGeometry[] = []; nums.forEach((n, i) => { const p = slopeAt(n), hw = halfWidth(n) + 2; for (const sd of [-1, 1]) { const g = new THREE.PlaneGeometry(1.7, .85), u = g.attributes.uv; for (let k = 0; k < 4; k++) u.setY(k, 1 - (i + 1 - u.getY(k)) / nn); g.rotateY(-sd * .55); g.translate(sd * hw, p.y + 1.35, -p.s + .005); bg.push(g); k.thin(() => { k.beam('steel', [sd * hw, p.y - .3, p.s + .06], [sd * hw, p.y + 1.8, p.s + .06], .07, .07, 6); k.box('steel', 1.76, .91, .03, sd * hw, p.y + 1.35, p.s + .02, 0, -sd * .55); }); k.thin(() => k.cap(1.7, .06, sd * hw, p.y + 1.79, p.s + .01, .07, -sd * .55)); } });
  e.world.add(new THREE.Mesh(mergeGeometries(bg), new THREE.MeshStandardMaterial({ map: at, side: THREE.DoubleSide, roughness: .6 })));
  const ban = sign((c, w, h) => { [['#0d4fa0', '#fff', H.banner[0]], ['#f2f4f7', '#0d4fa0', H.banner[1]], ['#b3141a', '#fff', H.banner[2]], ['#f2f4f7', '#b3141a', H.banner[3]]].forEach(([b, f, t], i) => { c.fillStyle = b; c.fillRect(i * w / 4, 0, w / 4, h); c.fillStyle = f; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold ${t.length > 12 ? 44 : 76}px "Barlow Condensed", Arial Narrow, sans-serif`; c.fillText(t, (i + .5) * w / 4, h / 2 + 4); }); }, 2048, 96);
  ban.wrapS = THREE.RepeatWrapping; const P: number[] = [], U: number[] = [], I: number[] = []; let vi = 0;
  for (const sd of [-1, 1]) { let first = true, u = 0; for (let w = mapW(150); w <= OUTRUN_END; w += 3) { const p = slopeAt(w), hw = halfWidth(w) + 1.7; P.push(sd * hw, p.y + .05, -p.s, sd * hw, p.y + 1.05, -p.s); U.push(u, 0, u, 1); if (!first) I.push(vi - 2, vi, vi - 1, vi, vi + 1, vi - 1); first = false; vi += 2; u += (sd > 0 ? -1 : 1) * 3 / 21; } }
  const last = slopeAt(OUTRUN_END), hwL = halfWidth(OUTRUN_END) + 1.7; P.push(-hwL, last.y, -last.s, -hwL, last.y + 1.1, -last.s, hwL, last.y, -last.s, hwL, last.y + 1.1, -last.s); U.push(0, 0, 0, 1, 3, 0, 3, 1); I.push(vi, vi + 2, vi + 1, vi + 2, vi + 3, vi + 1);
  const bG = new THREE.BufferGeometry(); bG.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); bG.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); bG.setIndex(I); bG.computeVertexNormals(); const bM = new THREE.Mesh(bG, new THREE.MeshStandardMaterial({ map: ban, side: THREE.DoubleSide, roughness: .55 })); bM.castShadow = true; bM.receiveShadow = true; e.world.add(bM);

  // --- Anzeigetafel im Auslauf
  const bc = document.createElement('canvas'); bc.width = 512; bc.height = 288; const btx = new THREE.CanvasTexture(bc); btx.colorSpace = THREE.SRGBColorSpace;
  const bs = mapS(338), by = groundY(mapS(330)) + 6.2; k.at(-44, by, bs, -2.5 + Math.PI, () => { k.box('dark', 13.4, 7.9, .7, 0, 0, .45); k.box('alu', 13.8, .3, 1, 0, 4.05, .4); k.cap(13.8, 1, 0, 4.2, .4, .26); k.box('blue', 13.4, 1.1, .5, 0, -4.6, .35); for (const o of [-5, 0, 5]) { k.box('steel', .4, 14, .4, o, -3.6, 1.2); k.beam('steel', [o, -9.5, 4.6], [o, 1.5, 1.2], .24); } });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 7.1), new THREE.MeshBasicMaterial({ map: btx, toneMapped: false })); scr.position.set(-44, by, -bs); scr.rotation.y = -2.5 + Math.PI; scr.translateZ(.02); e.world.add(scr);
  const board = (l: string[]) => { const c = bc.getContext('2d')!; c.fillStyle = '#071326'; c.fillRect(0, 0, 512, 288); c.fillStyle = '#e8f0fa'; c.textAlign = 'left'; l.slice(0, 5).forEach((t, i) => { c.font = `bold ${i ? 40 : 46}px "Barlow Condensed", Arial Narrow, sans-serif`; c.fillStyle = i ? '#e8f0fa' : '#ffd23a'; c.fillText(t, 24, 56 + i * 54); }); btx.needsUpdate = true; };
  board([H.place.toUpperCase(), H.name, `HS ${HS}  K ${K}`]);

  // --- Ampel neben der Spur und am Tisch
  const lampM = (['red', 'yellow', 'green'] as const).map(c => new THREE.MeshBasicMaterial({ color: { red: 0xff2a1c, yellow: 0xffc21c, green: 0x28ff62 }[c], toneMapped: false })), off = new THREE.MeshStandardMaterial({ color: 0x111315, roughness: .4 }), lamps: THREE.Mesh[][] = [[], [], []];
  const mast = (x: number, y: number, s: number, q: number) => { k.box('dark', .5 * q, 1.5 * q, .24 * q, x, y, s); k.thin(() => k.box('white', .56 * q, 1.56 * q, .03, x, y, s + .13 * q)); for (let i = 0; i < 3; i++) { const Y = y + (.46 - i * .46) * q, m = new THREE.Mesh(new THREE.CircleGeometry(.17 * q, 20), off); m.position.set(x, Y, -s + .13 * q); lamps[i].push(m); e.world.add(m);
    k.thin(() => k.loft('dark', [0, 1].map(j => [...Array(9)].map((_, a) => { const w = -.35 + a / 8 * 3.84, r = (.2 - j * .01) * q; return [x + Math.cos(w) * r, Y + Math.sin(w) * r, s - (.12 + j * .17) * q]; })), {})); } k.cap(.5 * q, .24 * q, x, y + .75 * q, s, .07); };
  { const p = inrunAt(60); mast(-3.3, p.y + 2.2, p.s, 1.1); k.beam('steel', [-3.3, p.y - 1.2, p.s], [-3.3, p.y + 1.5, p.s], .12, .12, 8); k.box('steel', .7, .1, .1, -3.05, p.y - .5, p.s); }
  mast(3.9, 2.6, .3, 1.5); k.beam('steel', [3.9, T.height(3.9, .3) - .5, .3], [3.9, 1.6, .3], .16, .16, 8);
  // --- Startbalken: gepolsterter Holm zwischen zwei Schlitten auf den Wandschienen
  const bar = new THREE.Group(); { const M = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness }), al = M(0xb9c0c6, .35, .7), put = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); q.castShadow = q.receiveShadow = true; bar.add(q); };
    const gs: THREE.BufferGeometry[] = []; const B = (w: number, h: number, d: number, x: number, y: number, z: number) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); gs.push(g); }; B(3.24, .07, .09, 0, -.115, .02); for (const sd of [-1, 1]) { B(.16, .16, .42, sd * 1.61, .02, .02); B(.05, .14, .16, sd * 1.5, -.05, .02); B(.05, .12, .06, sd * .75, -.06, .02); } const f = new THREE.Mesh(mergeGeometries(gs), al); f.castShadow = f.receiveShadow = true; bar.add(f);
    put(2.96, .055, .21, 0, .018, 0, new THREE.MeshStandardMaterial({ color: 0xc9a47a, roughness: .7, map: sign((c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(60,36,16,${.05 + (i * 37 % 10) * .012})`; c.fillRect(0, i * 53 % h, w, 1 + i % 2); } c.fillStyle = 'rgba(20,20,22,.88)'; c.fillRect(w * .36, 0, w * .28, h); }, 256, 32) }));
    const lab = new THREE.Mesh(new THREE.PlaneGeometry(1.5, .075), new THREE.MeshStandardMaterial({ map: sign((c, w, h) => { c.fillStyle = '#0d4fa0'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = `bold ${h * .8}px "Barlow Condensed", Arial Narrow, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(H.banner[3], w / 2, h * .56); }, 512, 26), roughness: .5 })); lab.position.set(0, -.115, -.028); lab.rotation.y = Math.PI; bar.add(lab); } e.world.add(bar);
  const barPos = (g: number) => { const p = inrunAt(gateDistance(g) + .28); return new THREE.Vector3(0, p.y + .52, -p.s); };
  const C = coachPlace(k), cx = C.x, cy = C.y, cs = C.s; k.flush(); buildTown(e, T, venueClear);

  // --- Trainer mit Fahne (Körper aus derselben Figur wie der Springer, in main gesetzt) – hier nur die Fahne
  const flag = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, 1.3, 6), new THREE.MeshStandardMaterial({ color: 0x8a6a4a, roughness: .8 })); pole.position.y = .65;
  const fc = sign((c, w, h) => { c.fillStyle = '#ffd400'; c.fillRect(0, 0, w, h); c.fillStyle = '#c8102e'; c.fillRect(0, h * .36, w, h * .28); }, 64, 48), cloth = new THREE.Mesh(new THREE.PlaneGeometry(.85, .6, 10, 3), new THREE.MeshStandardMaterial({ map: fc, side: THREE.DoubleSide, roughness: .8 })); cloth.position.set(.43, .98, 0);
  const base = (cloth.geometry.attributes.position.array as Float32Array).slice(); flag.add(pole, cloth); flag.position.set(cx + 4, cy + 1.55, -cs - .1); e.world.add(flag); flag.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return {
    coachPos: new THREE.Vector3(cx + 4.3, cy + .1, -cs), barPos, board,
    setLight: l => { const i = { red: 0, yellow: 1, green: 2 }[l]; lamps.forEach((g, j) => g.forEach(m => { m.material = i === j ? lampM[j] : off; })); },
    setGate: g => { bar.position.copy(barPos(g)); },
    /** k: 0 = Fahne oben gehalten, 1 = nach unten gewunken */
    waveFlag: (k, at) => { if (at) flag.position.copy(at); flag.rotation.z = .15 - k * 2.35; flag.rotation.x = .15; const t = shared.time.value, p = cloth.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = base[i * 3] + .43; p.setZ(i, Math.sin(x * 7 - t * 9) * .09 * x * 1.4); } p.needsUpdate = true; cloth.geometry.computeVertexNormals(); },
  };
}
