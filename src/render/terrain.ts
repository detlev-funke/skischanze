import * as THREE from 'three';
import { FALL_LINE, H, HS, K, PROFILE_END, W_END, banks, distAt, groundY, halfWidth, inrunAt, inrunAtS, mapW, slopeAt } from '../hill';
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
    const e = ax - hw; if (e <= 0) return klopfer ? base - .3 : lerp(base - .3, nat, smooth(PROFILE_END - 2, PROFILE_END + 60, s));
    const bank = base + lerp(Math.min(e, 6) * .12, smooth(1, 3, e) * (bankHeight(Math.min(e, side.width)) - .15), inBank);
    const wide = lerp(14, side.width, inBank), out = smooth(wide, wide + 34, e), end = smooth(PROFILE_END - 40, PROFILE_END + 60, s);
    return lerp(bank, nat, Math.max(out, end));
  }
  static async load() { const id = H.id, ref = id === 'klopfer', p = ref ? 'terrain' : `hills/${id}`, z = ref ? 400 : 1000; const [n, f, t] = await Promise.all([loadMap(p + '_near.png', 1200, 150, z), loadMap(p + '_far.png', 20000, 3000, z), ref ? new Int16Array(0) : fetch(ASSET(`hills/${id}_town.bin`)).then(r => r.arrayBuffer()).then(b => new Int16Array(b))]); return new Terrain(n, f, t); }
}

