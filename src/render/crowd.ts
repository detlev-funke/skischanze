import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { banks, distAt, groundY, halfWidth, mapS } from '../hill';
import { rng } from '../wind';
import { ASSET, shared, type Engine } from './engine';
import type { Terrain } from './terrain';

/** Publikum: zehn Figuren (tools/build_people.py). Nah stehen echte 3D-Figuren, fern Bilder, die beim ersten Laden aus denselben Figuren gerendert werden:
 *  fünf Blickwinkel, vier Haltungen, mit Normalen, damit Licht und Kleidungsfarben in jeder Entfernung zusammenpassen. */
const VIEWS = 5, POSES = 4, CW = 1.38, CH = 2.32; // Kachel in Metern
interface People { geo: THREE.BufferGeometry[]; tall: number[]; hand: THREE.Vector3[]; atlas: THREE.WebGLRenderTarget; face: THREE.Texture }
let people: Promise<People> | null = null;

const hex = (l: string[]) => l.map(c => new THREE.Color(c));
const JACKETS = hex(['#17191d', '#1c2432', '#2a3038', '#23262a', '#1b2a40', '#33393f', '#2c372e', '#3a2527', '#47423a', '#5c564e', '#274058', '#6a2529', '#75828c', '#2c545a', '#7d4a28', '#a8a49a']), HATS = hex(['#1a1c20', '#7d1c22', '#d8dadd', '#1d3557', '#3a3d42', '#9c5a2a', '#2f5d4a', '#a88b45']);

const NOISE = `float h1( float x ){ return fract( sin( x * 91.345 ) * 47453.5453 ); } float hs( vec3 p ){ p = fract( p * .3183099 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float vn( vec3 x ){ vec3 i = floor( x ), f = fract( x ); f = f*f*(3.-2.*f); return mix( mix( mix( hs(i), hs(i+vec3(1,0,0)), f.x ), mix( hs(i+vec3(0,1,0)), hs(i+vec3(1,1,0)), f.x ), f.y ), mix( mix( hs(i+vec3(0,0,1)), hs(i+vec3(1,0,1)), f.x ), mix( hs(i+vec3(0,1,1)), hs(i+vec3(1,1,1)), f.x ), f.y ), f.z ); }`;
/** Verhalten eines Zuschauers aus Zeit, Stimmung und seiner Zufallszahl: x = Klatschen, y = Jubeln, z = Hüpfer. */
const ACT = `uniform float time, mood; vec3 act( float ph ){ float ex = h1( ph ), r2 = h1( ph + 7.7 ), r3 = .5 + r2 * .62, up = smoothstep( r3, r3 + .07, mood ), on = smoothstep( ex - .06, ex + .02, mood * 1.08 );
  float wave = .5 + .5 * sin( time * ( .35 + r2 * .5 ) + ph * 6.28 ); on *= smoothstep( .15, .24, wave + mood * .6 - .25 ); return vec3( on * ( 1. - up ), on * up, on * abs( sin( time * ( 5.2 + r2 * 2. ) + ph * 9. ) ) * .13 * smoothstep( .55, 1., mood ) * step( .35, r2 ) ); }`;
const COLOURS = `uniform vec3 cJ[ 16 ], cH[ 8 ]; vec3 pick( float h ){ return cJ[ int( min( 15., pow( h, 1.2 ) * 16. ) ) ]; }`;
/** Licht für Menge und Einzelfiguren gleich: Sonne, blauer Himmel, heller Schnee von unten. */
const LIGHT = `uniform vec3 light, sunDir; vec3 lit( vec3 c, vec3 N, float occ ){ float k = smoothstep( .7, 1.2, light.r ), up = N.y * .5 + .5; vec3 amb = mix( mix( vec3( .50, .53, .58 ), vec3( .62, .66, .72 ), up ), mix( vec3( .40, .44, .52 ), vec3( .34, .46, .68 ), up ), k );
  return c * ( amb * light.g * occ + min( light.g, 1.15 ) * mix( vec3( .17 ), vec3( 1.95, 1.80, 1.58 ), k ) * max( 0., dot( N, sunDir ) ) * mix( 1., occ, .55 ) ); }`;

