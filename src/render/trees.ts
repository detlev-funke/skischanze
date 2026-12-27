/**
 * Fichten in drei Detailstufen: ganze Astgeometrie (LOD0), sparsame Geometrie (LOD1) und Bildtafeln, die beim Laden aus LOD0 gebacken werden.
 * Alle Stufen teilen Texturen, Beleuchtung und Entfernungsmaß; der Wechsel läuft pixelweise gerastert (Dither), damit nichts umspringt.
 */
import * as THREE from 'three';
import { rng } from '../wind';
import { shared, type Engine } from './engine';

/** Bauplan einer Fichte in Metern. base = Kronenansatz (Anteil der Höhe), n = Äste je Quirl. */
interface Plan { H: number; R: number; base: number; gap: number; n: number; seed: number }
export const PLANS: Plan[] = [
  { H: 21, R: 3.3, base: .06, gap: .47, n: 7, seed: 3 },   // kräftige Randfichte
  { H: 23, R: 2.45, base: .10, gap: .45, n: 6, seed: 11 },  // schmale Gebirgsfichte
  { H: 12, R: 2.25, base: .02, gap: .36, n: 7, seed: 23 },   // junger Baum, grün bis zum Boden
  { H: 24, R: 2.95, base: .32, gap: .47, n: 6, seed: 31 },  // Bestandsfichte mit kahlem Stammfuß
];
/** Baumgruppen für die Ferne: [Bauplan, x, z, Maßstab]. */
export const CLUMP_H = 26, CLUMP_W = 10;
export const CLUMPS: [number, number, number, number][][] = [
  [[1, -5.2, 1, .92], [3, -1.6, -3, .88], [0, 2.1, 2.6, .86], [1, 5.6, -1.2, .96], [2, -2.8, 5, .95], [3, 1.2, -6, .9]],
  [[3, -4.6, -2, .95], [0, -.6, 3.4, .78], [1, 3.4, -3, .82], [3, 6.1, 2, .86], [2, -6.4, 4, 1.1], [1, .4, -5, .95]],
  [[0, -5.8, 0, .72], [1, -2.4, 3, .97], [3, 1.4, -2.4, .98], [2, 4.4, 4, 1.2], [1, 6.2, -3, .8]],
  [[2, -6, 2, 1.25], [0, -3, -3, .92], [1, .8, 1.5, .88], [0, 4.6, -1, .83], [2, 2.6, 5.5, .9], [3, -.6, -6, .92]],
];

