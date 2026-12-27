import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Athlete } from '../types';
import { SKIS } from '../gear';
import { H } from '../hill';
import { ASSET, shared } from './engine';
import { bootMaterial, braidMaterial, decals, depthMaterial, gloveMaterial, helmetMaterial, skiMaterial, skinMaterial, suitMaterial, type FigUniforms } from './figmat';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'clavL', 'armL', 'foreL', 'handL', 'thighL', 'shinL', 'footL', 'clavR', 'armR', 'foreR', 'handR', 'thighR', 'shinR', 'footR'] as const;
type Bone = typeof BONES[number]; type Sex = 'm' | 'w'; const LR = ['L', 'R'] as const;
const PARENT: Partial<Record<Bone, Bone>> = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', clavL: 'chest', armL: 'clavL', foreL: 'armL', handL: 'foreL', clavR: 'chest', armR: 'clavR', foreR: 'armR', handR: 'foreR', thighL: 'hips', shinL: 'thighL', footL: 'shinL', thighR: 'hips', shinR: 'thighR', footR: 'shinR' };

/** Haltung in Figurkoordinaten: vorwärts = +z, oben = +y, links = +x. Winkel in Grad über der Waagerechten, 90 = aufrecht. */
export interface Pose {
  hipU: number; hipF: number; pelvis: number; torso: number;
  head: number; turn: number; // Blick: Höhe über der Waagerechten und Drehung nach links
  aOut: number; aBack: number; elbow: number; aAsym: number; // Arme in Grad: abgespreizt (90 = waagerecht), hinter den Rumpf (negativ = nach vorn), Beugung
  palm: number; wrist: number; // Handfläche nach hinten/unten gedreht (0 = zum Körper), Handrücken angehoben
  footX: number; stagger: number; skiPitch: number; skiYaw: number; skiEdge: number; heel: number; // heel = Fersenhub (Grad)
  frame: number; air: number; // air = 1 im Flug: Ausgleichsbewegungen, Flattern, Skibiegung
}
const pose = (p: Partial<Pose>): Pose => ({ hipU: .845, hipF: -.03, pelvis: 88, torso: 84, head: -3, turn: 0, aOut: 10, aBack: 2, elbow: 14, aAsym: 0, palm: 10, wrist: 0, footX: .13, stagger: 0, skiPitch: 0, skiYaw: 0, skiEdge: 0, heel: 0, frame: 0, air: 0, ...p });
export const POSES: Record<string, Pose> = {
  stand: pose({}),
  // Am Balken ist die Figur mit der Spur geneigt (rund 37°): 118 heißt hier in Wirklichkeit gut 80° aufrecht, Hände stützen seitlich auf dem Balken
  sit: pose({ hipU: .42, hipF: -.63, pelvis: 112, torso: 117, head: 6, aOut: 20, aBack: 8, elbow: 16, palm: 60, wrist: 52, footX: .165 }),
  // Hocke: Rücken fast parallel zur Spur, Brust auf den Oberschenkeln, Arme gestreckt am Rumpf, Blick über den Tisch
  crouchLow: pose({ hipU: .35, hipF: -.27, pelvis: 26, torso: 6, head: -13, aOut: 5, aBack: 1, elbow: 3, palm: 30, footX: .165 }),
  crouchHigh: pose({ hipU: .50, hipF: -.22, pelvis: 38, torso: 19, head: -10, aOut: 6, aBack: 4, elbow: 4, palm: 30, footX: .165 }),
  telemark: pose({ hipU: .53, hipF: -.02, pelvis: 86, torso: 82, head: -3, aOut: 86, aBack: -14, elbow: 7, palm: 0, wrist: 18, footX: .1, stagger: .5 }),
  parallel: pose({ hipU: .56, hipF: -.14, pelvis: 72, torso: 60, head: -4, aOut: 50, aBack: -34, elbow: 20, palm: 26, footX: .15 }),
  prep: pose({ hipU: .80, hipF: .02, pelvis: 76, torso: 66, head: -8, aOut: 68, aBack: -10, elbow: 8, palm: -6, wrist: 10, stagger: .06, air: .5 }),
  glide: pose({ hipU: .80, hipF: -.05, pelvis: 82, torso: 76, aOut: 20, aBack: -8, elbow: 24, palm: 18, footX: .15 }),
  brake: pose({ hipU: .68, hipF: -.1, pelvis: 78, torso: 70, head: -4, aOut: 46, aBack: -18, elbow: 26, palm: 30, wrist: 8, footX: .25, skiYaw: -9, skiEdge: -14 }),
  cheer: pose({ hipF: -.02, pelvis: 90, torso: 92, head: 9, aOut: 26, aBack: -170, elbow: 14, wrist: 14, footX: .14 }),
  sad: pose({ hipU: .815, hipF: -.05, pelvis: 82, torso: 74, head: -40, aOut: 7, aBack: -6, elbow: 10 }),
  fall: pose({ hipU: .30, hipF: -.38, pelvis: 28, torso: 14, head: 0, aOut: 62, aBack: -40, elbow: 34, aAsym: 26, footX: .34, stagger: .16, skiPitch: 14, skiYaw: 20, skiEdge: 24, heel: 6 }),
  coach: pose({ hipU: .852, hipF: -.02, pelvis: 90, torso: 88, head: 4, aOut: 14, aBack: 0, elbow: 14, footX: .14 }),
};
/** Fluglage aus Körper- und Skiwinkel: Arme fast gestreckt dicht neben der Hüfte, Kopf in Verlängerung des Rückens so weit angehoben, dass der Blick zwischen den Skispitzen auf den Hang geht. */
export function flightPose(body: number, ski: number, v: number, lean: number): Pose {
  const leg = Math.min(100, body + 9), len = .858, foot = Math.min(12, leg - 56), torso = body - 9; // Fuß kann höchstens etwa 34° gebeugt werden
  return pose({ hipU: Math.sin(leg * RAD) * len, hipF: Math.cos(leg * RAD) * len, pelvis: body + 1, torso, head: clamp(-24 + (torso - 10) * .3, -30, -8), aOut: 12, aBack: 7 + lean * 3, elbow: 5, palm: -30, wrist: 6,
    footX: Math.max(.12, .035 + 1.02 * Math.sin(v * RAD)), skiPitch: ski, skiYaw: v, skiEdge: v * .9, heel: clamp(ski - foot, 0, 52), air: 1 });
}
export const mixPose = (a: Pose, b: Pose, t: number): Pose => { const o = {} as Pose; for (const k in a) { const q = k as keyof Pose; o[q] = a[q] + (b[q] - a[q]) * t; } return o; };

