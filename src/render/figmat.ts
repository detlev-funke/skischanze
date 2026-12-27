/** Werkstoffe des Springers: Anzugstoff, Leibchen, Haut, Handschuh, Schuh, Helm, Ski, Haar. Muster entstehen im Shader aus der Ruhelage, Kanten bleiben dadurch in jeder Entfernung sauber. */
import * as THREE from 'three';

type U<T> = { value: T };
export interface FigUniforms { suit: U<THREE.Color>; acc: U<THREE.Color>; ski: U<THREE.Color>; bib: U<THREE.Texture | null>; dec: U<THREE.Texture | null>; nrm: U<THREE.Texture | null>; wet: U<number>; morph: U<THREE.Vector3>; flap: U<number>; time: U<number>; arm: U<THREE.Vector3>; armD: U<THREE.Vector3>; bones: U<THREE.Vector3>; flexL: U<THREE.Vector2>; flexR: U<THREE.Vector2>; braid: U<THREE.Vector3[]> }

const COMMON = `
float hh( vec3 p ){ p = fract( p * .3183099 + .1 ); p *= 17.; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float nz( vec3 x ){ vec3 i = floor( x ), f = fract( x ); f = f*f*(3.-2.*f); return mix( mix( mix( hh(i), hh(i+vec3(1,0,0)), f.x ), mix( hh(i+vec3(0,1,0)), hh(i+vec3(1,1,0)), f.x ), f.y ), mix( mix( hh(i+vec3(0,0,1)), hh(i+vec3(1,0,1)), f.x ), mix( hh(i+vec3(0,1,1)), hh(i+vec3(1,1,1)), f.x ), f.y ), f.z ); }
float aa( float d ){ return clamp( d / max( fwidth( d ), 1e-5 ) + .5, 0., 1. ); }
float band( float d, float w ){ return aa( w - abs( d ) ); }
float gray( vec3 c ){ return dot( c, vec3( .3, .59, .11 ) ); }
vec3 dye( vec3 c ){ return mix( vec3( gray( c ) ), c, .80 ) * .72 + .004; } // Stofffarben sind nie ganz gesättigt
vec3 bump( vec3 n, float h, float k ){ vec3 sx = dFdx( vViewPosition ), sy = dFdy( vViewPosition ), r1 = cross( sy, n ), r2 = cross( n, sx ); float det = dot( sx, r1 ); vec3 g = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ); return normalize( abs( det ) * n + g * k ); }
`;
const VMORPH = `
attribute vec3 _m1, _m2, _m3; uniform vec3 uMorph; uniform float uFlap, uTime;
vec3 drape( vec3 p, vec3 n ){ float r = sin( p.y * 41. + uTime * 47. + p.z * 30. ) * .5 + sin( p.y * 27. - uTime * 33. + p.x * 36. ) * .5, a = smoothstep( .62, .2, p.y ) * .0022 + step( .9, p.y ) * smoothstep( .1, -.6, n.z ) * .0014; return ( _m1 * uMorph.x + _m2 * uMorph.y + _m3 * uMorph.z ) * .06 + n * r * a * uFlap; }
`;
const inject = (m: THREE.Material, f: (s: THREE.WebGLProgramParametersWithUniforms) => void, key: string) => { m.onBeforeCompile = f; m.customProgramCacheKey = () => key; };
const rep = (s: string, ...p: [string, string][]) => p.reduce((a, [k, v]) => a.replace(k, v), s);

