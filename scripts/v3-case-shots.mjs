// Redesign v3: phone screenshots of the client sites for the iPhone frames on the home page (autoscroll).
// Output: assets/img/cases/<shot>-m{,-390}.{avif,webp} — 780 / 390 px wide, top 2400 css px of the page.
// Usage: node scripts/v3-case-shots.mjs [shot ...]   (public sites, captured as a visitor would see them)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';
import { CASES } from './lib/cases-v3.mjs';

const OUT = 'assets/img/cases', TMP = path.join(process.env.TMPDIR || '/tmp', 'iu-case-shots');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
const only = process.argv.slice(2);
const b = await chromium.launch();
try {
  for (const c of CASES.filter(x => x.url && (!only.length || only.includes(x.shot)))) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'uk-UA' });
    const p = await ctx.newPage();
    try {
      await p.goto(c.url, { waitUntil: 'load', timeout: 45000 });
      await p.waitForTimeout(2500);
      // cookie banners: choose «necessary only» (isolated context, nothing persists)
      for (const re of [/Лише необхідні|Тільки необхідні|Только необходимые|Only (the )?necessary|Reject|Відхилити/i, /Прийняти|Принять|Accept|Погоджуюсь|OK/i]) {
        const btn = p.getByRole('button', { name: re }).first();
        if (await btn.isVisible().catch(() => false)) { await btn.click({ timeout: 3000 }).catch(() => {}); await p.waitForTimeout(600); break; }
      }
      // lazy content: walk the first 2400px, then back to the top
      for (let y = 0; y <= 2400; y += 400) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(250); }
      await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(1200);
      const H = Math.min(2400, await p.evaluate(() => document.documentElement.scrollHeight));
      const png = path.join(TMP, c.shot + '.png');
      await p.screenshot({ path: png, fullPage: true, clip: { x: 0, y: 0, width: 390, height: H }, animations: 'disabled' });
      for (const [w, suf] of [[780, ''], [390, '-390']]) {
        const stem = path.join(OUT, `${c.shot}-m${suf}`);
        execFileSync('magick', [png, '-resize', `${w}x`, '-quality', '62', `${stem}.avif`]);
        execFileSync('magick', [png, '-resize', `${w}x`, '-quality', '74', `${stem}.webp`]);
      }
      console.log(c.shot, 'ok', H + 'px', ['', '-390'].map(s => (fs.statSync(path.join(OUT, `${c.shot}-m${s}.avif`)).size / 1024).toFixed(0) + 'KB').join('/'));
    } catch (e) { console.warn(c.shot, 'FAILED', e.message.slice(0, 120)); }
    await ctx.close();
  }
} finally { await b.close(); }