async function loadPeople(e: Engine): Promise<People> {
  const [g, face] = await Promise.all([new GLTFLoader().loadAsync(ASSET('crowd.glb')), e.load('crowd.webp', { srgb: true })]);
  const ex = (g.parser.json as any).extras, M = ((await g.parser.getDependency('accessor', ex.mx)) as THREE.BufferAttribute).array as Float32Array; let src!: THREE.BufferGeometry; g.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) src = (o as THREE.Mesh).geometry; });
  const P = src.getAttribute('position'), J = src.getAttribute('skinIndex'), W = src.getAttribute('skinWeight'), U = src.getAttribute('uv'), K = src.getAttribute('_kind'), I = src.index!.array, geo: THREE.BufferGeometry[] = [], tall: number[] = [], hand: THREE.Vector3[] = [], B = ex.bones as number;
  ex.types.forEach((t: { v0: number; n: number; i0: number; nt: number; h: number; hand: number[] }, ti: number) => {
    const d = new THREE.BufferGeometry(), idx = new Uint16Array(t.nt), uv = new Float32Array(t.n * 2), kd = new Float32Array(t.n * 2), rest = new Float32Array(t.n * 3); for (let i = 0; i < t.nt; i++) idx[i] = I[t.i0 + i]; d.setIndex(new THREE.BufferAttribute(idx, 1));
    for (let i = 0; i < t.n; i++) { const v = t.v0 + i; uv[i * 2] = U.getX(v); uv[i * 2 + 1] = 1 - U.getY(v); kd[i * 2] = K.getX(v); kd[i * 2 + 1] = K.getY(v) / 255; rest[i * 3] = P.getX(v) * 2; rest[i * 3 + 1] = P.getY(v) * 2; rest[i * 3 + 2] = P.getZ(v) * 2; }
    const at = (p: number, b: number, x: number, y: number, z: number, r: number) => { const o = ((ti * POSES + p) * B + b) * 12 + r * 4; return M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]; };
    for (let p = 0; p < POSES; p++) { const q = new Float32Array(t.n * 3); for (let i = 0; i < t.n; i++) { const v = t.v0 + i, x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2]; for (let r = 0; r < 3; r++) q[i * 3 + r] = at(p, J.getX(v), x, y, z, r) * W.getX(v) + at(p, J.getY(v), x, y, z, r) * W.getY(v) + at(p, J.getZ(v), x, y, z, r) * W.getZ(v) + at(p, J.getW(v), x, y, z, r) * W.getW(v); }
      const h = new THREE.BufferGeometry(); h.setIndex(d.index); h.setAttribute('position', new THREE.BufferAttribute(q, 3)); h.computeVertexNormals(); const n = h.getAttribute('normal').array as Float32Array, n8 = new Int8Array(t.n * 4); for (let i = 0; i < t.n; i++) for (let r = 0; r < 3; r++) n8[i * 4 + r] = Math.round(n[i * 3 + r] * 127); d.setAttribute(p ? 'p' + p : 'position', new THREE.BufferAttribute(q, 3)); d.setAttribute(p ? 'n' + p : 'normal', new THREE.BufferAttribute(n8, 4, true)); }
    d.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); d.setAttribute('kind', new THREE.BufferAttribute(kd, 2)); d.setAttribute('rest', new THREE.BufferAttribute(rest, 3)); geo.push(d); tall.push(t.h); hand.push(new THREE.Vector3(at(3, B - 4, t.hand[0], t.hand[1], t.hand[2], 0), at(3, B - 4, t.hand[0], t.hand[1], t.hand[2], 1), at(3, B - 4, t.hand[0], t.hand[1], t.hand[2], 2)));
  });
  return { geo, tall, hand, atlas: bake(e, geo, face), face };
}
/** Fernbilder: Farbe mit Deckung, dazu Normale und Masken für Jacke und Mütze. */
function bake(e: Engine, geo: THREE.BufferGeometry[], face: THREE.Texture) {
  const k = e.quality === 'low' ? .5 : e.quality === 'mid' ? .75 : 1, cw = Math.round(102 * k), ch = Math.round(171 * k), rt = new THREE.WebGLRenderTarget(cw * VIEWS * POSES, ch * geo.length, { count: 2, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); for (const t of rt.textures) t.anisotropy = 4;
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, blending: THREE.NoBlending, uniforms: { face: { value: face }, pose: { value: new THREE.Vector4() }, type: { value: 0 } },
    vertexShader: `in vec3 p1, p2, p3; in vec4 n1, n2, n3; in vec2 kind; in vec3 rest; uniform vec4 pose; out vec3 vN, vR; out vec2 vU, vK; void main(){ vec3 p = position * pose.x + p1 * pose.y + p2 * pose.z + p3 * pose.w; vN = normalMatrix * ( normal * pose.x + n1.xyz * pose.y + n2.xyz * pose.z + n3.xyz * pose.w ); vU = uv; vK = kind; vR = rest; gl_Position = projectionMatrix * modelViewMatrix * vec4( p, 1. ); }`,
    fragmentShader: `layout( location = 0 ) out vec4 oC; layout( location = 1 ) out vec4 oN; in vec3 vN, vR; in vec2 vU, vK; uniform sampler2D face; uniform float type; ${NOISE} ${CLOTH}
      void main(){ int k = int( vK.x + .5 ); vec3 N = normalize( vN ); if ( ! gl_FrontFacing ) N = - N; vec2 mk; vec3 c = cloth( k, vR, type, texture( face, vU ).rgb, mk ) * vK.y; if ( ! gl_FrontFacing ) c *= .25; oC = vec4( sqrt( c ), 1. ); oN = vec4( N.xy * .5 + .5, mk ); }` });
  const r = e.renderer, sc = new THREE.Scene(), me = new THREE.Mesh(geo[0], m), cam = new THREE.OrthographicCamera(-CW / 2, CW / 2, CH / 2, -CH / 2, .1, 20), old = r.getRenderTarget(), ac = r.autoClear, sh = r.shadowMap.autoUpdate, col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(); me.frustumCulled = false; sc.add(me);
  r.shadowMap.autoUpdate = false; r.autoClear = false; r.setClearColor(0, 0); r.setRenderTarget(rt); r.clear(); rt.scissorTest = true;
  geo.forEach((g, t) => { me.geometry = g; m.uniforms.type.value = t; for (let p = 0; p < POSES; p++) for (let v = 0; v < VIEWS; v++) { (m.uniforms.pose.value as THREE.Vector4).set(+(p === 0), +(p === 1), +(p === 2), +(p === 3)); const a = v * Math.PI / 4; cam.position.set(Math.sin(a) * 8, CH / 2 - .06 + 1.1, Math.cos(a) * 8); cam.lookAt(0, CH / 2 - .06, 0); rt.viewport.set((p * VIEWS + v) * cw, t * ch, cw, ch); rt.scissor.copy(rt.viewport); m.uniformsNeedUpdate = true; r.setRenderTarget(rt); r.render(sc, cam); } });
  rt.viewport.set(0, 0, rt.width, rt.height); rt.scissorTest = false; r.setRenderTarget(old); r.autoClear = ac; r.shadowMap.autoUpdate = sh; r.setClearColor(col, al); m.dispose(); return rt;
}
/** Grundfarbe je Kleidungsstück; mk: Anteil Jackenfarbe, Mützenfarbe. */
const CLOTH = `vec3 cloth( int k, vec3 p, float type, vec3 skin, out vec2 mk ){ mk = vec2( 0. ); float r = h1( type + 3.1 ), puff = step( .5, fract( type * .5 ) ), n = .82 + .36 * vn( p * vec3( 26., 15., 26. ) );
  if ( k == 0 ) return skin * vec3( .98, .86, .82 ); // Haut, kalt gerötet
  if ( k == 1 ){ mk.x = 1.; float q = puff < .5 ? smoothstep( .10, .0, abs( fract( p.y * 13. ) - .5 ) - .36 ) * .25 + .75 : 1.; float zip = smoothstep( .012, .006, abs( p.x ) ) * step( 0., p.z ); return vec3( n * q * ( 1. - .55 * zip ) ); }
  if ( k == 2 ){ mk.y = 1.; return vec3( .75 + .35 * sin( p.y * 260. ) * sin( ( p.x + p.z ) * 200. ) ) * ( fract( type * .37 ) > .5 ? mix( 1., 2.2, step( .5, fract( p.y * 26. ) ) ) : 1. ); }
  if ( k == 3 ) return mix( vec3( .022, .026, .036 ), r < .4 ? vec3( .055, .075, .12 ) : r < .7 ? vec3( .030, .031, .034 ) : vec3( .10, .088, .070 ), .8 ) * n;
  if ( k == 4 ) return vec3( .022, .021, .022 ) * n;
  if ( k == 5 ) return mix( vec3( .045, .024, .012 ), type > 6.5 && type < 7.5 ? vec3( .36, .34, .32 ) : type < 3. ? vec3( .22, .12, .045 ) : vec3( .03, .018, .012 ), .8 ) * ( .6 + .8 * vn( p * vec3( 160., 6., 160. ) ) );
  if ( k == 6 ) return ( type < 8.5 ? vec3( .16, .035, .02 ) : vec3( .03, .06, .10 ) ) * n * ( 1. - .6 * smoothstep( .008, .003, abs( p.y - 1.18 ) ) );
  if ( k == 8 ) return vec3( .55, .52, .50 );
  float st = step( .5, fract( ( p.x * .4 + p.y + p.z * .4 ) * 11. ) ); mk.y = 1.; return vec3( mix( .8, 2.6, st * step( .3, fract( type * .61 ) ) ) ) * n; }`;

