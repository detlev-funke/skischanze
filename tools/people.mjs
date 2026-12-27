// node tools/people.mjs <ordner mit male.glb,female.glb> <ziel.png>
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright'); const root = path.resolve(import.meta.dirname, '..'), [src, out] = process.argv.slice(2);
const sv = spawn('node', [root + '/tools/serve.mjs', '8932', path.resolve(src), root]); await new Promise(r => setTimeout(r, 400));
const b = await chromium.launch(); const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://127.0.0.1:8932/tools/people.html'); await p.waitForFunction('window.ready', null, { timeout: 40000 });
fs.writeFileSync(out, Buffer.from((await p.evaluate(() => window.draw(128, 224, 8, 6))).split(',')[1], 'base64')); await b.close(); sv.kill();
