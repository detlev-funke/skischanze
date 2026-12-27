/** Alle Geräusche werden erzeugt, es gibt keine Tondateien. */
export class Sound {
  private c: AudioContext | null = null; private master!: GainNode; private wind!: GainNode; private windF!: BiquadFilterNode; private ski!: GainNode; private skiF!: BiquadFilterNode; private crowd!: GainNode; private cheerG!: GainNode; private rain!: GainNode; private noise!: AudioBuffer; on = true; private bellT = 0;
  unlock() {
    if (this.c) { if (this.c.state === 'suspended') void this.c.resume(); return; }
    try { this.c = new AudioContext(); } catch { return; } const c = this.c; this.master = c.createGain(); this.master.gain.value = this.on ? .8 : 0; const lim = c.createDynamicsCompressor(); this.master.connect(lim).connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = n.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = .997 * b0 + w * .03; b1 = .963 * b1 + w * .09; b2 = .57 * b2 + w * .3; d[i] = (b0 + b1 + b2 + w * .1) * .5; }
    const src = (rate = 1) => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 3); return s; }, g = (v = 0) => { const x = c.createGain(); x.gain.value = v; return x; }, bp = (f: number, q: number, t: BiquadFilterType = 'bandpass') => { const x = c.createBiquadFilter(); x.type = t; x.frequency.value = f; x.Q.value = q; return x; };
    this.wind = g(); this.windF = bp(500, .6); src(1.1).connect(this.windF).connect(this.wind).connect(this.master);
    this.ski = g(); this.skiF = bp(1800, .5); src(1.7).connect(this.skiF).connect(this.ski).connect(this.master);
    this.rain = g(); src(2).connect(bp(3800, .4, 'highpass')).connect(this.rain).connect(this.master);
    this.crowd = g(); this.cheerG = g(); for (let i = 0; i < 7; i++) { const lfo = c.createOscillator(), la = g(.35), a = g(.5); lfo.frequency.value = .23 + i * .17; lfo.connect(la).connect(a.gain); lfo.start(); src(.7 + i * .09).connect(bp(320 + i * 150, 2.2)).connect(a).connect(this.crowd); }
    this.crowd.connect(this.master);
    for (let i = 0; i < 9; i++) { const o = c.createOscillator(), v = c.createOscillator(), va = g(9), a = g(.05), la = g(.04), l = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 210 + i * 37 + Math.random() * 20; v.frequency.value = 4 + Math.random() * 2; v.connect(va).connect(o.frequency); l.frequency.value = .3 + Math.random() * .8; l.connect(la).connect(a.gain); o.connect(bp(720, 1.6)).connect(a).connect(this.cheerG); o.start(); v.start(); l.start(); }
    this.cheerG.connect(this.master);
  }
  mute(m: boolean) { this.on = !m; if (this.c) this.master.gain.setTargetAtTime(m ? 0 : .8, this.c.currentTime, .05); }
  suspend(s: boolean) { if (this.c) void (s ? this.c.suspend() : this.c.resume()); }
  update(speed: number, contact: number, mood: number, near: number, wind: number, rain: number) {
    const c = this.c; if (!c) return; const t = c.currentTime, s = (p: AudioParam, v: number, k = .08) => p.setTargetAtTime(v, t, k), v = Math.min(1, speed / 32);
    s(this.wind.gain, .05 + v * v * .75 + Math.abs(wind) * .05); s(this.windF.frequency, 260 + v * 900 + Math.abs(wind) * 60); s(this.ski.gain, contact * (.03 + v * .4)); s(this.skiF.frequency, 700 + v * 2200); s(this.crowd.gain, (.12 + mood * .8) * near, .2); s(this.cheerG.gain, Math.max(0, mood - .45) * .9 * near, .25); s(this.rain.gain, rain * .1);
    if (mood > .35 && t > this.bellT) { this.bellT = t + .12 + Math.random() * (1.3 - mood); this.bell(near * mood * .09); }
  }
  private bell(v: number) { const c = this.c!, t = c.currentTime, f = 480 + Math.random() * 500; for (const [m, a] of [[1, 1], [2.71, .5], [4.1, .25]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(v * a, t); g.gain.exponentialRampToValueAtTime(.0001, t + .35); o.connect(g).connect(this.master); o.start(t); o.stop(t + .4); } }
  beep(f = 880, d = .12, v = .2) { const c = this.c; if (!c) return; const t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(this.master); o.start(t); o.stop(t + d + .02); }
  thump(v: number, f = 90) { const c = this.c; if (!c) return; const t = c.currentTime, s = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; q.type = 'lowpass'; q.frequency.value = f * 9; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.001, t + .4); s.connect(q).connect(g).connect(this.master); s.start(t, Math.random() * 3, .5); this.beep(f, .2, v * .7); }
}
