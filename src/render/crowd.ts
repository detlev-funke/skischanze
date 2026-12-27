import * as THREE from 'three';
import { banks, distAt, groundY, halfWidth, mapS } from '../hill';
import { rng } from '../wind';
import { shared, type Engine } from './engine';
import { bankHeight, type Terrain } from './terrain';

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, 0, .5, 0, 0, .5, 1, 0, -.5, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };

/** Publikum auf den Rängen: Pose, Hüpfen und Fahnen folgen der Stimmung (0..1). */
export async function buildCrowd(e: Engine, T: Terrain) {
  const map = await e.load('crowd.webp', { srgb: true }), B = banks();
  const r = rng(5), P: number[] = [], V: number[] = [], flags: number[][] = []; let n = 0;
  const rows: [number, number, number, number][] = []; // Seite, s, Abstand, Reihe
  for (const [sd, b] of [[-1, B.left], [1, B.right]] as const) for (let e2 = 3.2, k = 0; e2 < b.width - 1; e2 += 1.05, k++) for (let s = b.s0 + 3; s < b.s1 - 2; s += .62) rows.push([sd, s, e2, k]);
  const total = rows.length, keep = Math.min(1, e.q.crowd / total);
  for (let [sd, s, e2] of rows) {
    if (r() > keep * (1.15 - e2 / 60)) continue; e2 += (r() - .5) * .55; const S = s + (r() - .5) * .75, hw = halfWidth(distAt(S)) + 1.2, x = sd * (hw + e2), y = groundY(S) + bankHeight(e2) - .18;
    P.push(x, y, -S, .92 + r() * .16); V.push(Math.floor(r() * 12), r() * 100, .45 + r() * r() * .75); n++; if (r() < .012) flags.push([x, y + 1.7, -S, r()]);
  }
  // Tribüne rechts mit Dach
  const gs = mapS(258), gx = halfWidth(distAt(gs)) + 13;
  for (let row = 0; row < 7; row++) for (let o = -20; o < 20; o += .6) { if (r() > .85 * Math.min(1, keep * 1.8)) continue; P.push(gx + row * .85, groundY(gs) + 5.6 + row * .62, -(gs + o), .95); V.push(Math.floor(r() * 12), r() * 100, .55); n++; }
  const g = quad(); g.setAttribute('ipos', new THREE.InstancedBufferAttribute(new Float32Array(P), 4)); g.setAttribute('ivar', new THREE.InstancedBufferAttribute(new Float32Array(V), 3)); g.instanceCount = n; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, groundY(mapS(250)), -mapS(250)), 130);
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
  })); m.frustumCulled = true; e.world.add(m);

  // Fahnen
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 48; const c = cv.getContext('2d')!;
  const F: [string[], boolean][] = [[['#111', '#d00', '#fc0'], false], [['#e2001a', '#fff', '#e2001a'], false], [['#fff', '#005da4', '#e2001a'], false], [['#fff', '#fff', '#dc143c', '#dc143c'], false], [['#fff', '#0a6cc8'], false]];
  F.forEach(([co], i) => co.forEach((k, j) => { c.fillStyle = k; c.fillRect(i * 64, j * 48 / co.length, 64, 48 / co.length + 1); }));
  const ft = new THREE.CanvasTexture(cv); ft.colorSpace = THREE.SRGBColorSpace; const fg = new THREE.InstancedBufferGeometry(), pl = new THREE.PlaneGeometry(1, 1, 8, 2); pl.translate(.5, 0, 0); fg.index = pl.index; fg.setAttribute('position', pl.attributes.position); fg.setAttribute('uv', pl.attributes.uv);
  fg.setAttribute('ipos', new THREE.InstancedBufferAttribute(new Float32Array(flags.flat()), 4)); fg.instanceCount = flags.length; fg.boundingSphere = g.boundingSphere;
  e.world.add(new THREE.Mesh(fg, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: ft }, time: shared.time, mood, light },
    vertexShader: `attribute vec4 ipos; uniform float time, mood; varying vec2 vT; varying float s; void main(){ float k = ipos.w * 60.; float a = sin( time * 2.4 + k ) * .5 * ( .3 + mood ); vec3 p = position * vec3( 1.5, .95, 1. ); float w = sin( position.x * 5. - time * 8. + k ) * .13 * position.x; s = .85 + w * 1.4; p.y += 1.25 + w * .5; p.xy = mat2( cos( a ), sin( a ), -sin( a ), cos( a ) ) * p.xy; p.z += w; vT = vec2( ( uv.x + floor( ipos.w * 5. ) ) / 5., uv.y ); gl_Position = projectionMatrix * viewMatrix * vec4( ipos.xyz + p, 1. ); }`,
    fragmentShader: `uniform sampler2D t; uniform vec3 light; varying vec2 vT; varying float s; void main(){ gl_FragColor = vec4( texture2D( t, vT ).rgb * light * s, 1. );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })));
  return { mood, light, count: n };
}
