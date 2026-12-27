import * as THREE from 'three';
import { distAt, groundY, halfWidth, inrunAt } from '../hill';
import { rng } from '../wind';
import { ASSET, shared, type Engine } from './engine';
import { BANKS, bankHeight, type Terrain } from './terrain';

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

/** Freizuhaltende Flächen: Schanze, Ränge, Schrägaufzug, Gebäude. */
export function cleared(x: number, s: number): boolean {
  if (s < -135 && Math.hypot(x, s + 135) > 16) return false;
  const ax = Math.abs(x);
  if (s < 0) return ax < 19 || (x > 0 && x < 24);
  if (s < 400) {
    const hw = halfWidth(distAt(s)), side = x < 0 ? BANKS.left : BANKS.right; let m = hw + 9 + Math.min(1, s / 60) * 3; if (s > side.s0 - 12 && s < side.s1 + 16) m = hw + side.width + 7;
    if (s > 300) m += (s - 300) * .5; if (x > 0 && s < 215) m = Math.max(m, 27 + s * .06); return ax < m;
  }
  return ax < 90 && s < 470;
}

export async function buildForest(e: Engine, T: Terrain) {
  const tl = new THREE.TextureLoader(), [map, nor] = await Promise.all([tl.loadAsync(ASSET('fir.webp')), tl.loadAsync(ASSET('fir_n.webp'))]);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = nor.anisotropy = 4;
  const r = rng(77), R = e.q.treeDist, HT = [19.2, 14.4, 14.9], cells = new Map<string, number[][]>(), C = 130; let n = 0;
  for (let k = 0; k < e.q.trees * 9 && n < e.q.trees; k++) {
    // dichter nahe der Schanze
    const a = r() * Math.PI * 2, d = R * Math.pow(r(), .74), s = 120 + Math.sin(a) * d * 1.15, x = Math.cos(a) * d;
    if (cleared(x, s)) continue; const f = T.forest(x, s), edge = Math.abs(x) < 110 && s > -160 && s < 330 ? .55 : 0;
    if (Math.max(f, edge) < .3 + r() * .5) continue;
    const v = r() < .55 ? 0 : r() < .75 ? 1 : 2, sc = (.95 + r() * .75) * (v ? 1.25 : 1) * (r() < .16 ? .55 : 1), h = HT[v] * sc, sink = h * (.16 + r() * .17) * (v === 2 ? .7 : 1);
    const y = T.height(x, s) - sink; if (s < 5 && s > -125 && Math.abs(x) < 30 && y + h > inrunAt(-s).y - 4) continue;
    const key = Math.floor(x / C) + ',' + Math.floor(s / C); (cells.get(key) ?? cells.set(key, []).get(key)!).push([x, y, -s, h, v, r() * 4, (.70 + r() * .36) * (.82 + .3 * (Math.sin(x * .021 + s * .013) * Math.sin(s * .017 - x * .009) + 1) * .5)]); n++;
  }
  const VS = (shadow: boolean) => `
    vec3 rt = ${shadow ? 'normalize( cross( vec3( 0., 1., 0. ), uSun ) )' : 'normalize( vec3( cameraPosition.z - ipos.z, 0., ipos.x - cameraPosition.x ) )'};
    ${shadow ? '' : 'rt = normalize( mix( rt, normalize( vec3( uRight.x, 0., uRight.z ) ), .35 ) );'}
    vec3 fw = cross( rt, vec3( 0., 1., 0. ) ); float az = atan( fw.x, fw.z ) / 1.5707963 + ivar.y; float fr = mod( floor( az + .5 ), 4. );
    float W = ipos.w / 3.; float sway = sin( uTime * 1.1 + ipos.x * .13 + ipos.z * .09 ) * position.y * position.y * length( uWind ) * .06;
    vec3 transformed = ipos.xyz + rt * ( position.x * W + sway ) + vec3( 0., position.y * ipos.w, 0. ) ${shadow ? '' : '+ fw * position.y * .0'};
    vT = vec2( ( uv.x * .985 + .0075 + fr ) / 4., 1. - ( ivar.x + 1. - uv.y * .997 ) / 3. );`;
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaToCoverage: e.q.msaa > 0 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uSun: shared.sunDir, uTime: shared.time, uWind: shared.wind, uRight: shared.camRight, tm: { value: map }, tn: { value: nor }, uWet: shared.wet });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ipos; attribute vec3 ivar; uniform vec3 uSun, uRight; uniform float uTime; uniform vec2 uWind; varying vec2 vT; varying vec3 vR, vF; varying float vTint, vH;')
      .replace('#include <begin_vertex>', VS(false) + 'vR = normalize( mat3( viewMatrix ) * rt ); vF = normalize( mat3( viewMatrix ) * fw ); vTint = ivar.z; vH = position.y;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n#define A2C ' + (e.q.msaa > 0) + '\nvarying vec2 vT; varying vec3 vR, vF; varying float vTint, vH; uniform sampler2D tm, tn; uniform vec3 uSun; uniform float uWet;')
      .replace('#include <map_fragment>', `vec4 t = texture2D( tm, vT ); float lod = clamp( length( fwidth( vT * vec2( 1024., 2304. ) ) ) * .5 - 1., 0., 6. ); float ta = t.a * ( 1. + lod * .30 ); diffuseColor.a = A2C ? clamp( ( ta - .42 ) / max( fwidth( ta ), .001 ) + .5, 0., 1. ) : step( .42, ta ); if ( diffuseColor.a < .02 ) discard; vec3 tc = pow( t.rgb, vec3( 1.2 + uWet * .3 ) ); float tl = dot( tc, vec3( .3, .59, .11 ) ); tc = mix( tc * vec3( .80, .98, .74 ), tc * vec3( 1.1, 1.13, 1.17 ), smoothstep( .05, .32, tl ) ); diffuseColor.rgb = tc * vTint * mix( .55, 1.08, smoothstep( .12, .8, vH ) ) * ( 1. - uWet * .28 );`)
      .replace('#include <normal_fragment_maps>', 'vec3 q = texture2D( tn, vT ).xyz * 2. - 1.; vec3 up = normalize( ( viewMatrix * vec4( 0., 1., 0., 0. ) ).xyz ); normal = normalize( vR * q.x + up * ( q.y * .8 + .25 ) + vF * q.z );')
      .replace('#include <opaque_fragment>', 'float tr = pow( max( dot( -normalize( vViewPosition ), normalize( ( viewMatrix * vec4( uSun, 0. ) ).xyz ) ), 0. ), 6. ); outgoingLight *= 1. + tr * .8;\n#include <opaque_fragment>');
  };
  const depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uSun: shared.sunDir, uTime: { value: 0 }, uWind: { value: new THREE.Vector2() }, tm: { value: map } },
    vertexShader: 'attribute vec4 ipos; attribute vec3 ivar; uniform vec3 uSun; uniform float uTime; uniform vec2 uWind; varying vec2 vT; void main(){' + VS(true) + ' gl_Position = projectionMatrix * viewMatrix * vec4( transformed, 1. ); }',
    fragmentShader: 'varying vec2 vT; uniform sampler2D tm; void main(){ if ( texture2D( tm, vT ).a < .4 ) discard; gl_FragColor = vec4( 1. ); }' });
  for (const l of cells.values()) {
    const g = quad(), p = new Float32Array(l.length * 4), v = new Float32Array(l.length * 3), b = new THREE.Box3();
    l.forEach((t, i) => { p.set(t.slice(0, 4), i * 4); v.set(t.slice(4), i * 3); b.expandByPoint(new THREE.Vector3(t[0], t[1], t[2])); b.expandByPoint(new THREE.Vector3(t[0], t[1] + t[3], t[2])); });
    g.setAttribute('ipos', new THREE.InstancedBufferAttribute(p, 4)); g.setAttribute('ivar', new THREE.InstancedBufferAttribute(v, 3)); g.instanceCount = l.length;
    g.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 6; g.boundingBox = b;
    const m = new THREE.Mesh(g, mat); m.customDepthMaterial = depth; m.castShadow = Math.abs(g.boundingSphere.center.x) < 260 && Math.abs(g.boundingSphere.center.z + 105) < 280; e.scene.add(m);
  }
  return n;
}

