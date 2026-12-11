// Live-mascot payload for the v3 pages:
//   • GLB → meshopt (EXT_meshopt_compression + quantization), two weights:
//       assets/3d/unit-d.<hash>.glb  desktop — ≈ 46k triangles, textures as exported (512², WebP)   ≈ 190 KB gzip
//       assets/3d/unit-m.<hash>.glb  phones  — ≈ 36k triangles, textures 256², WebP q78          ≈ 150 KB gzip
//     The meshopt decoder is ~10 KB inside the bundle; Draco needed a 250 KB wasm + wrapper and a worker.
//   • JS → one esbuild bundle assets/3d/v3-<hash>/iu-mascot.js: src/3d/iu-mascot.js + the parts of three r185 it uses
//     (tree-shaken) + GLTFLoader + MeshoptDecoder. Loaded only by dynamic import() after load + idle on capable devices.
//
//   node scripts/v3-3d.mjs            (after changing src/3d/iu-mascot.js or the source GLB)
//
// Source GLB: the Draco export of scripts/export-mascot.mjs (assets/3d/unit-v8-<hash>.glb). Tools (gltf-transform,
// draco3dgltf, meshoptimizer, sharp, esbuild) live in $MASCOT_TOOLS (default <tmp>/iu-mascot-tools), not in the repo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const TOOLS = process.env.MASCOT_TOOLS || path.join(os.tmpdir(), 'iu-mascot-tools');
const DEPS = ['@gltf-transform/core@4', '@gltf-transform/extensions@4', '@gltf-transform/functions@4', 'draco3dgltf@1', 'meshoptimizer@0.22', 'sharp@0.34', 'esbuild@0.24'];
if (!fs.existsSync(path.join(TOOLS, 'node_modules/esbuild')) || !fs.existsSync(path.join(TOOLS, 'node_modules/@gltf-transform/functions'))) {
  fs.mkdirSync(TOOLS, { recursive: true });
  if (!fs.existsSync(path.join(TOOLS, 'package.json'))) fs.writeFileSync(path.join(TOOLS, 'package.json'), '{"private":true}');
  console.log('installing build tools into', TOOLS);
  execFileSync('npm', ['i', '--no-audit', '--no-fund', ...DEPS], { cwd: TOOLS, stdio: 'inherit' });
}
const req = createRequire(path.join(TOOLS, 'package.json'));
const imp = m => import(pathToFileURL(req.resolve(m)).href);
const hash = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 10);
const kb = n => (n / 1024).toFixed(1) + ' KB';
const OLD = path.join(TOOLS, 'replaced'); // superseded build outputs are moved here, never deleted
const retire = p => { fs.mkdirSync(OLD, { recursive: true }); fs.renameSync(p, path.join(OLD, path.basename(p) + '.' + Date.now())); };

// ---------- GLB ----------
const { NodeIO } = await imp('@gltf-transform/core');
const { ALL_EXTENSIONS } = await imp('@gltf-transform/extensions');
const { meshopt, textureCompress, simplify, weld, prune, dedup } = await imp('@gltf-transform/functions');
const { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } = await imp('meshoptimizer');
const draco3d = (await imp('draco3dgltf')).default;
const sharp = (await imp('sharp')).default;
await MeshoptEncoder.ready; await MeshoptDecoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
});
const srcGlb = fs.readdirSync('assets/3d').find(f => /^unit-v8-[0-9a-f]{8}\.glb$/.test(f));
if (!srcGlb) throw new Error('no assets/3d/unit-v8-<hash>.glb (run scripts/export-mascot.mjs)');
const tris = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives()).reduce((s, p) => s + (p.getIndices() ? p.getIndices().getCount() / 3 : 0), 0);
const out = {};
for (const v of ['d', 'm']) {
  const doc = await io.read(path.join('assets/3d', srcGlb));
  doc.getRoot().listExtensionsUsed().filter(e => e.extensionName === 'KHR_draco_mesh_compression').forEach(e => e.dispose());
  // 88.5k source triangles → desktop 0.5 (≈ 46k), phone 0.35 (≈ 36k) + 256² textures; 'high' = quantization + filters
  const steps = [dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: v === 'd' ? 0.5 : 0.35, error: 0.002, lockBorder: true })];
  if (v === 'm') steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [256, 256], quality: 78 }));
  steps.push(prune({ keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'high' }));
  await doc.transform(...steps);
  const buf = Buffer.from(await io.writeBinary(doc));
  const name = `unit-${v}.${hash(buf)}.glb`;
  for (const f of fs.readdirSync('assets/3d').filter(f => new RegExp(`^unit-${v}\\.[0-9a-f]{10}\\.glb$`).test(f) && f !== name)) retire(path.join('assets/3d', f));
  fs.writeFileSync(path.join('assets/3d', name), buf);
  out[v] = name;
  console.log(`${name}  ${kb(buf.length)}  ${Math.round(tris(doc))} tris  (source ${srcGlb} ${kb(fs.statSync(path.join('assets/3d', srcGlb)).size)})`);
}

// ---------- JS bundle ----------
const esbuild = await imp('esbuild');
const three = p => path.resolve('node_modules/three', p);
const vendor = { 'three.module.min.js': three('build/three.module.js'), 'GLTFLoader.js': three('examples/jsm/loaders/GLTFLoader.js'), 'meshopt_decoder.module.js': three('examples/jsm/libs/meshopt_decoder.module.js') };
const r = await esbuild.build({
  entryPoints: ['src/3d/iu-mascot.js'], bundle: true, format: 'esm', minify: true, target: 'es2020', write: false, legalComments: 'none',
  plugins: [{ name: 'vendor', setup(b) {
    b.onResolve({ filter: /\/vendor\/[\w.]+\.js$/ }, a => ({ path: vendor[path.basename(a.path)] || (() => { throw new Error('unknown vendor import ' + a.path); })() }));
    b.onResolve({ filter: /^three$/ }, () => ({ path: three('build/three.module.js') }));
  } }],
});
// no trailing whitespace (three's shader chunks have some): the pre-commit hook would rewrite the file after hashing
const js = Buffer.from(Buffer.from(r.outputFiles[0].contents).toString('utf8').replace(/[ \t]+$/gm, '').replace(/\n*$/, '\n'));
const dir = `v3-${hash(js)}`;
for (const d of fs.readdirSync('assets/3d').filter(d => /^v3-[0-9a-f]{10}$/.test(d) && d !== dir)) retire(path.join('assets/3d', d));
fs.mkdirSync(path.join('assets/3d', dir), { recursive: true });
fs.writeFileSync(path.join('assets/3d', dir, 'iu-mascot.js'), js);
const gz = (await import('node:zlib')).brotliCompressSync(js).length;
console.log(`assets/3d/${dir}/iu-mascot.js  ${kb(js.length)} (${kb(gz)} br)`);
fs.writeFileSync('scripts/data/3d-v3.json', JSON.stringify({ bundle: `/assets/3d/${dir}/`, glbD: `/assets/3d/${out.d}`, glbM: `/assets/3d/${out.m}` }, null, 1) + '\n');
