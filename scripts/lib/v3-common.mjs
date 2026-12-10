// Redesign v3 — helpers shared by the inner-page builder (scripts/render-v3-pages.mjs).
// Copied (not imported) from scripts/render-v3.mjs so the home builder stays untouched: same picture markup,
// same asset discovery, same site.js placeholders.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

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
    + `<img src="${lz ? BLANK : `${STILL}${name}.webp`}"${lz ? '' : ` srcset="${STILL}${name}-360.webp 360w, ${STILL}${name}.webp 720w"`} sizes="${sizes}" width="720" height="1000" alt="${esc(alt)}" decoding="async" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} class="${crop ? 'v-still-crop' : 'v-still-img'}"></picture>`;
}

// desktop screenshot of a project (assets/img/portfolio/<shot>{,-720}.{avif,webp}, 1440×990)
export function shot(stem, alt, sizes = '(max-width: 819px) 92vw, 560px') {
  const d = '/assets/img/portfolio/';
  return `<picture class="v-shot-pic"><source type="image/avif" srcset="${d}${stem}-720.avif 720w, ${d}${stem}.avif 1440w" sizes="${sizes}">`
    + `<img src="${d}${stem}-720.webp" srcset="${d}${stem}-720.webp 720w, ${d}${stem}.webp 1440w" sizes="${sizes}" width="1440" height="990" alt="${esc(alt)}" loading="lazy" decoding="async"></picture>`;
}

// 3D bundle directory (content-hashed, made by render-design) and the Unit GLB
export function assets3d() {
  const dir3d = fs.existsSync('assets/3d') ? fs.readdirSync('assets/3d').find(f => /^[0-9a-f]{10}$/.test(f) && fs.existsSync(path.join('assets/3d', f, 'iu-mascot.js'))) : '';
  const glb = fs.existsSync('assets/3d') ? (fs.readdirSync('assets/3d').find(f => /^unit-v8-[0-9a-f]{8}\.glb$/.test(f)) || '') : '';
  return { base: dir3d ? `/assets/3d/${dir3d}/` : '/assets/3d/none/', glb: glb ? `/assets/3d/${glb}` : '' };
}

// src/v3/site.js with its build-time placeholders filled (inner pages: no typing bubbles → empty phrase books)
export function siteJs(say = { desk: {}, mob: {} }) {
  const a = assets3d();
  return read('src/v3/site.js').replace('__SAY__', JSON.stringify(say)).replace('__3D_BASE__', a.base).replace('__GLB_UNIT__', a.glb);
}

// LCP: the hero still (a render of the mascot) is the largest element of every v3 page. Preload it from <head> with
// the same candidates + sizes the <picture> uses, so the browser fetches it before parsing ~40 KB of inline CSS.
export function heroPreload(html, { media = '' } = {}) {
  const src = (html.match(/<source type="image\/avif" srcset="([^"]+)" sizes="([^"]+)"/) || []);
  if (!src[1]) return '';
  return `<link rel="preload" as="image" type="image/avif" imagesrcset="${src[1]}" imagesizes="${src[2]}"${media ? ` media="${media}"` : ''} fetchpriority="high">`;
}
