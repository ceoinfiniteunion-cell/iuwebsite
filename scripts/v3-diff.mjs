// Redesign v3 gate: section-by-section visual diff, prototype (design/v3/*.dc.html) vs the built page.
// Both sides are static: the prototype's behaviour scripts are stubbed, the site's bundle is blocked (no reveals,
// counters, typing). Regions whose content is different on purpose (3D mascot vs still, its CSS glow — on from the first
// frame on the site, script-lit in the prototype —, screenshot slots vs real
// screenshots) are masked on both sides; so are fixed bars. What is left — layout, type, colour — must match.
// Usage: node scripts/v3-diff.mjs [--site http://localhost:3100] [--out .cache/v3/diff] [--widths 390,768,1440]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { startServer } from './lib/design-server.mjs';
import { V3 } from './lib/capture-v3.mjs';
import { CASES } from './lib/cases-v3.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const SITE = arg('site', 'http://localhost:3100'), OUT = arg('out', '.cache/v3/diff');
const WIDTHS = arg('widths', '390,768,1440').split(',').map(Number);
const PAGES = [{ name: 'home', path: '/', mock: w => (w >= 820 ? 'Home Final.dc.html' : 'Home Final Mobile.dc.html') }];
fs.mkdirSync(OUT, { recursive: true });

const STUBS = /\/(iu-site|iu-mobile|iu-mascot|image-slot)\.js$/;
const FONTS = fs.readFileSync('src/v3/fonts.css', 'utf8');
// the same masking and freezing on both sides
const MASK = `iu-mascot,[data-hero-glow],image-slot,[data-still],picture,.iu-noshot,iframe,img[src*="europe-dots"]{visibility:hidden!important}
*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}
[data-reveal]{opacity:1!important;transform:none!important}`;