export async function buildCrowd(e: Engine, T: Terrain) {
  const pp = await (people ??= loadPeople(e)), B = banks(), NT = pp.geo.length;
  const r = rng(5), P: number[] = [], V: number[] = [], flags: number[][] = [], fdir: number[] = []; let n = 0;
  const rows: [number, number, number][] = []; // Seite, s, Abstand
  for (const [sd, b] of [[-1, B.left], [1, B.right]] as const) for (let e2 = 3.2; e2 < b.width - 1; e2 += 1.05) for (let s = b.s0 + 2; s < b.s1 + 1; s += .62) rows.push([sd, s, e2]);
  const keep = Math.min(1, e.q.crowd / rows.length), Q = new THREE.Vector3();
  const put = (x: number, y: number, z: number, head: number, occ: number) => { let t = Math.floor(r() * NT); if (t === 4 || t === 5) if (r() < .45) t = Math.floor(r() * 4); const w = .95 + r() * .1, ph = r() * 100, fl = t !== 4 && t !== 5 && r() < .013; P.push(x, y, z, w); V.push(t + (fl ? .5 : 0), ph, head, occ); n++; if (fl) { Q.copy(pp.hand[t]).multiplyScalar(w).applyAxisAngle(UP, head); flags.push([x + Q.x, y + Q.y, z + Q.z, r()]); fdir.push(head); } };
  for (let [sd, s, e2] of rows) {
    const g = vnoise(s * .11 + sd * 40, e2 * .2); if (r() > keep * (.80 + g * .45) * (1.08 - e2 / 90)) continue; e2 += (r() - .5) * .62; const S = s + (r() - .5) * .6, x = sd * (halfWidth(distAt(S)) + 1.2 + e2), y = T.height(x, S) - .03;
    put(x, y, -S, Math.atan2(-sd, .55) + (r() - .5) * (r() < .12 ? 4 : 1.1), .55 + r() * .4);
  }
  const nb = n; // Tribüne rechts mit Dach
  const gs = mapS(258), gx = halfWidth(distAt(gs)) + 13;
  for (let row = 0; row < 7; row++) for (let o = -20; o < 20; o += .6) if (r() < .85 * Math.min(1, keep * 1.8)) put(gx + row * .85, groundY(gs) + 5.6 + row * .62, -(gs + o), Math.atan2(-1, .3) + (r() - .5) * .7, .5);
  const ip = new Float32Array(P), iv = new Float32Array(V), ipos = new THREE.InstancedBufferAttribute(ip, 4), ivar = new THREE.InstancedBufferAttribute(iv, 4);
  const mood = { value: .3 }, light = { value: new THREE.Color(1, 1, 1) }, near = { value: 0 }, un = () => ({ ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: shared.time, mood, light, sunDir: shared.sunDir, near, cJ: { value: JACKETS }, cH: { value: HATS } }), bs = new THREE.Sphere(new THREE.Vector3(0, groundY(mapS(250)), -mapS(250)), 140);
  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); quad.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); quad.setIndex([0, 1, 2, 0, 2, 3]); quad.setAttribute('ipos', ipos); quad.setAttribute('ivar', ivar); quad.instanceCount = n; quad.boundingSphere = bs;
  const END = '#include <fog_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

  // ---- Fernbilder
  const far = new THREE.Mesh(quad, new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, alphaToCoverage: true, uniforms: { ...un(), tC: { value: pp.atlas.textures[0] }, tN: { value: pp.atlas.textures[1] } },
    vertexShader: `attribute vec4 ipos, ivar; uniform float near; varying vec2 vT; varying vec3 vR, vC, vJ, vH; varying float vO, vM; ${NOISE} ${ACT} ${COLOURS}
      #include <fog_pars_vertex>
      void main(){ vec3 C = cameraPosition - ipos.xyz; float dist = length( C ); C.y = 0.; C = normalize( C ); vec3 R = vec3( C.z, 0., - C.x ); float ph = ivar.y, h = ivar.z; vec3 a = act( ph );
        vec2 hd = vec2( sin( h ), cos( h ) ); float phi = atan( C.x * hd.y - C.z * hd.x, C.x * hd.x + C.z * hd.y ), vw = floor( abs( phi ) / .7853982 + .5 ); vM = phi < 0. ? -1. : 1.;
        float fl = step( .25, fract( ivar.x ) ), ps = fl > .5 ? 3. : a.y > .5 ? 2. : a.x > .5 ? 1. : 0.; if ( ps == 1. && fract( time * ( 1.7 + h1( ph ) ) + ph ) > .62 && dist < 60. ) ps = 1.;
        vec3 p = ipos.xyz + ( R * ( position.x * ${CW.toFixed(3)} + sin( time * 1.1 + ph * 6. ) * .015 * position.y ) + vec3( 0., position.y * ${CH.toFixed(3)} - .06, 0. ) ) * ipos.w; p.y += a.z; if ( dist < near ) p = vec3( 0., -9e3, 0. );
        vec2 u = vec2( vM > 0. ? uv.x : 1. - uv.x, uv.y ); vT = ( vec2( ps * ${VIEWS}. + vw, floor( ivar.x ) ) + clamp( u, .012, .988 ) ) / vec2( ${VIEWS * POSES}., ${NT}. );
        vR = R; vC = C; vJ = pick( h1( ph + 1.3 ) ); vH = cH[ int( h1( ph + 4.1 ) * 7.99 ) ]; vO = mix( ivar.w * .55, 1.05, smoothstep( .1, .78, position.y ) );
        vec4 mvPosition = viewMatrix * vec4( p, 1. ); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D tC, tN; varying vec2 vT; varying vec3 vR, vC, vJ, vH; varying float vO, vM; ${LIGHT}
      #include <common>
      #include <fog_pars_fragment>
      void main(){ vec4 c = texture2D( tC, vT ); float a = clamp( ( c.a - .3 ) / max( fwidth( c.a ), .02 ) + .5, 0., 1. ); if ( a < .02 ) discard; vec4 q = texture2D( tN, vT ) / max( c.a, .05 ); vec3 alb = c.rgb / max( c.a, .05 ); alb *= alb; alb *= mix( mix( vec3( 1. ), vJ, q.z ), vH, clamp( q.w, 0., 1. ) );
        vec2 n = q.xy * 2. - 1.; vec3 N = normalize( vR * n.x * vM + vec3( 0., 1., 0. ) * n.y + vC * sqrt( max( .05, 1. - dot( n, n ) ) ) ); gl_FragColor = vec4( lit( alb, N, vO ), a );
        ${END} }` })); far.frustumCulled = true; e.world.add(far);

  // ---- Schatten auf dem Schnee: Kontakt und bei Sonne ein weicher Streifen
  const sg = new THREE.InstancedBufferGeometry(); sg.index = quad.index; sg.setAttribute('position', quad.getAttribute('position')); sg.setAttribute('ipos', ipos); sg.instanceCount = nb; sg.boundingSphere = bs;
  const sh = new THREE.Mesh(sg, new THREE.ShaderMaterial({ blending: THREE.CustomBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { light, sunDir: shared.sunDir },
    vertexShader: `attribute vec4 ipos; uniform vec3 light, sunDir; varying vec2 vQ; varying float vK; void main(){ float k = smoothstep( .7, 1.2, light.r ); vK = k; vec2 d = normalize( - sunDir.xz ), o = vec2( - d.y, d.x ); vec2 q = vec2( position.x * .70, mix( - .35, mix( .35, 1.75, k ), position.y ) ); vQ = q; vec2 g = o * q.x + d * q.y; float s = ipos.x < 0. ? -1. : 1.;
      vec3 p = ipos.xyz + vec3( g.x, .05 + max( - .6, g.x * s * .44 ), g.y ); vec4 v = viewMatrix * vec4( p, 1. ), c = projectionMatrix * v; v.xyz *= 1. - min( .5, .45 / length( v.xyz ) ); vec4 n = projectionMatrix * v; gl_Position = vec4( c.xy, n.z / n.w * c.w, c.w ); }`,
    fragmentShader: `varying vec2 vQ; varying float vK; void main(){ float w = vQ.y < .35 ? .13 : .13 + .07 * smoothstep( .35, .9, vQ.y ); float st = smoothstep( w + .06, w - .05, abs( vQ.x ) ) * smoothstep( - .05, .06, vQ.y ) * smoothstep( 1.75, 1.35, vQ.y ) * vK; float ct = smoothstep( .33, .10, length( vQ * vec2( 1., 1.25 ) ) ); float a = max( st * .58, ct * .62 ); if ( a < .01 ) discard; gl_FragColor = vec4( vec3( .045, .07, .13 ), a ); }` })); sh.renderOrder = 1; far.renderOrder = 2; e.world.add(sh); // nach dem Schnee, vor den Leuten

  // ---- Nahe Figuren in 3D; die Auswahl folgt der Kamera
  const cap = { low: 16, mid: 60, high: 220 }[e.quality], RM = { low: 14, mid: 24, high: 42 }[e.quality], nearM = new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, uniforms: { ...un(), face: { value: pp.face } },
    vertexShader: `attribute vec3 p1, p2, p3, rest; attribute vec4 n1, n2, n3; attribute vec2 kind; attribute vec4 ipos, ivar; varying vec3 vN, vRe, vJ, vH, vV; varying vec2 vU, vK; varying float vO, vTy; ${NOISE} ${ACT} ${COLOURS}
      #include <fog_pars_vertex>
      void main(){ float ph = ivar.y, h = ivar.z, fl = step( .25, fract( ivar.x ) ); vec3 a = act( ph ); float cl = a.x * ( .80 + .20 * sin( time * ( 13. + h1( ph ) * 5. ) + ph * 9. ) ), up = a.y * ( .90 + .10 * sin( time * 6.3 + ph * 5. ) ); if ( fl > .5 ){ cl = 0.; up = 0.; } float id = 1. - cl - up;
        vec3 p, N; if ( fl > .5 ){ p = p3; N = n3.xyz; } else { p = position * id + p1 * cl + p2 * up; N = normal * id + n1.xyz * cl + n2.xyz * up; } p.xz += vec2( sin( time * .8 + ph * 7. ), sin( time * .63 + ph * 3. ) ) * .02 * p.y;
        mat2 m = mat2( cos( h ), - sin( h ), sin( h ), cos( h ) ); p.xz = m * p.xz; N.xz = m * N.xz; vN = N; vU = uv; vK = kind; vRe = rest; vTy = floor( ivar.x ); vJ = pick( h1( ph + 1.3 ) ); vH = cH[ int( h1( ph + 4.1 ) * 7.99 ) ]; vO = mix( ivar.w * .6, 1.05, smoothstep( .15, 1.5, rest.y ) );
        p = ipos.xyz + p * ipos.w; p.y += a.z; vV = cameraPosition - p; vec4 mvPosition = viewMatrix * vec4( p, 1. ); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D face; varying vec3 vN, vRe, vJ, vH, vV; varying vec2 vU, vK; varying float vO, vTy; ${NOISE} ${CLOTH} ${LIGHT}
      #include <common>
      #include <fog_pars_fragment>
      void main(){ int k = int( vK.x + .5 ); vec3 N = normalize( vN ); if ( ! gl_FrontFacing ) N = - N; vec2 mk; vec3 c = cloth( k, vRe, floor( vTy + .5 ), texture2D( face, vU ).rgb, mk ) * vK.y; c *= mix( mix( vec3( 1. ), vJ, mk.x ), vH, mk.y ); if ( ! gl_FrontFacing ) c *= .25;
        if ( k == 1 || k == 3 ){ vec3 q = vRe * vec3( 17., 11., 17. ); float b = vn( q ), e = .12; N = normalize( N - ( vec3( vn( q + vec3( e, 0., 0. ) ), vn( q + vec3( 0., e, 0. ) ), vn( q + vec3( 0., 0., e ) ) ) - b ) / e * .30 ); }
        vec3 o = lit( c, N, vO ); float f = pow( 1. - max( 0., dot( N, normalize( vV ) ) ), 4. ); o += light.g * f * ( k == 0 ? .05 : .035 ) * vO; gl_FragColor = vec4( o, 1. );
        ${END} }` });
  const inst = pp.geo.map(g => { const q = new THREE.InstancedBufferGeometry(); q.index = g.index; for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4), b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); a.setUsage(THREE.DynamicDrawUsage); b.setUsage(THREE.DynamicDrawUsage); q.setAttribute('ipos', a); q.setAttribute('ivar', b); q.instanceCount = 0; const m = new THREE.Mesh(q, nearM); m.frustumCulled = false; m.visible = false; m.renderOrder = 2; e.world.add(m); return { q, a, b, m }; });
  const last = new THREE.Vector3(1e9, 0, 0), dist = new Float32Array(n);
  far.onBeforeRender = (_r, _s, cam) => { if (cam !== e.camera) return; const c = e.camera.position; if (last.distanceToSquared(c) < .5) return; last.copy(c); const hit: number[] = [], R2 = RM * RM;
    for (let i = 0; i < n; i++) { const dx = ip[i * 4] - c.x, dy = ip[i * 4 + 1] + 1 - c.y, dz = ip[i * 4 + 2] - c.z, d = dist[i] = dx * dx + dy * dy + dz * dz; if (d < R2) hit.push(i); }
    let lim = RM; if (hit.length > cap) { hit.sort((a, b) => dist[a] - dist[b]); lim = Math.sqrt(dist[hit[cap]]); hit.length = cap; } near.value = hit.length ? lim : 0; const k = new Array(NT).fill(0);
    for (const i of hit) { const t = Math.floor(iv[i * 4]), o = inst[t], j = k[t]++; for (let q = 0; q < 4; q++) { o.a.array[j * 4 + q] = ip[i * 4 + q]; o.b.array[j * 4 + q] = iv[i * 4 + q]; } } inst.forEach((o, t) => { o.q.instanceCount = k[t]; o.m.visible = k[t] > 0; o.a.needsUpdate = o.b.needsUpdate = true; }); };

  // ---- Fahnen mit Stange, in der Hand gehalten
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 64; const c = cv.getContext('2d')!;
  const F: [string[], number][] = [[['#111', '#c8102e', '#f2c500'], 0], [['#c8102e', '#f4f4f4', '#c8102e'], 0], [['#f4f4f4', '#0b4ea2', '#c8102e'], 4], [['#f4f4f4', '#dc143c'], 0], [['#ba0c2f'], 1], [['#f4f4f4'], 2], [['#f4f4f4'], 3], [['#0a5ca8', '#f4f4f4'], 0]]; // zuletzt Vereinsfarben
  F.forEach(([co, x], i) => { co.forEach((k, j) => { c.fillStyle = k; c.fillRect(i * 96, j * 64 / co.length, 96, 64 / co.length + 1); }); const X = i * 96; if (x === 1) { c.fillStyle = '#fff'; c.fillRect(X + 26, 0, 18, 64); c.fillRect(X, 23, 96, 18); c.fillStyle = '#00205b'; c.fillRect(X + 31, 0, 8, 64); c.fillRect(X, 28, 96, 8); } if (x === 2) { c.fillStyle = '#003580'; c.fillRect(X + 27, 0, 17, 64); c.fillRect(X, 23, 96, 18); } if (x === 4) { c.fillStyle = '#c8102e'; c.fillRect(X + 17, 9, 18, 26); c.fillStyle = '#0b4ea2'; c.fillRect(X + 18, 10, 16, 23); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(X + 18, 31); c.lineTo(X + 26, 16); c.lineTo(X + 34, 31); c.fill(); } if (x === 3) { c.fillStyle = '#bc002d'; c.beginPath(); c.arc(X + 48, 32, 18, 0, 7); c.fill(); } });
  const ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace; ft.anisotropy = 4; const fg = new THREE.InstancedBufferGeometry(), cl = new THREE.PlaneGeometry(1, 1, 14, 4), po = new THREE.CylinderGeometry(.012, .012, 1, 5, 1, true); cl.translate(.5, 0, 0);
  { const a = cl.attributes.position, b = po.attributes.position, q = new Float32Array((a.count + b.count) * 3), w = new Float32Array(a.count + b.count).fill(1, a.count), u = new Float32Array((a.count + b.count) * 2), ix = [...cl.index!.array, ...Array.from(po.index!.array, i => i + a.count)]; for (let i = 0; i < a.count; i++) { q.set([a.getX(i), a.getY(i), 0], i * 3); u.set([cl.attributes.uv.getX(i), cl.attributes.uv.getY(i)], i * 2); } for (let i = 0; i < b.count; i++) q.set([b.getX(i), b.getY(i), b.getZ(i)], (a.count + i) * 3); fg.setAttribute('position', new THREE.BufferAttribute(q, 3)); fg.setAttribute('pole', new THREE.BufferAttribute(w, 1)); fg.setAttribute('uv', new THREE.BufferAttribute(u, 2)); fg.setIndex(ix); }
  fg.setAttribute('ipos', new THREE.InstancedBufferAttribute(new Float32Array(flags.flat()), 4)); fg.setAttribute('idir', new THREE.InstancedBufferAttribute(new Float32Array(fdir), 1)); fg.instanceCount = flags.length; fg.boundingSphere = bs;
  const fm = new THREE.Mesh(fg, new THREE.ShaderMaterial({ fog: true, side: THREE.DoubleSide, uniforms: { ...un(), t: { value: ft } },
    vertexShader: `attribute vec4 ipos; attribute float pole; attribute float idir; uniform float time, mood; varying vec2 vT; varying vec3 vN; varying float vP;
      #include <fog_pars_vertex>
      void main(){ float k = ipos.w * 60., a = sin( time * ( 1.5 + ipos.w ) * ( .6 + mood ) + k ) * ( .16 + .5 * mood ), L = .78 + .3 * fract( ipos.w * 7. ), H = L * .66; vec3 p, N = vec3( 0., 0., 1. ); vP = pole;
        if ( pole > .5 ){ p = vec3( position.x, position.y * 1.55 + .52, position.z ); N = normalize( vec3( position.x, 0., position.z ) ); } else { float x = position.x, f = x * 6. - time * 7. + k + position.y * .9; p = vec3( x * L * .93 + .012, 1.27 - H * .5 + position.y * H - x * x * .10, sin( f ) * .075 * x ); N = normalize( vec3( - cos( f ) * .45 * x, .1, 1. ) ); }
        mat2 r = mat2( cos( a ), sin( a ), - sin( a ), cos( a ) ); p.xy = r * p.xy; N.xy = r * N.xy; float h = idir + a * .5; mat2 m = mat2( cos( h ), - sin( h ), sin( h ), cos( h ) ); p.xz = m * p.xz; N.xz = m * N.xz; vN = N; vT = vec2( ( clamp( uv.x, .02, .98 ) + floor( ipos.w * ${F.length - .001} ) ) / ${F.length}., uv.y );
        vec4 mvPosition = viewMatrix * vec4( ipos.xyz + p, 1. ); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D t; varying vec2 vT; varying vec3 vN; varying float vP; ${LIGHT}
      #include <common>
      #include <fog_pars_fragment>
      void main(){ vec3 N = normalize( vN ); if ( ! gl_FrontFacing ) N = - N; vec3 c = vP > .5 ? vec3( .45, .42, .38 ) : texture2D( t, vT ).rgb * .8; vec3 o = lit( c, N, .95 ) + ( vP > .5 ? vec3( 0. ) : lit( c, - N, 0. ) * .35 ); gl_FragColor = vec4( o, 1. );
        ${END} }` })); fm.frustumCulled = true; fm.userData.own = [ft]; fm.renderOrder = 2; e.world.add(fm);
  return { mood, light, count: n };
}
const UP = new THREE.Vector3(0, 1, 0);
/** Weiches Rauschen für Lücken und Grüppchen auf den Rängen. */
function vnoise(x: number, y: number) { const h = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); }, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, s = (t: number) => t * t * (3 - 2 * t), a = h(i, j) + (h(i + 1, j) - h(i, j)) * s(u), b = h(i, j + 1) + (h(i + 1, j + 1) - h(i, j + 1)) * s(u); return a + (b - a) * s(v); }
