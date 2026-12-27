import * as THREE from 'three';
import type { Weather } from '../types';
import { Post } from './post';

export type Quality = 'low' | 'mid' | 'high';
export interface QualitySpec { dpr: number; shadow: number; dyn: number; trees: number; treeDist: number; crowd: number; msaa: number; ao: number; bloom: number; flakes: number }
export const QUALITY: Record<Quality, QualitySpec> = {
  low: { dpr: 1.25, shadow: 2048, dyn: 512, trees: 9000, treeDist: 560, crowd: 2600, msaa: 2, ao: 0, bloom: 4, flakes: 4500 },
  mid: { dpr: 2, shadow: 3072, dyn: 1024, trees: 20000, treeDist: 850, crowd: 5600, msaa: 4, ao: 6, bloom: 5, flakes: 9000 },
  high: { dpr: 2, shadow: 4096, dyn: 2048, trees: 36000, treeDist: 1200, crowd: 9000, msaa: 4, ao: 12, bloom: 6, flakes: 15000 },
};
export const ASSET = (n: string) => new URL('assets/' + n, document.baseURI).href;

// --- Zweites Schattenlicht: Licht 0 = Sonne mit ruhender Schattenkarte fürs Stadion, Licht 1 = nur scharfer Schatten um den Springer.
{
  const C = THREE.ShaderChunk as Record<string, string>;
  C.lights_fragment_begin = C.lights_fragment_begin.replace('	DirectionalLight directionalLight;\n', `	DirectionalLight directionalLight;
	float dynShadow = 1.0;
	#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
		if ( receiveShadow ) dynShadow = getShadow( directionalShadowMap[ 1 ], directionalLightShadows[ 1 ].shadowMapSize, 1.0, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, vDirectionalShadowCoord[ 1 ] );
	#endif
`).replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= dynShadow;');
  // Luftperspektive: Dunst streut Blau stärker
  C.fog_vertex = '#ifdef USE_FOG\n	vFogDepth = length( mvPosition.xyz );\n#endif';
  C.fog_fragment = '#ifdef USE_FOG\n	{ vec3 ff = 1.0 - exp( - vFogDepth * fogDensity * vec3( 0.74, 1.0, 1.4 ) ); vec3 fc = fogColor;\n	#if ( defined( STANDARD ) || defined( LAMBERT ) ) && NUM_DIR_LIGHTS > 0\n		float fs = max( dot( - normalize( vViewPosition ), directionalLights[ 0 ].direction ), 0.0 ); fc += directionalLights[ 0 ].color * vec3( 1.0, 0.9, 0.76 ) * ( 0.05 * fs * fs + 0.14 * pow( fs, 9.0 ) );\n	#endif\n	gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, ff ); }\n#endif';
}

export interface Shared { time: { value: number }; sunDir: { value: THREE.Vector3 }; camRight: { value: THREE.Vector3 }; wind: { value: THREE.Vector2 }; wet: { value: number }; fresh: { value: number } }
export const shared: Shared = { time: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, camRight: { value: new THREE.Vector3(1, 0, 0) }, wind: { value: new THREE.Vector2() }, wet: { value: 0 }, fresh: { value: 0 } };

const SKY = { // u = Lage der Sonne in der Karte, az = gewünschte Richtung relativ zur Sprungrichtung (Grad, rechts +)
  sun: { file: 'sky_sun.webp', u: 0.595, el: 29, up: 11, az: 62, sun: 6.2, sunCol: 0xffedd2, env: .62, sky: 1.0, fog: 0x8fb0d8, dens: 9e-5, exposure: 1, bloom: .07, warm: 1 },
  cloud: { file: 'sky_cloud.webp', u: 0.582, el: 34, az: 50, sun: .55, sunCol: 0xf2f0ec, env: 1.35, sky: 1.5, fog: 0xb3bcc6, dens: 2.4e-4, exposure: 1, bloom: .1, warm: .4, up: 0 },
  storm: { file: 'sky_storm.webp', u: 0.469, el: 40, az: 40, sun: .4, sunCol: 0xe9edf4, env: 1.15, sky: 1.05, fog: 0x8f99a5, dens: 2.8e-4, exposure: 1, bloom: .1, warm: .3, up: 0 },
};

