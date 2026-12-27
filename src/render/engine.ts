import * as THREE from 'three';
import { K, groundY, mapS } from '../hill';
import type { Weather } from '../types';
import { Post, type Extra, type Look, type Particles } from './post';
import { Shadows, patchShadows } from './shadow';
import { Sky, type SkyDef } from './sky';

export type Quality = 'low' | 'mid' | 'high';
/** shadow = Stadion, dyn = Springer, near = mitwanderndes Nahfeld, wide = Umgebung (0 = aus) */
export interface QualitySpec { dpr: number; shadow: number; dyn: number; near: number; wide: number; trees: number; treeDist: number; crowd: number; msaa: number; ao: number; bloom: number; flakes: number }
export const QUALITY: Record<Quality, QualitySpec> = {
  low: { dpr: 1.25, shadow: 2048, dyn: 512, near: 0, wide: 1024, trees: 9000, treeDist: 560, crowd: 7500, msaa: 2, ao: 0, bloom: 4, flakes: 4500 },
  mid: { dpr: 2, shadow: 2048, dyn: 1024, near: 1536, wide: 1536, trees: 20000, treeDist: 850, crowd: 8500, msaa: 2, ao: 5, bloom: 5, flakes: 9000 },
  high: { dpr: 2, shadow: 3072, dyn: 1536, near: 2048, wide: 2048, trees: 36000, treeDist: 1200, crowd: 10500, msaa: 4, ao: 9, bloom: 6, flakes: 15000 },
};
export const ASSET = (n: string) => new URL('assets/' + n, document.baseURI).href;
{ // Luftperspektive: klare Luft streut Blau stärker, Nebel alle Farben gleich; zur Sonne hin wird der Dunst heller und wärmer
  const C = THREE.ShaderChunk as Record<string, string>;
  C.fog_vertex = '#ifdef USE_FOG\n	vFogDepth = length( mvPosition.xyz );\n#endif';
  C.fog_fragment = '#ifdef USE_FOG\n	{ vec3 ff = 1.0 - exp( - vFogDepth * fogDensity * mix( vec3( 0.55, 1.0, 1.75 ), vec3( 0.97, 1.0, 1.05 ), smoothstep( 6.0e-5, 2.0e-4, fogDensity ) ) ); vec3 fc = fogColor;\n	#if ( defined( STANDARD ) || defined( LAMBERT ) ) && NUM_DIR_LIGHTS > 0\n		float fs = max( dot( - normalize( vViewPosition ), directionalLights[ 0 ].direction ), 0.0 ); fc += directionalLights[ 0 ].color * vec3( 1.0, 0.9, 0.76 ) * ( 0.03 * fs * fs + 0.12 * pow( fs, 9.0 ) );\n	#endif\n	gl_FragColor.rgb = mix( gl_FragColor.rgb, fc, ff ); }\n#endif';
}
export interface Shared { time: { value: number }; sunDir: { value: THREE.Vector3 }; camRight: { value: THREE.Vector3 }; wind: { value: THREE.Vector2 }; wet: { value: number }; fresh: { value: number } }
export const shared: Shared = { time: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, camRight: { value: new THREE.Vector3(1, 0, 0) }, wind: { value: new THREE.Vector2() }, wet: { value: 0 }, fresh: { value: 0 } };

type Mood = SkyDef & { look: Look };
const LOOK: Look = { exposure: 1, bloom: .035, sat: 1.12, contrast: 1.08, wb: [1, 1, 1], glare: 0 };
const SKY: Record<Weather['sky'], Mood> = { // u = Lage in der Karte, az = Sonne relativ zur Sprungrichtung (Grad, rechts +)
  sun: { clouds: 'clouds.webp', clear: 1, u: .19, el: 29, az: 62, sun: 6.4, sunCol: 0xfff0dc, mie: .7, gain: 1.35, env: 1, cover: .9, tint: 0xffffff, fog: 0, dens: 3.2e-5, look: { ...LOOK, glare: 1, wb: [.972, 1, 1.012], exposure: .635, contrast: 1.16 } },
  cloud: { clouds: 'sky_cloud.webp', clear: 0, u: .582, el: 34, az: 50, sun: .55, sunCol: 0xf6f4f0, mie: 1, gain: 1.5, env: 1.3, cover: .3, tint: 0xf2f6ff, fog: 0xb9c2cc, dens: 1.6e-4, look: { ...LOOK, bloom: .06, sat: 1.08, contrast: 1.2, exposure: .7 } },
  storm: { clouds: 'sky_storm.webp', clear: 0, u: .469, el: 40, az: 40, sun: .4, sunCol: 0xe9edf4, mie: 1, gain: 1.05, env: 1.15, cover: .7, tint: 0xe6eeff, fog: 0x8f9aa8, dens: 2e-4, look: { ...LOOK, bloom: .06, sat: 1.04, contrast: 1.2, exposure: .74 } },
};

