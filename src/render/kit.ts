/** Baukasten für alle Bauwerke: Materialien mit Verwitterung und Schnee, Grundkörper mit Texturkoordinaten in Metern, Zusammenfassen je Material. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { inrunAt } from '../hill';
import { shared, type Engine } from './engine';
import type { Terrain } from './terrain';

export const V3 = THREE.Vector3;
/** 1 bei trübem Wetter: Flutlicht, beleuchtete Räume und leuchtende Fassaden. */
export const glow = { value: 0 };

const SPEC = {
  concrete: { color: 0xd9dad8, roughness: .9 }, steel: { color: 0x9aa1a7, roughness: .48, metalness: .6 }, dark: { color: 0x3b434c, roughness: .6, metalness: .2 },
  alu: { color: 0xa9b0b6, roughness: .38, metalness: .55 }, anthra: { color: 0x474d53, roughness: .5, metalness: .35 }, wood: { color: 0x8a6a4a, roughness: .85 }, plaster: { color: 0xe6e3da, roughness: .92 },
  glass: { color: 0x565f66, roughness: .05, metalness: 1 }, poly: { color: 0xe4ebee, roughness: .42 }, rock: { color: 0x77736c, roughness: .95 }, snow: { color: 0xeef3fa, roughness: .8 },
  white: { color: 0xeef0f2, roughness: .45 }, red: { color: 0xa3161c, roughness: .5 }, blue: { color: 0x1b4f9c, roughness: .5 }, twig: { color: 0x24401f, roughness: .9 }, lamp: { color: 0xdfe6ec, roughness: .3, metalness: .2 }, grate: { color: 0x7f868c, roughness: .55, metalness: .5 },
} as const;
export type Mat = keyof typeof SPEC;

