/** Anlauf: Eisspur, Wände, Treppen, Luken und Tisch sowie das Bauwerk darunter, für jede Schanze nach ihrem Vorbild. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GATE_COUNT, H, INRUN_LEN, TABLE_H, gateDistance, groundY, inrunAt, inrunAtS } from '../hill';
import { shared } from './engine';
import { FONT, NOISE, sign, type Kit, type Mat } from './kit';

type P2 = [number, number];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Halber Abstand der Rillen; die Ski des Springers stehen genau darin. */
const TR = .165;

/** Eis in den Rillen, gefräste Schultern mit Modulfugen, festgetretener Schnee daneben. uv = Querlage und Weg in Metern. */
function trackMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7 });
  m.onBeforeCompile = s => {
    s.uniforms.uWet = shared.wet; s.uniforms.uFresh = shared.fresh;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vT; varying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT = uv; vWp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vT; varying vec3 vWp; uniform float uWet, uFresh; float ice = 0., frost = 0.; vec3 tw = vec3( 0. );\n' + NOISE)
      .replace('#include <map_fragment>', `{ float x = vT.x, d = vT.y, ax = abs( x ), q = abs( ax - ${TR} ), cd = length( vViewPosition ), fx = fwidth( x ); ice = 1. - smoothstep( .058, .068 + fx, q ); float sh = ( 1. - smoothstep( .40, .42 + fx, ax ) ) * ( 1. - ice );
        float near = smoothstep( 22., 3., cd ), str = vnW( vec2( x * 85., d * .55 ) ), str2 = vnW( vec2( x * 210., d * 2.3 ) ); frost = clamp( vnW( vec2( x * 24., d * .23 ) ) * .55 + str * .45, 0., 1. );
        vec3 ci = mix( vec3( .40, .555, .68 ), vec3( .77, .855, .92 ), frost * frost * 1.1 ); ci *= 1. - .16 * smoothstep( .022, .008, q ) - .14 * ( str2 - .5 ) * near; ci *= .93 + .07 * smoothstep( .068, .04, q );
        vec3 cs = vec3( .845, .885, .925 ) * ( .95 + .05 * sin( d * 78. ) * near * smoothstep( .02, .004, fwidth( d ) ) ); cs *= 1. - .10 * vnW( vec2( x * 30., d * 5. ) ) * near; cs *= 1. - .42 * ln( d, 2., .016 ) - .10 * smoothstep( .018, .0, abs( ax - .245 ) );
        float n = vnW( vec2( x * 3.1, d * 1.7 ) ), n2 = vnW( vec2( x * 14., d * 9. ) ), rut = vnW( vec2( x * 11., d * .12 ) ); vec3 cp = vec3( .80, .835, .875 ) * ( .86 + .10 * n + .06 * n2 + .08 * rut ); cp *= 1. - .10 * smoothstep( .5, .42, ax );
        vec2 st = vec2( ( ax - .62 ) / .32, d / .62 ), si = floor( st ), sf = fract( st ) - .5; float hs = hW( si + sign( x ) * 17. ); sf += vec2( fract( hs * 7. ) - .5, fract( hs * 13. ) - .5 ) * .3; float foot = step( .62, hs ) * step( 0., st.x ) * step( st.x, 3. ) * smoothstep( .23, .13, length( sf * vec2( 1.25, .8 ) ) ); cp *= 1. - foot * .13 * near;
        cp *= mix( 1., .72, smoothstep( 1.34, 1.54, ax ) ); vec3 c = mix( mix( cp, cs, sh ), ci, ice ); c = mix( c, vec3( .87, .9, .935 ), uFresh * ( 1. - ice ) * .7 );
        float edge = ( 1. - smoothstep( .15, .17, d ) ) * ( 1. - ice ); c = mix( c, vec3( .62, .035, .04 ), edge * .92 ); c *= 1. - uWet * .16;
        { vec2 g = vWp.xz * 70.; vec2 id = floor( g ); float r = hW( id ), gl = fract( r * 91.7 + dot( normalize( vViewPosition ), vec3( 13.1, 7.7, 9.3 ) ) * 1.7 ); c += step( .982, r ) * smoothstep( .32, .1, length( fract( g ) - .5 ) ) * smoothstep( .46, .5, gl ) * smoothstep( .54, .5, gl ) * smoothstep( 9., 1.5, cd ) * 4. * ( 1. - ice ) * ( 1. - uWet ); }
        tw = vec3( ( str - .5 ) * .10 * ice + ( n2 - .5 ) * .22 * ( 1. - ice - sh ) + foot * sf.x * .7, 0., ( vnW( vec2( x * 14. + 9., d * 9. ) ) - .5 ) * .16 * ( 1. - ice - sh ) + foot * sf.y * .5 ) * near; diffuseColor.rgb = c; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( mix( .82, .5, uWet ), .10 + .34 * frost, ice );')
      .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + ( viewMatrix * vec4( tw, 0. ) ).xyz );');
  }; m.customProgramCacheKey = () => 'spur'; return m;
}

export const WALL_X = 1.55;
/** Farbe und Material der Seitenwände. */
const WALLS: Record<string, Mat> = { klopfer: 'dark', oberstdorf: 'white', garmisch: 'white', innsbruck: 'alu', bischofshofen: 'wood', planica: 'white', vikersund: 'anthra' };

export function buildInrun(k: Kit) {
  const L = INRUN_LEN, END = L + 7, wall = WALLS[H.id] ?? 'dark', st = H.style;
  // --- Spur
  const half: P2[] = [[TR - .09, .02], [TR - .065, -.03], [TR + .065, -.03], [TR + .09, .02], [.405, .022], [.435, -.012], [.9, -.02], [1.36, -.012], [1.56, .05]];
  const bed: P2[] = [...half].reverse().map(([x, o]) => [-x, o] as P2).concat(half).reverse(); { // rechts nach links, damit die Fläche nach oben zeigt
    const D = Math.ceil((L + 1.5) / 1.2), P: number[] = [], U: number[] = [], I: number[] = [], w = bed.length; for (let i = 0; i <= D; i++) { const d = (L + 1.5) * i / D, p = inrunAt(d); for (const [x, o] of bed) { P.push(x, p.y + o * Math.cos(p.a), -(p.s + o * Math.sin(p.a))); U.push(x, d); } }
    for (let i = 0; i < D; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j; I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (Math.abs(n.getX(i)) < .2) { const a = inrunAt(g.attributes.uv.getY(i)).a; n.setXYZ(i, n.getX(i), Math.cos(a), -Math.sin(a)); } } // Fahrbahn quer glatt, längs ohne Facetten
    const m = new THREE.Mesh(g, trackMaterial()); m.receiveShadow = true; k.e.world.add(m);
  }
  const at = (x: number, d: number, o = 0) => { const p = inrunAt(d); return [x, p.y + o * Math.cos(p.a), p.s + o * Math.sin(p.a)]; }, line = (x: number, d0: number, d1: number, o: number, step = 4) => { const n = Math.ceil((d1 - d0) / step); return [...Array(n + 1)].map((_, i) => at(x, d0 + (d1 - d0) * i / n, o)); };
  const g1 = gateDistance(1), parapet = st === 'bergisel' || st === 'fachwerk';
  for (const sd of [-1, 1]) {
    // Seitenwand mit Abschlussprofil und Trittbrettern außen
    k.sweep(wall, .05, L + 3, () => [[sd * WALL_X, -.45], [sd * WALL_X, .6], [sd * 1.66, .6], [sd * 1.66, -.45]], 2.5, true);
    k.thin(() => {
      k.sweep('alu', .05, L + 3, () => [[sd * 1.535, .6], [sd * 1.535, .655], [sd * 1.675, .655], [sd * 1.675, .6]], 2.5);
      for (let d = 2; d < L; d += 2.5) { const p = inrunAt(d); k.box('steel', .05, .92, .05, sd * 1.685, p.y + .12, p.s, -p.a); }
      // Treppe: flache Rampe mit aufgesetzten Gitterrosten. Alles liegt parallel zur Bahn, der Schatten der Wand fällt darum als glatte Linie darauf
      k.sweep('dark', 1, END, () => [[sd * 2.84, -.33], [sd * 1.66, -.33]].sort((a, b) => b[0] - a[0]) as P2[], 2.5, false);
      for (let d = 1.4; d < END; d += .42) { const p = inrunAt(d); k.box('grate', 1.08, .035, .25, sd * 2.25, p.y - .285 * Math.cos(p.a), p.s - .285 * Math.sin(p.a), -p.a); }
    });
    if (!parapet) k.rail(line(sd * 2.86, 1, END, -.3), { h: 1.25, gap: 2.4, bars: 3 }); else k.rail(line(sd * 2.72, 1, END, .5), { h: .5, gap: 3, bars: 1 });
  }
  if (st !== 'kragarm') for (let d = 16; d < L; d += 15) { const [x, y, s] = at(2.95, d, -.3); k.thin(() => { k.beam('steel', [x, y, s], [x, y + 4.4, s], .09, .07, 6); k.box('lamp', .5, .1, .22, x - .3, y + 4.4, s); }); }
  // --- Werbung an den Innenseiten, von der Gegenseite lesbar
  const ban = bannerTexture(), g0 = 9; for (const sd of [-1, 1]) {
    const P: number[] = [], U: number[] = [], I: number[] = [], n = Math.ceil((g1 - 1.5 - g0) / 1.5); for (let i = 0; i <= n; i++) { const d = g0 + (g1 - 1.5 - g0) * i / n, u = (sd < 0 ? -d : d) / 22; for (const o of [.09, .57]) { const p = at(sd * (WALL_X - .006), d, o); P.push(p[0], p[1], -p[2]); U.push(u, o > .3 ? 1 : 0); } if (i < n) { const a = i * 2; I.push(...(sd < 0 ? [a, a + 1, a + 2, a + 1, a + 3, a + 2] : [a, a + 2, a + 1, a + 1, a + 2, a + 3])); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: ban, roughness: .5, side: THREE.DoubleSide })); m.receiveShadow = true; k.e.world.add(m);
  }
  // --- Luken: Rastplatten auf der Wand, Nummern zum Springer gerichtet
  { const C = 8, tx = sign((c, w) => { c.textAlign = 'center'; c.textBaseline = 'middle'; for (let g = 1; g <= GATE_COUNT; g++) { const q = w / C, x = ((g - 1) % C) * q, y = Math.floor((g - 1) / C) * q; c.fillStyle = g % 5 ? '#f3f5f7' : '#b3141a'; c.fillRect(x, y, q, q); c.fillStyle = g % 5 ? '#14181d' : '#fff'; c.font = `bold ${q * .8}px ${FONT}`; c.fillText(String(g), x + q / 2, y + q * .55); } }, 512, 512);
    const G: THREE.BufferGeometry[] = []; k.thin(() => { for (let g = 1; g <= GATE_COUNT; g++) { const d = gateDistance(g), p = inrunAt(d); for (const sd of [-1, 1]) { const q = new THREE.PlaneGeometry(.19, .15), u = q.attributes.uv, i = g - 1; for (let j = 0; j < 4; j++) u.setXY(j, (i % C + u.getX(j)) / C, 1 - (Math.floor(i / C) + 1 - u.getY(j)) / C); q.rotateX(-.5); const a = at(sd * 1.61, d, .75); q.translate(a[0], a[1], -a[2]); G.push(q); k.box(g % 5 ? 'steel' : 'red', .2, .16, .02, a[0], a[1] - .006, a[2] + .014, -.5); k.box('steel', .1, .035, .14, sd * 1.6, p.y + .66 * Math.cos(p.a), p.s + .66 * Math.sin(p.a), -p.a); } } });
    const m = new THREE.Mesh(mergeGeometries(G), new THREE.MeshStandardMaterial({ map: tx, roughness: .5 })); m.receiveShadow = true; k.e.world.add(m); }
  // --- Schanzentisch: massiver Block unter der Spur, Stirnbrett, Tannenzweige als Orientierung, Lichtschranken
  { const top = (s: number) => inrunAtS(s).y - .42, s0 = st === 'fachwerk' ? -9 : -24, g = groundY(0) - 2, pts: P2[] = [[-.12, g], [-.12, top(-.12)]]; for (let s = -4; s >= s0; s -= 4) pts.push([s, top(s)]); pts.push([s0, Math.min(k.T.height(0, s0), k.T.height(3, s0)) - 2]); if (st !== 'hang' && st !== 'fluegel') k.slab('concrete', pts, -2.95, 2.95); else k.slab('concrete', pts.slice(0, 4).concat([[pts[3][0], g - 1]]), -2.95, 2.95);
    k.box('white', 6.1, .34, .1, 0, -.24, .0); k.box('red', 3.12, .1, .05, 0, -.075, .03);
    const nm = sign((c, w, h) => { c.fillStyle = '#0d3f86'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `bold ${h * .72}px ${FONT}`; c.fillText(H.banner[0] + '  ·  HS ' + H.HS, w / 2, h * .54); }, 1024, 160); k.picture(nm, 5.4, .84, 0, -TABLE_H * .5 - .25, -.02);
    k.thin(() => { for (let d = .5; d < 8.2; d += .55) for (const sd of [-1, 1]) for (let j = 0; j < 4; j++) { const a = at(sd * (.56 + j * .02), d + j * .05, 0); k.beam('twig', a, [a[0] + sd * (.03 + j * .03), a[1] + .17 + (j % 3) * .04, a[2] + (j - 1.5) * .07], .075, .012, 5); }
      for (const d of [2, 8, 18]) for (const sd of [-1, 1]) { const a = at(sd * 1.6, d, .74); k.box('red', .16, .2, .16, a[0], a[1], a[2]); }
      for (const sd of [-1, 1]) k.rail([[sd * 2.86, -.35, .0], [sd * 1.7, -.35, .0]], { h: 1.2, gap: 1.2 }); }); }
  // --- Startplattform und Bauwerk
  ({ kragarm, pfeiler, fachwerk, bergisel, hang: H.id === 'planica' ? planica : bischofshofen, fluegel } as Record<string, (k: Kit) => void>)[st](k);
}

/** Neutrale Flächen und Schanzenname im Wechsel, 22 m je Wiederholung. */
function bannerTexture() {
  return sign((c, w, h) => { const B = [['#0d4fa0', '#fff', H.banner[0]], ['#eef1f4', '#0d4fa0', H.banner[1]], ['#b3141a', '#fff', H.banner[2]], ['#eef1f4', '#b3141a', H.banner[3]], ['#1c2733', '#fff', `HS ${H.HS}`]]; const q = w / B.length; B.forEach(([b, f, t], i) => { c.fillStyle = b; c.fillRect(i * q, 0, q, h); c.fillStyle = f; c.textAlign = 'center'; c.textBaseline = 'middle'; let z = h * .8; do { c.font = `bold ${z}px ${FONT}`; z -= 2; } while (c.measureText(t).width > q * .86); c.fillText(t, (i + .5) * q, h * .55); c.fillStyle = 'rgba(20,28,36,.35)'; c.fillRect(i * q, 0, 2, h); }); }, 2048, 64, true);
}

/** Freie Plattform oben mit Geländer. */
function platform(k: Kit, w = 7.4, len = 8, m: Mat = 'concrete') { const t = inrunAt(INRUN_LEN + 3.5); k.box(m, w, .5, len, 0, t.y - .55, t.s - 3.2); for (const sd of [-1, 1]) k.rail([[sd * (w / 2 - .1), t.y - .3, t.s + .5], [sd * (w / 2 - .1), t.y - .3, t.s - 3.2 - len / 2]], { h: 1.2, gap: 1.6 }); return t; }

/** Oberstdorf, Heini Klopfer: schräg auskragender Spannbetonträger ("Schiefer Turm"). */
function kragarm(k: Kit) {
  const L = INRUN_LEN + 7; k.sweep('concrete', 0, L, (_, t) => { const h = 3.3 + 2.6 * Math.sin(Math.min(1, t * 1.6) * Math.PI) * .6 + (1 - t) * .6, b = 1.7; return [[-2.9, -.45], [2.9, -.45], [2.9, -1.15], [b, -1.7], [b * .85, -h], [-b * .85, -h], [-b, -1.7], [-2.9, -1.15]]; });
  const p = inrunAt(INRUN_LEN + 3.5), ty = p.y, ts = p.s;
  k.box('concrete', 7.4, .5, 9, 0, ty - .5, ts - 3.6); k.box('concrete', 7, 6.6, 7.4, 0, ty - 4, ts - 4.2); k.box('concrete', 5, 3, 5.4, 0, ty - 8.6, ts - 3.2);
  for (const o of [-1.6, -4.2]) { k.box('glass', 7.08, 1.35, 6.6, 0, ty + o, ts - 4.2); k.box('glass', 6.2, 1.35, 7.5, 0, ty + o, ts - 4.2); }
  k.box('dark', 6.4, 2.9, 4.6, 0, ty + 1.2, ts - 5.4); k.box('glass', 6.44, 1.3, 3.8, 0, ty + 1.5, ts - 5.4); k.box('glass', 5.4, 1.3, 4.66, 0, ty + 1.5, ts - 5.4); k.box('steel', 7.8, .22, 6.4, 0, ty + 2.8, ts - 5); k.cap(7.8, 6.4, 0, ty + 2.92, ts - 5, .3);
  for (const sd of [-1, 1]) k.rail([[sd * 3.6, ty - .25, ts + .8], [sd * 3.6, ty - .25, ts - 7.9]], { h: 1.15, gap: 1.7 }); for (const x of [2.6, -2.6]) k.beam('steel', [x, ty + 2.8, ts - 6.4], [x, ty + 9.2, ts - 6.4], .1, .06, 6);
}

/** Oberstdorf, Schattenberg: schmaler Träger auf Betonpfeilern, daneben der schlanke Liftturm mit verglastem Kopf; links der kleinere Turm der Nachbarschanze. */
function pfeiler(k: Kit) {
  const L = INRUN_LEN + 7, beam = (f: () => void) => f();
  beam(() => k.sweep('concrete', 0, L, () => [[-2.95, -.45], [2.95, -.45], [2.95, -.95], [1.55, -1.3], [1.3, -2.8], [-1.3, -2.8], [-1.55, -1.3], [-2.95, -.95]]));
  const pier = (x: number, y: number, s: number, w = 1) => { const g = Math.min(k.T.height(x, s), k.T.height(x + 2, s), k.T.height(x - 2, s)) - 1, h = y - g; if (h < 2) return; const R = (yy: number, a: number, b: number) => [[x - a, yy, s - b], [x + a, yy, s - b], [x + a, yy, s + b], [x - a, yy, s + b]]; const q = Math.min(1.5, h * .035); k.loft('concrete', [R(g, 1.5 * w + q, .75 + q * .4), R(y - 1.2, 1.35 * w, .62), R(y - 1.2, 1.5 * w, .75), R(y, 1.9 * w, .85)], { close: true }); };
  for (let d = 30; d < L; d += 17.5) { const p = inrunAt(d); pier(0, p.y - 2.7, p.s); }
  const t = platform(k), ty = t.y, ts = t.s, tower = (x: number, s: number, y: number, h: number, w: number) => {
    const g = k.T.height(x, s) - 2; k.box('concrete', w, y - g, 6.4, x, (y + g) / 2, s); k.box('glass', .5, y - g - 8, 2.2, x + w / 2 + .02, (y + g) / 2 + 2, s); // Schaft mit Glasfuge fuer den Aufzug
    k.box('concrete', w + 3.4, .45, 9.6, x, y + .2, s + .4); k.box('glass', w + 2.6, h, 8.8, x, y + .4 + h / 2, s + .4); k.box('alu', w + 2.8, .5, 9, x, y + .4 + h * .5, s + .4); k.box('alu', w + 3.6, .4, 9.9, x, y + .6 + h, s + .4); k.cap(w + 3.6, 9.9, x, y + .82 + h, s + .4, .3);
    k.beam('steel', [x, y + h, s], [x, y + h + 7, s], .14, .06, 6); k.box('blue', w + 3.44, .16, 9.64, x, y - .12, s + .4); };
  tower(5.9, ts - 3.6, ty + 2.4, 5.2, 3.6); k.box('concrete', 3.2, .4, 3, 3.3, ty - .5, ts - 4.5);
  // Nachbarschanze HS 106
  { const X = -34, q = (d: number) => { const p = inrunAt(d * 1.12); return { y: p.y * .84 - 8, s: p.s * .84 - 2, a: p.a }; }, D = [...Array(22)].map((_, i) => i * (L * .86) / 21), R = (pts: P2[]) => D.map(d => { const p = q(d); return pts.map(([x, o]) => [X + x, p.y + o * Math.cos(p.a), p.s + o * Math.sin(p.a)]); });
    k.loft('concrete', R([[-2.6, -.3], [2.6, -.3], [2.6, -.8], [1.1, -2.4], [-1.1, -2.4], [-2.6, -.8]]), { close: true, caps: true }); k.loft('snow', R([[1.4, -.28], [1.4, 0], [-1.4, 0], [-1.4, -.28]]), { close: false }); for (const sd of [-1, 1]) { k.loft('white', R([[sd * 1.4, -.3], [sd * 1.4, .6], [sd * 1.5, .6], [sd * 1.5, -.3]]), { close: true }); k.rail(D.filter((_, i) => i % 3 === 0).map(d => { const p = q(d); return [X + sd * 2.55, p.y - .3, p.s]; }), { h: 1.1, gap: 3, bars: 2 }); }
    for (const d of [2, 18, 36, 54, 72]) { const p = q(d); pier(X, p.y - 2.3, p.s, .85); } const p = q(L * .86); k.box('concrete', 6, .4, 6, X, p.y - .5, p.s - 2.6); tower(X + 4.9, p.s - 3, p.y + 1.4, 3.6, 3); }
}

/** Garmisch: nach hinten auskragendes Stahlfachwerk in lichtdurchlässiger Haut, Fuß als Betonbrücke mit Bogen. */
function fachwerk(k: Kit) {
  const L = INRUN_LEN + 8, dep = (d: number) => 1.7 + 7.4 * smooth(4, 40, d) * (1 - .74 * smooth(30, L + 14, d)), S = 9;
  // Haut: Seiten mit durchscheinendem Fachwerk (uv.x = Höhe im Querschnitt, uv.y = Länge / 6 m)
  for (const sd of [-1, 1]) { const R: number[][][] = [], D: number[] = [], n = Math.ceil((L - 2) / 2); for (let i = 0; i <= n; i++) { const d = 2 + (L - 2) * i / n, p = inrunAt(d), h = dep(d), pt = (x: number, o: number) => [sd * x, p.y + o * Math.cos(p.a), p.s + o * Math.sin(p.a)]; D.push(d); R.push([pt(1.7, -h), pt(3.05, .95)]); }
    if (sd < 0) R.forEach(r => r.reverse()); k.loft('poly', R, { uv: (i, j) => [(sd < 0 ? 1 - j : j), D[i] / 5] }); }
  k.sweep('poly', 2, L, d => [[-1.7, -dep(d)], [1.7, -dep(d)]], 2, false, (d, j) => [j, d / 5]);
  for (const sd of [-1, 1]) { k.sweep('white', 2, L, () => [[sd * 3.0, .9], [sd * 3.0, 1.02], [sd * 3.12, 1.02], [sd * 3.12, .9]], 3); k.sweep('steel', 2, L, d => [[sd * 1.6, -dep(d) - .12], [sd * 1.6, -dep(d) + .1], [sd * 1.8, -dep(d) + .1], [sd * 1.8, -dep(d) - .12]], 3); }
  k.sweep('steel', 1, L, () => [[-3, -.42], [3, -.42], [3, -.6], [-3, -.6]], 2.5);
  // Schräg abgeschnittener Kopf
  const e = inrunAt(L), h = dep(L), cut = (x: number, o: number): number[] => [x, e.y + o * Math.cos(e.a), e.s + o * Math.sin(e.a)]; k.loft('poly', [[cut(-1.7, -h), cut(1.7, -h)], [cut(-3.05, .95), cut(3.05, .95)]], { uv: (i, j) => [i, j * .8] });
  const p = inrunAt(INRUN_LEN + 3.5); k.box('steel', 6, .3, 7, 0, p.y - .45, p.s - 2); k.box('glass', 5.6, 2.5, 3.2, 0, p.y + .95, p.s - 3.4); k.box('white', 6.3, .28, 5.2, 0, p.y + 2.35, p.s - 2.9); k.cap(6.3, 5.2, 0, p.y + 2.5, p.s - 2.9, .28); for (const x of [-2.9, 2.9]) k.box('white', .22, 2.6, .22, x, p.y + .95, p.s - .6);
  // Fuß: Betonscheiben mit Bogen, auf die sich das Fachwerk stützt
  const s0 = -2, s1 = -44, pts: P2[] = [], bot = (s: number) => { const q = inrunAtS(s), d = -s / Math.cos(q.a * .75); return q.y - dep(d) * Math.cos(q.a) * 1.02; }; for (let s = s0; s >= s1; s -= 3) pts.push([s, Math.min(bot(s), inrunAtS(s).y - 1.2) + .3]); const gb = Math.min(k.T.height(0, s1), k.T.height(0, s1 + S)) - 3; pts.push([s1 - 1.5, gb], [s0, gb]);
  const c = -25, r = 9.5, crown = Math.min(...pts.slice(0, -2).filter(q => Math.abs(q[0] - c) < 11).map(q => q[1])) - 3.2 - r, hole: P2[] = [[c + r, gb + .5]]; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; hole.push([c + r * Math.cos(a), crown + r * Math.sin(a)]); } hole.push([c - r, gb + .5]);
  k.slab('concrete', pts, -2.6, 2.6, crown > gb + 3 ? [hole] : []);
}

/** Innsbruck: schlanker Betonschaft, geschwungener Kopf mit verglastem Café und Dachterrasse, Stahlrampe, deren Brüstung in den Kopf übergeht. */
function bergisel(k: Kit) {
  const L = INRUN_LEN + 6; k.sweep('alu', 0, L, (_, t) => { const h = 1.5 + 2.1 * Math.sin(Math.min(1, t * 1.05) * Math.PI) ** .8 + .5 * t; return [[-3.02, 1.0], [-3.3, .25], [-2.95, -1], [-1.7, -h], [1.7, -h], [2.95, -1], [3.3, .25], [3.02, 1.0], [2.9, 1.0], [2.9, -.42], [-2.9, -.42], [-2.9, 1.0]]; }, 1.5);
  for (const sd of [-1, 1]) k.thin(() => k.sweep('lamp', 4, L, () => [[sd * 3.02, 1.02], [sd * 3.02, 1.06], [sd * 3.1, 1.06], [sd * 3.1, 1.02]], 3));
  const p = inrunAt(INRUN_LEN + 3.5), ty = p.y, ts = p.s, cs = ts - 8.6; for (const d of [26, 34]) { const q = inrunAt(d), g = k.T.height(0, q.s) - 1.5; for (const x of [-1, 1]) k.beam('concrete', [x * 2.2, g, q.s + (d < 30 ? 2 : -2)], [x * 1.3, q.y - 2.6, q.s], 1.1); }
  k.box('concrete', 6.4, .4, 6, 0, ty - .5, ts - 2.6);
  const ring = (y: number, rx: number, rs: number, ox = 0, os = 0, n = 36, e = 3): number[][] => [...Array(n)].map((_, i) => { const a = i / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), q = (Math.abs(c) ** e + Math.abs(s) ** e) ** (-1 / e); return [ox + rx * c * q, y, cs + os + rs * s * q]; });
  const g = Math.min(k.T.height(-4, cs), k.T.height(4, cs)) - 3; k.loft('concrete', [ring(g, 3.6, 3.6, 0, 0, 24, 5), ring(ty + 3, 3.4, 3.4, 0, 0, 24, 5)], { close: true, smooth: true });
  // Kopf: Kragschale, Fensterband, silberne Krempe, Terrasse mit Glasbrüstung, Aufzugskopf
  const R = [ring(ty - 5.5, 3.46, 3.46, 0, 0, 36, 5), ring(ty - 1.2, 3.9, 3.7, 0, -.3), ring(ty + 1.9, 5.4, 5, -.5, .2), ring(ty + 3.5, 7.4, 7.2, -1, 1.2)]; k.loft('alu', R, { close: true, smooth: true });
  k.loft('glass', [ring(ty + 3.5, 7.15, 6.95, -1, 1.2), ring(ty + 7, 7.7, 7.5, -1, 1.4)], { close: true, smooth: true }); k.loft('alu', [ring(ty + 6.8, 7.75, 7.55, -1, 1.4), ring(ty + 7.1, 8.15, 7.95, -1, 1.4), ring(ty + 7.9, 8.05, 7.85, -1, 1.4), ring(ty + 7.95, 7.7, 7.5, -1, 1.4)], { close: true, smooth: false });
  k.loft('snow', [ring(ty + 7.72, 7.8, 7.6, -1, 1.4), ring(ty + 7.8, 3, 3, -1, 1.4), ring(ty + 7.81, .05, .05, -1, 1.4)], { close: true, smooth: true }); k.thin(() => k.loft('glass', [ring(ty + 7.9, 7.6, 7.4, -1, 1.4), ring(ty + 9, 7.6, 7.4, -1, 1.4)], { close: true, smooth: true }));
  k.loft('concrete', [ring(ty + 7.7, 2.6, 2.6, 0, -.6, 24, 5), ring(ty + 11, 2.6, 2.6, 0, -.6, 24, 5)], { close: true, smooth: true, caps: true }); k.cap(5, 5, 0, ty + 11.05, cs - .6, .25); k.beam('steel', [0, ty + 11, cs], [0, ty + 19, cs], .16, .05, 6);
  // Brüstung der Rampe steigt in weitem Bogen zur Krempe an (links höher als rechts)
  for (const [sd, d0, top] of [[-1, INRUN_LEN - 15, 7.4], [1, INRUN_LEN - 5, 3.6]] as const) { const Q: number[][][] = [], n = 16; for (let i = 0; i <= n; i++) { const t = i / n, d = d0 + (INRUN_LEN + 7.5 - d0) * t, q = inrunAt(d), e = smooth(0, 1, t), x = 3.02 + e * (sd < 0 ? 4.6 : 3), y1 = q.y + 1 + (ty + top - q.y - 1) * e, y0 = Math.min(y1 - .02, q.y + 1 - (1 - e) * .1 + e * 1.2); Q.push([[sd * (3.1 + e * .7), y0 - e * 1.5, q.s], [sd * (x + .35), (y0 + y1) / 2, q.s], [sd * x, y1, q.s], [sd * (x - .14), y1, q.s], [sd * (x + .1), (y0 + y1) / 2, q.s], [sd * (2.95 + e * .7), y0 - e * 1.5, q.s]]); } k.loft('alu', Q, { close: true }); }
}

/** Bischofshofen: Anlauf auf niedrigem Unterbau am bewaldeten Hang, oben ein Starthaus aus Holz. */
function bischofshofen(k: Kit) {
  const L = INRUN_LEN + 7; k.sweep('concrete', 0, L, () => [[-2.9, -.45], [2.9, -.45], [2.7, -2.6], [-2.7, -2.6]], 2.5); for (const sd of [-1, 1]) k.sweep('wood', 0, L, () => [[sd * 2.9, -1.5], [sd * 2.9, -.3], [sd * 3.0, -.3], [sd * 3.0, -1.5]], 2.5);
  const { y: ty, s: ts } = platform(k, 8.4, 7); const g = k.T.height(0, ts - 9) - 2;
  chalet(k, 0, ty - .3, ts - 9.5, 11.5, 8.5, 4.6, g); k.box('glass', 7.6, 1.5, .1, 0, ty + 1.5, ts - 5.2); for (const x of [-3.9, 3.9]) { k.box('wood', .32, 4.4, .32, x, ty + 1.9, ts - .4); k.box('wood', .32, 4.4, .32, x, ty + 1.9, ts - 4.6); }
  // Vordach über dem Start
  const R = (x: number) => [[x, ty + (6.5 - Math.abs(x) * .42), ts + .7], [x, ty + (6.5 - Math.abs(x) * .42), ts - 5.4]]; for (const sd of [-1, 1]) { k.loft('wood', [[...R(0)], [...R(sd * 5.4)]].map(r => [...r, ...r.slice().reverse().map(q => [q[0], q[1] - .22, q[2]])]), { close: true }); k.loft('snow', [[...R(0)], [...R(sd * 5.5)]].map((r, i) => [...r.map(q => [q[0], q[1] + (i ? .22 : .34), q[2]]), ...r.slice().reverse().map(q => [q[0], q[1] + .01, q[2]])]), { close: true, caps: true }); }
}

/** Satteldachhaus aus Holz auf Betonsockel, First quer zur Sprungrichtung offen gezeigt; lokal bei (x, y, s). */
export function chalet(k: Kit, x: number, y: number, s: number, w: number, d: number, h: number, ground: number, wall: Mat = 'wood', ry = 0) {
  k.at(x, 0, s, ry, () => {
    k.box('concrete', w, y - ground, d, 0, (y + ground) / 2, 0); const e = y + h, r = e + w * .21; k.arch(wall, [[-w / 2, y], [w / 2, y], [w / 2, e], [0, r], [-w / 2, e]], -d / 2, d / 2);
    for (const sd of [-1, 1]) { const o = [[0, r + .1], [sd * (w / 2 + .9), e - .28]]; k.loft('wood', o.map(q => [[q[0], q[1] - .16, d / 2 + .9], [q[0], q[1], d / 2 + .9], [q[0], q[1], -d / 2 - .9], [q[0], q[1] - .16, -d / 2 - .9]]), { close: true, caps: true }); k.loft('snow', o.map((q, i) => [[q[0], q[1], d / 2 + .95], [q[0], q[1] + (i ? .26 : .4), d / 2 + .82], [q[0], q[1] + (i ? .26 : .4), -d / 2 - .82], [q[0], q[1], -d / 2 - .95]]), { close: true, caps: true }); }
    for (const q of [1, -1]) for (let i = 0; i < Math.floor(w / 2.4); i++) { const X = (i - (Math.floor(w / 2.4) - 1) / 2) * 2.4; k.box('glass', 1.1, 1.3, .08, X, y + h * .55, q * (d / 2 + .02)); k.box('white', 1.3, .1, .14, X, y + h * .55 - .72, q * (d / 2 + .03)); }
    for (const q of [1, -1]) for (let i = 0; i < Math.floor(d / 2.6); i++) k.box('glass', .08, 1.3, 1.1, q * (w / 2 + .02), y + h * .55, (i - (Math.floor(d / 2.6) - 1) / 2) * 2.6);
    k.box('concrete', .7, 1.8, .7, w * .22, r + .1, -d * .2); k.cap(.7, .7, w * .22, r + 1, -d * .2, .16);
  });
}

/** Planica: Betonanlauf am Hang, oben ein offener rechteckiger Rahmen, unter dem gestartet wird. */
function planica(k: Kit) {
  const L = INRUN_LEN + 7; k.sweep('concrete', 0, L, () => [[-3.05, -.45], [3.05, -.45], [3.05, -1.1], [2.5, -1.35], [2.4, -3], [-2.4, -3], [-2.5, -1.35], [-3.05, -1.1]], 2.5);
  const { y: ty, s: ts } = platform(k, 9, 9.5), g = Math.min(k.T.height(0, ts), k.T.height(0, ts - 9), k.T.height(5, ts - 9)) - 2, W = 5.6, B = 8.4, s0 = ts - 11, s1 = ts + 1.6;
  // Rahmen: zwei Scheiben, Decke und Boden, innen mit Lärche ausgeschlagen
  const F = (m: Mat, w0: number, w1: number, y0: number, y1: number, a: number, b: number) => k.arch(m, [[-w0, y0], [w0, y0], [w0, y1], [-w0, y1]], a, b, [[[-w1, y0 + .001 + (m === 'wood' ? .06 : .7)], [-w1, y1 - (w0 - w1)], [w1, y1 - (w0 - w1)], [w1, y0 + .001 + (m === 'wood' ? .06 : .7)]]]);
  F('concrete', W, W - .6, ty - 1.2, ty + B, s0, s1); F('wood', W - .55, W - .7, ty - .55, ty + B - .55, s0 + .3, s1 - .25);
  k.box('concrete', 2 * W, ty - 1.2 - g, 1.2, 0, (ty - 1.2 + g) / 2, s0 + .8); for (const x of [-W + .6, W - .6]) k.box('concrete', 1.1, ty - 1.2 - g, 1.4, x, (ty - 1.2 + g) / 2, s1 - 1.4);
  k.box('glass', 2 * W - 1.4, 3, 4.6, 0, ty + 1.2, s0 + 3); k.box('concrete', 2 * W - 1.2, .35, 6, 0, ty + 2.9, s0 + 3.4); k.rail([[-W + .8, ty + 3.05, s0 + 6.3], [W - .8, ty + 3.05, s0 + 6.3]], { h: 1.1, gap: 1.6 }); k.cap(2 * W, s1 - s0, 0, ty + B, (s0 + s1) / 2, .36);
  for (const x of [-3.4, 0, 3.4]) k.thin(() => k.box('lamp', 1.2, .08, .3, x, ty + B - .85, s1 - 1.5));
  // Portale unter dem frei stehenden oberen Teil
  for (let d = INRUN_LEN - 18; d < L; d += 6) { const p = inrunAt(d), y0 = Math.min(k.T.height(3, p.s), k.T.height(-3, p.s)) - 1.5; if (p.y - 3 - y0 > .6) for (const x of [-2.1, 2.1]) k.box('concrete', .8, p.y - 2.9 - y0, .8, x, (p.y - 2.9 + y0) / 2, p.s); }
}

/** Vikersund: Anlauf im Einschnitt zwischen Fels, darüber "Vingen", ein flügelförmiges Gebäude auf Stützen. */
function fluegel(k: Kit) {
  const L = INRUN_LEN + 7; k.sweep('concrete', 0, L, () => [[-2.95, -.45], [2.95, -.45], [2.8, -2.6], [-2.8, -2.6]], 2.5);
  for (const sd of [-1, 1]) { const R: number[][][] = []; for (let d = 8; d < INRUN_LEN - 14; d += 2.2) { const p = inrunAt(d), n = (q: number) => Math.sin(d * 1.7 + q * 2.1 + sd) * .22 + Math.sin(d * .63 + q) * .25, h = Math.max(p.y - .2, k.T.height(sd * 8.5, p.s) + .7) + n(3) * .7; R.push([[sd * (3.7 + n(0)), p.y - 2.6, p.s], [sd * (4.1 + n(1)), p.y + (h - p.y) * .45, p.s], [sd * (4.9 + n(2)), h - .15, p.s], [sd * (6.6 + n(3) * .5), h + .1, p.s], [sd * 9.6, k.T.height(sd * 9.6, p.s) - 1, p.s]]); } if (sd > 0) R.forEach(r => r.reverse()); k.loft('rock', R, {}); }
  const { y: ty, s: ts } = platform(k, 7.6, 8), W = 15, c = ts - 3.4, U = (x: number) => ty + 4.4 + (x / W) ** 2 * 1.7, Th = (x: number) => 3.7 * (1 - .68 * Math.abs(x / W) ** 1.7), n = 26;
  // Flügel: nach außen ansteigende, dünner werdende Schale; vorn und hinten durchgehendes Fensterband
  const X = [...Array(n + 1)].map((_, i) => -W + 2 * W * i / n), D = (x: number) => 4.9 - 1.5 * Math.abs(x / W) ** 2, sweep = (x: number) => -2.6 * (x / W) ** 2;
  k.loft('anthra', X.map(x => { const u = U(x), t = Th(x), d = D(x), q = c + sweep(x); return [[x, u, q + d], [x, u + t * .2, q + d + .5], [x, u + t * .3, q + d + .25], [x, u + t * .76, q + d - .15], [x, u + t * .86, q + d + .5], [x, u + t + .1, q + d * .5], [x, u + t + .16, q - d * .5], [x, u + t * .8, q - d], [x, u + t * .1, q - d], [x, u - .12, q - d * .3]]; }), { close: true, caps: true });
  k.loft('glass', X.slice(2, -2).map(x => { const u = U(x), t = Th(x), d = D(x), q = c + sweep(x) + d; return [[x, u + t * .3, q + .3], [x, u + t * .76, q - .05]]; }), {});
  k.loft('snow', X.map(x => { const u = U(x), t = Th(x), d = D(x), q = c + sweep(x); return [[x, u + t * .9, q + d + .45], [x, u + t + .3, q + d * .5], [x, u + t + .38, q - d * .5], [x, u + t * .82, q - d - .05]]; }), { smooth: true });
  for (const sd of [-1, 1]) for (const [x, o] of [[4.6, 3], [4.6, -3], [9.4, 1.6], [9.4, -2.6]]) { const g = k.T.height(sd * x, c + o) - 1; k.beam('concrete', [sd * (x - .5), g, c + o], [sd * x * 1.06, U(x) + .3, c + o * .7], .62, .62, 10); }
  k.at(5.6, 0, ts - 9.6, 0, () => { const y0 = k.T.height(5.6, ts - 9.6), y1 = U(5) + .6; k.box('anthra', 2.6, y1 - y0 + 2.5, 2.6, 0, (y1 + y0) / 2 - .6, 0); k.cap(2.6, 2.6, 0, y1 + .65, 0, .2); });
}
