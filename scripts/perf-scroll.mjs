// Scroll-performance probe (DevTools "CPU 4× slowdown" equivalent via CDP): loads a page on a phone viewport,
// waits for 3D/animations to start, then scrolls top → bottom with touch-like wheel steps and records
//   • long tasks (PerformanceObserver 'longtask', > 50 ms) during the scroll
//   • frame intervals from requestAnimationFrame → fps, p95 frame time, dropped-frame share
//   • layout shifts during the scroll
// Usage: node scripts/perf-scroll.mjs [--paths=/,/services/websites/] [--cpu=4] [--w=390 --h=844]
import { chromium } from '@playwright/test';
import { startServer } from './lib/design-server.mjs';

const arg = (n, d) => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1] || d;
const PATHS = arg('paths', '/,/services/websites/,/pricing/,/portfolio/').split(',');
const CPU = +arg('cpu', 4), W = +arg('w', 390), H = +arg('h', 844);
const site = await startServer(process.cwd());
const browser = await chromium.launch({ args: ['--enable-gpu-rasterization', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const rows = [];
for (const p of PATHS) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => {
    try { sessionStorage.setItem('iu_seen', '1'); } catch (e) { /* ignore */ }
    window.__lt = []; window.__ls = 0;
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true });
    new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__ls += e.value; }).observe({ type: 'layout-shift', buffered: true });
  });
  await ctx.route(/googletagmanager|google-analytics|doubleclick|googleadservices|sentry/, r => r.abort());
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await page.goto(`http://127.0.0.1:${site.port}${p}`, { waitUntil: 'load' });
  await page.waitForTimeout(7000); // 3D chunk + GLB (home) start after load/idle
  const live3d = await page.evaluate(() => !!document.querySelector('iu-mascot.iu-live, .iu-live-on'));
  await page.evaluate(() => { window.__lt = []; window.__ls = 0; });
  const res = await page.evaluate(async () => {
    const frames = []; let last = performance.now(), run = true;
    const tick = t => { frames.push(t - last); last = t; if (run) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const max = document.documentElement.scrollHeight - innerHeight;
    // ~ a fast thumb scroll: 60 px per frame-ish step, the page's own rAF loop does the work
    await new Promise(done => { let y = 0; const step = () => { y = Math.min(max, y + 45); scrollTo(0, y); if (y < max) requestAnimationFrame(step); else setTimeout(done, 500); }; requestAnimationFrame(step); });
    run = false;
    const f = frames.slice(2).sort((a, b) => a - b), n = f.length, avg = f.reduce((a, b) => a + b, 0) / n;
    return { frames: n, fps: +(1000 / avg).toFixed(1), p95: +f[Math.floor(n * .95)].toFixed(1), dropped: +(f.filter(x => x > 25).length / n * 100).toFixed(1), long: window.__lt.slice(), cls: +window.__ls.toFixed(4) };
  });
  rows.push({ path: p, live3d, ...res });
  console.log(`${p.padEnd(26)} 3D live: ${live3d ? 'yes' : 'still'}  fps ${res.fps}  p95 frame ${res.p95} ms  frames >25ms ${res.dropped}%  long tasks during scroll: ${res.long.length ? res.long.join(',') + ' ms' : 'none'}  CLS(scroll) ${res.cls}`);
  await ctx.close();
}
await browser.close(); site.close();
