import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Athlete } from '../types';
import { SKIS } from '../gear';
import { H } from '../hill';
import { ASSET } from './engine';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180;
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'thighL', 'shinL', 'footL', 'clavR', 'armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR'] as const;
type Bone = typeof BONES[number];
const PARENT: Partial<Record<Bone, Bone>> = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', clavL: 'chest', armL: 'clavL', foreL: 'armL', handL: 'foreL', clavR: 'chest', armR: 'clavR', foreR: 'armR', handR: 'foreR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };

/** Haltung in Figurkoordinaten: vorwärts = +z, oben = +y, links = +x. Winkel in Grad über der Waagerechten, 90 = aufrecht. */
export interface Pose {
  hipU: number; hipF: number; pelvis: number; torso: number; head: number;
  aOut: number; aBack: number; elbow: number; aAsym: number; // Arme: seitlich, nach hinten (Grad, negativ = nach vorn/oben)
  footX: number; stagger: number; skiPitch: number; skiYaw: number; skiEdge: number; heel: number; // heel = Fersenhub (Grad)
  frame: number; knee: number;
}
export const POSES: Record<string, Pose> = {
  stand: { hipU: .8, hipF: -.03, pelvis: 88, torso: 84, head: 0, aOut: .22, aBack: 4, elbow: 14, aAsym: 0, footX: .13, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  sit: { hipU: .44, hipF: -.40, pelvis: 82, torso: 62, head: 4, aOut: .42, aBack: 6, elbow: 10, aAsym: 0, footX: .165, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  crouchLow: { hipU: .35, hipF: -.27, pelvis: 30, torso: 5, head: 20, aOut: .2, aBack: -3, elbow: 4, aAsym: 0, footX: .165, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  crouchHigh: { hipU: .50, hipF: -.22, pelvis: 40, torso: 18, head: 18, aOut: .22, aBack: 2, elbow: 6, aAsym: 0, footX: .165, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  telemark: { hipU: .53, hipF: -.02, pelvis: 86, torso: 80, head: 0, aOut: 4.5, aBack: -8, elbow: 6, aAsym: 0, footX: .1, stagger: .5, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  parallel: { hipU: .56, hipF: -.14, pelvis: 72, torso: 58, head: 6, aOut: .8, aBack: -48, elbow: 18, aAsym: 0, footX: .15, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  prep: { hipU: .78, hipF: .02, pelvis: 76, torso: 66, head: 2, aOut: 1.5, aBack: -6, elbow: 8, aAsym: 0, footX: .13, stagger: .06, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  brake: { hipU: .68, hipF: -.1, pelvis: 78, torso: 70, head: 2, aOut: .9, aBack: -14, elbow: 20, aAsym: 0, footX: .24, stagger: 0, skiPitch: 0, skiYaw: -13, skiEdge: -14, heel: 0, frame: 0, knee: 0 },
  cheer: { hipU: .8, hipF: -.02, pelvis: 90, torso: 92, head: -8, aOut: .55, aBack: -168, elbow: 12, aAsym: 0, footX: .14, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  sad: { hipU: .77, hipF: -.05, pelvis: 80, torso: 70, head: -38, aOut: .16, aBack: -6, elbow: 14, aAsym: 0, footX: .13, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
  fall: { hipU: .30, hipF: -.38, pelvis: 28, torso: 14, head: 12, aOut: 1.7, aBack: -40, elbow: 34, aAsym: 26, footX: .34, stagger: .16, skiPitch: 14, skiYaw: 20, skiEdge: 24, heel: 6, frame: 0, knee: 0 },
  coach: { hipU: .81, hipF: -.02, pelvis: 90, torso: 88, head: -6, aOut: .3, aBack: 0, elbow: 10, aAsym: 0, footX: .14, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, knee: 0 },
};
/** Fluglage aus Körper- und Skiwinkel. */
export function flightPose(body: number, ski: number, v: number, lean: number): Pose {
  const leg = Math.min(100, body + 9), len = .80, foot = Math.min(12, leg - 56); // Fuß kann höchstens etwa 34° gebeugt werden
  return { hipU: Math.sin(leg * RAD) * len, hipF: Math.cos(leg * RAD) * len, pelvis: body + 1, torso: body - 9, head: Math.max(-20, Math.min(34, 36 - body * .4)), aOut: .3, aBack: 6 + lean * 3, elbow: 5, aAsym: 0,
    footX: Math.max(.12, .035 + 1.02 * Math.sin(v * RAD)), stagger: 0, skiPitch: ski, skiYaw: v, skiEdge: v * .9, heel: Math.max(0, Math.min(52, ski - foot)), frame: 0, knee: 0 };
}
export const mixPose = (a: Pose, b: Pose, t: number): Pose => { const o = {} as Pose; for (const k in a) { const q = k as keyof Pose; o[q] = a[q] + (b[q] - a[q]) * t; } return o; };

const NOISE = `float hh(vec3 p){ p = fract( p * .3183099 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float nz(vec3 x){ vec3 i = floor( x ), f = fract( x ); f = f*f*(3.-2.*f); return mix( mix( mix( hh(i), hh(i+vec3(1,0,0)), f.x ), mix( hh(i+vec3(0,1,0)), hh(i+vec3(1,1,0)), f.x ), f.y ), mix( mix( hh(i+vec3(0,0,1)), hh(i+vec3(1,0,1)), f.x ), mix( hh(i+vec3(0,1,1)), hh(i+vec3(1,1,1)), f.x ), f.y ), f.z ); }`;

const proto: Partial<Record<'m' | 'w', Promise<{ scene: THREE.Group; extras: any; skin: THREE.Texture }>>> = {};
const load = (x: 'm' | 'w') => proto[x] ??= Promise.all([new GLTFLoader().loadAsync(ASSET(x === 'w' ? 'athlete_w.glb' : 'athlete.glb')), new THREE.TextureLoader().loadAsync(ASSET(x === 'w' ? 'skin_w.webp' : 'skin.webp'))]).then(([g, t]) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return { scene: g.scene, extras: (g.parser.json as any).extras, skin: t }; });

export class Figure {
  root = new THREE.Group();           // Bezug: Mitte zwischen den Bindungen, blickt nach -z (Sprungrichtung)
  private tilt = new THREE.Group(); private model = new THREE.Group(); private body!: THREE.Object3D; private bones = {} as Record<Bone, THREE.Bone>; private J = {} as Record<Bone, THREE.Vector3>; private toe: Record<'L' | 'R', THREE.Vector3> = { L: V(), R: V() };
  private skis: Record<'L' | 'R', THREE.Group> = { L: new THREE.Group(), R: new THREE.Group() }; private uni = { suit: { value: new THREE.Color() }, acc: { value: new THREE.Color() }, bib: { value: null as THREE.Texture | null }, bibOn: { value: 1 }, wet: { value: 0 } };
  private helmetM = new THREE.MeshPhysicalMaterial({ roughness: .28, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide }); private bibC = document.createElement('canvas'); private headParts: THREE.Object3D[] = []; private skiMat!: THREE.MeshPhysicalMaterial; private skiC = document.createElement('canvas');
  private Q = {} as Record<Bone, THREE.Quaternion>; private skiLen = 2.52;

  static async create(withSkis = true, sex: 'm' | 'w' = 'm') {
    const p = await load(sex), f = new Figure(); if (sex === 'w') f.model.scale.setScalar(.955); const { clone } = await import('three/addons/utils/SkeletonUtils.js');
    f.body = clone(p.scene); f.model.add(f.body); f.model.rotation.y = Math.PI; f.tilt.add(f.model); f.root.add(f.tilt);
    for (const b of BONES) { const o = f.body.getObjectByName(b) as THREE.Bone; f.bones[b] = o; f.J[b] = V(...(p.extras.joints[b] as [number, number, number])); f.Q[b] = new THREE.Quaternion(); }
    for (const s of ['L', 'R'] as const) { f.toe[s].set(...(p.extras.tip[s] as [number, number, number])); f.toe[s].y = 0; f.toe[s].z += .045; }
    const mats = f.materials(p.skin); f.body.traverse(o => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.material = mats[(m.material as THREE.Material).name] ?? mats.suit; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; if ((m.name || '').includes('skin')) f.headParts.push(m); } });
    f.helmet(); if (withSkis) f.buildSkis(); else { f.uni.bibOn.value = 0; }
    f.apply(POSES.stand); return f;
  }
  private materials(skin: THREE.Texture): Record<string, THREE.Material> {
    const suit = new THREE.MeshPhysicalMaterial({ roughness: .7, sheen: .55, sheenRoughness: .45, sheenColor: 0xcfd8e6 }); this.bibC.width = 256; this.bibC.height = 256; const bt = new THREE.CanvasTexture(this.bibC); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 4; this.uni.bib.value = bt;
    suit.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uSuit: this.uni.suit, uAcc: this.uni.acc, uBib: this.uni.bib, uBibOn: this.uni.bibOn, uWet: this.uni.wet });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vRN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vRN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vRN; uniform vec3 uSuit, uAcc; uniform sampler2D uBib; uniform float uBibOn, uWet; float bibK = 0.;' + NOISE)
        .replace('#include <map_fragment>', `{ vec3 p = vP; float ax = abs( p.x ); vec3 c = mix( vec3( dot( uSuit, vec3( .3, .59, .11 ) ) ), uSuit, .84 ) * .86; vec3 ac = mix( vec3( dot( uAcc, vec3( .3, .59, .11 ) ) ), uAcc, .84 ) * .88; vec3 dark = vec3( .035, .038, .045 );
          float leg = step( p.y, .93 ), arm = step( .175, ax ) * step( .93, p.y ); float lx = ax - mix( .22, .11, clamp( ( p.y - .13 ) / .8, 0., 1. ) );
          float side = leg * smoothstep( .036, .042, lx ); float inner = leg * smoothstep( -.036, -.042, lx ); c = mix( c, dark, inner ); c = mix( c, ac, side );
          float yoke = smoothstep( 1.352, 1.356, p.y + ax * .25 ); c = mix( c, ac, yoke * ( 1. - arm ) ); c = mix( c, dark, arm * smoothstep( .27, .275, ax ) * ( 1. - smoothstep( .36, .365, ax ) ) ); c = mix( c, dark, ( 1. - leg ) * ( 1. - arm ) * smoothstep( .128, .132, ax ) * step( p.y, 1.3 ) );
          float seam = min( min( abs( lx - .039 ), abs( lx + .039 ) ) + ( 1. - leg ), abs( p.y - .955 ) ); c *= .62 + .38 * smoothstep( .0008, .003, seam );
          float zip = step( 0., vRN.z ) * smoothstep( .004, .002, ax ) * step( .95, p.y ); c = mix( c, vec3( .5 ), zip * .6 );
          bibK = uBibOn * step( ax, .168 - .05 * smoothstep( 1.36, 1.47, p.y ) ) * step( 1.035, p.y ) * step( p.y, 1.452 );
          vec2 bu = vec2( ( vRN.z > 0. ? p.x : -p.x ) / .34 + .5, ( p.y - 1.03 ) / .42 ); vec3 b = texture2D( uBib, bu ).rgb; if ( abs( vRN.x ) > .8 ) b = uAcc; c = mix( c, b, bibK ); c *= .94 + .1 * nz( p * 420. ); diffuseColor.rgb = c * ( 1. - uWet * .22 ); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, .3, uWet * .8 );')
        .replace('#include <normal_fragment_maps>', `{ vec3 q = vP; float k = 1. - bibK * .3; vec3 f1 = vec3( 26., 11., 26. ), f2 = vec3( 66., 27., 66. ); float e = .004; float h0 = nz( q * f1 ) + .45 * nz( q * f2 ); vec3 g = vec3( nz( ( q + vec3( e, 0, 0 ) ) * f1 ) + .45 * nz( ( q + vec3( e, 0, 0 ) ) * f2 ), nz( ( q + vec3( 0, e, 0 ) ) * f1 ) + .45 * nz( ( q + vec3( 0, e, 0 ) ) * f2 ), nz( ( q + vec3( 0, 0, e ) ) * f1 ) + .45 * nz( ( q + vec3( 0, 0, e ) ) * f2 ) ) - h0;
          float jn = exp( -pow( ( q.y - .53 ) * 9., 2. ) ) + exp( -pow( ( q.y - .95 ) * 8., 2. ) ) + .45; normal = normalize( normal - ( viewMatrix * vec4( g, 0. ) ).xyz * 2.3 * jn * k ); normal = normalize( normal + ( vec3( nz( q * 900. ), nz( q * 900. + 7. ), 0. ) - .5 ) * .16 * smoothstep( 6., 1., length( vViewPosition ) ) ); }`);
    };
    return { suit, skin: new THREE.MeshStandardMaterial({ map: skin, roughness: .58 }), glove: new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: .7 }), boot: new THREE.MeshStandardMaterial({ color: 0x20242b, roughness: .42 }) };
  }
  private helmet() {
    const c = V(0, 1.662, .052), hd = this.bones.head, off = c.clone().sub(this.J.head), R = V(.108, .122, .133);
    const pt = (az: number, el: number, k = 1) => V(Math.sin(az) * Math.cos(el) * R.x * k, Math.sin(el) * R.y * k, Math.cos(az) * Math.cos(el) * R.z * k * (Math.cos(az) < 0 ? 1.04 : 1)).add(off);
    const grid = (nu: number, nv: number, f: (u: number, v: number) => THREE.Vector3, m: THREE.Material) => { const P: number[] = [], I: number[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); P.push(p.x, p.y, p.z); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; I.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); const q = new THREE.Mesh(g, m); q.castShadow = true; hd.add(q); this.headParts.push(q); return q; };
    const lo = (az: number) => { const a = Math.abs(((az + Math.PI) % (2 * Math.PI)) - Math.PI) / RAD, t = Math.min(1, Math.max(0, (a - 58) / 22)), s = t * t * (3 - 2 * t); return (24 + (-46 - 24) * s + Math.max(0, a - 120) * .2) * RAD; };
    grid(72, 18, (u, v) => { const az = (u * 2 - 1) * Math.PI, l = lo(az); return pt(az, l + (90 * RAD - l) * (1 - v)); }, this.helmetM);
    const dark = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: .6, side: THREE.DoubleSide }); grid(72, 2, (u, v) => { const az = (u * 2 - 1) * Math.PI; return pt(az, lo(az) - .01, 1.0 - v * .12); }, dark);
    const G = (az: number, v: number) => { const e = 1 - Math.pow(Math.abs(az) / (74 * RAD), 5); return (-15 + 38 * v) * RAD * (.45 + .55 * e) + (1 - e) * .02 - (v < .3 ? Math.exp(-((az / .22) ** 2)) * -.1 : 0); };
    const lens = new THREE.MeshPhysicalMaterial({ color: 0x2a3550, metalness: .9, roughness: .05, iridescence: 1, iridescenceIOR: 1.7, clearcoat: 1, side: THREE.DoubleSide });
    grid(30, 8, (u, v) => { const az = (u * 2 - 1) * 72 * RAD; return pt(az, G(az, v), 1.035 + .035 * Math.sin(v * Math.PI)); }, lens);
    for (const s of [0, 1]) grid(30, 2, (u, v) => { const az = (u * 2 - 1) * 74 * RAD; return pt(az, G(az, s) + (s ? 1 : -1) * v * .05, 1.045 - v * .06); }, dark);
    for (const s of [-1, 1]) grid(2, 6, (u, v) => { const az = s * (70 + u * 8) * RAD; return pt(az, G(az * .95, v), 1.05); }, dark);
    grid(50, 2, (u, v) => { const az = (74 + u * 212) * RAD; return pt(az, (2 + v * 13) * RAD, 1.015); }, new THREE.MeshStandardMaterial({ color: 0x16181d, roughness: .8, side: THREE.DoubleSide }));
  }
  private buildSkis() {
    this.skiC.width = 64; this.skiC.height = 1024; const t = new THREE.CanvasTexture(this.skiC); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.skiMat = new THREE.MeshPhysicalMaterial({ map: t, roughness: .3, clearcoat: .8, clearcoatRoughness: .15 });
    const n = 60, P: number[] = [], U: number[] = [], I: number[] = []; // Einheitslänge 1, z von -.43 bis +.57
    for (let i = 0; i <= n; i++) { const u = i / n, z = u - .43, tip = Math.max(0, (u - .9) / .1), tail = Math.max(0, (.02 - u) / .02), w = (.0575 - .006 * Math.sin(u * Math.PI)) * Math.sqrt(Math.max(.02, 1 - tip ** 2.6)) * (1 - tail * .35), y = tip ** 2 * .085 + Math.max(0, (.05 - u)) * .12, h = .013 * (1 - tip * .6);
      for (const [x, o] of [[-w, 0], [w, 0], [w, h], [-w, h]]) { P.push(x, y + o, z); U.push(x < 0 ? .98 : .02, u); } }
    for (let i = 0; i < n; i++) for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]]) { const p = i * 4; I.push(p + a, p + b, p + 4 + a, p + b, p + 4 + b, p + 4 + a); }
    I.push(0, 3, 1, 1, 3, 2); let g: THREE.BufferGeometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); this.skiMat.side = THREE.DoubleSide;
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa1a9, metalness: .85, roughness: .35 }), blk = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: .5 });
    for (const s of ['L', 'R'] as const) { const k = this.skis[s], m = new THREE.Mesh(g, this.skiMat); m.name = 'ski'; m.castShadow = true; m.receiveShadow = true; k.add(m);
      const bx = (M: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), M); b.position.set(x, y, z); b.castShadow = true; k.add(b); };
      bx(blk, .085, .012, .36, 0, .019, -.12); bx(metal, .012, .045, .07, .052, .035, -.03); bx(metal, .012, .045, .07, -.052, .035, -.03); bx(metal, .1, .02, .02, 0, .045, .012); this.model.add(k); }
  }
  dress(a: Athlete, bib: number) {
    this.uni.suit.value.set(a.suitColor); this.uni.acc.value.set(a.helmetColor); this.helmetM.color.set(a.helmetColor);
    const c = this.bibC.getContext('2d')!; c.fillStyle = '#f4f5f7'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#0d4fa0'; c.fillRect(0, 0, 256, 46); c.fillRect(0, 226, 256, 30); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = 'bold 34px "Barlow Condensed", Arial Narrow, sans-serif'; { const t = H.banner[0]; if (t.length > 10) c.font = 'bold 26px "Barlow Condensed", Arial Narrow, sans-serif'; c.fillText(t, 128, 36, 246); } c.fillStyle = '#14181d'; c.font = 'bold 170px "Barlow Condensed", Arial Narrow, sans-serif'; c.fillText(String(bib), 128, 200); this.uni.bib.value!.needsUpdate = true;
    const sk = SKIS.find(s => s.id === a.gear.skis) ?? SKIS[0]; this.skiLen = { flug: 2.52, lang: 2.6, kurz: 2.38, renn: 2.48 }[sk.id] ?? 2.52;
    if (this.skiMat) { const k = this.skiC.getContext('2d')!; k.fillStyle = a.skiColor; k.fillRect(0, 0, 64, 1024); k.fillStyle = '#101318'; k.fillRect(0, 380, 64, 300); k.fillStyle = 'rgba(255,255,255,.92)'; k.fillRect(0, 366, 64, 8); k.fillRect(0, 686, 64, 8); k.save(); k.translate(32, 200); k.rotate(-Math.PI / 2); k.font = 'bold 44px "Barlow Condensed", Arial Narrow, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(sk.name.toUpperCase(), 0, 2); k.restore(); this.skiMat.map!.needsUpdate = true;
      for (const s of ['L', 'R'] as const) this.skis[s].getObjectByName('ski')!.scale.set(1, 1, this.skiLen); }
  }
  setWet(w: number) { this.uni.wet.value = w; }
  headVisible(v: boolean) { for (const h of this.headParts) h.visible = v; }
  /** Augenposition und Blickrichtung in Weltkoordinaten. */
  eye(pos: THREE.Vector3, quat: THREE.Quaternion) { this.root.updateMatrixWorld(true); const h = this.bones.head; pos.set(0, .062, .125).applyMatrix4(h.matrixWorld); h.getWorldQuaternion(quat); }

  apply(p: Pose, roll = 0) {
    const J = this.J, Q = this.Q, X = V(1, 0, 0), rx = (deg: number) => new THREE.Quaternion().setFromAxisAngle(X, deg * RAD), D = this;
    this.tilt.rotation.set(-0, 0, 0); this.tilt.rotation.x = -p.frame * RAD; this.tilt.rotation.z = -roll * RAD;
    const foot: Record<string, { ankle: THREE.Vector3; q: THREE.Quaternion }> = {};
    for (const s of ['L', 'R'] as const) { const sg = s === 'L' ? 1 : -1, bind = V(sg * p.footX, 0, sg * p.stagger * .5 + .12);
      const skiQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-p.skiPitch * RAD, sg * p.skiYaw * RAD, -sg * p.skiEdge * RAD, 'YXZ'));
      this.skis[s].position.copy(bind); this.skis[s].quaternion.copy(skiQ);
      const heel = p.heel + (s === 'R' ? Math.max(0, p.stagger) * 110 : 0); const fq = skiQ.clone().multiply(rx(heel)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -sg * 7 * RAD));
      const a = J[`foot${s}`].clone().sub(this.toe[s]).applyQuaternion(fq).add(V(0, .024, 0).applyQuaternion(skiQ)).add(bind); foot[s] = { ankle: a, q: fq }; }
    const mid = foot.L.ankle.clone().add(foot.R.ankle).multiplyScalar(.5);
    const pel = rx(90 - p.pelvis), tor = rx(90 - p.torso); Q.hips.copy(pel); Q.spine.copy(pel).slerp(tor, .5); Q.chest.copy(tor); Q.neck.copy(tor).slerp(rx(-p.head), .45); Q.head.copy(rx(-p.head)); Q.clavL.copy(tor); Q.clavR.copy(tor);
    const hipMid = J.thighL.clone().add(J.thighR).multiplyScalar(.5).sub(J.hips).applyQuaternion(pel), hips = V(0, mid.y + p.hipU, mid.z + p.hipF).sub(hipMid);
    const L1 = J.thighL.distanceTo(J.shinL), L2 = J.shinL.distanceTo(J.footL);
    for (const s of ['L', 'R'] as const) {
      const H = J[`thigh${s}`].clone().sub(J.hips).applyQuaternion(pel).add(hips), A = foot[s].ankle, d = A.clone().sub(H), l = Math.min(d.length(), (L1 + L2) * .9995), n = d.clone().normalize();
      const ca = (L1 * L1 + l * l - L2 * L2) / (2 * L1 * l), h = L1 * Math.sqrt(Math.max(0, 1 - ca * ca)); const fw = V((s === 'L' ? 1 : -1) * .12, .25, 1); fw.addScaledVector(n, -fw.dot(n)).normalize();
      const K = H.clone().addScaledVector(n, L1 * ca).addScaledVector(fw, h); aim(Q[`thigh${s}`], pel, J[`shin${s}`].clone().sub(J[`thigh${s}`]), K.clone().sub(H)); aim(Q[`shin${s}`], Q[`thigh${s}`], J[`foot${s}`].clone().sub(J[`shin${s}`]), A.clone().sub(K)); Q[`foot${s}`].copy(foot[s].q);
      const sg = s === 'L' ? 1 : -1, b = (p.aBack + sg * p.aAsym) * RAD, e = p.elbow * RAD, dir = (o: number, w: number) => V(sg * o, -Math.cos(w), -Math.sin(w)).normalize().applyQuaternion(tor);
      aim(Q[`arm${s}`], tor, J[`fore${s}`].clone().sub(J[`arm${s}`]), dir(p.aOut, b)); aim(Q[`fore${s}`], Q[`arm${s}`], J[`hand${s}`].clone().sub(J[`fore${s}`]), dir(p.aOut * (p.aOut > 1 ? 1 : .55), b - e)); Q[`hand${s}`].copy(Q[`fore${s}`]);
    }
    const inv = new THREE.Quaternion(); for (const b of BONES) { const pa = PARENT[b]; if (pa) this.bones[b].quaternion.copy(inv.copy(Q[pa]).invert().multiply(Q[b])); else { this.bones[b].quaternion.copy(Q[b]); this.bones[b].position.copy(hips); } }
    void D;
  }
  /** Freie Armrichtung (Trainer mit Fahne). */
  raiseRight(k: number) { const Q = this.Q, dir = V(-.25, Math.sin((78 - k * 130) * RAD), Math.cos((78 - k * 130) * RAD) * .8 + .1).normalize(); aim(Q.armR, Q.chest, this.J.foreR.clone().sub(this.J.armR), dir); aim(Q.foreR, Q.armR, this.J.handR.clone().sub(this.J.foreR), dir); Q.handR.copy(Q.foreR); for (const b of ['armR', 'foreR', 'handR'] as const) this.bones[b].quaternion.copy(Q[PARENT[b]!].clone().invert().multiply(Q[b])); }
  hand(out: THREE.Vector3) { this.root.updateMatrixWorld(true); return this.bones.handR.getWorldPosition(out); }
}
/** Bone global so drehen, dass seine Ruherichtung auf dir zeigt, ausgehend von der Drehung des Bezugs. */
function aim(out: THREE.Quaternion, ref: THREE.Quaternion, rest: THREE.Vector3, dir: THREE.Vector3) { const a = rest.normalize().applyQuaternion(ref), r = new THREE.Quaternion().setFromUnitVectors(a, dir.normalize()); out.copy(r.multiply(ref)); }
