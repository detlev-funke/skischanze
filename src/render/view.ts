/** Übersetzt den Simulationszustand in Haltung, Kamera und Effekte; zeichnet für die Wiederholung auf. */
import * as THREE from 'three';
import { H, groundY, halfWidth, inrunAt, mapS, mapW, slopeAt } from '../hill';
import type { Jump } from '../physics';
import { POSES, Figure, flightPose, mixPose, type Pose } from './figure';
import type { Fx } from './fx';
import type { Engine } from './engine';
import type { Terrain } from './terrain';

export interface Frame { t: number; x: number; y: number; z: number; pose: Pose; roll: number; yaw: number; speed: number; phase: Jump['phase']; s: number; h: number; ps: number; fallen: boolean }
export type CamMode = 'ich' | 'aussen' | 'tv';
const V = THREE.Vector3, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export class JumpView {
  frames: Frame[] = []; private cur: Pose = { ...POSES.sit }; private yaw = 0; private frame0 = 11.2; mood: 'cheer' | 'sad' | '' = '';
  constructor(public fig: Figure, private fx: Fx) { }
  begin(j: Jump) { this.frames = []; this.cur = { ...POSES.sit, frame: 38.7 }; this.yaw = 0; this.mood = ''; this.sync(j, 1); }
  private target(j: Jump): Pose {
    const a = -j.ski;
    if (j.phase === 'gate') { const look = smooth(-.35, .45, Math.sin(j.t * .55 - .2)); return { ...POSES.sit, frame: inrunAt(j.d).a * 57.2958, torso: 117 + Math.sin(j.t * 1.3) * 1.2, head: 4 + 32 * look, turn: -H.coach * 16 * look }; }
    if (j.phase === 'inrun') { const f = inrunAt(j.d).a * 57.2958; const c = mixPose(POSES.crouchHigh, POSES.crouchLow, j.crouch); c.frame = f; c.torso -= j.bal * 9; c.hipF += j.bal * .06; c.hipU += Math.sin(j.t * 23) * .004 * Math.min(1, j.v / 20); if (j.extend > 0) { const e = flightPose(j.body + f, 0, 0, 0); e.skiPitch = 0; e.heel = 8; e.frame = f; e.footX = .165; const k = j.extend; return mixPose(c, e, k * k * (3 - 2 * k)); } this.frame0 = f; return c; }
    if (j.phase === 'flight') { const f = this.frame0 * Math.max(0, 1 - j.phaseT * 2.2), p = flightPose(j.body + f, j.ski + f, j.vopen, 0); p.frame = f; if (j.fallen) return { ...POSES.fall, skiPitch: j.ski }; if (!j.landing) return p; const q = { ...POSES.prep, skiPitch: j.ski, torso: Math.min(74, j.body) }; if (j.landing === 2) { q.aOut = 40; q.aBack = -34; q.elbow = 16; q.stagger = 0; } return mixPose(p, q, clamp(j.landT / .7, 0, 1)); }
    if (j.fallen || j.lateFall && j.fallT < 2.2) return { ...POSES.fall, frame: a };
    const land = j.landing === 1 ? mixPose(POSES.parallel, POSES.telemark, j.telemark) : POSES.parallel, up = clamp((j.phaseT - 1.1) / 1.2, 0, 1); let p = mixPose(land, POSES.glide, up); p = mixPose(p, mixPose(POSES.brake, POSES.parallel, Math.abs(j.swing)), Math.min(1, j.brake) * clamp(j.v / 6, 0, 1)); if (j.v < 7 && this.mood) p = mixPose(p, POSES[this.mood], clamp((7 - j.v) / 4, 0, 1));
    p.hipU -= j.comp * .16; p.torso -= j.bal * 16 + j.comp * 10; p.frame = a; return p;
  }
  sync(j: Jump, dt: number) {
    const fast = j.phase === 'flight' ? 16 : j.phase === 'inrun' ? (j.extend > 0 ? 13 : lerp(1.5, 13, clamp(j.phaseT / 2.2, 0, 1))) : 8, /* aus dem Sitz gemächlich in die Hocke gleiten */ k = j.phase === 'gate' ? 1 : 1 - Math.exp(-dt * fast); this.cur = mixPose(this.cur, this.target(j), k);
    const slid = j.fallen || j.lateFall && j.fallT < 2.2; const yaw = slid ? Math.sin(j.fallT * 1.9) * 1.7 : -j.swing * 1.15 * Math.min(1, j.brake); this.yaw = lerp(this.yaw, yaw, 1 - Math.exp(-dt * 6));
    const roll = slid && j.phase !== 'flight' ? 62 * Math.sin(Math.min(1.57, j.fallT * 3)) + Math.sin(j.tumble / 57) * 24 * Math.min(1, j.v / 14) : j.roll;
    const f: Frame = { t: j.t, x: j.x, y: j.y, z: -j.s, pose: this.cur, roll, yaw: this.yaw, speed: j.speedKmh, phase: j.phase, s: j.s, h: j.height, ps: j.phaseT, fallen: !!slid };
    if (j.phase !== 'gate' && j.phase !== 'done') this.frames.push(f); this.show(f, dt, j.brake); return f;
  }
  show(f: Frame, dt: number, brake = 0) {
    this.fig.root.position.set(f.x, f.y + (f.phase === 'inrun' || f.phase === 'gate' ? -.02 : f.phase === 'flight' ? .01 : .065), f.z); this.fig.root.rotation.y = f.yaw; this.fig.apply(f.pose, f.roll);
    const v = f.speed / 3.6; if (dt <= 0) return;
    if (f.phase === 'inrun' && v > 8) { if (Math.random() < v / 60) this.fx.emit(new V(f.x + (Math.random() < .5 ? -.17 : .17), f.y + .04, f.z + 1.1), new V(0, .5, -v * .45), 1, .35, .16, .12, .6); return; }
    if (f.phase !== 'outrun' || v < 2) return; const back = new V(f.x, f.y + .05, f.z + .6), a = f.pose.frame / 57.3, along = (k: number, up: number) => new V(0, -Math.sin(-a) * v * k + up, -Math.cos(a) * v * k);
    if (f.ps < .14) { this.fx.emit(back, along(.62, 1.5), 9, 1.7, .7, .55, 1.4); this.fx.emit(back, along(.75, 2.6), 14, 1.8, .018, .9, .8); } // Aufsprung
    else if (f.fallen) { this.fx.emit(back, along(.45, 1.5), 4, 1.8, .6, .5, 1.3); this.fx.emit(back, along(.6, 2.5), 6, 2, .02, .9, .8); }
    else if (brake > 1.02) { const sd = Math.sign(f.yaw || 1); this.fx.emit(back, along(.55, 1.4).add(new V(sd * 2.5, 0, 0)), 5, 1.4, .5, .5, 1.2); this.fx.emit(back, along(.8, 2.2).add(new V(sd * 3, 0, 0)), 9, 1.4, .016, .9, .7); }
    else if (brake > .1) this.fx.emit(back, along(.5, .7), 2, 1, .4, .26, 1); else if (v > 12 && Math.random() < .7) this.fx.emit(back, along(.5, .35), 1, .8, .32, .16, .9);
  }
  frameAt(t: number) { const a = this.frames; if (!a.length) return null; let lo = 0, hi = a.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m].t <= t) lo = m; else hi = m; } const p = a[lo], q = a[hi], k = clamp((t - p.t) / Math.max(1e-4, q.t - p.t), 0, 1); return { ...q, x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k), roll: lerp(p.roll, q.roll, k), yaw: lerp(p.yaw, q.yaw, k), pose: mixPose(p.pose, q.pose, k), s: lerp(p.s, q.s, k) } as Frame; }
}

