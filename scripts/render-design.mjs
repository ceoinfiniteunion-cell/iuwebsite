// Static site generator for the redesign (TZ_REDESIGN §3, DESIGN_SYSTEM §10).
//   1. capture  — renders every prototype (design/*.dc.html) in headless Chromium, takes the final DOM
//                 (cached in .cache/design/*.json; skipped with --no-capture)
//   2. assemble — strips the DC runtime, moves inline styles into token-based CSS classes, style-hover →
//                 :hover rules, rewrites prototype links to real URLs, adds SEO head, analytics, forms,
//                 then writes /<path>/index.html, /404.html and hashed assets.
// Usage: node scripts/render-design.mjs [--no-capture] [--only key1,key2]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parse } from 'node-html-parser';
import { minify } from 'terser';
import { capture, keyOf, pathOfKey, CACHE, DESIGN } from './lib/capture.mjs';
import { cfg, SITE, seoHead, esc, GTM, GTAG, BOOT, csp, sha256 } from './lib/seo.mjs';

const args = process.argv.slice(2);
const only = (args.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const fileOf = p => (p === '/' ? 'index.html' : p.slice(1) + 'index.html');
const hash = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);

// localizedHref('/pricing/#x', 'en') → '/en/pricing/#x': the page's counterpart in the other language (pages.json
// `alt`); '/' ↔ '/en/'; assets and already-localized links unchanged; null when the target has no page in that language.
const ALT = new Map(cfg.pages.filter(p => p.alt).map(p => [p.path, p.alt]));
const LANG_OF = new Map(cfg.pages.map(p => [p.path, p.lang]));
export function localizedHref(href, lang) {
  const [path, hash = ''] = href.split('#'); const hs = hash ? '#' + hash : '';
  if (!path) return href;
  if (/^\/(assets|fonts)\//.test(path) || !path.endsWith('/')) return href;
  if ((LANG_OF.get(path) || (path.startsWith('/en/') ? 'en' : 'uk')) === lang) return href;
  const alt = ALT.get(path);
  return alt ? alt + hs : null;
}

const PAGES = [...cfg.pages.map(p => ({ ...p, key: keyOf(p.path) })),
  { path: '/404.html', key: '404', lang: 'uk', type: '404', name: '404', noindex: true,
    title: '404 — сторінку не знайдено | Infinite Union',
    description: 'Сторінку не знайдено. Поверніться на головну Infinite Union або оберіть послугу: сайти, Telegram-боти, реклама та SEO.' }];

if (!args.includes('--no-capture')) await capture(PAGES.map(p => p.key).filter(k => !only.length || only.includes(k)));

// ---------------------------------------------------------------- CSS from inline styles
const TOKENS = [
  ['rgb(10, 7, 6)', 'var(--bg-0)'], ['rgb(14, 9, 9)', 'var(--bg-1)'], ['rgb(18, 13, 13)', 'var(--bg-2)'],
  ['rgb(7, 5, 4)', 'var(--bg-deep)'], ['rgb(12, 8, 8)', 'var(--card)'], ['rgb(237, 232, 229)', 'var(--fg)'],
  ['rgb(201, 192, 188)', 'var(--fg-2)'], ['rgb(179, 169, 169)', 'var(--muted)'], ['rgb(168, 158, 158)', 'var(--muted-2)'],
  ['rgb(138, 128, 128)', 'var(--muted-3)'], ['rgb(212, 0, 0)', 'var(--red)'], ['rgb(255, 59, 47)', 'var(--red-hot)'],
  ['rgb(255, 42, 31)', 'var(--red-text)'],
];
function cssBody(st) {
  let s = st.trim();
  for (const [a, b] of TOKENS) s = s.split(a).join(b);
  s = s.replace(/"Space Grotesk", sans-serif/g, '"Space Grotesk", "SG Fallback", sans-serif');
  // vendor prefixes the browser's normalised cssText dropped
  s = s.replace(/(^|;\s*)backdrop-filter:\s*([^;]+)/g, '$1-webkit-backdrop-filter: $2; backdrop-filter: $2');
  s = s.replace(/(^|;\s*)user-select:\s*([^;]+)/g, '$1-webkit-user-select: $2; user-select: $2');
  s = s.replace(/(^|;\s*)background-clip:\s*text/g, '$1-webkit-background-clip: text; background-clip: text');
  // iOS: dynamic toolbar — 100vh sticky scenes use the small viewport when supported
  s = s.replace(/(^|;\s*)(min-height|height):\s*100vh(?=;|$)/g, '$1$2: 100vh; $2: 100svh');
  return s.replace(/;\s*$/, '').replace(/;\s+/g, ';').replace(/:\s+/g, ':');
}

const data = new Map();
for (const p of PAGES) {
  const f = path.join(CACHE, p.key + '.json');
  if (!fs.existsSync(f)) throw new Error(`no capture for ${p.key} — run without --no-capture`);
  data.set(p.key, JSON.parse(fs.readFileSync(f, 'utf8')));
}
const styleCls = new Map(); // css body → class
const hoverCls = new Map(); // pseudo|body → class
const narrowCls = new Map(); // phone override body → class (DESIGN_SYSTEM §8: n ? phone : desktop)
const name36 = (pre, n) => pre + n.toString(36);
// phone override = the phone declarations + `unset` for desktop-only properties (inline style semantics)
const propsOf = st => new Set(cssBody(st || '').split(';').filter(Boolean).map(x => x.slice(0, x.indexOf(':')).trim()));
function narrowBody({ w, n }) {
  const nb = cssBody(n || ''), np = propsOf(n);
  const gone = [...propsOf(w)].filter(k => !np.has(k)).map(k => `${k}:unset`);
  return [nb, ...gone].filter(Boolean).join(';');
}
for (const p of PAGES) {
  const d = data.get(p.key);
  for (const st of d.styles) { const b = cssBody(st); if (!styleCls.has(b)) styleCls.set(b, name36('s', styleCls.size)); }
  for (const ns of d.nstyles || []) { const b = narrowBody(ns); if (!narrowCls.has(b)) narrowCls.set(b, name36('n', narrowCls.size)); }
  for (const h of Object.values(d.hov)) { const k = h.pseudo + '|' + cssBody(h.body); if (!hoverCls.has(k)) hoverCls.set(k, name36('h', hoverCls.size)); }
}

// ---------------------------------------------------------------- shared assets
const read = f => fs.readFileSync(f, 'utf8');
fs.mkdirSync('assets/css', { recursive: true });
fs.mkdirSync('assets/js', { recursive: true });
const clean = dir => { for (const f of fs.readdirSync(dir)) if (/\.[0-9a-f]{10}\.(css|js)$/.test(f)) fs.rmSync(path.join(dir, f)); };
clean('assets/css'); clean('assets/js');

const hoverCss = [...hoverCls].map(([k, c]) => { const [pseudo, body] = k.split(/\|(.*)/s); return `.${c}:${pseudo}{${body}}`; }).join('\n');
const siteCss = `/* Infinite Union — interaction layer (hover / focus). Generated by scripts/render-design.mjs */\n${hoverCss}\n`;
const siteCssName = `site.${hash(siteCss)}.css`;
fs.writeFileSync(path.join('assets/css', siteCssName), siteCss);

// 3D bundle: design modules + three r185 + Draco, copied into a content-hashed directory
const files3d = ['iu-snake.js', 'iu-glyph.js', 'iu-mascot.js'];
const src3d = f => fs.existsSync(path.join('src/3d', f)) ? path.join('src/3d', f) : path.join(DESIGN, f);
const h3d = hash(files3d.map(f => read(src3d(f))).join('') + read(path.join(DESIGN, 'vendor/three.module.min.js')));
const dir3d = `assets/3d/${h3d}`;
if (!fs.existsSync(dir3d)) {
  for (const d of fs.existsSync('assets/3d') ? fs.readdirSync('assets/3d') : []) if (/^[0-9a-f]{10}$/.test(d)) fs.rmSync(path.join('assets/3d', d), { recursive: true });
  fs.mkdirSync(dir3d, { recursive: true });
  for (const f of files3d) {
    const out = await minify(read(src3d(f)), { module: true, compress: true, mangle: true });
    fs.writeFileSync(path.join(dir3d, f), out.code + '\n');
  }
  fs.cpSync(path.join(DESIGN, 'vendor'), path.join(dir3d, 'vendor'), { recursive: true });
  fs.cpSync(path.join(DESIGN, 'utils'), path.join(dir3d, 'utils'), { recursive: true });
  fs.rmSync(path.join(dir3d, 'vendor/draco/draco_decoder.js')); // WASM decoder is used; the asm.js fallback is 500 KB
}
// GLB stays on Cloudinary (3.8 MB > the repo's 800 KB pre-commit limit); <link rel=preconnect> is emitted on pages with 3D
const glb = 'https://res.cloudinary.com/etdq5y69/raw/upload/v1783282631/snake3d.glb';
// phone copy of the same scene, hosted with the site (content-hashed name → cached immutable)
const glbMobile = '/assets/3d/snake3d-mobile-c81e6241.glb'; // 718 KB: WebP textures (normal/RM 512 px), simplified mesh, Draco — < 800 KB repo limit

// motion.js (all page animations + forms) — hashed, minified
let motionSrc = read('src/js/motion.js').replace('__3D_BASE__', `/${dir3d}/`).replace('__GLB__', glb).replace('__GLB_M__', glbMobile);
const motion = (await minify(motionSrc, { module: true, compress: { passes: 2 }, mangle: true })).code + '\n';
const motionName = `motion.${hash(motion)}.js`;
fs.writeFileSync(path.join('assets/js', motionName), motion);

const fontsCss = read('src/css/fonts.css');
const baseCss = read('src/css/base.css');
const minCss = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s*\n\s*/g, '').replace(/\s*([{};,>])\s*/g, '$1').replace(/;}/g, '}');

