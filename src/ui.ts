import { BOOTS, SKIS, SUITS, WAXES, type Item } from './gear';
import { NATIONS, writeSave, type Save } from './store';
import type { Tilt, TiltMode } from './tilt';
import type { Athlete, Gear, Weather } from './types';
import type { JumpResult } from './physics';
import type { CoachMode, Review } from './coach';
import type { Score } from './scoring';
import { H, HILLS, HS, K } from './hill';
import { LEVELS, WINDS } from './wind';

export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const num = (x: number, d = 1) => x.toFixed(d).replace('.', ',').replace(/^-/, '−');
const ui = () => $('ui');
const color = (c: string) => /^#[0-9a-f]{3,8}$/i.test(c) ? c : '#888';

export interface Row { a: Athlete; pts: number[]; dist: number[]; total: number }

export const clearUi = () => { ui().innerHTML = ''; };
const on = (sel: string, f: (el: HTMLElement, e: Event) => void, ev = 'click') => ui().querySelectorAll<HTMLElement>(sel).forEach(el => el.addEventListener(ev, e => f(el, e)));

export function home(best: number, go: (w: string) => void, install: boolean) {
  ui().innerHTML = `<div class="home"><h1>${H.place}</h1><p>${H.name}, HS ${HS}${best ? `. Deine Bestweite: ${num(best)} m` : ''}</p><nav class="nav">
    <button class="pri" data-g="comp">Wettkampf <small>gegen Freunde und Computer</small></button><button data-g="hill">Schanze <small>${HILLS.length} zur Auswahl</small></button><button data-g="train">Training <small>einfach springen</small></button><button data-g="intro">Einführung <small>Steuerung lernen</small></button><button data-g="drone">Drohnenflug <small>frei fliegen</small></button><button data-g="ath">Team <small>Namen und Stärken</small></button><button data-g="set">Einstellungen</button><button data-g="help">Regeln und Hilfe</button>${install ? '<button data-g="install">Als App installieren</button>' : ''}</nav><span class="foot">Gelände: AWS Terrain Tiles, ESA WorldCover, © OpenStreetMap-Mitwirkende</span></div>`;
  on('[data-g]', el => go(el.dataset.g!));
}
const optList = (k: string, l: { id: string; name: string; text: string }[], cur: string, two = false) => `<div class="opts ${two ? 'two' : ''}">${l.map(o => `<button class="opt" data-k="${k}" data-v="${o.id}" aria-pressed="${o.id === cur}"><b>${o.name}</b><small>${o.text}</small></button>`).join('')}</div>`;