export class Engine {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(55, 1, .08, 45000); /** Schnee, Regen, Staub: eigene Ebene hinter der Glättung */ fxScene = new THREE.Scene(); particles: Particles = { scene: this.fxScene, depth: { value: null }, px: { value: new THREE.Vector2() }, active: false };
  sun: THREE.DirectionalLight; q: QualitySpec; private sky: Sky; private shadows: Shadows; private pmrem: THREE.PMREMGenerator; private env: THREE.WebGLRenderTarget | null = null; private tex = new Map<string, THREE.Texture>();
  private sunBase = 4; cloudDim = 1; look: Look = { ...LOOK }; post: Post; private small: Post; private extra: Extra = { speed: 0, sun: shared.sunDir.value, drops: 0, dof: 0, focus: 20 }; /** 0..1, Fahrtunschärfe am Bildrand */ speed = 0; /** 0..1, Tropfen auf der Linse */ drops = 0; /** Unschärfe des Hintergrunds in Bildpunkten */ dof = 0; private body: THREE.Vector3 | null = null; private eye = new THREE.Vector3();

  constructor(public canvas: HTMLCanvasElement, public quality: Quality) {
    this.q = QUALITY[quality]; patchShadows(quality !== 'low');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false });
    const r = this.renderer; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.sky = new Sky(shared.sunDir, shared.time); this.scene.add(this.sky.mesh); this.pmrem = new THREE.PMREMGenerator(r);
    this.shadows = new Shadows(this.scene, shared.sunDir.value, this.q); this.sun = this.shadows.sun; this.scene.fog = new THREE.FogExp2(0xffffff, 1e-4);
    this.post = new Post(r, this.q, this.particles); this.small = new Post(r, { ...this.q, ao: 0, bloom: 1, msaa: 4 }, null); this.post.scale = quality === 'high' ? 1 : .85; this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.dpr)); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  /** Anteil der Displayauflösung, in dem die Szene gerechnet wird; die Ausgabe bleibt immer in voller Auflösung. */
  /** Reichweite der 3D-Bäume, sinkt auf zu langsamen Geräten. */
  treeDetail = 1;
  get scale() { return this.post.scale; } set scale(v: number) { this.post.scale = v; }
  get ao() { return this.post.aoOn; } set ao(v: boolean) { this.post.aoOn = v; }
  async setWeather(w: Weather) {
    const c = SKY[w.sky], clear = w.sky === 'sun'; let t = this.tex.get(c.clouds);
    if (!t) { t = await new THREE.TextureLoader().loadAsync(ASSET(c.clouds)); t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = clear; t.minFilter = clear ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; this.tex.set(c.clouds, t); }
    const az = c.az * Math.PI / 180, el = c.el * Math.PI / 180; shared.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const f = this.sky.set({ ...c, cover: w.id === 'sunwind' ? 1.25 : c.cover }, t, w.fog), F = this.scene.fog as THREE.FogExp2; F.color.copy(f); F.density = c.dens + w.fog * w.fog * 1.7e-3; this.look = c.look; this.sunBase = c.sun; this.sun.color.set(c.sunCol);
    // Umgebungslicht aus Himmel und verschneitem Boden
    this.sky.groundLight(clear ? new THREE.Color(.30, .37, .50) : new THREE.Color(.42, .46, .52), clear ? new THREE.Color(.62, .64, .68) : new THREE.Color(.42, .46, .52)); const u = this.sky.mesh.material.uniforms, disc = u.disc.value; u.env.value = 1; u.disc.value = 0;
    const es = new THREE.Scene(); es.add(this.sky.mesh); this.env?.dispose(); this.env = this.pmrem.fromScene(es, 0, .1, 10); this.scene.add(this.sky.mesh); u.env.value = 0; u.disc.value = disc;
    this.scene.environment = this.env.texture; this.scene.environmentIntensity = c.env; shared.wet.value = w.rain; shared.fresh.value = w.snow; this.bakeShadows();
  }
  bakeShadows() { this.shadows.bake(); }
  /** Springer: Mittelpunkt für seinen scharfen Schatten und die Glättung der Bewegung. */
  focus(p: THREE.Vector3, r = 4) { this.body = (this.body ?? new THREE.Vector3()).copy(p); this.shadows.focus(p, r, p.z < 0 ? p.y - .6 - groundY(-p.z) : 0); }
  /** Kleines Zusatzbild (Trainer) über dem fertigen Hauptbild. */
  inset(cam: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number) { const a = this.renderer.shadowMap.autoUpdate; this.renderer.shadowMap.autoUpdate = false; this.small.render(this.scene, cam, shared.time.value, this.look, this.extra, null, { x, y, w, h }); this.renderer.shadowMap.autoUpdate = a; }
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
    const c = this.camera, x = this.extra; shared.time.value += dt; this.sun.intensity = this.sunBase * this.cloudDim; this.sky.mesh.material.uniforms.drift.value = shared.time.value * (.0001 + .00006 * shared.wind.value.length()) % 1; c.updateMatrixWorld(); shared.camRight.value.setFromMatrixColumn(c.matrixWorld, 0);
    // scharfes Schattenfeld: beim Tele um den Springer, sonst vor der Kamera
    if (c.fov < 34 && this.body) this.eye.copy(this.body); else c.getWorldDirection(this.eye).multiplyScalar(17).add(c.position);
    this.shadows.update(this.renderer, this.world, this.eye, new THREE.Vector3(0, groundY(mapS(105)), -mapS(105)), Math.max(130, 185 * K / 200));
    x.speed = this.speed; x.drops = this.drops; x.dof = this.dof; this.dof = 0; x.focus = this.body ? this.body.distanceTo(c.position) : 20; this.post.render(this.scene, c, shared.time.value, this.look, x, this.body);
  }
}
