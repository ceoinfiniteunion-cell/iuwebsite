// E2E for the redesigned site (TZ §6.3, §8.8, §9). Runs against a local static server (playwright.config.js).
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const cfg = JSON.parse(fs.readFileSync('scripts/pages.json', 'utf8'));
const API = 'https://api.infiniteunion.com.ua/lead';
const THIRD = /googletagmanager|google-analytics|doubleclick|googleads|sentry|cloudinary|cloudflareinsights/;

test.beforeEach(async ({ context }) => {
  await context.route(THIRD, r => r.abort()); // never hit analytics / CDNs from tests
});

/* ---------------------------------------------------------------- every page renders */
const SMOKE = process.env.FULL ? cfg.pages.map(p => p.path) : ['/', '/services/websites/', '/services/bots/', '/pricing/', '/portfolio/', '/blog/skilky-koshtuye-sayt-2026/', '/services/privacy/', '/en/', '/en/services/websites/'];
for (const path of SMOKE) {
  test(`renders ${path}`, async ({ page }) => {
    const problems = [];
    page.on('pageerror', e => problems.push('pageerror: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::/.test(m.text())) problems.push('console: ' + m.text()); });
    page.on('response', r => { if (r.status() >= 400 && new URL(r.url()).hostname === 'localhost') problems.push(`${r.status()} ${r.url()}`); });
    const res = await page.goto(path);
    expect(res.status()).toBe(200);
    await expect(page.locator('h1')).toHaveCount(1);
    await page.waitForTimeout(800);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, 'horizontal scroll').toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });
}

test('404 page is served with the design', async ({ page }) => {
  const res = await page.goto('/404.html');
  expect(res.status()).toBeLessThan(500);
  await expect(page.locator('h1')).toContainText('кудись пішла');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
});

/* ---------------------------------------------------------------- mobile menu (redesign v3: dialog) */
const BURGER = '[data-open-menu]', MENU = '[data-menu]';
const visibleIn = sel => `${sel} >> visible=true`;
test('mobile menu opens, closes on Esc and on link click', async ({ page }) => {
  test.skip(page.viewportSize().width >= 820, 'burger is < 820px only (design breakpoint)');
  await page.goto('/?static=1');
  const btn = page.locator(visibleIn(BURGER));
  const menu = page.locator(MENU).first();
  await expect(btn).toBeVisible();
  await btn.click();
  await expect(menu).toBeVisible();
  await expect(btn).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => document.documentElement.classList.contains('iu-lock'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(btn).toHaveAttribute('aria-expanded', 'false');
  await btn.click();
  await menu.locator('a[href$="services"]').first().click();
  await expect(menu).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.classList.contains('iu-lock'))).toBe(false);
});

