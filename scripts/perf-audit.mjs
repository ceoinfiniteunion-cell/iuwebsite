// Performance audit of every page template, UK + EN, against a production-like local server (Brotli, immutable hashed
// assets — scripts/lib/perf-server.mjs). One Chrome at a time, closed after each part.
//
//   node scripts/perf-audit.mjs --out=docs/perf/after [--only=lh,film,inp] [--paths=/,/en/] [--runs=3]
//
//   lh    Lighthouse mobile + desktop, median run (by performance score) of --runs; analytics blocked like LHCI
//   film  Playwright + CDP throttling, 390×844 @2x phone: "slow4g" (150 ms RTT, 1.6 Mbit/s, CPU 4×) and "fast3g"
//         (562 ms RTT, 1.44 Mbit/s, CPU 6×) + desktop 1440 slow4g for the homes. Screencast → filmstrip (0–5 s),
//         hero readiness (h1 + mascot still regions stable vs the final frame), blank hero frames, "flashes"
//         (a region that was ready and changes again), layout shifts, long tasks, LCP element, page weight by type
//         (before load / by 6 s), render-blocking resources, when analytics was requested, waterfall
//   inp   Event Timing under CPU 4× (phone) / 1× (desktop): burger open/close, FAQ, form typing, chip, CTA, language
//
// Writes <out>/{lh.json,film.json,inp.json,summary.md} and <out>/film/<profile>-<page>.jpg (filmstrips).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { startPerfServer } from './lib/perf-server.mjs';

const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=') || d;
const OUT = arg('out', 'docs/perf/now');
const ONLY = new Set(arg('only', 'lh,film,inp').split(','));
const RUNS = +arg('runs', 3);
export const TEMPLATES = ['/', '/services/websites/', '/pricing/', '/portfolio/', '/blog/', '/blog/skilky-koshtuye-sayt-2026/', '/services/privacy/', '/404.html',
  '/en/', '/en/services/websites/', '/en/pricing/', '/en/portfolio/', '/en/services/privacy/'];
const PATHS = arg('paths', '') ? arg('paths').split(',') : TEMPLATES;
const ANALYTICS = /googletagmanager|google-analytics|doubleclick|googleadservices|google\.com\/(pagead|rmkt|ccm)|sentry-cdn|clarity\.ms|connect\.facebook/;
const slug = p => (p.replace(/^\/|\/$/g, '').replace(/[^a-z0-9]+/gi, '-') || 'home');
const med = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
fs.mkdirSync(path.join(OUT, 'film'), { recursive: true });
// --base=https://… measures a deployed site instead of the local prod-like server
const site = arg('base') ? null : await startPerfServer(process.cwd());
const BASE = arg('base') ? arg('base').replace(/\/$/, '') : `http://127.0.0.1:${site.port}`;
const save = (f, d) => fs.writeFileSync(path.join(OUT, f), JSON.stringify(d, null, 1) + '\n');
const load = f => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch { return null; } };

/* ------------------------------------------------------------------ Lighthouse */
async function runLighthouse() {
  const { default: lighthouse } = await import('lighthouse');
  const { default: desktopConfig } = await import('lighthouse/core/config/desktop-config.js');
  const cl = await import('chrome-launcher');
  const chrome = await cl.launch({ chromeFlags: ['--headless=new', '--disable-gpu'] });
  const rows = load('lh.json') || {};
  try {
    for (const form of ['mobile', 'desktop']) for (const p of PATHS) {
      const runs = [];
      for (let i = 0; i < RUNS; i++) {
        const flags = { port: chrome.port, logLevel: 'error', onlyCategories: ['performance', 'accessibility', 'best-practices', 'seo'], blockedUrlPatterns: ['*googletagmanager.com*', '*google-analytics.com*', '*doubleclick.net*', '*googleadservices.com*', '*google.com/pagead*', '*google.com/rmkt*', '*google.com/ccm*', '*sentry-cdn.com*'] };
        if (/404/.test(p)) flags.skipAudits = ['is-crawlable'];
        const r = await lighthouse(BASE + p, flags, form === 'desktop' ? desktopConfig : undefined);
        const L = r.lhr, a = id => L.audits[id]?.numericValue ?? null, sc = k => Math.round((L.categories[k]?.score || 0) * 100);
        const reqs = L.audits['network-requests']?.details?.items || [];
        const by = t => reqs.filter(q => q.resourceType === t).reduce((s, q) => s + (q.transferSize || 0), 0);
        runs.push({ perf: sc('performance'), a11y: sc('accessibility'), bp: sc('best-practices'), seo: sc('seo'),
          lcp: Math.round(a('largest-contentful-paint')), fcp: Math.round(a('first-contentful-paint')), si: Math.round(a('speed-index')),
          tbt: Math.round(a('total-blocking-time')), cls: +(a('cumulative-layout-shift') || 0).toFixed(3),
          kb: Math.round(reqs.reduce((s, q) => s + (q.transferSize || 0), 0) / 1024), jsKb: Math.round(by('Script') / 1024) });
      }
      const m = [...runs].sort((x, y) => x.perf - y.perf || y.lcp - x.lcp)[runs.length >> 1];
      rows[`${form} ${p}`] = { ...m, lcpRuns: runs.map(r => r.lcp) };
      console.log(`lh ${form.padEnd(7)} ${p.padEnd(40)} perf ${m.perf} LCP ${m.lcp} (${runs.map(r => r.lcp).join('/')}) CLS ${m.cls} TBT ${m.tbt} ${m.kb} KB (JS ${m.jsKb})`);
      save('lh.json', rows);
    }
  } finally { await chrome.kill(); }
}

