/** Orte unter der Schanze: Häuser aus OpenStreetMap-Grundrissen (public/assets/hills/<id>_town.bin) als Instanzen, dazu Kirchen. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { H } from '../hill';
import { rng } from '../wind';
import { shared, type Engine } from './engine';
import { NOISE, glow } from './kit';
import type { Terrain } from './terrain';

interface House { x: number; s: number; l: number; w: number; a: number; h: number }
const plans = new WeakMap<Terrain, { houses: House[]; grid: Map<number, House[]> }>(), CELL = 60, key = (i: number, j: number) => (i + 500) * 1000 + j + 500;
function plan(T: Terrain) {
  let p = plans.get(T); if (p) return p; const t = T.town, houses: House[] = [], grid = new Map<number, House[]>();
  for (let i = 0; i + 6 < t.length; i += 7) { const l = t[i + 3] / 8, w = t[i + 4] / 8; if (Math.min(l, w) < 3.4 || Math.max(l, w) > 9 * Math.min(l, w)) continue; const o = { x: t[i] / 2, s: t[i + 1] / 2, l, w, a: t[i + 5] / 1000, h: Math.max(2.9, t[i + 6] / 16) }; houses.push(o); const k = key(Math.floor(o.x / CELL), Math.floor(o.s / CELL)); (grid.get(k) ?? grid.set(k, []).get(k)!).push(o); }
  plans.set(T, p = { houses, grid }); return p;
}
/** true = hier steht ein Haus oder sein Garten: kein Baum. */
export function townClear(x: number, s: number, T: Terrain): boolean {
  const { grid } = plan(T), i = Math.floor(x / CELL), j = Math.floor(s / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of grid.get(key(i + a, j + b)) ?? []) { const c = Math.cos(o.a), q = Math.sin(o.a), dx = x - o.x, ds = s - o.s; if (Math.abs(dx * c + ds * q) < o.l / 2 + 3.5 && Math.abs(ds * c - dx * q) < o.w / 2 + 3.5) return true; } return false;
}