export class Engine {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(55, 1, .08, 45000);
  sun = new THREE.DirectionalLight(0xffffff, 4); dyn = new THREE.DirectionalLight(0xffffff, 0);
  q: QualitySpec; private sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; private pmrem: THREE.PMREMGenerator; private env: THREE.WebGLRenderTarget | null = null; private tex = new Map<string, THREE.Texture>();
  private sunBase = 4; cloudDim = 1; private look = { bloom: .06, warm: 1 }; private post: Post; private small: Post; /** 0..1, Fahrtunschärfe am Bildrand */ speed = 0;

  constructor(public canvas: HTMLCanvasElement, public quality: Quality) {
    this.q = QUALITY[quality];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.AgXToneMapping;
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { t: { value: null }, off: { value: 0 }, k: { value: 1 }, sunDir: shared.sunDir, disc: { value: 0 }, envMode: { value: 0 }, ground: { value: new THREE.Color() }, fogC: { value: new THREE.Color() }, haze: { value: 0 }, up: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1. ); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform sampler2D t; uniform float off,k,disc,envMode,haze,up; uniform vec3 sunDir,ground,fogC;
        void main(){ vec3 n = normalize( d ); float s = dot( n, sunDir ); float el = asin( clamp( n.y, -1., 1. ) ) / 3.14159265 + up * smoothstep( .55, 1., s ) * smoothstep( 0., .2, n.y ); // Sonne der Karte auf den Wintersonnenstand ziehen
          float u = fract( atan( n.x, -n.z ) / 6.2831853 + off ); float v = ( .5 - max( el, -.02 ) ) / .53125;
          vec2 uv = vec2( u, 1. - v ); vec3 c = pow( textureGrad( t, uv, vec2( .0006, 0. ), vec2( 0., .001 ) ).rgb, vec3( 2.2 ) ) * 8. * k;
          c = mix( vec3( dot( c, vec3( .3, .59, .11 ) ) ), c, .82 ) * vec3( .96, 1.05, 1.02 ); c = mix( c, fogC, haze * exp( - max( n.y, 0. ) * mix( 9., 1.2, haze ) ) );
          c += disc * vec3( 1., .93, .8 ) * ( smoothstep( .99985, .99993, s ) * 60. + pow( max( s, 0. ), 900. ) * 2.2 + pow( max( s, 0. ), 60. ) * .16 );
          if ( envMode > .5 ) c = mix( ground, min( c, vec3( 9. ) ), smoothstep( -.02, .02, n.y ) );
          gl_FragColor = vec4( c, 1. );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1000; this.scene.add(this.sky);
    this.pmrem = new THREE.PMREMGenerator(r);
    const s = this.sun.shadow; this.sun.castShadow = true; s.autoUpdate = false; s.mapSize.set(this.q.shadow, this.q.shadow);
    Object.assign(s.camera, { left: -185, right: 185, top: 185, bottom: -185, near: 50, far: 1200 }); s.bias = -.0006; s.normalBias = .25; s.radius = 1.5;
    const y = this.dyn.shadow; this.dyn.castShadow = true; y.mapSize.set(this.q.dyn, this.q.dyn); Object.assign(y.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 90 }); y.bias = -.0004; y.normalBias = .012; y.radius = 2;
    this.scene.add(this.sun, this.sun.target, this.dyn, this.dyn.target); this.scene.fog = new THREE.FogExp2(0xffffff, 1e-4);
    this.post = new Post(r, this.q); this.small = new Post(r, { ...this.q, ao: 0, bloom: 1, msaa: 4 }); this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.dpr)); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  /** Anteil der Displayauflösung, in dem die Szene gerechnet wird; die Ausgabe bleibt immer in voller Auflösung. */
  get scale() { return this.post.scale; } set scale(v: number) { this.post.scale = v; }
  get ao() { return this.post.aoOn; } set ao(v: boolean) { this.post.aoOn = v; }
  async setWeather(w: Weather) {
    const c = SKY[w.sky]; let t = this.tex.get(c.file);
    if (!t) { t = await new THREE.TextureLoader().loadAsync(ASSET(c.file)); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; this.tex.set(c.file, t); }
    const az = c.az * Math.PI / 180, el = c.el * Math.PI / 180;
    shared.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const f = new THREE.Color(c.fog), u = this.sky.material.uniforms, wetFog = w.fog;
    u.t.value = t; u.up.value = c.up / 180; this.look = c; u.off.value = c.u - az / (2 * Math.PI); u.k.value = c.sky; u.disc.value = w.sky === 'sun' ? 1 : 0; u.fogC.value.copy(f); u.haze.value = .12 + wetFog * .75;
    (this.scene.fog as THREE.FogExp2).color.copy(f); (this.scene.fog as THREE.FogExp2).density = c.dens + wetFog * 6.5e-4;
    this.sunBase = c.sun; this.sun.color.set(c.sunCol); this.renderer.toneMappingExposure = c.exposure;
    this.sun.position.copy(shared.sunDir.value).multiplyScalar(600).add(new THREE.Vector3(0, -65, -105)); this.sun.target.position.set(0, -65, -105); this.sun.target.updateMatrixWorld();
    // Umgebungslicht aus Himmel + verschneitem Boden
    u.envMode.value = 1; u.ground.value.setRGB(.62, .68, .78).multiplyScalar(w.sky === 'sun' ? .85 : .7); const disc = u.disc.value; u.disc.value = 0;
    const es = new THREE.Scene(); es.add(this.sky); const old = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping;
    this.env?.dispose(); this.env = this.pmrem.fromScene(es, 0, .1, 10); this.renderer.toneMapping = old; this.scene.add(this.sky); u.envMode.value = 0; u.disc.value = disc;
    this.scene.environment = this.env.texture; this.scene.environmentIntensity = c.env;
    shared.wet.value = w.rain; shared.fresh.value = w.snow; this.bakeShadows();
  }
  bakeShadows() { this.sun.shadow.needsUpdate = true; }
  /** Scharfer Schatten um einen Punkt. */
  focus(p: THREE.Vector3, r = 4) {
    const t = r * 2 / this.q.dyn * 4; const q = p.clone(); q.x = Math.round(q.x / t) * t;
    this.dyn.target.position.copy(q); this.dyn.position.copy(shared.sunDir.value).multiplyScalar(45).add(q); this.dyn.target.updateMatrixWorld();
    const c = this.dyn.shadow.camera; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); }
  }
  /** Kleines Zusatzbild (Trainer) über dem fertigen Hauptbild. */
  inset(cam: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number) { const a = this.renderer.shadowMap.autoUpdate; this.renderer.shadowMap.autoUpdate = false; this.small.render(this.scene, cam, shared.time.value, 0, this.look, { x, y, w, h }); this.renderer.shadowMap.autoUpdate = a; }
  /** Alles, was zur gewählten Schanze gehört; wird beim Wechsel ersetzt. */
  world = new THREE.Group();
  newWorld() {
    this.scene.remove(this.world); this.world.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; m.geometry.dispose(); for (const q of Array.isArray(m.material) ? m.material : [m.material]) { const t = q as THREE.MeshStandardMaterial; if (t.map && !t.map.userData.shared) t.map.dispose(); q.dispose(); } m.customDepthMaterial?.dispose(); (m.userData.own as THREE.Texture[] | undefined)?.forEach(t => t.dispose()); });
    this.world = new THREE.Group(); this.scene.add(this.world); return this.world;
  }
  private texs = new Map<string, Promise<THREE.Texture>>();
  /** Textur einmal laden und für alle Schanzen behalten. */
  load(file: string, o: { srgb?: boolean; repeat?: boolean; an?: number } = {}) {
    let p = this.texs.get(file); if (!p) this.texs.set(file, p = new THREE.TextureLoader().loadAsync(ASSET(file)).then(t => { if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(o.an ?? 4, this.renderer.capabilities.getMaxAnisotropy()); t.userData.shared = true; return t; })); return p;
  }
  render(dt: number) {
    shared.time.value += dt; this.sun.intensity = this.sunBase * this.cloudDim; this.camera.updateMatrixWorld(); shared.camRight.value.setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.post.render(this.scene, this.camera, shared.time.value, this.speed, this.look);
  }
}