// ---- Geometrie ----
/** Zelle im Astatlas, einige Pixel nach innen gerückt, damit in fernen Mipstufen nichts vom Nachbarn durchscheint. */
const CELL = (i: number) => ({ u: (i % 2) * .5, v: 1 - (Math.floor(i / 2) + 1) * 341 / 1024 + .006, w: .4975, h: 341 / 1024 - .012 });
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function spruce(P: Plan, lod: 0 | 1): THREE.BufferGeometry {
  const r = rng(P.seed), pos: number[] = [], nor: number[] = [], tan: number[] = [], uv: number[] = [], aux: number[] = [], ix: number[] = []; let nv = 0;
  // aux: x = Verschattung im Kroneninneren, y = Art (1 Astoberseite, 0 hängende Zweige, 2 Stamm), z = Schwanken
  const vert = (x: number, y: number, z: number, n: THREE.Vector3, t: THREE.Vector3, u: number, v: number, ao: number, kind: number) => { pos.push(x, y, z); nor.push(n.x, n.y, n.z); tan.push(t.x, t.y, t.z); uv.push(u, v); aux.push(ao, kind, Math.max(0, y / P.H) ** 2 * .9 + Math.hypot(x, z) * .05); return nv++; };
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), up = V(0, 1, 0), crown = P.H * (1 - P.base), y0 = P.H * P.base, seg = lod ? 1 : 2;
  const env = (q: number) => P.R * Math.min(1, .62 + q * 3.2) * (1 - q) ** .88 + .16;
  const limb = (y: number, az: number, len: number, q: number, wide: number) => {
    const top = CELL(Math.floor(r() * 3)), cur = CELL(3 + Math.floor(r() * 2)), rad = V(Math.sin(az), 0, Math.cos(az)), sd = V(rad.z, 0, -rad.x), flip = r() < .5, lean = (r() - .5) * .5, e = lerp(-20, 34, q ** 1.5) + (r() - .5) * 13;
    const hw = len * .19 * wide, ch = len * .32 * (lod ? 1.4 : 1), A: number[][] = [], C: number[][] = []; let px = .05, py = y;
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, pitch = (e + 13 - 27 * t + (t > .7 && q < .7 ? 9 : 0)) * Math.PI / 180, d = V(rad.x * Math.cos(pitch), Math.sin(pitch), rad.z * Math.cos(pitch));
      const ao = lerp(.46, 1, Math.min(1, t * 1.15 + .02)) * lerp(.72, 1, q), nU = rad.clone().multiplyScalar(.35 + .5 * t).addScaledVector(up, .85).normalize(), x = rad.x * px, z = rad.z * px, fold = hw * .42;
      const e1 = nU.clone().addScaledVector(sd, .5).normalize(), e2 = nU.clone().addScaledVector(sd, -.5).normalize(), u = top.u + t * top.w, va = flip ? top.v + top.h : top.v, vb = flip ? top.v : top.v + top.h;
      A.push([vert(x + sd.x * hw, py - fold, z + sd.z * hw, e1, d, u, va, ao * .92, 1), vert(x, py, z, nU, d, u, top.v + top.h / 2, ao, 1), vert(x - sd.x * hw, py - fold, z - sd.z * hw, e2, d, u, vb, ao * .92, 1)]);
      const nC = rad.clone().multiplyScalar(.55 + .5 * t).addScaledVector(up, .3).normalize(), cu = cur.u + t * cur.w, lx = sd.x * lean * ch, lz = sd.z * lean * ch;
      C.push([vert(x, py + ch * .14, z, nC, d, cu, cur.v + cur.h, ao * .9, 0), vert(x + lx, py - ch * .86, z + lz, nC, d, cu, cur.v, ao * .62, 0)]);
      px += Math.cos(pitch) * len / seg; py += Math.sin(pitch) * len / seg;
    }
    for (let i = 0; i < seg; i++) { const a = A[i], b = A[i + 1], c = C[i], d = C[i + 1]; ix.push(a[0], a[1], b[0], b[0], a[1], b[1], a[1], a[2], b[1], b[1], a[2], b[2], c[0], c[1], d[0], d[0], c[1], d[1]); }
  };
  const gap = P.gap * (lod ? 2 : 1), n = P.n - (lod ? 2 : 0); let y = y0, az = r() * 6;
  while (y < P.H - 1.3) { const q = (y - y0) / crown, c = q > .8 ? Math.max(4, n - 1) : n; az += 2.4; for (let k = 0; k < c; k++) limb(y + (r() - .5) * gap * .9, az + (k + (r() - .5) * .55) / c * Math.PI * 2, env(q) * (.80 + r() * .34) * 1.04, q, lod ? 1.7 : q > .7 ? 1.35 : 1.15); y += gap * lerp(1, .62, q) * (.9 + r() * .2); }
  // Wipfel: gekreuzte Tafeln
  { const c = CELL(5), h = 2.0, w = .4, b = P.H - h, m = lod ? 2 : 3; for (let k = 0; k < m; k++) { const a = az + k * Math.PI / m, d = V(Math.sin(a), 0, Math.cos(a)), o = d.clone().multiplyScalar(.7).addScaledVector(up, .5).normalize(), o2 = d.clone().multiplyScalar(-.7).addScaledVector(up, .5).normalize();
    const q = [vert(d.x * w, b, d.z * w, o, up, c.u, c.v + c.h, .9, .4), vert(-d.x * w, b, -d.z * w, o2, up, c.u, c.v, .9, .4), vert(d.x * w, P.H + .05, d.z * w, o, up, c.u + c.w * .485, c.v + c.h, .8, .4), vert(-d.x * w, P.H + .05, -d.z * w, o2, up, c.u + c.w * .485, c.v, .8, .4)]; ix.push(q[0], q[1], q[2], q[1], q[3], q[2]); } }
  // Stamm, unten leicht ausgestellt
  { const c = CELL(5), m = lod ? 4 : 7, hs = lod ? [-1.5, P.H * .55] : [-1.5, .5, P.H * .3, P.H * .93], rr = (h: number) => P.H * .0105 * (1 - h / P.H * .92) + (h < .3 ? .07 : 0), R: number[][] = [];
    for (const h of hs) { const l: number[] = []; for (let i = 0; i <= m; i++) { const a = i / m * Math.PI * 2, d = V(Math.sin(a), 0, Math.cos(a)); l.push(vert(d.x * rr(h), h, d.z * rr(h), d, up, c.u + c.w * (.52 + .46 * i / m), (h + 2) / 2.4, h < y0 + 1 ? .85 : .42, 2)); } R.push(l); }
    for (let j = 0; j < R.length - 1; j++) for (let i = 0; i < m; i++) ix.push(R[j][i], R[j][i + 1], R[j + 1][i], R[j][i + 1], R[j + 1][i + 1], R[j + 1][i]); }
  const g = new THREE.BufferGeometry(), f = (k: string, a: number[], s: number) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)); f('position', pos, 3); f('normal', nor, 3); f('dir', tan, 3); f('uv', uv, 2); f('aux', aux, 3); g.setIndex(ix); return g;
}