/** Einheitshaus. position = Bauteilkoordinaten (Länge -1..1, Höhenstufe, Breite -1..1), part: 0 Wand, 1 Dach, 2 Dachkante, 3 Kamin, 4 Balkon; nrm = Flächenrichtung. */
function unit(near: boolean) {
  const P: number[] = [], N: number[] = [], K: number[] = [], quad = (k: number, n: number[], ...v: number[][]) => { for (const i of v.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { P.push(...v[i]); N.push(...n); K.push(k); } };
  for (const z of [1, -1]) quad(0, [0, 0, z], [-z, -1, z], [z, -1, z], [z, 1, z], [-z, 1, z]);
  for (const x of [1, -1]) { quad(0, [x, 0, 0], [x, -1, x], [x, -1, -x], [x, 1, -x], [x, 1, x]); quad(0, [x, 0, 0], [x, 1, x], [x, 1, -x], [x, 2, 0]); }
  for (const z of [1, -1]) { quad(1, [0, 1, z], [-z, 1, z], [z, 1, z], [z, 1, 0], [-z, 1, 0]); quad(2, [0, 0, z], [-z, 0, z], [z, 0, z], [z, 1, z], [-z, 1, z]); if (near) quad(2, [0, -1, 0], [z, 0, z], [-z, 0, z], [-z, 0, 0], [z, 0, 0]); }
  if (near) { for (const x of [1, -1]) for (const z of [1, -1]) { const v = [[x, 0, z], [x, 0, 0], [x, 1, 0], [x, 1, z]]; quad(2, [x, 0, 0], ...(x * z > 0 ? v : v.reverse())); }
    const b = (k: number) => { for (const z of [1, -1]) quad(k, [0, 0, z], [-z, 0, z], [z, 0, z], [z, 1, z], [-z, 1, z]); for (const x of [1, -1]) quad(k, [x, 0, 0], [x, 0, x], [x, 0, -x], [x, 1, -x], [x, 1, x]); quad(k, [0, 1, 0], [-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]); }; b(3); b(4); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(K, 1)); return g;
}
/** Gemeinsamer Vertexteil: baut aus den Instanzwerten Lage p (Welt), Normale nW und Flächenkoordinaten vU. */
const VERT = `attribute vec4 iA, iB; attribute vec4 iC; attribute float part;
  vec3 hp( out vec3 nW, out vec2 uvm ){ float L = iB.x * .5, W = iB.y * .5, h = iB.z, r = W * iC.x, ov = iC.y; vec3 q = position, n = normal, p = vec3( 0. ); uvm = vec2( 0. );
    if ( part < .5 ){ p = vec3( q.x * L, q.y < 0. ? -3. : q.y > 1.5 ? h + r : h, q.z * W ); uvm = vec2( abs( n.z ) > .5 ? p.x : p.z, p.y ); }
    else if ( part < 2.5 ){ float e = 1. + ov / W; p = vec3( q.x * ( L + ov ), h + r * ( 1. - abs( q.z ) * e ) + .06 + q.y * iC.z, q.z * W * e ); uvm = vec2( p.x, q.z * W ); if ( n.y > .5 ) n = normalize( vec3( 0., 1., n.z * iC.x ) ); if ( part > 1.5 ) uvm = vec2( q.y, 0. ); }
    else if ( part < 3.5 ){ float on = step( .3, iB.w ) * step( .1, iC.x ); p = vec3( L * .35 + q.x * .42, h + r * .5 + q.y * ( r * .5 + 1.15 ) * on, W * .22 + q.z * .42 ); }
    else { float on = step( .45, fract( iB.w * 7.3 ) ) * step( .3, iC.x ) * step( 5.2, h ) * step( iC.w, .5 ); p = vec3( q.x * L * .86, 2.75 + q.y * .95 * on, W + ( .55 + q.z * .55 ) * on - ( 1. - on ) * .5 ); uvm = vec2( p.x, q.y ); }
    float c = cos( iA.w ), s = sin( iA.w ); nW = vec3( n.x * c + n.z * s, n.y, n.z * c - n.x * s ); return vec3( iA.x + p.x * c + p.z * s, iA.y + p.y, iA.z + p.z * c - p.x * s ); }`;
const COL = (a: number[][]) => `vec3[${a.length}](${a.map(c => `vec3(${c.map(v => v.toFixed(3)).join(',')})`).join(',')})`;
/** Regionale Wandfarben (linear). */
const WALLS: Record<string, number[][]> = {
  innsbruck: [[.74, .70, .60], [.70, .58, .38], [.72, .50, .40], [.56, .62, .50], [.76, .74, .70], [.62, .46, .30], [.50, .55, .60], [.78, .72, .56]],
  vikersund: [[.27, .055, .04], [.72, .72, .70], [.30, .065, .045], [.54, .42, .22], [.68, .68, .66], [.27, .31, .34], [.33, .08, .055], [.48, .46, .41]],
  alpin: [[.76, .74, .69], [.78, .75, .66], [.72, .66, .54], [.77, .76, .73], [.70, .60, .44], [.76, .73, .64], [.66, .66, .62], [.78, .74, .68]],
};

function houseMaterial() {
  const city = H.id === 'innsbruck', north = H.id === 'vikersund', pal = COL(WALLS[H.id] ?? WALLS.alpin), m = new THREE.MeshStandardMaterial({ roughness: .9 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uGlow: glow, uFresh: shared.fresh, uWet: shared.wet });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT + '\nvarying vec2 vU; varying vec4 vB; varying vec3 vN, vW; varying float vK, vF, vR;')
      .replace('#include <beginnormal_vertex>', 'vec3 nW; vec2 uvm; vec3 hW = hp( nW, uvm ); vec3 objectNormal = nW;')
      .replace('#include <begin_vertex>', 'vec3 transformed = hW; vU = uvm; vB = iB; vK = part; vN = nW; vW = hW; vF = iC.w; vR = abs( normal.z ) > .5 ? iB.x : iB.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vU; varying vec4 vB; varying vec3 vN, vW; varying float vK, vF, vR; uniform float uGlow, uFresh, uWet; float lit = 0., pane = 0.;\n' + NOISE + `const vec3 PAL[8] = ${pal};`)
      .replace('#include <map_fragment>', `{ float rd = vB.w; vec3 c; vec3 snowC = vec3( .86, .885, .925 ) * ( .93 + .1 * vnW( vW.xz * .8 ) );
        if ( vK < .5 ){ vec3 wall = PAL[ int( fract( rd * 37.7 ) * 7.99 ) ]; float v = vU.y, fl = ${city ? '3.1' : '2.85'}, fw = max( fwidth( vU.x ), fwidth( v ) ), lod = smoothstep( .35, 1.5, fw );
          ${north ? 'wall *= 1. - .3 * ln( vU.x, .22, .03 );' : `float wood = step( ${city ? '.86' : '.42'}, fract( rd * 11.3 ) ) * step( vF, .5 ) * smoothstep( 2.7, 2.75, v ); wall = mix( wall, vec3( .17, .088, .042 ) * ( .6 + .8 * hW( vec2( floor( v / .2 ), rd ) ) ), wood );`}
          float col = ${city ? '2.5' : '2.9'} + rd * .5, u = vU.x / col + .5 * step( .5, fract( rd * 3.1 ) ), iu = floor( u ), iv = floor( v / fl ); vec2 q = vec2( ( fract( u ) - .5 ) * col, v - iv * fl - 1.55 ); float inn = step( abs( ( iu + .5 - .5 * step( .5, fract( rd * 3.1 ) ) ) * col ), vR * .5 - .75 ) * step( v, vB.z + ( 1. - vF ) * .9 - .5 ) * step( 0., v );
          vec2 ws = vec2( ${city ? '.52, .82' : '.50, .60'} ); vec2 a = abs( q ); float g = ( 1. - smoothstep( ws.x - fw * .5, ws.x + fw * .5, a.x ) ) * ( 1. - smoothstep( ws.y - fw * .5, ws.y + fw * .5, a.y ) ) * inn, f = ( 1. - smoothstep( ws.x + .1, ws.x + .1 + fw, a.x ) ) * ( 1. - smoothstep( ws.y + .1, ws.y + .1 + fw, a.y ) ) * inn, bar = smoothstep( .035 + fw * .5, .02, abs( q.x ) );
          float sh = step( ws.x + .1, a.x ) * step( a.x, ws.x + .48 ) * step( a.y, ws.y ) * inn * step( .5, fract( rd * 5.7 ) ) * ( 1. - vF ); vec3 shc = mix( vec3( .05, .13, .07 ), vec3( .16, .07, .035 ), step( .5, fract( rd * 23. ) ) ); float hh = hW( vec2( iu + rd * 91., iv ) );
          vec3 near = mix( mix( wall, shc, sh ), vec3( .7 ), f ); near = mix( near, mix( vec3( .035, .05, .065 ), vec3( .16, .21, .27 ), hh * hh ), g * ( 1. - bar * .8 ) ); float av = inn * ${city ? '.20' : '.13'}; c = mix( near, mix( wall, vec3( .08, .10, .12 ), av ), lod ); pane = g * ( 1. - lod ); lit = mix( g * step( .55, hh ), av * .14, lod );
          c *= mix( .72, 1., smoothstep( -.5, 2.2, v ) ) * ( .92 + .12 * vnW( vec2( vU.x * .6, v * .3 ) + rd * 50. ) ); c = mix( c, snowC, smoothstep( .55, .2, v + .35 * vnW( vec2( vU.x * .9, rd * 9. ) ) ) * .9 ); }
        else if ( vK < 1.5 ){ float ridge = 1. - abs( vU.y ) / ( vB.y * .5 ), sl = vnW( vec2( vU.x * .5, rd * 60. ) ); float bare = step( .74, fract( rd * 17.1 ) ) * smoothstep( .35, .48, ridge * .9 + sl * .35 - fract( rd * 41. ) * .35 ) * ( .7 + .3 * vnW( vU * 2.3 ) ) * ( 1. - uFresh ) * ( 1. - vF ); vec3 tile = mix( vec3( .11, .105, .105 ), vec3( .26, .10, .06 ), step( .6, fract( rd * 29. ) ) ) * ( .75 + .5 * vnW( vU * vec2( 9., 3. ) ) ); c = mix( snowC, tile, bare * .85 ); }
        else if ( vK < 2.5 ) c = vN.y < -.5 ? vec3( .10, .06, .035 ) : mix( vec3( .15, .09, .055 ), snowC, smoothstep( .28, .38, vU.x ) );
        else if ( vK < 3.5 ) c = vN.y > .5 ? snowC : vec3( .50, .46, .42 ) * ( .8 + .3 * hW( floor( vW.xy * 4. ) ) );
        else c = vN.y > .5 ? snowC : vec3( .15, .08, .04 ) * ( 1. - .5 * ln( vU.x, .16, .05 ) );
        diffuseColor.rgb = c * ( 1. - uWet * .18 ); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .9, .12, pane );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3( 1., .68, .34 ) * lit * uGlow * 1.1;');
  }; const ck = 'haus' + (city ? 'c' : north ? 'n' : 'a') + (H.id in WALLS); m.customProgramCacheKey = () => ck; return m;
}
/** Hausschatten auf dem Schnee: das Haus wird entlang der Sonne auf die Geländeebene gedrückt. MIN-Mischung, darum keine doppelten Schatten. */
function shadowMaterial() {
  return new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uSun: shared.sunDir, uGlow: glow },
    vertexShader: `attribute vec2 iG; uniform vec3 uSun;\n${VERT}\n#include <fog_pars_vertex>\nvoid main(){ vec3 n; vec2 u; vec3 p = hp( n, u ); float pl = iA.y + .35 + iG.x * ( p.x - iA.x ) + iG.y * ( p.z - iA.z ); float t = max( 0., ( p.y - pl ) / max( .1, uSun.y - iG.x * uSun.x - iG.y * uSun.z ) ); p -= uSun * t; p.y = iA.y + .35 + iG.x * ( p.x - iA.x ) + iG.y * ( p.z - iA.z ); vec4 mvPosition = viewMatrix * vec4( p, 1. ); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n}`,
    fragmentShader: `uniform float uGlow;\n#include <common>\n#include <fog_pars_fragment>\nvoid main(){ gl_FragColor = vec4( mix( vec3( .40, .52, .72 ), vec3( 60. ), step( .5, uGlow ) ), 1. );\n#include <fog_fragment>\n}` });
}