export class Cameras {
  setTerrain(T: Terrain) { this.T = T; this.cut = true; }
  private off = new V(); private look = new V(); private lv = new V(); private lp = new V(1e9, 0, 0); private pv = new V(); private fov = 55; private cut = true; private last = ''; shake = 0; private pitch = 0;
  constructor(private e: Engine, private T: Terrain) { }
  reset() { this.cut = true; }
  private aim(p: THREE.Vector3, l: THREE.Vector3, near: number) { const c = this.e.camera; c.position.copy(p); const g = this.T.height(p.x, -p.z) + 1; if (p.y < g) c.position.y = g; c.up.set(0, 1, 0); c.lookAt(l); this.setFov(this.fov, near); }
  private setFov(f: number, near: number) { const c = this.e.camera, asp = c.aspect, v = asp < 1 ? Math.min(100, f * (1.35 - .35 * asp)) : f; if (Math.abs(c.fov - v) > .004 || c.near !== near) { c.fov = v; c.near = near; c.updateProjectionMatrix(); } }
  /** Fernsehkamera auf festem Stand: langes Objektiv, der Kameramann führt mit etwas Trägheit nach und atmet. size = Bildhöhe in m am Springer. */
  private tele(key: string, at: THREE.Vector3, P: THREE.Vector3, size: number, dt: number, time: number, up = .8, lead = .06) {
    const want = P.clone().addScaledVector(this.pv, lead); want.y += up; const d = at.distanceTo(want), fov = clamp(2 * Math.atan(size / 2 / d) * 57.3, 4.5, 60);
    if (this.cut || this.last !== key) { this.look.copy(want); this.lv.copy(this.pv); this.fov = fov; this.cut = false; this.last = key; }
    this.lv.lerp(this.pv, 1 - Math.exp(-dt * 7)); this.look.addScaledVector(this.lv, dt).lerp(want, 1 - Math.exp(-dt * 4.5)); this.fov = lerp(this.fov, fov, 1 - Math.exp(-dt * 3.5));
    const b = d * Math.tan(this.fov * Math.PI / 360) * .012, l = this.look.clone(); l.x += b * (Math.sin(time * 1.9) + .6 * Math.sin(time * 4.3 + 1)); l.y += b * (Math.sin(time * 1.6 + 2) + .5 * Math.sin(time * 5.1)); this.aim(at, l, Math.min(1, d * .04)); this.e.dof = innerHeight / 720 * this.e.renderer.getPixelRatio() * 3.6 * clamp((26 - this.fov) / 14, 0, 1);
  }
  update(mode: CamMode, f: Frame, fig: Figure, dt: number, time: number, wind: number) {
    fig.headVisible(mode !== 'ich'); const P = new V(f.x, f.y, f.z), sp = f.speed / 108; this.e.dof = 0;
    if (dt > 0) { const v = P.clone().sub(this.lp).divideScalar(dt); if (v.length() > 60) this.pv.set(0, 0, 0); else this.pv.lerp(v, 1 - Math.exp(-dt * 20)); } this.lp.copy(P);
    if (mode === 'ich') {
      const c = this.e.camera, q = new THREE.Quaternion(); fig.eye(c.position, q); const flight = f.phase === 'flight';
      const want = f.phase === 'gate' ? -34 : f.phase === 'inrun' ? -f.pose.frame - 1 + (1 - f.pose.frame / 38.7) * 2 : flight ? -lerp(14, 33, clamp(f.ps / 3.5, 0, 1)) + (f.pose.torso - 15) * .06 : -f.pose.frame * .9 - 3; if (this.last !== 'ich') { this.pitch = want; this.last = 'ich'; } this.pitch = lerp(this.pitch, want, 1 - Math.exp(-dt * 5));
      // der Blick gleicht Kopfbewegungen aus: wenig Zittern, etwas langsames Schauen
      const n = (k: number) => Math.sin(time * 27 * k) * .5 + Math.sin(time * 43 * k + 1) * .5, sh = (f.phase === 'inrun' ? .13 : flight ? .06 + wind * .05 : .2) * sp + this.shake, sl = f.phase === 'gate' ? 1.6 : .35;
      c.rotation.set((this.pitch + n(1) * sh + Math.sin(time * .7) * sl * .4) * Math.PI / 180, (f.yaw * 40 + n(.8) * sh * .6 + Math.sin(time * .43) * sl) * Math.PI / 180, -(f.roll * .7 + n(.6) * sh * .7) * Math.PI / 180, 'YXZ'); if (flight) { const k = clamp(f.ps * 1.5, 0, 1); c.position.y += .03; c.position.z -= .1 * k; } this.setFov(72 + sp * 12, .08); this.cut = true;
    } else if (mode === 'aussen') {
      // Abstand und Blickpunkt werden relativ zum Springer geglättet: die Kamera steht ruhig zu ihm und schwimmt nicht hinterher
      const fl = f.phase === 'flight', out = f.phase === 'outrun' || f.phase === 'done', a = f.pose.frame / 57.3, back = fl ? 5.4 : out ? 6.4 : 4.6, up = fl ? 1.8 : 1.7, sx = fl ? -1.5 : f.phase === 'gate' ? -1.4 : -1.1;
      const o = new V(sx - f.x * .12, 1 + up + back * Math.sin(a) * .9, back * Math.cos(a)), l = new V(fl ? .25 : 0, .8 - (fl ? 2.1 : Math.sin(a) * 4.5), -(fl ? 3.2 : 4 * Math.cos(a))), fov = 54 + sp * 9;
      if (this.cut || this.last !== 'aussen') { this.off.copy(o); this.look.copy(l); this.fov = fov; this.cut = false; this.last = 'aussen'; } const k = 1 - Math.exp(-dt * 3.2); this.off.lerp(o, k); this.look.lerp(l, k); this.fov = lerp(this.fov, fov, k);
      const w = new V(Math.sin(time * .9) * .04, Math.sin(time * 1.3 + 1) * .03 + Math.sin(time * 34) * this.shake * .02, 0); this.aim(P.clone().add(this.off).add(w), P.clone().add(this.look), .2);
    } else {
      const fly = clamp(f.ps / 3, 0, 1), t = (key: string, at: THREE.Vector3, size: number, up?: number, lead?: number) => this.tele('tv' + key, at, P, size, dt, time, up, lead);
      if (f.phase === 'gate') t('g', new V(-3.6, P.y - .5, P.z - 6.4), 3.1, .75);
      else if (f.phase === 'inrun' && f.s < -34) t('i', new V(9.5, inrunAt(38).y + 3.5, 26), 6, .8, .1); else if (f.phase === 'inrun' || f.phase === 'flight' && f.s < 22) t('t', new V(-9.5, 1.6, -10), 5, .8, .05);
      else if (f.phase === 'flight' && f.s < mapS(118)) t('f1', new V(-(halfWidth(mapW(90)) + 9), slopeAt(mapW(90)).y + 11, -mapS(80)), lerp(8, 6, fly), .7); else if (f.phase === 'flight' || f.phase === 'outrun' && f.s < mapS(215)) t('f2', new V(halfWidth(mapW(210)) + 10.5, groundY(mapS(168)) + 8, -mapS(172)), f.phase === 'flight' ? 7 : 6.2, .7);
      else t('o', new V(-7, groundY(mapS(335)) + 2.4, -mapS(332)), 5.6, .8, .02);
    }
    this.shake *= Math.exp(-dt * 5);
  }
}

