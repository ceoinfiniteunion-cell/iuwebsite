// Tiny static server for the design/ prototypes (Design Components runtime).
// Optionally rewrites the *.dc.html templates on the fly (see transformTemplate).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.ico': 'image/x-icon', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.avif': 'image/avif', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2',
};

// Content fixes applied to design/content/*.json when the site is built (the design sources stay untouched — they are
// re-synced from the design drop). Each fix repairs data scraped from the old site that the Page prototype's generic
// renderer mis-reads. Returns the patched object; `log` receives one line per change.
const PAD = i => String(i).padStart(2, '0');
// "03SaaS & web appsMVP · Dashboards" → title|description: the LAST glue point (a capital letter stuck to the previous
// word) before the first " · " — the prototype split at the FIRST one ("Saa | S & web apps", "Tik | Tok Ads").
function glueSplit(s) {
  const head = s.includes(' · ') ? s.slice(0, s.indexOf(' · ')) : s;
  const up = c => /[A-ZА-ЯІЇЄҐ$«]/u.test(c), low = c => /[a-zа-яіїєґ0-9?!.)%’'»]/u.test(c);
  let at = -1;
  for (let i = 1; i < head.length; i++) {
    const a = head[i - 1], c = head[i];
    if (!up(c) || /\s/.test(a)) continue;
    if (low(a) || (up(a) && /[a-zа-яіїєґ]/u.test(head[i + 1] || ''))) at = i;
  }
  return at > 0 ? s.slice(0, at) + '‖' + s.slice(at) : s;
}
export function fixContent(name, d, log = () => {}) {
  if (!d || !Array.isArray(d.blocks)) return d;
  const blocks = [];
  for (const b of d.blocks) {
    let items = b.items || [];
    // 1. "04 / 08"-style section counters were caught by the card-number rule and stuck to the first card ("04 Form")
    if (items.some(it => it.role === 'snum')) { items = items.filter(it => it.role !== 'snum'); log(`${name}#${b.id}: section counter dropped`); }
    // 2. numbered list rows scraped glued: give the renderer an explicit title/description split
    for (const it of items) if (it.k === 'list') it.items = (it.items || []).map(x => {
      const s = typeof x === 'string' ? x : x.text; const m = /^(\d{2})(\S.*)$/u.exec(s || '');
      if (!m || s.includes('‖')) return x;
      const t = m[1] + glueSplit(m[2]); if (t === s) return x;
      log(`${name}#${b.id}: "${s}" → "${t.replace('‖', ' | ')}"`);
      return typeof x === 'string' ? t : { ...x, text: t };
    });
    // 3. an H2 repeating the page H1 (EN home "Web development agency in Ukraine" twice) → the section label
    const h1 = String(d.h1 || '').trim().toLowerCase();
    if (h1 && b.type !== 'hero') for (const it of items) if (it.k === 'h' && it.level <= 2 && it.text.trim().toLowerCase() === h1) {
      const lab = items.find(x => x.role === 'slabel'); if (lab) { log(`${name}#${b.id}: H2 duplicated the H1 → "${lab.text}"`); it.text = lab.text; b.heading = lab.text; }
    }
    // 4. tech stack: pipeline nodes → numbered steps 01–05 (tiles), the highlight → a paragraph, the tags
    //    ("Next.js / React · fast websites…") → their own cards with name + description
    if (b.type === 'tech-stack' && items.some(it => /stack-node__name/.test(it.role || ''))) {
      const nodes = items.filter(it => /stack-node__name/.test(it.role || ''));
      const tags = items.filter(it => /stack-tag/.test(it.role || ''));
      const rest = items.filter(it => !/stack-node__name|stack-tag|stack-highlight/.test(it.role || '') && it.k !== 'decor');
      const hl = items.filter(it => /stack-highlight/.test(it.role || '')).map(it => ({ k: 'text', text: it.text }));
      items = [...rest, ...hl, ...nodes.flatMap((it, i) => [{ k: 'text', text: PAD(i + 1), role: 'step-n' }, { k: 'text', text: it.text, role: 'node-name' }])];
      blocks.push({ ...b, items });
      // "Railway · Cloudflare · hosting, CDN and protection": the description is the LAST segment
      const tech = t => { const seg = t.text.split(' · '); const ds = seg.length > 1 ? seg.pop() : ''; return [{ k: 'text', text: seg.join(' · '), role: 'tech-name' }, { k: 'text', text: ds, role: 'tech-desc' }]; };
      if (tags.length) blocks.push({ type: 'content', id: (b.id || 'stack') + '-tech', heading: d.lang === 'en' ? 'Our stack' : 'Наш стек', items: [{ k: 'h', level: 2, text: d.lang === 'en' ? 'Our stack' : 'Наш стек' }, ...tags.flatMap(tech)] });
      log(`${name}#${b.id}: pipeline → ${nodes.length} numbered steps, ${tags.length} tech cards`);
      continue;
    }
    // 5. "featured projects" (gs-*): one card per project, linked to its own case / site instead of #contact
    if (items.some(it => it.role === 'gs-title')) {
      const out = []; let cur = null;
      for (const it of items) {
        if (it.role === 'gs-num') { cur = { k: 'card-link', items: [] }; out.push(cur); continue; }
        if (!cur) { out.push(it); continue; }
        if (it.role === 'gs-title') cur.items.push({ k: 'h', level: 3, text: it.text });
        else if (it.role === 'gs-badge') cur.items.push({ k: 'text', text: it.text, role: 'tag' });
        else if (it.role === 'gs-desc' || it.role === 'gs-stats') cur.items.push({ k: 'text', text: it.text, role: 'p-desc' });
        else if (it.k === 'link' && !cur.href) cur.href = it.href;
        else if (it.k !== 'link') cur.items.push(it);
      }
      items = out; log(`${name}#${b.id}: ${out.filter(x => x.k === 'card-link').length} project cards with their own links`);
    }
    // 6. two "directions" (IT Development / Digital Marketing) in one block: the renderer keeps one H2 per block, so
    //    the second heading vanished and both lists merged — one block per direction
    if (items.filter(it => it.role === 'dir-label').length > 1) {
      let cur = null, i = 0;
      for (const it of items) {
        if (it.role === 'dir-label') { cur = { ...b, id: (b.id || 'dir') + (i ? '-' + (i + 1) : ''), heading: '', items: [] }; blocks.push(cur); i++; }
        if (cur) cur.items.push(it);
      }
      for (const nb of blocks.slice(-i)) nb.heading = (nb.items.find(x => x.k === 'h') || {}).text || '';
      log(`${name}#${b.id}: split into ${i} direction blocks`);
      continue;
    }
    blocks.push({ ...b, items });
  }
  return { ...d, blocks };
}