/** Kirche: Schiff, Turm und Zwiebelhaube oder Spitzhelm, Farben je Ecke. */
function church(onion: boolean) {
  const G: THREE.BufferGeometry[] = [], put = (g: THREE.BufferGeometry, c: number[], x = 0, y = 0, z = 0) => { g.translate(x, y, z); const h = g.index ? g.toNonIndexed() : g; h.deleteAttribute('uv'); const n = h.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); h.setAttribute('color', new THREE.BufferAttribute(a, 3)); G.push(h); };
  const wall = [.74, .72, .66], snow = [.86, .885, .925], dark = [.07, .08, .09], cop = onion ? [.10, .17, .14] : [.12, .12, .13]; put(new THREE.BoxGeometry(26, 14, 12), wall, 0, 4, 0);
  const roof = new THREE.CylinderGeometry(.01, 8.6, 8, 4, 1); roof.rotateY(Math.PI / 4); roof.scale(2.3, 1, 1.05); put(roof, snow, 0, 15, 0); for (let i = 0; i < 5; i++) for (const z of [-6.02, 6.02]) put(new THREE.BoxGeometry(1.5, 5.4, .12), dark, -9.6 + i * 4.8, 5.6, z);
  put(new THREE.BoxGeometry(6.6, 34, 6.6), wall, 15.5, 14, 0); put(new THREE.BoxGeometry(7.2, .5, 7.2), [.5, .48, .44], 15.5, 23, 0); put(new THREE.BoxGeometry(7.3, .6, 7.3), [.5, .48, .44], 15.5, 31, 0); for (const y of [27, 17]) { put(new THREE.BoxGeometry(6.7, 3.4, 1.5), dark, 15.5, y, 0); put(new THREE.BoxGeometry(1.5, 3.4, 6.7), dark, 15.5, y, 0); }
  if (onion) put(new THREE.LatheGeometry([[4.6, 0], [4.2, 1], [2.9, 2], [3.5, 3.2], [4.1, 4.6], [3.9, 6.2], [2.6, 8], [1.1, 9.4], [.9, 10.4], [1.3, 11.2], [.7, 12.4], [.1, 13.6], [.08, 16]].map(p => new THREE.Vector2(...p as [number, number])), 12), cop, 15.5, 31, 0); else { const c = new THREE.ConeGeometry(5, 21, 8); c.rotateY(Math.PI / 8); put(c, cop, 15.5, 41.5, 0); }
  put(new THREE.CylinderGeometry(5, 5, 11, 10, 1, false, Math.PI, Math.PI), wall, -13, 4, 0); return mergeGeometries(G)!;
}

