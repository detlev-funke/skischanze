import * as THREE from 'three';
import { FALL_LINE, OUTRUN_END, distAt, groundY, halfWidth, slopeAt } from '../hill';
import type { Weather } from '../types';
import { shared, type Engine } from './engine';

const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
// Abstand zum Bild dahinter, damit Teilchen weich im Schnee verschwinden. Ausgabe vormultipliziert und halbiert (heller als 1 möglich).
const SOFT = `uniform highp sampler2D tD; uniform vec2 px, nf; varying highp float vZ; float soft( float k ){ highp float z = texture2D( tD, gl_FragCoord.xy * px ).r; z = nf.x * nf.y / ( nf.y - z * ( nf.y - nf.x ) ); return clamp( ( z - vZ ) * k, 0., 1. ); }`;

/** Schneefall und Regen in drei Tiefenstaffeln um die Kamera, dazu Schneestaub: Landung, Bremsen, Anlaufspur, Schneefahnen im Sturm. */
export class Fx {
  private flakes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private dust: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private N: number; private p: Float32Array; private v: Float32Array; private s: Float32Array; private i = 0; private alive = 0; private last = new THREE.Vector3(); private vel = new THREE.Vector3(); private storm = 0; private wx: Weather | null = null; private rate = 0;
  constructor(private e: Engine) {
    const soft = { tD: e.particles.depth, px: e.particles.px, nf: { value: new THREE.Vector2() } }, blend = { transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const n = e.q.flakes, g = quad(), r = new Float32Array(n * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute('rnd', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = 0;
    this.flakes = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...blend, uniforms: { ...soft, time: shared.time, wind: { value: new THREE.Vector3() }, rain: { value: 0 }, ppx: { value: .002 }, col: { value: new THREE.Color() }, cv: { value: new THREE.Vector3() }, sun: shared.sunDir },
      vertexShader: `attribute vec4 rnd; uniform highp float time; uniform float rain, ppx; uniform vec3 wind, cv; varying vec3 q; varying float a; varying highp float vZ;
        void main(){ float lay = fract( rnd.w * 57.31 ), B = lay < .3 ? 9. : lay < .72 ? 24. : 62.; float fall = mix( 1.1 + rnd.w * 1.1, 9. + rnd.w * 3., rain ); vec3 vel = wind * ( .8 + .4 * rnd.w ) - vec3( 0., fall, 0. );
          highp vec3 p = rnd.xyz * B + vel * time + ( 1. - rain ) * vec3( sin( time * 1.7 + rnd.w * 400. ), .4 * sin( time * 2.3 + rnd.x * 90. ), cos( time * 1.4 + rnd.w * 300. ) ) * .22;
          p = mod( p - cameraPosition, B ) - B * .5; float d = length( p ); vec3 rel = vel - cv; float sp = length( rel ), len = min( sp * mix( .0045, .02, rain ), mix( .16, .6, rain ) ); vec3 dir = rel / max( sp, .01 ), side = normalize( cross( dir, p / max( d, .01 ) ) );
          // sehr nahe Flocken liegen außerhalb der Schärfe: groß, weich, blass; sehr ferne stehen für Schwaden
          float near = ( 1. - rain ) * max( 0., 1.6 - d ), w0 = mix( .006 + rnd.y * .008, .003, rain ) * ( B > 40. ? mix( 3., 2., rain ) : 1. ), w1 = w0 + near * .006, w = max( w1, d * ppx * .8 ); vec3 off = side * position.x * w + dir * position.y * ( len * .5 + w ); q = vec3( position.xy, ( len * .5 + w ) / w );
          a = ( 1. - smoothstep( B * .34, B * .5, d ) ) * smoothstep( mix( .3, .8, rain ), mix( .7, 2.4, rain ), d ) * mix( 1., .45, rain ) * w0 / w1 * clamp( 1.6 * w0 / max( d * ppx * .8, 1e-5 ), .22, 1. ) / ( 1. + ( 1. - rain ) * len / ( w * 14. ) );
          vec4 m = viewMatrix * vec4( cameraPosition + p + off, 1. ); vZ = -m.z; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform vec3 col; varying vec3 q; varying float a; ${SOFT} void main(){ float k = a * ( 1. - smoothstep( .1, 1., length( vec2( q.x, max( 0., abs( q.y ) * q.z - q.z + 1. ) ) ) ) ); k *= soft( 4. ); if ( k < .004 ) discard; gl_FragColor = vec4( col * .5 * k, k ); }`,
    })); this.flakes.frustumCulled = false; this.flakes.renderOrder = 20; e.fxScene.add(this.flakes);
    // Staub: Platten zur Kamera mit Rauschen, p = Ort + Größe, v = Geschwindigkeit + Leben, s = Lebensdauer, Zufall, Dichte
    const N = this.N = e.quality === 'low' ? 260 : e.quality === 'mid' ? 520 : 900, d = quad(); this.p = new Float32Array(N * 4); this.v = new Float32Array(N * 4); this.s = new Float32Array(N * 3); d.setAttribute('ip', new THREE.InstancedBufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage)); d.setAttribute('iv', new THREE.InstancedBufferAttribute(this.v, 4).setUsage(THREE.DynamicDrawUsage)); d.setAttribute('is', new THREE.InstancedBufferAttribute(this.s, 3).setUsage(THREE.DynamicDrawUsage)); d.instanceCount = N;
    this.dust = new THREE.Mesh(d, new THREE.ShaderMaterial({
      ...blend, uniforms: { ...soft, amb: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sun: shared.sunDir, ppx: { value: .002 } },
      vertexShader: `attribute vec4 ip, iv; attribute vec3 is; uniform vec3 sun; uniform float ppx; varying vec2 q; varying vec3 k; varying float sd, fw; varying vec2 ls; varying highp float vZ;
        void main(){ if ( iv.w <= 0. ){ gl_Position = vec4( 2., 2., 2., 1. ); return; } vec3 vd = normalize( ip.xyz - cameraPosition ), r = normalize( cross( vd, vec3( 0., 1., 0. ) ) ), u = cross( r, vd ); float a = 1. - iv.w, grain = step( ip.w, .05 ), dist = distance( ip.xyz, cameraPosition ), sz = max( ip.w * mix( .45 + 1.5 * sqrt( a ), 1., grain ), dist * ppx * .7 );
          float an = is.y * 6.28 + a * ( is.y - .5 ) * 1.5; vec2 c = mat2( cos( an ), sin( an ), -sin( an ), cos( an ) ) * position.xy; q = position.xy; sd = is.y; ls = transpose( mat2( cos( an ), sin( an ), -sin( an ), cos( an ) ) ) * vec2( dot( sun, r ), dot( sun, u ) ); vec3 off = ( r * c.x + u * c.y ) * sz; off += iv.xyz * dot( off, normalize( iv.xyz + 1e-4 ) ) / max( length( iv.xyz ), .1 ) * mix( .35, min( 3., length( iv.xyz ) * .012 / sz ), grain );
          k = vec3( is.z * smoothstep( 0., .08, a ) * iv.w * iv.w, grain, 1. / max( sz * .6, .05 ) ); if ( grain > .5 ) k.x = is.z * smoothstep( 0., .3, iv.w ) * min( 1., ip.w / sz ); fw = .55 + 1.1 * pow( max( dot( vd, sun ), 0. ), 5. );
          vec4 m = viewMatrix * vec4( ip.xyz + off, 1. ); vZ = -m.z; k.x *= smoothstep( .25, 1., vZ ); gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform vec3 amb, sunC; varying vec2 q; varying vec3 k; varying float sd, fw; varying vec2 ls; ${SOFT}
        float h( vec2 p ){ vec3 a = fract( vec3( p.xyx ) * .1031 ); a += dot( a, a.yzx + 33.33 ); return fract( ( a.x + a.y ) * a.z ); }
        float vn( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f ); return mix( mix( h( i ), h( i + vec2( 1., 0. ) ), f.x ), mix( h( i + vec2( 0., 1. ) ), h( i + vec2( 1., 1. ) ), f.x ), f.y ); }
        void main(){ float l = length( q ), lt = 1.; if ( l > 1. ) discard; float a; if ( k.y > .5 ) a = k.x * ( 1. - smoothstep( .4, 1., l ) ); else { vec2 s = q * 1.6 + sd * 53.; float n = vn( s ) * .6 + vn( s * 2.7 ) * .4; a = k.x * smoothstep( 1., .1, l + ( n - .5 ) * .9 ) * ( .35 + .9 * n ); a *= soft( k.z ); lt = smoothstep( -.75, .55, dot( q, ls ) + ( vn( s + ls * .25 ) - n ) * 1.6 + .1 ); }
          if ( a < .003 ) discard; a = min( a, 1. ); gl_FragColor = vec4( ( amb + sunC * fw * lt ) * .5 * a, a ); }`,
    })); this.dust.frustumCulled = false; this.dust.renderOrder = 19; e.fxScene.add(this.dust);
  }
  setWeather(w: Weather) {
    this.wx = w; const m = this.flakes.material.uniforms, d = this.dust.material.uniforms, wet = w.rain > .5, sun = w.sky === 'sun'; this.storm = w.sky === 'storm' ? 1 : w.id === 'sunwind' ? .25 : 0; const k = Math.max(w.rain * .8, w.snow, this.storm > .9 ? .6 : 0); this.flakes.geometry.instanceCount = Math.floor(this.e.q.flakes * k); m.rain.value = wet ? 1 : 0;
    m.col.value.setRGB(...(sun ? [1.2, 1.2, 1.25] : wet ? [.8, .86, .94] : w.sky === 'storm' ? [.72, .76, .84] : [.86, .89, .95]) as [number, number, number]); d.amb.value.setRGB(...(sun ? [.34, .41, .56] : [.55, .6, .68]) as [number, number, number]); d.sunC.value.setRGB(...(sun ? [1.15, 1.08, .98] : [.08, .08, .08]) as [number, number, number]);
  }
  /** Schneestaub (size in m) oder, bei size < 0,05, einzelne Körner. */
  emit(at: THREE.Vector3, vel: THREE.Vector3, n: number, spread = 1, size = .5, dens = .3, life = 1.1) {
    for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) % this.N, j = i * 4, R = () => (Math.random() - .5) * spread; this.p[j] = at.x + R() * .7; this.p[j + 1] = at.y + Math.random() * .12 * spread; this.p[j + 2] = at.z + R(); this.p[j + 3] = size * (.6 + Math.random() * .8); this.v[j] = vel.x + R() * 3; this.v[j + 1] = vel.y + Math.random() * 2 * spread; this.v[j + 2] = vel.z + R() * 3; this.v[j + 3] = 1; const q = i * 3; this.s[q] = life * (.7 + Math.random() * .6); this.s[q + 1] = Math.random(); this.s[q + 2] = dens; } this.alive = 3;
  }
  /** Verwehter Schnee, der im Sturm in Fahnen dicht über den Hang zieht. */
  private drift(dt: number) {
    if (!this.storm || !this.wx || this.wx.rain > .5) return; this.rate += dt * 60 * this.storm * Math.min(1, this.N / 700); const c = this.e.camera.position, W = shared.wind.value, up = W.y >= 0 ? 1 : -1;
    while (this.rate > 1) { this.rate--; if (Math.random() < .3) { const v = 6 + Math.random() * 6; this.emit(new THREE.Vector3((Math.random() - .5) * 8, -.6, -.5), new THREE.Vector3(W.x * 2 + (Math.random() - .5) * 2, .3, -v * .8), 1, .8, .9 + Math.random(), .34, 1.6); continue; } // vom Schanzentisch gerissen
      const s = Math.max(4, Math.min(slopeAt(OUTRUN_END).s, -c.z + (Math.random() - .35) * 120)), w = distAt(s), h = halfWidth(w), x = (Math.random() * 2 - 1) * (h + 4), a = slopeAt(w).a, v = up * (7 + Math.random() * 6 + Math.abs(W.y) * 2), flat = w > FALL_LINE ? .5 : 1; this.emit(new THREE.Vector3(x, groundY(s) + .15, -s), new THREE.Vector3(W.x * 2.2 + (Math.random() - .5) * 3, v * Math.sin(a) + .25, v * Math.cos(a)), 1, .6, 1.6 + Math.random() * 2.6, .3 * flat, 2.6); }
  }
  update(dt: number) {
    const E = this.e, cam = E.camera, c = cam.position, m = this.flakes.material.uniforms, W = shared.wind.value, ppx = 2 * Math.tan(cam.fov * Math.PI / 360) / (E.renderer.domElement.height * (E.renderer.getPixelRatio() > 1.4 ? .5 : 1));
    if (dt > 0) { const v = c.clone().sub(this.last).divideScalar(dt); if (v.length() < 60) this.vel.lerp(v, .4); else this.vel.set(0, 0, 0); } this.last.copy(c); m.cv.value.copy(this.vel); m.ppx.value = this.dust.material.uniforms.ppx.value = ppx; m.nf.value.set(cam.near, cam.far); this.dust.material.uniforms.nf.value.copy(m.nf.value);
    const g = 1 + this.storm * 2.6; m.wind.value.set(W.x * g + this.storm * 4, W.y * .35 * g, W.y * g); E.drops = this.wx ? this.wx.rain * .9 + this.wx.snow * .25 : 0; this.drift(dt);
    let any = false; const { p, v, s } = this; if (this.alive > 0) { for (let i = 0; i < this.N; i++) { const j = i * 4; if (v[j + 3] <= 0) continue; any = true; v[j + 3] = Math.max(0, v[j + 3] - dt / s[i * 3]); const grain = p[j + 3] < .05, drag = Math.max(0, 1 - dt * (grain ? .5 : 1.7)); v[j + 1] -= dt * (grain ? 9 : 1.1); for (let k = 0; k < 3; k++) { p[j + k] += v[j + k] * dt; v[j + k] *= drag; } if (!grain) { v[j] += W.x * dt * 1.2; v[j + 2] += W.y * dt * 1.2; } }
      const a = this.dust.geometry.attributes; a.ip.needsUpdate = a.iv.needsUpdate = a.is.needsUpdate = true; this.alive = any ? 3 : this.alive - 1; }
    this.dust.visible = this.alive > 0; this.flakes.visible = this.flakes.geometry.instanceCount > 0; E.particles.active = this.dust.visible || this.flakes.visible;
  }
}