/** Schanzenwahl mit den Eckdaten. */
export function hills(s: Save, back: () => void, pick: () => void) {
  ui().innerHTML = `<div class="sheet"><header><h2>Schanze wählen</h2></header><div class="body"><div class="hills">${HILLS.map(h => `<button class="opt hill" data-h="${h.id}" aria-pressed="${h.id === s.settings.hill}"><small>${h.fly ? 'Skiflugschanze' : 'Großschanze'}, ${h.nation}</small><b>${h.place}</b><span>${h.name}</span><em>HS ${h.HS} · K ${h.K}</em><small>Rekord ${num(h.record[0])} m, ${esc(h.record[1])}${h.recordW ? `<br>Frauen ${num(h.recordW[0])} m, ${esc(h.recordW[1])}` : ''}${s.bests[h.id] ? `<br>Deine Bestweite ${num(s.bests[h.id])} m` : ''}</small></button>`).join('')}</div></div><footer><p>Neue Schanzen werden beim ersten Mal geladen und bleiben danach offline verfügbar.</p><button class="btn" data-b>Zurück</button></footer></div>`;
  on('[data-b]', back); on('[data-h]', el => { s.settings.hill = el.dataset.h!; pick(); });
}
export function setup(s: Save, train: boolean, back: () => void, start: () => void) {
  const S = s.settings, draw = () => {
    const top = ui().querySelector('.body')?.scrollTop ?? 0;
    ui().innerHTML = `<div class="sheet"><header><h2>${train ? 'Training' : 'Wettkampf'}</h2></header><div class="body"><div class="cols">
      <section class="wide"><h3>Schanze</h3><div class="chips">${HILLS.map(h => `<button class="opt" data-k="hill" data-v="${h.id}" aria-pressed="${h.id === S.hill}"><b>${h.place}</b><small>${h.fly ? 'Skiflug' : 'Großschanze'} HS ${h.HS}</small></button>`).join('')}</div></section><section><h3>Wetter</h3>${optList('weather', LEVELS, S.weather, true)}</section><section><h3>Wind</h3>${optList('wind', WINDS, S.wind)}${train ? '' : `<h3 style="margin-top:14px">Durchgänge</h3>${optList('rounds', [{ id: '1', name: 'Einer', text: 'Kurz' }, { id: '2', name: 'Zwei', text: 'Wie im Weltcup' }], String(S.rounds), true)}`}</section>
      <section><h3>${train ? 'Wer springt?' : 'Teilnehmer'}</h3>${train ? '' : '<div class="quick"><button class="btn sm" data-q="w">Damen</button><button class="btn sm" data-q="m">Herren</button><button class="btn sm" data-q="x">Gemischt</button></div>'}${s.athletes.map(a => `<label class="row ${S.field.includes(a.id) ? '' : 'off'}"><i class="sw" style="background:${color(a.suitColor)}"></i><b>${esc(a.name)}</b><small>${a.sex === 'w' ? 'Damen' : 'Herren'}, ${esc(a.nation)}, ${a.cpu ? 'Computer' : 'Mensch'}</small><input type="${train ? 'radio' : 'checkbox'}" name="f" value="${esc(a.id)}" ${(train ? trainId(s) === a.id : S.field.includes(a.id)) ? 'checked' : ''}></label>`).join('')}</section></div></div>
      <footer><p>${train ? '' : `${s.athletes.filter(a => S.field.includes(a.id)).length} am Start`}</p><button class="btn" data-b>Zurück</button><button class="btn pri" data-s>${train ? 'Zum Material' : 'Wettkampf starten'}</button></footer></div>`;
    ui().querySelector('.body')!.scrollTop = top;
    on('.opt', el => { const k = el.dataset.k as 'weather'; if ((k as string) === 'rounds') S.rounds = +el.dataset.v!; else (S as any)[k] = el.dataset.v; writeSave(s); draw(); });
    on('input[name=f]', el => { const i = el as HTMLInputElement; if (train) sessionTrain = i.value; else S.field = i.checked ? [...S.field, i.value] : S.field.filter(x => x !== i.value); writeSave(s); draw(); }, 'change');
    on('[data-q]', el => { const q = el.dataset.q!, cpu = s.athletes.filter(a => a.cpu), me = s.athletes.filter(a => !a.cpu && S.field.includes(a.id) && (q === 'x' || a.sex === q)), w = cpu.filter(a => a.sex === 'w'), m = cpu.filter(a => a.sex === 'm'); const own = me.length ? me : s.athletes.filter(a => !a.cpu && (q === 'x' || a.sex === q)).slice(0, 1); S.field = [...own, ...(q === 'w' ? w : q === 'm' ? m : [...w.slice(0, 4), ...m.slice(0, 4)])].map(a => a.id); writeSave(s); draw(); });
    on('[data-b]', back); on('[data-s]', () => { if (train || s.athletes.some(a => S.field.includes(a.id))) start(); });
  }; draw();
}
let sessionTrain = ''; export const trainId = (s: Save) => s.athletes.some(a => a.id === sessionTrain) ? sessionTrain : (s.athletes.find(a => !a.cpu) ?? s.athletes[0]).id;

