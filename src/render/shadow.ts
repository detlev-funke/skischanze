/** Sonnenschatten in Stufen: 0 = Stadion (ruhend), 1 = Springer (jedes Bild), 2 = Nahfeld, das mitwandert, 3 = weite Umgebung mit Bergflanken und Wald (ruhend). */
import * as THREE from 'three';

export function patchShadows(hq: boolean) {
  const C = THREE.ShaderChunk as Record<string, string>;
  C.shadowmap_pars_vertex = C.shadowmap_pars_vertex.replace('varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', 'varying highp vec3 vShW; varying vec3 vShN;');
  C.shadowmap_vertex = C.shadowmap_vertex.replace(/#pragma unroll_loop_start\s+for \( int i = 0; i < NUM_DIR_LIGHT_SHADOWS[\s\S]*?#pragma unroll_loop_end/, 'vShW = worldPosition.xyz; vShN = shadowWorldNormal;');
  C.shadowmask_pars_fragment = 'float getShadowMask(){ return 1.0; }';
  // Zeltfilter mit Hardware-Vergleich (3x3 bzw. 5x5): weich, ohne Muster, ohne Rauschen
  const tent = hq ? `vec2 w0 = 4. - 3. * s, w2 = 1. + 3. * s, a = ( 3. - 2. * s ) / w0 - 2., c1 = ( 3. + s ) / 7., d = s / w2 + 2.; const float w1 = 7.;
      return ( w0.x * w0.y * ST( vec2( a.x, a.y ) ) + w1 * w0.y * ST( vec2( c1.x, a.y ) ) + w2.x * w0.y * ST( vec2( d.x, a.y ) ) + w0.x * w1 * ST( vec2( a.x, c1.y ) ) + w1 * w1 * ST( c1 ) + w2.x * w1 * ST( vec2( d.x, c1.y ) ) + w0.x * w2.y * ST( vec2( a.x, d.y ) ) + w1 * w2.y * ST( vec2( c1.x, d.y ) ) + w2.x * w2.y * ST( vec2( d.x, d.y ) ) ) / 144.;`
    : `vec2 w0 = 3. - 2. * s, w1 = 1. + 2. * s, a = ( 2. - s ) / w0 - 1., d = s / w1 + 1.;
      return ( w0.x * w0.y * ST( vec2( a.x, a.y ) ) + w1.x * w0.y * ST( vec2( d.x, a.y ) ) + w0.x * w1.y * ST( vec2( a.x, d.y ) ) + w1.x * w1.y * ST( vec2( d.x, d.y ) ) ) / 16.;`;
  C.shadowmap_pars_fragment = C.shadowmap_pars_fragment.replace('varying vec4 vDirectionalShadowCoord[ NUM_DIR_LIGHT_SHADOWS ];', 'varying highp vec3 vShW; varying vec3 vShN; uniform highp mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];') + `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  #define ST( o ) textureLod( m, vec3( b + ( o ) * px, z ), 0. )
  float shTent( sampler2DShadow m, float n, highp vec2 u, highp float z ){ highp float px = 1. / n; highp vec2 q = u * n, b = floor( q + .5 ); vec2 s = q + .5 - b; b = ( b - .5 ) * px; ${tent} }
  highp vec3 shC( int i ){ return ( directionalShadowMatrix[ i ] * vec4( vShW + vShN * directionalLightShadows[ i ].shadowNormalBias, 1. ) ).xyz + vec3( 0., 0., directionalLightShadows[ i ].shadowBias ); }
  float shIn( vec3 c, float a, float b ){ vec2 e = abs( c.xy - .5 ) * 2.; return c.z >= 1. || c.z <= 0. ? 0. : 1. - smoothstep( a, b, max( e.x, e.y ) ); }
  float sunShadow(){ float s = 0., r = 1.; highp vec3 c;
    #if NUM_DIR_LIGHT_SHADOWS > 2
      c = shC( 2 ); { float k = shIn( c, .84, .97 ); if ( k > 0. ){ s += k * shTent( directionalShadowMap[ 2 ], directionalLightShadows[ 2 ].shadowMapSize.x, c.xy, c.z ); r -= k; } }
    #endif
    if ( r > .003 ){ c = shC( 0 ); float k = shIn( c, .9, .985 ) * r; if ( k > 0. ){ s += k * shTent( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize.x, c.xy, c.z ); r -= k; } }
    #if NUM_DIR_LIGHT_SHADOWS > 3
      if ( r > .003 ){ c = shC( 3 ); float k = shIn( c, .8, .98 ) * r; if ( k > 0. ){ s += k * shTent( directionalShadowMap[ 3 ], directionalLightShadows[ 3 ].shadowMapSize.x, c.xy, c.z ); r -= k; } }
    #endif
    s += r;
    #if NUM_DIR_LIGHT_SHADOWS > 1
      c = shC( 1 ); if ( c.z < 1. && c.z > 0. && max( abs( c.x - .5 ), abs( c.y - .5 ) ) < .495 ){ // Springer: Halbschatten wächst mit der Flughöhe
        float f = 0., w = directionalLightShadows[ 1 ].shadowRadius / directionalLightShadows[ 1 ].shadowMapSize.x, ph = interleavedGradientNoise( gl_FragCoord.xy ) * PI2;
        for ( int i = 0; i < 6; i ++ ) f += textureLod( directionalShadowMap[ 1 ], vec3( c.xy + vogelDiskSample( i, 6, ph ) * w, c.z ), 0. ); s *= f / 6.; }
    #endif
    return s; }
#endif`;
  // Nur Licht 0 beleuchtet; die übrigen Lichter tragen nur ihre Schattenkarte
  C.lights_fragment_begin = C.lights_fragment_begin.replace(/#if \( NUM_DIR_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s+#endif/, `#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    if ( receiveShadow ) directLight.color *= sunShadow();
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif`);
  if (!C.lights_fragment_begin.includes('sunShadow') || !C.shadowmap_vertex.includes('vShW')) console.error('Schatten: Shaderbausteine passen nicht zur three-Version');
}

const STAT = 3, DYN = 2; // Ebenen: ruhende Welt, bewegte Figuren
type Caster = THREE.Mesh & { material: THREE.Material };

export class Shadows {
  sun = new THREE.DirectionalLight(0xffffff, 4); dyn = new THREE.DirectionalLight(0, 1); near: THREE.DirectionalLight | null = null; wide: THREE.DirectionalLight | null = null;
  private nearR = 30; private at = new THREE.Vector3(1e9, 0, 0); private dirty = true; private eyeCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, .001); private rt = new THREE.WebGLRenderTarget(4, 4); private tag = 0;
  constructor(private scene: THREE.Scene, private dir: THREE.Vector3, q: { shadow: number; dyn: number; near: number; wide: number }) {
    const mk = (l: THREE.DirectionalLight, size: number, layer: number, bias: number, nb: number) => { const s = l.shadow; l.castShadow = true; s.autoUpdate = false; s.mapSize.set(size, size); s.camera.layers.set(layer); s.bias = bias; s.normalBias = nb; scene.add(l, l.target); return l; };
    mk(this.sun, q.shadow, STAT, -.0004, .16); mk(this.dyn, q.dyn, DYN, -.0004, .012).shadow.autoUpdate = true; if (q.near) this.near = mk(new THREE.DirectionalLight(0, 1), q.near, STAT, -.0002, .03); if (q.wide) this.wide = mk(new THREE.DirectionalLight(0, 1), q.wide, STAT, -.0006, 1.6);
  }
  private place(l: THREE.DirectionalLight, c: THREE.Vector3, r: number, near: number, far: number) { // auf ganze Schattenpunkte einrasten, damit nichts kriecht
    const s = l.shadow, t = 2 * r / s.mapSize.x, X = new THREE.Vector3(0, 1, 0).cross(this.dir).normalize(), Y = new THREE.Vector3().crossVectors(this.dir, X), a = c.dot(X), b = c.dot(Y), p = c.clone().addScaledVector(X, Math.round(a / t) * t - a).addScaledVector(Y, Math.round(b / t) * t - b);
    l.target.position.copy(p); l.position.copy(this.dir).multiplyScalar(near).add(p); l.updateMatrixWorld(); l.target.updateMatrixWorld(); const k = s.camera; if (k.right !== r || k.far !== near + far) { k.left = k.bottom = -r; k.right = k.top = r; k.near = .5; k.far = near + far; k.updateProjectionMatrix(); }
  }
  /** Ruhende Karten beim nächsten Bild neu backen. */
  bake() { this.dirty = true; }
  focus(p: THREE.Vector3, r: number, height: number) { this.place(this.dyn, p, r, 14, 62); this.dyn.shadow.radius = Math.min(9, 1.6 + Math.max(0, height) * .0093 / .5 * this.dyn.shadow.mapSize.x / (2 * r) * .5); }
  /** Vor jedem Bild: Figuren markieren, Nahfeld nachziehen, falls nötig backen. eye = Punkt, um den es scharf sein soll. */
  update(r: THREE.WebGLRenderer, world: THREE.Object3D, eye: THREE.Vector3, center: THREE.Vector3, half: number) {
    if (this.dirty || this.tag-- <= 0) { this.tag = 40; for (const o of this.scene.children) if (o !== world) o.traverse(m => { if ((m as Caster).isMesh && m.castShadow) m.layers.enable(DYN); }); }
    if (this.dirty) {
      this.dirty = false; const flip: Caster[] = [], big = new Set<Caster>();
      world.traverse(o => { const m = o as Caster; if (!m.isMesh) return; m.layers.enable(STAT); const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere!.radius > 800) { big.add(m); if (!m.receiveShadow) { m.receiveShadow = true; m.material.needsUpdate = true; } } if (!m.castShadow && (big.has(m) || m.customDepthMaterial)) flip.push(m); });
      this.place(this.sun, center, half, 700, 600); this.sun.shadow.needsUpdate = true; this.at.set(1e9, 0, 0);
      if (this.wide) { // Gelände wirft hier selbst Schatten
        this.place(this.wide, center, 1500, 2600, 2200); this.wide.shadow.needsUpdate = true; const s = this.sun.shadow, d = this.dyn.shadow; s.needsUpdate = false; d.autoUpdate = false; flip.forEach(m => m.castShadow = true); const side = [...big].map(m => m.material.shadowSide); big.forEach(m => m.material.shadowSide = THREE.FrontSide);
        const old = r.getRenderTarget(); this.eyeCam.position.set(0, 1e6, 0); this.eyeCam.updateMatrixWorld(); r.setRenderTarget(this.rt); r.render(this.scene, this.eyeCam); r.setRenderTarget(old);
        flip.forEach(m => m.castShadow = false); [...big].forEach((m, i) => m.material.shadowSide = side[i]); s.needsUpdate = true; d.autoUpdate = true;
      }
    }
    if (this.near && this.at.distanceTo(eye) > this.nearR * .22) { this.at.copy(eye); this.place(this.near, eye, this.nearR, 180, 90); this.near.shadow.needsUpdate = true; }
  }
}