// ---- Gemeinsame Oberfläche: Nadeln, Schnee, Verschattung ----
const LEAF = `
uniform sampler2D tm, tn; uniform float uWet, uFresh; varying vec2 vT; varying vec3 vN3, vD3, vAux; varying float vSn;
float ign(){ return fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); }
// Liefert Farbe und Deckung, dazu die Normale im Raum der Eingangsvektoren.
vec4 leaf( out vec3 N ){
  float trunk = step( 1.5, vAux.y ); vec2 uv = vT; if ( trunk > .5 ) uv.y = .006 + .32 * abs( fract( vT.y * .5 ) * 2. - 1. ); vec2 gx = dFdx( uv ) * SHARP, gy = dFdy( uv ) * SHARP; // Rinde kachelt gespiegelt, damit die Ableitungen stetig bleiben
  vec4 t = texture2D( tm, uv, BIAS ), h = texture2D( tn, uv, BIAS ); float lod = max( 0., log2( max( length( gx ), length( gy ) ) * 1800. ) ), a = t.a * ( 1. + min( lod, 5. ) * .16 );
  float face = gl_FrontFacing || trunk > .5 ? 1. : 0., top = vAux.y > .5 && trunk < .5 ? 1. : 0., under = top * ( 1. - face );
  float th = .54 + ( vAux.y < .5 ? .05 + vAux.y * .2 : 0. ) - uFresh * .10 + uWet * .13 - vSn, wd = .05 + .05 * min( lod, 4. ), sn = smoothstep( th - wd, th + wd, h.b ) * ( 1. - under * .72 );
  vec3 c = t.rgb * mix( vec3( 1.30, 1.55, 1.25 ), vec3( .8 ), trunk ) * ( 1. - uWet * .3 ), sc = vec3( .80, .845, .90 );
  c *= mix( 1., .55, under ); c = mix( c * vAux.x, sc * mix( vAux.x, 1., .35 ) * mix( 1., .5, under ), sn );
  vec2 q = h.rg * 2. - 1.; vec3 n = normalize( vN3 ), d = normalize( vD3 ), b = normalize( cross( n, d ) ); n = mix( n, normalize( n - vec3( 0., 1.1, 0. ) ), under * .7 );
  N = normalize( n + ( d * q.x - b * q.y * ( face * 2. - 1. ) ) * mix( .75, .55, sn ) );
  return vec4( c, trunk > .5 ? 1. : a );
}`;
/** Verschattung im Bestand nach Höhe im Baum: Umgebungslicht und Sonne. */
const SELF = 'float crown( float h ){ return mix( .75, 1., smoothstep( 0., .75, h ) ); } float selfSun( float h ){ return mix( .24, 1., smoothstep( .1, .9, h ) ); }\n';
const surface = (tm: THREE.Texture, tn: THREE.Texture) => ({ tm: { value: tm }, tn: { value: tn }, uWet: shared.wet, uFresh: shared.fresh });
/** uCam: Kameraort der Auswahl, w = Grenze LOD1/Tafel. Fremde Kameras (Zusatzbild) sehen nur Tafeln. */
export interface LodUniforms { uCam: { value: THREE.Vector4 }; uD0: { value: number } }
export const DIST = 'float ld = distance( vec3( ipos.x, ipos.y + .5 * ihgt, ipos.z ), uCam.xyz ); float own = step( distance( cameraPosition, uCam.xyz ), 1. );';
/** Direktes Licht: nah mit echter Schattenkarte, fern mit mittlerer Verschattung des Bestands. */
export const forestLight = (near = true) => THREE.ShaderChunk.lights_fragment_begin.replace(/\? (getShadow\( directionalShadowMap\[ i \].*?vDirectionalShadowCoord\[ i \] \)) : 1\.0;/, near ? '? ( vNear > .01 ? mix( vSelf, $1 * ( vSelf * .8 + .42 ), vNear * .8 ) : vSelf ) : vSelf;' : '? vSelf : vSelf;');
/** Gegenlicht scheint durch die Nadeln. */
export const GLOW = 'float tr = pow( max( dot( -normalize( vViewPosition ), normalize( ( viewMatrix * vec4( uSun, 0. ) ).xyz ) ), 0. ), 6. ); outgoingLight *= 1. + tr * .7;\n#include <opaque_fragment>';

