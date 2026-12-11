// Redesign v3 — home page builder (UK / and EN /en/) from design/v3 prototypes:
//   «Home Final.dc.html» (desktop, ≥ 820px) + «Home Final Mobile.dc.html» (phone, < 820px) → one page with two trees.
// Usage: node scripts/render-v3.mjs [--no-capture]
// Phase 1 (capture, cached in .cache/v3) renders the prototypes in Chromium; phase 2 rewrites the DOM for production
// (stills → <picture>, real case screenshots, real links, lead form wired to the API, ids of the phone tree prefixed
// with m-, one <h1>) and writes the page with the SEO head of scripts/pages.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parse } from 'node-html-parser';
import { minify } from 'terser';
import { captureV3, V3 } from './lib/capture-v3.mjs';
import { byPath, seoHead, GTM, GTAG, BOOT, SPEC, csp, sha256, CONTACTS } from './lib/seo.mjs';
import { CASES, FACTS, SRV } from './lib/cases-v3.mjs';
const CORE_FONT = '/assets/fonts/' + fs.readdirSync('assets/fonts').find(f => /^onest-core\.[0-9a-f]+\.woff2$/.test(f));
import { heroPreload, fontStacks, assets3d, lqipStyle } from './lib/v3-common.mjs';

const CACHE = path.resolve('.cache/v3');
const read = f => fs.readFileSync(f, 'utf8');
const hash = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 10);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const noCapture = process.argv.includes('--no-capture');

const PAGES = [
  { path: '/', lang: 'uk', il: 'ua' },
  { path: '/en/', lang: 'en', il: 'en' },
];
const JOBS = PAGES.flatMap(p => [
  { id: `home-d-${p.il}`, file: 'Home Final.dc.html', width: 1440, height: 900, lang: p.il },
  { id: `home-m-${p.il}`, file: 'Home Final Mobile.dc.html', width: 390, height: 844, lang: p.il },
]);

// ---------------------------------------------------------------- phase 1
fs.mkdirSync(CACHE, { recursive: true });
let cap;
const capFile = path.join(CACHE, 'home.json');
if (noCapture && fs.existsSync(capFile)) cap = JSON.parse(read(capFile));
else { cap = await captureV3(JOBS); fs.writeFileSync(capFile, JSON.stringify(cap)); }

// ---------------------------------------------------------------- dictionaries for the typing bubbles
function dicts() {
  const ctx = { window: {} };
  new Function('window', read(path.join(V3, 'i18n.js')) + '\n' + read(path.join(V3, 'i18n-mobile.js')))(ctx.window);
  return ctx.window;
}
const DICT = dicts();
// phone one-liners for the cases come from the same data as the desktop cards
for (const [i, c] of CASES.entries()) for (const [il, l] of [['ua', 'uk'], ['en', 'en']]) DICT.IU_SAY[il]['case.' + (i + 1)] = `${c[l].task} ${c[l].did}`;

// ---------------------------------------------------------------- DOM rewrite
const STILL = '/assets/img/unit/';
const POSTER = { idle: 'd-idle', wave: 'd-wave', point: 'd-point', pointR: 'd-point', think: 'd-think', cheer: 'd-cheer', present: 'd-present', type: 'd-type', hold: 'd-present', reach: 'd-point' };

