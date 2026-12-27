/** Himmel: gerechnete Luftstreuung (Tabelle), fotografierte Wolken mit Durchsicht darüber, Sonne mit Hof. Dient auch als Umgebungslicht. */
import * as THREE from 'three';

export interface SkyDef { clouds: string; /** 1 = freigestellte Wolken über blauem Himmel, 0 = geschlossene Wolkendecke */ clear: number; az: number; el: number; u: number; sun: number; sunCol: number; mie: number; gain: number; env: number; cover: number; tint: number; fog: number; dens: number }

const BR = [5.8e-3, 13.5e-3, 33.1e-3], OZ = [.65e-3, 1.88e-3, .085e-3], AZ = 48, EL = 40;
/** Einfachstreuung an Luft und Dunst mit Zuschlag für Mehrfachstreuung; Ergebnis relativ zur Sonnenstärke 1 am Boden. */
function scatter(out: Float32Array, o: number, el: number, az: number, se: number, mie: number) {
  const R = 6372, d = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)], cs = Math.cos(se), ss = Math.sin(se), mu = d[0] * cs + d[1] * ss, bM = 4e-3 * mie, g = .76;
  const pR = 3 / (16 * Math.PI) * (1 + mu * mu) + .06, pM = 3 / (8 * Math.PI) * ((1 - g * g) * (1 + mu * mu)) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5) + .05;
  const b = R * d[1], L = -b + Math.sqrt(b * b - R * R + (R + 60) ** 2), tau = [0, 0, 0], N = 18; let tp = 0; out[o] = out[o + 1] = out[o + 2] = 0;
  for (let i = 0; i < N; i++) {
    const t1 = ((i + 1) / N) ** 2 * L, t = (tp + t1) / 2, dt = t1 - tp; tp = t1; const x = d[0] * t, y = R + d[1] * t, z = d[2] * t, r = Math.hypot(x, y, z), h = r - 6371, dR = Math.exp(-h / 8), dM = Math.exp(-h / 1.2), dO = Math.max(0, 1 - Math.abs(h - 25) / 15);
    const c = Math.max(.02, (x * cs + y * ss) / r), m = 1 / (c + .15 * (93.885 - Math.acos(Math.min(1, c)) * 57.2958) ** -1.253);
    for (let k = 0; k < 3; k++) { const e = BR[k] * dR + bM * 1.1 * dM + OZ[k] * dO; const T = Math.exp(-(tau[k] + e * dt / 2) - BR[k] * 8 * dR * m - bM * 1.32 * dM * m - OZ[k] * 15 * (h < 25 ? m : .3)); tau[k] += e * dt; out[o + k] += T * dt * (BR[k] * dR * pR + bM * dM * pM); }
  }
  const mS = 1 / ss; for (let k = 0; k < 3; k++) out[o + k] /= Math.exp(-BR[k] * 8 * mS - bM * 1.32 * mS) * .5 + .5 * Math.exp(-BR[1] * 8 * mS); // auf Sonne am Boden beziehen, Sonnenfarbe steckt im Licht
}