const NOISE = `
float h21(vec2 p){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vn(vec2 p){ vec2 i = floor( p ), f = fract( p ); f = f*f*(3.-2.*f); return mix( mix( h21(i), h21(i+vec2(1,0)), f.x ), mix( h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x ), f.y ); }
float fbm(vec2 p){ return vn(p)*.5 + vn(p*2.13+7.)*.25 + vn(p*4.31+3.)*.125 + vn(p*8.7)*.0625; }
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

export async function buildTerrain(e: Engine, T: Terrain) {
  const an = Math.min(8, e.renderer.capabilities.getMaxAnisotropy()), [sn, dn] = await Promise.all(['snow_n.webp', 'drift_n.webp'].map(f => e.load(f, { repeat: true, an: 8 })));
  const common = (m: THREE.MeshStandardMaterial, key: string, colour: string, normal: string) => {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { snowN: { value: sn }, driftN: { value: dn }, uWet: shared.wet, uFresh: shared.fresh, uSun: shared.sunDir, uLead: lead, uTime: shared.time });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aux; varying vec3 vW; varying vec2 vA; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vA = aux; vWN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec2 vA; varying vec3 vWN; uniform sampler2D snowN, driftN; uniform float uWet, uFresh, uTime; uniform vec3 uSun; uniform vec2 uLead; float trk = 0.;' + NOISE)
        .replace('#include <map_fragment>', colour).replace('#include <normal_fragment_maps>', normal);
    }; const ck = key + H.id; m.customProgramCacheKey = () => ck; return m;
  };
  // Schneeglitzern: vereinzelte Kristalle, die nur nah sichtbar sind
  const SPARK = `{ float cd = length( vViewPosition ); vec2 g = vW.xz * 55.; vec2 id = floor( g ); float r = h21( id ); vec3 vd = normalize( vViewPosition ); float tw = fract( r * 91.7 + dot( vd, vec3( 13.1, 7.7, 9.3 ) ) * 1.7 ); vec2 cc = fract( g ) - .5; float s = step( .985, r ) * smoothstep( .3, .1, length( cc ) ) * smoothstep( .47, .5, tw ) * smoothstep( .53, .5, tw ) * smoothstep( 11., 2., cd ); diffuseColor.rgb += s * 5. * ( 1. - uWet ); }`;
  const BUMP = (extra: string) => `{ float cd = length( vViewPosition ); vec3 a = texture2D( snowN, vW.xz * .38 ).xyz * 2. - 1.; vec3 b = texture2D( driftN, vW.xz * .021 ).xyz * 2. - 1.; vec2 nn = a.xy * .8 * smoothstep( 70., 4., cd ) + b.xy * AMP + ( texture2D( driftN, vW.xz * .09 + .37 ).xy * 2. - 1. ) * AMP * .6 * smoothstep( 260., 20., cd ); ${extra}
    vec3 wn = normalize( vWN ); vec3 tn = normalize( wn + vec3( nn.x, 0., -nn.y ) ); normal = normalize( ( viewMatrix * vec4( tn, 0. ) ).xyz ); }`;
  const lead = { value: new THREE.Vector2(0, 0) };

  // --- Nahbereich
  const near = common(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .82 }), 'near', `
    { float f = vA.x; float n = fbm( vW.xz * .09 ), n2 = vn( vW.xz * 1.9 ); vec3 snow = vec3( .88, .905, .935 ) * ( .92 + .1 * n ) - uWet * .07;
      vec3 floorC = mix( vec3( .20, .17, .13 ), vec3( .10, .12, .08 ), n2 ); float bare = smoothstep( .55, .95, f ) * smoothstep( .36, .62, n + n2 * .22 ) * .26 * smoothstep( 420., 120., length( vViewPosition ) );
      float d = length( vViewPosition ); float canopy = smoothstep( 140., 620., d ) * smoothstep( .35, .8, f );
      vec3 c = mix( snow, floorC, bare ); c = mix( c, mix( vec3( .035, .055, .045 ), vec3( .20, .245, .26 ), smoothstep( .30, .8, vn( vW.xz * .21 ) * .6 + n * .7 ) ), canopy );
      float steep = 1. - normalize( vWN ).y; c = mix( c, vec3( .23, .22, .21 ), smoothstep( .34, .5, steep + n * .1 ) * .8 ); diffuseColor.rgb = c; } ${SPARK}`, BUMP('').replaceAll('AMP', '.62'));
  near.normalScale.set(1, 1);
  const xs = lines(0, 2.2, 70, 1190), ss = lines(150, 2.6, 225, 1190, 1.085);
  const gm = new THREE.Mesh(gridGeo(xs, ss, (x, s) => T.height(x, s), (x, s) => [T.forest(x, s), 0]), near); gm.receiveShadow = true; e.world.add(gm);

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
        { float n = fbm( vW.xz * .012 ), m = fbm( vW.xz * .055 ), alt = vW.y + ${H.alt.toFixed(1)}; float f = T.a * smoothstep( 1850., 1550., alt + n * 260. ); f = smoothstep( .28, .6, f + ( m - .45 ) * .7 );
          vec3 snow = vec3( .88, .91, .955 ); vec3 rock = mix( vec3( .20, .195, .20 ), vec3( .36, .345, .33 ), m ); float steep = 1. - fN.y; float rk = smoothstep( .30, .46, steep + ( m - .45 ) * .42 + ( n - .45 ) * .2 );
          vec3 tree = mix( vec3( .035, .052, .045 ), vec3( .21, .26, .29 ), smoothstep( .3, .9, m * .5 + vn( vW.xz * .16 ) * .35 + vn( vW.xz * .31 ) * .25 ) );
          diffuseColor.rgb = mix( mix( snow, rock, rk ), tree, f ); fN = normalize( fN + vec3( vn( vW.xz * .05 ) - .5, 0., vn( vW.zx * .05 + 9. ) - .5 ) * ( .22 + rk * .55 + f * .5 ) ); }`)
      .replace('#include <normal_fragment_maps>', 'normal = normalize( ( viewMatrix * vec4( fN, 0. ) ).xyz );');
  }; const fk = 'far' + H.id; far.customProgramCacheKey = () => fk;
  const fx = lines(0, 45, 1300, 19900, 1.022), fs = lines(150, 45, 1300, 16800, 1.022);
  const fmesh = new THREE.Mesh(gridGeo(fx, fs, (x, s) => { const h = samp(fm, fm.h, x, s), ins = Math.max(Math.abs(x), Math.abs(s - 150)); return ins < 1130 ? h - 90 : h - 3 * (1 - smooth(1130, 1500, ins)); }, () => [0, 0]), far); fmesh.receiveShadow = false; fmesh.userData.own = [nt]; e.world.add(fmesh);

  // --- Aufsprunghang, präpariert, mit Weitenlinien
  const slope = common(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .62 }), 'slope', `
    { float w = vA.y, x = vA.x, fw = fwidth( w ) + .001; vec3 c = vec3( .83, .86, .90 ) - uWet * .09; float hw = vA.x;
      #define LN(p,h) ( smoothstep( h + fw, h, abs( w - (p) ) ) )
      float X = vW.x; float n = vn( vW.xz * .7 ), n3 = fbm( vW.xz * .13 ); c *= .90 + .12 * n3 + .03 * n;
      float ten = abs( mod( w + 5., 10. ) - 5. ); float tb = .10 + .11 * vn( vec2( X * 2.3, w * .3 ) ); float tw = smoothstep( tb + fw, tb, ten ) * step( ${(K * .39).toFixed(1)}, w ) * step( w, ${(HS + 7).toFixed(1)} ) * smoothstep( .40, .52, vn( vec2( X * 26. + w * 9., w * 17. - X * 6. ) ) * .75 + vn( vec2( X * 3.1, w ) ) * .32 );
      c = mix( c, mix( vec3( .035, .075, .03 ), vec3( .12, .17, .07 ), vn( vec2( X * 40., w * 40. ) ) ), tw * .9 * ( 1. - uFresh * .45 ) );
      c = mix( c, vec3( .05, .16, .55 ), LN( ${mapW(170).toFixed(1)}, .22 ) * .85 ); c = mix( c, vec3( .72, .03, .04 ), LN( ${K.toFixed(1)}, .34 ) * .9 ); c = mix( c, vec3( .05, .16, .55 ), LN( ${HS.toFixed(1)}, .34 ) * .9 );
      c = mix( c, vec3( .72, .03, .04 ), LN( ${FALL_LINE.toFixed(1)}, .2 ) * .85 );
      { // Skispuren früherer Springer
        float cdT = length( vViewPosition ), lane = X / .85, id = floor( lane ), h = h21( vec2( id, 3. ) ), ws = ${mapW(120).toFixed(1)} + h * ${(K * .35).toFixed(1)}, wob = ( vn( vec2( w * .035 + h * 90., id ) ) - .5 ) * 1.3; float tx = ( fract( lane ) - .5 ) * .85 + wob * .5; float g1 = abs( abs( tx ) - .16 ), wd = max( .05, fwidth( tx ) * .8 );
        trk = smoothstep( wd, wd * .2, g1 ) * step( .5, h ) * smoothstep( ws, ws + 6., w ) * smoothstep( 90., 12., cdT ) * ( 1. - uFresh * .8 ); c *= 1. - trk * .13; trk *= sign( abs( tx ) - .16 ); }
      diffuseColor.rgb = c; if ( uLead.y > .5 && w > ${(K * .3).toFixed(1)} ) { float l = LN( uLead.x, .3 ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .03, .75, .15 ), l * .9 ); } } ${SPARK}`,
    BUMP(`float cor = sin( vW.x * 62. ) * smoothstep( 34., 3., cd ) * .3 * ( 1. - uFresh * .7 ) + sin( vW.x * 1.35 + vn( vW.xz * .05 ) * 3. ) * .025; nn = nn * .55 + vec2( cor + trk * .7, 0. );`).replaceAll('AMP', '.34'));
  const wl: number[] = []; for (let w = 0; w <= W_END - 2; w += w < 60 ? 1 : 1.6) wl.push(w); const cols = 21, vp: number[] = [], va: number[] = [], ix: number[] = [];
  for (const w of wl) { const p = slopeAt(w), hw = halfWidth(w) + 1.6; for (let i = 0; i < cols; i++) { const u = i / (cols - 1) * 2 - 1; vp.push(u * hw, p.y + Math.max(0, Math.abs(u) - .9) * -4.2, -p.s); va.push(u, w); } }
  for (let j = 0; j < wl.length - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i; ix.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3)); sg.setAttribute('aux', new THREE.Float32BufferAttribute(va, 2)); sg.setIndex(ix); sg.computeVertexNormals();
  const sm = new THREE.Mesh(sg, slope); sm.receiveShadow = true; e.world.add(sm);
  return { lead: lead.value };
}