/** Material der Baumgeometrie. lod 0 oder 1 bestimmt, in welchem Entfernungsband gezeichnet wird. */
export function treeMaterial(e: Engine, tm: THREE.Texture, tn: THREE.Texture, lod: 0 | 1, U: LodUniforms) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaToCoverage: e.q.msaa > 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, surface(tm, tn), U, { uTime: shared.time, uWind: shared.wind, uSun: shared.sunDir });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
attribute vec4 ipos, ivar; attribute vec3 dir, aux; uniform vec4 uCam; uniform float uD0, uTime; uniform vec2 uWind; varying vec2 vT; varying vec3 vN3, vD3, vAux; varying float vSn, vTint, vNear, vSelf, vFar, vIn;
` + SELF)
      .replace('#include <beginnormal_vertex>', 'float ca = cos( ivar.x ), sa = sin( ivar.x ); mat3 rm = mat3( ca, 0., -sa, 0., 1., 0., sa, 0., ca ); vec3 objectNormal = rm * normal;')
      .replace('#include <begin_vertex>', `float ihgt = ivar.w; ${DIST} vec3 transformed = rm * ( position * vec3( ivar.z, ipos.w, ivar.z ) );
        float sw = sin( uTime * 1.1 + ipos.x * .13 + ipos.z * .09 ) + .35 * sin( uTime * 3.1 + ipos.x + position.x * 1.3 + position.y ); transformed.xz += uWind * sw * aux.z * .035; transformed += ipos.xyz;
        vT = uv; vN3 = objectNormal; vD3 = rm * dir; vAux = aux; vSn = ( fract( ivar.x * 7.31 ) - .5 ) * .07; float hr = position.y * ipos.w / ihgt; vTint = ivar.y * crown( hr ); vSelf = selfSun( hr ); vNear = 1. - smoothstep( uCam.w * .45, uCam.w * .85, ld );
        vFar = smoothstep( uCam.w * .82, uCam.w, ld ); vIn = smoothstep( uD0 * .8, uD0, ld ); if ( own < .5 || ${lod ? 'vIn <= 0. || vFar >= 1.' : 'vIn >= 1.'} ) transformed = vec3( 0., -1e6, 0. );`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n#define SHARP .7\n#define BIAS -.51\n#define A2C ${e.q.msaa > 0}\nvarying float vTint, vNear, vSelf, vFar, vIn; uniform vec3 uSun;` + LEAF)
      .replace('#include <map_fragment>', `float nz = ign(); if ( ${lod ? 'nz >= vIn || nz < vFar' : 'nz < vIn'} ) discard; float cut = .45 + .56 * smoothstep( 2.6, .7, length( vViewPosition ) ); // dicht vor der Kamera lichten sich die Nadeln
        vec3 lN; vec4 lc = leaf( lN ); diffuseColor.a = A2C ? clamp( ( lc.a - cut ) / max( fwidth( lc.a ), .001 ) + .5, 0., 1. ) : step( cut, lc.a ); if ( diffuseColor.a < .02 || cut > 1. ) discard; diffuseColor.rgb = lc.rgb * vTint * 1.3;`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( lN, 0. ) ).xyz );').replace('#include <lights_fragment_begin>', forestLight()).replace('#include <opaque_fragment>', GLOW);
  }; m.customProgramCacheKey = () => 'tree' + lod; return m;
}

