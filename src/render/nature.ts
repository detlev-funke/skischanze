import * as THREE from 'three';
import { H, INRUN_LEN, PROFILE_END, banks, distAt, halfWidth, inrunAt, mapS, slopeAt } from '../hill';
import { rng } from '../wind';
import { shared, type Engine, type Quality } from './engine';
import { type Terrain } from './terrain';
import { CLUMPS, CLUMP_H, CLUMP_W, DIST, GLOW, PLANS, TILE, VIEWS, bakeAtlas, forestLight, halfW, snowKey, spruce, treeMaterial } from './trees';

/** d0/d1: Reichweite der beiden Geometriestufen (m bei normaler Brennweite), tris: Dreiecksbudget dafür, g: Baumabstand, gc: Abstand der Baumgruppen, out: Ferngruppen. */
const SPEC: Record<Quality, { d0: number; d1: number; tris: number; g: number; gc: number; out: number }> = {
  low: { d0: 20, d1: 62, tris: 110e3, g: 5.1, gc: 12.5, out: 0 },
  mid: { d0: 32, d1: 100, tris: 260e3, g: 4.5, gc: 10.5, out: 34 },
  high: { d0: 48, d1: 150, tris: 620e3, g: 4.1, gc: 9.5, out: 26 },
};
const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -.5, 0, 1, -.5, 0, 1, .482, 0, -1, .482, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

/** Kachelversätze von nah nach fern: Vordere Bäume zuerst, was sie verdecken, wird nicht schattiert. */
const RING = Array.from({ length: 841 }, (_, i) => [i % 29 - 14, Math.floor(i / 29) - 14]).sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));

/** Freizuhaltende Flächen: Schanze, Ränge, Schrägaufzug, Gebäude. */
export function cleared(x: number, s: number): boolean {
  const top = -INRUN_LEN * .97 - 20; if (s < top && Math.hypot(x, s - top) > 16) return false;
  const ax = Math.abs(x);
  if (s < 0) return ax < 19 || (x * H.lift > 0 && ax < 24);
  const B = banks(); if (s < PROFILE_END + 25) {
    const hw = halfWidth(distAt(s)), side = x < 0 ? B.left : B.right; let m = hw + 9 + Math.min(1, s / 60) * 3; if (s > side.s0 - 12 && s < side.s1 + 16) m = hw + side.width + 7;
    const s3 = mapS(300); if (s > s3) m += (s - s3) * .5; if (x * H.judges.side > 0 && Math.abs(s - slopeAt(H.judges.w).s) < 16) m = Math.max(m, H.judges.off + 12); if (x * H.lift > 0 && s < mapS(215)) m = Math.max(m, 27 + s * .06); return ax < m;
  }
  // Wiese hinter dem Auslauf mit unregelmäßigem Waldrand
  return Math.hypot(x / 88, Math.max(0, s - PROFILE_END) / 100) < 1 + .13 * Math.sin(x * .061 + 1.3) + .10 * Math.sin(x * .023 - s * .05);
}