export function suitMaterial(u: FigUniforms, bib: boolean) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: bib ? .62 : .8, sheen: .22, sheenRoughness: .6, sheenColor: 0xdfe6f0, specularIntensity: .5, side: bib ? THREE.DoubleSide : THREE.FrontSide });
  inject(m, s => {
    Object.assign(s.uniforms, { uSuit: u.suit, uAcc: u.acc, uBib: u.bib, uDec: u.dec, uNrm: u.nrm, uWet: u.wet, uMorph: u.morph, uFlap: u.flap, uTime: u.time, uArm: u.arm, uArmD: u.armD, uBones: u.bones });
    s.vertexShader = rep(s.vertexShader, ['#include <common>', '#include <common>\nvarying vec3 vP, vRN; varying vec2 vS;' + VMORPH], ['#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vRN = normal; vS = uv; transformed += drape( position, normal );']);
    s.fragmentShader = rep(s.fragmentShader, ['#include <common>', `#include <common>
      varying vec3 vP, vRN; varying vec2 vS; uniform vec3 uSuit, uAcc, uMorph, uArm, uArmD, uBones; uniform sampler2D uBib, uDec, uNrm; uniform float uWet; float seamH = 0., gRough = 0.;
      ${COMMON}
      vec3 tile( vec2 o ){ return texture2D( uNrm, ( clamp( vS, .002, .998 ) + o ) * .5 ).rgb * 2. - 1.; }
      float word( float row, vec2 q ){ return q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1. ? 0. : texture2D( uDec, vec2( q.x, 1. - ( row + 1. - q.y ) / 4. ) ).r; }`],
      ['#include <map_fragment>', `vec3 fold; { float w0 = max( 0., 1. - uMorph.x - uMorph.y - uMorph.z ); fold = tile( vec2( 0. ) ) * w0; if ( uMorph.x > .01 ) fold += tile( vec2( 1., 0. ) ) * uMorph.x; if ( uMorph.y > .01 ) fold += tile( vec2( 0., 1. ) ) * uMorph.y; if ( uMorph.z > .01 ) fold += tile( vec2( 1. ) ) * uMorph.z; }
      vec3 p = vP; float ax = abs( p.x ), sx = p.x < 0. ? -1. : 1., px = length( fwidth( p ) ); vec3 col, qa = vec3( ax, p.yz ) - uArm;
      { vec3 c = dye( uSuit ), a = dye( uAcc ), dark = mix( vec3( .016, .017, .021 ), c, .10 ); float seam = 1.;
      ${bib ? `vec2 bu = vec2( ( vRN.z > 0. ? p.x : - p.x ) / .37 + .5, ( p.y - 1.062 ) / .415 ); col = texture2D( uBib, bu ).rgb * .86; float side = aa( .62 - abs( vRN.z ) ) * aa( 1.40 - p.y ); vec3 sc = vec3( .010, .040, .13 ); col = mix( col, sc, side ); seam = abs( abs( vRN.z ) - .62 ) * .05; seamH -= smoothstep( .0022, 0., seam ) * step( p.y, 1.4 ) * .5;
        float hm = min( abs( p.y - 1.082 ), abs( p.y - 1.077 ) ); col *= 1. - .35 * smoothstep( .0011, .0004, hm ) * step( .35, fract( ( p.x + p.z ) * 320. ) ); col = gl_FrontFacing ? col : col * .55;`
      : `float arm = aa( dot( qa.xy, vec2( .97, .22 ) ) ), al = dot( qa, uArmD ) / uBones.z, leg = aa( uBones.y - .045 + ax * .22 - p.y );
        float cx = mix( .200, .118, clamp( ( p.y - .07 ) / .87, 0., 1. ) ), lx = ax - cx; col = c;
        float inn = aa( - .034 - lx ), stripe = aa( .0055 + .008 * smoothstep( .1, .9, p.y ) - abs( p.z - .012 - .02 * ( p.y - .5 ) ) ) * step( 0., lx ), pipe = band( p.z - .012 - .02 * ( p.y - .5 ), .0195 + .008 * smoothstep( .1, .9, p.y ) ) * step( 0., lx );
        vec3 lc = mix( mix( c, dark, pipe ), a, stripe ); lc = mix( lc, dark, inn ); col = mix( col, lc, leg );
        float tr = ( 1. - leg ) * ( 1. - arm ), fl = aa( ax - .118 - .05 * smoothstep( 1.12, 1.34, p.y ) ); col = mix( col, dark, tr * fl * step( p.y, 1.36 ) );
        float yk = p.y + ax * .42 - 1.452; col = mix( col, a, ( 1. - leg ) * ( 1. - arm ) * aa( yk ) ); col = mix( col, a, arm * aa( .10 - al ) );
        col = mix( col, dark, arm * aa( al - .56 ) ); col = mix( col, a, arm * band( al - .585, .012 ) ); col = mix( col, dark, arm * band( al - .108, .010 ) );
        float cf = aa( p.y - 1.505 ); col = mix( col, dark, cf * step( ax, .1 ) );
        // Schriftzüge auf Oberschenkel und Oberarm
        float tw = word( 0., vec2( ( p.x - sx * cx ) / .125 + .5, ( p.y - .655 ) / .030 ) ) * smoothstep( .2, .5, vRN.z ); col = mix( col, vec3( .82 ), tw * leg );
        vec3 od = normalize( vec3( .62, .55, .25 ) - uArmD * dot( uArmD, vec3( .62, .55, .25 ) ) ), wd = cross( uArmD, od ); float wa = word( 1., vec2( sx * ( .5 - ( al - .33 ) * 2.9 ) + ( sx > 0. ? 0. : 1. ), dot( qa, wd ) / .034 + .5 ) ) * step( .2, dot( vec3( sx * vRN.x, vRN.yz ), od ) ); col = mix( col, vec3( .82 ), wa * arm );
        // Nähte mit Steppstich
        float s1 = min( abs( lx + .034 ), min( abs( p.y - uBones.y + .045 - ax * .22 ), abs( p.y - uBones.x - .10 - .02 * cos( lx * 30. ) ) + ( vRN.z > 0. ? 0. : 1. ) ) ) + ( 1. - leg ) * step( p.y, uBones.y - .1 );
        float s2 = min( abs( dot( qa.xy, vec2( .97, .22 ) ) ), min( abs( yk ) + arm, abs( ax - .118 - .05 * smoothstep( 1.12, 1.34, p.y ) ) + arm + step( 1.36, p.y ) ) ); seam = p.y > uBones.y - .03 ? s2 : s1; if ( arm > .5 ) seam = min( abs( al - .56 ) * .55, abs( dot( qa.xy, vec2( .97, .22 ) ) ) );
        float sk = smoothstep( .0032, .0006, seam ), st = smoothstep( .0012, .0004, abs( seam - .0052 ) ) * step( .4, fract( ( p.y * 1.3 + ax + p.z ) * 260. ) ); col *= 1. - .5 * sk; col = mix( col, col * 1.6 + .03, st * .5 * smoothstep( .002, .0006, px ) ); seamH -= sk * .9;
        // Reißverschluss mit Zähnen und Abdeckleiste
        float zx = step( 0., vRN.z ) * step( uBones.y + .01, p.y ), zd = abs( p.x ); float tape = zx * aa( .0085 - zd ), zt = zx * aa( .0028 - zd ); col = mix( col, dark, tape ); col = mix( col, vec3( .34 ) * ( .4 + .9 * step( .5, fract( p.y * 330. + step( 0., p.x ) * .5 ) ) ), zt ); seamH += zt * .5 + tape * .3; gRough = - zt * .35;`}
      float cav = fold.z * .5 + .5; col *= mix( .50, 1.08, smoothstep( .12, .62, cav ) );
      // Maschenbild nah, sonst feine Wolkigkeit des Stoffs
      float weave = sin( ( p.x + p.z ) * 4200. ) * sin( p.y * 4200. ), wk = smoothstep( .0011, .0003, px ); col *= .95 + .10 * nz( p * 38. ) + weave * .10 * wk + ( nz( p * 700. ) - .5 ) * .16 * smoothstep( .0022, .0005, px ); seamH += weave * .10 * wk;
      float soak = uWet * ( .55 + .45 * smoothstep( .3, .7, nz( p * vec3( 9., 5., 9. ) ) ) ); col *= 1. - soak * .42; gRough -= soak * .42; diffuseColor.rgb = col; }`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness + gRough + ( nz( vP * 60. ) - .5 ) * .10, .2, 1. );'],
      ['#include <normal_fragment_maps>', `{ vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ); vec2 s0 = dFdx( vS ), s1 = dFdy( vS ); vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 ), T = q1p * s0.x + q0p * s1.x, B = q1p * s0.y + q0p * s1.y; float dt = max( dot( T, T ), dot( B, B ) ), sc = dt == 0. ? 0. : inversesqrt( dt );
        vec2 fx = fold.xy * ${bib ? '.62' : '1.12'}; normal = normalize( T * sc * fx.x + B * sc * fx.y + normal * sqrt( max( .06, 1. - dot( fx, fx ) ) ) ); normal = bump( normal, seamH, .0011 ); }`]);
  }, 'fig-suit' + bib); return m;
}
export function depthMaterial(u: FigUniforms) {
  const m = new THREE.MeshDepthMaterial(); inject(m, s => { Object.assign(s.uniforms, { uMorph: u.morph, uFlap: u.flap, uTime: u.time }); s.vertexShader = rep(s.vertexShader, ['#include <common>', '#include <common>' + VMORPH], ['#include <begin_vertex>', '#include <begin_vertex>\ntransformed += drape( position, normal );']); }, 'fig-depth'); return m;
}
const vpos = (s: THREE.WebGLProgramParametersWithUniforms, extra = '', body = '') => { s.vertexShader = rep(s.vertexShader, ['#include <common>', '#include <common>\nvarying vec3 vP, vRN;\n' + extra], ['#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vRN = normal;' + body]); };
export function skinMaterial(map: THREE.Texture, w: boolean) {
  const m = new THREE.MeshPhysicalMaterial({ map, roughness: .5, specularIntensity: .7, sheen: .25, sheenRoughness: .4, sheenColor: 0xffb59a });
  inject(m, s => { vpos(s); s.fragmentShader = rep(s.fragmentShader, ['#include <common>', '#include <common>\nvarying vec3 vP, vRN;' + COMMON], ['#include <map_fragment>', `#include <map_fragment>
      { vec3 p = vP; float ax = abs( p.x ), cold = exp( - dot( ( vec3( ax, p.yz ) - vec3( .044, 1.592, .118 ) ) * vec3( 40., 42., 26. ), ( vec3( ax, p.yz ) - vec3( .044, 1.592, .118 ) ) * vec3( 40., 42., 26. ) ) ) + .9 * exp( - dot( ( p - vec3( 0., 1.600, .165 ) ) * 48., ( p - vec3( 0., 1.600, .165 ) ) * 48. ) );
        diffuseColor.rgb = diffuseColor.rgb * .86 * mix( vec3( 1. ), vec3( 1.06, .72, .68 ), min( cold, 1. ) * ${w ? '.55' : '.7'} ) * ( .92 + .16 * nz( p * 260. ) ); ${w ? '' : `float beard = smoothstep( 1.588, 1.560, p.y - max( 0., .03 - ax ) * .5 ) * smoothstep( .02, .07, p.z ) * smoothstep( 1.505, 1.53, p.y ); diffuseColor.rgb *= mix( vec3( 1. ), vec3( .80, .79, .80 ) - .14 * step( .55, nz( p * 1500. ) ), beard * .8 );`} }`],
      ['#include <normal_fragment_maps>', '{ float px = length( fwidth( vP ) ); normal = bump( normal, nz( vP * 900. ) * smoothstep( .0011, .0002, px ) + nz( vP * 330. ) * .7 * smoothstep( .003, .0008, px ), .00035 ); }'],
      ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3( .055, .014, .008 );']); }, 'fig-skin' + w); return m;
}
export function gloveMaterial(u: FigUniforms) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .74, specularIntensity: .55, sheen: .2, sheenColor: 0x9aa3b0 });
  inject(m, s => { Object.assign(s.uniforms, { uAcc: u.acc, uArm: u.arm, uArmD: u.armD, uBones: u.bones, uWet: u.wet }); vpos(s);
    s.fragmentShader = rep(s.fragmentShader, ['#include <common>', '#include <common>\nvarying vec3 vP, vRN; uniform vec3 uAcc, uArm, uArmD, uBones; uniform float uWet; float gH = 0.;' + COMMON], ['#include <map_fragment>', `{ vec3 q = vec3( abs( vP.x ), vP.yz ) - uArm; float d = dot( q, uArmD ) - uBones.z; vec3 n = vec3( vP.x < 0. ? - vRN.x : vRN.x, vRN.yz ); float top = smoothstep( -.1, .25, dot( n, normalize( vec3( .55, .75, .2 ) ) ) );
        vec3 c = mix( vec3( .030, .031, .035 ), vec3( .017, .018, .021 ), top ); float cuff = band( d - .004, .010 ); c = mix( c, dye( uAcc ), cuff * .9 ); float kn = top * band( d - .078, .012 ); c = mix( c, vec3( .06 ), kn ); gH = nz( vP * 900. ) * .5 + kn * .6 - smoothstep( .002, .0004, abs( abs( d - .004 ) - .011 ) ); diffuseColor.rgb = c * ( .85 + .3 * nz( vP * 420. ) ) * ( 1. - uWet * .3 ); }`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = roughness - uWet * .35;'], ['#include <normal_fragment_maps>', 'normal = bump( normal, gH * smoothstep( .003, .0006, length( fwidth( vP ) ) ), .0006 );']); }, 'fig-glove'); return m;
}
export function bootMaterial(u: FigUniforms) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .42, clearcoat: .25, clearcoatRoughness: .35, side: THREE.DoubleSide });
  inject(m, s => { Object.assign(s.uniforms, { uAcc: u.ski, uDec: u.dec, uWet: u.wet }); vpos(s, 'attribute vec4 _info; varying vec4 vI;', 'vI = _info * .5;');
    s.fragmentShader = rep(s.fragmentShader, ['#include <common>', '#include <common>\nvarying vec3 vP, vRN; varying vec4 vI; uniform vec3 uAcc; uniform sampler2D uDec; uniform float uWet; float bH = 0., bR = 0.;' + COMMON], ['#include <map_fragment>', `{ // vI: seitlich, Höhe, längs, Schafthöhe
        float x = vI.x, y = vI.y, z = vI.z, h = vI.w, sole = .017 + .016 * smoothstep( .06, -.03, z ) + .004 * smoothstep( .12, .19, z ); vec3 leather = vec3( .70, .71, .72 ), blk = vec3( .022, .023, .027 ), a = dye( uAcc );
        vec3 c = leather; float shaft = aa( h - .012 ); c = mix( c, blk, shaft ); float toe = aa( z - .128 ), heel = aa( - .030 - z - max( 0., y - .10 ) ); c = mix( c, blk, max( toe, heel ) * ( 1. - shaft ) ); float fr = aa( .017 - abs( x ) ) * aa( z - .02 ) * aa( .13 - z ) * ( 1. - shaft ); c = mix( c, vec3( .05 ), fr );
        float swoosh = band( y - .062 - ( z - .03 ) * .55, .009 ) * aa( abs( x ) - .022 ) * aa( .11 - z ) * aa( z + .035 ); c = mix( c, a, swoosh );
        float st = max( max( band( y - .098 + ( z - .03 ) * .9, .013 ) * aa( z + .025 ), band( h - .055, .015 ) ), band( h - .165, .016 ) ); c = mix( c, vec3( .035 ), st ); float buck = st * band( x - .036, .010 ); c = mix( c, vec3( .5 ), buck ); bH += st * 1.6 + buck; bR -= buck * .15; bR += st * .3; c = mix( c, a, band( h - .189, .006 ) );
        float lace = fr * step( .45, fract( z * 78. ) ); c = mix( c, vec3( .62 ), lace ); bH += lace * 1.2; float seam = min( abs( z - .128 ), min( abs( h - .012 ), abs( - .030 - z - max( 0., y - .10 ) ) ) ); c *= 1. - .5 * smoothstep( .0022, .0006, seam ); bH -= smoothstep( .003, .0006, seam );
        float so = aa( sole - y ); c = mix( c, vec3( .018 ), so ); c = mix( c, vec3( .45 ), so * band( y - sole + .0035, .0014 ) ); bH += so * ( 1. + .8 * step( .5, fract( z * 95. ) ) * step( y, .012 ) ); bR += so * .35; c = mix( c, vec3( .86, .89, .93 ), smoothstep( .60, .74, nz( vP * 55. ) ) * smoothstep( .055, .0, y ) * .8 ); // Schneereste
        diffuseColor.rgb = c * ( .9 + .2 * nz( vP * 90. ) ) * ( gl_FrontFacing ? 1. : .3 ); }`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness + bR - uWet * .15, .12, 1. );'], ['#include <normal_fragment_maps>', 'normal = bump( normal, ( bH + nz( vP * 700. ) * .25 ) * smoothstep( .004, .001, length( fwidth( vP ) ) ), .0012 );']); }, 'fig-boot'); return m;
}
export function helmetMaterial(u: FigUniforms) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: .34, clearcoat: 1, clearcoatRoughness: .05, side: THREE.DoubleSide });
  inject(m, s => { Object.assign(s.uniforms, { uAcc: u.acc, uSuit: u.suit, uDec: u.dec }); vpos(s);
    s.fragmentShader = rep(s.fragmentShader, ['#include <common>', '#include <common>\nvarying vec3 vP, vRN; uniform vec3 uAcc, uSuit; uniform sampler2D uDec; float vent = 0., hH = 0.;' + COMMON], ['#include <map_fragment>', `{ vec3 q = vP - vec3( 0., .046, 0. ); float az = atan( abs( q.x ) / .105, q.z / .134 ), el = asin( clamp( q.y / .122 / max( .3, length( q / vec3( .105, .122, .134 ) ) ), -1., 1. ) ), sx = q.x < 0. ? -1. : 1.;
        vec3 base = mix( vec3( gray( uAcc ) ), uAcc, .92 ) * .92, sec = mix( vec3( gray( uSuit ) ), uSuit, .9 ) * .8 + .01, c = base; float back = smoothstep( .9, 2.2, az );
        float sw = band( el - .30 - .26 * az + .05 * az * az, .10 - .045 * back ) * aa( az - .62 ) * aa( 2.35 - az ); c = mix( c, sec, sw ); c = mix( c, vec3( .85 ), band( el - .425 - .26 * az + .05 * az * az + .045 * back, .012 ) * aa( az - .62 ) * aa( 2.35 - az ) ); c = mix( c, sec, band( q.x, .0065 ) * aa( el - .5 ) ); c = mix( c, vec3( .85 ), band( abs( q.x ) - .0135, .0022 ) * aa( el - .5 ) );
        vec2 w = vec2( sx > 0. ? .5 - ( az - 1.62 ) * .75 : .5 + ( az - 1.62 ) * .75, ( el - .62 - .1 * ( az - 1.62 ) ) / .20 + .5 ); if ( w.x > 0. && w.x < 1. && w.y > 0. && w.y < 1. ) c = mix( c, gray( base ) > .4 ? vec3( .02 ) : vec3( .86 ), texture2D( uDec, vec2( w.x, 1. - ( 3. - w.y ) / 4. ) ).r );
        // Lüftungsschlitze oben und im Nacken
        float v = 1e3; for ( int i = 0; i < 3; i++ ){ float f = float( i ); vec2 d = vec2( abs( q.x ) - .030 - .013 * f, q.z - .062 + .030 * f ); d = mat2( .94, .34, -.34, .94 ) * d; v = min( v, length( d / vec2( 1., 2.9 ) ) - .0052 ); } v += q.y < .0 ? 1. : 0.; vec2 d2 = vec2( abs( q.x ) - .022, q.y - .020 ); v = min( v, length( d2 / vec2( 2.4, 1. ) ) - .0055 + ( q.z > 0. ? 1. : 0. ) ); vent = aa( - v ); hH = - smoothstep( .0035, -.0015, v ); c = mix( c, vec3( .006 ), vent );
        diffuseColor.rgb = c * ( gl_FrontFacing ? 1. : .15 ); }`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = mix( roughness, .95, vent );'], ['#include <normal_fragment_maps>', 'normal = bump( normal, hH, .004 );'], ['#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal = normal;'], ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - vent;']); }, 'fig-helm'); return m;
}
/** Ski: glänzende Oberseite, gerillter Belag; biegt sich im Flug (flex.x statisch, flex.y Schwingung der Enden). */
export function skiMaterial(map: THREE.Texture) {
  const flex = { value: new THREE.Vector2() }, m = new THREE.MeshPhysicalMaterial({ map, roughness: .32, clearcoat: .7, clearcoatRoughness: .12, side: THREE.DoubleSide });
  inject(m, s => { s.uniforms.uFlex = flex; s.vertexShader = rep(s.vertexShader, ['#include <common>', '#include <common>\nuniform vec2 uFlex; varying vec3 vP;'], ['#include <begin_vertex>', '#include <begin_vertex>\n{ float z = position.z * 2.; transformed.y += z * z * uFlex.x * ( z > 0. ? 1. : .6 ) + uFlex.y * z * z * z; vP = position; }']);
    s.fragmentShader = rep(s.fragmentShader, ['#include <common>', '#include <common>\nvarying vec3 vP;' + COMMON], ['#include <map_fragment>', '#include <map_fragment>\nfloat topS = step( vMapUv.x, .5 ); { float f = nz( vec3( vP.x * 60., vP.y * 60., vP.z * 34. ) ) * .6 + nz( vec3( vP.x * 260., 0., vP.z * 200. ) ) * .4; diffuseColor.rgb = mix( diffuseColor.rgb * .92, vec3( .86, .90, .95 ), topS * smoothstep( .66, .80, f ) * .4 ); }'],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .42, roughness, topS );'], ['#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= mix( .25, 1., topS );']); }, 'fig-ski'); return { material: m, flex };
}
/** Haar: Zopf mit Stützpunkten (u gesetzt) oder ruhiger Haaransatz. */
export function braidMaterial(u: FigUniforms | null) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0x3a2716, roughness: .5, sheen: .2, sheenRoughness: .4, sheenColor: 0x9a7048, side: THREE.DoubleSide });
  inject(m, s => { if (u) { s.uniforms.uBr = u.braid; s.vertexShader = rep(s.vertexShader, ['#include <common>', `#include <common>
        uniform vec3 uBr[ 5 ]; varying vec2 vH; vec3 cp( int i ){ return uBr[ clamp( i, 0, 4 ) ]; }
        void rope( float t, out vec3 P, out vec3 T ){ float f = min( t * 4., 3.999 ); int i = int( f ); f -= float( i ); vec3 a = i == 0 ? 2. * cp( 0 ) - cp( 1 ) : cp( i - 1 ), b = cp( i ), c = cp( i + 1 ), d = i == 3 ? 2. * cp( 4 ) - cp( 3 ) : cp( i + 2 ); P = .5 * ( 2. * b + ( c - a ) * f + ( 2. * a - 5. * b + 4. * c - d ) * f * f + ( 3. * b - a - 3. * c + d ) * f * f * f ); T = normalize( ( c - a ) + 2. * ( 2. * a - 5. * b + 4. * c - d ) * f + 3. * ( 3. * b - a - 3. * c + d ) * f * f ); }`],
      ['#include <beginnormal_vertex>', 'vec3 rP, rT; rope( uv.x, rP, rT ); vec3 rB = normalize( cross( vec3( 1., 0., 0. ), rT ) ), rS = cross( rT, rB ); vec3 objectNormal = rS * normal.x + rB * normal.y; vH = uv;'], ['#include <begin_vertex>', 'vec3 transformed = rP + rS * position.x + rB * position.y;']); }
    else s.vertexShader = rep(s.vertexShader, ['#include <common>', '#include <common>\nvarying vec2 vH;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvH = vec2( uv.y * .4, uv.x * 26. );']);
    s.fragmentShader = rep(s.fragmentShader, ['#include <common>', '#include <common>\nvarying vec2 vH;' + COMMON], ['#include <map_fragment>', `float str = nz( vec3( vH.y * 9. + vH.x * 30., vH.x * 16., 3. ) ) * .6 + nz( vec3( vH.y * 23., vH.x * 30., 9. ) ) * .4; diffuseColor.rgb *= .45 + 1.1 * str; ${u ? 'diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .02 ), smoothstep( .012, .002, abs( vH.x - .90 ) - .010 ) );' : ''}`], ['#include <normal_fragment_maps>', 'normal = bump( normal, str, .0016 );']); }, 'fig-hair' + !!u); return m;
}
let dec: THREE.Texture | null = null;
/** Schriftzüge erfundener Ausrüster, eine Zeile je Viertel. */
export function decals() {
  if (dec) return dec; const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const t = new THREE.CanvasTexture(c); t.anisotropy = 8; dec = t;
  const draw = () => { const k = c.getContext('2d')!; k.fillStyle = '#000'; k.fillRect(0, 0, 1024, 512); k.fillStyle = '#fff'; k.textAlign = 'center'; k.textBaseline = 'middle'; ['GRATWIND', 'FIRNKRISTALL', 'GRATWIND', 'NORDHANG'].forEach((w, i) => { k.font = `italic 700 126px "Barlow Condensed", "Arial Narrow", sans-serif`; k.fillText(w, 512, i * 128 + 70, 980); }); t.needsUpdate = true; };
  draw(); document.fonts?.load('700 40px "Barlow Condensed"').then(draw, () => { }); return t;
}