/** Linie im Abstand p (Meter) mit Breite w, weich in Bildschirmauflösung. */
const LINE = 'float ln( float x, float p, float w ){ float q = x / p, f = fwidth( q ); float d = abs( fract( q + .5 ) - .5 ); float k = w * .5 / p; return ( 1. - smoothstep( k - f * .5, k + f, d ) ) * clamp( k * 2.6 / max( f, 1e-5 ), 0., 1. ); }';
export const NOISE = `float hW( vec2 p ){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vnW( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( hW( i ), hW( i + vec2( 1, 0 ) ), f.x ), mix( hW( i + vec2( 0, 1 ) ), hW( i + vec2( 1, 1 ) ), f.x ), f.y ); }
${LINE}`;
/** Eigene Zeichnung je Material; vUm = Meter auf der Fläche, vWp/vWn = Weltlage. */
const BODY: Partial<Record<Mat, string>> = {
  concrete: `float g = dot( diffuseColor.rgb, vec3( .3, .59, .11 ) ); vec3 c = vec3( .50, .505, .50 ) * ( .72 + g * .85 ); float jt = max( ln( vUm.x, 3., .035 ), ln( vUm.y, 2.4, .035 ) ); c *= 1. - jt * .34;
    vec2 ank = abs( fract( vUm / vec2( 1.5, 1.2 ) ) - .5 ) * vec2( 1.5, 1.2 ); c *= 1. - .35 * smoothstep( .05, .03, length( ank ) ) * smoothstep( .03, .006, fwidth( vUm.x ) );
    float st = vnW( vec2( ( vWp.x + vWp.z ) * 1.7, vWp.y * .11 ) ); c *= mix( 1., .64, smoothstep( .5, .85, st ) * ( 1. - abs( vWn.y ) ) ); c *= .84 + .3 * vnW( vWp.xz * .23 + vWp.y * .19 ); diffuseColor.rgb = c;`,
  wood: 'float bo = floor( vUm.y / .16 ), a = vnW( vec2( vUm.x * .8 + bo * 7.3, vUm.y * 40. ) ), b = vnW( vec2( vUm.x * .35 + bo * 13.1, bo ) ); diffuseColor.rgb *= ( .66 + .5 * a ) * ( .6 + .62 * b ) * ( 1. - .6 * ln( vUm.y, .16, .014 ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( dot( diffuseColor.rgb, vec3( .33 ) ) ) * 1.1, .3 * vnW( vWp.xz * .3 + vWp.y * .5 ) );',
  alu: 'float pa = hW( floor( vUm / vec2( .6, 3.6 ) ) + .5 ); diffuseColor.rgb *= ( .86 + .14 * pa + .1 * vnW( vWp.xz * .6 + vWp.y * .9 ) ) * ( 1. - .42 * ln( vUm.x, .6, .03 ) ) * ( 1. - .4 * ln( vUm.y, 3.6, .04 ) );',
  anthra: 'diffuseColor.rgb *= ( .8 + .3 * hW( floor( vUm / vec2( 1.2, 3. ) ) + .5 ) ) * ( 1. - .5 * ln( vUm.x, 1.2, .03 ) ) * ( 1. - .5 * ln( vUm.y, 3., .03 ) );',
  plaster: 'diffuseColor.rgb *= .9 + .12 * vnW( vWp.xz * .4 + vWp.y * .5 ) - .16 * smoothstep( .55, .9, vnW( vec2( ( vWp.x + vWp.z ) * 1.3, vWp.y * .15 ) ) ) * ( 1. - abs( vWn.y ) );',
  poly: `float fr = vUm.x / 6., k = vUm.y / 6.; float tri = abs( fract( k ) - .5 ) * 2.; float bar = smoothstep( .075, .03, abs( tri - fr ) ) + smoothstep( .05, .02, min( fr, 1. - fr ) ); truss = clamp( bar, 0., 1. );
    diffuseColor.rgb *= ( 1. - .26 * truss ) * ( 1. - .32 * ln( vUm.y, 1.2, .05 ) ) * ( 1. - .2 * ln( fr, .25, .012 ) ) * ( .93 + .1 * hW( floor( vec2( vUm.y / 1.2, fr * 4. ) ) + .5 ) );`,
  grate: 'diffuseColor.rgb *= 1. - .6 * max( ln( vUm.x, .035, .02 ), ln( vUm.y, .035, .012 ) ); diffuseColor.rgb *= .8 + .3 * hW( floor( vWp.zy * 2. ) );',
  rock: 'float a = vnW( vec2( vWp.z * .35, vWp.y * .9 ) ), b = vnW( vec2( vWp.z * 1.7 + vWp.y, vWp.y * 3.1 ) ); diffuseColor.rgb *= ( .45 + .7 * a ) * ( .7 + .55 * b );',
  glass: `vec2 pn = floor( vec2( vUm.x / 1.5, vUm.y / 2.6 ) ); pane = hW( pn + floor( vWp.y * .2 ) + .5 ); fr = max( ln( vUm.x, 1.5, .07 ), ln( vUm.y, 2.6, .08 ) ); diffuseColor.rgb = mix( diffuseColor.rgb * ( .75 + .5 * pane ), vec3( .42, .44, .46 ), fr );`,
};
const plain = 'float a = vnW( vWp.xz * 1.3 + vWp.y * 2.1 ), b = vnW( vec2( ( vWp.x + vWp.z ) * 5., vWp.y * .5 ) ); diffuseColor.rgb *= .78 + .26 * a + .12 * b;';