// ---- Bildtafeln ----
export const VIEWS = 2, ELEV = [0, 28, 60], COLS = 12;
/** Lage einer Ansicht im Atlas: i = Bauplan * VIEWS + Ansicht, Gruppen ab 8. */
export const TILE = 'vec4 tile( float i, float e ){ float g = step( 7.5, i ), k = i - g * 8., r = floor( k / 4. + .01 ); return vec4( ( ( k - r * 4. ) * 3. + e ) / 12., ( g > .5 ? 4. + r : r * 2. ) / 6., 1. / 12., ( 2. - g ) / 6. ); }';
export interface Atlas { col: THREE.WebGLRenderTarget; nor: THREE.WebGLRenderTarget; bake(): void; key: string }
let atlas: Atlas | null = null, stale = 0;
export const halfW = (v: number) => PLANS[v].R * 1.32 + .1;
export const snowKey = () => `${shared.wet.value.toFixed(1)}|${shared.fresh.value.toFixed(1)}|${stale}`;
/** Tafeln aus der Astgeometrie rendern; wird bei anderer Schneelage wiederholt. Bleibt für alle Schanzen bestehen. */
export function bakeAtlas(e: Engine, tm: THREE.Texture, tn: THREE.Texture): Atlas {
  if (atlas) return atlas;
  const W = e.quality === 'low' ? 1020 : 2040, H = W / 2040 * 1536, o = { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.NoColorSpace } as const;
  const col = new THREE.WebGLRenderTarget(W, H, o), nor = new THREE.WebGLRenderTarget(W, H, o); for (const t of [col, nor]) t.texture.anisotropy = 2;
  const mode = { value: 0 }, mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...surface(tm, tn), mode }, vertexShader: `attribute vec3 dir, aux; attribute float hgt; varying vec2 vT; varying vec3 vN3, vD3, vAux; varying float vSn, vHt, vHr;
      vec3 nr( vec3 n ){ mat3 m = transpose( mat3( modelMatrix ) ); return vec3( dot( m[0], n ) / length( m[0] ), dot( m[1], n ) / length( m[1] ), dot( m[2], n ) / length( m[2] ) ); }
      void main(){ vT = uv; vN3 = nr( normal ); vD3 = nr( dir ); vAux = aux; vSn = 0.; vHt = position.y; vHr = position.y / hgt; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }`,
    fragmentShader: '#define SHARP .3\n#define BIAS -1.74\n' + SELF + LEAF + 'uniform float mode; varying float vHt, vHr; void main(){ if ( vHt < .4 ) discard; vec3 N; vec4 c = leaf( N ); float a = clamp( ( c.a - .45 ) / max( fwidth( c.a ), .001 ) + .5, 0., 1. ); if ( a < .02 ) discard; gl_FragColor = vec4( ( mode < .5 ? sqrt( clamp( c.rgb * crown( vHr ), 0., 1. ) ) : vec3( N.xy * .5 + .5, selfSun( vHr ) ) ) * a, a ); }' });
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(0, COLS, 6, 0, -200, 200), geo = PLANS.map(p => { const g = spruce(p, 0); g.setAttribute('hgt', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(p.H), 1)); return g; }), M = () => new THREE.Matrix4();
  const place = (v: number, i: number, el: number, k: number, x: number, z: number, s: number, HH: number, WW: number) => {
    const g = i > 7 ? 1 : 0, j = i - g * 8, r = Math.floor(j / 4), cx = (j % 4) * 3 + el + .5, th = 2 - g, cy = (g ? 4 + r : r * 2) + th / 2, m = new THREE.Mesh(geo[v], mat); m.matrixAutoUpdate = false; m.frustumCulled = false;
    m.matrix.makeTranslation(cx, cy, 0).multiply(M().makeScale(.5 / WW, th / (HH * 1.06), 1)).multiply(M().makeRotationX(ELEV[el] * Math.PI / 180)).multiply(M().makeRotationY(k * 1.9)).multiply(M().makeTranslation(x, -HH / 2, z)).multiply(M().makeScale(s, s, s)); sc.add(m);
  };
  for (let k = 0; k < VIEWS; k++) for (let el = 0; el < 3; el++) { PLANS.forEach((p, v) => place(v, v * VIEWS + k, el, k, 0, 0, 1, p.H, halfW(v))); CLUMPS.forEach((c, v) => c.forEach(([b, x, z, s]) => place(b, 8 + v * VIEWS + k, el, k, x, z, s, CLUMP_H, CLUMP_W))); }
  const bake = () => {
    const R = e.renderer, old = R.getRenderTarget(), cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(), tone = R.toneMapping, sh = R.shadowMap.autoUpdate; R.toneMapping = THREE.NoToneMapping; R.shadowMap.autoUpdate = false; R.setClearColor(0, 0);
    [col, nor].forEach((t, i) => { mode.value = i; R.setRenderTarget(t); R.clear(); R.render(sc, cam); }); R.setRenderTarget(old); R.setClearColor(cc, ca); R.toneMapping = tone; R.shadowMap.autoUpdate = sh; atlas!.key = snowKey();
  };
  e.canvas.addEventListener('webglcontextrestored', () => { stale++; }); atlas = { col, nor, bake, key: '' }; bake(); return atlas;
}