export function startServer(dir, { transform, content } = {}) {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let rel = decodeURIComponent(u.pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(dir, rel);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('404'); return; }
    let body = fs.readFileSync(file);
    if (transform && file.endsWith('.dc.html')) body = Buffer.from(transform(path.basename(file), body.toString('utf8'), u));
    if (content && /[\\/]content[\\/][^\\/]+\.json$/.test(file)) body = Buffer.from(JSON.stringify(content(path.basename(file, '.json'), JSON.parse(body.toString('utf8')))));
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, close: () => srv.close() })));
}

// Guards that stop the prototype's own animation/setup code so the DOM is the pure render result.
// mode 'baseline' = only guards (layout exactly as the prototype renders at the current width);
// mode 'ssg'      = guards + width-independent markup (narrow-only / wide-only variants rendered side by side
//                   with data-wide / data-narrow markers; CSS media queries pick the right one).
export function transformTemplate(name, src, mode) {
  let s = src;
  const guard = 'if (window.__SSG) return;';
  s = s.replace(/\n  setup\(\) \{/, `\n  setup() { ${guard}`);
  s = s.replace(/\n  frame\(t(, force)?\) \{/, m => `${m} ${guard}`);
  if (/404/.test(name)) s = s.replace('componentDidMount() {', `componentDidMount() { ${guard}`);
  if (/Home/.test(name)) {
    s = s.replace('setTimeout(tick, 16);\n    setTimeout(() => this.setState({ glbReady: true }), 6500);', 'if (!window.__SSG) { setTimeout(tick, 16); setTimeout(() => this.setState({ glbReady: true }), 6500); }');
    s = s.replace("import('./iu-snake.js').then", "(window.__SSG ? new Promise(() => {}) : import('./iu-snake.js')).then");
  }
  if (/Page/.test(name)) {
    s = s.replace("if (gc && !this.glyph) import(", "if (gc && !this.glyph && !window.__SSG) import(");
    // prototype bug: norm() keeps only the first H2 of a block, so a 'portfolio-grid' with one H2 per project
    // lost half of the projects (EN portfolio: 4 of 8). Every H2 of that block is a project card.
    s = s.replace("if (it.k === 'h') { if (it.level <= 2) { if (!v.h) v.h = it.text; }", "if (it.k === 'h') { if (it.level <= 2 && b.type !== 'portfolio-grid') { if (!v.h) v.h = it.text; }");
    s = s.replace("label: '', h: b.heading || '',", "label: '', h: b.type === 'portfolio-grid' ? '' : (b.heading || ''),");
  }
  if (mode !== 'ssg') return s;

  // ---- mobile values that the prototype computes in px from innerHeight/innerWidth at load (DESIGN_SYSTEM §8.1) ----
  // Static HTML can't know the device's height, so they become CSS expressions on --vh0 (= innerHeight/100 in px,
  // set in <head> before first paint and only updated when the WIDTH changes — same rule as state.vh).
  const must = (from, to) => { if (!s.includes(from)) throw new Error(`design-server: pattern not found in ${name}: ${from}`); s = s.split(from).join(to); };
  // Page: the back link is desktop-only (hasBack = !!back && !n) — keep it in both captures, data-wide hides it
  if (/Page/.test(name)) {
    must('hasBack: !!back && !n', 'hasBack: !!back');
    // fixContent() marks title|description of scraped list rows with U+2016 — honour it before the heuristic
    must('    const m = s.match(/^(.{2,90}?', '    { const k = s.indexOf("\\u2016"); if (k > 0) return { n, t: s.slice(0, k), d: s.slice(k + 1) }; }\n    const m = s.match(/^(.{2,90}?');
  }
  if (/Home/.test(name)) {
    must("heroH: n ? Math.round(vh * 1.38) + 'px'", "heroH: n ? 'calc(var(--vh0) * 138)'");
    must("vh100: n ? vh + 'px'", "vh100: n ? 'calc(var(--vh0) * 100)'");
    must("pfH: n ? Math.round(vh * (this.state.pfN * .74 + .6)) + 'px'", "pfH: n ? 'calc(var(--vh0) * ' + Math.round((this.state.pfN * .74 + .6) * 100) + ')'");
    // stH = (vh − 100 − 2vh)·1.2/2.2 → site card = min(86vw, stH·.9·16/11), bot phone = min(56vw, stH·.92·9/15)
    must("pfSiteW: n ? Math.round(Math.min(vw * .86, stH * .9 * 16 / 11)) + 'px'", "pfSiteW: n ? 'min(86vw, calc((var(--vh0) * 98 - 100px) * .71405))'");
    must("pfBotW: n ? Math.round(Math.min(vw * .56, stH * .92 * 9 / 15)) + 'px'", "pfBotW: n ? 'min(56vw, calc((var(--vh0) * 98 - 100px) * .30109))'");
    // ambient FX (cursor glow + grain) are desktop-only → keep in markup, hidden < 820px
    must('<sc-if value="{{ fxDesk }}" hint-placeholder-val="{{ true }}">', '<sc-if value="{{ true }}" hint-placeholder-val="{{ true }}">');
    must('<div id="spot" style=', '<div id="spot" data-wide style=');
    must('<div id="grain" style=', '<div id="grain" data-wide style=');
  }

  // ---- width-independent markup ----
  // <sc-if value="{{ wide }}"><tag …>  →  always rendered, tag marked data-wide (hidden < 820px by CSS)
  s = s.replace(/<sc-if value="\{\{ (wide|narrow) \}\}" hint-placeholder-val="\{\{ (?:true|false) \}\}">(\s*)<(\w+)/g,
    (m, w, ws, tag) => `<sc-if value="{{ true }}" hint-placeholder-val="{{ true }}">${ws}<${tag} data-${w}`);
  // Page: back link is wide-only (hasBack = !!back && !narrow) → render when a back link exists
  s = s.replace('<sc-if value="{{ hasBack }}" hint-placeholder-val="{{ false }}"><a ', '<sc-if value="{{ hasBack }}" hint-placeholder-val="{{ false }}"><a data-wide ');
  // Page: nav CTA text on wide, arrow on narrow
  s = s.replace('{{ navCta }}</a>', '<span data-wide>{{ navCta }}</span><span data-narrow>→</span></a>');
  // Home portfolio grid + project bullet lists (pfCols/pfRows/pfUl depend on narrow)
  s = s.replace(/<(\w+)([^>]*?)grid-template-columns:\{\{ pfCols \}\};grid-template-rows:\{\{ pfRows \}\};/,
    '<$1 data-pf-grid$2grid-template-columns:minmax(0,1.55fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr);');
  s = s.replace(/<(\w+)([^>]*?)display:\{\{ pfUl \}\}/g, '<$1 data-pf-ul$2display:grid');
  // Home full-screen menu (closed by default, toggled by motion.js)
  s = s.replace(/<div style="([^"]*?)visibility:\{\{ menuVis \}\};transform:\{\{ menuT \}\};/, '<div id="iu-menu" data-menu style="$1visibility:hidden;transform:translateY(-101%);');
  s = s.replace(/<button ((?:data-narrow )?)onClick="\{\{ toggleMenu \}\}" aria-label="Меню"/, '<button $1data-menu-toggle aria-expanded="false" aria-controls="iu-menu" onClick="{{ toggleMenu }}" aria-label="Меню"');
  s = s.replace(/<button onClick="\{\{ toggleMenu \}\}" aria-label="Закрити меню"/, '<button data-menu-close onClick="{{ toggleMenu }}" aria-label="Закрити меню"');
  s = s.replace(/<a ([^>]*?)onClick="\{\{ closeMenu \}\}"/g, '<a data-menu-link $1onClick="{{ closeMenu }}"');
  // success message of lead forms: always in DOM, hidden until sent
  s = s.replace(/<sc-if value="\{\{ sent \}\}" hint-placeholder-val="\{\{ false \}\}"><div /g, '<sc-if value="{{ true }}" hint-placeholder-val="{{ true }}"><div data-sent role="status" ');
  s = s.replace(/<form ([^>]*?)onSubmit=/g, '<form data-lead $1onSubmit=');
  // Home preloader: hooks for motion.js
  s = s.replace(/<div style="([^"]*?)clip-path:\{\{ loaderClip \}\};/, '<div id="loader" data-loader style="$1clip-path:inset(0 0 0 0);');
  s = s.replace(/<span aria-hidden="true" style="([^"]*?)clip-path:inset\(0 \{\{ loaderInv \}\} 0 0\);/, '<span data-ld-fill aria-hidden="true" style="$1clip-path:inset(0 100% 0 0);');
  s = s.replace(/<div style="([^"]*?)width:\{\{ loaderW \}\};/, '<div data-ld-bar style="$1width:0%;');
  s = s.replace('<span>• {{ loaderStatus }}</span>', '<span>• <span data-ld-st>{{ loaderStatus }}</span></span>');
  s = s.replace('{{ loaderLat }}° N', '<span data-ld-lat>{{ loaderLat }}</span>° N').replace('{{ loaderLon }}° E', '<span data-ld-lon>{{ loaderLon }}</span>° E');
  s = s.replace('{{ loaderPct }}%', '<span data-ld-pct>{{ loaderPct }}</span>%');
  return s;
}
