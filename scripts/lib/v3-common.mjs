// Redesign v3 — helpers shared by the inner-page builder (scripts/render-v3-pages.mjs).
// Copied (not imported) from scripts/render-v3.mjs so the home builder stays untouched: same picture markup,
// same asset discovery, same site.js placeholders.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const read = f => fs.readFileSync(f, 'utf8');
export const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);
export const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// never strip the space BEFORE ':' — in a selector it is the descendant combinator (`nav :where(a)` ≠ `nav:where(a)`)
export const minCss = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/:\s+/g, ':').replace(/;}/g, '}').trim()
  // the colon squeeze above breaks descendant selectors with pseudo-classes («a :hover» never occurs here) — keep «and (»
  .replace(/and\(/g, 'and (');

export const STILL = '/assets/img/unit/';
// mascot still (720×1000 and 360×500, AVIF + WebP) — the same <picture> as the home page
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
export function still(name, { w = 240, crop = false, eager = false, alt = '', cls = '', attrs = '' } = {}) {
  const sizes = `${Math.max(60, Math.min(720, +w || 240))}px`;
  const lz = !eager; // decorative non-hero stills wait for `load` (site.js wakes [data-lz]) so they never delay the LCP
  return `<picture class="${cls}" data-still="${name}"${lz ? ' data-lz' : ''} ${attrs}>`
    + `<source type="image/avif" ${lz ? '' : `srcset="${STILL}${name}-360.avif 360w, ${STILL}${name}.avif 720w" `}sizes="${sizes}">`
    + `<img src="${lz ? BLANK : `${STILL}${name}.webp`}"${lz ? '' : ` srcset="${STILL}${name}-360.webp 360w, ${STILL}${name}.webp 720w"`} sizes="${sizes}" width="720" height="1000" alt="${esc(alt)}" decoding="async" ${eager ? `fetchpriority="high" data-lqip style="${lqipStyle(name)}"` : 'loading="lazy"'} class="${crop ? 'v-still-crop' : 'v-still-img'}"></picture>`;
}

// desktop screenshot of a project (assets/img/portfolio/<shot>{,-720}.{avif,webp}, 1440×990)
export function shot(stem, alt, sizes = '(max-width: 819px) 92vw, 560px') {
  const d = '/assets/img/portfolio/';
  return `<picture class="v-shot-pic"><source type="image/avif" srcset="${d}${stem}-720.avif 720w, ${d}${stem}.avif 1440w" sizes="${sizes}">`
    + `<img src="${d}${stem}-720.webp" srcset="${d}${stem}-720.webp 720w, ${d}${stem}.webp 1440w" sizes="${sizes}" width="1440" height="990" alt="${esc(alt)}" loading="lazy" decoding="async"></picture>`;
}

// Live-mascot payload (scripts/v3-3d.mjs → scripts/data/3d-v3.json): esbuild bundle dir + meshopt GLBs (desktop / phone)
export function assets3d() {
  const j = JSON.parse(read('scripts/data/3d-v3.json'));
  for (const p of [j.bundle + 'iu-mascot.js', j.glbD, j.glbM]) if (!fs.existsSync('.' + p)) throw new Error(`missing ${p} — run node scripts/v3-3d.mjs`);
  return { base: j.bundle, glb: j.glbD, glbM: j.glbM };
}

// src/v3/site.js with its build-time placeholders filled (inner pages: no typing bubbles → empty phrase books)
export function siteJs(say = { desk: {}, mob: {} }) {
  const a = assets3d();
  return read('src/v3/site.js').replace('__SAY__', JSON.stringify(say)).replace('__3D_BASE__', a.base).replace('__GLB_UNIT__', a.glb).replace('__GLB_UNIT_M__', a.glbM);
}

// LCP: the hero still (a render of the mascot) is the largest element of every v3 page. Preload it from <head> with
// the same candidates + sizes the <picture> uses, so the browser fetches it before parsing ~40 KB of inline CSS.
export function heroPreload(html, { media = '' } = {}) {
  const src = (html.match(/<source type="image\/avif" srcset="([^"]+)" sizes="([^"]+)"/) || []);
  if (!src[1]) return '';
  return `<link rel="preload" as="image" type="image/avif" imagesrcset="${src[1]}" imagesizes="${src[2]}"${media ? ` media="${media}"` : ''} fetchpriority="high">`;
}

// Font stacks → metric-matched fallbacks (faces in v3.css / pages.css), so the swap to the web font moves nothing.
// Works on CSS and on HTML (inline styles carry &quot;-quoted names).
export function fontStacks(s) {
  return s
    .replace(/((?:&quot;|["'])JetBrains Mono(?:&quot;|["']))\s*,\s*(?:ui-monospace\s*,\s*)?monospace/g, "$1, 'JBM Fallback', monospace")
    .replace(/(^|[\s:,(])((?:&quot;|["'])?Onest(?:&quot;|["'])?)\s*,\s*(?:(?:&quot;|')Onest Fallback(?:&quot;|')\s*,\s*)?(?:Helvetica\s*,\s*Arial\s*,\s*)?sans-serif/g, "$1$2, 'Onest Fallback', 'Onest Fallback R', sans-serif");
}

// LQIP for a hero still: a 24 px WebP (≈ 1 KB) inlined as the <img> background, so the mascot's place is never empty —
// not even before the real still arrives on a slow network. site.js drops the background once the image has loaded
// (the stills have alpha: a blurred copy must not stay behind the sharp one). Cached in scripts/data/lqip.json.
const LQIP_FILE = 'scripts/data/lqip.json';
let lqipCache = null;
export function lqip(name) {
  if (!lqipCache) lqipCache = fs.existsSync(LQIP_FILE) ? JSON.parse(fs.readFileSync(LQIP_FILE, 'utf8')) : {};
  const src = `assets/img/unit/${name}-360.webp`;
  const key = `${name}:${fs.statSync(src).size}`;
  if (!lqipCache[key]) {
    const b = execFileSync('magick', [src, '-resize', '24x', '-quality', '45', 'webp:-']);
    lqipCache[key] = 'data:image/webp;base64,' + b.toString('base64');
    fs.writeFileSync(LQIP_FILE, JSON.stringify(lqipCache, null, 1) + '\n');
  }
  return lqipCache[key];
}
export const lqipStyle = name => `background:url(${lqip(name)}) center bottom/contain no-repeat`;
