import * as THREE from 'three';
import type { QualitySpec } from './engine';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, defines = {}) => new THREE.ShaderMaterial({ uniforms, defines, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });

/** Nachbearbeitung: HDR-Bild mit Kantenglättung, Kontaktschatten aus der Tiefe, Überstrahlung, Filmkurve, Hochrechnen auf Displayauflösung. */
export class Post {
  private scene: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget | null = null; private ao2: THREE.WebGLRenderTarget | null = null; private mips: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private stage = new THREE.Scene(); private cam = new THREE.Camera();
  private mAo; private mBlur; private mDown; private mUp; private mFinal; private mOut; private ldr: THREE.WebGLRenderTarget; private size = new THREE.Vector2();
  constructor(private r: THREE.WebGLRenderer, private q: QualitySpec) {
    const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, generateMipmaps: false, depthBuffer: false } as const;
    this.scene = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: true, samples: q.msaa });
    if (q.ao) { const d = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; this.scene.depthTexture = d; const o = { depthBuffer: false, generateMipmaps: false }; this.ao = new THREE.WebGLRenderTarget(4, 4, o); this.ao2 = new THREE.WebGLRenderTarget(4, 4, o); }
    for (let i = 0; i < q.bloom; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, hdr));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mAo = pass({ tD: { value: this.scene.depthTexture }, inv: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `
      varying vec2 vUv; uniform highp sampler2D tD; uniform mat4 inv; uniform vec2 px; uniform float k;
      vec3 P( vec2 u ){ vec4 p = inv * vec4( vec3( u, texture2D( tD, u ).r ) * 2. - 1., 1. ); return p.xyz / p.w; }
      void main(){ float d = texture2D( tD, vUv ).r; vec3 p = P( vUv ); float z = -p.z; gl_FragColor = vec4( 1., min( z / 400., 1. ), 0., 1. ); if ( d >= .9999999 || z > 420. ) return;
        // Normale aus den näher liegenden Nachbarn, damit Kanten sauber bleiben
        vec3 a = P( vUv + vec2( px.x, 0. ) ) - p, b = p - P( vUv - vec2( px.x, 0. ) ), c = P( vUv + vec2( 0., px.y ) ) - p, e = p - P( vUv - vec2( 0., px.y ) );
        vec3 n = normalize( cross( abs( a.z ) < abs( b.z ) ? a : b, abs( c.z ) < abs( e.z ) ? c : e ) );
        float R = mix( .32, 2.6, smoothstep( 4., 90., z ) ), pr = clamp( R * k / z, 3. * px.y, .11 ); float an = 6.2831853 * fract( 52.9829189 * fract( dot( mod( gl_FragCoord.xy, 4. ), vec2( .754877, .569840 ) ) ) );
        float o = 0.; for ( int i = 0; i < N; i++ ){ float t = ( float( i ) + .5 ) / float( N ); float r = t * pr; float w = an + float( i ) * 2.399963; vec2 u = vUv + vec2( cos( w ) * px.x / px.y, sin( w ) ) * r; vec3 v = P( u ) - p; float l = dot( v, v ); o += max( 0., dot( v, n ) - .012 * R - z * .0012 ) * max( 0., 1. - l / ( R * R * 1.6 ) ) / ( l + .02 * R * R ) * R; }
        float s = 1. - clamp( o * 1.05 / float( N ), 0., 1. ); gl_FragColor.r = mix( s, 1., smoothstep( 260., 420., z ) ); }`, { N: q.ao || 6 });
    this.mBlur = pass({ t: { value: null }, px: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec2 c = texture2D( t, vUv ).rg; float s = 0., w = 0.; for ( int y = -2; y < 2; y++ ) for ( int x = -2; x < 2; x++ ){ vec2 q = texture2D( t, vUv + ( vec2( x, y ) + .5 ) * px ).rg; float k = max( .001, 1. - abs( q.g - c.g ) * 90. / ( .05 + c.g * 4. ) ); s += q.r * k; w += k; } gl_FragColor = vec4( s / w, c.g, 0., 1. ); }`);
    this.mDown = pass({ t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec4 S( vec2 o ){ vec3 c = min( texture2D( t, vUv + o * px ).rgb, vec3( 24. ) ); float w = first > .5 ? 1. / ( 1. + max( c.r, max( c.g, c.b ) ) ) : 1.; return vec4( c * w, w ); }
      void main(){ vec4 c = S( vec2( -1., -1. ) ) + S( vec2( 1., -1. ) ) + S( vec2( -1., 1. ) ) + S( vec2( 1., 1. ) ) + S( vec2( 0. ) ); gl_FragColor = vec4( c.rgb / c.a, 1. ); }`);
    this.mUp = pass({ lo: { value: null }, px: { value: new THREE.Vector2() }, k: { value: .62 } }, `varying vec2 vUv; uniform sampler2D lo; uniform vec2 px; uniform float k;
      void main(){ vec3 c = texture2D( lo, vUv ).rgb * 4.; for ( int i = 0; i < 4; i++ ){ vec2 a = i == 0 ? vec2( 1., 0. ) : i == 1 ? vec2( -1., 0. ) : i == 2 ? vec2( 0., 1. ) : vec2( 0., -1. ); c += texture2D( lo, vUv + a * px ).rgb * 2.; c += texture2D( lo, vUv + vec2( a.x - a.y, a.x + a.y ) * px ).rgb; } gl_FragColor = vec4( c / 16., k ); }`);
    this.mFinal = pass({ t: { value: this.scene.texture }, bl: { value: this.mips[0].texture }, tAo: { value: this.ao2?.texture ?? null }, aoOn: { value: 1 }, px: { value: new THREE.Vector2() }, bloom: { value: .06 }, speed: { value: 0 }, warm: { value: 1 }, toneMappingExposure: { value: 1 } }, `
      varying vec2 vUv; uniform sampler2D t, bl, tAo; uniform vec2 px; uniform float bloom, speed, warm, aoOn;
      #include <common>
      #include <tonemapping_pars_fragment>
      vec3 T( vec2 u ){ return min( texture2D( t, u ).rgb, vec3( 40. ) ); }
      void main(){ vec3 c = T( vUv );
        // Fahrtunschärfe nur am Bildrand
        vec2 m = vUv - vec2( .5, .56 ); float rim = smoothstep( .26, .72, length( m ) ) * speed; if ( rim > .02 ){ vec3 s = c; for ( int i = 1; i < 6; i++ ) s += T( vUv - m * rim * .0055 * float( i ) ); c = s / 6.; }
        #ifdef AO
          float o = mix( 1., texture2D( tAo, vUv ).r, aoOn ); c *= mix( vec3( 1. ), pow( vec3( o ), vec3( 1.12, 1., .86 ) ), .92 );
        #endif
        c = mix( c, texture2D( bl, vUv ).rgb, bloom ); c *= 1. - .5 * dot( m, m );
        vec3 f = AgXToneMapping( c ); f = mix( f * 12.92, 1.055 * pow( max( f, vec3( .0031308 ) ), vec3( 1. / 2.4 ) ) - .055, step( .0031308, f ) );
        float l = dot( f, vec3( .2126, .7152, .0722 ) ); f = mix( vec3( l ), f, 1.2 ); f = mix( f, f * f * ( 3. - 2. * f ), .38 ); l = dot( f, vec3( .2126, .7152, .0722 ) );
        f += mix( vec3( -.012, 0., .022 ), vec3( .006, .002, -.004 ), smoothstep( .15, .85, l ) ) * warm * ( 1. - l * l );
        gl_FragColor = vec4( clamp( f, 0., 1. ), 1. ); }`, q.ao ? { AO: 1 } : {});
    this.ldr = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    // Letzter Schritt in voller Displayauflösung: Kanten nachglätten (FXAA), hochrechnen, schärfen, Korn
    this.mOut = pass({ t: { value: this.ldr.texture }, px: { value: new THREE.Vector2() }, time: { value: 0 }, sharp: { value: .5 } }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float time, sharp;
      float L( vec3 c ){ return dot( c, vec3( .299, .587, .114 ) ); }
      vec3 S( vec2 u ){ return texture2D( t, u ).rgb; }
      // Catmull-Rom mit fünf Abfragen: hält Details beim Hochrechnen
      vec3 CR( vec2 u ){ vec2 p = u / px, c = floor( p - .5 ) + .5, f = p - c, w0 = f * ( -.5 + f * ( 1. - .5 * f ) ), w1 = 1. + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( .5 + f * ( 2. - 1.5 * f ) ), w3 = f * f * ( -.5 + .5 * f ), w12 = w1 + w2, t0 = ( c - 1. ) * px, t3 = ( c + 2. ) * px, t12 = ( c + w2 / w12 ) * px;
        vec4 r = vec4( S( vec2( t12.x, t0.y ) ), 1. ) * w12.x * w0.y + vec4( S( vec2( t0.x, t12.y ) ), 1. ) * w0.x * w12.y + vec4( S( t12 ), 1. ) * w12.x * w12.y + vec4( S( vec2( t3.x, t12.y ) ), 1. ) * w3.x * w12.y + vec4( S( vec2( t12.x, t3.y ) ), 1. ) * w12.x * w3.y; return r.rgb / r.a; }
      void main(){ vec3 m = CR( vUv ), nw = S( vUv + vec2( -1., -1. ) * px ), ne = S( vUv + vec2( 1., -1. ) * px ), sw = S( vUv + vec2( -1., 1. ) * px ), se = S( vUv + px ); float lm = L( m ), a = L( nw ), b = L( ne ), c = L( sw ), d = L( se ), lo = min( lm, min( min( a, b ), min( c, d ) ) ), hi = max( lm, max( max( a, b ), max( c, d ) ) );
        vec3 mn = min( m, min( min( nw, ne ), min( sw, se ) ) ), mx = max( m, max( max( nw, ne ), max( sw, se ) ) ); vec3 col;
        if ( hi - lo > max( .045, hi * .11 ) ){ vec2 dir = vec2( - ( ( a + b ) - ( c + d ) ), ( a + c ) - ( b + d ) ); float r = max( ( a + b + c + d ) * .03125, .0078 ); dir = clamp( dir / ( min( abs( dir.x ), abs( dir.y ) ) + r ), -8., 8. ) * px;
          vec3 A = .5 * ( S( vUv + dir * ( 1. / 3. - .5 ) ) + S( vUv + dir * ( 2. / 3. - .5 ) ) ), B = A * .5 + .25 * ( S( vUv - dir * .5 ) + S( vUv + dir * .5 ) ); float lb = L( B ); col = lb < lo || lb > hi ? A : B; col = mix( m, col, .85 ); }
        else col = clamp( m + ( m - ( nw + ne + sw + se ) * .25 ) * sharp, mn, mx );
        float n = fract( sin( dot( gl_FragCoord.xy + fract( time ) * 71., vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - .5; gl_FragColor = vec4( col + n * .014 * ( 1. - L( col ) * .6 ), 1. ); }`);
    this.quad = new THREE.Mesh(g, this.mFinal); this.quad.frustumCulled = false; this.stage.add(this.quad);
  }
  scale = 1; aoOn = true;
  resize(vw?: number, vh?: number) {
    const s = vw ? this.size.set(vw, vh!) : this.r.getDrawingBufferSize(this.size), w = Math.max(8, Math.round(s.x * this.scale)), h = Math.max(8, Math.round(s.y * this.scale)); if (this.scene.width === w && this.scene.height === h) return;
    this.scene.setSize(w, h); this.ldr.setSize(w, h); this.ao?.setSize(w >> 1, h >> 1); this.ao2?.setSize(w >> 1, h >> 1); this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> i + 1), Math.max(2, h >> i + 1)));
  }
  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.stage, this.cam); }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, speed: number, look: { bloom: number; warm: number }, view?: { x: number; y: number; w: number; h: number }) {
    const r = this.r, pr = r.getPixelRatio(); view ? this.resize(view.w * pr, view.h * pr) : this.resize(); r.setRenderTarget(this.scene); r.render(scene, cam); const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    if (this.ao && this.ao2 && this.aoOn) { const u = this.mAo.uniforms; (u.inv.value as THREE.Matrix4).copy(cam.projectionMatrixInverse); u.px.value.set(1 / this.ao.width, 1 / this.ao.height); u.k.value = cam.projectionMatrix.elements[5] * .5; this.draw(this.mAo, this.ao); const b = this.mBlur.uniforms; b.t.value = this.ao.texture; b.px.value.copy(u.px.value); this.draw(this.mBlur, this.ao2); }
    let src: THREE.WebGLRenderTarget = this.scene; for (const m of this.mips) { const u = this.mDown.uniforms; u.t.value = src.texture; u.first.value = src === this.scene ? 1 : 0; u.px.value.set(1 / src.width, 1 / src.height); this.draw(this.mDown, m); src = m; }
    this.up(); const f = this.mFinal.uniforms; f.px.value.set(1 / this.scene.width, 1 / this.scene.height); f.aoOn.value = this.aoOn ? 1 : 0; f.toneMappingExposure.value = r.toneMappingExposure; f.speed.value = speed; f.bloom.value = look.bloom; f.warm.value = look.warm; f.bl.value = this.mips[0].texture; this.draw(this.mFinal, this.ldr); const o = this.mOut.uniforms; o.px.value.copy(f.px.value); o.time.value = time; if (view) { r.setRenderTarget(null); r.setViewport(view.x, view.y, view.w, view.h); const ac = r.autoClear; r.autoClear = false; this.draw(this.mOut, null); r.autoClear = ac; r.setViewport(0, 0, innerWidth, innerHeight); } else this.draw(this.mOut, null); r.shadowMap.autoUpdate = auto;
  }
  /** Von klein nach groß zusammensetzen; Ziel und Quelle dürfen nicht dieselbe Textur sein, daher additiv gemischt. */
  private up() {
    const m = this.mUp; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.transparent = true;
    const ac = this.r.autoClear; this.r.autoClear = false; for (let i = this.mips.length - 1; i > 0; i--) { const lo = this.mips[i], hi = this.mips[i - 1], u = m.uniforms; u.lo.value = lo.texture; u.px.value.set(1 / lo.width, 1 / lo.height); this.draw(m, hi); } this.r.autoClear = ac;
  }
}