/** Freier Drohnenflug: links Höhe und Drehen, rechts Vor/Zurück und Seite, Wischen neigt die Kamera. */
export class Drone {
  p = new V(-26, -4, -40); v = new V(); yaw = -.35; pitch = -.18; private bank = 0; private nod = 0; speedKmh = 0;
  constructor(private e: Engine, private T: Terrain) { }
  setTerrain(T: Terrain) { this.T = T; this.p.set(-26, -4, -40); this.v.set(0, 0, 0); this.yaw = -.35; this.pitch = -.18; }
  update(a: { lx: number; ly: number; rx: number; ry: number }, look: { x: number; y: number }, dt: number, turbo: boolean) {
    this.yaw -= a.lx * dt * 1.5 + look.x * .0042; this.pitch = clamp(this.pitch - look.y * .0036, -1.45, .9); look.x = look.y = 0; const m = turbo ? 48 : 21, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const t = new V((-sy * a.ry + cy * a.rx) * m, a.ly * m * .5, (-cy * a.ry - sy * a.rx) * m); this.v.lerp(t, 1 - Math.exp(-dt * 1.9)); this.p.addScaledVector(this.v, dt); this.p.x = clamp(this.p.x, -1050, 1050); this.p.z = clamp(this.p.z, -1250, 950);
    const g = this.T.height(this.p.x, -this.p.z) + 1.4; if (this.p.y < g) { this.p.y = g; this.v.y = Math.max(0, this.v.y); } this.p.y = Math.min(420, this.p.y);
    this.bank = lerp(this.bank, -a.rx * .16 - a.lx * .1, 1 - Math.exp(-dt * 4)); this.nod = lerp(this.nod, -a.ry * .07, 1 - Math.exp(-dt * 4)); const c = this.e.camera; c.position.copy(this.p); c.rotation.set(this.pitch + this.nod, this.yaw, this.bank, 'YXZ'); this.e.dof = 0; if (Math.abs(c.fov - 68) > .01 || c.near !== .25) { c.fov = 68; c.near = .25; c.updateProjectionMatrix(); } this.speedKmh = this.v.length() * 3.6;
  }
}
