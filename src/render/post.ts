import * as THREE from 'three';
import type { QualitySpec } from './engine';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }';
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, defines = {}, vertexShader = VS) => new THREE.ShaderMaterial({ uniforms, defines, vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
const u = <T>(value: T) => ({ value }), V2 = () => u(new THREE.Vector2()), M4 = () => u(new THREE.Matrix4());
/** Bildstimmung je Wetter. */
export interface Look { exposure: number; bloom: number; sat: number; contrast: number; wb: [number, number, number]; /** Blendung bei Blick zur Sonne */ glare: number }
/** Zweite Ebene für Schnee, Regen und Staub: wird erst nach der zeitlichen Glättung eingesetzt. depth und px brauchen die Partikel für weiche Schnittkanten. */
export interface Particles { scene: THREE.Scene; depth: { value: THREE.Texture | null }; px: { value: THREE.Vector2 }; active: boolean }
export interface Extra { speed: number; sun: THREE.Vector3; drops: number; dof: number; focus: number }

const HALTON = Array.from({ length: 16 }, (_, i) => { const h = (b: number) => { let f = 1, r = 0, n = i + 1; while (n) { f /= b; r += f * (n % b); n = Math.floor(n / b); } return r - .5; }; return [h(2), h(3)]; });
// Rechnen in einem gestauchten Farbraum, damit einzelne sehr helle Punkte nicht flimmern
const K = 'vec3 K( vec3 c ){ return c / ( 1. + max( c.r, max( c.g, c.b ) ) ); } vec3 U( vec3 c ){ return c / max( 1. - max( c.r, max( c.g, c.b ) ), .012 ); }';

/** Nachbearbeitung: HDR-Bild, Kontaktschatten, zeitliche Glättung mit Hochrechnen auf Displayauflösung, Überstrahlung, Filmkurve. */
export class Post {
  private scene: THREE.WebGLRenderTarget; private ao: THREE.WebGLRenderTarget | null = null; private ao2: THREE.WebGLRenderTarget | null = null; private hist: THREE.WebGLRenderTarget[]; private fx: THREE.WebGLRenderTarget | null = null; private mips: THREE.WebGLRenderTarget[] = [];
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private stage = new THREE.Scene(); private cam = new THREE.Camera(); private out = new THREE.Vector2();
  private mAo; private mBlur; private mTaa; private mDown; private mUp; private mFinal; private frame = 0; private lastDir = new THREE.Vector3(); private lastPos = new THREE.Vector3(1e9, 0, 0); private pv = new THREE.Matrix4(); private m1 = new THREE.Matrix4(); private m2 = new THREE.Matrix4(); private body = new THREE.Vector3(); private bodyOk = false;
  scale = 1; aoOn = true; /** Zeitliche Glättung; aus heißt nur MSAA */ taa = true;
  constructor(private r: THREE.WebGLRenderer, private q: QualitySpec, private particles: Particles | null) {
    const hdr = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace, generateMipmaps: false, depthBuffer: false } as const, ldr = { depthBuffer: false, generateMipmaps: false } as const;
    const d = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); d.minFilter = d.magFilter = THREE.NearestFilter; this.scene = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: true, samples: q.msaa, depthTexture: d });
    if (q.ao) { this.ao = new THREE.WebGLRenderTarget(4, 4, ldr); this.ao2 = new THREE.WebGLRenderTarget(4, 4, ldr); }
    this.hist = (particles ? [0, 1] : [0]).map(() => new THREE.WebGLRenderTarget(4, 4, hdr)); if (particles) this.fx = new THREE.WebGLRenderTarget(4, 4, ldr);
    for (let i = 0; i < q.bloom; i++) this.mips.push(new THREE.WebGLRenderTarget(4, 4, hdr));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.mAo = pass({ tD: u(d), inv: M4(), px: V2(), k: u(1), fr: u(0) }, `
      varying vec2 vUv; uniform highp sampler2D tD; uniform mat4 inv; uniform vec2 px; uniform float k, fr;
      vec3 P( vec2 u ){ vec4 p = inv * vec4( vec3( u, texture2D( tD, u ).r ) * 2. - 1., 1. ); return p.xyz / p.w; }
      void main(){ float d = texture2D( tD, vUv ).r; vec3 p = P( vUv ); float z = -p.z; gl_FragColor = vec4( 1., min( z / 400., 1. ), 0., 1. ); if ( d >= .9999999 || z > 420. ) return;
        // Normale aus den näher liegenden Nachbarn, damit Kanten sauber bleiben
        vec3 a = P( vUv + vec2( px.x, 0. ) ) - p, b = p - P( vUv - vec2( px.x, 0. ) ), c = P( vUv + vec2( 0., px.y ) ) - p, e = p - P( vUv - vec2( 0., px.y ) );
        vec3 n = normalize( cross( abs( a.z ) < abs( b.z ) ? a : b, abs( c.z ) < abs( e.z ) ? c : e ) );
        float R = mix( .32, 2.6, smoothstep( 4., 90., z ) ), pr = clamp( R * k / z, 3. * px.y, .11 ); float an = 6.2831853 * fract( fr + 52.9829189 * fract( dot( mod( gl_FragCoord.xy, 4. ), vec2( .754877, .569840 ) ) ) );
        float o = 0.; for ( int i = 0; i < N; i++ ){ float t = ( float( i ) + .5 ) / float( N ); float r = t * pr; float w = an + float( i ) * 2.399963; vec2 u = vUv + vec2( cos( w ) * px.x / px.y, sin( w ) ) * r; vec3 v = P( u ) - p; float l = dot( v, v ); o += max( 0., dot( v, n ) - .012 * R - z * .0012 ) * max( 0., 1. - l / ( R * R * 1.6 ) ) / ( l + .02 * R * R ) * R; }
        float s = 1. - clamp( o * 1.05 / float( N ), 0., 1. ); gl_FragColor.r = mix( s, 1., smoothstep( 260., 420., z ) ); }`, { N: q.ao || 6 });
    this.mBlur = pass({ t: u(null), px: V2() }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px;
      void main(){ vec2 c = texture2D( t, vUv ).rg; float s = 0., w = 0.; for ( int y = -2; y < 2; y++ ) for ( int x = -2; x < 2; x++ ){ vec2 q = texture2D( t, vUv + ( vec2( x, y ) + .5 ) * px ).rg; float k = max( .001, 1. - abs( q.g - c.g ) * 90. / ( .05 + c.g * 4. ) ); s += q.r * k; w += k; } gl_FragColor = vec4( s / w, c.g, 0., 1. ); }`);
    // Zeitliche Glättung: neues Bild (um Bruchteile eines Bildpunkts versetzt) auf das zurückgerechnete alte Bild legen
    this.mTaa = pass({ tC: u(this.scene.texture), tD: u(d), tH: u(null), tAo: u(this.ao2?.texture ?? null), aoOn: u(1), px: V2(), opx: V2(), jit: V2(), rep: M4(), rep2: M4(), inv: M4(), body: u(new THREE.Vector4()), keep: u(0) }, `
      varying vec2 vUv; uniform sampler2D tC, tH, tAo; uniform highp sampler2D tD; uniform vec2 px, opx, jit; uniform highp mat4 rep, rep2, inv; uniform vec4 body; uniform float keep, aoOn; ${K}
      vec3 Y( vec3 c ){ return vec3( dot( c, vec3( .25, .5, .25 ) ), dot( c, vec3( .5, 0., -.5 ) ), dot( c, vec3( -.25, .5, -.25 ) ) ); }
      vec3 G( vec3 y ){ float t = y.x - y.z; return vec3( t + y.y, y.x + y.z, t - y.y ); }
      vec4 H( highp vec2 u ){ highp vec2 p = u / opx, c = floor( p - .5 ) + .5; vec2 f = p - c, w0 = f * ( -.5 + f * ( 1. - .5 * f ) ), w1 = 1. + f * f * ( -2.5 + 1.5 * f ), w2 = f * ( .5 + f * ( 2. - 1.5 * f ) ), w3 = f * f * ( -.5 + .5 * f ), w12 = w1 + w2; highp vec2 t0 = ( c - 1. ) * opx, t3 = ( c + 2. ) * opx, t12 = ( c + w2 / w12 ) * opx;
        vec4 r = vec4( texture2D( tH, vec2( t12.x, t0.y ) ).rgb, 1. ) * w12.x * w0.y + vec4( texture2D( tH, vec2( t0.x, t12.y ) ).rgb, 1. ) * w0.x * w12.y + vec4( texture2D( tH, t12 ).rgb, 1. ) * w12.x * w12.y + vec4( texture2D( tH, vec2( t3.x, t12.y ) ).rgb, 1. ) * w3.x * w12.y + vec4( texture2D( tH, vec2( t12.x, t3.y ) ).rgb, 1. ) * w12.x * w3.y; return vec4( max( r.rgb / r.a, 0. ), texture2D( tH, u ).a ); }
      void main(){ highp vec2 q = vUv / px + jit, c = floor( q ) + .5; vec3 sum = vec3( 0. ), m1 = vec3( 0. ), m2 = vec3( 0. ), lo = vec3( 9. ), hi = vec3( -9. ); float ws = 0., wm = 0.; highp float dn = 2.; highp vec2 dc = c;
        for ( int y = -1; y < 2; y++ ) for ( int x = -1; x < 2; x++ ){ highp vec2 o = c + vec2( x, y ), g = o - q; vec3 s = Y( K( min( texture2D( tC, o * px ).rgb, vec3( 60. ) ) ) ); float w = exp( -2.3 * dot( g, g ) ); sum += s * w; ws += w; wm = max( wm, w ); m1 += s; m2 += s * s; lo = min( lo, s ); hi = max( hi, s );
          highp float z = texture2D( tD, o * px ).r; if ( z < dn ){ dn = z; dc = o; } }
        vec3 cur = sum / ws; m1 /= 9.; vec3 sg = sqrt( max( m2 / 9. - m1 * m1, 0. ) );
        #ifdef AO
          float ao = mix( 1., texture2D( tAo, c * px ).r, aoOn ); vec3 ak = vec3( mix( ao, 1., smoothstep( .3, .55, m1.x ) * .55 ) ); cur *= ak; m1 *= ak; sg *= ak; lo *= ak; hi *= ak; // in der prallen Sonne wirken Kontaktschatten schwächer
        #endif
        vec3 col = cur; float n = 0.;
        if ( keep > .5 ){ highp vec4 cp = vec4( dc * px * 2. - 1., dn * 2. - 1., 1. ); highp vec4 vp = inv * cp; vp /= vp.w; bool fig = distance( vp.xyz, body.xyz ) < body.w; highp vec4 pp = fig ? rep2 * cp : rep * cp; highp vec2 pu = pp.xy / pp.w * .5 + .5 + vUv - ( dc - jit ) * px;
          if ( pu.x > 0. && pu.y > 0. && pu.x < 1. && pu.y < 1. ){ vec4 h = H( pu ); vec3 hy = Y( h.rgb ); float mv = clamp( length( ( pu - vUv ) / opx ) * .06, 0., 1. );
            vec3 e = sg * mix( 1.35, .9, mv ) + .0015, a = max( m1 - e, lo ), b = min( m1 + e, hi ), ce = ( a + b ) * .5, he = max( ( b - a ) * .5, 1e-4 ), dv = hy - ce, r = abs( dv ) / he; float t = max( r.x, max( r.y, r.z ) ); if ( t > 1. ) hy = ce + dv / t; // Geisterbilder abschneiden
            n = min( h.a, 24. ) / ( 1. + max( 0., t - 1. ) * .35 ); float al = max( 1. / ( n + 1. ), mix( .05, .1, mv ) ) * mix( .45, 1., wm ); col = mix( hy, cur, al ); } }
        gl_FragColor = vec4( max( G( col ), 0. ), n + 1. ); }`, q.ao ? { AO: 1 } : {});
    this.mDown = pass({ t: u(null), px: V2(), first: u(0) }, `varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first; ${K}
      vec4 S( vec2 o ){ vec3 c = texture2D( t, vUv + o * px ).rgb; return first > .5 ? vec4( c, 1. - max( c.r, max( c.g, c.b ) ) + .01 ) : vec4( c, 1. ); }
      void main(){ vec4 c = S( vec2( -1., -1. ) ) + S( vec2( 1., -1. ) ) + S( vec2( -1., 1. ) ) + S( vec2( 1., 1. ) ) + S( vec2( 0. ) ); gl_FragColor = vec4( c.rgb / c.a, 1. ); }`);
    this.mUp = pass({ lo: u(null), px: V2(), k: u(.62) }, `varying vec2 vUv; uniform sampler2D lo; uniform vec2 px; uniform float k;
      void main(){ vec3 c = texture2D( lo, vUv ).rgb * 4.; for ( int i = 0; i < 4; i++ ){ vec2 a = i == 0 ? vec2( 1., 0. ) : i == 1 ? vec2( -1., 0. ) : i == 2 ? vec2( 0., 1. ) : vec2( 0., -1. ); c += texture2D( lo, vUv + a * px ).rgb * 2.; c += texture2D( lo, vUv + vec2( a.x - a.y, a.x + a.y ) * px ).rgb; } gl_FragColor = vec4( c / 16., k ); }`);
    this.mFinal = pass({ t: u(null), bl: u(this.mips[0].texture), tF: u(this.fx?.texture ?? null), tD: u(d), fxOn: u(0), px: V2(), asp: u(1), bloom: u(.06), speed: u(0), sharp: u(.6), time: u(0), sat: u(1), con: u(1), expo: u(1), wb: u(new THREE.Vector3(1, 1, 1)), sun: u(new THREE.Vector3()), glare: u(0), drops: u(0), dof: u(0), foc: u(20), nf: V2() }, `
      varying vec2 vUv; varying float vSun; uniform sampler2D t, bl, tF; uniform highp sampler2D tD; uniform vec2 px, nf; uniform float asp, bloom, speed, sharp, time, sat, con, expo, fxOn, glare, drops, dof, foc; uniform vec3 wb, sun; ${K}
      vec3 T( vec2 u ){ return texture2D( t, u ).rgb; }
      float h1( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * .1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
      // Wassertropfen auf der Linse: verschieben den Bildausschnitt
      vec3 drop( vec2 u, float s, float sp ){ vec2 g = vec2( u.x * asp, u.y ) * s; vec2 i = floor( g ); float r = h1( i + s ); float ph = fract( time * sp * ( .5 + r ) + r * 7. ), k = floor( time * sp * ( .5 + r ) + r * 7. ); vec2 c = vec2( h1( i + k * 1.7 ), h1( i.yx + k * 2.3 ) ) * .6 + .2; c.y -= ph * ph * .1; vec2 d = ( fract( g ) - c ) * vec2( 1., .86 ); float R = ( .06 + .13 * r * r ) * step( .74, h1( i * 1.3 + k ) ); float l = length( d ); float m = R > 0. ? smoothstep( R, R * .5, l ) * smoothstep( 0., .06, ph ) * smoothstep( 1., .7, ph ) : 0.; return vec3( - d / max( R, .01 ) * m, m ); }
      float coc( vec2 u ){ if ( dof < .01 ) return 0.; highp float z = texture2D( tD, u ).r; z = nf.x * nf.y / ( nf.y - z * ( nf.y - nf.x ) ); return dof * max( 0., abs( 1. - foc / z ) - .15 ); }
      vec3 film( vec3 x ){ x = max( x, 0. ); return clamp( ( x * ( 2.51 * x + .03 ) ) / ( x * ( 2.43 * x + .59 ) + .14 ), 0., 1. ); }
      void main(){ vec2 uv = vUv, m = vUv - vec2( .5, .54 ); float wet = 0.;
        if ( drops > .01 ){ vec3 a = drop( uv, 5., .11 ) + drop( uv + .37, 11., .17 ); a *= min( 1., drops ); uv = clamp( uv + a.xy * .035, .002, .998 ); wet = a.z; }
        vec3 c = T( uv ); float edge = smoothstep( .36, .85, length( m * vec2( 1., .85 ) ) ) * speed;
        if ( edge > .03 ){ vec3 s = c; float j = h1( gl_FragCoord.xy ) - .5; for ( int i = 1; i < 7; i++ ) s += T( uv - m * edge * .009 * ( float( i ) + j ) ); c = s / 7.; } // Fahrtunschärfe nur am Rand
        else if ( coc( uv ) > .6 ){ float r = coc( uv ), w = 1., j = h1( gl_FragCoord.xy ) * 6.283; vec3 s = c; for ( int i = 0; i < 9; i++ ){ float g = float( i ) * 2.39996 + j; vec2 q = uv + vec2( cos( g ), sin( g ) ) * sqrt( ( float( i ) + .5 ) / 9. ) * r * px; float k = min( 1., coc( q ) / r + .02 ); s += T( q ) * k; w += k; } c = s / w; } // leichte Tiefenunschärfe, das Scharfe färbt nicht ab
        else { vec3 a = T( uv + vec2( px.x, 0. ) ), b = T( uv - vec2( px.x, 0. ) ), e = T( uv + vec2( 0., px.y ) ), f = T( uv - vec2( 0., px.y ) ); vec3 lo = min( c, min( min( a, b ), min( e, f ) ) ), hi = max( c, max( max( a, b ), max( e, f ) ) ); c = clamp( c + ( c - ( a + b + e + f ) * .25 ) * sharp, lo, hi ); } // nachschärfen ohne Säume
        c = U( min( c, vec3( .985 ) ) ); vec3 blur = texture2D( bl, uv ).rgb;
        if ( fxOn > .5 ){ vec4 p = texture2D( tF, uv ); c = c * ( 1. - p.a ) + p.rgb * 2.; }
        c = mix( c, blur, bloom ); c = mix( c, c * 1.1 + .04, wet * .5 );
        if ( vSun > .002 ){ vec2 s = ( vUv - sun.xy ) * vec2( asp, 1. ); float r = length( s ); c += vSun * vec3( 1., .93, .82 ) * ( .20 * exp( -r * 5. ) + .035 ); // Streulicht im Objektiv und zwei blasse Reflexe
          vec2 g = ( vUv - .5 ) * vec2( asp, 1. ), l = ( sun.xy - .5 ) * vec2( asp, 1. ); c += vSun * ( vec3( .5, .8, 1. ) * .012 * smoothstep( .085, .075, length( g + l * .45 ) ) + vec3( 1., .7, .4 ) * .014 * smoothstep( .04, .032, length( g + l * .8 ) ) ); }
        c *= wb * expo; c *= 1. - .22 * dot( m, m );
        float l = dot( c, vec3( .2126, .7152, .0722 ) ); c *= pow( max( l, 1e-4 ) / .22, con - 1. ); // Kontrast um ein mittleres Grau
        vec3 f = film( c ), hue = film( vec3( dot( c, vec3( .2126, .7152, .0722 ) ) ) ) * c / max( dot( c, vec3( .2126, .7152, .0722 ) ), 1e-4 ); f = mix( f, min( hue, 1. ), .25 ); float g = dot( f, vec3( .2126, .7152, .0722 ) ); f = max( mix( vec3( g ), f, sat ), 0. );
        f = mix( f * 12.92, 1.055 * pow( max( f, vec3( .0031308 ) ), vec3( 1. / 2.4 ) ) - .055, step( .0031308, f ) );
        float n = h1( gl_FragCoord.xy + fract( time ) * 311. ) + h1( gl_FragCoord.yx + fract( time ) * 173. ) - 1.; gl_FragColor = vec4( f + n * .0045, 1. ); }`, {}, `varying vec2 vUv; varying float vSun; uniform highp sampler2D tD; uniform vec3 sun; uniform float asp, glare;
      void main(){ vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); vSun = 0.; if ( sun.z > 0. && glare > 0. ){ for ( int i = 0; i < 9; i++ ){ vec2 p = sun.xy + vec2( float( i % 3 - 1 ) / asp, float( i / 3 - 1 ) ) * .007; if ( p.x > 0. && p.y > 0. && p.x < 1. && p.y < 1. ) vSun += step( .9999999, textureLod( tD, p, 0. ).r ) / 9.; } vSun *= glare; } }`);
    this.quad = new THREE.Mesh(g, this.mFinal); this.quad.frustumCulled = false; this.stage.add(this.quad);
  }
  private resize(ow: number, oh: number) {
    const w = Math.max(8, Math.round(ow * this.scale)), h = Math.max(8, Math.round(oh * this.scale)); if (this.scene.width !== w || this.scene.height !== h) { this.scene.setSize(w, h); this.ao?.setSize(w >> 1, h >> 1); this.ao2?.setSize(w >> 1, h >> 1); }
    if (this.out.x === ow && this.out.y === oh) return; this.out.set(ow, oh); this.hist.forEach(t => t.setSize(ow, oh)); this.mips.forEach((m, i) => m.setSize(Math.max(2, ow >> i + 1), Math.max(2, oh >> i + 1))); const f = this.r.getPixelRatio() > 1.4 ? 2 : 1; this.fx?.setSize(Math.ceil(ow / f), Math.ceil(oh / f)); this.lastPos.x = 1e9;
  }
  private draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.stage, this.cam); }
  /** body: Springer, der sich eigenständig bewegt (Mittelpunkt); view: nur ein Ausschnitt des Bildschirms (Zusatzbild). */
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, look: Look, x: Extra, body: THREE.Vector3 | null, view?: { x: number; y: number; w: number; h: number }) {
    const r = this.r, pr = r.getPixelRatio(), db = view ? new THREE.Vector2(Math.round(view.w * pr), Math.round(view.h * pr)) : r.getDrawingBufferSize(new THREE.Vector2()); this.resize(db.x, db.y);
    const w = this.scene.width, h = this.scene.height, P = cam.projectionMatrix, taa = this.taa && this.hist.length > 1, T = this.mTaa.uniforms; cam.updateMatrixWorld();
    // Schnitt oder Sprung der Kamera: altes Bild verwerfen
    const dir = cam.getWorldDirection(new THREE.Vector3()), keep = taa && this.lastPos.distanceTo(cam.position) < 6 && dir.dot(this.lastDir) > .97; this.lastPos.copy(cam.position); this.lastDir.copy(dir); if (!keep) this.bodyOk = false;
    const clean = this.m1.multiplyMatrices(P, cam.matrixWorldInverse).clone(), j = HALTON[this.frame++ % (this.scale < .95 ? 16 : 8)], jx = taa ? j[0] : 0, jy = taa ? j[1] : 0, p8 = P.elements[8], p9 = P.elements[9]; P.elements[8] -= 2 * jx / w; P.elements[9] -= 2 * jy / h; cam.projectionMatrixInverse.copy(P).invert();
    r.setRenderTarget(this.scene); r.render(scene, cam); const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    if (this.ao && this.ao2 && this.aoOn) { const a = this.mAo.uniforms; a.inv.value.copy(cam.projectionMatrixInverse); a.px.value.set(1 / this.ao.width, 1 / this.ao.height); a.k.value = P.elements[5] * .5; a.fr.value = taa ? this.frame * .618034 % 1 : 0; this.draw(this.mAo, this.ao); const b = this.mBlur.uniforms; b.t.value = this.ao.texture; b.px.value.copy(a.px.value); this.draw(this.mBlur, this.ao2); }
    // Glätten: von der versetzten Projektion über die Welt in das alte Bild
    const a = this.hist[this.frame % this.hist.length], b = this.hist[(this.frame + 1) % this.hist.length], inv = this.m2.multiplyMatrices(cam.matrixWorld, cam.projectionMatrixInverse); T.keep.value = keep ? 1 : 0; T.tH.value = keep ? b.texture : null; T.px.value.set(1 / w, 1 / h); T.opx.value.set(1 / db.x, 1 / db.y); T.jit.value.set(jx, jy); T.aoOn.value = this.aoOn ? 1 : 0; T.inv.value.copy(cam.projectionMatrixInverse); T.rep.value.multiplyMatrices(this.pv, inv);
    if (body && this.bodyOk && body.distanceTo(this.body) < 3) { const d = this.body.clone().sub(body); T.rep2.value.makeTranslation(d.x, d.y, d.z).premultiply(this.pv).multiply(inv); const c = body.clone().applyMatrix4(cam.matrixWorldInverse); T.body.value.set(c.x, c.y, c.z, 2.1); } else T.body.value.w = 0;
    if (body) { this.body.copy(body); this.bodyOk = true; } this.pv.copy(clean); this.draw(this.mTaa, a); P.elements[8] = p8; P.elements[9] = p9; cam.projectionMatrixInverse.copy(P).invert();
    const pt = this.particles, F = this.mFinal.uniforms, fx = !!pt?.active && !!this.fx && !view; F.fxOn.value = fx ? 1 : 0;
    if (fx) { pt.depth.value = this.scene.depthTexture; pt.px.value.set(1 / this.fx!.width, 1 / this.fx!.height); r.setRenderTarget(this.fx); r.setClearColor(0, 0); r.clear(); r.render(pt.scene, cam); }
    let src: THREE.WebGLRenderTarget = a; for (const m of this.mips) { const D = this.mDown.uniforms; D.t.value = src.texture; D.first.value = src === a ? 1 : 0; D.px.value.set(1 / src.width, 1 / src.height); this.draw(this.mDown, m); src = m; } this.up();
    F.t.value = a.texture; F.px.value.copy(T.opx.value); F.asp.value = db.x / db.y; F.bloom.value = look.bloom; F.speed.value = x.speed; F.sharp.value = taa ? .75 : .3; F.time.value = time; F.sat.value = look.sat; F.con.value = look.contrast; F.expo.value = look.exposure * r.toneMappingExposure; F.wb.value.set(...look.wb); F.drops.value = view ? 0 : x.drops; F.dof.value = view ? 0 : x.dof; F.foc.value = x.focus; F.nf.value.set(cam.near, cam.far);
    const s = x.sun.clone().multiplyScalar(1000).add(cam.position).applyMatrix4(cam.matrixWorldInverse); if (s.z < 0) { s.applyMatrix4(P); F.sun.value.set(s.x * .5 + .5, s.y * .5 + .5, Math.max(Math.abs(s.x), Math.abs(s.y)) < 1.05 ? 1 : 0); } else F.sun.value.z = 0; F.glare.value = view ? 0 : look.glare;
    if (view) { r.setRenderTarget(null); r.setViewport(view.x, view.y, view.w, view.h); const ac = r.autoClear; r.autoClear = false; this.draw(this.mFinal, null); r.autoClear = ac; r.setViewport(0, 0, innerWidth, innerHeight); } else this.draw(this.mFinal, null); r.shadowMap.autoUpdate = auto;
  }
  /** Von klein nach groß zusammensetzen; Ziel und Quelle dürfen nicht dieselbe Textur sein, daher additiv gemischt. */
  private up() {
    const m = this.mUp; m.blending = THREE.CustomBlending; m.blendSrc = THREE.SrcAlphaFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.transparent = true;
    const ac = this.r.autoClear; this.r.autoClear = false; for (let i = this.mips.length - 1; i > 0; i--) { const lo = this.mips[i], hi = this.mips[i - 1], U = m.uniforms; U.lo.value = lo.texture; U.px.value.set(1 / lo.width, 1 / lo.height); this.draw(m, hi); } this.r.autoClear = ac;
  }
}
