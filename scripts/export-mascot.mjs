// Export the procedural mascot (docs/UI mockups…/unit-v8.js) to a Draco GLB: assets/3d/unit-v8-<hash>.glb
// Usage: node scripts/export-mascot.mjs [--src <mockup dir>] [--keep]
// Build tools (gltf-transform, draco3dgltf, sharp) are installed on first run into $MASCOT_TOOLS
// (default: <os tmp>/iu-mascot-tools) — they are not repo dependencies.
// One headless Chromium; all requests are answered by page.route (no server, no network: three r185 comes from
// design/vendor, GLTFExporter r185 from node_modules/three).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SRC = path.resolve(arg('--src', path.join(ROOT, 'docs/UI mockups for brand identity 2')));
const TOOLS = process.env.MASCOT_TOOLS || path.join(os.tmpdir(), 'iu-mascot-tools');
const OUT_DIR = path.join(ROOT, 'assets/3d');
const LIMIT = 800 * 1024;

// ---------- 1. tools ----------
const DEPS = ['@gltf-transform/core@4', '@gltf-transform/extensions@4', '@gltf-transform/functions@4', 'draco3dgltf@1', 'meshoptimizer@1', 'sharp@0.34'];
if (!fs.existsSync(path.join(TOOLS, 'node_modules/@gltf-transform/functions'))) {
  fs.mkdirSync(TOOLS, { recursive: true });
  if (!fs.existsSync(path.join(TOOLS, 'package.json'))) fs.writeFileSync(path.join(TOOLS, 'package.json'), '{"private":true}');
  console.log('installing build tools into', TOOLS);
  execFileSync('npm', ['i', '--no-audit', '--no-fund', ...DEPS], { cwd: TOOLS, stdio: 'inherit' });
}
const req = createRequire(path.join(TOOLS, 'package.json'));
const imp = (m) => import(pathToFileURL(req.resolve(m)).href);
const { NodeIO } = await imp('@gltf-transform/core');
const { ALL_EXTENSIONS } = await imp('@gltf-transform/extensions');
const { dedup, prune, weld, simplify, draco, textureCompress } = await imp('@gltf-transform/functions');
const { MeshoptSimplifier } = await imp('meshoptimizer');
const RATIO = +arg('--ratio', 0.1), ERR = +arg('--error', 0.0008); // 0.0015 already shows a dark streak on the shin
const draco3d = (await imp('draco3dgltf')).default;
const sharp = (await imp('sharp')).default;

// ---------- 2. build + export in the browser ----------
const ORIGIN = 'http://mascot.export';
const THREE_URL = 'https://unpkg.com/three@0.184.0/build/three.module.js'; // the specifier unit-v8.js uses; served from design/vendor (r185)
const THREE_VENDOR = path.join(ROOT, 'design/vendor');
const EXPORTER = path.join(ROOT, 'node_modules/three/examples/jsm/exporters/GLTFExporter.js');
const page_html = `<!doctype html><html><head><script type="importmap">{"imports":{"three":"${THREE_URL}"}}</script></head><body></body></html>`;
const type = (f) => (f.endsWith('.js') || f.endsWith('.mjs') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream');

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let glbRaw;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('page:', e.message));
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    let file = null;
    const m3 = u.hostname === 'unpkg.com' && u.pathname.match(/\/build\/three\.(module|core)(?:\.min)?\.js$/);
    if (m3) file = path.join(THREE_VENDOR, `three.${m3[1]}.min.js`);
    else if (u.origin === ORIGIN && u.pathname === '/') return route.fulfill({ body: page_html, contentType: 'text/html' });
    else if (u.origin === ORIGIN && u.pathname === '/GLTFExporter.js') file = EXPORTER;
    else if (u.origin === ORIGIN && u.pathname.startsWith('/src/')) file = path.join(SRC, decodeURIComponent(u.pathname.slice(5)));
    if (!file || !fs.existsSync(file)) return route.abort();
    return route.fulfill({ body: fs.readFileSync(file), contentType: type(file), headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto(ORIGIN + '/');
  const b64 = await page.evaluate(async () => {
    const THREE = await import('three');
    const { GLTFExporter } = await import('/GLTFExporter.js');
    const { buildUnit } = await import('/src/unit-v8.js');
    const { root } = buildUnit();
    root.traverse((o) => { o.userData = {}; }); // buildMs etc. would make the output (and its hash) non-deterministic
    // the halo sprite cannot be expressed in glTF: keep an empty marker node, the element re-creates the sprite
    const halo = root.getObjectByName('status_led_glow');
    if (halo) {
      const m = new THREE.Object3D(); m.name = 'status_led_glow'; m.position.copy(halo.position); m.scale.copy(halo.scale);
      halo.parent.add(m); halo.removeFromParent();
    }
    // face canvas is drawn at runtime by <iu-mascot>; don't bake the 1024² canvas into the file
    root.traverse((o) => { if (o.isMesh && o.material.name === 'face_screen') { o.material.emissiveMap = null; o.material.map = null; } });
    const ab = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false, maxTextureSize: 1024 });
    let s = ''; const u8 = new Uint8Array(ab);
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  });
  glbRaw = Buffer.from(b64, 'base64');
} finally {
  await browser.close();
}
if (process.argv.includes('--keep')) fs.writeFileSync(path.join(TOOLS, 'unit-v8-raw.glb'), glbRaw);
console.log('raw GLB', (glbRaw.length / 1024).toFixed(0), 'KB');

// ---------- 3. optimise ----------
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.encoder': await draco3d.createEncoderModule(), 'draco3d.decoder': await draco3d.createDecoderModule(),
});
const doc = await io.readBinary(new Uint8Array(glbRaw));
await doc.transform(
  dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: RATIO, error: ERR, lockBorder: true }), prune({ keepLeaves: true, keepAttributes: true }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }),
  draco({ method: 'edgebreaker', quantizePosition: 12, quantizeNormal: 11, quantizeTexcoord: 12 }),
);
const out = Buffer.from(await io.writeBinary(doc));
if (out.length < 10 * 1024) throw new Error('optimised GLB is suspiciously small: ' + out.length);
if (out.length >= LIMIT) throw new Error('optimised GLB exceeds the 800 KB repo limit: ' + out.length);
const h = crypto.createHash('sha256').update(out).digest('hex').slice(0, 8);
const name = `unit-v8-${h}.glb`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, name), out);
console.log(`assets/3d/${name}  ${(out.length / 1024).toFixed(1)} KB`);