// <picture> for a live <iu-mascot>: same structure iu-mascot.js builds (source + img), but rendered at build time.
// Hero box: 1440 desktop ≈ 330 px wide, phone ≈ 210 px (measured): 360w covers DPR 1, 720w DPR 2.
function posterPic(name, hero, tree) {
  const sizes = hero ? (tree === 'd' ? '(min-width: 820px) 330px, 210px' : '210px') : 'auto, 240px';
  const lz = !hero;
  return `<picture data-still="${name}"${lz ? ' data-lz' : ''}>`
    + `<source type="image/avif" ${lz ? '' : `srcset="${STILL}${name}-360.avif 360w, ${STILL}${name}.avif 720w" `}sizes="${sizes}">`
    + `<img src="${lz ? BLANK : `${STILL}${name}.webp`}"${lz ? '' : ` srcset="${STILL}${name}-360.webp 360w, ${STILL}${name}.webp 720w"`} sizes="${sizes}" width="720" height="1000" alt="" decoding="async" ${hero ? `fetchpriority="high" data-lqip style="${lqipStyle(name)}"` : 'loading="lazy"'}></picture>`;
}
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
function picture(name, { w, crop, eager, alt, style, attrs = '' }) {
  const sizes = `${Math.max(60, Math.min(720, +w || 240))}px`;
  const fit = crop ? 'object-fit:cover;object-position:top' : 'object-fit:contain;object-position:center bottom';
  // Non-hero stills are decorative: they carry no src until site.js wakes them after `load` (data-lz), so the
  // ones that sit near the first screen do not compete with the hero/LCP for bandwidth on a slow phone.
  const lz = !eager;
  return `<picture ${attrs} data-still="${name}"${lz ? ' data-lz' : ''} style="${esc(style || '')};display:block">`
    + `<source type="image/avif" ${lz ? '' : `srcset="${STILL}${name}-360.avif 360w, ${STILL}${name}.avif 720w" `}sizes="${sizes}">`
    + `<img src="${lz ? BLANK : `${STILL}${name}.webp`}"${lz ? '' : ` srcset="${STILL}${name}-360.webp 360w, ${STILL}${name}.webp 720w"`} sizes="${sizes}" width="720" height="1000" alt="${esc(alt || '')}" decoding="async" ${eager ? 'fetchpriority="high" data-lqip' : 'loading="lazy"'} style="display:block;width:100%;height:100%;${fit}${eager ? ';' + lqipStyle(name) : ''}"></picture>`;
}

function shot(c, { phone, w, fill }) {
  if (!c || !c.shot) {
    // no screenshot of this project (yet): honest branded card instead of an empty frame
    return `<div class="iu-noshot" style="width:100%;height:100%;display:grid;place-items:center;background:linear-gradient(160deg,#1b1b1d,#0b0b0c);color:#f3eeeb;font:700 ${phone ? 15 : 22}px/1.1 Onest,sans-serif;text-align:center;padding:12px;box-sizing:border-box">${esc(c ? c.name : '')}</div>`;
  }
  const dir = phone ? '/assets/img/cases/' : '/assets/img/portfolio/';
  const stem = phone ? `${c.shot}-m` : c.shot;
  const sizes = `${Math.max(120, Math.min(1200, +w || 400))}px`;
  const [s1, s2] = phone ? [`${stem}-390`, stem] : [`${stem}-720`, stem];
  const [w1, w2] = phone ? [390, 780] : [720, 1440];
  // the device frames are sized by aspect-ratio: the image must never give them an intrinsic height, so it always
  // covers its box from the top. fill = 'abs' (autoscroll strip, 240% of the screen) is taken out of flow entirely.
  const box = fill === 'abs' ? 'display:block;position:absolute;inset:0;overflow:hidden' : 'display:block;width:100%;height:100%;overflow:hidden';
  const fit = 'width:100%;height:100%;object-fit:cover;object-position:top';
  return `<picture style="${box}"><source type="image/avif" srcset="${dir}${s1}.avif ${w1}w, ${dir}${s2}.avif ${w2}w" sizes="${sizes}">`
    + `<img src="${dir}${s1}.webp" srcset="${dir}${s1}.webp ${w1}w, ${dir}${s2}.webp ${w2}w" sizes="${sizes}" ${phone ? 'width="390" height="2400"' : 'width="1440" height="990"'} alt="${esc(c.name)} — ${phone ? 'mobile' : 'desktop'}" loading="lazy" decoding="async" style="display:block;${fit}"></picture>`;
}

