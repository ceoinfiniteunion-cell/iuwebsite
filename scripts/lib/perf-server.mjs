// Static server for performance measurements: serves the repo root the way production does (Cloudflare in front of
// GitHub Pages) — Brotli for text, hashed assets immutable, HTML revalidated, 404.html for unknown paths — so that
// throttled transfer sizes and caching behave like the real site. Usage: const s = await startPerfServer(root); s.port
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.avif': 'image/avif', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json',
};
const TEXT = /\.(html|js|mjs|css|json|xml|txt|svg|webmanifest)$/;
const HASHED = /\/assets\/(js|css|3d)\/|\.[0-9a-f]{8,}\.\w+$|-[0-9a-f]{8}\.glb$/;

export function startPerfServer(root, port = 0) {
  const br = new Map();
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let f = path.join(root, p);
    if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
    let status = 200;
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { f = path.join(root, '404.html'); status = 404; }
    const ext = path.extname(f);
    const h = { 'Content-Type': TYPES[ext] || 'application/octet-stream' };
    h['Cache-Control'] = ext === '.html' ? 'no-cache' : HASHED.test(p) ? 'public, max-age=31536000, immutable' : 'public, max-age=2592000';
    let body = fs.readFileSync(f);
    if (TEXT.test(f) && /\bbr\b/.test(req.headers['accept-encoding'] || '')) {
      const k = f + ':' + fs.statSync(f).mtimeMs;
      if (!br.has(k)) br.set(k, zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }));
      body = br.get(k); h['Content-Encoding'] = 'br'; h.Vary = 'Accept-Encoding';
    }
    h['Content-Length'] = body.length;
    res.writeHead(status, h); res.end(req.method === 'HEAD' ? undefined : body);
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r({ port: srv.address().port, close: () => srv.close() })));
}