export function buildTown(e: Engine, T: Terrain, blocked: (x: number, s: number) => boolean = () => false) {
  let list = plan(T).houses.filter(o => !blocked(o.x, o.s)); if (!list.length) return 0; const r = rng(31), city = H.id === 'innsbruck', north = H.id === 'vikersund', lim = e.q.trees < 12000 ? 2200 : e.q.trees < 30000 ? 3900 : 5200;
  // Kirchen in die dichtesten Ortsteile
  const D = list.map(() => 0), far = list.length > 60; if (far) for (let i = 0; i < list.length; i += 3) for (let j = 0; j < list.length; j += 5) if (Math.abs(list[i].x - list[j].x) + Math.abs(list[i].s - list[j].s) < 170) D[i]++; const C: House[] = [];
  for (const i of [...D.keys()].filter(i => D[i] > 3 && Math.hypot(list[i].x, list[i].s - 150) > 380).sort((a, b) => D[b] - D[a])) { if (C.length >= (city ? 7 : 3)) break; if (C.every(c => Math.hypot(c.x - list[i].x, c.s - list[i].s) > (city ? 420 : 700))) C.push(list[i]); }
  list = list.slice(0, lim).filter(o => C.every(c => Math.hypot(c.x - o.x, c.s - o.s) > 24));
  if (C.length) { const M = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), m4 = new THREE.Matrix4(); for (const on of [true, false]) { const q = C.filter((_, i) => (north ? false : i % 3 !== 1) === on); if (!q.length) continue; const m = new THREE.InstancedMesh(church(on), M, q.length); q.forEach((c, i) => { m4.makeRotationY(-.2 + i * .35 + (i % 2 ? 1.4 : 0)).scale(new THREE.Vector3().setScalar(city ? 1.45 : 1)).setPosition(c.x, T.wide(c.x, c.s) + .5, -c.s); m.setMatrixAt(i, m4); }); m.computeBoundingSphere(); e.world.add(m); } }
  // Nah mit Balkon, Kamin und Dachkanten; fern nur Wände und Dach, in Sektoren für das Aussortieren
  const groups = new Map<string, House[]>(); for (const o of list) { const d = Math.hypot(o.x, o.s - 150), k = d < 900 ? 'n' + (o.x < 0 ? 0 : 1) : 'f' + (o.s < 150 ? 'h' : Math.min(3, Math.max(0, Math.floor(Math.atan2(o.x, o.s - 150) / Math.PI * 4 + 2)))); (groups.get(k) ?? groups.set(k, []).get(k)!).push(o); }
  const mat = houseMaterial(), sh = shadowMaterial();
  for (const [k, l] of groups) {
    const n = l.length, A = new Float32Array(n * 4), B = new Float32Array(n * 4), Q = new Float32Array(n * 4), G = new Float32Array(n * 2), box = new THREE.Box3(), v = new THREE.Vector3(); let max = 0;
    l.forEach((o, i) => {
      let { l: L, w: W, a } = o; if (W > L) { [L, W] = [W, L]; a += Math.PI / 2; } const area = L * W, u = r(); const h = o.h, flat = (city ? h > 10 && r() < .28 : h > 11.5 && area > 260) || area > 620 || W > 24;
      const t = T.wide(o.x, o.s), d = 5, gx = (T.wide(o.x + d, o.s) - T.wide(o.x - d, o.s)) / (2 * d), gs = (T.wide(o.x, o.s + d) - T.wide(o.x, o.s - d)) / (2 * d);
      // Winkel im x/s-System gegen den Uhrzeigersinn entspricht in x/z (z = -s) der Drehung um +y
      A.set([o.x, t, -o.s, a], i * 4); B.set([L, W, h, u], i * 4); Q.set([flat ? .02 : north ? .78 : .40 + r() * .16, flat ? .18 : W < 6 ? .4 : north ? .45 : .95, flat ? .5 : .34, flat ? 1 : 0], i * 4); G.set([gx, -gs], i * 2); v.set(o.x, t + h * .6, -o.s); box.expandByPoint(v); max = Math.max(max, L);
    });
    const mk = (near: boolean) => { const g = unit(near); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.setAttribute('iC', new THREE.InstancedBufferAttribute(Q, 4)); g.setAttribute('iG', new THREE.InstancedBufferAttribute(G, 2)); g.instanceCount = n; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += max + 12; return g; };
    const m = new THREE.Mesh(mk(k[0] === 'n'), mat); m.name = 'ort-' + k; m.receiveShadow = k[0] === 'n'; e.world.add(m); const s = new THREE.Mesh(mk(false), sh); s.name = 'ortschatten-' + k; s.renderOrder = 1; e.world.add(s);
  }
  return list.length;
}
