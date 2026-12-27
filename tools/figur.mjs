// Prüfstand für die Figuren (Dev-Server muss laufen, braucht Playwright):
//   node tools/figur.mjs dump haltungen.json                      Knochenmatrizen für tools/build_athlete.py
//   node tools/figur.mjs bild aus.png '{"pose":"flug","az":90}'   Nahaufnahme, Felder siehe tools/figur.html
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'), [, , what, out, arg] = process.argv, b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: what === 'dump' ? { width: 64, height: 64 } : { width: 1280, height: 720 } }); await p.goto(`http://127.0.0.1:${process.env.PORT || 5173}/tools/figur.html`); await p.waitForFunction('window.ready', null, { timeout: 60000 });
if (what === 'dump') writeFileSync(out, JSON.stringify(await p.evaluate(() => { const o = {}; for (const sex of ['m', 'w']) { o[sex] = {}; const f = figs[sex]; for (const k in P) { f.root.position.set(0, 0, 0); f.apply({ ...P[k], frame: 0 }); f.root.updateMatrixWorld(true); const inv = f.model.matrixWorld.clone().invert(); let sk; f.model.traverse(q => { if (q.isSkinnedMesh) sk = q.skeleton; }); o[sex][k] = Object.fromEntries(sk.bones.map((q, i) => [q.name, inv.clone().multiply(q.matrixWorld).multiply(sk.boneInverses[i]).elements])); } } return o; })));
else { await p.evaluate(s => shot(s), JSON.parse(arg ?? '{}')); await p.screenshot({ path: out, timeout: 60000 }); }
await b.close();