// ---------------------------------------------------------------- portfolio images
const SHOT = {
  'transferkharkiv.com.ua': ['transferkharkiv', 1440, 990], 'parrotschool.com.ua': ['parrotschool', 1440, 990],
  'studentik.com.ua': ['studentik', 1440, 990], 'respectcar.com.ua': ['respectcar', 1440, 990],
  'labrobiocore.com.ua': ['labrobiocore', 1440, 990], 'gym4fit': ['gym4fit', 1440, 765], 'truebar.com.ua/og': ['truebar', 1440, 990],
  '7795-guests-table': ['truebar-black', 1080, 720, true], '1371-lounge-interior': ['truebar-white', 1080, 1620, true],
};
function picture(img, slug, w, h, single) {
  const alt = img.getAttribute('alt') || '';
  const cls = img.getAttribute('class');
  const b = `/assets/img/portfolio/${slug}`;
  const ss = ext => single ? `${b}.${ext}` : `${b}-720.${ext} 720w, ${b}.${ext} ${w}w`;
  const sizes = single ? '' : ' sizes="(max-width: 819px) 92vw, 44vw"';
  return `<picture><source type="image/avif" srcset="${ss('avif')}"${sizes}><source type="image/webp" srcset="${ss('webp')}"${sizes}>` +
    `<img src="${b}.webp" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy" decoding="async"${cls ? ` class="${cls}"` : ''}></picture>`;
}

