import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Schreibt nach dem Bauen sw.js mit der Liste aller Dateien, damit das Spiel ohne Netz läuft. */
function serviceWorker(): Plugin {
  let out = 'dist';
  return {
    name: 'service-worker', apply: 'build', configResolved(c) { out = c.build.outDir; },
    closeBundle() {
      const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter(f => f.isFile() && f.name !== 'sw.js').map(f => relative(out, join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();
      const core = files.filter(f => !f.startsWith('assets/hills/')); const h = createHash('sha256'); for (const f of files) h.update(f).update(readFileSync(join(out, f)));
      writeFileSync(join(out, 'sw.js'), `const NAME = 'skiflug-${h.digest('hex').slice(0, 12)}', FILES = ${JSON.stringify(['./', ...core])};
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('skiflug-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true, ignoreVary: true })).then(r => r || fetch(e.request).then(n => { if (n.ok && e.request.url.includes('/assets/hills/')) { const k = n.clone(); caches.open(NAME).then(c => c.put(e.request, k)); } return n; })));
});
`);
    },
  };
}
export default defineConfig({ base: './', plugins: [serviceWorker()], build: { target: 'es2022', chunkSizeWarningLimit: 1500 }, server: { host: '127.0.0.1' }, test: { include: ['test/**/*.test.ts'] } } as any);
