// Core font subsets: only the characters the site renders (+ printable ASCII and the Ukrainian alphabet for what people
// type into forms), weights actually used, as hashed woff2 — assets/fonts/{onest,jbm}-core.<hash>.woff2 — and the
// "core" block of src/v3/fonts.css. The full per-script files stay declared BEFORE the core faces: for any character
// outside the core the browser falls back to them, so nothing ever renders in the wrong font; normally only the two
// core files are downloaded (Onest ≈ 21 KB + JetBrains Mono ≈ 12 KB instead of ≈ 90 KB).
//
//   node scripts/v3-fonts.mjs        (re-run after adding text with new characters; `npm run check:static` warns)
//
// Tools (not repo deps): fontTools in $FONT_TOOLS (default <tmp>/iu-font-tools), installed with pip on first run;
// the full OFL sources (Onest[wght].ttf, JetBrainsMono[wght].ttf) are fetched from github.com/google/fonts once.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const TOOLS = process.env.FONT_TOOLS || path.join(os.tmpdir(), 'iu-font-tools');
const PY = path.join(TOOLS, 'py');
const FAMILIES = [
  { name: 'Onest', file: 'onest', src: 'https://raw.githubusercontent.com/google/fonts/main/ofl/onest/Onest%5Bwght%5D.ttf', wght: '400:800', weight: '400 800', features: 'kern,liga,calt,ccmp,locl,mark,mkmk,case' },
  { name: 'JetBrains Mono', file: 'jbm', src: 'https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf', wght: '400:500', weight: '400 500', features: 'ccmp,locl,mark,mkmk' },
];
const BEGIN = '/* core:begin (scripts/v3-fonts.mjs) */', END = '/* core:end */';

export function siteChars(root = '.') {
  const skip = /\/(node_modules|docs|design|_site|_preview|\.cache|test-results|\.git)\//;
  const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) return skip.test(p + '/') ? [] : walk(p);
    return e.name.endsWith('.html') ? [p] : [];
  });
  const set = new Set();
  const ent = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(parseInt(e.slice(e[1] === 'x' || e[1] === 'X' ? 2 : 1), e[1] === 'x' || e[1] === 'X' ? 16 : 10)) : ({ amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'" }[e.toLowerCase()] || m));
  for (const f of walk(root)) {
    const s = fs.readFileSync(f, 'utf8').replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g, ' ');
    const attrs = [...s.matchAll(/(?:placeholder|aria-label|alt|title|value)="([^"]*)"/g)].map(m => m[1]).join(' ');
    for (const ch of ent(s.replace(/<[^>]+>/g, ' ') + ' ' + attrs)) set.add(ch);
  }
  for (let c = 0x20; c < 0x7f; c++) set.add(String.fromCharCode(c));
  for (const ch of 'АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯабвгґдеєжзиіїйклмнопрстуфхцчшщьюя’ʼ') set.add(ch);
  ['\n', '\r', '\t'].forEach(c => set.delete(c));
  return [...set].map(c => c.codePointAt(0)).filter(c => c < 0x2600).sort((a, b) => a - b); // no emoji: system font
}
export function ranges(cps) {
  const out = []; let a = cps[0], b = cps[0];
  for (const c of cps.slice(1).concat(Infinity)) { if (c === b + 1) { b = c; continue; } out.push(a === b ? `U+${a.toString(16).toUpperCase()}` : `U+${a.toString(16).toUpperCase()}-${b.toString(16).toUpperCase()}`); a = b = c; }
  return out.join(',');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!fs.existsSync(path.join(PY, 'fontTools'))) {
    fs.mkdirSync(TOOLS, { recursive: true });
    console.log('installing fontTools into', PY);
    execFileSync('python3', ['-m', 'pip', 'install', '--quiet', '--target', PY, 'fonttools', 'brotli'], { stdio: 'inherit' });
  }
  const env = { ...process.env, PYTHONPATH: PY };
  const cps = siteChars('.');
  const uni = cps.map(c => 'U+' + c.toString(16).toUpperCase().padStart(4, '0')).join(',');
  const range = ranges(cps);
  const faces = [];
  for (const F of FAMILIES) {
    const full = path.join(TOOLS, `${F.file}-full.ttf`), inst = path.join(TOOLS, `${F.file}-inst.ttf`), tmp = path.join(TOOLS, `${F.file}-core.woff2`);
    if (!fs.existsSync(full)) execFileSync('curl', ['-sfL', '-o', full, F.src]);
    execFileSync('python3', ['-m', 'fontTools.varLib.instancer', full, `wght=${F.wght}`, '-o', inst, '-q'], { env });
    execFileSync('python3', ['-m', 'fontTools.subset', inst, `--unicodes=${uni}`, `--layout-features=${F.features}`, '--flavor=woff2', `--output-file=${tmp}`], { env });
    const buf = fs.readFileSync(tmp), h = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
    const name = `${F.file}-core.${h}.woff2`;
    for (const old of fs.readdirSync('assets/fonts').filter(f => f.startsWith(`${F.file}-core.`) && f !== name)) fs.renameSync(path.join('assets/fonts', old), path.join(TOOLS, old)); // keep, out of the site
    fs.writeFileSync(path.join('assets/fonts', name), buf);
    faces.push(`@font-face{font-family:'${F.name}';font-style:normal;font-weight:${F.weight};font-display:swap;src:url(/assets/fonts/${name}) format('woff2');unicode-range:${range}}`);
    console.log(`${name}  ${(buf.length / 1024).toFixed(1)} KB  (${cps.length} chars)`);
  }
  const css = fs.readFileSync('src/v3/fonts.css', 'utf8');
  const block = `${BEGIN}\n${faces.join('\n')}\n${END}`;
  const next = css.includes(BEGIN) ? css.replace(new RegExp(`${BEGIN.replace(/[/*().]/g, '\\$&')}[\\s\\S]*?${END.replace(/[/*]/g, '\\$&')}`), block) : css.trimEnd() + '\n' + block + '\n';
  fs.writeFileSync('src/v3/fonts.css', next);
  fs.writeFileSync('scripts/data/font-core.json', JSON.stringify({ chars: cps.length, range }, null, 1) + '\n');
  console.log('src/v3/fonts.css: core faces updated (declared last → preferred)');
}
