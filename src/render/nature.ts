import * as THREE from 'three';
import { H, INRUN_LEN, PROFILE_END, banks, distAt, halfWidth, inrunAt, mapS, slopeAt } from '../hill';
import { rng } from '../wind';
import { shared, type Engine } from './engine';
import { type Terrain } from './terrain';

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

/** Freizuhaltende Flächen: Schanze, Ränge, Schrägaufzug, Gebäude. */
export function cleared(x: number, s: number): boolean {
  const top = -INRUN_LEN * .97 - 20; if (s < top && Math.hypot(x, s - top) > 16) return false;
  const ax = Math.abs(x);
  if (s < 0) return ax < 19 || (x * H.lift > 0 && ax < 24);
  const B = banks(); if (s < PROFILE_END + 25) {
    const hw = halfWidth(distAt(s)), side = x < 0 ? B.left : B.right; let m = hw + 9 + Math.min(1, s / 60) * 3; if (s > side.s0 - 12 && s < side.s1 + 16) m = hw + side.width + 7;
    const s3 = mapS(300); if (s > s3) m += (s - s3) * .5; if (x * H.judges.side > 0 && Math.abs(s - slopeAt(H.judges.w).s) < 16) m = Math.max(m, H.judges.off + 12); if (x * H.lift > 0 && s < mapS(215)) m = Math.max(m, 27 + s * .06); return ax < m;
  }
  return ax < 90 && s < PROFILE_END + 95;
}

export async function buildForest(e: Engine, T: Terrain) {
  const [map, nor] = await Promise.all([e.load('fir.webp', { srgb: true }), e.load('fir_n.webp')]);
  const r = rng(77), R = e.q.treeDist, HT = [19.2, 14.4, 14.9], cells = new Map<string, number[][]>(), C = 130; let n = 0;
  for (let k = 0; k < e.q.trees * 9 && n < e.q.trees; k++) {
    // dichter nahe der Schanze
    const a = r() * Math.PI * 2, d = R * Math.pow(r(), .74), s = 120 + Math.sin(a) * d * 1.15, x = Math.cos(a) * d;
    if (cleared(x, s)) continue; const f = T.forest(x, s), edge = Math.abs(x) < 110 && s > -160 && s < 330 ? .55 : 0;
    if (Math.max(f, edge) < .3 + r() * .5) continue;
    const v = r() < .55 ? 0 : r() < .75 ? 1 : 2, sc = (.95 + r() * .75) * (v ? 1.25 : 1) * (r() < .16 ? .55 : 1), h = HT[v] * sc, sink = h * (.16 + r() * .17) * (v === 2 ? .7 : 1);
    const y = T.height(x, s) - sink; if (s < 5 && s > -INRUN_LEN - 7 && Math.abs(x) < 30 && y + h > inrunAt(-s).y - 4) continue;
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
    const m = new THREE.Mesh(g, mat); m.customDepthMaterial = depth; m.castShadow = Math.abs(g.boundingSphere.center.x) < 260 && Math.abs(g.boundingSphere.center.z + 105) < 280; e.world.add(m);
  }
  return n;
}