// one header everywhere: inner pages and the EN home have the same burger + menu as the UK home
for (const [path, link] of [['/en/?static=1', '/en/pricing/'], ['/pricing/?static=1', '/blog/'], ['/en/services/bots/?static=1', '/en/portfolio/']]) {
  test(`burger menu on ${path.split('?')[0]}`, async ({ page }) => {
    test.skip(page.viewportSize().width >= 820, 'burger is < 820px only');
    await page.goto(path);
    const btn = page.locator(visibleIn(BURGER)), menu = page.locator(MENU).first();
    await expect(btn).toBeVisible();
    await expect(page.locator(visibleIn('header')).first()).toContainText('INFINITE UNION');
    await btn.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await btn.click();
    await menu.locator(`a[href="${link}"]`).first().click();
    await expect(page).toHaveURL(new RegExp(link.replace(/\//g, '\\/') + '$'));
  });
}

// phones: one h1, CTA on the first screen, the old snake / glyph assets are gone, at most one live 3D mascot
for (const path of ['/', '/en/']) {
  test(`phone home ${path}: one h1, CTA above the fold, no snake assets`, async ({ page }) => {
    test.skip(page.viewportSize().width >= 820, 'phones only');
    const hits = [];
    page.on('request', r => { if (/iu-snake|\/snake[-.]/.test(r.url())) hits.push(r.url()); });
    await page.goto(path);
    await page.waitForTimeout(4500);
    expect(hits).toEqual([]);
    expect(await page.locator('h1').count()).toBe(1);
    await expect(page.locator('h1')).toBeVisible();
    const cta = page.locator('#m-top a[href$="contact"] >> visible=true').first();
    expect((await cta.boundingBox()).y + 44).toBeLessThanOrEqual(page.viewportSize().height);
    expect(await page.locator('iu-mascot canvas').count()).toBeLessThanOrEqual(1);
  });
}

test('mobile menu traps focus and makes the page behind it inert', async ({ page }) => {
  test.skip(page.viewportSize().width >= 820, 'burger is < 820px only (design breakpoint)');
  await page.goto('/?static=1');
  await page.locator(visibleIn(BURGER)).click();
  const menu = page.locator(MENU).first();
  await expect(menu).toBeVisible();
  await expect.poll(() => page.evaluate(() => !!document.activeElement.closest('[data-menu]'))).toBe(true);
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('[data-menu]')), `focus left the menu after ${i + 1} Tab`).toBe(true);
  }
  expect(await page.evaluate(() => document.querySelector('#m-top').closest('[inert]') !== null)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  // only the closed layers themselves stay inert
  expect(await page.evaluate(() => document.querySelectorAll('[inert]:not([data-menu],[data-sheet],[data-sheet-bg])').length)).toBe(0);
  await expect(page.locator(visibleIn(BURGER))).toBeFocused();
});

/* ---------------------------------------------------------------- phone action bar (v3: shows on scroll-up, never over the form) */
test('mobile action bar on /: hidden in hero, shown on scroll-up, hidden at #contact', async ({ page }) => {
  test.skip(page.viewportSize().width >= 820, 'phones only');
  await page.goto('/?static=1');
  const bar = page.locator('[data-v3="m"] [data-bar]').last();
  const shown = () => bar.evaluate(el => el.getBoundingClientRect().top < innerHeight - 4);
  await page.waitForTimeout(400);
  expect(await shown()).toBe(false);
  // stepwise programmatic scroll (mouse.wheel is not available in mobile WebKit)
  const by = async dy => { await page.evaluate(v => scrollBy({ top: v, behavior: 'instant' }), dy); await page.waitForTimeout(120); }; // the page sets scroll-behavior: smooth
  for (let i = 0; i < 8; i++) await by(300);
  await by(-150); await by(-150);
  await expect.poll(shown, { timeout: 4000 }).toBe(true);
  for (const b of await bar.locator('a,button').all()) { const r = await b.boundingBox(); expect(r.height).toBeGreaterThanOrEqual(44); expect(r.width).toBeGreaterThanOrEqual(44); }
  await page.evaluate(() => document.getElementById('m-contact').scrollIntoView({ behavior: 'instant' }));
  await by(-40);
  await expect.poll(shown, { timeout: 4000 }).toBe(false);
});
test('mobile action bar is absent on desktop', async ({ page }) => {
  test.skip(page.viewportSize().width < 820, 'desktop only');
  await page.goto('/');
  await expect(page.locator('[data-v3="m"]')).toBeHidden();
});

/* ---------------------------------------------------------------- lead form */
const FORM_PAGES = ['/', '/services/websites/'];
async function fill(form) {
  await form.locator('[name="cn"]').fill('ТЕСТ — Claude Code, ігнорувати');
  await form.locator('[name="cc"]').fill('@test_user');
  // v3 form: name + contact (+ service chips); the older forms also had phone / project
  for (const [n, v] of [['cphone', '+380 68 000 00 00'], ['cp', 'e2e']]) if (await form.locator(`[name="${n}"]`).count()) await form.locator(`[name="${n}"]`).fill(v);
}
for (const path of FORM_PAGES) {
  test.describe(`lead form ${path}`, () => {
    test.beforeEach(async ({ page }) => { await page.addInitScript(() => sessionStorage.clear()); });

    test('success: posts JSON once, shows sent state, fires dataLayer + Ads conversion', async ({ page }) => {
      const bodies = [];
      await page.route(API, async r => { bodies.push(r.request().postDataJSON()); await new Promise(x => setTimeout(x, 400)); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"lead_id":1}' }); });
      await page.goto(path + '?static=1');
      await page.evaluate(() => { window.__conv = []; window.gtag = (...a) => window.__conv.push(a); });
      const form = page.locator('form[data-lead] >> visible=true').first();
      await form.scrollIntoViewIfNeeded();
      await fill(form);
      const btn = form.locator('button[type="submit"]');
      await btn.dblclick();
      await expect(btn).toBeDisabled();
      await expect(form.locator('[data-sent]')).toBeVisible();
      expect(bodies).toHaveLength(1);
      const b = bodies[0];
      expect(b).toMatchObject({ name: 'ТЕСТ — Claude Code, ігнорувати', contact: '@test_user' });
      for (const k of ['phone', 'project', 'project_type', 'budget', 'deadline', 'idempotency_key']) expect(b).toHaveProperty(k);
      expect(b.idempotency_key.length).toBeGreaterThan(10);
      expect(await page.evaluate(() => window.dataLayer.some(e => e.event === 'form_success'))).toBe(true);
      expect(await page.evaluate(() => window.__conv.some(a => a[0] === 'event' && a[1] === 'conversion' && a[2].send_to === 'AW-18360841103/YwDACNqs1tocEI_nkLNE'))).toBe(true);
    });

    test('server error: toast with Telegram link, button re-enabled', async ({ page }) => {
      await page.route(API, r => r.fulfill({ status: 500, body: '{}' }));
      await page.goto(path + '?static=1');
      const form = page.locator('form[data-lead] >> visible=true').first();
      await fill(form);
      await form.locator('button[type="submit"]').click();
      const toast = page.locator('#iu-toast');
      await expect(toast).toBeVisible();
      await expect(toast.locator('a[href*="t.me"]')).toHaveCount(1);
      await expect(form.locator('button[type="submit"]')).toBeEnabled();
      await expect(form.locator('[data-sent]')).toBeHidden();
    });

    test('timeout after 10 s: toast', async ({ page }) => {
      test.setTimeout(40000);
      await page.route(API, () => { /* never answers */ });
      await page.goto(path + '?static=1');
      const form = page.locator('form[data-lead] >> visible=true').first();
      await fill(form);
      await form.locator('button[type="submit"]').click();
      await expect(page.locator('#iu-toast')).toBeVisible({ timeout: 15000 });
      await expect(page.locator('#iu-toast')).toContainText(/вчасно|in time/);
    });

    test('validation + honeypot: no request', async ({ page }) => {
      let calls = 0;
      await page.route(API, r => { calls++; r.fulfill({ status: 200, body: '{}' }); });
      await page.goto(path + '?static=1');
      const form = page.locator('form[data-lead] >> visible=true').first();
      await form.locator('button[type="submit"]').click();
      await expect(form.locator('[name="cn"]')).toHaveAttribute('aria-invalid', 'true');
      await expect(form.locator('.iu-err').first()).toBeVisible();
      await fill(form);
      await form.locator('[name="cc"]').fill('???');
      await form.locator('button[type="submit"]').click();
      await expect(form.locator('[name="cc"]')).toHaveAttribute('aria-invalid', 'true');
      await form.locator('[name="cc"]').fill('@test_user');
      await form.locator('[name="website"]').evaluate(el => { el.value = 'spam'; });
      await form.locator('button[type="submit"]').click();
      await page.waitForTimeout(500);
      expect(calls).toBe(0);
    });
  });
}

/* ---------------------------------------------------------------- accessibility & motion preferences */
test('reduced motion: no veil, content visible, no reveal masks', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' });
  await ctx.route(THIRD, r => r.abort());
  const page = await ctx.newPage();
  await page.goto('/services/websites/');
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter(e => e.style.clipPath.includes('100%') || (e.checkVisibility() && getComputedStyle(e).opacity === '0')).length)).toBe(0);
  await expect(page.locator('#veil')).toBeHidden();
  await ctx.close();
});