// ---- Netz: eine Datei, zwei Körper. Verschiebungen _m1.._m3 sind die Stofffalten für Hocke, Flug und Telemark (tools/build_athlete.py).
interface Body { geo: Record<string, THREE.BufferGeometry>; J: Record<Bone, [number, number, number]>; skin: THREE.Texture }
let glb: Promise<any> | null = null; const bodies: Partial<Record<Sex, Promise<Body>>> = {}; let nrm: Promise<THREE.Texture> | null = null;
const tex = (f: string, srgb: boolean) => new THREE.TextureLoader().loadAsync(ASSET(f)).then(t => { t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
const loadBody = (x: Sex) => bodies[x] ??= Promise.all([glb ??= new GLTFLoader().loadAsync(ASSET('athlete.glb')), tex(x === 'w' ? 'skin_w.webp' : 'skin.webp', true)]).then(([g, skin]) => {
  const ex = (g.parser.json as any).extras, geo: Body['geo'] = {};
  g.scene.traverse((o: THREE.Object3D) => { const m = o as THREE.Mesh; if (!m.isMesh) return; const s = m.geometry, d = new THREE.BufferGeometry(); d.setIndex(s.index); for (const k of ['uv', 'skinIndex', 'skinWeight', '_m1', '_m2', '_m3', '_info']) { const a = s.getAttribute(k); if (a) d.setAttribute(k, a); }
    const p = s.getAttribute(x === 'w' ? '_pw' : 'position'), P = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { P[i * 3] = p.getX(i) * ex.scale; P[i * 3 + 1] = p.getY(i) * ex.scale; P[i * 3 + 2] = p.getZ(i) * ex.scale; }
    d.setAttribute('position', new THREE.BufferAttribute(P, 3)); d.setAttribute('normal', s.getAttribute(x === 'w' ? '_nw' : 'normal')); coarse(d); geo[o.name.replace('m_', '')] = d; });
  return { geo, J: ex[x], skin };
});

/** Das Netz ist aus Vierecken regelmäßig geteilt: Je vier Kinder ergeben wieder ihr Elternviereck. Das grobe Netz hängt hinter dem feinen im selben Index (Schatten, Trainer). */
function coarse(g: THREE.BufferGeometry) {
  const I = g.index!.array, n = I.length / 6, m = n / 4, q = (k: number, c: number) => c < 3 ? I[k * 3 + c] : I[(n + k) * 3 + 2]; g.userData.fine = I.length; g.userData.lod = [0, I.length]; if (m % 1) return;
  for (let j = 0; j < m; j++) for (let i = 1; i < 4; i++) if (g.getAttribute('position').getX(q(j, 2)) !== g.getAttribute('position').getX(q(j + i * m, 2))) return;
  const o = new Uint32Array(I.length + m * 6); o.set(I); for (let j = 0, k = I.length; j < m; j++) { const a = q(j, 0), b = q(j + m, 0), c = q(j + 2 * m, 0), d = q(j + 3 * m, 0); for (const v of [a, b, c, a, c, d]) o[k++] = v; }
  g.setIndex(new THREE.BufferAttribute(o, 1)); g.userData.lod = [I.length, m * 6];
}
/** Teile gleichen Materials zu einem Netz zusammenfassen: spart Zeichenaufrufe. */
function bundle(L: [THREE.BufferGeometry, THREE.Material][], to: THREE.Object3D, casts: (m: THREE.Material) => boolean) {
  const M = new Map<THREE.Material, THREE.BufferGeometry[]>(); for (const [g, m] of L) M.set(m, [...(M.get(m) ?? []), g]); return [...M].map(([m, g]) => { const q = new THREE.Mesh(g.length > 1 ? mergeGeometries(g)! : g[0], m); q.castShadow = casts(m); q.receiveShadow = true; to.add(q); return q; });
}

const NP = 5; // Stützpunkte des Zopfs
export class Figure {
  root = new THREE.Group();           // Bezug: Mitte zwischen den Bindungen, blickt nach -z (Sprungrichtung)
  private tilt = new THREE.Group(); private model = new THREE.Group(); private bones = {} as Record<Bone, THREE.Bone>; private J = {} as Record<Bone, THREE.Vector3>; private toe: Record<'L' | 'R', THREE.Vector3> = { L: V(), R: V() };
  private skis: Record<'L' | 'R', THREE.Group> = { L: new THREE.Group(), R: new THREE.Group() }; private rods: Record<'L' | 'R', THREE.Mesh[]> = { L: [], R: [] };
  private uni: FigUniforms = { suit: { value: new THREE.Color() }, acc: { value: new THREE.Color() }, ski: { value: new THREE.Color() }, bib: { value: null }, dec: { value: null }, nrm: { value: null }, wet: { value: 0 }, morph: { value: new THREE.Vector3() }, flap: { value: 0 }, time: shared.time, arm: { value: V() }, armD: { value: V() }, bones: { value: V() }, flexL: { value: new THREE.Vector2() }, flexR: { value: new THREE.Vector2() }, braid: { value: Array.from({ length: NP }, () => V()) } };
  private bibC = document.createElement('canvas'); private headParts: THREE.Object3D[] = []; private skiC = document.createElement('canvas'); private skiMeshes: THREE.Mesh[] = [];
  private Q = {} as Record<Bone, THREE.Quaternion>; private skiLen = 2.52; private feat: number[][] = []; private f = [0, 0, 0, 0, 0]; private last = -1; private noise = Math.random() * 100; private braid: THREE.Vector3[] = []; private bv: THREE.Vector3[] = []; private rootPrev = V(); private airS = 0; private hasBraid = false;

  static async create(withSkis = true, sex: Sex = 'm') {
    const b = await loadBody(sex), f = new Figure(), u = f.uni; if (sex === 'w') f.model.scale.setScalar(.955);
    u.nrm.value = await (nrm ??= tex('suit_n.webp', false)); u.dec.value = decals(); f.model.rotation.y = Math.PI; f.tilt.add(f.model); f.root.add(f.tilt);
    for (const k of BONES) { f.J[k] = V(...b.J[k]); f.Q[k] = new THREE.Quaternion(); const o = f.bones[k] = new THREE.Bone(); o.name = k; const p = PARENT[k]; o.position.copy(f.J[k]); if (p) { o.position.sub(f.J[p]); f.bones[p].add(o); } else f.model.add(o); }
    for (const s of LR) f.toe[s].copy(f.J[`foot${s}`]).add(V((s === 'L' ? 1 : -1) * .168, 0, .986).multiplyScalar(.185)).setY(0);
    u.arm.value.copy(f.J.armL); u.armD.value.copy(f.J.handL).sub(f.J.armL).normalize(); u.bones.value.set(f.J.shinL.y, f.J.thighL.y, f.J.handL.distanceTo(f.J.armL));
    f.model.updateMatrixWorld(true); const bones = BONES.map(k => f.bones[k]), sk = new THREE.Skeleton(bones, bones.map(o => new THREE.Matrix4().makeTranslation(-f.J[o.name as Bone].x, -f.J[o.name as Bone].y, -f.J[o.name as Bone].z)));
    f.bibC.width = f.bibC.height = 512; const bt = new THREE.CanvasTexture(f.bibC); bt.colorSpace = THREE.SRGBColorSpace; bt.anisotropy = 8; u.bib.value = bt;
    const mats: Record<string, THREE.Material> = { suit: suitMaterial(u, false), bib: suitMaterial(u, true), skin: skinMaterial(b.skin, sex === 'w'), glove: gloveMaterial(u), boot: bootMaterial(u) }, dep = depthMaterial(u);
    for (const k in b.geo) { if (k === 'bib' && !withSkis) continue; const m = new THREE.SkinnedMesh(b.geo[k], mats[k]); m.bind(sk, new THREE.Matrix4()); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; const L = b.geo[k].userData, R = (a: number, n: number) => b.geo[k].setDrawRange(a, n), low = () => R(L.lod[0], L.lod[1]); m.onBeforeRender = (_r, _s, c) => { const p = c as THREE.PerspectiveCamera; withSkis && V().setFromMatrixPosition(c.matrixWorld).distanceTo(f.root.position) * Math.tan(p.fov * RAD / 2) < 4.5 ? R(0, L.fine) : low(); }; m.onBeforeShadow = low; if (k === 'suit' || k === 'bib') m.customDepthMaterial = dep; m.name = k; f.model.add(m); if (k === 'skin') f.headParts.push(m); }
    f.helmet(sex); if (withSkis) f.buildSkis(); for (const k of ['stand', 'crouchLow', 'flug', 'telemark']) { f.solve(k === 'flug' ? flightPose(24, 18, 14, 0) : POSES[k], 0); f.feat.push([...f.f]); }
    f.apply(POSES.stand); return f;
  }
  private helmet(sex: Sex) {
    const c = V(0, 1.658, .046), hd = this.bones.head, off = c.clone().sub(this.J.head), R = V(.105, .122, .134), u = this.uni;
    const pt = (az: number, el: number, k = 1) => V(Math.sin(az) * Math.cos(el) * R.x * k, Math.sin(el) * R.y * k, Math.cos(az) * Math.cos(el) * R.z * k * (Math.cos(az) < 0 ? 1.05 : 1)).add(off);
    const L: [THREE.BufferGeometry, THREE.Material][] = [], put = (g: THREE.BufferGeometry, m: THREE.Material) => { L.push([g, m]); };
    const grid = (nu: number, nv: number, f: (u: number, v: number) => THREE.Vector3, m: THREE.Material) => { const P: number[] = [], U: number[] = [], I: number[] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); P.push(p.x, p.y, p.z); U.push(i / nu, j / nv); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i; I.push(a, a + nu + 1, a + 1, a + 1, a + nu + 1, a + nu + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
      const N = g.getAttribute('normal'); if (P[0] === P[nu * 3]) for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, n = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, n.x, n.y, n.z); N.setXYZ(b, n.x, n.y, n.z); } put(g, m); };
    // Schale: vorn über der Brille offen, über den Ohren tief, im Nacken etwas höher; Rand mit runder Lippe
    const lo = (az: number) => { const a = Math.abs(((az + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI) / RAD, s = THREE.MathUtils.smoothstep(a, 56, 80); return (24 - 72 * s + THREE.MathUtils.smoothstep(a, 105, 165) * 17) * RAD; };
    const shell = helmetMaterial(u); grid(84, 26, (a, v) => { const az = (a * 2 - 1) * Math.PI, l = lo(az); return pt(az, l + (89.9 * RAD - l) * Math.pow(1 - v, 1.0)); }, shell);
    grid(84, 5, (a, v) => { const az = (a * 2 - 1) * Math.PI, t = v * Math.PI, l = lo(az); return pt(az, l - Math.sin(t) * .035, 1 - (1 - Math.cos(t)) * .035); }, shell);
    const foam = new THREE.MeshStandardMaterial({ color: 0x101215, roughness: .95, side: THREE.DoubleSide }), rim = new THREE.MeshPhysicalMaterial({ color: 0x0e1013, roughness: .4, clearcoat: .4, side: THREE.DoubleSide });
    grid(64, 3, (a, v) => { const az = (a * 2 - 1) * Math.PI; return pt(az, lo(az) + .015, .935 - v * .13); }, foam);
    // Skibrille: Rahmen als runder Wulst, gewölbte Spiegelscheibe, Schaum zum Gesicht, Riemen mit Schnalle
    const S = 71 * RAD, edge = (az: number, s: number) => { const e = 1 - Math.pow(Math.min(1, Math.abs(az) / S), 6); return s > 0 ? (4 + 21 * Math.pow(e, .45)) * RAD : (4 - 25 * Math.pow(e, .45)) * RAD + Math.exp(-((az / .2) ** 2)) * .15; }, G = (az: number, v: number) => edge(az, -1) + (edge(az, 1) - edge(az, -1)) * v;
    const lens = new THREE.MeshPhysicalMaterial({ color: sex === 'w' ? 0x8f5a34 : 0x33506e, metalness: 1, roughness: .04, iridescence: .85, iridescenceIOR: 1.9, iridescenceThicknessRange: [240, 380], clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.5, side: THREE.DoubleSide });
    grid(40, 12, (a, v) => { const az = (a * 2 - 1) * S * .985; return pt(az, G(az, .03 + v * .94), 1.075 + .04 * Math.sin(v * Math.PI) * Math.cos(az * .8)); }, lens);
    grid(96, 8, (a, v) => { const t = a * 2 * Math.PI, az = Math.cos(t) * S * (1 - .0), s = Math.sin(t), l = (edge(az, 1) + edge(az, -1)) / 2, h = (edge(az, 1) - edge(az, -1)) / 2, w = v * 2 * Math.PI, r = .055; return pt(az * (1 + Math.cos(w) * .028), l + h * s * (1 + Math.cos(w) * .09), 1.066 + Math.sin(w) * r * .45); }, rim);
    grid(72, 2, (a, v) => { const t = a * 2 * Math.PI, az = Math.cos(t) * S * .97, s = Math.sin(t), l = (edge(az, 1) + edge(az, -1)) / 2, h = (edge(az, 1) - edge(az, -1)) / 2; return pt(az, l + h * s * .97, 1.06 - v * .17); }, foam);
    const strap = new THREE.MeshPhysicalMaterial({ map: strapTex(), roughness: .8, sheen: .4, side: THREE.DoubleSide }); grid(72, 3, (a, v) => { const az = (72 + a * 216) * RAD; return pt(az, (3 + v * 13.5) * RAD, 1.016 + .012 * Math.sin(v * Math.PI)); }, strap);
    for (const s of [-1, 1]) grid(5, 5, (a, v) => { const az = s * (71 + a * 8) * RAD; return pt(az, (1.5 + v * 16) * RAD, 1.05 + .03 * Math.sin(v * Math.PI)); }, rim);
    // Kinnriemen
    const web = new THREE.MeshStandardMaterial({ color: 0x17191d, roughness: .85 }), J0 = this.J.head, rel = (x: number, y: number, z: number) => V(x, y, z).sub(J0), dy = sex === 'w' ? .004 : -.004;
    for (const s of [-1, 1]) { const cu = new THREE.CatmullRomCurve3([rel(s * .088, 1.612, .052), rel(s * .076, 1.578 + dy, .070), rel(s * .057, 1.545 + dy, .092), rel(s * .026, 1.526 + dy, .112), rel(0, 1.5225 + dy, .116)]); const g = new THREE.TubeGeometry(cu, 20, .0065, 6); put(g, web); }
    this.headParts.push(...bundle(L, hd, m => m === shell));
    if (sex === 'w') this.buildBraid();
  }
  /** Geflochtener Zopf aus drei Strängen; schwingt über fünf Stützpunkte. */
  private buildBraid() {
    this.hasBraid = true; const P: number[] = [], N: number[] = [], T: number[] = [], I: number[] = [], n = 64, m = 8, L = .25;
    for (let s = 0; s < 3; s++) { const c = (t: number) => { const a = t * L * 118 + s * 2 * Math.PI / 3, k = (1 - .45 * t * t) * (t > .93 ? .75 - (t - .93) * 3 : 1); return [Math.sin(a) * .0125 * k, Math.sin(2 * a) * .0065 * k, k * .0105] as const; }, b = P.length / 3;
      for (let i = 0; i <= n; i++) for (let j = 0; j < m; j++) { const t = i / n, [x, y, r] = c(t), a = j / m * 2 * Math.PI; P.push(x + Math.cos(a) * r, y + Math.sin(a) * r, 0); N.push(Math.cos(a), Math.sin(a), 0); T.push(t, a + s * 2); }
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = b + i * m + j, d = b + i * m + (j + 1) % m; I.push(a, d, a + m, d, d + m, a + m); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I);
    const h = new THREE.Mesh(g, braidMaterial(this.uni)); h.castShadow = h.receiveShadow = true; h.frustumCulled = false; this.model.add(h); this.headParts.push(h);
    // Haaransatz im Nacken unter dem Helm
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 14, 0, Math.PI, .2, 2.2), braidMaterial(null)); cap.scale.set(.066, .062, .068); cap.rotation.y = Math.PI; cap.position.set(0, 1.600, .010).sub(this.J.head); this.bones.head.add(cap); this.headParts.push(cap);
  }
  private buildSkis() {
    this.skiC.width = 256; this.skiC.height = 2048; const t = new THREE.CanvasTexture(this.skiC); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    // Querschnitt mit gefasten Kanten; Umriss mit Taillierung, Schaufel hochgebogen. Einheitslänge 1, z von -.43 bis +.57
    const n = 72, P: number[] = [], U: number[] = [], I: number[] = [], prof = [[-1, .12, 0], [-.93, 0, .5], [.93, 0, .98], [1, .12, 1], [1, .72, 0], [.9, 1, .01], [-.9, 1, .49], [-1, .72, .5]], m = prof.length;
    for (let i = 0; i <= n; i++) { const q = i / n, u = q < .8 ? q / .8 * .86 : .86 + (q - .8) / .2 * .14, z = u - .43, tip = Math.max(0, (u - .885) / .115), tail = Math.max(0, (.03 - u) / .03), w = (.0475 + .0055 * Math.pow(Math.abs(u - .42) / .5, 1.6)) * Math.sqrt(Math.max(.004, 1 - tip ** 3.2)) * Math.sqrt(1 - tail * tail * .55), y = tip ** 1.9 * .10 + Math.max(0, .06 - u) ** 2 * 4, h = (.0085 + .0075 * Math.exp(-(((u - .43) / .17) ** 2))) * (1 - tip * .45);
      for (const [x, o, c] of prof) { P.push(x * w, y + o * h, z); U.push(c, u); } }
    for (let i = 0; i < n; i++) for (let a = 0; a < m; a++) { const b = (a + 1) % m, p = i * m; I.push(p + a, p + b, p + m + a, p + b, p + m + b, p + m + a); }
    for (let a = 1; a < m - 1; a++) I.push(0, a + 1, a); let g: THREE.BufferGeometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals();
    const metal = new THREE.MeshStandardMaterial({ color: 0xb4bac2, metalness: 1, roughness: .28 }), blk = new THREE.MeshStandardMaterial({ color: 0x131519, roughness: .55 }), alu = new THREE.MeshStandardMaterial({ color: 0x3a3f47, metalness: .8, roughness: .42 });
    for (const s of LR) { const k = this.skis[s], mt = skiMaterial(t), q = new THREE.Mesh(g, mt.material); q.name = 'ski'; q.onBeforeRender = () => mt.flex.value.copy((s === 'L' ? this.uni.flexL : this.uni.flexR).value); q.castShadow = true; q.receiveShadow = true; q.frustumCulled = false; this.skiMeshes.push(q); k.add(q);
      const L: [THREE.BufferGeometry, THREE.Material][] = [], bx = (M: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => { L.push([new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), M]); };
      bx(blk, .078, .006, .30, 0, .0185, -.10); bx(alu, .090, .005, .085, 0, .0215, .0); for (const e of [-1, 1]) { bx(alu, .006, .034, .075, e * .0505, .036, -.012); bx(metal, .010, .010, .022, e * .0535, .046, -.022); } bx(alu, .088, .016, .012, 0, .040, .040, -.25); bx(blk, .060, .014, .055, 0, .0265, -.215); bundle(L, k, () => false); // Zehenbacken, Bügel, Fersenauflage
      const cyl = (r: number, M: THREE.Material) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), M); this.model.add(c); this.rods[s].push(c); }; cyl(.0052, metal); cyl(.0042, metal); cyl(.0022, blk); cyl(.0022, blk); this.model.add(k); }
  }
  dress(a: Athlete, bib: number) {
    const u = this.uni; for (const [c, h] of [[u.suit.value, a.suitColor], [u.acc.value, a.helmetColor]] as const) { const q = { h: 0, s: 0, l: 0 }; c.set(h).getHSL(q, THREE.SRGBColorSpace); c.setHSL(q.h, q.s * .80, q.l * .94, THREE.SRGBColorSpace); } /* Stoff schluckt Farbe */ u.ski.value.set(a.skiColor); const F = '"Barlow Condensed", "Arial Narrow", sans-serif';
    { const c = this.bibC.getContext('2d')!, W = 512; c.fillStyle = '#eef0f3'; c.fillRect(0, 0, W, W); c.fillStyle = '#123f7c'; c.fillRect(0, 0, W, 158); c.fillStyle = '#c4161f'; c.fillRect(0, 158, W, 8); c.fillStyle = '#123f7c'; c.fillRect(0, 440, W, 72); c.textAlign = 'center'; c.fillStyle = '#fff'; const t = H.banner[0]; c.font = `700 ${t.length > 10 ? 50 : 62}px ${F}`; c.fillText(t, W / 2, 140, 290); c.font = `600 34px ${F}`; c.fillText(H.banner[1], W / 2, 477, 300); c.fillStyle = '#101317'; c.font = `700 262px ${F}`; c.fillText(String(bib), W / 2, 374, 300); c.fillStyle = 'rgba(13,79,160,.9)'; c.font = `600 30px ${F}`; c.fillText('FIRNKRISTALL', W / 2, 420, 300); u.bib.value!.needsUpdate = true; }
    const sk = SKIS.find(s => s.id === a.gear.skis) ?? SKIS[0]; this.skiLen = { flug: 2.52, lang: 2.6, kurz: 2.38, renn: 2.48 }[sk.id] ?? 2.52;
    if (this.skiMeshes.length) { const k = this.skiC.getContext('2d')!, col = new THREE.Color(a.skiColor), hsl = { h: 0, s: 0, l: 0 }; col.getHSL(hsl); const dk = '#' + new THREE.Color().setHSL(hsl.h, hsl.s * .9, hsl.l * .38).getHexString(), base = a.skiColor;
      const word = (t: string, x: number, y: number, px: number, f: string, w = 900) => { k.save(); k.translate(x, y); k.rotate(Math.PI / 2); k.font = `italic 700 ${px}px ${F}`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillStyle = f; k.fillText(t, 0, 4, w); k.restore(); };
      // links Oberseite, rechts Belag; oben im Bild = Schaufel
      const g = k.createLinearGradient(0, 0, 0, 2048); g.addColorStop(0, base); g.addColorStop(.36, base); g.addColorStop(.52, dk); g.addColorStop(1, dk); k.fillStyle = g; k.fillRect(0, 0, 128, 2048); k.fillStyle = 'rgba(255,255,255,.92)'; for (const [y, h] of [[690, 10], [712, 26], [752, 6], [1440, 8]]) { k.save(); k.transform(1, .5, 0, 1, 0, 0); k.fillRect(0, y - 32, 128, h); k.restore(); }
      word('FIRNKRISTALL', 64, 330, 96, '#ffffff', 520); word(sk.name.toUpperCase(), 64, 860, 34, 'rgba(255,255,255,.85)'); word(sk.name.toUpperCase(), 64, 1690, 62, 'rgba(255,255,255,.92)', 420);
      k.fillStyle = '#15171b'; k.fillRect(128, 0, 128, 2048); k.fillStyle = base; k.fillRect(128, 90, 128, 620); k.fillRect(128, 1560, 128, 330); word('FIRNKRISTALL', 192, 400, 100, '#ffffff', 560); word(String(Math.round(this.skiLen * 100)), 192, 1725, 90, '#ffffff'); k.fillStyle = 'rgba(0,0,0,.34)'; for (let i = 0; i < 5; i++) k.fillRect(145 + i * 23, 0, 5, 2048); k.fillStyle = 'rgba(255,255,255,.16)'; for (let i = 0; i < 5; i++) k.fillRect(150 + i * 23, 0, 2, 2048);
      const t = (this.skiMeshes[0].material as THREE.MeshPhysicalMaterial).map!; t.needsUpdate = true; for (const m of this.skiMeshes) m.scale.set(1, 1, this.skiLen); }
  }
  setWet(w: number) { this.uni.wet.value = w; }
  headVisible(v: boolean) { for (const h of this.headParts) h.visible = v; }
  /** Augenposition und Blickrichtung in Weltkoordinaten. */
  eye(pos: THREE.Vector3, quat: THREE.Quaternion) { this.root.updateMatrixWorld(true); const h = this.bones.head; pos.set(0, .055, .115).applyMatrix4(h.matrixWorld); h.getWorldQuaternion(quat); }

  /** Gelenke aus der Haltung lösen; t treibt die kleinen Ausgleichsbewegungen, 0 = ruhig. */
  private solve(p: Pose, roll: number, t = 0) {
    const J = this.J, Q = this.Q, X = V(1, 0, 0), Y = V(0, 1, 0), rx = (deg: number) => new THREE.Quaternion().setFromAxisAngle(X, deg * RAD), n = (f: number, o: number) => t ? Math.sin(t * f + o) * .6 + Math.sin(t * f * 1.73 + o * 2.1) * .4 : 0, air = p.air, calm = 1 - air;
    this.tilt.rotation.x = -p.frame * RAD; this.tilt.rotation.z = -roll * RAD;
    const foot: Record<string, { ankle: THREE.Vector3; q: THREE.Quaternion }> = {};
    for (const s of LR) { const sg = s === 'L' ? 1 : -1, o = s === 'L' ? 0 : 2.4, bind = V(sg * p.footX, 0, sg * p.stagger * .5 + .12);
      const skiQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(p.skiPitch + air * n(3.1, o) * .7) * RAD, sg * (p.skiYaw + air * n(2.3, o + 1) * .5) * RAD, -sg * (p.skiEdge + air * n(4.2, o) * 1.6) * RAD, 'YXZ'));
      this.skis[s].position.copy(bind); this.skis[s].quaternion.copy(skiQ);
      const heel = p.heel + (s === 'R' ? Math.max(0, p.stagger) * 100 : 0); const fq = skiQ.clone().multiply(rx(heel)).multiply(new THREE.Quaternion().setFromAxisAngle(Y, -sg * 9.65 * RAD));
      const a = J[`foot${s}`].clone().sub(this.toe[s]).applyQuaternion(fq).add(V(0, .024, 0).applyQuaternion(skiQ)).add(bind); foot[s] = { ankle: a, q: fq }; }
    const mid = foot.L.ankle.clone().add(foot.R.ankle).multiplyScalar(.5), br = calm * n(1.5, 0) * .5;
    const pel = rx(90 - p.pelvis), tor = rx(90 - p.torso - br - air * n(2.1, .5) * .7).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), clamp(roll * .12, -4, 4) * RAD * (.3 + air))); Q.hips.copy(pel); Q.spine.copy(pel).slerp(tor, .5); Q.chest.copy(tor);
    const hq = new THREE.Quaternion().setFromAxisAngle(Y, (p.turn + n(.55, 1) * calm * 3) * RAD).multiply(rx(-p.head + n(.9, 3) * (1.2 - air * .7))).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), clamp(-roll * .35, -9, 9) * RAD * air)); Q.neck.copy(tor).slerp(hq, .45); Q.head.copy(hq); // der Kopf bleibt bei Schräglage eher waagerecht
    const hipMid = J.thighL.clone().add(J.thighR).multiplyScalar(.5).sub(J.hips).applyQuaternion(pel), hips = V(), L1 = J.thighL.distanceTo(J.shinL), L2 = J.shinL.distanceTo(J.footL), leg = L1 + L2; // Haltungen gelten für 87 cm Beinlänge; das Knie bleibt immer leicht gebeugt
    for (let k = leg / .868, r = 0; r < 4; r++) { hips.set(calm * n(.7, 2) * .004, mid.y + p.hipU * k + br * .002, mid.z + p.hipF * k).sub(hipMid); const far = Math.max(...LR.map(s => J[`thigh${s}`].clone().sub(J.hips).applyQuaternion(pel).add(hips).distanceTo(foot[s].ankle))); if (far <= leg * .988) break; k *= leg * .986 / far; }
    const chest = hips.clone().add(J.spine.clone().sub(J.hips).applyQuaternion(pel)).add(J.chest.clone().sub(J.spine).applyQuaternion(Q.spine));
    LR.forEach((s, i) => {
      const H0 = J[`thigh${s}`].clone().sub(J.hips).applyQuaternion(pel).add(hips), A = foot[s].ankle, d = A.clone().sub(H0), l = Math.min(d.length(), (L1 + L2) * .9995), nn = d.clone().normalize(), sg = s === 'L' ? 1 : -1;
      const ca = (L1 * L1 + l * l - L2 * L2) / (2 * L1 * l), h = L1 * Math.sqrt(Math.max(0, 1 - ca * ca)); const fw = V(sg * .12, .25, 1); fw.addScaledVector(nn, -fw.dot(nn)).normalize();
      const K = H0.clone().addScaledVector(nn, L1 * ca).addScaledVector(fw, h), th = K.clone().sub(H0), sh = A.clone().sub(K); aim(Q[`thigh${s}`], pel, J[`shin${s}`].clone().sub(J[`thigh${s}`]), th.clone()); aim(Q[`shin${s}`], Q[`thigh${s}`], J[`foot${s}`].clone().sub(J[`shin${s}`]), sh.clone()); Q[`foot${s}`].copy(foot[s].q);
      // Arme: Hände steuern im Flug leicht nach und gleichen eine Schräglage ungleich aus (tiefe Seite weiter ab); Becken und Oberschenkel halten sie auf Abstand
      const tilt = clamp(sg * roll, -14, 14) * air, b = (p.aBack + sg * p.aAsym + air * n(2.7, i * 2 + 1) * 1.8 - tilt * .5 + calm * n(1.1, i) * 1.2) * RAD, e = (p.elbow + air * (n(3.3, i * 3) * 2.5 + Math.max(0, -tilt) * .8)) * RAD, base = p.aOut + air * (Math.max(0, tilt) * 1.3 + n(1.9, i * 2) * 1.5);
      const a1 = J[`fore${s}`].distanceTo(J[`arm${s}`]), a2 = J[`hand${s}`].distanceTo(J[`fore${s}`]), c0 = J[`clav${s}`], cd = J[`arm${s}`].clone().sub(c0), da = V(), df = V(), S0 = V(), qc = Q[`clav${s}`];
      const set = (o: number) => { da.set(sg * Math.sin(o * RAD), -Math.cos(o * RAD) * Math.cos(b), -Math.cos(o * RAD) * Math.sin(b)); const up = Math.max(0, Math.acos(clamp(-da.y, -1, 1)) - 40 * RAD) * .24, ax = V().crossVectors(cd, da); qc.identity(); if (up > .001 && ax.lengthSq() > 1e-6) qc.setFromAxisAngle(ax.normalize(), up * Math.min(1, ax.length())); // Schultergürtel geht erst bei gehobenem Arm mit
        S0.copy(cd).applyQuaternion(qc).add(c0).sub(J.chest).applyQuaternion(tor).add(chest); qc.premultiply(tor); df.set(-sg * .12, 0, 1); df.addScaledVector(da, -df.dot(da)).normalize().multiplyScalar(Math.sin(e)).addScaledVector(da, Math.cos(e)); da.applyQuaternion(tor); df.applyQuaternion(tor); };
      const ip = pel.clone().invert(), hc = hips.clone().add(hipMid), free = () => { let m = 9; for (const l of [.55, 1, 1.32]) { const q = S0.clone().addScaledVector(da, a1).addScaledVector(df, a2 * l), w = q.clone().sub(hc).applyQuaternion(ip), h = q.sub(H0), u = clamp(h.dot(th) / th.lengthSq(), 0, 1); m = Math.min(m, h.addScaledVector(th, -u).length() - .128, (Math.hypot(w.x / .215, (w.y - .05) / .30, w.z / .165) - 1) * .17); } return m; };
      set(base); if (base < 50 && free() < 0) { let lo = base, hi = base + 45; for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; set(m); if (free() < 0) lo = m; else hi = m; } set(hi); }
      const ar = J[`hand${s}`].clone().sub(J[`fore${s}`]), tw = (k: number) => new THREE.Quaternion().setFromAxisAngle(ar, sg * (p.palm + air * n(2.2, i) * 6) * k * RAD); aim(Q[`arm${s}`], tor, J[`fore${s}`].clone().sub(J[`arm${s}`]), da.clone()); aim(Q[`fore${s}`], Q[`arm${s}`], ar.clone(), df.clone()); ar.normalize();
      Q[`fore${s}`].multiply(tw(.45)); Q[`hand${s}`].copy(Q[`fore${s}`]).multiply(tw(.55)).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), sg * (p.wrist + air * n(2.9, i * 4) * 4) * RAD));
      this.f[i] = Math.acos(clamp(th.dot(sh) / (th.length() * sh.length()), -1, 1)); this.f[2] = (i ? this.f[2] : 0) + Math.acos(clamp(-th.clone().normalize().dot(Y.clone().applyQuaternion(tor)), -1, 1)) * .5; this.f[3 + i] = Math.acos(clamp(-da.dot(Y.clone().applyQuaternion(tor)), -1, 1)) * .8;
    });
    const inv = new THREE.Quaternion(); for (const b of BONES) { const pa = PARENT[b]; if (pa) this.bones[b].quaternion.copy(inv.copy(Q[pa]).invert().multiply(Q[b])); else { this.bones[b].quaternion.copy(Q[b]); this.bones[b].position.copy(hips); } }
    // Bindung: Stab von der Fersenauflage zum Absatz, Seilzug von den Backen
    for (const s of LR) if (this.rods[s].length) { const k = this.skis[s], on = (x: number, y: number, z: number) => V(x, y, z).applyQuaternion(k.quaternion).add(k.position), sg = s === 'L' ? 1 : -1, heel = (x: number, y: number, z: number) => V(x, y - J[`foot${s}`].y, z).applyAxisAngle(Y, sg * 9.65 * RAD).applyQuaternion(foot[s].q).add(foot[s].ankle), h = heel(0, .034, -.088), a = on(0, .028, -.20), m = a.clone().lerp(h, .55).add(V(0, .004, -.028).applyQuaternion(k.quaternion)), R = this.rods[s];
      span(R[0], a, m); span(R[1], m, h); span(R[2], on(.0505, .036, -.03), heel(.041, .030, -.045)); span(R[3], on(-.0505, .036, -.03), heel(-.041, .030, -.045)); }
  }
  apply(p: Pose, roll = 0) {
    const t = shared.time.value, dt = this.last < 0 ? 0 : clamp(t - this.last, 0, .1); this.last = t; this.solve(p, roll, t + this.noise);
    if (this.feat.length === 4) { const w = this.feat.map(g => 1 / (g.reduce((a, x, i) => a + (x - this.f[i]) ** 2, 0) ** 2 + 1e-5)), s = w[0] + w[1] + w[2] + w[3]; this.uni.morph.value.set(w[1] / s, w[2] / s, w[3] / s); }
    this.airS += (p.air - this.airS) * (1 - Math.exp(-dt * 6)); if (!dt) this.airS = p.air; this.uni.flap.value = this.airS;
    // Ski biegen sich im Luftstrom durch und federn an den Enden
    const T = t + this.noise, a = this.airS; this.uni.flexL.value.set(.018 * a + Math.sin(T * 9.1) * .004 * a, Math.sin(T * 41) * .0045 * a + Math.sin(T * 27 + 1) * .003 * a); this.uni.flexR.value.set(.018 * a + Math.sin(T * 8.3 + 2) * .004 * a, Math.sin(T * 38 + 2) * .0045 * a + Math.sin(T * 25) * .003 * a);
    if (this.hasBraid) this.swing(dt, p.air);
  }
  /** Zopf: Kette aus kurzen Gliedern, gerechnet relativ zur Figur; Fahrtwind zieht ihn nach hinten, der Rücken hält ihn auf. */
  private swing(dt: number, air: number) {
    this.root.updateMatrixWorld(true); const O = this.root.position, at = (m: THREE.Matrix4) => m.clone().setPosition(V().setFromMatrixPosition(m).sub(O)), hd = at(this.bones.head.matrixWorld), ch = at(this.bones.chest.matrixWorld), ci = ch.clone().invert(), L = .058 * this.model.scale.x, B = this.braid;
    const anchor = V(0, -.030, -.082).applyMatrix4(hd), dir = V(0, -.85, -.5).transformDirection(hd), shift = O.clone().sub(this.rootPrev); this.rootPrev.copy(O); const cut = shift.length() > 6 || !dt;
    const limit = () => { B[0].copy(anchor); B[1].lerp(anchor.clone().addScaledVector(dir, L), .35); for (let i = 1; i < NP; i++) { const q = B[i].clone().applyMatrix4(ci), back = -.135 + .05 * clamp((q.y - .20) / .14, 0, 1); if (q.y < .40 && q.z > back) { q.z = back; B[i].copy(q.applyMatrix4(ch)); } const d = B[i].clone().sub(B[i - 1]); B[i].copy(B[i - 1]).addScaledVector(d.normalize(), L); } };
    if (!B.length || cut) { B.length = 0; this.bv = []; for (let i = 0; i < NP; i++) { B.push(anchor.clone().addScaledVector(V(0, -1, .1), L * i)); this.bv.push(V()); } for (let r = 0; r < 4; r++) limit(); }
    else { const h = Math.min(dt, .04), wind = shift.multiplyScalar(-1 / dt).clampLength(0, 32).add(V(Math.sin(this.last * 13) * 2.5 * air, Math.sin(this.last * 19) * 2.5 * air, 0)), old = B.map(q => q.clone());
      for (let i = 1; i < NP; i++) { const v = this.bv[i]; v.y -= 9.8 * h; v.addScaledVector(wind, h * .6).multiplyScalar(Math.exp(-h * 3)).clampLength(0, 5); B[i].addScaledVector(v, h); } limit(); limit(); for (let i = 1; i < NP; i++) this.bv[i].copy(B[i]).sub(old[i]).divideScalar(h); }
    const inv = at(this.model.matrixWorld).invert(); B.forEach((q, i) => this.uni.braid.value[i].copy(q).applyMatrix4(inv));
  }
  /** Freie Armrichtung (Trainer mit Fahne). */
  raiseRight(k: number) { const Q = this.Q, dir = V(-.25, Math.sin((78 - k * 130) * RAD), Math.cos((78 - k * 130) * RAD) * .8 + .1).normalize(); aim(Q.armR, Q.chest, this.J.foreR.clone().sub(this.J.armR), dir); aim(Q.foreR, Q.armR, this.J.handR.clone().sub(this.J.foreR), dir); Q.handR.copy(Q.foreR); for (const b of ['armR', 'foreR', 'handR'] as const) this.bones[b].quaternion.copy(Q[PARENT[b]!].clone().invert().multiply(Q[b])); }
  hand(out: THREE.Vector3) { this.root.updateMatrixWorld(true); return this.bones.handR.getWorldPosition(out); }
}
/** Bone global so drehen, dass seine Ruherichung auf dir zeigt, ausgehend von der Drehung des Bezugs. */
function aim(out: THREE.Quaternion, ref: THREE.Quaternion, rest: THREE.Vector3, dir: THREE.Vector3) { const a = rest.normalize().applyQuaternion(ref), r = new THREE.Quaternion().setFromUnitVectors(a, dir.normalize()); out.copy(r.multiply(ref)); }
const UP = V(0, 1, 0);
/** Zylinder der Länge 1 zwischen zwei Punkte spannen. */
function span(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) { const d = b.clone().sub(a), l = Math.max(1e-4, d.length()); m.position.copy(a).addScaledVector(d, .5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(UP, d.divideScalar(l)); }
function strapTex() { const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const k = c.getContext('2d')!; k.fillStyle = '#15171b'; k.fillRect(0, 0, 1024, 64); k.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 0; i < 1024; i += 4) k.fillRect(i, 0, 2, 64); k.fillStyle = '#e8ebef'; k.font = '700 40px "Barlow Condensed", "Arial Narrow", sans-serif'; k.textAlign = 'center'; for (const x of [170, 512, 854]) k.fillText('GRATWIND', x, 47); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