export class Sky {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; private lut: THREE.DataTexture; private raw = new Float32Array(AZ * EL * 4); /** Farbe des Horizonts, für den Dunst */ horizon = new THREE.Color();
  constructor(sunDir: { value: THREE.Vector3 }, time: { value: number }) {
    this.lut = new THREE.DataTexture(new Uint16Array(AZ * EL * 4), AZ, EL, THREE.RGBAFormat, THREE.HalfFloatType); this.lut.minFilter = this.lut.magFilter = THREE.LinearFilter; this.lut.wrapS = this.lut.wrapT = THREE.ClampToEdgeWrapping;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, toneMapped: false,
      uniforms: { t: { value: null }, lut: { value: this.lut }, sunDir, time, off: { value: 0 }, clear: { value: 1 }, gain: { value: 1 }, cover: { value: 1 }, sunC: { value: new THREE.Color() }, disc: { value: 1 }, env: { value: 0 }, ground: { value: new THREE.Color() }, groundS: { value: new THREE.Color() }, fogC: { value: new THREE.Color() }, haze: { value: 0 }, tint: { value: new THREE.Color() }, drift: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1. ); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 d; uniform sampler2D t, lut; uniform float time, off, clear, gain, cover, disc, env, haze, drift; uniform vec3 sunDir, sunC, ground, groundS, fogC, tint;
        const float PI = 3.14159265;
        vec3 air( vec3 n, float h ){ float ca = dot( normalize( n.xz + vec2( 1e-5, 0. ) ), normalize( sunDir.xz ) ); return texture2D( lut, vec2( ( acos( clamp( ca, -1., 1. ) ) / PI * ${AZ - 1}. + .5 ) / ${AZ}., ( sqrt( h / ( PI * .5 ) ) * ${EL - 1}. + .5 ) / ${EL}. ) ).rgb; }
        vec4 cl( vec2 a ){ vec2 uv = vec2( fract( a.x ), a.y ); return textureGrad( t, uv, dFdx( d.xy ) * .16, vec2( 0., .0006 ) ); }
        void main(){ vec3 n = normalize( d ); float h = asin( clamp( n.y, 0., 1. ) ), s = max( dot( n, sunDir ), 0. ), az = atan( n.x, -n.z ) / ( 2. * PI ) + off; vec3 c;
          vec3 sky = air( n, h ) * gain;
          if ( clear > .5 ){
            float v = h / ( PI * .5 ), k = .0035 / ( .12 + n.y ); // Zug und langsames Quellen der Wolken: zwei gegeneinander versetzte Phasen
            float p = fract( time * .008 ), q = fract( p + .5 ); vec2 f = ( texture2D( t, vec2( fract( az * 3. ), v * .8 + .1 ) ).gr - .5 ) * k * 2.4 + vec2( k * 2., 0. ), o = vec2( az + drift, v );
            vec4 a = mix( cl( o + f * ( p - .5 ) ), cl( o + vec2( .003, 0. ) + f * ( q - .5 ) ), abs( p * 2. - 1. ) ); float al = clamp( a.r * cover, 0., 1. ); al *= .55 + .45 * al;
            float thin = 1. - al; vec3 lit = sunC * ( .12 + .21 * a.g * a.g + pow( s, 14. ) * thin * .35 + pow( s, 3. ) * .06 ) + sky * .35 + vec3( .07, .085, .11 );
            lit = mix( lit, sky, exp( -n.y * 9. ) * .7 ); c = mix( sky, lit, al ); c += disc * sunC * ( smoothstep( .99988, .99995, s ) * 90. * ( 1. - al * .97 ) + pow( s, 1400. ) * .9 + pow( s, 90. ) * .07 );
          } else {
            vec2 uv = vec2( fract( az + drift ), 1. - ( .5 - max( h / PI, -.02 ) ) / .53125 ); float k = .02; float p = fract( time * .012 ), q = fract( p + .5 );
            vec3 a = mix( textureGrad( t, uv + vec2( k * ( p - .5 ), 0. ), vec2( .0004, 0. ), vec2( 0., .0008 ) ).rgb, textureGrad( t, uv + vec2( .11 + k * ( q - .5 ), 0. ), vec2( .0004, 0. ), vec2( 0., .0008 ) ).rgb, abs( p * 2. - 1. ) );
            c = a * a * 2.2 * gain * tint; float l = dot( c, vec3( .3, .59, .11 ) ); l /= .55 * gain; c *= mix( 1., clamp( l, .4, 1.8 ), cover );
          }
          c = mix( c, fogC, clamp( haze * 1.3 * exp( - max( n.y, 0. ) * mix( 11., 1.2, haze ) ), 0., 1. ) );
          if ( env > .5 ) c = mix( mix( ground, groundS, .5 + .5 * dot( normalize( n.xz + 1e-5 ), normalize( sunDir.xz ) ) ), min( c, vec3( 6. ) ), smoothstep( -.02, .06, n.y ) );
          gl_FragColor = vec4( max( c, 0. ), 1. ); }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 900; // zuletzt: verdeckte Himmelspunkte kosten nichts
  }
  /** Himmel für Sonnenstand und Dunst neu rechnen. */
  set(c: SkyDef, tex: THREE.Texture, fog: number) {
    const u = this.mesh.material.uniforms, se = c.el * Math.PI / 180, raw = this.raw, half = this.lut.image.data as unknown as Uint16Array, E = c.sun; u.t.value = tex; u.clear.value = c.clear; u.gain.value = c.gain; u.cover.value = c.cover; u.off.value = c.u - c.az / 360; u.disc.value = c.clear;
    (u.sunC.value as THREE.Color).set(c.sunCol).multiplyScalar(E); (u.tint.value as THREE.Color).set(c.tint);
    if (c.clear) { for (let j = 0; j < EL; j++) for (let i = 0; i < AZ; i++) scatter(raw, (j * AZ + i) * 4, Math.max(.012, (j / (EL - 1)) ** 2 * Math.PI / 2), i / (AZ - 1) * Math.PI, se, c.mie); for (let i = 0; i < raw.length; i++) half[i] = THREE.DataUtils.toHalfFloat(i % 4 === 3 ? 1 : raw[i] * E); this.lut.needsUpdate = true; const k = (7 * AZ + (AZ >> 1)) * 4; this.horizon.setRGB(raw[k], raw[k + 1], raw[k + 2]).multiplyScalar(E * c.gain); }
    const f = u.fogC.value as THREE.Color; if (c.clear) f.copy(this.horizon); else f.set(c.fog); u.haze.value = c.clear ? .2 : .35 + fog * .9; return f;
  }
  /** Bodenfarben für das Umgebungslicht: Schnee im Schatten und in der Sonne. */
  groundLight(a: THREE.Color, b: THREE.Color) { const u = this.mesh.material.uniforms; u.ground.value.copy(a); u.groundS.value.copy(b); }
}
