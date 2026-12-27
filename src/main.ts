import '@fontsource/barlow/400.css'; import '@fontsource/barlow/500.css'; import '@fontsource/barlow-condensed/600.css'; import '@fontsource/barlow-condensed/700.css'; import './style.css';
import * as THREE from 'three';
import { Sound } from './audio';
import { sensibleGear } from './gear';
import * as Hill from './hill';
import { FALL_LINE, GATE_COUNT, H, HS, K, groundY, mapS, useHill } from './hill';
import { Input } from './input';
import { DT, Jump, LAND_LEAD, PRESS_LEAD, autopilot, juryGate, type JumpResult } from './physics';
import { Engine, shared, type Quality } from './render/engine';
import { Figure, POSES } from './render/figure';
import { Fx } from './render/fx';
import { buildForest } from './render/nature';
import { buildCrowd } from './render/crowd';
import { Terrain, buildTerrain } from './render/terrain';
import { buildVenue } from './render/venue';
import { Cameras, Drone, JumpView, type CamMode, type Frame } from './render/view';
import { STEPS, Tutorial } from './tutorial';
import { Coach } from './coach';
import { kPoints, meterValue, scoreJump, type Score } from './scoring';
import { loadSave, writeSave } from './store';
import type { Athlete, Weather } from './types';
import * as UI from './ui';
import { $, num } from './ui';
import { LEVELS, Wind, corridor, makeWeather, rng, trafficLight, type Light } from './wind';

const save = loadSave(), S = save.settings, touch = matchMedia('(pointer:coarse)').matches;
function pickQuality(): Quality {
  if (S.quality !== 'auto') return S.quality; if (!touch) return 'high'; const m = (navigator as any).deviceMemory, ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent); // iOS nennt keinen Speicher und zu wenige Kerne
  return ios || (m ?? 4) >= 4 && (navigator.hardwareConcurrency ?? 4) >= 6 ? 'mid' : 'low';
}
const progress = (k: number, t: string) => { $('loadBar').style.width = k * 100 + '%'; $('loadText').textContent = t; };