test('skip link moves focus to main', async ({ page, isMobile }) => {
  test.skip(isMobile, 'keyboard');
  await page.goto('/services/websites/?static=1');
  await page.keyboard.press('Tab');
  await expect(page.locator('.iu-skip')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});

/* ---------------------------------------------------------------- service worker: old design → new */
test('new service worker drops the old caches', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'SW lifecycle checked in Chromium');
  await page.goto('/robots.txt'); // a page that never registers the SW: seed the cache of the previous design first
  await page.evaluate(async () => { const c = await caches.open('iu-1793311479325'); await c.put('/assets/css/main.css', new Response('old')); });
  await page.goto('/');
  // waitForFunction treats a Promise as truthy — poll from Node instead; the new SW reloads pages of the old
  // design (client.navigate), so an evaluate may hit a destroyed context — that is retried
  const ev = fn => page.evaluate(fn).catch(() => 'navigating');
  await expect.poll(() => ev(async () => (await navigator.serviceWorker.getRegistration())?.active?.state || 'none'), { timeout: 20000 }).toBe('activated');
  await expect.poll(() => ev(() => caches.keys()), { timeout: 10000 }).not.toContain('iu-1793311479325');
  await page.waitForLoadState('load');
  const keys = await page.evaluate(() => caches.keys());
  expect(keys.filter(k => !k.startsWith('iu-r2026-'))).toEqual([]);
});