/** Waldanteil, wie er wirklich bepflanzt wird: 0 auf Freiflächen, am Hang immer bis an die Schneise. */
export function woodAt(T: Terrain, x: number, s: number, blocked: (x: number, s: number) => boolean) { return cleared(x, s) || blocked(x, s) ? 0 : Math.max(T.forest(x, s), Math.abs(x) < 110 && s > -160 && s < 330 ? .55 : 0); }
export interface Forest { count: number; /** Einmal je Bild vor dem Rendern. */ update(cam: THREE.PerspectiveCamera): void }
/** blocked: weitere Sperrflächen (Ort, Gebäude); true = kein Baum. */
export async function buildForest(e: Engine, T: Terrain, blocked: (x: number, s: number) => boolean = () => false): Promise<Forest> {
  const [tm, tn] = await Promise.all([e.load('spruce.webp', { srgb: true, an: 8 }), e.load('spruce_n.webp', { an: 4 })]), Q = SPEC[e.quality], atlas = bakeAtlas(e, tm, tn), r = rng(77);
  // Tafeln je Zelle: [x, y, z, Höhe, Ansicht, Helligkeit, halbe Breite, Zufall]; Einzelbäume für die Geometrie je 32-m-Kachel: [x, y, z, Maßstab, Drehung, Helligkeit, Breite, Höhe, Bauplan]
  const cells = new Map<string, number[][]>(), tiles = new Map<number, number[]>(), TS = 32, tk = (x: number, z: number) => (Math.floor(x / TS) + 512) * 1024 + Math.floor(z / TS) + 512;
  const push = (C: number, x: number, z: number, a: number[]) => { const k = `${C},${Math.floor(x / C)},${Math.floor(z / C)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(a); };
  const solid = (v: number, x: number, y: number, z: number, sc: number, rot: number, tint: number, wd: number) => { const k = tk(x, z); (tiles.get(k) ?? tiles.set(k, []).get(k)!).push(x, y, z, sc, rot, tint, sc * wd, PLANS[v].H * sc, v); };
  const patch = (x: number, s: number) => .5 + .25 * (Math.sin(x * .021 + s * .013) + Math.sin(s * .017 - x * .009)), X0 = 340, S0 = -330, S1 = PROFILE_END + 330; let n = 0;
  // --- Einzelbäume rund um die Schanze
  for (let s = S0; s < S1; s += Q.g) for (let gx = -X0; gx < X0; gx += Q.g) {
    const x = gx + (r() - .5) * Q.g * .95, S = s + (r() - .5) * Q.g * .95, p = r(), a = r(), b = r(), c = r(), rot = r() * 6.283;
    const f = woodAt(T, x, S, blocked), rim = f < .62; if (f < .3 + p * .34) continue;
    // Bestandsrand: junge und kräftige Bäume, innen hohe schmale; dazwischen Nachwuchs
    const v = rim ? (a < .42 ? 2 : a < .78 ? 0 : 1) : a < .30 ? 1 : a < .56 ? 3 : a < .86 ? 0 : 2, sc = (.74 + b * .42) * (rim ? .9 : 1) * (v === 2 ? .7 + c * .6 : 1) * (.9 + .2 * patch(x * 2, S * 2)), h = PLANS[v].H * sc, y = T.height(x, S) - .25;
    if (S < 5 && S > -INRUN_LEN - 7 && Math.abs(x) < 30 && y + h > inrunAt(-S).y - 4) continue;
    const tint = (.78 + c * .34) * (.86 + .24 * patch(x, S)), wd = .88 + a * .26; push(110, x, -S, [x, y, -S, h, v * VIEWS + (rot > 3.14 ? 1 : 0), tint, halfW(v) * sc * wd, b]); solid(v, x, y, -S, sc, rot, tint, wd); n++;
  }
  // --- Baumgruppen weiter draußen; aus der Nähe werden daraus wieder Einzelbäume
  for (let s = -1035; s < 1335; s += Q.gc) for (let gx = -1185; gx < 1185; gx += Q.gc) {
    const x = gx + (r() - .5) * Q.gc * .9, S = s + (r() - .5) * Q.gc * .9, p = r(), b = r(), c = Math.floor(r() * 4); if (Math.abs(x) < X0 + 3 && S > S0 - 3 && S < S1 + 3 || woodAt(T, x, S, blocked) < .32 + p * .3) continue;
    const sc = (.72 + b * .4) * (.88 + .24 * patch(x * 2, S * 2)), y = T.height(x, S) - 1.2, tint = (.78 + p * .3) * (.86 + .24 * patch(x, S)); push(300, x, -S, [x, y, -S, CLUMP_H * sc, 8 + c * VIEWS + (p > .5 ? 1 : 0), tint, CLUMP_W * sc, b]);
    for (const [v, dx, dz, k] of CLUMPS[c]) { const X = x + dx * sc, Z = -S + dz * sc; solid(v, X, T.height(X, -Z) - .25, Z, k * sc, b * 6.283 + dx, tint, 1); } n += CLUMPS[c].length;
  }
  if (Q.out) for (let s = -2700; s < 3000; s += Q.out) for (let gx = -2850; gx < 2850; gx += Q.out) {
    const x = gx + (r() - .5) * Q.out, S = s + (r() - .5) * Q.out, p = r(), b = r(); if (Math.max(Math.abs(x), Math.abs(S - 150)) < 1190 || T.wood(x, S) < .4 + p * .3 || blocked(x, S)) continue; const sc = 1.25 + b * .5; push(900, x, -S, [x, T.wide(x, S) - 3, -S, CLUMP_H * sc, 8 + Math.floor(p * 7.99), .8 + b * .2, CLUMP_W * sc * 1.25, b]); n += 6;
  }

  const U = { uCam: { value: new THREE.Vector4(0, 1e5, 0, Q.d1) }, uD0: { value: Q.d0 } };
  // Tafel steht senkrecht zum Blick auf den Baum; zwei Höhenwinkel werden überblendet
  const VS = (shadow: boolean) => `
    float ihgt = ipos.w; vec3 ctr = ipos.xyz + vec3( 0., ihgt * .5, 0. ), vd = ${shadow ? 'uSun' : 'normalize( cameraPosition - ctr )'};
    vec3 rt = normalize( vec3( vd.z, 0., -vd.x ) + 1e-5 ), u2 = cross( vd, rt ); float el = degrees( asin( clamp( vd.y, -1., 1. ) ) ), e0 = el < 28. ? 0. : 1.;
    vMix = e0 < .5 ? smoothstep( 8., 20., el ) : smoothstep( 36., 52., el ); float sway = sin( uTime * 1.1 + ipos.x * .13 + ipos.z * .09 ) * ( position.y + .5 ) * ( position.y + .5 ) * ihgt * length( uWind ) * .0016;
    vec3 transformed = ctr + rt * ( position.x * ivar.z + sway ) + u2 * position.y * ihgt * 1.06; vec2 q = vec2( position.x * .5 + .5, position.y + .5 ) * vec2( .985, .995 ) + vec2( .0075, .0025 ); if ( ivar.w > .5 ) q.x = 1. - q.x;
    vec4 ta = tile( ivar.x, e0 ), tb = tile( ivar.x, e0 + 1. ); vT = vec4( ta.xy + q * ta.zw, tb.xy + q * tb.zw );`;
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaToCoverage: e.q.msaa > 0 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uSun: shared.sunDir, uTime: shared.time, uWind: shared.wind, tm: { value: atlas.col.texture }, tn: { value: atlas.nor.texture }, uWet: shared.wet });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ipos, ivar; uniform vec4 uCam; uniform vec3 uSun; uniform float uTime; uniform vec2 uWind; varying vec4 vT; varying vec3 vR, vU, vF; varying float vTint, vMix, vFlip, vFar;\n' + TILE)
      .replace('#include <begin_vertex>', VS(false) + `${DIST} vFar = own < .5 ? 1. : smoothstep( uCam.w * .82, uCam.w, ld ); if ( vFar <= 0. ) transformed = vec3( 0., -1e6, 0. );
        vR = mat3( viewMatrix ) * rt; vU = mat3( viewMatrix ) * u2; vF = mat3( viewMatrix ) * vd; vTint = ivar.y * ( 1. - .2 * smoothstep( 0., 22., -el ) ); vFlip = ivar.w > .5 ? -1. : 1.;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#define A2C ' + (e.q.msaa > 0) + '\nvarying vec4 vT; varying vec3 vR, vU, vF; varying float vTint, vMix, vFlip, vFar; uniform sampler2D tm, tn; uniform vec3 uSun; float ign(){ return fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); } const float vNear = 0.; float vSelf = 1.;')
      .replace('#include <map_fragment>', `if ( ign() >= vFar ) discard; vec4 t = vMix < .02 ? texture2D( tm, vT.xy, -.8 ) : vMix > .98 ? texture2D( tm, vT.zw, -.8 ) : mix( texture2D( tm, vT.xy, -.8 ), texture2D( tm, vT.zw, -.8 ), vMix ); /* vMix gilt je Baum */ float lod = clamp( log2( max( length( dFdx( vT.xy ) ), length( dFdy( vT.xy ) ) ) * 1700. ), 0., 5. ), ta = t.a * ( 1. + lod * .22 );
        diffuseColor.a = A2C ? clamp( ( ta - .45 ) / max( fwidth( ta ), .001 ) + .5, 0., 1. ) : step( .45, ta ); if ( diffuseColor.a < .02 ) discard; vec3 tc = t.rgb / max( t.a, .02 ); tc *= tc; float tl = dot( tc, vec3( .3, .59, .11 ) ); diffuseColor.rgb = tc * mix( vec3( .58, .62, .62 ), vec3( 1.42, 1.38, 1.40 ), smoothstep( .04, .30, tl ) ) * vTint * 1.3; // Mipstufen nehmen Kontrast weg, hier kommt er zurück`)
      .replace('#include <normal_fragment_maps>', 'vec4 tq = vMix < .5 ? texture2D( tn, vT.xy, -.8 ) : texture2D( tn, vT.zw, -.8 ); tq.rgb /= max( tq.a, .02 ); vSelf = tq.b; vec3 q = vec3( tq.rg * 2. - 1., 0. ); q.z = sqrt( max( .02, 1. - dot( q.xy, q.xy ) ) ); normal = normalize( vR * q.x * vFlip + vU * q.y + vF * q.z );')
      .replace('#include <lights_fragment_begin>', forestLight(false)).replace('#include <opaque_fragment>', GLOW);
  };
  const depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uSun: shared.sunDir, uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, tm: { value: atlas.col.texture } },
    vertexShader: 'attribute vec4 ipos, ivar; uniform vec3 uSun; uniform float uTime; uniform vec2 uWind; varying vec4 vT; varying float vMix;\n' + TILE + 'void main(){' + VS(true) + ' gl_Position = projectionMatrix * viewMatrix * vec4( transformed, 1. ); }',
    fragmentShader: 'varying vec4 vT; varying float vMix; uniform sampler2D tm; void main(){ if ( ( vMix < .5 ? texture2D( tm, vT.xy ).a : texture2D( tm, vT.zw ).a ) < .4 ) discard; gl_FragColor = vec4( 1. ); }' });
  for (const l of cells.values()) {
    const g = quad(), p = new Float32Array(l.length * 4), v = new Float32Array(l.length * 4), b = new THREE.Box3(), q = new THREE.Vector3();
    l.forEach((t, i) => { p.set(t.slice(0, 4), i * 4); v.set(t.slice(4), i * 4); b.expandByPoint(q.set(t[0], t[1], t[2])); b.expandByPoint(q.set(t[0], t[1] + t[3], t[2])); });
    g.setAttribute('ipos', new THREE.InstancedBufferAttribute(p, 4)); g.setAttribute('ivar', new THREE.InstancedBufferAttribute(v, 4)); g.instanceCount = l.length;
    g.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 8; g.boundingBox = b; const c = g.boundingSphere, m = new THREE.Mesh(g, mat); m.customDepthMaterial = depth; m.castShadow = Math.abs(c.center.x) < 200 + c.radius && Math.abs(c.center.z + 105) < 220 + c.radius; m.renderOrder = 2; e.world.add(m);
  }

  // --- Geometriestufen: je Bauplan ein Puffer, jedes Bild aus den Kacheln um die Kamera gefüllt
  const lods = ([0, 1] as const).map(lod => { const m = treeMaterial(e, tm, tn, lod, U); return PLANS.map(P => {
    const g = new THREE.InstancedBufferGeometry(), src = spruce(P, lod); g.index = src.index; for (const k of Object.keys(src.attributes)) g.setAttribute(k, src.attributes[k]); const cap = lod ? 1400 : 260;
    const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('ipos', a); g.setAttribute('ivar', b); g.instanceCount = 0;
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.receiveShadow = true; o.visible = false; o.renderOrder = 1; e.world.add(o); return { o, g, a, b, cap, n: 0, tri: src.index!.count / 3 }; }); });
  const f = new THREE.Vector3(), lp = new THREE.Vector3(0, 1e5, 0), lf = new THREE.Vector3(); let k = 1, dk = 1, lz = 0;
  const update = (cam: THREE.PerspectiveCamera) => {
    if (atlas.key !== snowKey()) { atlas.bake(); }
    // Lange Brennweiten holen die Detailstufen heran; k hält das Dreiecksbudget ein
    cam.getWorldDirection(f); const zoom = Math.min(2.6, Math.max(.8, .52 / Math.tan(cam.fov * Math.PI / 360))), c = cam.position; if (dk < .004 && lp.distanceToSquared(c) < .16 && lf.dot(f) > .9998 && Math.abs(zoom - lz) < .02) return; lp.copy(c); lf.copy(f); lz = zoom;
    const D1 = Q.d1 * zoom * k * e.treeDetail, D0 = Q.d0 * zoom * k * e.treeDetail, th = Math.tan(cam.fov * Math.PI / 360), cone = Math.cos(Math.min(1.5, Math.atan(th * Math.hypot(1, cam.aspect)) + .06)), sn = Math.sqrt(1 - cone * cone); U.uCam.value.set(c.x, c.y, c.z, D1); U.uD0.value = D0;
    for (const l of lods) for (const L of l) L.n = 0; const i1 = Math.ceil(D1 / TS), tx = Math.floor(c.x / TS), tz = Math.floor(c.z / TS);
    for (const [i, j] of RING) { if (Math.abs(i) > i1 || Math.abs(j) > i1) continue; const A = tiles.get((tx + i + 512) * 1024 + tz + j + 512); if (!A) continue; { const X = (tx + i + .5) * TS - c.x, Z = (tz + j + .5) * TS - c.z; if (Math.hypot(X, Z) - 23 > D1) continue; }
      for (let q = 0; q < A.length; q += 9) {
        const h = A[q + 7], X = A[q] - c.x, Y = A[q + 1] + h * .5 - c.y, Z = A[q + 2] - c.z, d = Math.sqrt(X * X + Y * Y + Z * Z); if (d > D1) continue; const al = X * f.x + Y * f.y + Z * f.z, R = h * .55; if (al < -R || al * sn - Math.sqrt(Math.max(0, d * d - al * al)) * cone < -R) continue;
        for (let lod = d < D0 ? 0 : 1; lod < (d > D0 * .8 ? 2 : 1); lod++) { const L = lods[lod][A[q + 8]]; if (L.n >= L.cap) continue; const o = L.n++ * 4, a = L.a.array as Float32Array, b = L.b.array as Float32Array; a[o] = A[q]; a[o + 1] = A[q + 1]; a[o + 2] = A[q + 2]; a[o + 3] = A[q + 3]; b[o] = A[q + 4]; b[o + 1] = A[q + 5]; b[o + 2] = A[q + 6]; b[o + 3] = h; }
      } }
    let tri = 0; for (const l of lods) for (const L of l) { L.o.visible = L.n > 0; L.g.instanceCount = L.n; tri += L.n * L.tri; if (L.n) for (const a of [L.a, L.b]) { a.clearUpdateRanges(); a.addUpdateRange(0, L.n * 4); a.needsUpdate = true; } }
const w = Math.min(1, Math.max(.35, k * Math.sqrt(Q.tris * e.treeDetail * .93 / Math.max(1, tri)))); dk = Math.abs(w - k); k += (w - k) * .3;
  };
  return { count: n, update };
}