async function boot() {
  const e = new Engine($('gl') as unknown as HTMLCanvasElement, pickQuality());
  await Promise.all(['600 20px "Barlow Condensed"', '700 20px "Barlow Condensed"'].map(f => document.fonts.load(f))).catch(() => { });
  // ---- Schanze: alles Ortsgebundene lässt sich austauschen
  let T!: Terrain, slope!: Awaited<ReturnType<typeof buildTerrain>>, crowd!: Awaited<ReturnType<typeof buildCrowd>>, venue!: Awaited<ReturnType<typeof buildVenue>>, built = '';
  const pause0 = () => new Promise(r => setTimeout(r, 0)); // Ladebalken zeichnen lassen
  async function buildWorld(id: string) {
    useHill(id); e.newWorld(); progress(.15, `${H.place}: Berge werden geladen`); await pause0(); T = await Terrain.load(); slope = await buildTerrain(e, T);
    progress(.4, 'Wald wird verschneit'); await pause0(); await buildForest(e, T); progress(.6, 'Publikum kommt an'); await pause0(); crowd = await buildCrowd(e, T); progress(.75, 'Schanze wird präpariert'); await pause0(); venue = await buildVenue(e, T); built = H.id; e.bakeShadows();
  }
  await buildWorld(S.hill).catch(async () => { S.hill = 'klopfer'; await buildWorld(S.hill); }); // ohne Netz fehlt vielleicht eine andere Schanze
  progress(.85, 'Springer zieht sich um'); const figs = { m: await Figure.create(true, 'm'), w: await Figure.create(true, 'w') }, coach = await Figure.create(false, 'm'), fx = new Fx(e); let fig = figs.m; e.scene.add(figs.m.root, figs.w.root, coach.root); figs.w.root.visible = false;
  /** Springer oder Springerin auf die Schanze stellen. */
  const dress = (a: Athlete, b: number) => { fig = figs[a.sex]; figs.m.root.visible = a.sex === 'm'; figs.w.root.visible = a.sex === 'w'; fig.dress(a, b); view.fig = fig; };
  coach.dress({ ...save.athletes[0], suitColor: '#26364f', helmetColor: '#26364f' }, 0); coach.apply(POSES.coach); const placeCoach = () => { coach.root.position.copy(venue.coachPos); coach.root.rotation.y = H.coach * .35; }; placeCoach();
  const snd = new Sound(); snd.on = !S.mute; const input = new Input($('padL'), $('padR')), view = new JumpView(fig, fx), cams = new Cameras(e, T), drone = new Drone(e, T);

  // ---- Zustand
  type Entry = { a: Athlete; bib: number; pts: number[]; dist: number[] };
  let mode: 'menu' | 'play' | 'drone' = 'menu', weather: Weather, wind: Wind, base: Weather, ref = { m: 20, w: 20 }, gate = 20, clock = 0, seed = (Date.now() ^ Math.random() * 1e9) | 0, r = rng(seed);
  let comp: { entries: Entry[]; order: number[]; i: number; round: number; rounds: number; train: boolean } | null = null;
  let jump: Jump | null = null, ath = save.athletes[0], bib = 1, stage: 'idle' | 'gear' | 'bar' | 'run' | 'result' = 'idle', human = false, mem: { err?: number; land?: number } = {}, ar = rng(1), cam: CamMode = S.cam;
  let light: Light = 'red', greenT = 0, waveAt = 0, wave = 0, waved = false, cpuGo = 0, budget = 0, lastRes: { r: JumpResult; s: Score } | null = null, replayT = -1, swapping = false, last: Frame | null = null, paused = false, mood = .25, moodT = .25, wxKey = '', endT = 0, demo = false;
  const sleepy = () => mode !== 'play';

  // ---- Wetter
  async function applyWeather(w: Weather) {
    weather = w; wind = new Wind(w); shared.wind.value.set(w.cross, w.mean); if (wxKey !== w.id) { wxKey = w.id; await e.setWeather(w); fx.setWeather(w); crowd.light.value.setScalar(w.sky === 'sun' ? 1.25 : .62); } figs.m.setWet(w.rain); figs.w.setWet(w.rain); coach.setWet(w.rain);
  }
  const jury = (w: Weather) => { const g = sensibleGear(w); ref = { m: juryGate(w, g), w: juryGate(w, g, 'w') }; };
  const newRound = async () => { base = makeWeather(S.weather, S.wind, r); await applyWeather(base); jury(base); gate = ref.m; clock = r() * 500; };
  /** Zwischen den Sprüngen verändert sich der Wind, die Jury passt die Luke an. */
  function drift(sex: 'm' | 'w') {
    if (S.wind === 'calm') { gate = ref[sex]; return; } const flip = S.wind === 'random' && r() < .32; const m = (flip ? -.85 : 1) * weather.mean * (.75 + r() * .5) + (r() - .5) * .3; const w = { ...base, mean: S.wind === 'head' ? Math.max(.2, m) : S.wind === 'tail' ? Math.min(-.2, m) : Math.max(-2.6, Math.min(3, m)), cross: base.cross * (.5 + r()), seed: Math.floor(r() * 1e9) };
    weather = w; wind = new Wind(w); shared.wind.value.set(w.cross, w.mean); gate = Math.max(ref[sex] - 6, Math.min(ref[sex] + 6, juryGate(w, sensibleGear(w), sex))); gate = Math.max(1, Math.min(GATE_COUNT, gate));
  }

  // ---- Oberfläche des Sprungs
  const show = (id: string, v: boolean) => { const el = $(id); if (el.hidden === v) el.hidden = !v; }; let msgT = 0;
  const msg = (t: string, d = 1.8) => { $('msg').textContent = t; $('msg').classList.add('on'); msgT = d; };
  const camName: Record<CamMode, string> = { ich: 'Ich', aussen: 'Außen', tv: 'TV' };
  const setCam = (c: CamMode) => { cam = c; S.cam = c; writeSave(save); $('bCam').textContent = `Kamera: ${camName[c]}`; cams.reset(); }; setCam(S.cam);
  const cls = (n: string, v: boolean) => document.body.classList.toggle(n, v);
  /** Beschriftung der Touchpoints: links steht im Anlauf für die Hocke, im Flug für die Ski. */
  let padText = ''; const PADS = { drone: ['Höhe, Drehen', 'hoch', 'runter', 'drehen', 'drehen', 'vor', 'zurück', 'links', 'rechts'], inrun: ['Hocke', 'höher', 'tief, schnell', '', '', 'vor', 'zurück', 'links', 'rechts'], flight: ['Ski', 'Spitzen hoch', 'Spitzen tief', 'V zu', 'V auf', 'vor', 'zurück', 'links', 'rechts'], outrun: ['', '', '', '', '', 'vor', 'zurück', 'links', 'rechts'] };
  function padLabels(k: keyof typeof PADS) { if (k === padText) return; padText = k; const L = PADS[k]; $('padLT').textContent = L[0]; document.querySelectorAll('.ring em').forEach((el, i) => { el.textContent = L[i + 1]; }); }
  const setMode = (m: typeof mode) => { mode = m; if (m !== 'menu') e.camera.clearViewOffset(); document.body.dataset.mode = m; cls('drone', m === 'drone'); $('hud').hidden = m === 'menu'; input.reset(); $('padRT').textContent = m === 'drone' ? 'Fliegen' : 'Körper'; padText = ''; padLabels(m === 'drone' ? 'drone' : 'inrun'); show('bTurbo', m === 'drone'); if (m !== 'play') { cls('ich', false); show('bGo', false); show('coachTag', false); show('att', false); } };

  // ---- Ablauf
  function menu() { endTut(); comp = null; paused = false; setMode('menu'); UI.home(save.bests[H.id] ?? 0, nav, !!installEvt); startDemo(); }
  let installEvt: any = null; addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); installEvt = ev; if (mode === 'menu' && document.querySelector('.home')) UI.home(save.bests[H.id] ?? 0, nav, true); });
  // ---- Einführung: geführter Übungssprung
  let tut: Tutorial | null = null, tutAt = '', side = new THREE.Vector3(5.6, .8, 0), sideW = 0;
  function endTut() { tut = null; tutAt = ''; sideW = 0; cls('tut', false); show('tut', false); show('bTut', false); for (const p of ['padL', 'padR']) { delete $(p).dataset.dir; $(p).classList.remove('cue', 'dim'); } }
  async function startTut() {
    full(); UI.clearUi(); demo = false; S.intro = true; writeSave(save); await changeHill(); seed = 7; r = rng(seed); const own = save.athletes.filter(a => !a.cpu), a = structuredClone(own.find(x => x.id === UI.trainId(save)) ?? own[0] ?? save.athletes[0]);
    base = makeWeather('sun', 'calm', r); base = { ...base, mean: 0, cross: 0, gust: .1 }; await applyWeather(base); a.gear = sensibleGear(base); jury(base); gate = ref[a.sex]; comp = { entries: [{ a, bib: 1, pts: [], dist: [] }], order: [0], i: 0, round: 0, rounds: 1, train: true }; human = true; slope.lead.set(0, 0);
    setMode('play'); prepare(a, 1); coachee = null; jump!.assist = .8; tut = new Tutorial(); cls('tut', true); show('tut', true); onBar(); $('msg').classList.remove('on');
  }
  /** Karte, Pfeile und Tempo der Einführung. */
  function drawTut() {
    const t = tut!, s = t.step, waiting = s.hold && jump!.phaseT < 1 && jump!.phase !== 'inrun'; if (tutAt !== s.id + t.note) {
      if (!tutAt.startsWith(s.id)) snd.beep(t.i ? 1180 : 880, .07, .05); tutAt = s.id + t.note; $('tutN').textContent = `${t.i + 1} von ${STEPS.length}`; $('tutH').textContent = s.title; $('tutP').textContent = s.text; $('tutK').textContent = !touch && s.key ? `Taste: ${s.key}` : ''; $('tutE').textContent = t.note; show('bTut', s.hold);
      for (const [id, k] of [['padL', 'L'], ['padR', 'R']] as const) { const p = $(id); p.classList.toggle('cue', s.pad === k); p.classList.toggle('dim', s.pad !== '' && s.pad !== k && s.id !== 'landung'); p.dataset.dir = s.pad === k ? s.dir : ''; }
    } $('tutB').style.width = Math.min(100, t.progress * 100) + '%'; show('att', !waiting && jump!.phase === 'flight' && ['grün', 'landung'].includes(s.id) && !jump!.landing);
  }
  function finishTut() { const again = tut!.retries; endTut(); stage = 'idle'; $('hud').hidden = true; UI.dialog(again > 3 ? 'Geschafft, Übung macht den Meister' : 'Geschafft, du kannst springen', [['Zum Training', 'pri', () => nav('train')], ['Einführung wiederholen', '', () => void startTut()], ['Zum Menü', '', menu]]); }
  function nav(w: string) {
    snd.unlock(); if (w === 'intro') { void startTut(); return; } if (!S.intro && (w === 'comp' || w === 'train')) { UI.dialog('Zuerst die Steuerung lernen?', [['Einführung starten', 'pri', () => void startTut()], ['Direkt springen', '', () => { S.intro = true; writeSave(save); nav(w); }]]); return; } if (S.tilt !== 'off' && !input.tilt.alive) void input.tilt.ask(); input.tilt.mode = S.tilt; if (w === 'comp' || w === 'train') UI.setup(save, w === 'train', menu, () => void begin(w === 'train')); else if (w === 'ath') UI.athletes(save, '', menu, () => { }); else if (w === 'set') UI.settings(save, input.tilt, menu, q => { input.tilt.mode = S.tilt; snd.mute(S.mute); if (q) setTimeout(() => location.reload(), 150); });
    else if (w === 'hill') UI.hills(save, menu, () => void changeHill().then(menu)); else if (w === 'help') UI.help(menu); else if (w === 'install') { installEvt?.prompt(); installEvt = null; menu(); } else if (w === 'drone') { full(); UI.clearUi(); setMode('drone'); msg('Freier Drohnenflug', 2.4); }
  }
  /** Auf die in den Einstellungen gewählte Schanze wechseln. */
  async function changeHill() {
    if (S.hill === built) return; const old = built; UI.clearUi(); $('load').classList.remove('off'); jump = null; stage = 'idle'; swapping = true;
    try { await buildWorld(S.hill); } catch { S.hill = old; await buildWorld(old); msg('Diese Schanze braucht beim ersten Mal Internet', 3); }
    writeSave(save); cams.setTerrain(T); drone.setTerrain(T); placeCoach(); wxKey = ''; await newRound(); swapping = false; $('load').classList.add('off');
  }
  const full = () => { if (!touch) return; const d = document.documentElement; try { void d.requestFullscreen?.().then(() => (screen.orientation as any)?.lock?.('landscape')).catch(() => { }); } catch { /* iPhone kennt kein Vollbild */ } };
  function startDemo() { demo = true; human = false; const c = save.athletes.filter(a => a.cpu), a = structuredClone((c.length ? c : save.athletes)[Math.floor(r() * (c.length || save.athletes.length))]); a.gear = sensibleGear(weather); gate = ref[a.sex]; prepare(a, 1 + Math.floor(r() * 50)); stage = 'bar'; }
  async function begin(train: boolean) {
    full(); UI.clearUi(); demo = false; await changeHill(); seed = (Date.now() ^ Math.random() * 1e9) | 0; r = rng(seed); const f = train ? save.athletes.filter(a => a.id === UI.trainId(save)) : save.athletes.filter(a => S.field.includes(a.id));
    const mix = f.map(a => ({ a, k: r() })).sort((x, y) => x.k - y.k); comp = { entries: mix.map((m, i) => ({ a: m.a, bib: i + 1, pts: [], dist: [] })), order: mix.map((_, i) => i), i: 0, round: 0, rounds: train ? 1 : S.rounds, train }; await newRound(); setMode('play'); nextJumper();
  }
  let coachee: Coach | null = null, shoutT = 0;
  /** Zuruf des Trainers einblenden, leer = ausblenden. */
  function shout(t: string) { shoutT = t ? 1.5 : 0; if (t) $('callT').textContent = t; $('call').classList.toggle('on', !!t); }
  const total = (x: Entry) => Math.round(x.pts.reduce((a, b) => a + b, 0) * 10) / 10, ranking = () => [...comp!.entries].filter(x => x.pts.length).sort((a, b) => total(b) - total(a));
  const entry = () => comp!.entries[comp!.order[comp!.i]];
  function nextJumper() {
    const E = entry(); if (comp!.i > 0 || comp!.round > 0 || comp!.train && E.pts.length) drift(E.a.sex); else gate = ref[E.a.sex]; human = !E.a.cpu; if (!human) E.a.gear = sensibleGear(weather); lead(); prepare(E.a, E.bib);
    if (human) { stage = 'gear'; cls('cpu', true); $('hud').hidden = true; UI.gear(E.a, weather, comp!.train ? `Luke ${gate}` : `Startnummer ${E.bib}, ${comp!.round + 1}. Durchgang, Luke ${gate}`, () => { writeSave(save); dress(E.a, E.bib); }, menu, () => { UI.clearUi(); prepare(E.a, E.bib); onBar(); }); } else { UI.clearUi(); onBar(); }
  }
  function prepare(a: Athlete, b: number) { ath = a; bib = b; dress(a, b); mem = {}; ar = rng((r() * 1e9) | 0); jump = new Jump(a, wind, gate, clock, (r() * 1e9) | 0, a.cpu || demo ? .5 : S.assist); view.begin(jump); coachee = human && !demo && S.coach !== 'off' ? new Coach() : null; shout(''); venue.setGate(gate); greenT = 0; waved = false; wave = 0; waveAt = 1.4 + r() * 2; cpuGo = .5 + r() * .8; replayT = -1; lastRes = null; last = null; endT = 0; cams.reset(); moodT = .25; input.reset(); }
  function onBar() {
    stage = 'bar'; $('hud').hidden = false; cls('cpu', !human); $('hBib').textContent = String(bib); $('hName').textContent = ath.name; $('hInfo').textContent = `${ath.nation}, Luke ${gate}${comp!.train ? '' : `, ${comp!.round + 1}. Durchgang`}`; for (const i of ['spOff', 'spLand', 'spDist', 'att']) show(i, false); $('spLab').textContent = 'Anlauf'; show('bGo', human); show('bSkip', !human); const l = slope.lead; if (l.y) msg(`Für Platz 1: ${num(l.x)} m`, 2.6);
  }
  /** Grüne Linie: Weite, die ungefähr zur Führung reicht. */
  function lead() { const rk = ranking(); if (!comp || comp.train || !rk.length) { slope.lead.set(0, 0); return; } const own = total(entry()), rest = comp.round && rk[0] === entry() ? 0 : total(rk[0]) - own; const need = K + (rest - kPoints() - 53) / meterValue(); slope.lead.set(Math.round(Math.max(K * .3, Math.min(HS + 15, need)) * 2) / 2, need > K * .3 ? 1 : 0); }
  function go() { if (stage !== 'bar' || !jump) return; if (light !== 'green') { snd.beep(220, .2); msg('Ampel ist nicht grün', 1.2); return; } jump.start(); input.tilt.center(); stage = 'run'; show('bGo', false); snd.beep(990, .15); }
  function skip() { if (!jump || human || sleepy() || stage === 'result') return; jump.start(); while (jump.phase !== 'done') jump.step(autopilot(jump, .35 + .6 * (ath.flight + ath.clean) / 200, ar, mem)); clock += jump.t; done(true); }
  function done(fast = false) {
    if (!jump) return; const res = jump.result!; if (!fast) clock += jump.t; if (demo) { startDemo(); return; } const E = entry(), sc = scoreJump(res, ref[ath.sex], (r() * 1e9) | 0); E.pts.push(sc.total); E.dist.push(sc.distance); if (comp!.train) E.pts = [sc.total]; if (human && !res.fall && sc.distance > (save.bests[H.id] ?? 0)) { save.bests[H.id] = sc.distance; writeSave(save); }
    lastRes = { r: res, s: sc }; stage = 'result'; shout(''); const rev = coachee && !fast ? coachee.review(jump, res) : null; for (const i of ['att', 'bSkip']) show(i, false); landing(false); const place = ranking().indexOf(E) + 1; venue.board([ath.name, `${num(sc.distance)} m`, `${num(sc.total)} Punkte`, comp!.train ? '' : `Platz ${place}`]); $('hud').hidden = true; cls('ich', false);
    if (fast) view.frames = []; replayT = replayStart(); const lastOne = comp!.i >= comp!.order.length - 1; UI.result(ath, res, sc, comp!.train ? '' : `Platz ${place}`, comp!.train ? 'Nochmal' : lastOne ? 'Zur Wertung' : 'Weiter', rev, k => { if (k === 'replay') { replayT = replayStart(); cams.reset(); } else advance(); });
    if (comp!.train) { const o = document.querySelector('.res .opts')!, b = document.createElement('button'); b.className = 'btn sm'; b.textContent = 'Menü'; b.onclick = menu; o.append(b); }
  }
  const replayStart = () => { const i = view.frames.findIndex(f => f.phase !== 'inrun'); return i < 0 ? view.frames[0]?.t ?? -1 : Math.max(view.frames[0].t, view.frames[i].t - 2.4); };
  function advance() {
    const c = comp!; if (c.train) { nextJumper(); return; } if (++c.i < c.order.length) { nextJumper(); return; } const rows = () => ranking().map(x => ({ a: x.a, pts: x.pts, dist: x.dist, total: total(x) }));
    c.round++; stage = 'idle'; if (c.round < c.rounds) UI.table('Stand nach dem 1. Durchgang', rows(), '2. Durchgang', () => { c.order = ranking().reverse().map(x => c.entries.indexOf(x)); c.i = 0; void newRound().then(nextJumper); UI.clearUi(); }, c.rounds); else { snd.thump(.4, 130); moodT = 1; UI.table(`${rows()[0].a.name.replace(/[<>&"]/g, '')} gewinnt`, rows(), 'Zum Menü', menu, c.rounds); }
  }
  function pause() { if (mode === 'menu' || paused || stage === 'gear' || stage === 'result' && mode === 'play') return; paused = true; snd.suspend(true); const resume = () => { paused = false; snd.suspend(false); }; UI.dialog(mode === 'drone' ? 'Drohne pausiert' : 'Pause', [['Weiter', 'pri', resume], ...(mode === 'drone' ? [['Wetter wechseln', '', () => { const i = LEVELS.findIndex(l => l.id === weather.id); resume(); void applyWeather(makeWeather(LEVELS[(i + 1) % (LEVELS.length - 1)].id, 'random', r)).then(() => { jury(weather); base = weather; msg(weather.name); }); }] as [string, string, () => void]] : []), ...(mode === 'play' && human ? [[S.coach === 'off' ? 'Trainer-Hinweise an' : 'Trainer-Hinweise aus', '', () => { S.coach = S.coach === 'off' ? 'all' : 'off'; writeSave(save); if (S.coach === 'off') { coachee = null; shout(''); } else if (stage === 'bar') coachee = new Coach(); resume(); }] as [string, string, () => void]] : []), [S.mute ? 'Ton an' : 'Ton aus', '', () => { S.mute = !S.mute; snd.mute(S.mute); writeSave(save); resume(); }], ['Zum Menü', '', () => { resume(); menu(); }]]); }

  // ---- Tasten
  const tap = (id: string, f: () => void) => $(id).addEventListener('pointerdown', ev => { ev.preventDefault(); snd.unlock(); f(); });
  const nextCam = () => setCam(cam === 'ich' ? 'aussen' : cam === 'aussen' ? 'tv' : 'ich'), land = (k: 1 | 2) => { if (jump?.phase === 'flight') { input.land = k; } };
  tap('bGo', go); tap('bTut', () => { if (tut?.step.hold) tut.next(); }); tap('bCam', nextCam); tap('bPause', pause); tap('bSkip', skip); let turbo = false; tap('bTurbo', () => { turbo = !turbo; $('bTurbo').classList.toggle('on', turbo); });
  for (const [id, f] of [['bGo', go], ['bCam', nextCam], ['bPause', pause], ['bSkip', skip]] as const) $(id).addEventListener('keydown', ev => { if (ev.key === 'Enter') f(); });
  input.onKey = k => { if (mode === 'menu') return; if (k === 'KeyP' || k === 'Escape') pause(); if (paused || mode !== 'play') return; if (k === 'KeyC') nextCam(); if (!human) { if (k === 'Space' && stage !== 'result') skip(); return; } if (k === 'Space') { snd.unlock(); if (stage === 'bar') go(); else if (jump?.phase === 'inrun') input.jump(); else land(1); } if (k === 'KeyX') land(2); };
  { let id = -1, x = 0, y = 0; const c = $('gl'); c.addEventListener('pointerdown', ev => { snd.unlock(); id = ev.pointerId; x = ev.clientX; y = ev.clientY; }); addEventListener('pointermove', ev => { if (ev.pointerId !== id || mode !== 'drone') return; input.look.x += ev.clientX - x; input.look.y += ev.clientY - y; x = ev.clientX; y = ev.clientY; }); addEventListener('pointerup', ev => { if (ev.pointerId === id) id = -1; }); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (mode === 'menu') snd.suspend(true); else pause(); } else if (!paused) snd.suspend(false); });
  addEventListener('contextmenu', ev => ev.preventDefault());

  // ---- Anzeigen
  const att = ($('attC') as unknown as HTMLCanvasElement).getContext('2d')!; let shownL = '';
  function drawAtt(j: Jump) {
    const c = att, d = j.dev; c.clearRect(0, 0, 260, 200); const cx = 112, cy = 100, R = 92, q = (v: number) => Math.max(-1, Math.min(1, v / 2.6)); c.fillStyle = 'rgba(15,28,40,.62)'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill(); c.fillStyle = 'rgba(18,161,80,.85)'; c.beginPath(); c.ellipse(cx, cy, R / 2.6, R / 2.6, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - R, cy); c.lineTo(cx + R, cy); c.moveTo(cx, cy - R); c.lineTo(cx, cy + R); c.stroke();
    // Punkt = Körper: oben = zu weit vorn, seitlich = Neigung
    c.save(); c.translate(cx + q(d.roll) * R * .92, cy - q(d.lean) * R * .92); c.rotate(j.roll * Math.PI / 180); c.fillStyle = '#fff'; c.strokeStyle = '#0f1c28'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 13, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-26, 0); c.lineTo(-13, 0); c.moveTo(13, 0); c.lineTo(26, 0); c.strokeStyle = '#fff'; c.lineWidth = 5; c.stroke(); c.restore();
    c.fillStyle = 'rgba(15,28,40,.62)'; c.fillRect(222, 8, 26, 184); c.fillStyle = 'rgba(18,161,80,.85)'; c.fillRect(222, cy - 35, 26, 70); c.fillStyle = '#ffd400'; c.fillRect(217, cy - q(d.feet) * 86 - 5, 36, 10);
    const m = Math.max(Math.abs(d.lean), Math.abs(d.feet), Math.abs(d.roll)), a = $('att'); a.classList.toggle('warn', m > 1 && m <= 2); a.classList.toggle('bad', m > 2); const w = Math.abs(d.roll) === m ? (d.roll > 0 ? 'Nach links lehnen' : 'Nach rechts lehnen') : Math.abs(d.lean) === m ? (d.lean > 0 ? 'Weiter zurück' : 'Weiter nach vorn') : d.feet > 0 ? 'Skispitzen tiefer' : 'Skispitzen höher'; const t = m <= 1 ? 'Fluglage passt' : w; if ($('attT').textContent !== t) $('attT').textContent = t;
  }
  let hudT = 0, hinted = false, landOn = false, brakeOn = false;
  /** Landehinweis: beide Touchpoints zeigen, dass jetzt Runterziehen landet. */
  function landing(on: boolean, hot = false) { if (!on && !landOn) return; input.landHint(on, hot); if (on !== landOn) { $('padRT').textContent = on ? 'Runter: Telemark' : 'Körper'; $('padLT').textContent = on ? 'Beide: beidbeinig' : PADS[jump?.phase === 'flight' ? 'flight' : 'outrun'][0]; } landOn = on; }
  /** Bremshinweis hinter der Sturzlinie. */
  function braking(on: boolean) { if (on === brakeOn) return; brakeOn = on; $('padR').classList.toggle('land', on); $('padRT').textContent = on ? 'Runter: bremsen' : 'Körper'; }
  /** Absprung-Ring im rechten Touchpoint: zieht sich zusammen, bis er auf dem Rand liegt. */
  function hint(t: number | null, did = false) { if (t === null && !hinted) return; hinted = input.jumpHint(t, did); $('padRT').textContent = hinted && !did ? 'Hochschieben!' : 'Körper'; if (t !== null) $('jr').style.transform = `scale(${1 + Math.max(0, Math.min(1.2, t * .8))})`; }
  function hud(dt: number, j: Jump | null) {
    if (msgT > 0 && (msgT -= dt) <= 0) $('msg').classList.remove('on'); if ((hudT += dt) < .05) return; hudT = 0; const t = j ? j.t0 + j.t : clock, inAir = j && (j.phase === 'flight' || j.phase === 'inrun'), w = inAir ? j!.windNow : wind.mean(t), al = w.along, m = wind.mean(t);
    $('wDir').textContent = Math.abs(al) < .15 ? 'Windstill' : al > 0 ? 'Aufwind' : 'Rückenwind'; $('wVal').textContent = num(Math.abs(al)); $('wCross').textContent = Math.abs(w.cross) < .3 ? 'kein Seitenwind' : `${num(Math.abs(w.cross))} m/s von ${w.cross > 0 ? 'links' : 'rechts'}`; const A = $('arrow'); A.style.transform = `rotate(${al >= 0 ? 208 : 28}deg) scale(${.45 + Math.min(.6, Math.abs(al) * .3)})`; A.setAttribute('class', al >= 0 ? 'head' : 'tail');
    const [lo, hi] = corridor(weather), P = (v: number) => Math.max(0, Math.min(100, 50 + (v - weather.mean) / ((hi - lo) * 1.1) * 100)); $('corrOk').style.left = P(lo) + '%'; $('corrOk').style.width = P(hi) - P(lo) + '%'; $('corrNow').style.left = P(m.along) + '%'; $('wMeta').textContent = `${weather.name}, Luft ${num(weather.airTemp, 0)} °C, Schnee ${num(weather.snowTemp, 0)} °C`;
    const L = stage === 'run' ? 'green' : light; if (L !== shownL) { shownL = L; document.querySelectorAll<HTMLElement>('.lamps i').forEach(i => i.classList.toggle('on', i.dataset.l === L)); } if (mode !== 'play' || !j) return;
    const ct = stage === 'run' ? 'Sprung läuft' : light === 'red' ? 'Wind außerhalb des Korridors' : light === 'yellow' ? 'Gleich frei' : waved ? 'Trainer winkt, Sprung frei' : 'Korridor passt, auf den Trainer achten'; if ($('corrText').textContent !== ct) $('corrText').textContent = ct; const b = $('bGo') as HTMLButtonElement; b.disabled = light !== 'green'; b.textContent = tut ? 'Los' : light === 'green' ? `Los (${Math.max(0, Math.ceil(20 - greenT))})` : 'Warten';
    padLabels(j.phase === 'flight' ? 'flight' : j.phase === 'outrun' || j.phase === 'done' ? 'outrun' : 'inrun'); $('spNow').textContent = num(j.speedKmh, j.phase === 'inrun' ? 1 : 0); if (j.phase !== 'inrun' && j.phase !== 'gate') $('spLab').textContent = 'Tempo';
    if (j.phase === 'flight') { drawAtt(j); if (!tut) show('att', human && !j.landing); show('spDist', true); $('diLab').textContent = 'Weite'; $('spDist').querySelector('b')!.textContent = num(j.dist, 0); landing(human && !j.landing && !j.fallen && j.phaseT > 1.2 && j.timeToGround < LAND_LEAD + .85, j.timeToGround < LAND_LEAD + .2 && j.timeToGround > .45); }
  }

  // ---- Ereignisse der Simulation
  function events(j: Jump) {
    for (const ev of j.events.splice(0)) {
      if (ev === 'takeoff') { hint(null); show('spOff', true); $('spOff').querySelector('b')!.textContent = num(j.takeoffV * 3.6); snd.thump(.35, 150); if (human) { const t = j.timing; msg(t === null ? 'Absprung verpasst' : Math.abs(t) < .05 ? 'Perfekter Absprung' : t > 0 ? 'Etwas zu früh' : 'Etwas zu spät', 1.3); } moodT = .55; }
      if (ev === 'touch' || ev === 'crash') { landing(false); if (!j.fallen || j.fallT < .1) { snd.thump(ev === 'crash' ? .9 : .6, 70); cams.shake = ev === 'crash' ? 2.2 : 1; } if (j.phase === 'outrun' && j.phaseT < .1) { show('spLand', true); $('spLand').querySelector('b')!.textContent = num(j.landV * 3.6); $('spDist').querySelector('b')!.textContent = num(Math.round(j.landW * 2) / 2); show('att', false); if (ev === 'touch') msg(`${num(Math.round(j.landW * 2) / 2)} m`, 2.4); view.mood = j.landW > K - 5 && ev === 'touch' ? 'cheer' : j.landW < K * .75 || ev === 'crash' ? 'sad' : ''; moodT = ev === 'crash' ? .15 : Math.min(1, .45 + (j.landW / K - .7) / .65); } if (ev === 'crash') msg(j.d > FALL_LINE && !j.fallen ? 'Sturz nach der Sturzlinie, zählt nicht' : 'Sturz', 2); }
    }
  }

  /** Ruhiges Panorama hinter dem Menü: Blick vom Auslauf auf die Schanze, die Schanze steht rechts vom Menü. */
  function menuCam() {
    const c = e.camera, a = Math.sin(time * .05), W = innerWidth, H = innerHeight; c.position.set(58 + a * 16, groundY(mapS(330)) + 20 + a * 5, -mapS(352)); c.up.set(0, 1, 0); c.lookAt(0, groundY(mapS(190)) + 26, -mapS(120)); c.fov = 46; c.updateProjectionMatrix(); const side = W > 700 ? Math.min(210, W * .22) : 0; if (side) c.setViewOffset(W, H, -side, 0, W, H); fig.headVisible(true);
  }

  /** Beim Üben zeigt die Kamera den Springer so, dass man die Bewegung sieht. */
  function tutCam(dt: number) {
    const v = tut?.step.hold ? tut.step.view : '', k = 1 - Math.exp(-dt * 3.2), c = e.camera, f = last!; if (v) { tmp.set(...(v === 'side' ? [4.6, .7, -.9] : [.5, 2.5, 4.6]) as [number, number, number]); side.lerp(tmp, sideW < .02 ? 1 : k); }
    sideW += ((v ? 1 : 0) - sideW) * k; if (sideW < .01) return; tmp.set(f.x, f.y + .5, f.z); const q = c.quaternion.clone(); c.position.lerp(tmp.clone().add(side), sideW); c.lookAt(tmp.x, tmp.y + .4, tmp.z - .3); c.quaternion.slerpQuaternions(q, c.quaternion.clone(), sideW); fig.headVisible(true);
  }

  // ---- Hauptschleife
  let prev = performance.now(), slow = 0, time = 0; const inset = new THREE.PerspectiveCamera(30, 1.5, .1, 9000), tmp = new THREE.Vector3(); let dropT = 0;
  function tick(now: number) {
    const raw = (now - prev) / 1000; prev = now; const dt = Math.min(.05, raw); requestAnimationFrame(tick); if (paused || swapping || document.hidden) return; time += dt;
    // Auflösung an die Leistung anpassen
    slow += (raw > .028 ? 1 : raw < .0185 ? -.35 : 0); slow = Math.max(-40, slow); if (slow > 45) { if (e.scale > .72) { e.scale = Math.max(.7, e.scale - .1); e.resize(); } else e.ao = false; slow = 0; } else if (slow <= -40 && e.scale < 1) { e.scale = Math.min(1, e.scale + .05); e.resize(); slow = 0; }
    const j = jump, auto = !human || demo; if (j && stage === 'bar') {
      light = tut ? 'green' : trafficLight(wind, j.t0 + j.t); if (light === 'green') { greenT += dt; if (!waved && greenT > waveAt) { waved = true; snd.beep(1300, .08, .06); if (human && !demo && !tut) msg('Trainer winkt ab', 1.4); } if (greenT > 20 && human && !demo && !tut) { greenT = 0; waved = false; msg('Zeit abgelaufen, neuer Versuch', 2); } } else if (greenT > 0 && !waved || light === 'red') { greenT = 0; waved = false; }
      if (auto && waved && greenT > waveAt + cpuGo && light === 'green') { jump!.start(); stage = 'run'; snd.beep(990, .1, .08); }
    }
    wave += ((waved || stage === 'run' ? 1 : 0) - wave) * (1 - Math.exp(-dt * 11)); venue.setLight(stage === 'run' ? 'green' : light);
    if (j && (stage === 'bar' || stage === 'run' || stage === 'gear')) {
      budget += dt * (tut ? tut.speed(j) : 1); const c = auto ? null : input.controls(dt); while (budget >= DT) { budget -= DT; j.step(auto ? autopilot(j, .35 + .6 * (ath.flight + ath.clean) / 200, ar, mem) : c!); if (c) { coachee?.watch(j, c); tut?.after(j, c); c.jump = false; } }
      last = view.sync(j, dt); events(j); if (shoutT > 0 && (shoutT -= dt) <= 0) shout(''); if (coachee && S.coach === 'all' && stage === 'run') { const t = coachee.call(j, dt); if (t) shout(t); } if (j.phase === 'flight') moodT = Math.max(moodT, .5 + Math.min(.5, j.dist / K / 1.5));
      if (human && j.phase === 'inrun') { const t = j.timeToLip - PRESS_LEAD; hint(t < 1.7 ? t : null, j.pressD !== null); }
      braking(human && j.phase === 'outrun' && j.d > FALL_LINE && !j.fallen && !j.lateFall && j.v > 2);
      if (tut) { drawTut(); if (tut.done && (endT += dt) > .8) finishTut(); } else if (j.phase === 'done' && (endT += dt) > (demo ? 2.5 : 1.1)) done();
    } else if (stage === 'result' && replayT >= 0) {
      const f = view.frameAt(replayT); if (f) { const slowmo = f.phase === 'inrun' && f.s > -14 || f.phase === 'flight' && f.s < 12 ? .3 : f.phase === 'flight' && f.h < 1.6 && f.ps > 1.5 || f.phase === 'outrun' && f.ps < .5 ? .28 : 1; const end = view.frames.at(-1)!.t; if (replayT < end) replayT += dt * slowmo; view.show(f, dt * slowmo); last = f; }
    }
    // Kamera
    if (last) { fig.root.updateMatrixWorld(); if (mode === 'drone') { if (e.camera.view?.enabled) e.camera.clearViewOffset(); drone.update(input.axes(dt), input.look, dt, turbo || input.keys.has('ShiftLeft')); fig.headVisible(true); } else if (mode === 'menu') menuCam(); else { const m: CamMode = tut ? 'aussen' : demo || stage === 'result' ? 'tv' : stage === 'gear' ? 'aussen' : cam; cams.update(m, last, fig, dt, time, weather.gust); const rs = stage === 'result' ? Math.min(.24, (document.querySelector<HTMLElement>('.res')?.offsetHeight ?? 0) / innerHeight / 2) : m === 'tv' && human && last.phase === 'flight' ? .11 : 0; if (rs) e.camera.setViewOffset(innerWidth, innerHeight, 0, rs * innerHeight, innerWidth, innerHeight); else if (e.camera.view?.enabled) e.camera.clearViewOffset(); cls('ich', m === 'ich' && mode === 'play'); if (tut || sideW > .01) tutCam(dt); } e.focus(tmp.set(last.x, last.y + .6, last.z), last.phase === 'flight' && last.h > 3 ? 7 : 4); }
    // Trainer
    coach.apply({ ...POSES.coach, torso: 88 + Math.sin(time * 1.4) * 1.5 }); coach.raiseRight(wave); venue.waveFlag(wave, coach.hand(tmp));
    mood += (moodT - mood) * (1 - Math.exp(-dt * 2)); crowd.mood.value = mood; fx.update(dt); e.cloudDim = 1; e.speed = cam === 'ich' && mode === 'play' && stage === 'run' && last ? Math.max(0, Math.min(1, last.speed / 90 - .3)) : mode === 'drone' ? Math.min(.6, drone.speedKmh / 260) : 0; hud(dt, j);
    const cy = e.camera.position, near = Math.max(.12, Math.min(1, 1.25 - Math.hypot(cy.x, cy.y - groundY(mapS(250)), cy.z + mapS(250)) / 330)); snd.update(mode === 'drone' ? drone.speedKmh / 5 : (last?.speed ?? 0) / 3.6 * (demo ? .3 : 1), last && (last.phase === 'inrun' || last.phase === 'outrun') && !demo ? 1 : 0, mood, near * (mode === 'menu' ? .4 : 1), weather.gust, weather.rain);
    if (cam === 'ich' && mode === 'play' && weather.rain + weather.snow > .5 && stage !== 'result' && (dropT -= dt) < 0) { dropT = .22 + Math.random() * .4; const d = document.createElement('i'), s = 4 + Math.random() * 16; d.style.cssText = `left:${Math.random() * 100}%;top:${Math.random() * 100}%;width:${s}px;height:${s * 1.15}px;--d:${1 + Math.random() * 1.6}s`; d.onanimationend = () => d.remove(); $('lens').append(d); }
    e.render(dt);
    // Trainerbild, solange der Springer auf dem Balken sitzt
    const coachOn = mode === 'play' && stage === 'bar' && !tut; show('coachTag', coachOn); if (coachOn) { const W = innerWidth, H = innerHeight, port = W < 641, w = Math.round(port ? 132 : Math.min(Math.max(W * .17, 142), 280)), h = Math.round(w / 1.5), x = 12, y = port ? 260 : 122; inset.position.copy(venue.coachPos).add(tmp.set(1.6, 1.9, 5.2)); inset.lookAt(venue.coachPos.x - .1, venue.coachPos.y + 1.35, venue.coachPos.z); inset.updateMatrixWorld(); e.inset(inset, x, H - y - h, w, h); const t = $('coachTag'); t.style.left = x + 'px'; t.style.top = y + 'px'; }
  }
  await newRound(); progress(1, 'Fertig'); menu(); if (import.meta.env.DEV || location.hash === '#test') (window as any).game = { hill: Hill, changeHill, menu, get world() { return { T, slope, crowd, venue }; }, get jump() { return jump; }, get stage() { return stage; }, get tut() { return tut; }, get coach() { return coachee; }, get mode() { return mode; }, get mood() { return mood; }, e, input, setCam, drone, save, applyWeather, makeWeather, rng, go, get last() { return lastRes; }, get light() { return light; }, get comp() { return comp; } };
  requestAnimationFrame(t => { prev = t; tick(t); $('load').classList.add('off'); });
  if ('serviceWorker' in navigator && import.meta.env.PROD && /^https?:/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => { });
}
boot().catch(err => { console.error(err); $('loadText').textContent = 'Das Spiel konnte nicht starten. Dein Browser braucht WebGL 2. ' + (err?.message ?? ''); });
