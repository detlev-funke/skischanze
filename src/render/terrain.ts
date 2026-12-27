import * as THREE from 'three';
import { FALL_LINE, H, HS, K, OUTRUN_END, PROFILE_END, banks, distAt, groundY, halfWidth, inrunAt, inrunAtS, mapW, slopeAt } from '../hill';
import { woodAt } from './nature';
import { ASSET, shared, type Engine } from './engine';

interface HMap { n: number; half: number; cs: number; h: Float32Array; f: Uint8Array }
async function loadMap(file: string, half: number, cs: number, zero: number): Promise<HMap> {
  const im = new Image(); im.src = ASSET(file); await im.decode();
  const c = document.createElement('canvas'); c.width = c.height = im.width; const g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!; g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, im.width, im.width).data, n = im.width, h = new Float32Array(n * n), f = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) { h[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 16 - zero; f[i] = d[i * 4 + 2]; }
  return { n, half, cs, h, f };
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function samp(m: HMap, a: ArrayLike<number>, x: number, s: number) {
  const k = (m.n - 1) / (2 * m.half), u = Math.min(m.n - 1.001, Math.max(0, (x + m.half) * k)), v = Math.min(m.n - 1.001, Math.max(0, (s - m.cs + m.half) * k));
  const i = Math.floor(u), j = Math.floor(v), n = m.n; return lerp(lerp(a[j * n + i], a[j * n + i + 1], u - i), lerp(a[(j + 1) * n + i], a[(j + 1) * n + i + 1], u - i), v - j);
}

export const bankHeight = (e: number) => 1.1 + e * .44;

export class Terrain {
  private banks = banks(); private ground = H.style === 'hang' || H.style === 'fluegel';
  constructor(public near: HMap, public far: HMap, public town: Int16Array) { }
  /** Geländehöhe auch außerhalb des Nahbereichs. */
  wide(x: number, s: number) { return Math.max(Math.abs(x), Math.abs(s - 150)) < 1150 ? this.height(x, s) : samp(this.far, this.far.h, x, s) - 2; }
  natural(x: number, s: number) { return samp(this.near, this.near.h, x, s); }
  forest(x: number, s: number) { return samp(this.near, this.near.f, x, s) / 255; }
  /** Waldanteil auch außerhalb des Nahbereichs. */
  wood(x: number, s: number) { return Math.max(Math.abs(x), Math.abs(s - 150)) < 1190 ? this.forest(x, s) : samp(this.far, this.far.f, x, s) / 255; }
  /** Geländehöhe inklusive eingebauter Schanze. */
  height(x: number, s: number): number {
    const nat = this.natural(x, s), ax = Math.abs(x);
    if (s < (this.ground ? -H.inrunLen * .84 - 40 : -34) || s > PROFILE_END + 60) return nat;
    const klopfer = H.style === 'kragarm';
    if (s < 0) { // unter der Anlaufspur bleiben
      if (klopfer) { const t = Math.min(-3.6, inrunAt(-s / .97).y - 3.6); return lerp(nat, Math.min(nat, t), 1 - smooth(5, 26, ax)); }
      // Die Aufschüttung des Vorbaus läuft nach hinten weich aus
      const e0 = Math.max(0, ax - halfWidth(0) - 1.2), f = lerp(groundY(0) - .3 + Math.min(e0, 6) * .12, nat, smooth(14, 48, e0)), back = smooth(0, -Math.min(42, Math.max(12, Math.abs(f - nat) * 1.5)), s), tr = inrunAtS(s).y;
      if (this.ground) { const lo = -H.inrunLen * .84, c = lerp(tr - 1.25, nat, smooth(6, 30, ax)); return lerp(lerp(Math.min(f, lerp(tr - 1.25, 99, smooth(4, 9, ax))), c, smooth(0, -16, s)), nat, smooth(lo, lo - 40, s)); }
      const c = lerp(f, nat, back); return lerp(c, Math.min(c, tr - 3.6), 1 - smooth(5, 26, ax));
    }
    const w = distAt(s), hw = halfWidth(w) + 1.2, base = groundY(s), side = x < 0 ? this.banks.left : this.banks.right;
    const inBank = smooth(side.s0 - 14, side.s0, s) * (1 - smooth(side.s1, side.s1 + 14, s));
    const e = ax - hw; if (e <= 0) return lerp(base - .3, nat, smooth(PROFILE_END - 40, PROFILE_END + 60, s));
    const bank = base + lerp(Math.min(e, 6) * .12, smooth(1, 3, e) * (bankHeight(Math.min(e, side.width)) - .15), inBank);
    const wide = lerp(14, side.width, inBank), out = smooth(wide, wide + 34, e), end = smooth(PROFILE_END - 40, PROFILE_END + 60, s);
    return lerp(bank, nat, Math.max(out, end));
  }
  /** Zertrampelter Schnee neben Hang, Rängen und Auslauf (0..1). */
  trodden(x: number, s: number) { if (s < -20 || s > PROFILE_END + 30) return 0; const e = Math.abs(x) - halfWidth(distAt(s)), side = x < 0 ? this.banks.left : this.banks.right, w = s > side.s0 - 10 && s < side.s1 + 10 ? side.width + 9 : 9; return (w > 9 ? 1 : .5) * smooth(-1, 1.5, e) * (1 - smooth(w * (w > 9 ? .85 : .6), w, e)) * smooth(-20, 0, s) * (1 - smooth(PROFILE_END - 10, PROFILE_END + 30, s)); }
  static async load() { const id = H.id, ref = id === 'klopfer', p = ref ? 'terrain' : `hills/${id}`, z = ref ? 400 : 1000; const [n, f, t] = await Promise.all([loadMap(p + '_near.png', 1200, 150, z), loadMap(p + '_far.png', 20000, 3000, z), ref ? new Int16Array(0) : fetch(ASSET(`hills/${id}_town.bin`)).then(r => r.arrayBuffer()).then(b => new Int16Array(b))]); return new Terrain(n, f, t); }
}

const NOISE = `
float h21(vec2 p){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vn(vec2 p){ vec2 i = floor( p ), f = fract( p ); f = f*f*(3.-2.*f); return mix( mix( h21(i), h21(i+vec2(1,0)), f.x ), mix( h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x ), f.y ); }
float fbm(vec2 p){ return vn(p)*.5 + vn(p*2.13+7.)*.25 + vn(p*4.31+3.)*.125 + vn(p*8.7)*.0625; }
`;
/** Schneeton, gleich auf Hang und Gelände, damit an den Rändern keine Kante steht. */
const SNOW = `
vec3 snowTone( vec2 p ){ return vec3( .865, .89, .925 ) * ( .95 + .05 * vn( p * .023 ) + .03 * vn( p * .11 + 5. ) ); }
// Trittspuren: je Rasterzelle eine längliche Mulde; xy = Neigung, z = Tiefe
vec3 steps( vec2 p ){ vec2 i = floor( p ), f = fract( p ); float r = h21( i ), a = r * 6.283; vec2 c = f - .5 - ( vec2( h21( i + 3. ), h21( i + 7. ) ) - .5 ) * .4; c = mat2( cos( a ), sin( a ), -sin( a ), cos( a ) ) * c; c *= vec2( 1.25, 2.6 ); float l = length( c ), k = smoothstep( .5, .28, l ) * step( .3, r ); return vec3( c / max( l, .05 ) * smoothstep( .5, .36, l ) * smoothstep( .16, .36, l ) * step( .3, r ), k ); }
`;
function gridGeo(xs: number[], ss: number[], h: (x: number, s: number) => number, attr: (x: number, s: number) => [number, number]) {
  const nx = xs.length, ns = ss.length, pos = new Float32Array(nx * ns * 3), a = new Float32Array(nx * ns * 2), idx = new Uint32Array((nx - 1) * (ns - 1) * 6);
  let k = 0, q = 0; for (const s of ss) for (const x of xs) { pos[k * 3] = x; pos[k * 3 + 1] = h(x, s); pos[k * 3 + 2] = -s; const v = attr(x, s); a[k * 2] = v[0]; a[k * 2 + 1] = v[1]; k++; }
  for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nx - 1; i++) { const p = j * nx + i; idx[q++] = p; idx[q++] = p + 1; idx[q++] = p + nx; idx[q++] = p + 1; idx[q++] = p + nx + 1; idx[q++] = p + nx; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aux', new THREE.BufferAttribute(a, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); return g;
}
/** Gitterlinien, innen fein, außen grob. */
function lines(c: number, fine: number, fineHalf: number, half: number, grow = 1.09, lo = -Infinity, hi = Infinity) {
  const r = [c]; let d = fine, p = 0; while (p < half) { p += d; if (p > fineHalf) d *= grow; const q = Math.min(p, half); r.push(c + q); r.unshift(c - q); } return r.filter(x => x >= lo && x <= hi);
}

/** blocked: wie in buildForest; dort bleibt der Boden hell. */
export async function buildTerrain(e: Engine, T: Terrain, blocked: (x: number, s: number) => boolean = () => false) {
  const an = Math.min(8, e.renderer.capabilities.getMaxAnisotropy()), [sn, dn] = await Promise.all(['snow_n.webp', 'drift_n.webp'].map(f => e.load(f, { repeat: true, an: 8 })));
  const common = (m: THREE.MeshStandardMaterial, key: string, colour: string, normal: string) => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { snowN: { value: sn }, driftN: { value: dn }, uWet: shared.wet, uFresh: shared.fresh, uSun: shared.sunDir, uLead: lead, uTime: shared.time });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aux; varying vec3 vW; varying vec2 vA; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vA = aux; vWN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec2 vA; varying vec3 vWN; uniform sampler2D snowN, driftN; uniform float uWet, uFresh, uTime; uniform vec3 uSun; uniform vec2 uLead; vec2 trk = vec2( 0. ); float prep = 0.;' + NOISE + SNOW)
        .replace('#include <map_fragment>', colour).replace('#include <normal_fragment_maps>', normal);
    }; const ck = key + H.id; m.customProgramCacheKey = () => ck; return m;
  };
  // Schneeglitzern: vereinzelte Kristalle, die nur nah sichtbar sind
  const SPARK = `{ float cd = length( vViewPosition ); if ( cd < 12. ){ vec2 g = vW.xz * 55.; vec2 id = floor( g ); float r = h21( id ); vec3 vd = normalize( vViewPosition ); float tw = fract( r * 91.7 + dot( vd, vec3( 13.1, 7.7, 9.3 ) ) * 1.7 ); vec2 cc = fract( g ) - .5; float s = step( .985, r ) * smoothstep( .3, .1, length( cc ) ) * smoothstep( .47, .5, tw ) * smoothstep( .53, .5, tw ) * smoothstep( 11., 2., cd ); diffuseColor.rgb += s * 2.8 * ( 1. - uWet ); } }`;
  // Zwei gegeneinander gedrehte Lagen verdecken die Wiederholung der Texturen
  const BUMP = (extra: string) => `{ float cd = length( vViewPosition ); vec2 p = vW.xz, pr = mat2( .809, .588, -.588, .809 ) * p; float wm = smoothstep( .3, .7, vn( p * .031 ) );
    vec2 fine = mix( texture2D( snowN, p * .38 ).xy, texture2D( snowN, pr * .29 + .5 ).xy, wm ) * 2. - 1.; vec2 big = ( texture2D( driftN, p * .021 ).xy + texture2D( driftN, pr * .0137 + .3 ).xy ) - 1., mid = mix( texture2D( driftN, p * .09 + .37 ).xy, texture2D( driftN, pr * .117 ).xy, wm ) * 2. - 1.;
    vec2 nn = fine * .8 * smoothstep( 70., 4., cd ) + big * AMP * mix( 1., .35, smoothstep( 150., 900., cd ) ) + mid * AMP * .6 * smoothstep( 260., 20., cd ); if ( cd < 14. ) nn += ( texture2D( snowN, pr * 1.63 ).xy * 2. - 1. ) * .42 * smoothstep( 14., 2., cd ); ${extra}
    vec3 wn = normalize( vWN ); vec3 tn = normalize( wn + vec3( nn.x, 0., -nn.y ) ); normal = normalize( ( viewMatrix * vec4( tn, 0. ) ).xyz ); }`;
  const lead = { value: new THREE.Vector2(0, 0) };

  // --- Nahbereich
  const near = common(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .82 }), 'near', `
    { float f = vA.x, d = length( vViewPosition ), n = fbm( vW.xz * .055 ), n2 = vn( vW.xz * 1.9 ), wood = smoothstep( .34, .62, f + ( n - .47 ) * .5 ); vec3 snow = snowTone( vW.xz ) - uWet * .07;
      // unter Bäumen: Schatten der Kronen, Nadelstreu, schneefreie Flecken
      vec3 floorC = mix( vec3( .20, .17, .13 ), vec3( .09, .10, .07 ), n2 ); float bare = wood * smoothstep( .40, .62, n + n2 * .20 ) * .30 * smoothstep( 420., 60., d ); vec3 c = mix( snow * mix( 1., .60, wood ), floorC, bare );
      c = mix( c, mix( vec3( .030, .045, .036 ), vec3( .13, .165, .165 ), smoothstep( .35, .8, vn( vW.xz * .21 ) * .6 + n * .7 ) ), smoothstep( 90., 480., d ) * wood );
      // Fels: geschichtet, mit Schnee auf den Bändern
      float ny = normalize( vWN ).y, st = fbm( vec2( ( vW.x - vW.z ) * .05 + n * 2., vW.y * .32 ) ), rk = smoothstep( .27, .40, 1. - ny + ( n - .47 ) * .30 + ( st - .47 ) * .26 ) * ( 1. - wood * .55 ); vec3 rock = mix( vec3( .105, .10, .10 ), vec3( .30, .285, .265 ), st * .7 + vn( vW.xz * .7 + vW.y ) * .4 ); c = mix( c, rock, rk * .92 );
      c *= mix( vec3( 1. ), vec3( .40, .41, .44 ), smoothstep( .52, .85, vA.y ) ); // zertreten und verschattet zwischen den Zuschauern
      if ( vA.y > .01 && d < 60. ){ vec3 a = steps( vW.xz * 1.55 ), b = steps( vW.zx * 1.9 + 11.3 ); float k = min( 1., vA.y * 2. ) * smoothstep( 60., 14., d ) * ( 1. - uFresh * .7 ); trk = ( a.xy + b.yx ) * k * .5; c *= 1. - ( a.z + b.z ) * k * .05; }
      trk += ( vec2( vn( vW.xz * .9 ), vn( vW.zx * .9 + 4. ) ) - .5 ) * rk * 1.6 * smoothstep( 420., 60., d ); diffuseColor.rgb = c; } ${SPARK}`, BUMP('nn += trk;').replaceAll('AMP', '.62'));
  near.normalScale.set(1, 1);
  const xs = lines(0, 2.2, 70, 1190), ss = lines(150, 2.6, 225, 1190, 1.085);
  const gm = new THREE.Mesh(gridGeo(xs, ss, (x, s) => T.height(x, s), (x, s) => [woodAt(T, x, s, blocked), T.trodden(x, s)]), near); gm.receiveShadow = true; e.world.add(gm);

  // --- Fernbereich mit echter Bergkulisse; Normalen aus der vollen Höhenkarte
  const fm = T.far, N = fm.n, px = 2 * fm.half / (N - 1), nd = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const g = (a: number, b: number) => fm.h[Math.min(N - 1, Math.max(0, b)) * N + Math.min(N - 1, Math.max(0, a))]; const dx = (g(i + 1, j) - g(i - 1, j)) / (2 * px), ds = (g(i, j + 1) - g(i, j - 1)) / (2 * px), l = 1 / Math.hypot(dx, 1, ds), k = (j * N + i) * 4;
    nd[k] = (-dx * l * .5 + .5) * 255; nd[k + 1] = l * 255; nd[k + 2] = (ds * l * .5 + .5) * 255; nd[k + 3] = fm.f[j * N + i];
  }
  const nt = new THREE.DataTexture(nd, N, N); nt.magFilter = THREE.LinearFilter; nt.minFilter = THREE.LinearMipmapLinearFilter; nt.generateMipmaps = true; nt.anisotropy = an; nt.needsUpdate = true;
  const far = new THREE.MeshStandardMaterial({ roughness: .95 });
  far.onBeforeCompile = s => {
    Object.assign(s.uniforms, { nt: { value: nt }, driftN: { value: dn } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform sampler2D nt, driftN;' + NOISE)
      .replace('#include <map_fragment>', `vec4 T = texture2D( nt, vec2( ( vW.x + 20000. ) / 40000., ( -vW.z - 3000. + 20000. ) / 40000. ) ); vec3 fN = normalize( vec3( T.x * 2. - 1., T.y, T.z * 2. - 1. ) );
        { vec2 p = vW.xz; float hf = smoothstep( 9000., 1800., length( vViewPosition ) ), n = fbm( p * .012 ), m = fbm( p * .055 ), alt = vW.y + ${H.alt.toFixed(1)}; float f = T.a * smoothstep( 1850., 1550., alt + n * 260. ); f = smoothstep( .28, .52, f + ( m - .45 ) * .7 );
          // feineres Relief als die Höhenkarte: Rinnen in Falllinie und Rauheit
          vec2 fall = normalize( fN.xz + 1e-4 ); float steep = 1. - fN.y, rin = vn( vec2( dot( p, vec2( -fall.y, fall.x ) ) * .021, dot( p, fall ) * .0045 ) + n * 1.5 ), st = fbm( vec2( ( p.x - p.y ) * .008 + n * 2., vW.y * .045 ) );
          vec3 snow = vec3( .87, .90, .945 ) * ( .93 + .09 * n ); vec3 rock = mix( vec3( .10, .098, .10 ), vec3( .29, .275, .26 ), st * .65 + m * .5 ); float rk = smoothstep( .20, .36, steep + ( m - .45 ) * .34 + ( rin - .5 ) * .20 + ( st - .47 ) * .16 );
          vec3 tree = mix( vec3( .022, .034, .028 ), vec3( .12, .155, .155 ), smoothstep( .35, .95, m * .45 + .325 + ( ( vn( p * .16 ) - .5 ) * .35 + ( vn( p * .31 ) - .5 ) * .3 ) * hf ) );
          diffuseColor.rgb = mix( mix( snow, rock, rk * .9 ), tree, f ); vec2 rel = vec2( vn( p * .05 ) - .5, vn( p.yx * .05 + 9. ) - .5 ) * ( .20 + rk * .75 + f * .55 ) * ( .25 + .75 * hf ) + vec2( -fall.y, fall.x ) * ( rin - .5 ) * steep * 1.1 + ( vec2( vn( p * .013 + 3. ), vn( p.yx * .013 + 7. ) ) - .5 ) * steep * .8; fN = normalize( fN + vec3( rel.x, 0., rel.y ) ); }`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( fN, 0. ) ).xyz );');
  }; const fk = 'far' + H.id; far.customProgramCacheKey = () => fk;
  const fx = lines(0, 45, 1300, 19900, 1.022), fs = lines(150, 45, 1300, 16800, 1.022);
  const fmesh = new THREE.Mesh(gridGeo(fx, fs, (x, s) => { const h = samp(fm, fm.h, x, s), ins = Math.max(Math.abs(x), Math.abs(s - 150)); return ins < 1130 ? h - 90 : h - 3 * (1 - smooth(1130, 1500, ins)); }, () => [0, 0]), far); fmesh.receiveShadow = false; fmesh.userData.own = [nt]; e.world.add(fmesh);

  // --- Aufsprunghang, präpariert, mit Weitenlinien
  const slope = common(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .62 }), 'slope', `
    { float w = vA.y, x = abs( vA.x ), fw = fwidth( w ) + .001, X = vW.x, d = length( vViewPosition ), fx = fwidth( X ) + .001; vec3 c = snowTone( vW.xz ) - uWet * .09;
      #define LN(p,h) ( smoothstep( h + fw, h, abs( w - (p) ) ) * min( 1., h * 2.2 / fw ) )
      // Pistenraupe: Bahnen mit Naht, zum Rand und Ende hin ausfransend
      float ragged = vn( vW.xz * .16 ) * .6 + vn( vW.xz * .7 ) * .25; prep = ( 1. - smoothstep( ${(OUTRUN_END - 2).toFixed(1)}, ${(OUTRUN_END + 20).toFixed(1)}, w + ragged * 12. ) ) * ( 1. - smoothstep( .86, .99, x + ( ragged - .4 ) * .12 ) );
      float lane = abs( fract( X / 4.6 + .5 ) - .5 ) * 4.6, ln = floor( X / 4.6 + .5 ); c *= 1. - prep * ( .012 + .022 * h21( vec2( ln, 5. ) ) + .05 * smoothstep( .16 + fx, .03, lane ) * min( 1., .14 / fx ) ); c *= 1. - prep * .035 * vn( vec2( X * .9, w * .05 ) ); float rk = vn( vec2( X * .22 + w * .06, w * 5.5 ) ) * vn( vec2( X * .5, w * .4 ) ); c *= 1. - prep * .10 * rk * smoothstep( .6, .06, fw ); trk.y += ( rk - .25 ) * .5 * prep * smoothstep( .3, .05, fw );
      float inz = smoothstep( .985, .955, x );
      // Fichtenzweige: alle zehn Meter quer, dazwischen kurze Striche am Rand
      float t10 = abs( mod( w + 5., 10. ) - 5. ), t5 = abs( mod( w, 10. ) - 5. ), rag = vn( vec2( X * 2.3, w * .3 ) ), tb = .07 + .10 * rag, tz = step( ${(K * .39).toFixed(1)}, w ) * step( w, ${(HS + 7).toFixed(1)} );
      float ndl = vn( vec2( X * 26. + w * 9., w * 17. - X * 6. ) ) * .75 + vn( vec2( X * 3.1, w ) ) * .32; ndl = mix( smoothstep( .40, .52, ndl ), .86, smoothstep( .02, .09, fw ) );
      float tw = ( smoothstep( tb + fw, tb, t10 ) * min( 1., tb * 2.4 / fw ) + smoothstep( tb + fw, tb, t5 ) * min( 1., tb * 2.4 / fw ) * smoothstep( .80, .84, x ) ) * tz * inz * ndl;
      c = mix( c, mix( vec3( .018, .045, .018 ), vec3( .065, .115, .04 ), vn( vec2( X * 40., w * 40. ) ) ), clamp( tw, 0., 1. ) * .92 * ( 1. - uFresh * .5 ) );
      // Farblinien: aufgesprüht, leicht ausgefranst
      float spray = ( .96 + .04 * smoothstep( .25, .6, vn( vec2( X * 24., w * 24. ) ) ) ) * inz * ( 1. - uFresh * .25 );
      c = mix( c, vec3( .02, .085, .46 ), LN( ${mapW(170).toFixed(1)}, .20 ) * .85 * spray ); c = mix( c, vec3( .62, .012, .02 ), LN( ${K.toFixed(1)}, .32 ) * .93 * spray ); c = mix( c, vec3( .02, .085, .46 ), LN( ${HS.toFixed(1)}, .32 ) * .93 * spray ); c = mix( c, vec3( .62, .012, .02 ), LN( ${FALL_LINE.toFixed(1)}, .2 ) * .85 * spray );
      // Spuren der Vorspringer: Aufsetzstelle, parallele Ski, im Auslauf auseinanderlaufende Bremsbögen
      if ( w > ${(K * .6).toFixed(1)} ) for ( int i = 0; i < ${e.quality === 'low' ? 6 : 11}; i++ ){ float q = float( i ), a = h21( vec2( q, 3.7 ) ), b = h21( vec2( q, 9.1 ) ), g = h21( vec2( q, 17.3 ) ), ws = ${(K * .68).toFixed(1)} + b * ${(K * .36).toFixed(1)}, o = max( 0., w - ${(FALL_LINE - 6).toFixed(1)} );
        float dx = X - ( ( a + g - 1. ) * 5.5 + sin( w * ( .012 + .012 * g ) + a * 40. ) * ( .5 + b ) + ( a - .5 ) * ( o * .10 + o * o * .0052 ) ), half2 = .10 + .09 * g + smoothstep( ws + 9., ws, w ) * .05, wd = .052, soft = max( fx * .8, .018 ), on = smoothstep( ws - .4, ws + .6, w ) * ( 1. - uFresh * .8 ) * ( .55 + .45 * g ), dd = abs( abs( dx ) - half2 );
        float gr = smoothstep( wd + soft, wd - soft * .5, dd ) * min( 1., wd * 2. / soft ) * on; c *= 1. - gr * .11; trk.x += sign( dx ) * sign( abs( dx ) - half2 ) * smoothstep( wd + .03, wd, dd ) * smoothstep( wd - .04, wd, dd ) * on * smoothstep( 45., 8., d );
        float sk = smoothstep( 14., 34., o ) * smoothstep( .75, .1, abs( dx ) ) * on; c *= 1. - sk * .045 * ( .6 + .8 * vn( vec2( dx * 9., w * 1.3 ) ) ); // Schneepflug
        vec2 im = vec2( dx * 1.7, ( w - ws ) * .62 ); float pit = smoothstep( 1., .25, length( im ) ) * on; c *= 1. - pit * .09 * vn( vec2( X * 5., w * 5. ) ); }
      diffuseColor.rgb = c; if ( uLead.y > .5 && w > ${(K * .3).toFixed(1)} ) { float l = LN( uLead.x, .3 ) * inz; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .03, .75, .15 ), l * .9 ); } } ${SPARK}`,
    BUMP(`float cp = prep * ( 1. - uFresh * .7 ) * ( .35 + .65 * smoothstep( .3, .65, vn( vW.xz * .4 ) ) ); float cor = sin( vW.x * 125. ) * smoothstep( 13., 2., cd ) * .11 * cp; nn = nn * mix( 1., .72, prep ) + vec2( cor, 0. ) + trk * .34;`).replaceAll('AMP', '.34'));
  const wl: number[] = []; for (let w = 0; w <= OUTRUN_END + 24; w += w < 60 ? 1 : 1.6) wl.push(w); const cols = 21, vp: number[] = [], va: number[] = [], ix: number[] = [];
  for (const w of wl) { const p = slopeAt(w), hw = halfWidth(w) + 1.6, k = smooth(OUTRUN_END, OUTRUN_END + 14, w); /* hinter der Bande sanft ins Gelände auslaufen */ for (let i = 0; i < cols; i++) { const u = i / (cols - 1) * 2 - 1, y = p.y + Math.max(0, Math.abs(u) - .9) * -4.2; vp.push(u * hw, k ? lerp(y, T.height(u * hw, p.s) + .12 - .7 * smooth(OUTRUN_END + 12, OUTRUN_END + 24, w), k) : y, -p.s); va.push(u, w); } }
  for (let j = 0; j < wl.length - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i; ix.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); sg.setAttribute('aux', new THREE.Float32BufferAttribute(va, 2)); sg.setIndex(ix); sg.computeVertexNormals();
  const sm = new THREE.Mesh(sg, slope); sm.receiveShadow = true; e.world.add(sm);
  return { lead: lead.value };
}
