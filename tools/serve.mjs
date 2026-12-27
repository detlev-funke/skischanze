// Kleiner statischer Server fuer die Render-Werkzeuge: node serve.mjs <port> <wurzel...>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const [port, ...roots] = process.argv.slice(2);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.gltf': 'application/json' };
http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  for (const x of roots) { const f = path.join(x, u); if (f.startsWith(x) && fs.existsSync(f) && fs.statSync(f).isFile()) { r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream', 'content-length': fs.statSync(f).size }); return fs.createReadStream(f).pipe(r); } }
  r.writeHead(404); r.end();
}).listen(+port, '127.0.0.1');