/** Publikum auf den Rängen: Pose, Hüpfen und Fahnen folgen der Stimmung (0..1). */
export async function buildCrowd(e: Engine, T: Terrain) {
  const map = await new THREE.TextureLoader().loadAsync(ASSET('crowd.webp')); map.colorSpace = THREE.SRGBColorSpace;
  const r = rng(5), P: number[] = [], V: number[] = [], flags: number[][] = []; let n = 0;
  const rows: [number, number, number, number][] = []; // Seite, s, Abstand, Reihe
  for (const [sd, b] of [[-1, BANKS.left], [1, BANKS.right]] as const) for (let e2 = 3.2, k = 0; e2 < b.width - 1; e2 += 1.05, k++) for (let s = b.s0 + 3; s < b.s1 - 2; s += .62) rows.push([sd, s, e2, k]);
  const total = rows.length, keep = Math.min(1, e.q.crowd / total);
  for (let [sd, s, e2] of rows) {
    if (r() > keep * (1.15 - e2 / 60)) continue; e2 += (r() - .5) * .55; const S = s + (r() - .5) * .75, hw = halfWidth(distAt(S)) + 1.2, x = sd * (hw + e2), y = groundY(S) + bankHeight(e2) - .18;
    P.push(x, y, -S, .92 + r() * .16); V.push(Math.floor(r() * 12), r() * 100, .45 + r() * r() * .75); n++; if (r() < .012) flags.push([x, y + 1.7, -S, r()]);
  }
  // Tribüne rechts mit Dach
  for (let row = 0; row < 7; row++) for (let s = 238; s < 278; s += .6) { if (r() > .85 * Math.min(1, keep * 1.8)) continue; P.push(35 + row * .85, groundY(258) + 5.6 + row * .62, -s, .95); V.push(Math.floor(r() * 12), r() * 100, .55); n++; }
  const g = quad(); g.setAttribute('ipos', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('ivar', new THREE.InstancedBufferAttribute(new Float32Array(V), 3)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -120, -250), 120);
  const mood = { value: .3 }, light = { value: new THREE.Color(1, 1, 1) };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), t: { value: map }, time: shared.time, mood, light },
    vertexShader: `attribute vec4 ipos; attribute vec3 ivar; uniform float time, mood; varying vec2 vT; varying float vL, vS;
      #include <fog_pars_vertex>
      void main(){ vec3 rt = normalize( vec3( cameraPosition.z - ipos.z, 0., ipos.x - cameraPosition.x ) ); float ph = ivar.y, ex = fract( ph * 7.31 );
        float on = step( ex, mood * 1.05 ); float beat = time * ( 1.6 + fract( ph * 3.7 ) ); float ps = on * ( 1. + floor( mod( beat + ph, 3. ) ) );
        float hop = on * abs( sin( beat * 3.6 + ph ) ) * .16 * smoothstep( .3, 1., mood );
        float c = ivar.x * 4. + ps; vec2 cell = vec2( mod( c, 8. ), floor( c / 8. ) );
        vec3 p = ipos.xyz + rt * position.x * 1.31 * ipos.w + vec3( 0., ( position.y * 2.3 - .1 ) * ipos.w + hop, 0. );
        vT = vec2( ( cell.x + uv.x * .98 + .01 ) / 8., 1. - ( cell.y + 1. - uv.y * .99 ) / 6. ); vL = ivar.z * mix( .42, 1.12, smoothstep( 0., .75, position.y ) ); vS = fract( ph * 5.13 );
        vec4 mvPosition = viewMatrix * vec4( p, 1. ); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform sampler2D t; uniform vec3 light; varying vec2 vT; varying float vL, vS;
      #include <common>
      #include <fog_pars_fragment>
      void main(){ vec4 c = texture2D( t, vT ); if ( c.a < .45 ) discard; float l = dot( c.rgb, vec3( .3, .59, .11 ) ); float skin = smoothstep( .02, .1, c.r - c.b ) * smoothstep( .12, .3, l ) * step( c.b, c.g ); c.rgb = mix( mix( vec3( l ), c.rgb, .30 + .45 * vS ), c.rgb, skin * .8 ); c.rgb *= mix( vec3( .82, .9, 1.08 ), vec3( 1. ), vS ); gl_FragColor = vec4( c.rgb * light * vL, 1. );
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })); m.frustumCulled = true; e.scene.add(m);

  // Fahnen
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 48; const c = cv.getContext('2d')!;
  const F: [string[], boolean][] = [[['#111', '#d00', '#fc0'], false], [['#e2001a', '#fff', '#e2001a'], false], [['#fff', '#005da4', '#e2001a'], false], [['#fff', '#fff', '#dc143c', '#dc143c'], false], [['#fff', '#0a6cc8'], false]];
  F.forEach(([co], i) => co.forEach((k, j) => { c.fillStyle = k; c.fillRect(i * 64, j * 48 / co.length, 64, 48 / co.length + 1); }));
  const ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace; const fg = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1, 8, 2); pl.translate(.5, 0, 0); fg.index = pl.index; fg.setAttribute('position', pl.attributes.position); fg.setAttribute('uv', pl.attributes.uv);
  fg.setAttribute('ipos', new THREE.InstancedBufferAttribute(new Float32Array(flags.flat()), 4)); fg.instanceCount = flags.length; fg.boundingSphere = g.boundingSphere;
  e.scene.add(new THREE.Mesh(fg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: ft }, time: shared.time, mood, light },
    vertexShader: `attribute vec4 ipos; uniform float time, mood; varying vec2 vT; varying float s; void main(){ float k = ipos.w * 60.; float a = sin( time * 2.4 + k ) * .5 * ( .3 + mood ); vec3 p = position * vec3( 1.5, .95, 1. ); float w = sin( position.x * 5. - time * 8. + k ) * .13 * position.x; s = .85 + w * 1.4; p.y += 1.25 + w * .5; p.xy = mat2( cos( a ), sin( a ), -sin( a ), cos( a ) ) * p.xy; p.z += w; vT = vec2( ( uv.x + floor( ipos.w * 5. ) ) / 5., uv.y ); gl_Position = projectionMatrix * viewMatrix * vec4( ipos.xyz + p, 1. ); }`,
    fragmentShader: `uniform sampler2D t; uniform vec3 light; varying vec2 vT; varying float s; void main(){ gl_FragColor = vec4( texture2D( t, vT ).rgb * light * s, 1. );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })));
  return { mood, light, count: n };
}