// ---------------------------------------------------------------- per-page assembly
const T = {
  uk: { skip: 'До контенту', consent: 'Надсилаючи заявку, ви погоджуєтесь з', policy: 'політикою конфіденційності', privacy: 'Політика конфіденційності', site: 'Сайт' },
  en: { skip: 'Skip to content', consent: 'By sending the request you agree to our', policy: 'privacy policy', privacy: 'Privacy policy', site: 'Website' },
};
const hrefOf = h => {
  if (/^IU Home v2\.dc\.html/.test(h)) return '/' + h.slice('IU Home v2.dc.html'.length);
  if (/^IU 404\.dc\.html/.test(h)) return '/404.html';
  const m = h.match(/^IU Page\.dc\.html\?p=([^#&]+)(#.*)?$/);
  if (m) return pathOfKey(decodeURIComponent(m[1])) + (m[2] || '');
  return h;
};
const report = [];
const glyphKind = pth => /google-ads/.test(pth) ? 'google' : /meta-ads-instagram/.test(pth) ? 'instagram' : /meta-ads/.test(pth) ? 'meta'
  : /tiktok/.test(pth) ? 'tiktok' : /seo-local/.test(pth) ? 'pin' : /seo/.test(pth) ? 'seo' : /bots/.test(pth) ? 'telegram'
  : /websites|constructor/.test(pth) ? 'code' : /pricing/.test(pth) ? 'coins' : /platforms/.test(pth) ? 'cubes' : /ecosystems/.test(pth) ? 'rings' : 'infinity';

for (const p of PAGES) {
  if (only.length && !only.includes(p.key)) continue;
  const d = data.get(p.key);
  const t = T[p.lang] || T.uk;
  const used = new Set(), usedN = new Set();
  let html = d.html
    .replace(/class="([^"]+)"/g, (m, c) => `class="${c.split(' ').map(x => {
      if (x.startsWith('__S')) { const cl = styleCls.get(cssBody(d.styles[+x.slice(3)])); used.add(cl); return cl; }
      if (x.startsWith('__H')) { const h = d.hov[x.slice(3)]; return hoverCls.get(h.pseudo + '|' + cssBody(h.body)); }
      if (x.startsWith('__N')) { const cl = narrowCls.get(narrowBody(d.nstyles[+x.slice(3)])); usedN.add(cl); return cl; }
      return x;
    }).join(' ')}"`)
    .replace(/href="([^"]*)"/g, (m, h) => `href="${hrefOf(h.replace(/&amp;/g, '&')).replace(/&/g, '&amp;')}"`);

  const root = parse(html, { comment: false, blockTextElements: { script: true, style: true } });
  const $ = s => root.querySelector(s), $$ = s => root.querySelectorAll(s);

  // prototype-only link to the 404 page in the footer (would put a soft-404 link on every page)
  for (const a of $$('a[href="/404.html"]')) if (!$('main') || !a.closest('main')) a.remove();
  // images
  for (const img of $$('img')) {
    const src = img.getAttribute('src') || '';
    const shot = Object.entries(SHOT).find(([k]) => src.includes(encodeURIComponent(k)) || src.includes(k));
    if (shot) { const [slug, w, h, single] = shot[1]; img.replaceWith(picture(img, slug, w, h, single)); continue; }
    if (/iu-logo\.png$/.test(src)) {
      const size = p.key === 'home' ? 32 : 30;
      img.setAttribute('src', '/assets/img/iu-logo.png'); img.setAttribute('width', String(size)); img.setAttribute('height', String(size));
      img.setAttribute('decoding', 'async');
      continue;
    }
    if (/avatar\.jpe?g$/.test(src)) {
      const cls = img.getAttribute('class');
      img.replaceWith(`<picture><source type="image/avif" srcset="/assets/img/avatar.avif"><source type="image/webp" srcset="/assets/img/avatar.webp"><img src="/assets/img/avatar.jpg" alt="${esc(img.getAttribute('alt') || '')}" width="656" height="711" loading="lazy" decoding="async"${cls ? ` class="${cls}"` : ''}></picture>`);
      continue;
    }
    report.push(`${p.key}: unmapped image ${src.slice(0, 80)}`);
  }
  for (const fb of $$('[data-shot-fallback]')) fb.remove();
  for (const el of $$('[data-shot]')) el.removeAttribute('data-shot');

  // lead forms: honeypot, autocomplete, consent line, a11y of the success message
  for (const form of $$('form[data-lead]')) {
    form.setAttribute('novalidate', '');
    form.setAttribute('aria-label', p.lang === 'en' ? 'Project request' : 'Заявка на проєкт');
    const ac = { cn: 'name', cphone: 'tel', cc: 'off' };
    for (const [n, v] of Object.entries(ac)) form.querySelector(`[name="${n}"]`)?.setAttribute('autocomplete', v);
    form.querySelector('[name="cphone"]')?.setAttribute('inputmode', 'tel');
    const sent = form.querySelector('[data-sent]');
    if (sent) { sent.setAttribute('hidden', ''); sent.setAttribute('aria-live', 'polite'); }
    // required fields: the "*" in the label is also announced (aria-required); validation messages come from motion.js
    for (const lb of form.querySelectorAll('label')) { const inp = lb.querySelector('input,textarea,select'); if (inp && /\*\s*$/.test(lb.querySelector('span')?.text || '')) inp.setAttribute('aria-required', 'true'); }
    if (p.lang === 'en') form.querySelector('[name="cphone"]')?.setAttribute('placeholder', '+ country code');
    // honeypot: off-screen, aria-hidden, no text (text extractors printed a stray "Website" label)
    const hp = '<label class="iu-hp" aria-hidden="true"><input name="website" type="text" tabindex="-1" autocomplete="off"></label>';
    const consent = `<p class="iu-consent">${t.consent} <a href="/services/privacy/">${t.policy}</a>.</p>`;
    if (sent) sent.insertAdjacentHTML('beforebegin', hp + consent); else form.insertAdjacentHTML('beforeend', hp + consent);
  }
  // footer: privacy link on every page
  const foot = $('footer');
  if (foot && !foot.querySelector('a[href="/services/privacy/"]')) {
    const navs = foot.querySelectorAll('nav');
    const last = navs[navs.length - 1];
    const ref = last && last.querySelectorAll('a')[0];
    if (ref) last.insertAdjacentHTML('beforeend', `<a href="/services/privacy/" class="${ref.getAttribute('class') || ''}">${t.privacy}</a>`);
    // 404: no link columns — the link sits under the footer line on phones (base.css .iu-priv) so the 100svh grid keeps
    // the prototype's geometry instead of pushing the H1 up by a line
    else foot.insertAdjacentHTML('beforeend', `<a href="/services/privacy/" class="iu-priv">${t.privacy}</a>`);
  }
  // cards / rows the prototype links to "#contact" (or "#") by default are not links: a card that only scrolls to the
  // form is a fake link (EN audit C7/C11). They become plain blocks; real targets (cases, services, sites) stay links.
  for (const a of $$('a[data-card], a[data-row]')) {
    const h = a.getAttribute('href') || '';
    if (h === '#' || (a.hasAttribute('data-card') && /^(\/en)?\/?#contact$/.test(h))) { a.tagName = 'div'; a.removeAttribute('href'); }
    else if (/^https?:/.test(h)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); }
  }
  // still frames are decorative (the labelled role=img next to the scene carries the meaning)
  for (const im of $$('img[data-still]')) im.setAttribute('aria-hidden', 'true');
  // EN pages: every internal link stays in English (localizedHref) — the language switch is the only way to UK
  if (p.lang === 'en') {
    const isSwitch = a => /^(UK|UA|УКР|Українська)$/i.test(a.text.trim());
    for (const a of $$('a[href^="/"]')) {
      const h = a.getAttribute('href');
      if (isSwitch(a)) { a.setAttribute('href', ALT.get(p.path) || '/'); a.setAttribute('hreflang', 'uk'); a.setAttribute('lang', 'uk'); continue; }
      const loc = localizedHref(h, 'en');
      if (loc === null) report.push(`${p.key}: EN link without an English page: ${h}`); else if (loc !== h) a.setAttribute('href', loc);
    }
  } else for (const a of $$('a[href^="/en/"]')) if (/^(EN|English)$/i.test(a.text.trim())) { a.setAttribute('href', ALT.get(p.path) || '/en/'); a.setAttribute('hreflang', 'en'); a.setAttribute('lang', 'en'); }
  const vn = $('#veil-name');
  if (vn) vn.set_content(esc(p.name || '∞'));
  const main = $('main');
  if (main) main.setAttribute('id', 'main'); else report.push(`${p.key}: no <main>`);
  for (const a of $$('a[target="_blank"]')) a.setAttribute('rel', 'noopener noreferrer');
  // brand names are never machine-translated (browser page translation turns «Infinite Union» into words)
  for (const el of $$('*')) {
    if (el.childNodes.some(c => c.nodeType === 1)) continue;
    if (/^(INFINITE|UNION|IU|INFINITE\s*[∞·]?\s*UNION|Infinite Union)$/i.test(el.text.trim())) el.setAttribute('translate', 'no');
  }
  for (const a of $$('a[href="/"], a[href="/en/"]')) if (/infinite\s*union/i.test(a.text)) a.setAttribute('translate', 'no');
  // logo link with the visible name «INFINITE UNION»: the image is decorative (alt duplicated the text)
  for (const a of $$('a[href="/"], a[href="/en/"]')) if (/infinite\s*union/i.test(a.text)) for (const im of a.querySelectorAll('img')) im.setAttribute('alt', '');
  // portfolio cards: the visible card text is the accessible name (aria-label only repeated part of it)
  for (const a of $$('a[data-pf-card][aria-label]')) if (a.text.trim().length > 2) a.removeAttribute('aria-label');
  for (const i of $$('input:not([type])')) i.setAttribute('type', 'text');
  for (const b of $$('button:not([type])')) b.setAttribute('type', 'button');
  for (const a of $$('a[href^="tel:"]')) if (/\d/.test(a.text) && a.text.length < 40) a.set_content(a.innerHTML.replace(/(\S) (?=\S)/g, "$1&nbsp;"));
  // 3D canvases get an accessible fallback name; decorative
  for (const c of $$('canvas')) c.setAttribute('aria-hidden', 'true');
  // pre-rendered frame of the 3D scene: painted with the page (early LCP, no late image), the live
  // WebGL canvas cross-fades over it when ready; weak devices / reduced motion keep only this frame
  const snakeC = $('#snake-canvas') || $('#c404');
  if (snakeC) {
    const name = p.key === '404' ? 'snake-404' : 'snake';
    // phones get their own frame (snake in the upper zone, DESIGN_SYSTEM §8.2), 1x/2x
    const m = `/assets/img/3d/${name}-m`;
    snakeC.insertAdjacentHTML('beforebegin', `<picture class="iu-pic"><source type="image/avif" media="(max-width: 819.98px)" srcset="${m}.avif 1x, ${m}@2x.avif 2x"><source media="(max-width: 819.98px)" srcset="${m}.webp 1x, ${m}@2x.webp 2x"><source type="image/avif" srcset="/assets/img/3d/${name}.avif"><img class="iu-still" data-still src="/assets/img/3d/${name}.webp" alt="" width="1440" height="900" decoding="async" fetchpriority="high"></picture>`);
  }
  // text alternative for the 3D scenes: the visual layers stay aria-hidden, a labelled role=img sits next to them
  for (const c of [snakeC, $('#glyph-canvas')].filter(Boolean)) {
    let host = c; while (host.parentNode && host.parentNode.getAttribute && !host.getAttribute('aria-hidden')) host = host.parentNode;
    if (!host.getAttribute || !host.getAttribute('aria-hidden')) host = c;
    const label = c.getAttribute('id') === 'glyph-canvas'
      ? (p.lang === 'en' ? `3D symbol of the “${p.name}” section` : `3D-символ розділу «${p.name}»`)
      : (p.lang === 'en' ? '3D mark of Infinite Union: a snake shaped as the infinity sign' : '3D-знак Infinite Union: змія у формі знака нескінченності');
    host.insertAdjacentHTML('beforebegin', `<span class="iu-sr" role="img" aria-label="${esc(label)}"></span>`);
  }
  // home hero (phones): every layer of the snake visual — outline word, halo, rings, streak, still frame, canvas —
  // goes into one #h-vis box, so motion.js can fit the whole group between the top label and the H1 with a single
  // compositor transform (identity whenever the prototype's own composition already fits, e.g. 390×844)
  const hWord = $('#h-word');
  if (hWord && $('#snake-canvas')) {
    const par = hWord.parentNode, kids = par.childNodes;
    const a = kids.indexOf(hWord), b = kids.indexOf($('#snake-canvas'));
    if (a < 0 || b < a) throw new Error('home hero: #h-word … #snake-canvas are not siblings');
    const group = kids.slice(a, b + 1);
    const html = group.map(n => n.toString()).join('');
    group.slice(1).forEach(n => n.remove());
    hWord.replaceWith(`<div id="h-vis">${html}</div>`);
  }
  // marquees (A15): marked so motion.js can pause them while off-screen
  for (const [body, c] of styleCls) if (/iuMq/.test(body)) for (const el of $$('.' + c)) el.setAttribute('data-mq', '');
  // pipeline / tracker bars: the static height lives in markup, motion.js only breathes it with scaleY
  for (const b of $$('[data-bar]')) { const h = parseFloat(b.getAttribute('data-bar')); if (h >= 0) b.setAttribute('style', `height:${h}%`); }
  const glyphC = $('#glyph-canvas');
  const glyphStill = glyphC ? `/assets/img/3d/glyph-${glyphKind(p.path)}` : '';
  if (glyphC) glyphC.insertAdjacentHTML('beforebegin', `<picture><source type="image/avif" srcset="${glyphStill}.avif"><img class="${glyphC.getAttribute('class')} iu-still-g" data-still src="${glyphStill}.webp" alt="" width="720" height="680" decoding="async" fetchpriority="high"></picture>`);

  // ---- home hero, both languages (owner's decision 2026-12-09, overrides the prototype):
  //  • H1 = two equal lines — websites AND ads (we are a web studio and an ad agency), red accent in each;
  //  • plate «Сайти · Реклама · SEO», a subtitle line, the lead paragraph mentions Google / Meta / TikTok;
  //  • phones (< 820 px): no snake at all (no still, no GLB, no WebGL) — the red line infinity glyph of the EN page
  //    sits UNDER the buttons, nothing overlaps the text, no outline word. Desktop composition unchanged.
  const HOME_TX = {
    uk: { plate: 'Сайти · Реклама · SEO', l1: 'Розробка сайтів <span class="ACC">під ключ</span>', l2: 'і <span class="ACC">реклама</span>, що приносить заявки',
      sub: 'Харків&nbsp;· Telegram-боти та SEO&nbsp;· для бізнесу в&nbsp;Україні та ЄС',
      lead: 'Лендінги від $600, інтернет-магазини від $1&nbsp;200, Telegram-боти від $300. Налаштовуємо рекламу Google Ads, Meta і TikTok та SEO-просування. Після запуску передаємо вихідний код і всі доступи.' },
    en: { plate: 'Websites · Ads · SEO', l1: 'Web development <span class="ACC">agency</span>', l2: '&amp; <span class="ACC">ads</span> that bring leads',
      sub: 'Kharkiv, Ukraine&nbsp;· Telegram bots &amp; SEO&nbsp;· for businesses in Ukraine and the&nbsp;EU',
      lead: 'Infinite Union is a web development agency from Kharkiv, Ukraine. Websites from $600, Telegram bots from $300. Google, Meta &amp; TikTok Ads and SEO. EU clients welcome.' },
  };
  if (p.type === 'home') {
    const T = HOME_TX[p.lang];
    const h1 = $('h1');
    const plate = p.path === '/' ? $('#h-content').querySelector('span') : $('h1').parentNode.querySelector('div');
    if (!h1 || !plate || !plate.querySelector('span')) throw new Error(`${p.path}: home hero markup changed (h1 / plate)`);
    plate.set_content(`${plate.querySelector('span').toString()}${T.plate}`);
    if (p.path === '/') {
      // UK (IU Home v2): line spans .s14 (display:block), accent .s15; the old small third line becomes the subtitle
      const [line, acc] = [h1.querySelector('span'), h1.querySelector('span span')].map(e => e.getAttribute('class'));
      h1.set_content(`<span class="${line}">${T.l1.replace('ACC', acc)}</span> <span class="${line}">${T.l2.replace('ACC', acc)}</span>`);
      const lead = h1.nextElementSibling.querySelector('p');
      lead.insertAdjacentHTML('beforebegin', `<p class="iu-sub">${T.sub}</p>`);
      lead.set_content(T.lead);
      // phones: snake frame never downloads (empty source), the glyph block goes under the buttons
      for (const s of $$('#h-vis picture source[media]')) s.setAttribute('srcset', 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==');
      $('#h-title').insertAdjacentHTML('afterend', `<div id="h-glyph" data-narrow><div class="hg-halo" aria-hidden="true"></div><div class="hg-ring" aria-hidden="true"></div><span class="iu-sr" role="img" aria-label="3D-символ нескінченності Infinite Union"></span><picture aria-hidden="true"><source type="image/avif" srcset="/assets/img/3d/glyph-infinity.avif"><img class="iu-still-g" data-still src="/assets/img/3d/glyph-infinity.webp" alt="" width="720" height="680" loading="lazy" decoding="async"></picture><canvas id="glyph-canvas" aria-hidden="true"></canvas></div>`);
    } else {
      // EN (IU Page): accent .sad; lines as blocks; the glyph block moves under the buttons on phones (CSS order)
      const acc = h1.querySelector('span').getAttribute('class');
      h1.set_content(`<span class="iu-l">${T.l1.replace('ACC', acc)}</span> <span class="iu-l">${T.l2.replace('ACC', acc)}</span>`);
      h1.insertAdjacentHTML('afterend', `<p class="iu-sub iu-sub-en">${T.sub}</p>`);
      const lead = h1.parentNode.querySelector('p:not(.iu-sub)'); lead.set_content(T.lead);
      h1.closest('header').classList.add('iu-hero-home');
    }
  }

  // ---- one header on every page (phones): logo + «INFINITE UNION», language switch, burger → the same full-screen
  //      menu as the UK home (the round red arrow of the inner-page template is replaced; desktop keeps its CTA)
  const navEl = $('#nav');
  const arrow = navEl && !$('[data-menu]') ? navEl.querySelectorAll('a').find(a => a.querySelector('span[data-narrow]') && /→/.test(a.querySelector('span[data-narrow]').text)) : null;
  if (arrow) {
    const EN = p.lang === 'en', cta = arrow.getAttribute('href') || (EN ? '/en/#contact' : '/#contact');
    arrow.setAttribute('data-wide', '');
    const logoTxt = navEl.querySelector('a span[data-wide]'); if (logoTxt && /infinite\s*union/i.test(logoTxt.text)) logoTxt.removeAttribute('data-wide');
    arrow.insertAdjacentHTML('afterend', `<button data-narrow data-menu-toggle aria-expanded="false" aria-controls="iu-menu" aria-label="${EN ? 'Menu' : 'Меню'}" class="iu-bg iu-t iu-tr" type="button"><span class="iu-bg-i"><span class="iu-bg-1"></span><span class="iu-bg-2"></span></span></button>`);
    const items = EN ? [['Services', '/en/#services'], ['Portfolio', '/en/portfolio/'], ['Pricing', '/en/pricing/'], ['Contact', cta]]
      : [['Послуги', '/#services'], ['Портфоліо', '/portfolio/'], ['Ціни', '/pricing/'], ['Блог', '/blog/'], ['Контакт', cta]];
    const here = u => u.replace(/#.*$/, '') === p.path;
    navEl.insertAdjacentHTML('afterend', `<div id="iu-menu" data-menu class="iu-m"><button data-menu-close aria-label="${EN ? 'Close menu' : 'Закрити меню'}" class="iu-m-x iu-t" type="button">×</button>`
      + `<div class="iu-m-l">${items.map(([t, u], i) => `<a href="${u}" class="iu-m-a iu-t iu-tr"${here(u) ? ' aria-current="page"' : ''}><span class="iu-m-n">${String(i + 1).padStart(2, "0")}</span>${t}</a>`).join('')}</div>`
      + `<div class="iu-m-b"><a href="${cta}" class="iu-m-cta iu-t iu-tr">${EN ? 'Start a project' : 'Замовити сайт'}</a><div class="iu-m-c">`
      + `<a href="https://t.me/infiniteunion_manager" class="iu-m-ci iu-t iu-tr">Telegram</a><a href="https://wa.me/380688286969" class="iu-m-ci iu-t iu-tr">WhatsApp</a>`
      + `<a href="viber://chat?number=%2B380688286969" class="iu-m-ci iu-t iu-tr">Viber</a><a href="tel:+380688286969" class="iu-m-ci iu-t iu-tr">${EN ? 'Call' : 'Дзвінок'}</a></div></div></div>`);
  }

  // touch targets ≥ 44×44 (TZ §9): an invisible ::after hit area on touch screens; layout untouched.
  // Elements without their own positioning get position:relative (class iu-tr) so the ::after anchors to them.
  const posOf = new Map([...styleCls].map(([b, c]) => [c, /(^|;)position:/.test(b)]));
  for (const el of $$('a[href], button, summary')) {
    if (el.classList.contains('iu-skip')) continue;
    const own = (el.getAttribute('class') || '').split(' ').some(c => posOf.get(c));
    el.classList.add('iu-t'); if (!own) el.classList.add('iu-tr');
  }
  // heading hierarchy: a section without its own H2 promotes its card titles H3 → H2 (classes keep the look)
  for (const sec of $$('main section')) {
    if (sec.querySelector('h2')) continue;
    for (const h of sec.querySelectorAll('h3')) h.tagName = 'h2';
  }
  // EN portfolio: keep the anchors of the previous site (/en/portfolio/#p-…) on the project cards
  if (p.path === '/en/portfolio/') {
    const ids = ['p-ad-tracker', 'p-respect-car', 'p-parrot-school', 'p-transfer-kharkiv', 'p-kneu-bot', 'p-bizbot', 'p-infinitycreo', 'p-iu-bot'];
    $$('main [data-card]').forEach((c, i) => { if (ids[i]) c.setAttribute('id', ids[i]); });
  }
  // FAQ (visible <details>) → FAQPage JSON-LD
  const faq = $$('main details').map(dt => {
    const sum = dt.querySelector('summary');
    const q = (sum?.querySelector('h3')?.text || sum?.text || '').replace(/\s+/g, ' ').replace(/\s*[+×]\s*$/, '').trim();
    // tables exist twice (desktop grid + phone cards, one hidden by CSS) — the answer text uses the desktop one only
    const body = parse(dt.childNodes.filter(n => n !== sum).map(n => n.toString()).join(''));
    body.querySelectorAll('[data-narrow]').forEach(x => x.remove());
    const a = body.text.replace(/\s+/g, ' ').trim();
    return { q, a };
  }).filter(f => f.q && f.a);
  const items = p.type === 'portfolio' ? $$('#projects article').map(a => ({ name: a.querySelector('h2')?.text.trim(), url: a.querySelector('a[target="_blank"]')?.getAttribute('href') })).filter(i => i.name) : [];

  // CSS: tokens + fonts + prototype base + additions + this page's classes
  // phone overrides come after the base classes: same specificity, so source order wins (:hover rules stay above)
  const nCss = [...narrowCls].filter(([, c]) => usedN.has(c)).map(([b, c]) => `.${c}{${b}}`).join('');
  const pageCss = [...styleCls].filter(([, c]) => used.has(c)).map(([b, c]) => `.${c}{${b}}`).join('') + (nCss ? `@media (max-width:819.98px){${nCss}}` : '');
  const protoBase = d.base.replace(/'Space Grotesk',sans-serif/g, "'Space Grotesk','SG Fallback',sans-serif");
  const critical = minCss(fontsCss) + minCss(protoBase) + minCss(baseCss) + pageCss;

  const out = root.toString();
  const scripts = [GTM, GTAG, BOOT];
  const lang = p.lang || 'uk';
  const preFonts = ['/assets/fonts/sg-latin.woff2', lang === 'en' ? '/assets/fonts/jbm-latin.woff2' : '/assets/fonts/jbm-cyrillic.woff2'];
  const page = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
${p.key === 'home' ? '<meta name="facebook-domain-verification" content="d9jze8k10onpkr9cacq054iokfceic">\n' : ''}<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp(scripts.map(sha256))}">
<meta name="referrer" content="strict-origin-when-cross-origin">
${seoHead(p, { faq, items, ogImage: `/assets/img/og/${p.lang === 'en' ? 'en' : ({ home: 'home', '404': 'home', pricing: 'pricing', portfolio: 'portfolio', blog: 'blog', post: 'blog' })[p.type] || 'service'}.jpg` })}
<script>${BOOT}</script>
${glyphStill ? `<link rel="preload" as="image" type="image/avif" href="${glyphStill}.avif" fetchpriority="high">\n` : ''}${p.key === 'home' ? '<link rel="preload" as="image" type="image/avif" href="/assets/img/3d/snake.avif" media="(min-width: 820px)" fetchpriority="high">\n' : p.key === '404' ? '<link rel="preload" as="image" type="image/avif" href="/assets/img/3d/snake-404-m.avif" imagesrcset="/assets/img/3d/snake-404-m.avif 1x, /assets/img/3d/snake-404-m@2x.avif 2x" media="(max-width: 819.98px)" fetchpriority="high">\n<link rel="preload" as="image" type="image/avif" href="/assets/img/3d/snake-404.avif" media="(min-width: 820px)" fetchpriority="high">\n' : ''}${preFonts.map(f => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="preload" href="/assets/css/${siteCssName}" as="style" data-iu-css>
<noscript><link rel="stylesheet" href="/assets/css/${siteCssName}"></noscript>
${p.key === 'home' || p.key === '404' ? '<link rel="preconnect" href="https://res.cloudinary.com" crossorigin media="(min-width: 820px)">\n' : ''}<style>${critical}</style>
<script>${GTM}</script>
<script>${GTAG}</script>
</head>
<body>
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-WXZW3NHF" height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe></noscript>
<a class="iu-skip" href="#main">${t.skip}</a>
<!--email_off-->${out.trim()}<!--/email_off-->
<script type="module" src="/assets/js/${motionName}"></script>
</body>
</html>
`;
  const file = p.key === '404' ? '404.html' : fileOf(p.path);
  fs.mkdirSync(path.dirname(file) || '.', { recursive: true });
  fs.writeFileSync(file, page.replace(/[ \t]+$/gm, ''));
  const kb = (Buffer.byteLength(page) / 1024).toFixed(0);
  console.log(`wrote ${file} (${kb} KB, ${used.size} classes, faq ${faq.length}${items.length ? ', items ' + items.length : ''})`);
}
// service worker: cache name tied to the asset set, so every deploy with new assets drops old caches
fs.writeFileSync('sw.js', read('src/sw.js').replace('__VERSION__', 'r2026-' + hash(siteCssName + motionName + dir3d)));
for (const r of report) console.warn('warn', r);
console.log(`classes: ${styleCls.size} style, ${narrowCls.size} phone, ${hoverCls.size} hover · ${siteCssName} · ${motionName} · 3D ${dir3d}`);
