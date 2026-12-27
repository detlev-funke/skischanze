import * as THREE from 'three';
import type { Weather } from '../types';
import { shared, type Engine } from './engine';

/** Schnee und Regen als Partikelbox um die Kamera, dazu Schneestaub hinter den Ski. */
export class Fx {
  private flakes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private p: Float32Array; private v: Float32Array; private life: Float32Array; private i = 0; private N = 700; private last = new THREE.Vector3(); private vel = new THREE.Vector3();
  constructor(private e: Engine) {
    const n = e.q.flakes, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const r = new Float32Array(n * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute('rnd', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = 0;
    this.flakes = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time: shared.time, wind: shared.wind, rain: { value: 0 }, px: { value: .002 }, col: { value: new THREE.Color() }, cv: { value: new THREE.Vector3() } },
      vertexShader: `attribute vec4 rnd; uniform float time, rain, px; uniform vec2 wind; uniform vec3 cv; varying vec2 q; varying float a;
        void main(){ float B = 22.; float fall = mix( 1.5 + rnd.w, 10. + rnd.w * 2., rain ); vec3 vel = vec3( wind.x * .9, -fall, -wind.y * .9 );
          vec3 p = rnd.xyz * B + vel * time + ( 1. - rain ) * vec3( sin( time * 1.3 + rnd.w * 40. ), 0., cos( time * 1.1 + rnd.w * 30. ) ) * .35;
          p = mod( p - cameraPosition, B ) - B * .5; float d = length( p ); vec3 rel = vel - cv; float len = mix( min( length( rel ) * .010, .16 ), min( length( rel ) * .022, .75 ), rain ); vec3 dir = normalize( rel ); vec3 side = normalize( cross( dir, p / max( d, .01 ) ) );
          float w0 = mix( .011 + rnd.w * .013, .005, rain ), w = max( w0, d * px * mix( .85, .75, rain ) ); vec3 off = side * position.x * w + dir * position.y * max( len, w ); q = position.xy; a = ( 1. - smoothstep( B * .3, B * .5, d ) ) * smoothstep( .35, 1.3, d ) * mix( .95, .8, rain ) * max( .45, w0 / w );
          gl_Position = projectionMatrix * viewMatrix * vec4( cameraPosition + p + off, 1. ); }`,
      fragmentShader: `uniform vec3 col; varying vec2 q; varying float a; void main(){ gl_FragColor = vec4( col, a * ( 1. - smoothstep( .2, 1., length( q ) ) ) ); }`,
    })); this.flakes.frustumCulled = false; this.flakes.renderOrder = 20; e.scene.add(this.flakes);
    const N = this.N; this.p = new Float32Array(N * 3).fill(-9999); this.v = new Float32Array(N * 3); this.life = new Float32Array(N); const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); d.setAttribute('life', new THREE.BufferAttribute(this.life, 1));
    this.dust = new THREE.Points(d, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { col: { value: new THREE.Color(.95, .97, 1) } }, vertexShader: 'attribute float life; varying float a; void main(){ a = life; vec4 m = modelViewMatrix * vec4( position, 1. ); gl_PointSize = min( 160., ( 1.35 - life ) * 620. / max( .4, -m.z ) ); gl_Position = projectionMatrix * m; }', fragmentShader: 'uniform vec3 col; varying float a; void main(){ float d = length( gl_PointCoord - .5 ); gl_FragColor = vec4( col, a * .30 * smoothstep( .5, .05, d ) ); }' })); this.dust.frustumCulled = false; this.dust.renderOrder = 19; e.scene.add(this.dust);
  }
  setWeather(w: Weather) { const m = this.flakes.material.uniforms, k = Math.max(w.rain, w.snow, w.id === 'storm' ? .35 : 0); this.flakes.geometry.instanceCount = Math.floor(this.e.q.flakes * k); m.rain.value = w.rain > .5 ? 1 : 0; m.col.value.set(w.rain > .5 ? 0xeaf1f7 : 0xffffff); (this.dust.material.uniforms.col.value as THREE.Color).setRGB(...(w.sky === 'sun' ? [.96, .98, 1] : [.78, .83, .9]) as [number, number, number]); }
  emit(at: THREE.Vector3, vel: THREE.Vector3, n: number, spread = 1) { for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) % this.N, j = i * 3; this.p[j] = at.x + (Math.random() - .5) * .5 * spread; this.p[j + 1] = at.y + Math.random() * .1; this.p[j + 2] = at.z + (Math.random() - .5) * spread; this.v[j] = vel.x + (Math.random() - .5) * 3 * spread; this.v[j + 1] = vel.y + Math.random() * 2.2 * spread; this.v[j + 2] = vel.z + (Math.random() - .5) * 3 * spread; this.life[i] = 1; } }
  update(dt: number) {
    const c = this.e.camera.position; if (dt > 0) this.vel.lerp(this.last.clone().sub(c).multiplyScalar(-1 / dt).clampLength(0, 45), .4); this.last.copy(c); this.flakes.material.uniforms.cv.value.copy(this.vel); this.flakes.material.uniforms.px.value = 2 * Math.tan(this.e.camera.fov * Math.PI / 360) / this.e.renderer.domElement.height;
    for (let i = 0; i < this.N; i++) if (this.life[i] > 0) { this.life[i] = Math.max(0, this.life[i] - dt * 1.05); const j = i * 3; this.v[j + 1] -= dt * 2.6; for (let k = 0; k < 3; k++) { this.p[j + k] += this.v[j + k] * dt; this.v[j + k] *= 1 - dt * 1.6; } if (!this.life[i]) this.p[j + 1] = -9999; }
    this.dust.geometry.attributes.position.needsUpdate = true; this.dust.geometry.attributes.life.needsUpdate = true;
  }
}