const SL: [keyof Athlete, string, string, string][] = [['power', 'Absprungkraft', 'schwach', 'stark'], ['inrun', 'Anfahrt', 'unruhig', 'sicher'], ['flight', 'Fluggefühl', 'wenig', 'viel'], ['landing', 'Landung', 'wacklig', 'sicher'], ['crouch', 'Anfahrtshocke', 'tief', 'hoch'], ['aggression', 'Absprungstil', 'zurückhaltend', 'aggressiv'], ['vstyle', 'Skihaltung', 'H-Stil', 'V-Stil'], ['side', 'Zieht nach', 'links', 'rechts'], ['clean', 'Ablauf', 'wild, wackelnd', 'gerade, perfekt']];
export function athletes(s: Save, cur: string, back: () => void, preview: (a: Athlete) => void) {
  let id = cur || s.athletes[0].id;
  const draw = () => {
    const a = s.athletes.find(x => x.id === id) ?? s.athletes[0]; id = a.id; preview(a);
    ui().innerHTML = `<div class="sheet"><header><h2>Springerinnen und Springer</h2><button class="btn sm" data-new>Neu anlegen</button>${s.athletes.length > 1 ? '<button class="btn sm" data-del>Löschen</button>' : ''}</header><div class="body"><div class="ed"><div class="list">${s.athletes.map(x => `<button data-i="${esc(x.id)}" aria-pressed="${x.id === id}"><i style="background:${color(x.suitColor)}"></i>${esc(x.name)}</button>`).join('')}</div>
      <div class="form"><label>Name<input type="text" id="fName" maxlength="24" value="${esc(a.name)}"></label><label>Startet bei<select id="fSex"><option value="m" ${a.sex === 'm' ? 'selected' : ''}>Herren</option><option value="w" ${a.sex === 'w' ? 'selected' : ''}>Damen</option></select></label><label>Nation<select id="fNat">${NATIONS.map(n => `<option ${n === a.nation ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Wer steuert?<select id="fCpu"><option value="0" ${a.cpu ? '' : 'selected'}>Mensch</option><option value="1" ${a.cpu ? 'selected' : ''}>Computer</option></select></label>
      <div class="colr"><label>Anzug<input type="color" id="cSuit" value="${color(a.suitColor)}"></label><label>Helm<input type="color" id="cHelm" value="${color(a.helmetColor)}"></label><label>Ski<input type="color" id="cSki" value="${color(a.skiColor)}"></label></div>
      ${SL.map(([k, n, l, r]) => `<label class="rng">${n}<output>${a[k]}</output><input type="range" min="0" max="100" step="1" data-r="${k}" value="${a[k]}"><span><em>${l}</em><em>${r}</em></span></label>`).join('')}</div></div></div><footer><p>Änderungen werden sofort gespeichert.</p><button class="btn pri" data-b>Fertig</button></footer></div>`;
    const save = () => { writeSave(s); preview(a); };
    on('[data-i]', el => { id = el.dataset.i!; draw(); }); on('[data-b]', back);
    on('[data-new]', () => { const n: Athlete = { ...structuredClone(a), id: 'x' + Date.now().toString(36), name: `${a.sex === 'w' ? 'Springerin' : 'Springer'} ${s.athletes.length + 1}`, cpu: false }; for (const k of ['power', 'inrun', 'flight', 'landing', 'clean'] as const) n[k] = 75; n.crouch = 40; n.aggression = n.side = 50; n.vstyle = 60; s.athletes.push(n); s.settings.field.push(n.id); id = n.id; writeSave(s); draw(); });
    on('[data-del]', (el) => { if (el.dataset.sure) { s.athletes = s.athletes.filter(x => x.id !== id); s.settings.field = s.settings.field.filter(x => x !== id); id = s.athletes[0].id; writeSave(s); draw(); } else { el.dataset.sure = '1'; el.textContent = 'Wirklich löschen?'; } });
    $('fName').addEventListener('input', e => { a.name = (e.target as HTMLInputElement).value.trim() || 'Springer'; const b = ui().querySelector<HTMLElement>('.list [aria-pressed=true]')!; b.lastChild!.textContent = a.name; save(); });
    $('fSex').addEventListener('change', e => { a.sex = (e.target as HTMLSelectElement).value as 'm' | 'w'; save(); }); $('fNat').addEventListener('change', e => { a.nation = (e.target as HTMLSelectElement).value; save(); }); $('fCpu').addEventListener('change', e => { a.cpu = (e.target as HTMLSelectElement).value === '1'; save(); });
    ([['cSuit', 'suitColor'], ['cHelm', 'helmetColor'], ['cSki', 'skiColor']] as const).forEach(([i, k]) => $(i).addEventListener('input', e => { a[k] = (e.target as HTMLInputElement).value; save(); }));
    on('[data-r]', el => { const i = el as HTMLInputElement; (a as any)[i.dataset.r!] = +i.value; i.parentElement!.querySelector('output')!.textContent = i.value; save(); }, 'input');
  }; draw();
}

const stats = (i: Item) => `<div class="stats">${i.stats.map(([n, v]) => `<div>${n}<i style="--v:${v * 20}%"></i></div>`).join('')}</div>`;
export const windText = (m: number) => Math.abs(m) < .25 ? 'kaum Wind' : `${m > 0 ? 'Aufwind' : 'Rückenwind'} um ${num(Math.abs(m))} m/s`;
let gearTab: keyof Gear = 'suit';
export function gear(a: Athlete, w: Weather, info: string, changed: () => void, back: () => void, go: () => void) {
  const C: [keyof Gear, string, Item[]][] = [['suit', 'Anzug', SUITS], ['boots', 'Schuhe', BOOTS], ['skis', 'Ski', SKIS], ['wax', 'Wachs', WAXES]];
  const draw = () => {
    const c = C.find(x => x[0] === gearTab)!;
    ui().innerHTML = `<div class="sheet"><header><h2>${esc(a.name)}: Material</h2><small>${esc(info)}</small></header><div class="body"><div class="wxs"><span><small>Wetter</small>${w.name}</span><span><small>Luft</small>${num(w.airTemp, 0)} °C</span><span><small>Schnee</small>${num(w.snowTemp, 0)} °C</span><span><small>Wind</small>${windText(w.mean)}${w.gust > 1 ? ', sehr böig' : ''}</span></div>
      <div class="gear"><div class="cat">${C.map(([k, n, l]) => `<button class="opt" data-c="${k}" aria-pressed="${k === gearTab}"><small>${n}</small><b>${l.find(i => i.id === a.gear[k])?.name ?? l[0].name}</b></button>`).join('')}</div><div class="opts two" style="align-content:start">${c[2].map(i => `<button class="opt" data-o="${i.id}" aria-pressed="${i.id === a.gear[gearTab]}"><b>${i.name}</b><small>${i.text}</small>${stats(i)}</button>`).join('')}</div></div></div>
      <footer><button class="btn" data-b>Abbrechen</button><button class="btn pri" data-s>Auf den Balken</button></footer></div>`;
    on('[data-c]', el => { gearTab = el.dataset.c as keyof Gear; draw(); }); on('[data-o]', el => { a.gear[gearTab] = el.dataset.o!; changed(); draw(); }); on('[data-b]', back); on('[data-s]', go);
  }; draw();
}

export function result(a: Athlete, r: JumpResult, s: Score, rank: string, next: string, rev: Review | null, cb: (k: 'next' | 'replay') => void) {
  const f = (x: number) => (x > 0 ? '+' : '') + num(x);
  ui().innerHTML = `<div class="res"><div class="big"><small>${esc(a.name)}, ${esc(a.nation)}</small><b>${num(s.distance)} m</b><small><strong>${num(s.total)} Punkte</strong>${rank ? ` · ${rank}` : ''}</small></div>
    <div><div class="judges">${s.judges.map(j => `<div class="${j.dropped ? 'x' : ''}" title="Flug −${j.flight}, Landung −${j.landing}, Ausfahrt −${j.outrun}"><small>${j.nation}</small><b>${num(j.total)}</b></div>`).join('')}</div>
    <div class="sum"><span>Weite <b>${num(s.distPts)}</b></span><span>Stil <b>${num(s.style)}</b></span><span>Wind <b>${f(s.windPts)}</b></span><span>Luke ${r.gate} <b>${f(s.gatePts)}</b></span><span>Absprung <b>${num(r.takeoffKmh)}</b> km/h</span><span>Landung <b>${num(r.landingKmh)}</b> km/h</span></div>${rev ? `<div class="trainer"><h3>Trainer${rev.possible > s.distance + 1.5 ? `: etwa ${num(rev.possible, 0)} m waren drin` : rev.tips.some(t => !t.good) ? '' : ': viel mehr war nicht drin'}</h3><ul>${rev.tips.map(t => `<li class="${t.good ? 'good' : ''}"><b>${t.phase}</b> ${esc(t.text)}${t.m ? ` <em>kostet etwa ${t.m} m</em>` : ''}</li>`).join('') || '<li class="good">Starker Sprung, genau so weiter.</li>'}</ul></div>` : `<p class="notes">${s.notes.map(esc).join('. ')}.</p>`}</div>
    <div class="opts"><button class="btn pri" data-n>${next}</button><button class="btn sm" data-r>Wiederholung</button></div></div>`;
  on('[data-n]', () => cb('next')); on('[data-r]', () => cb('replay'));
}
export function table(title: string, rows: Row[], next: string, cb: () => void, rounds: number) {
  ui().innerHTML = `<div class="sheet"><header><h2>${title}</h2></header><div class="body"><table><thead><tr><th>Platz</th><th>Name</th>${[...Array(rounds)].map((_, i) => `<th>${i + 1}. Weite</th>`).join('')}<th>Punkte</th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r.a.cpu ? '' : 'me'} p${i + 1}"><td>${i + 1}</td><td>${esc(r.a.name)} <small>${esc(r.a.nation)}</small></td>${[...Array(rounds)].map((_, k) => `<td>${r.dist[k] ? num(r.dist[k]) + ' m' : ''}</td>`).join('')}<td>${num(r.total)}</td></tr>`).join('')}</tbody></table></div><footer><button class="btn pri" data-n>${next}</button></footer></div>`;
  on('[data-n]', cb);
}
let tiltMsg = '';
export function settings(s: Save, tilt: Tilt, back: () => void, changed: (q: boolean) => void) {
  const S = s.settings, draw = () => {
    ui().innerHTML = `<div class="sheet"><header><h2>Einstellungen</h2></header><div class="body"><div class="cols">
    <section><h3>Hilfe beim Fliegen</h3>${optList('assist', [{ id: '1', name: 'Viel', text: 'Der Springer balanciert fast allein' }, { id: '0.6', name: 'Mittel', text: 'Du korrigierst mit' }, { id: '0.2', name: 'Wenig', text: 'Alles hängt an dir' }], String(S.assist))}</section>
    <section><h3>Trainer-Hinweise</h3>${optList('coach', [{ id: 'all', name: 'Beim Sprung und danach', text: 'Kurze Zurufe und Auswertung' }, { id: 'after', name: 'Nur danach', text: 'Auswertung nach der Landung' }, { id: 'off', name: 'Aus', text: 'Ohne Hinweise' }], S.coach)}</section>
    <section><h3>Grafik</h3>${optList('quality', [{ id: 'auto', name: 'Automatisch', text: 'Passend zum Gerät' }, { id: 'low', name: 'Einfach', text: 'Für ältere Handys' }, { id: 'mid', name: 'Mittel', text: 'Für aktuelle Handys' }, { id: 'high', name: 'Hoch', text: 'Für Computer' }], S.quality)}</section>
    <section><h3>Handy neigen</h3>${optList('tilt', [{ id: 'off', name: 'Aus', text: 'Nur die Touchpoints' }, { id: 'roll', name: 'Balance', text: 'Wie ein Lenkrad kippen: links und rechts' }, { id: 'both', name: 'Balance und Vorlage', text: 'Zusätzlich vor und zurück kippen' }], S.tilt)}<p class="tiltmsg" role="status">${tiltMsg}</p></section>
    <section><h3>Ton</h3>${optList('mute', [{ id: 'false', name: 'An', text: 'Publikum, Fahrtwind, Kuhglocken' }, { id: 'true', name: 'Aus', text: 'Stumm' }], String(S.mute))}</section></div></div><footer><p>Neue Grafik lädt das Spiel kurz neu.</p><button class="btn pri" data-b>Fertig</button></footer></div>`;
    on('.opt', async el => { const k = el.dataset.k!, v = el.dataset.v!, q = k === 'quality' && v !== S.quality; if (k === 'assist') S.assist = +v; else if (k === 'coach') S.coach = v as CoachMode; else if (k === 'mute') S.mute = v === 'true'; else if (k === 'tilt') { tiltMsg = ''; if (v !== 'off') { const r = await tilt.ask(); if (r !== 'ok') { tiltMsg = r === 'denied' ? 'Der Browser hat den Zugriff auf die Bewegungssensoren abgelehnt. Erlaube ihn und versuche es noch einmal.' : 'Dieses Gerät meldet keine Lage. Die Touchpoints funktionieren wie immer.'; S.tilt = 'off'; writeSave(s); draw(); return; } } S.tilt = v as TiltMode; } else S.quality = v as any; writeSave(s); changed(q); draw(); }); on('[data-b]', back);
  }; draw();
}
export function help(back: () => void) {
  ui().innerHTML = `<div class="sheet"><header><h2>So springst du</h2></header><div class="body"><div class="help">
  <div><h3>Auf dem Balken</h3><p>Warte, bis die Ampel grün ist und der Trainer die Fahne nach unten winkt. Dann drückst du „Los“.</p></div>
  <div><h3>Anlauf</h3><p>Rechter Punkt: Gleichgewicht halten. Linker Punkt nach unten: tiefer in die Hocke, das macht schneller.</p></div>
  <div><h3>Absprung</h3><p>Der rechte Punkt wird rot und ein weißer Ring zieht sich zusammen. Liegt er genau auf dem Rand, schieb den Daumen schnell nach oben (oder tippe den Punkt neu an).</p></div>
  <div><h3>Flug</h3><p>Rechter Punkt: vor, zurück, links, rechts lehnen. Linker Punkt nach oben: Skispitzen hoch, trägt mehr, zu viel bremst. Nach unten: Spitzen tief, bremst weniger, zu viel kostet Auftrieb. Nach rechts: V auf, trägt mehr. Nach links: V zu, Richtung H-Stil. Halte die Punkte in der Anzeige im grünen Bereich. Unter „Einstellungen“ kannst du die Balance auch über das Neigen des Handys steuern. Beim Tippen auf „Los“ gilt deine Haltung als gerade.</p></div>
  <div><h3>Landung</h3><p>Kurz vor dem Boden werden beide Punkte erst blau, dann grün. Zieh bei Grün den rechten Daumen schnell nach unten für den Telemark und gute Noten. Zieh beide Daumen nach unten, wenn es unsicher wird: Das gibt die beidbeinige Landung. Danach bis zur roten Sturzlinie stehen bleiben.</p></div>
  <div><h3>Bremsen</h3><p>Hinter der roten Sturzlinie ziehst du den rechten Daumen nach unten. Schräg nach links oder rechts wird daraus ein Bremsschwung. Ohne Eingabe bremst der Springer von selbst im Schneepflug.</p></div>
  <div><h3>Wertung</h3><p>${H.fly ? `${K} m geben 120 Punkte, jeder Meter 1,2.` : `${K} m geben 60 Punkte, jeder Meter 1,8.`} Fünf Punktrichter vergeben bis zu 20 Punkte, die beste und die schlechteste Note fallen weg. Rückenwind bringt Punkte, Aufwind kostet.</p></div>
  <div><h3>Tastatur</h3><p>Pfeiltasten: Körper. W und S: Skispitzen. A und D: V-Haltung. Leertaste: Los, Absprung, Telemark. X: beidbeinig landen. C: Kamera. P: Pause.</p></div>
  <div><h3>Drohne</h3><p>Links: Höhe und Drehen. Rechts: Fliegen. Mit dem Finger oder der Maus in der Mitte wischen: umschauen. Tastatur: W A S D und Pfeiltasten, Umschalt für schnell.</p></div><div><h3>Daten</h3><p>Gelände: AWS Terrain Tiles. Wald: © ESA WorldCover 2021, Copernicus-Daten, CC BY 4.0. Bauten: © OpenStreetMap-Mitwirkende, ODbL. Texturen und Himmel: Poly Haven. Figuren: MakeHuman. Die Namen der Computergegner sind erfunden, das Spiel ist kein offizielles Produkt.</p></div></div></div><footer><button class="btn pri" data-b>Verstanden</button></footer></div>`; on('[data-b]', back);
}
export function dialog(title: string, btns: [string, string, () => void][]) { const d = document.createElement('div'); d.className = 'dlg'; d.innerHTML = `<div><h2>${title}</h2>${btns.map(([n, c], i) => `<button class="btn ${c}" data-i="${i}">${n}</button>`).join('')}</div>`; ui().append(d); d.querySelectorAll('button').forEach((b, i) => b.addEventListener('click', () => { d.remove(); btns[i][2](); })); d.querySelector('button')?.focus(); return d; }