/* ------------------------------------------------------------------ filmstrip + waterfall */
const PROFILES = {
  slow4g: { latency: 150, down: 1.6e6 / 8, up: 750e3 / 8, cpu: 4 },
  fast3g: { latency: 562.5, down: 1.44e6 / 8, up: 675e3 / 8, cpu: 6 },
};
const SAMPLE = 100, SPAN = 5000, TAIL = 6000; // ms
const GW = 98, GH = 211; // analysis grid for a 390×844 frame (÷4)

function gray(file, w, h) { // → Uint8Array w*h, via ImageMagick
  return new Uint8Array(execFileSync('magick', [file, '-resize', `${w}x${h}!`, '-colorspace', 'gray', '-depth', '8', 'gray:-'], { maxBuffer: 1 << 24 }));
}
function regionDiff(a, b, w, r) { // share of pixels in rect r (grid coords) differing by > 24 levels
  let n = 0, d = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { n++; if (Math.abs(a[y * w + x] - b[y * w + x]) > 24) d++; }
  return n ? d / n : 0;
}
function regionStd(a, w, r) {
  let n = 0, s = 0, s2 = 0;
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { const v = a[y * w + x]; n++; s += v; s2 += v * v; }
  return n ? Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) : 0;
}

async function filmOne(browser, p, prof, desktop) {
  const P = PROFILES[prof];
  const W = desktop ? 1440 : 390, H = desktop ? 900 : 844;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: desktop ? 1 : 2, isMobile: !desktop, hasTouch: !desktop, serviceWorkers: 'block',
    userAgent: desktop ? undefined : 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' });
  await ctx.addInitScript(() => {
    const W = window; W.__pf = { lcp: [], ls: [], lt: [], fonts: null };
    try {
      new PerformanceObserver(l => l.getEntries().forEach(e => W.__pf.lcp.push({ t: Math.round(e.startTime), size: e.size, url: (e.url || '').split('/').pop(),
        el: e.element ? (e.element.tagName + (e.element.id ? '#' + e.element.id : '') + ' ' + (e.element.textContent || '').trim().slice(0, 30)) : '' }))).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(l => l.getEntries().forEach(e => { if (!e.hadRecentInput) W.__pf.ls.push({ t: Math.round(e.startTime), v: +e.value.toFixed(4), src: (e.sources || []).map(s => s.node ? (s.node.nodeName + '.' + String(s.node.className || s.node.id || '').slice(0, 30)) : '?').join(' ') }); })).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver(l => l.getEntries().forEach(e => W.__pf.lt.push({ t: Math.round(e.startTime), d: Math.round(e.duration) }))).observe({ type: 'longtask', buffered: true });
      document.fonts && document.fonts.ready.then(() => { W.__pf.fonts = Math.round(performance.now()); });
    } catch (e) { /* old engine */ }
  });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: P.latency, downloadThroughput: P.down, uploadThroughput: P.up });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: P.cpu });
  // analytics: never fetched in the lab, but record WHEN the page asked for it
  const analytics = [];
  await page.route(ANALYTICS, r => { analytics.push({ url: r.request().url().split('?')[0].replace(/^https?:\/\//, ''), wall: Date.now() }); r.abort(); });
  const net = new Map(); let t0mono = null;
  cdp.on('Network.requestWillBeSent', e => { if (t0mono === null) t0mono = e.timestamp; net.set(e.requestId, { url: e.request.url.replace(BASE, ''), type: e.type, prio: e.request.initialPriority, start: e.timestamp }); });
  cdp.on('Network.responseReceived', e => { const r = net.get(e.requestId); if (r) { r.status = e.response.status; r.mime = e.response.mimeType; } });
  cdp.on('Network.loadingFinished', e => { const r = net.get(e.requestId); if (r) { r.end = e.timestamp; r.bytes = e.encodedDataLength; } });
  const frames = [];
  const dir = path.join(OUT, 'film', '.frames', `${prof}${desktop ? '-d' : ''}-${slug(p)}`);
  fs.mkdirSync(dir, { recursive: true });
  cdp.on('Page.screencastFrame', e => { frames.push({ ts: e.metadata.timestamp * 1000, data: e.data }); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const wall0 = Date.now();
  let loadAt = null;
  page.once('load', () => { loadAt = Date.now() - wall0; });
  await page.goto(BASE + p, { waitUntil: 'commit', timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(TAIL);
  await cdp.send('Page.stopScreencast').catch(() => {});
  const info = await page.evaluate(() => {
    const vis = el => el && el.getBoundingClientRect().width > 0 && el.checkVisibility();
    const pick = s => [...document.querySelectorAll(s)].find(vis);
    // hero title: the visible h1, or (desktop home, whose h1 lives in the phone tree) the biggest text in the first screen
    const h1 = pick('h1') || [...document.querySelectorAll('div,span,p,h2')].filter(el => vis(el) && el.getBoundingClientRect().top < innerHeight * 0.6 && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()))
      .sort((a, b) => parseFloat(getComputedStyle(b).fontSize) - parseFloat(getComputedStyle(a).fontSize))[0];
    const stage = pick('[data-hero-static]') || pick('#top iu-mascot') || pick('#m-top picture') || pick('[data-hero-stage]');
    const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    const rb = performance.getEntriesByType('resource').filter(e => e.renderBlockingStatus === 'blocking').map(e => e.name.replace(location.origin, ''));
    const nav = performance.getEntriesByType('navigation')[0];
    return { pf: window.__pf, h1: r(h1), stage: r(stage), stageTag: stage ? stage.tagName.toLowerCase() : null, rb,
      origin: performance.timeOrigin, dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), html: document.documentElement.className };
  }).catch(e => ({ err: String(e) }));
  await ctx.close();

  // ----- frames → samples every 100 ms (latest frame at or before t)
  const navWall = info.origin || wall0; // screencast timestamps are epoch-based: align them to the navigation start
  const firstFrameOffset = frames.length ? frames[0].ts - navWall : 0;
  const samples = [];
  for (let t = 0; t <= TAIL; t += SAMPLE) {
    const f = frames.filter(fr => fr.ts - navWall <= t).pop();
    samples.push({ t, f });
  }
  const files = [];
  for (const s of samples) {
    if (!s.f) { files.push(null); continue; }
    const fn = path.join(dir, `${String(s.t).padStart(5, '0')}.jpg`);
    if (!fs.existsSync(fn)) fs.writeFileSync(fn, Buffer.from(s.f.data, 'base64'));
    files.push(fn);
  }
  const gw = desktop ? 180 : GW, gh = desktop ? 112 : GH, sx = gw / W, sy = gh / H;
  const grid = files.map(f => (f ? gray(f, gw, gh) : null));
  const fin = grid[grid.length - 1];
  const R = b => b && { x: Math.max(0, Math.floor(b.x * sx)), y: Math.max(0, Math.floor(b.y * sy)), w: Math.min(gw - Math.max(0, Math.floor(b.x * sx)), Math.ceil(b.w * sx)), h: Math.max(1, Math.min(gh - Math.max(0, Math.floor(b.y * sy)), Math.ceil(b.h * sy))) };
  const rH1 = R(info.h1), rStage = info.stage && info.stage.y < H ? R({ ...info.stage, h: Math.min(info.stage.h, H - info.stage.y) }) : null;
  const rView = { x: 0, y: 0, w: gw, h: gh };
  const series = (r) => grid.map(g => (g && fin && r ? regionDiff(g, fin, gw, r) : 1));
  const ready = (s, tol) => { let k = s.length - 1; while (k > 0 && s[k - 1] <= tol) k--; return samples[k].t; };
  const flashes = (s, tol) => { let n = 0, was = false; for (const v of s) { if (v <= tol) was = true; else if (was && v > tol * 3) { n++; was = false; } } return n; };
  const dView = series(rView), dH1 = series(rH1), dStage = series(rStage);
  const finStd = rStage && fin ? regionStd(fin, gw, rStage) : 0;
  const firstPaint = samples.find((s, i) => grid[i] && regionStd(grid[i], gw, rView) > 6)?.t ?? null;
  // hero stage empty AFTER the page has painted (before first paint the whole screen is blank — counted as firstPaint)
  const blankStage = rStage && firstPaint !== null ? samples.filter((s, i) => s.t >= firstPaint && grid[i] && regionStd(grid[i], gw, rStage) < finStd * 0.35).map(s => s.t) : [];
  const tH1 = rH1 ? ready(dH1, 0.04) : null, tStage = rStage ? ready(dStage, 0.06) : null;
  // filmstrip: 0 … 5 s every 250 ms
  const strip = samples.filter(s => s.t <= SPAN && s.t % 250 === 0);
  const stripFiles = strip.map(s => files[samples.indexOf(s)]);
  const out = path.join(OUT, 'film', `${prof}${desktop ? '-desktop' : ''}-${slug(p)}.jpg`);
  const tiles = stripFiles.map((f, i) => ['-label', `${(strip[i].t / 1000).toFixed(2)}s`, f || 'xc:white']).flat();
  try {
    execFileSync('magick', ['montage', '-font', '/System/Library/Fonts/Supplemental/Arial.ttf', ...tiles, '-tile', `${desktop ? 7 : 11}x`, '-geometry', desktop ? '360x225+4+4' : '130x281+3+3', '-pointsize', '13', '-background', '#eeeeee', '-quality', '72', out]);
  } catch (e) { console.warn('montage', e.message.slice(0, 120)); }
  fs.rmSync(dir, { recursive: true, force: true });

  // ----- network
  const reqs = [...net.values()].filter(r => r.end).map(r => ({ ...r, s: Math.round((r.start - t0mono) * 1000), e: Math.round((r.end - t0mono) * 1000) }));
  const cat = r => /\.woff2/.test(r.url) ? 'font' : r.type === 'Document' ? 'html' : r.type === 'Stylesheet' ? 'css' : r.type === 'Script' ? 'js' : /\.glb|\/3d\//.test(r.url) ? '3d' : r.type === 'Image' || /\.(avif|webp|png|jpe?g|svg|gif)/.test(r.url) ? 'img' : 'other';
  const weigh = rs => rs.reduce((o, r) => { const c = cat(r); o[c] = (o[c] || 0) + (r.bytes || 0); o.total = (o.total || 0) + (r.bytes || 0); return o; }, {});
  const kb = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +(v / 1024).toFixed(1)]));
  const lt = (info.pf?.lt || []);
  return {
    page: p, profile: prof + (desktop ? '-desktop' : ''), strip: path.relative(OUT, out),
    firstPaint, h1Ready: tH1, stageReady: tStage, heroReady: Math.max(tH1 || 0, tStage || 0) || null, viewReady: ready(dView, 0.03),
    blankStage, stageTag: info.stageTag, flashes: { h1: flashes(dH1, 0.04), stage: flashes(dStage, 0.06) },
    lcp: (info.pf?.lcp || []).slice(-1)[0] || null, cls: +(info.pf?.ls || []).reduce((s, e) => s + e.v, 0).toFixed(4), shifts: (info.pf?.ls || []).slice(0, 6),
    longTasks: { n: lt.length, max: Math.max(0, ...lt.map(e => e.d)), afterLoad: lt.filter(e => info.load && e.t > info.load).length },
    fonts: info.pf?.fonts ?? null, dcl: info.dcl, load: info.load, renderBlocking: info.rb,
    weightLoad: kb(weigh(reqs.filter(r => info.load && r.s <= info.load))), weight6s: kb(weigh(reqs)),
    analytics: analytics.map(a => ({ url: a.url, t: a.wall - wall0 })),
    waterfall: reqs.sort((a, b) => a.s - b.s).slice(0, 40).map(r => ({ s: r.s, e: r.e, kb: +((r.bytes || 0) / 1024).toFixed(1), prio: r.prio, type: cat(r), url: r.url.slice(0, 90) })),
    firstFrameOffset: Math.round(firstFrameOffset), html: info.html, err: info.err,
  };
}

async function runFilm() {
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  const rows = load('film.json') || {};
  try {
    const jobs = [];
    for (const p of PATHS) for (const prof of ['slow4g', 'fast3g']) jobs.push([p, prof, false]);
    for (const p of PATHS.filter(p => p === '/' || p === '/en/')) jobs.push([p, 'slow4g', true]);
    for (const [p, prof, desk] of jobs) {
      const r = await filmOne(browser, p, prof, desk);
      rows[`${r.profile} ${p}`] = r;
      console.log(`film ${r.profile.padEnd(14)} ${p.padEnd(40)} paint ${r.firstPaint} h1 ${r.h1Ready} stage ${r.stageReady}${r.blankStage.length ? ` (blank ${r.blankStage[0]}–${r.blankStage.slice(-1)[0]})` : ''} view ${r.viewReady} LCP ${r.lcp?.t} CLS ${r.cls} LT ${r.longTasks.n}/${r.longTasks.max}ms load ${r.load} ${r.weightLoad.total} KB@load ${r.weight6s.total} KB@6s analytics ${r.analytics.map(a => a.t).join(',') || '-'}`);
      save('film.json', rows);
    }
  } finally { await browser.close(); }
}

/* ------------------------------------------------------------------ INP (Event Timing) */
async function runInp() {
  const browser = await chromium.launch({ args: ['--disable-gpu'] });
  const rows = load('inp.json') || {};
  try {
    for (const p of PATHS.filter(p => !/404/.test(p))) for (const desktop of [false, true]) {
      const ctx = await browser.newContext(desktop ? { viewport: { width: 1440, height: 900 } } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await ctx.addInitScript(() => {
        window.__ev = [];
        // a click that leaves the page would measure the navigation, not the handler: keep the visitor here
        document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href]'); if (a && (a.origin !== location.origin || a.pathname !== location.pathname)) e.preventDefault(); }, true);
        new PerformanceObserver(l => l.getEntries().forEach(e => { if (e.interactionId) window.__ev.push({ id: e.interactionId, name: e.name, t: e.startTime, d: e.duration }); })).observe({ type: 'event', durationThreshold: 16, buffered: true });
      });
      await ctx.route(ANALYTICS, r => r.abort());
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await page.goto(BASE + p, { waitUntil: 'load' });
      await page.waitForTimeout(2500);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: desktop ? 1 : 4 });
      const res = {};
      const step = async (name, fn) => {
        const t = await page.evaluate(() => performance.now());
        try { await fn(); } catch (e) { res[name] = 'n/a'; return; }
        await page.waitForTimeout(700);
        const d = await page.evaluate(t => Math.max(0, ...window.__ev.filter(e => e.t >= t - 5).map(e => e.d)), t);
        res[name] = Math.round(d);
      };
      const tree = desktop ? '[data-v3="d"]' : '[data-v3="m"]';
      const vis = s => page.locator(`${s} >> visible=true`).first();
      const act = async (s, how = 'click') => { const l = vis(s); await l.waitFor({ timeout: 2000 }); await l.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); if (how === 'tap' && !desktop) await l.tap(); else await l.click(); };
      if (!desktop) {
        await step('menu-open', () => act('[data-open-menu]', 'tap'));
        await step('menu-close', () => act('[data-close-menu]', 'tap'));
      }
      await step('faq', () => act(`${tree === '[data-v3="d"]' ? '' : ''}details summary`, 'tap'));
      await step('form-type', async () => { const l = vis('form input[type="text"]:not(.iu-hp)'); await l.scrollIntoViewIfNeeded(); await l.click(); await page.keyboard.type('Тест', { delay: 60 }); });
      await step('chip', () => act('[data-chip]', 'tap'));
      await step('cta', async () => { await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(300); await act('a[href*="#"][data-cta], [data-cta]', 'tap'); });
      await step('lang', async () => {
        await page.evaluate(() => scrollTo(0, 0));
        if (!desktop) { await act('[data-open-menu]', 'tap'); await page.waitForTimeout(500); }
        await act('a[hreflang][lang]', 'tap');
      });
      const vals = Object.values(res).filter(v => typeof v === 'number');
      rows[`${desktop ? 'desktop' : 'mobile'} ${p}`] = { ...res, max: Math.max(0, ...vals) };
      console.log(`inp ${desktop ? 'desktop' : 'mobile '} ${p.padEnd(40)} ${JSON.stringify(res)}`);
      save('inp.json', rows);
      await ctx.close();
    }
  } finally { await browser.close(); }
}

try {
  if (ONLY.has('lh')) await runLighthouse();
  if (ONLY.has('film')) await runFilm();
  if (ONLY.has('inp')) await runInp();
} finally { site?.close(); }
fs.rmSync(path.join(OUT, 'film', '.frames'), { recursive: true, force: true });
console.log('perf-audit →', OUT);