function transform(name, src) { // same content decisions as the build (capture-v3)
  let s = src.split('{{ show3d }}').join('{{ true }}').split('{{ sent }}').join('{{ false }}').split('{{ sysB }}').join('{{ false }}');
  if (name === 'Home Final.dc.html') {
    s = s.replace("['Transfer Kharkiv', 'Parrot School', 'Respect Car', 'Studentik', 'Motoman', 'TRUE Bar']", JSON.stringify(CASES.map(c => c.name)).replace(/"/g, "'"));
    s = s.split(' / 06</div>').join(' / 08</div>');
  }
  return s.replace('</head>', `<style>${FONTS.replace(/url\((['"]?)\//g, 'url($1/__site/')}</style></head>`);
}

async function sections(page, root) {
  await page.addStyleTag({ content: MASK });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => document.documentElement.classList.remove('js')); // static state: no scroll-driven dimming
  // fixed / sticky chrome (header, bars, fab) would land in every section shot
  await page.evaluate(() => { for (const e of document.querySelectorAll('body *')) { const p = getComputedStyle(e).position; if (p === 'fixed' || (p === 'sticky' && /^(HEADER|NAV)$/.test(e.tagName))) e.style.setProperty('visibility', 'hidden', 'important'); } });
  await page.waitForTimeout(300);
  return page.$$(`${root} section, ${root} footer`).then(async els => {
    const out = [];
    // top-level, laid out and visible (the menu / sheet dialogs are hidden sections)
    for (const e of els) if (await e.evaluate(x => !x.parentElement.closest('section') && x.getBoundingClientRect().height > 40 && x.checkVisibility({ visibilityProperty: true, opacityProperty: true }))) out.push(e);
    return out;
  });
}

function compare(a, b, diff) {
  const [wa, ha] = execFileSync('magick', ['identify', '-format', '%w %h', a]).toString().split(' ').map(Number);
  const [wb, hb] = execFileSync('magick', ['identify', '-format', '%w %h', b]).toString().split(' ').map(Number);
  const w = Math.min(wa, wb), h = Math.min(ha, hb);
  let ae;
  try { ae = execFileSync('magick', ['compare', '-metric', 'AE', '-fuzz', '6%', `${a}[${w}x${h}+0+0]`, `${b}[${w}x${h}+0+0]`, diff], { stdio: ['ignore', 'pipe', 'pipe'] }).toString(); }
  catch (e) { ae = (e.stderr || '').toString(); } // compare exits 1 when images differ
  const px = parseFloat(ae) || 0;
  // a height mismatch is a diff too: count the missing rows as fully different
  const extra = Math.abs(ha - hb) * Math.max(wa, wb);
  return { pct: +(100 * (px + extra) / (Math.max(wa, wb) * Math.max(ha, hb))).toFixed(2), dh: hb - ha, w: wa, h: ha };
}

const srv = await startServer(V3, { transform });
// --site self: serve the built site from this process (qa.mjs runs us synchronously, its own server can't answer)
const own = SITE === 'self' ? await startServer(process.cwd()) : null;
const SITE_URL = own ? `http://127.0.0.1:${own.port}` : SITE;
const browser = await chromium.launch();
const report = [];
try {
  for (const pg of PAGES) for (const W of WIDTHS) {
    const H = W < 820 ? 844 : 900;
    const shots = {};
    for (const side of ['mock', 'site']) {
      const ctx = await browser.newContext({ viewport: { width: W, height: H }, reducedMotion: 'reduce' });
      // site: markup + CSS only — its behaviour bundle and tag manager never load (inline boot only sets html.js)
      if (side === 'site') await ctx.route(/\/assets\/(js|3d)\/|googletagmanager|google-analytics/, r => r.abort());
      if (side === 'mock') {
        await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
        await ctx.route(STUBS, r => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
        await ctx.route(/\/__site\//, r => r.fulfill({ path: path.resolve(new URL(r.request().url()).pathname.replace('/__site/', '')) }));
      }
      const page = await ctx.newPage();
      if (side === 'mock') {
        await page.goto(`http://127.0.0.1:${srv.port}/${encodeURIComponent(pg.mock(W))}`);
        await page.waitForSelector('.sc-host section', { state: 'attached', timeout: 30000 });
      } else await page.goto(SITE_URL + pg.path, { waitUntil: 'load' });
      const els = await sections(page, side === 'mock' ? '.sc-host' : (W < 820 ? '[data-v3=m]' : '[data-v3=d]'));
      shots[side] = [];
      for (const [i, e] of els.entries()) {
        const f = path.join(OUT, `${pg.name}-${W}-${String(i).padStart(2, '0')}-${side}.png`);
        const bb = await e.evaluate(x => { const r = x.getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: document.documentElement.clientWidth, height: Math.round(r.height) }; });
        await page.screenshot({ path: f, fullPage: true, clip: bb, animations: 'disabled', timeout: 20000 });
        shots[side].push({ f, id: await e.evaluate(x => x.id || x.tagName.toLowerCase()) });
      }
      await ctx.close();
    }
    const n = Math.max(shots.mock.length, shots.site.length);
    if (shots.mock.length !== shots.site.length) console.log(`! ${pg.name} ${W}: ${shots.mock.length} sections in the prototype, ${shots.site.length} on the site`);
    for (let i = 0; i < n; i++) {
      const m = shots.mock[i], s = shots.site[i];
      if (!m || !s) { report.push({ page: pg.name, W, i, id: (m || s).id, pct: 100, note: 'missing' }); continue; }
      const r = compare(m.f, s.f, path.join(OUT, `${pg.name}-${W}-${String(i).padStart(2, '0')}-diff.png`));
      report.push({ page: pg.name, W, i, id: s.id.replace(/^m-/, ''), ...r });
    }
  }
} finally { await browser.close(); srv.close(); own?.close(); }
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
for (const r of report) console.log(`${r.page} ${String(r.W).padStart(4)} #${String(r.i).padStart(2)} ${r.id.padEnd(14)} ${String(r.pct).padStart(6)}%  ${r.dh ? 'Δh ' + r.dh + 'px' : ''}${r.note || ''}`);

// Gate (--gate): every section ≤ 0.5 %, except the deliberate deviations listed in REDESIGN_REPORT.md
// («Отступления от макета»): consent line under the form, extra footer links, real cases / facts. Their ceiling is
// the value accepted at the v3 merge + a small margin, so a new regression inside them still fails.
if (process.argv.includes('--gate')) {
  const ALLOW = { contact: 5.5, footer: 21, cases: 3, section: 11 };
  const bad = report.filter(r => r.pct > (r.W >= 820 || r.id === 'contact' || r.id === 'footer' ? ALLOW[r.id] ?? 0.5 : 0.5));
  for (const r of bad) console.log(`FAIL ${r.page} ${r.W} #${r.i} ${r.id}: ${r.pct}% > allowed`);
  console.log(bad.length ? `v3 visual gate: ${bad.length} section(s) over the limit` : 'v3 visual gate: OK');
  if (bad.length) process.exitCode = 1;
}
