// node tools/fir.mjs <fir-ordner> <ausgabe-ordner>
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const root = path.resolve(import.meta.dirname, '..'), [fir, out] = process.argv.slice(2);
const sv = spawn('node', [root + '/tools/serve.mjs', '8931', path.resolve(fir), root]);
await new Promise(r => setTimeout(r, 500));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--max-old-space-size=8000'] });
const p = await b.newPage(); p.on('console', m => console.log(m.text())); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://127.0.0.1:8931/tools/fir.html'); await p.waitForFunction('window.ready', null, { timeout: 100000 });
for (let t = 0; t < 3; t++) for (let k = 0; k < 4; k++) for (let m = 0; m < 2; m++) { const d = await p.evaluate(([t, k, m]) => window.shot(t, k, m), [t, k, m]); fs.writeFileSync(`${out}/fir_${t}_${k}_${m}.png`, Buffer.from(d.split(',')[1], 'base64')); }
await b.close(); sv.kill();