function rewrite(htmlStr, { tree, page, alt }) {
  const L = page.lang, il = page.il;
  const root = parse(`<div>${htmlStr}</div>`, { comment: false });
  const $$ = s => root.querySelectorAll(s);
  const top = root.firstChild;

  // service links (prototype: every card → «Service - Websites.dc.html») by the srv.N key inside the link
  const srvTitle = n => (il === 'ua' ? null : DICT.IU_I18N[il]['srv.' + n + '.t']);
  for (const a of $$('a')) {
    const href = a.getAttribute('href') || '';
    if (/Service - Websites\.dc\.html/.test(href)) {
      const k = (a.querySelector('[data-t^="srv."]') || a).getAttribute('data-t') || '';
      let n = +(k.match(/^srv\.(\d)\./) || [])[1];
      if (!n) { const t = a.text.trim(); n = +Object.keys(SRV[L]).find(i => t.startsWith((srvTitle(i) || DICT.IU_I18N.ru['srv.' + i + '.t'] || '').slice(0, 12))) || 0; }
      if (!n) { const uk = { 'Розробка сайтів': 1, 'Telegram-боти': 2, 'CRM': 3, 'Реклама': 4, 'SEO': 5, 'Контент': 6, 'Редизайн': 7 }; n = Object.entries(uk).find(([p]) => a.text.trim().startsWith(p))?.[1] || 1; }
      a.setAttribute('href', SRV[L][n]);
    } else if (/^Home\.dc\.html/.test(href)) a.setAttribute('href', href.replace('Home.dc.html', ''));
    else if (href === '#') {
      const t = a.text.trim().toLowerCase();
      if (t.includes('instagram')) { a.setAttribute('href', CONTACTS.instagram); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
      else if (t.includes('telegram')) { a.setAttribute('href', CONTACTS.channel); a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
      else a.remove(); // Facebook: no page yet (README: links empty)
    } else if (href === 'https://infiniteunion.com.ua') a.setAttribute('href', page.path);
  }
  // language switch → links to the same page in the other language (no RU on the site)
  for (const b of $$('button[data-lang]')) {
    const l = b.getAttribute('data-lang');
    if (l === 'ru') { b.remove(); continue; }
    const on = (l === 'en') === (L === 'en');
    const href = on ? page.path : alt;
    const st = (b.getAttribute('style') || '').replace(/background:[^;]+;?/g, '').replace(/color:[^;]+;?/g, '');
    const onSt = tree === 'm' ? 'background:#f3eeeb;color:#111111' : 'background:#f3eeeb;color:#111111';
    const offSt = tree === 'm' ? 'background:transparent;color:#f3eeeb' : 'background:transparent;color:#a39c98';
    b.replaceWith(parse(`<a href="${href}" hreflang="${l === 'ua' ? 'uk' : 'en'}" lang="${l === 'ua' ? 'uk' : 'en'}"${on ? ' aria-current="true"' : ''} style="${esc(st)};${on ? onSt : offSt};display:inline-flex;align-items:center;justify-content:center;min-width:44px;min-height:44px;box-sizing:border-box;text-decoration:none">${l === 'ua' ? 'UA' : 'EN'}</a>`));
  }

  // No preloader (deviation from the v3 prototype): it covered a first screen that was already painted for ~1.8 s.
  // The hero (text + mascot still) is the first frame now.
  for (const p of $$('[data-preloader]')) p.remove();
  // the hero glow is pure CSS (radial-gradient): on from the first frame, so the still → live cross-fade changes nothing
  for (const g of $$('[data-hero-glow]')) g.setAttribute('style', (g.getAttribute('style') || '').replace(/opacity:\s*0\s*;/, 'opacity: 1;'));
  // case labels «Задача / Що зробили / Результат» (11 px on white): the prototype's #8a8380 is 3.7:1, below WCAG AA —
  // the same warm grey, darkened to 5.0:1
  for (const s of $$('span[style*="width: 104px"]')) {
    const st = s.getAttribute('style') || '';
    if (/color:\s*rgb\(138, 131, 128\)/.test(st)) s.setAttribute('style', st.replace(/rgb\(138, 131, 128\)/, 'rgb(117, 112, 109)'));
  }

  // stills / live mascot
  for (const m of $$('iu-mascot')) {
    const st = m.getAttribute('static'), style = m.getAttribute('style') || '', w = m.getAttribute('data-w');
    const keep = Object.entries(m.attributes).filter(([k]) => /^data-/.test(k) && k !== 'data-w').map(([k, v]) => `${k}${v === '' ? '' : `="${esc(v)}"`}`).join(' ');
    if (st) {
      m.replaceWith(parse(picture(st, { w, crop: m.hasAttribute('crop'), eager: m.hasAttribute('eager'), alt: m.getAttribute('alt') === 'Unit' ? '' : m.getAttribute('alt'), style, attrs: keep })));
    } else {
      const pose = m.getAttribute('pose') || 'idle', theme = m.getAttribute('theme') || 'dark';
      m.setAttribute('poster', (theme === 'light' ? 'l' : 'd') + '-' + (POSTER[pose] || 'd-idle').slice(2));
      m.setAttribute('aria-hidden', 'true');
      const hero = !!m.closest('#top');
      if (hero) m.setAttribute('eager', ''); // hero still = LCP: eager + high priority
      m.removeAttribute('data-w');
      // The poster is in the HTML (iu-mascot.js adopts it): the still shows from the first frame, before any script.
      // Hero: eager, fetchpriority=high, sized for its box; the rest wake after load (data-lz, see site.js).
      m.set_content(posterPic(m.getAttribute('poster'), hero, tree));
    }
  }

  // cases: real screenshots + (desktop) real texts
  const caseByName = n => CASES.find(c => n && n.trim().toLowerCase().startsWith(c.name.toLowerCase().slice(0, 6)));
  for (const art of $$('#cases article, article')) {
    const h = art.querySelector('h3'); const c = caseByName(h && h.text);
    if (!c) continue;
    for (const s of art.querySelectorAll('image-slot')) {
      const phone = /mobile/.test(s.getAttribute('id') || '') && tree === 'd' ? true : tree === 'm';
      const strip = s.closest('[data-autoscroll]');
      if (strip) strip.setAttribute('style', (strip.getAttribute('style') || '') + ';position:relative');
      s.replaceWith(parse(shot(c, { phone, w: s.getAttribute('data-w'), fill: strip ? 'abs' : true })));
    }
    if (tree === 'd') {
      const v = c[L];
      const rows = art.querySelectorAll('[data-t="cs.task.ph"], [data-t="cs.did.ph"], [data-t="cs.res.ph"]');
      for (const r of rows) {
        const k = r.getAttribute('data-t');
        if (k === 'cs.task.ph') r.set_content(esc(v.task));
        if (k === 'cs.did.ph') r.set_content(esc(v.did));
        if (k === 'cs.res.ph') {
          r.set_content(esc(v.res));
          const big = r.parentNode.childNodes.find(x => x.tagName && x !== r);
          if (big) { if (v.metric) big.set_content(esc(v.metric)); else big.remove(); }
        }
      }
      const num = art.querySelector('div'); // first line «0N / 08»
      void num;
    }
  }
  for (const s of $$('image-slot')) s.replaceWith(parse(shot(null, {})));

  // desktop «Чотири факти»: the real facts of the phone version
  if (tree === 'd') {
    const facts = FACTS[L];
    $$('[data-t^="why."][data-t$=".t"]').forEach((el, i) => {
      const f = facts[i]; if (!f) return;
      el.set_content(esc(f[1]));
      const box = el.parentNode, big = box.childNodes.find(x => x.tagName && x !== el && !x.getAttribute('data-t'));
      if (big) { big.set_content(esc(f[0])); big.setAttribute('style', (big.getAttribute('style') || '') + ';white-space:nowrap;font-size:clamp(44px,4.6vw,76px)'); }
      const p = box.querySelector('p'); if (p) p.set_content(esc(f[2]));
    });
  }

  // lead form → API (field names of the backend contract, honeypot, labels, success state)
  for (const form of $$('form')) {
    form.setAttribute('data-lead', ''); form.setAttribute('novalidate', ''); form.removeAttribute('onsubmit');
    form.setAttribute('aria-label', L === 'en' ? 'Project request' : 'Заявка на проєкт');
    const ins = form.querySelectorAll('input');
    const nm = ins.find(i => i.getAttribute('data-tp') === 'ct.name'), ct = ins.find(i => i.getAttribute('data-tp') === 'ct.phone');
    if (nm) { nm.setAttribute('name', 'cn'); nm.setAttribute('autocomplete', 'name'); nm.setAttribute('aria-label', nm.getAttribute('placeholder')); nm.setAttribute('id', `${tree}-cn`); }
    if (ct) { ct.setAttribute('name', 'cc'); ct.setAttribute('autocomplete', 'tel'); ct.setAttribute('inputmode', 'text'); ct.setAttribute('aria-label', ct.getAttribute('placeholder')); ct.setAttribute('id', `${tree}-cc`); }
    for (const i of [nm, ct]) if (i) { i.removeAttribute('required'); i.setAttribute('aria-required', 'true'); }
    const sel = form.querySelector('select');
    if (sel) { sel.setAttribute('name', 'ctype'); sel.setAttribute('aria-label', sel.querySelector('option')?.text.trim() || 'Service'); sel.querySelector('option')?.setAttribute('value', ''); }
    if (form.querySelector('[data-chip]')) form.insertAdjacentHTML('afterbegin', '<input type="hidden" name="ctype" value="">');
    form.insertAdjacentHTML('afterbegin', '<input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="iu-hp">');
    const ok = form.querySelector('[data-t="ct.ok"]');
    if (ok) { ok.setAttribute('data-sent', ''); ok.setAttribute('role', 'status'); ok.setAttribute('hidden', ''); }
  }

  // «7 країн» dot map: the prototype iframes europe-dots.html (d3 + network data) → baked static SVG (scripts/v3-map.mjs)
  for (const fr of $$('iframe')) {
    if (!/europe-dots/.test(fr.getAttribute('src') || '')) continue;
    const light = /theme=light/.test(fr.getAttribute('src'));
    const st = (fr.getAttribute('style') || '').replace(/pointer-events:[^;]+;?/, '');
    const altTxt = L === 'en' ? 'Map of Europe: Ukraine, Poland, Germany, the Netherlands, Czechia, Slovakia and the UK highlighted' : 'Карта Європи: виділено Україну, Польщу, Німеччину, Нідерланди, Чехію, Словаччину та Велику Британію';
    fr.replaceWith(parse(`<img src="/assets/img/europe-dots${light ? '-light' : ''}.svg" width="390" height="300" alt="${altTxt}" loading="lazy" decoding="async" style="${esc(st)};object-fit:contain">`));
  }
  // footer: the prototype links only services — portfolio / pricing / blog must stay reachable from the home page (SEO, ≤ 3 clicks)
  // phone menu: the prototype lists only in-page sections; the site pages (portfolio / pricing / blog) join them,
  // the same items as the menu of every inner page
  const menu = tree === 'm' && root.querySelector('[data-menu]');
  if (menu) {
    // template = the last plain section link (the contact item is the red call to action and stays last)
    const secs = menu.querySelectorAll('a').filter(a => /^#/.test(a.getAttribute('href') || '') && !/contact/.test(a.getAttribute('href')));
    const last = secs[secs.length - 1];
    if (last) {
      const extra = L === 'en' ? [['/en/portfolio/', 'Portfolio'], ['/en/pricing/', 'Pricing']] : [['/portfolio/', 'Портфоліо'], ['/pricing/', 'Ціни'], ['/blog/', 'Блог']];
      let at = last;
      for (const [href, label] of extra) { const a = parse(last.toString()).firstChild; a.setAttribute('href', href); a.set_content(esc(label)); at.after(a); at = a; }
    }
  }
  const foot = root.querySelector('footer');
  if (foot) {
    const first = foot.querySelectorAll('a').find(a => a.getAttribute('href') === SRV[L][1]);
    if (first) {
      const col = first.parentNode, tpl = col.querySelectorAll('a').pop();
      const extra = L === 'en' ? [['/en/portfolio/', 'Portfolio'], ['/en/pricing/', 'Pricing'], ['/en/services/privacy/', 'Privacy policy']] : [['/portfolio/', 'Портфоліо'], ['/pricing/', 'Ціни'], ['/blog/', 'Блог'], ['/services/privacy/', 'Політика конфіденційності']];
      for (const [href, label] of extra) { const a = parse(tpl.toString()).firstChild; a.setAttribute('href', href); a.set_content(esc(label)); col.appendChild(a); }
    }
  }

  // explicit types (html-validate): text fields; buttons submit only when they are a form's send button
  for (const el of root.querySelectorAll('input')) if (!el.getAttribute('type')) el.setAttribute('type', 'text');
  for (const el of root.querySelectorAll('button')) if (!el.getAttribute('type')) el.setAttribute('type', el.closest('form') && !el.hasAttribute('data-chip') ? 'submit' : 'button');
  // consent line under every lead form (privacy policy, as on all other pages)
  for (const form of root.querySelectorAll('form[data-lead]')) {
    const pp = L === 'en' ? '/en/services/privacy/' : '/services/privacy/';
    const txt = L === 'en' ? ['By sending the request you agree to the ', 'privacy policy'] : ['Надсилаючи заявку, ви погоджуєтеся з ', 'політикою конфіденційності'];
    form.appendChild(parse(`<p style="margin:12px 0 0;font-size:13px;line-height:1.45;color:rgba(243,238,235,.62);text-align:center">${txt[0]}<a href="${pp}" style="color:inherit;text-decoration:underline">${txt[1]}</a>.</p>`));
  }

  // iOS zooms into fields under 16px: raise those, keep the prototype's larger sizes as they are
  for (const el of root.querySelectorAll('input, select, textarea')) {
    const st = el.getAttribute('style') || '', m = st.match(/font-size:\s*([\d.]+)px/);
    if (m && +m[1] < 16) el.setAttribute('style', st.replace(/font-size:\s*[\d.]+px/, 'font-size: 16px'));
  }

  // one <h1> per page: the phone tree owns it (mobile-first indexing); the desktop hero keeps the look as role=heading
  if (tree === 'd') for (const h of $$('h1')) { h.tagName = 'DIV'; h.rawTagName = 'div'; h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '1'); }
  // phone tree: unique ids (m-…) and its own in-page links
  if (tree === 'm') {
    for (const el of $$('[id]')) { const id = el.getAttribute('id'); if (!/^m-|^[dm]-c[nc]$/.test(id)) el.setAttribute('id', 'm-' + id); }
    for (const a of $$('a[href^="#"]')) { const id = a.getAttribute('href').slice(1); if (id) a.setAttribute('href', '#m-' + id); }
    for (const lab of $$('[aria-controls]')) lab.setAttribute('aria-controls', 'm-' + lab.getAttribute('aria-controls'));
  }
  // menu / sheet semantics (phone)
  for (const b of $$('[data-open-menu]')) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-haspopup', 'dialog'); if (L === 'en') b.setAttribute('aria-label', 'Menu'); }
  for (const b of $$('[data-close-menu]')) if (L === 'en') b.setAttribute('aria-label', 'Close');
  for (const m of $$('[data-menu], [data-sheet]')) { m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-hidden', 'true'); m.setAttribute('inert', ''); m.setAttribute('aria-label', L === 'en' ? 'Menu' : 'Меню'); }
  // closed layers are inert: nothing inside is focusable while aria-hidden (site.js lifts it on open)
  for (const m of root.querySelectorAll('[data-sheet-bg]')) m.setAttribute('inert', '');
  for (const b of $$('[data-open-sheet]')) { b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-haspopup', 'dialog'); }
  // decorative / runtime-only attributes
  for (const el of $$('[data-t], [data-tp]')) { el.removeAttribute('data-t'); el.removeAttribute('data-tp'); }
  for (const el of $$('[data-w]')) el.removeAttribute('data-w');
  for (const el of $$('[onclick], [onsubmit]')) { el.removeAttribute('onclick'); el.removeAttribute('onsubmit'); }

  top.setAttribute('data-v3', tree);
  return top.toString();
}

// ---------------------------------------------------------------- assets: CSS + JS
const fontsCss = read('src/v3/fonts.css');
const v3Css = read('src/v3/v3.css');
// never strip the space BEFORE ':' — in a selector it is the descendant combinator (`[data-v3] :is(a)` ≠ `[data-v3]:is(a)`)
const minCss = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/:\s+/g, ':').replace(/;}/g, '}').trim();

const A3D = assets3d(); // scripts/v3-3d.mjs: esbuild bundle + meshopt GLBs (desktop / phone)
function siteJs(lang) {
  const il = lang === 'en' ? 'en' : 'ua';
  const say = { desk: DICT.IU_SAY[il] || {}, mob: Object.assign({}, DICT.IU_SAY_M.ua, DICT.IU_SAY_M[il] || {}) };
  if (il === 'ua') say.mob = DICT.IU_SAY_M.ua;
  return read('src/v3/site.js').replace('__SAY__', JSON.stringify(say)).replace('__3D_BASE__', A3D.base).replace('__GLB_UNIT__', A3D.glb).replace('__GLB_UNIT_M__', A3D.glbM);
}

// ---------------------------------------------------------------- phase 2: write pages
for (const page of PAGES) {
  const p = byPath.get(page.path);
  if (!p) throw new Error('render-v3: no pages.json entry for ' + page.path);
  const alt = p.alt;
  const desk = cap[`home-d-${page.il}`], mob = cap[`home-m-${page.il}`];
  const dHtml = rewrite(desk.html, { tree: 'd', page, alt });
  const mHtml = rewrite(mob.html, { tree: 'm', page, alt });
  const hov = { ...desk.hov, ...mob.hov };
  const hovCss = Object.entries(hov).map(([c, rules]) => rules.map(r => `.${c}:${r.pseudo}{${r.body.replace(/;/g, ' !important;').replace(/(!important\s*)+!important/g, '!important')}}`).join('')).join('');
  const base = desk.base.replace(/font-family:"Onest"/g, 'font-family:"Onest","Onest Fallback"');

  const js = (await minify(siteJs(page.lang), { module: true, compress: { passes: 2 }, mangle: true })).code;
  const jsName = `v3.${page.lang}.${hash(js)}.js`;
  fs.mkdirSync('assets/js', { recursive: true });
  // stale bundles of earlier builds (same pattern as motion.*.js in render-design)
  for (const f of fs.readdirSync('assets/js')) if (f.startsWith(`v3.${page.lang}.`) && f !== jsName) fs.rmSync(path.join('assets/js', f));
  fs.writeFileSync(path.join('assets/js', jsName), js + '\n');

  // FAQ JSON-LD = the visible FAQ of both trees (phone and desktop ask different questions), footer accordions excluded
  const seenQ = new Set();
  const faq = [...parse(dHtml).querySelectorAll('details'), ...parse(mHtml).querySelectorAll('details')].filter(dt => !dt.closest('footer')).map(dt => ({ q: dt.querySelector('summary')?.text.replace(/\s+/g, ' ').replace(/\s*[+×]\s*$/, '').trim(), a: dt.childNodes.filter(n => n.rawTagName !== 'summary').map(n => n.text).join(' ').replace(/\s+/g, ' ').trim() })).filter(f => f.q && f.a && !seenQ.has(f.q) && seenQ.add(f.q));

  const critical = minCss(fontsCss) + minCss(base) + minCss(v3Css) + hovCss;
  const scripts = [GTM, GTAG, BOOT, SPEC];
  // LCP = the hero still: desktop (poster of the live mascot, built by iu-mascot.js) and phone (<picture> in the markup)
  const dPoster = (dHtml.match(/<iu-mascot[^>]*\beager\b[^>]*>/) || [''])[0].match(/poster="([^"]+)"/);
  const heroLinks = [
    dPoster ? `<link rel="preload" as="image" type="image/avif" imagesrcset="/assets/img/unit/${dPoster[1]}-360.avif 360w, /assets/img/unit/${dPoster[1]}.avif 720w" imagesizes="560px" media="(min-width: 820px)" fetchpriority="high">` : '',
    mHtml.includes('data-hero-static') ? heroPreload(mHtml.slice(mHtml.indexOf('data-hero-static')), { media: '(max-width: 819.98px)' }) : '',
  ].filter(Boolean).join('\n');
  const preFonts = [CORE_FONT]; // the Onest core subset (scripts/v3-fonts.mjs) renders the whole first screen, UK and EN
  const out = `<!DOCTYPE html>
<html lang="${page.lang}">
<head>
<meta charset="UTF-8">
${page.path === '/' ? '<meta name="facebook-domain-verification" content="d9jze8k10onpkr9cacq054iokfceic">\n' : ''}<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp(scripts.map(sha256))}">
<meta name="referrer" content="strict-origin-when-cross-origin">
${seoHead(p, { faq, ogImage: `/assets/img/og/${page.lang === 'en' ? 'en' : 'home'}.jpg` })}
<script>${BOOT}</script>
${preFonts.map(f => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<style>${critical}</style>
<script>${GTM}</script>
<script>${GTAG}</script>
<script type="speculationrules">${SPEC}</script>
</head>
<body>
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-WXZW3NHF" height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe></noscript>
<a class="iu-skip" href="#main">${page.lang === 'en' ? 'Skip to content' : 'Перейти до змісту'}</a>
<!--email_off-->
<div data-wide>${dHtml.trim()}</div>
<main data-narrow id="main">${mHtml.trim()}</main>
<!--/email_off-->
<script type="module" src="/assets/js/${jsName}"></script>
</body>
</html>
`;
  const file = page.path === '/' ? 'index.html' : page.path.slice(1) + 'index.html';
  fs.writeFileSync(file, fontStacks(out).replace(/[ \t]+$/gm, ''));
  console.log(`wrote ${file} (${(Buffer.byteLength(out) / 1024).toFixed(0)} KB, faq ${faq.length}, hover ${Object.keys(hov).length}, ${jsName})`);
}