export function material(k: Mat, cd: THREE.Texture, cn: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial(k === 'concrete' ? { map: cd, normalMap: cn, ...SPEC[k] } : SPEC[k]); if (k === 'snow') { m.envMapIntensity = 1; }
  m.onBeforeCompile = s => {
    s.uniforms.uWet = shared.wet; s.uniforms.uFresh = shared.fresh; s.uniforms.uGlow = glow;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp, vWn; varying vec2 vUm;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvUm = uv * 6.; vWp = ( modelMatrix * vec4( position, 1. ) ).xyz; vWn = mat3( modelMatrix ) * normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp, vWn; varying vec2 vUm; uniform float uWet, uFresh, uGlow; float sno = 0., pane = 0., fr = 0., truss = 0.;\n' + NOISE)
      .replace('#include <map_fragment>', k === 'snow' ? '#include <map_fragment>\ndiffuseColor.rgb *= .93 + .09 * vnW( vWp.xz * 1.1 + vWp.y );' : `#include <map_fragment>
{ ${BODY[k] ?? plain} float nn = vnW( vWp.xz * 3.1 ) * .55 + vnW( vWp.xz * 11. ) * .25 + vnW( vWp.xz * .7 ) * .2; sno = smoothstep( ${k === 'alu' ? '.80, .96' : '.55, .85'}, normalize( vWn ).y ) * smoothstep( .16 - uFresh * .2, .52 - uFresh * .3, nn ) * ( 1. - uWet * .7 ); diffuseColor.rgb = mix( diffuseColor.rgb * ( 1. - uWet * .3 ), vec3( .87, .895, .93 ), sno ); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( mix( roughnessFactor, .28, uWet * .6 ), .85, max( sno, fr ) );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - max( sno, fr * .7 );')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + (k === 'glass' ? '\nnormal = normalize( normal + ( vec3( pane, fract( pane * 7.3 ), fract( pane * 13.7 ) ) - .5 ) * .035 );' : k === 'rock' ? '\nnormal = normalize( normal + ( vec3( vnW( vWp.zy * 1.6 ), vnW( vWp.zy * 1.6 + 7. ), vnW( vWp.zy * 3. + 3. ) ) - .5 ) * 1.1 );' : k === 'snow' ? '\nnormal = normalize( normal + ( vec3( vnW( vWp.xz * 1.6 ), 0., vnW( vWp.xz * 1.6 + 9. ) ) - .5 ) * .16 );' : ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + (k === 'glass' ? '\ntotalEmissiveRadiance += vec3( 1., .74, .42 ) * ( .006 + uGlow * ( .22 + .8 * step( .35, pane ) * pane ) ) * ( 1. - fr ) * ( 1. - sno );' : k === 'poly' ? '\ntotalEmissiveRadiance += vec3( .82, .92, 1. ) * ( .10 + uGlow * .55 ) * ( 1. - .55 * truss ) * ( 1. - sno );' : k === 'lamp' ? '\ntotalEmissiveRadiance += vec3( 1., .97, .9 ) * uGlow * 9.;' : ''));
  }; m.customProgramCacheKey = () => 'kit-' + k; return m;
}

/** Fläche in Abschnitten sammeln und am Ende je Material zu einem Netz verschmelzen. */
export class Kit {
  private parts = new Map<string, THREE.BufferGeometry[]>(); private stack: THREE.Matrix4[] = [];
  /** false: feine Teile (Geländer, Tritte) werfen keinen Schatten; in der groben Stadionkarte entstünden nur Sägezähne. */ cast = true;
  constructor(public e: Engine, public T: Terrain, private cd: THREE.Texture, private cn: THREE.Texture) { }
  /** Lokales System: x rechts, y oben, s = Sprungrichtung, gedreht um die Hochachse. */
  at(x: number, y: number, s: number, ry: number, f: () => void) { const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, -s), t = this.stack[this.stack.length - 1]; this.stack.push(t ? t.clone().multiply(m) : m); f(); this.stack.pop(); }
  thin(f: () => void) { const c = this.cast; this.cast = false; f(); this.cast = c; }
  add(m: Mat, g: THREE.BufferGeometry) {
    const h = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k);
    const t = this.stack[this.stack.length - 1]; if (t) h.applyMatrix4(t); const k = m + (this.cast ? '' : '-'); (this.parts.get(k) ?? this.parts.set(k, []).get(k)!).push(h);
  }
  /** Quader; ab 1,2 m Kantenlänge mit gebrochenen Kanten. rx kippt um die Querachse. */
  box(m: Mat, w: number, h: number, d: number, x: number, y: number, s: number, rx = 0, ry = 0) {
    const min = Math.min(w, h, d), b = this.cast && min > .28 ? Math.min(.05, min * .12) : 0; let g: THREE.BufferGeometry;
    if (!b) { g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) { const X = Math.abs(n.getX(i)) > .5, Y = Math.abs(n.getY(i)) > .5; uv.setXY(i, uv.getX(i) * (X ? d : w) / 6, uv.getY(i) * (Y ? d : h) / 6); } }
    else {
      const H = [w / 2, h / 2, d / 2], P: number[] = [], U: number[] = [], p = (a: number, q: number[]) => q.map((k, i) => k * (H[i] - (i === a ? 0 : b)));
      const face = (v: number[][]) => {
        const A = new V3(...v[0]), n = new V3(...v[1]).sub(A).cross(new V3(...v[2]).sub(A)), c = v.reduce((t, k) => t.add(new V3(...k)), new V3()); if (n.dot(c) < 0) v.reverse();
        const X = Math.abs(n.x), Y = Math.abs(n.y), Z = Math.abs(n.z), uv = (k: number[]) => X >= Y && X >= Z ? [k[2] + H[2], k[1] + H[1]] : Y >= Z ? [k[0] + H[0], k[2] + H[2]] : [k[0] + H[0], k[1] + H[1]];
        for (const t of v.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) { P.push(...v[t]); const q = uv(v[t]); U.push(q[0] / 6, q[1] / 6); }
      }; const S = [-1, 1], put = (o: [number, number][]) => { const q = [0, 0, 0]; o.forEach(([i, k]) => { q[i] = k; }); return q; };
      for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (const k of S) { face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => p(a, put([[a, k], [u, i], [v, j]])))); for (const l of S) face([p(u, put([[u, k], [v, l], [a, -1]])), p(v, put([[u, k], [v, l], [a, -1]])), p(v, put([[u, k], [v, l], [a, 1]])), p(u, put([[u, k], [v, l], [a, 1]]))]); } }
      for (const i of S) for (const j of S) for (const k of S) face([0, 1, 2].map(a => p(a, [i, j, k])));
      g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals();
    }
    if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, -s); this.add(m, g);
  }
  /** Stab mit Rechteck- oder Rundquerschnitt (r > 0) zwischen zwei Punkten (x, y, s). */
  beam(m: Mat, a: number[], b: number[], w: number, h = w, r = 0) {
    const A = new V3(a[0], a[1], -a[2]), B = new V3(b[0], b[1], -b[2]), d = B.clone().sub(A), l = d.length(); if (l < .01) return; let g: THREE.BufferGeometry;
    if (r) { g = new THREE.CylinderGeometry(w / 2, h / 2, l, r, 1, true); g.rotateX(Math.PI / 2); } else { g = new THREE.BoxGeometry(w, h, l); } const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * (r ? w * 3 : l) / 6, u.getY(i) * (r ? l : h) / 6);
    const M = new THREE.Matrix4(), z = d.normalize(), up = Math.abs(z.y) > .99 ? new V3(1, 0, 0) : new V3(0, 1, 0), X = up.clone().cross(z).normalize(); M.makeBasis(X, z.clone().cross(X), z).setPosition(A.add(B).multiplyScalar(.5)); g.applyMatrix4(M); this.add(m, g);
  }
  /** Ringe aus [x, y, s] verbinden. smooth: runde Form, sonst harte Kanten entlang und weicher Verlauf quer. uv: eigene Koordinaten. */
  loft(m: Mat, R: number[][][], o: { close?: boolean; smooth?: boolean; uv?: (i: number, j: number) => [number, number]; caps?: boolean } = {}) {
    const Q = R.map(r => o.close ? [...r, r[0]] : r), c = Q[0].length, n = Q.length, U: [number, number][][] = []; let v = 0;
    const D = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    Q.forEach((r, i) => { if (i) v += D(r[0], Q[i - 1][0]); let u = 0; U.push(r.map((p, j) => { if (j) u += D(p, r[j - 1]); return o.uv ? o.uv(i, j) : [u / 6, v / 6]; })); });
    // Geschlossene Körper zeigen immer nach außen, egal in welcher Richtung der Umriss notiert ist
    let flip = false; if (o.close) { let k = 0; const r = R[0], q = R[1], mid = [0, 1, 2].map(a => r.reduce((t, p) => t + p[a], 0) / r.length), V = (a: number[], b: number[]) => new V3(a[0] - b[0], a[1] - b[1], -(a[2] - b[2])); for (let j = 0; j < c - 1; j++) k += V(Q[0][j + 1], Q[0][j]).cross(V(q[j], r[j])).dot(V(Q[0][j], mid).add(V(Q[0][j + 1], mid))); flip = k < 0; }
    const mk = (j0: number, j1: number) => { const P: number[] = [], T: number[] = [], I: number[] = [], w = j1 - j0 + 1; for (let i = 0; i < n; i++) for (let j = j0; j <= j1; j++) { const p = Q[i][j]; P.push(p[0], p[1], -p[2]); T.push(...U[i][j]); } for (let i = 0; i < n - 1; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; if (flip) I.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); else I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); g.computeVertexNormals();
      if (o.smooth && o.close) { const N = g.attributes.normal; for (let i = 0; i < n; i++) { const a = i * w, b = a + w - 1, q = new V3().fromBufferAttribute(N, a).add(new V3().fromBufferAttribute(N, b)).normalize(); N.setXYZ(a, q.x, q.y, q.z); N.setXYZ(b, q.x, q.y, q.z); } } this.add(m, g); };
    if (o.smooth) mk(0, c - 1); else for (let j = 0; j < c - 1; j++) mk(j, j + 1);
    if (o.caps) for (const i of [0, n - 1]) { const r = R[i], q = r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length, a[2] + p[2] / r.length], [0, 0, 0]), P: number[] = [], T: number[] = []; for (let j = 0; j < r.length; j++) { const a = r[j], b = r[(j + 1) % r.length]; for (const p of (i > 0) !== flip ? [q, a, b] : [q, b, a]) { P.push(p[0], p[1], -p[2]); T.push((p[0] + p[2]) / 6, p[1] / 6); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.computeVertexNormals(); this.add(m, g); }
  }
  /** Querschnitt entlang der Anlaufspur ziehen: pts = [x, Abstand senkrecht zur Bahn]. */
  sweep(m: Mat, d0: number, d1: number, f: (d: number, t: number) => [number, number][], step = 1.5, close = true, uv?: (d: number, j: number) => [number, number]) {
    const n = Math.max(1, Math.ceil((d1 - d0) / step)), D = [...Array(n + 1)].map((_, i) => d0 + (d1 - d0) * i / n);
    this.loft(m, D.map((d, i) => { const p = inrunAt(d); return f(d, i / n).map(([x, o]) => [x, p.y + o * Math.cos(p.a), p.s + o * Math.sin(p.a)]); }), { close, uv: uv && ((i, j) => uv(D[i], j)) });
  }
  /** Seitenumriss (s, y) über die Breite x0..x1 ausziehen. */
  slab(m: Mat, pts: [number, number][], x0: number, x1: number, holes: [number, number][][] = []) { this.shape(m, pts, x1 - x0, g => g.rotateY(Math.PI / 2).translate(x0, 0, 0), holes); }
  /** Umriss (x, y) in Fahrtrichtung s0..s1 ausziehen, z.B. Bögen; holes = Aussparungen. */
  arch(m: Mat, pts: [number, number][], s0: number, s1: number, holes: [number, number][][] = []) { this.shape(m, pts, s1 - s0, g => g.translate(0, 0, -s1), holes); }
  private shape(m: Mat, pts: [number, number][], depth: number, f: (g: THREE.BufferGeometry) => void, holes: [number, number][][] = []) {
    const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); sh.holes.push(...holes.map(h => new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))))); const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false }), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) / 6, u.getY(i) / 6); f(g); this.add(m, g);
  }
  /** Weiche Schneelage mit Überhang; ry wie bei box. slope = Dachneigung in Fahrtrichtung. */
  cap(w: number, d: number, x: number, y: number, s: number, h = .28, ry = 0, slope = 0) {
    w += .16; d += .16; const nx = Math.min(14, Math.max(4, Math.round(w / 1.3))), nz = Math.min(14, Math.max(4, Math.round(d / 1.3))), P: number[] = [], I: number[] = [], U: number[] = [];
    const E = (i: number, n: number) => { const k = i / n * 2 - 1; return i === 0 || i === n ? k : k * (1 - .1 / Math.max(1, n * .4)); }; const sl = Math.tan(slope);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = E(i, nx), v = E(j, nz), edge = i === 0 || j === 0 || i === nx || j === nz, near = i === 1 || j === 1 || i === nx - 1 || j === nz - 1; P.push(u * w / 2, (edge ? -.04 : h * (near ? .8 : .95 + .22 * Math.sin(i * 1.9 + x) * Math.sin(j * 2.3 + s))) + v * d / 2 * sl, v * d / 2); U.push(u, v); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); if (ry) g.rotateY(ry); g.translate(x, y, -s); this.add('snow', g);
  }
  /** Geländer entlang einer Punktfolge (x, y, s): Pfosten, Holme, Schnee auf dem Handlauf. */
  rail(p: number[][], o: { h?: number; gap?: number; bars?: number; mat?: Mat; snow?: boolean } = {}) {
    const { h = 1.1, gap = 2, bars = 3, mat = 'steel', snow = true } = o; this.thin(() => { for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(l / gap)), up = (q: number[], k: number) => [q[0], q[1] + k, q[2]];
      for (let k = 1; k <= bars; k++) this.beam(mat, up(a, h * k / bars), up(b, h * k / bars), k === bars ? .06 : .03, k === bars ? .06 : .03); if (snow) this.beam('snow', up(a, h + .045), up(b, h + .045), .075, .05);
      for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n, q = [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * t); this.beam(mat, up(q, -.1), up(q, h), .05); } } });
  }
  /** Fachwerkträger (Gurte und Diagonalen) zwischen zwei Punkten, h = Höhe. */
  truss(m: Mat, a: number[], b: number[], h: number, n: number, w = .14) { const L = (t: number, k: number) => [0, 1, 2].map(j => a[j] + (b[j] - a[j]) * t + (j === 1 ? k : 0)); this.beam(m, L(0, 0), L(1, 0), w); this.beam(m, L(0, h), L(1, h), w); for (let i = 0; i < n; i++) this.beam(m, L(i / n, i % 2 ? h : 0), L((i + 1) / n, i % 2 ? 0 : h), w * .7); }
  /** Bild (Schrift, Tafeln) auf einem Rechteck; ry = 0 schaut zum Betrachter im Tal (+s). */
  picture(t: THREE.Texture, w: number, h: number, x: number, y: number, s: number, ry = 0, o: THREE.MeshStandardMaterialParameters = {}) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .6, side: THREE.DoubleSide, ...o })); m.position.set(x, y, -s); m.rotation.y = ry + Math.PI; const k = this.stack[this.stack.length - 1]; if (k) { m.updateMatrix(); m.applyMatrix4(k); } m.receiveShadow = true; this.e.world.add(m); return m; }
  flush() {
    let first = true; const M = new Map<Mat, THREE.Material>(); for (const [k, l] of this.parts) { const n = k.replace('-', '') as Mat; if (!M.has(n)) M.set(n, material(n, this.cd, this.cn)); const m = new THREE.Mesh(mergeGeometries(l), M.get(n)!); m.name = k; m.castShadow = !k.endsWith('-'); m.receiveShadow = true; if (first) { first = false; m.frustumCulled = false; m.onBeforeRender = () => { const v = this.e.sun.intensity < 2 ? 1 : 0; glow.value += (v - glow.value) * .2; }; } this.e.world.add(m); } this.parts.clear();
  }
}
export function sign(draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, repeat = false) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')!, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = THREE.RepeatWrapping; return t; }
export const FONT = '"Barlow Condensed", Arial Narrow, sans-serif';
