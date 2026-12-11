// Redesign v3 — inner pages: every design/content/*.json except the two home pages (built by scripts/render-v3.mjs).
// Template: design/v3/«Service - Websites.dc.html» (+ components of «Home Final» / «Home Final Mobile»), one DOM per page,
// desktop/phone differences in CSS (src/v3/pages.css, breakpoint 820px). Behaviour: src/v3/site.js (menu dialog, lead
// forms, reveal, tickers, sticky bar, mascot) + src/v3/pages.js (footer accordions, AI constructor), one hashed bundle.
// Content: the same normalisation as design/IU Page.dc.html (all texts of the content JSON stay on the page) plus the
// in-text links of `internalLinks`. SEO head: scripts/pages.json via scripts/lib/seo.mjs (same as render-design/render-v3).
// Usage: node scripts/render-v3-pages.mjs [--only=services__websites,blog]
import fs from 'node:fs';
import path from 'node:path';
import { minify } from 'terser';
import { cfg, byPath, seoHead, GTM, GTAG, BOOT, SPEC, csp, sha256, CONTACTS } from './lib/seo.mjs';
import { CASES } from './lib/cases-v3.mjs';
const CORE_FONT = '/assets/fonts/' + fs.readdirSync('assets/fonts').find(f => /^onest-core\.[0-9a-f]+\.woff2$/.test(f));
import { read, hash, esc, minCss, still, shot, siteJs, heroPreload, fontStacks } from './lib/v3-common.mjs';

const args = process.argv.slice(2);
const only = (args.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const DIR = 'design/content';
const SKIP = new Set(['_site.json', 'projects.json', 'uk__home.json', 'en__home.json']);
const PROJECTS = JSON.parse(read(path.join(DIR, 'projects.json')));
const ALT = new Map(cfg.pages.filter(p => p.alt).map(p => [p.path, p.alt]));
const report = [];

// ---------------------------------------------------------------- UI strings
const UI = {
  uk: {
    skip: 'Перейти до змісту', home: 'Головна', menu: 'Меню', close: 'Закрити', discuss: 'Обговорити проєкт', price: 'Ціни', allPrices: 'Усі ціни',
    more: 'Детальніше', ctaH: 'Розкажіть про задачу', ctaP: 'Відповідаємо протягом 15 хвилин у робочий час. Після короткого брифу називаємо орієнтовну ціну й терміни.',
    name: "Ім'я", phone: 'Телефон або Telegram', about: 'Про проєкт (необов’язково)', service: 'Послуга', send: 'Надіслати заявку', tg: 'Написати в Telegram',
    ok: "Заявку надіслано. Ми зв'яжемося з вами.", consent: 'Надсилаючи заявку, ви погоджуєтесь з', policy: 'політикою конфіденційності', form: 'Заявка на проєкт',
    footAbout: 'Харків, Україна. Працюємо на ринки України та ЄС.', contacts: 'Контакти', privacy: 'Політика конфіденційності', crumbs: 'Ви тут', visit: 'Відкрити сайт',
    portfolio: 'Портфоліо', faq: 'Часті питання', langUK: 'UA', langEN: 'EN', process: 'Процес', call: 'Дзвінок',
    srv: ['Розробка сайтів під ключ', 'Telegram-боти та Mini Apps', 'CRM та SaaS-платформи', 'Реклама Google Ads і Meta Ads', 'SEO-просування', 'Контент і креативи', 'Редизайн і перенесення сайтів'],
    nav: [['Послуги', '/#services'], ['Портфоліо', '/portfolio/'], ['Ціни', '/pricing/'], ['Блог', '/blog/']],
    foot: [
      ['Сайти', [['Розробка сайтів під ключ', '/services/websites/'], ['Розробка лендінгу', '/services/websites-landing/'], ['Інтернет-магазин', '/services/websites-shop/'], ['Корпоративний сайт', '/services/websites-corporate/'], ['Сайт у Харкові', '/services/websites-kharkiv/'], ['AI-конструктор', '/services/constructor/']]],
      ['Боти та платформи', [['Telegram-боти', '/services/bots/'], ['Бот для продажів', '/services/bots-sales/'], ['Бот для ресторану', '/services/bots-restaurant/'], ['Бот + CRM', '/services/bots-crm/'], ['Вебплатформи', '/services/platforms/'], ['Сайт + бот + CRM', '/services/ecosystems/']]],
      ['Реклама та SEO', [['Google Ads', '/services/google-ads/'], ['Пошукова реклама', '/services/google-ads-search/'], ['Таргет Meta', '/services/meta-ads/'], ['Реклама в Instagram', '/services/meta-ads-instagram/'], ['TikTok Ads', '/services/tiktok-ads/'], ['SEO-просування', '/services/seo/'], ['SEO-аудит', '/services/seo-audit/'], ['Локальне SEO', '/services/seo-local/']]],
      ['Студія', [['Головна', '/'], ['Портфоліо', '/portfolio/'], ['Ціни', '/pricing/'], ['Блог', '/blog/'], ['English', '/en/']]],
    ],
  },
  en: {
    skip: 'Skip to content', home: 'Home', menu: 'Menu', close: 'Close', discuss: 'Discuss a project', price: 'Pricing', allPrices: 'All prices',
    more: 'Learn more', ctaH: 'Tell us about your task', ctaP: 'We reply within 15 minutes during working hours. After a short brief we give an estimated price and timeline.',
    name: 'Name', phone: 'Phone or Telegram', about: 'About the project (optional)', service: 'Service', send: 'Send request', tg: 'Message on Telegram',
    ok: 'Request sent. We will get in touch.', consent: 'By sending the request you agree to our', policy: 'privacy policy', form: 'Project request',
    footAbout: 'Kharkiv, Ukraine. Working with Ukraine and the EU.', contacts: 'Contacts', privacy: 'Privacy policy', crumbs: 'Breadcrumbs', visit: 'Open website',
    portfolio: 'Portfolio', faq: 'FAQ', langUK: 'UA', langEN: 'EN', process: 'Process', call: 'Call',
    srv: ['Turnkey website development', 'Telegram bots & Mini Apps', 'CRM & SaaS platforms', 'Google Ads & Meta Ads', 'SEO', 'Content & creatives', 'Redesign & migration'],
    nav: [['Services', '/en/#services'], ['Portfolio', '/en/portfolio/'], ['Pricing', '/en/pricing/']],
    foot: [
      ['Services', [['Websites', '/en/services/websites/'], ['Telegram bots', '/en/services/bots/'], ['Platforms & SaaS', '/en/services/platforms/'], ['Business automation', '/en/services/ecosystems/']]],
      ['Marketing', [['Google Ads', '/en/services/google-ads/'], ['Meta Ads', '/en/services/meta-ads/'], ['TikTok Ads', '/en/services/tiktok-ads/'], ['SEO', '/en/services/seo/']]],
      ['Studio', [['Home', '/en/'], ['Portfolio', '/en/portfolio/'], ['Pricing', '/en/pricing/'], ['Українська', '/']]],
    ],
  },
};

// ---------------------------------------------------------------- small helpers
const ACR = new Map(['SEO', 'CRM', 'AI', 'SAAS:SaaS', 'GOOGLE:Google', 'META:Meta', 'TIKTOK:TikTok', 'TELEGRAM:Telegram', 'ADS:Ads', 'API', 'MVP', 'UA', 'EN', 'EU', 'ЄС', 'IU', 'PRO:Pro', 'INSTAGRAM:Instagram', 'FACEBOOK:Facebook', 'WHATSAPP:WhatsApp', 'VIBER:Viber', 'NEXT.JS:Next.js', 'MINI:Mini', 'APP:App', 'APPS:Apps', 'HTML', 'CSS', 'JS']
  .map(x => { const [k, v] = x.split(':'); return [k, v || k]; }));
// «ОБГОВОРИТИ ПРОЄКТ» → «Обговорити проєкт» (button text in the template's sentence case; brand words keep their case)
function sentence(s) {
  s = String(s || '').replace(/\s*[→↗]\s*$/, '').trim();
  if (!s || s !== s.toUpperCase() || !/[A-ZА-ЯІЇЄҐ]{3}/.test(s)) return s;
  return s.split(/(\s+)/).map((w, i) => { const k = w.replace(/[«»"(),.!?]/g, ''); if (ACR.has(k)) return w.replace(k, ACR.get(k)); const lw = w.toLowerCase(); return i === 0 ? lw.charAt(0).toUpperCase() + lw.slice(1) : lw; }).join('');
}
const isExt = h => /^(https?:|tel:|mailto:|viber:)/.test(h || '');

// ---------------------------------------------------------------- normaliser (port of design/IU Page.dc.html norm())
function split(s) {
  s = String(s || ''); let n = '';
  const mn = s.match(/^(\d{2})(?=\D)/); if (mn) { n = mn[1]; s = s.slice(2); }
  const m = s.match(/^(.{2,90}?[a-zа-яіїєґ0-9).»%+’'])([A-ZА-ЯІЇЄҐ$«].*)$/u);
  return m ? { n, t: m[1], d: m[2] } : { n, t: s, d: '' };
}
function cardLink(it, idx) {
  const sub = it.items || [];
  const h = sub.find(x => x.k === 'h'), tx = sub.filter(x => x.k === 'text' && x.text);
  const more = tx.find(x => /→\s*$/.test(x.text) || /read-link|more/.test(x.role || ''));
  let top = tx.find(x => /top|label|cat|date|tag$|badge|num/.test(x.role || '') && !/tags/.test(x.role || ''));
  if (!top && !h && tx.length > 2) top = tx[0];
  const rest = tx.filter(x => x !== top && x !== more);
  const title = h ? h.text : (rest.shift() || {}).text || '';
  const meta = rest.filter(x => /meta|tags/.test(x.role || ''));
  const desc = rest.filter(x => !meta.includes(x) && x.text !== title).map(x => x.text).join(' ');
  return { n: String(idx + 1).padStart(2, '0'), t: title, top: top ? top.text : '', d: desc, tags: meta.map(x => x.text).join(' · '), more: more ? more.text : '', href: it.href, list: [] };
}

function norm(d, T) {
  const isArticle = (/blog/.test(d.template || '') && d.path !== '/blog/') || d.registryType === 'article' || d.registryType === 'post' || /privacy/.test(d.path || '');
  const out = [];
  (d.blocks || []).forEach((b0, bi) => {
    let b = b0;
    if (b.type === 'article-intro') { const cn = (d.breadcrumbs || []).map(c => c.name); b = { ...b, type: 'hero', items: (b.items || []).filter(it => it.k !== 'link' && !(it.k === 'text' && !it.role && (it.text.trim().length < 3 || cn.includes(it.text.trim())))) }; }
    if (b.viewport === 'mobile') return;
    const items = b.items || [];
    const v = { n: b.n, type: b.type, id: b.id || ('b' + (b.n || bi)), label: '', h: b.heading || '', h2s: 0, paras: [], rows: [], cards: [], stats: [], ctas: [], tiers: [], faq: [], flow: [], marquee: [], table: null, links: [] };
    // ---- block types the IU Page template did not render (or rendered as plain text): own parsers
    if (b.type === 'filters') {
      v.links = items.filter(x => x.k === 'link').map(x => ({ text: x.text, href: x.href }));
      if (!v.links.length) return; // portfolio filters are JS buttons in the old design — no content
      v.isLinks = true; out.push(v); return;
    }
    if (b.type === 'marquee') {
      const raw = items.map(x => x.text || '').join(' · ');
      const seen = new Set();
      v.marquee = raw.split(/[·●]/).map(s => s.trim()).filter(s => s && !seen.has(s) && seen.add(s));
      if (v.marquee.length) { v.isMarquee = true; out.push(v); } return;
    }
    if (b.type === 'tech-stack') {
      v.groups = [];
      for (const it of items) {
        if (it.k === 'h' && it.level <= 2) { v.h = it.text; continue; }
        const r = it.role || '';
        if (r === 'sec-label') v.label = it.text;
        else if (r === 'stack-cat') v.groups.push({ cat: it.text, items: [] });
        else if (r === 'stack-item') { if (!v.groups.length) v.groups.push({ cat: '', items: [] }); v.groups.at(-1).items.push({ t: it.text, d: '' }); }
        else if (r === 'stack-sub') { const g = v.groups.at(-1); if (g && g.items.length) g.items.at(-1).d = it.text; }
        else if (it.k === 'text' && it.text) v.paras.push(it.text);
      }
      v.isStack = true; out.push(v); return;
    }
    if (b.type === 'posts-list') {
      v.posts = []; v.label = '';
      for (const it of items) {
        if (it.k === 'card-link') {
          const tx = (it.items || []), g = r => (tx.find(x => x.role === r) || {}).text || '';
          v.posts.push({ href: it.href, tag: g('post-tag'), t: (tx.find(x => x.k === 'h') || {}).text || '', d: g('post-excerpt'), meta: g('post-meta'), more: g('read-link'), sec: v._sec || '' });
          v._sec = '';
        } else if (it.k === 'text' && it.text) v._sec = it.text; // «НОВІ СТАТТІ» — a divider before the next card
      }
      v.isPosts = true; out.push(v); return;
    }
    if (b.type === 'portfolio-grid') {
      v.projects = [];
      let cur = null;
      // card-link items wrap whole projects (with the site URL as href): flatten them in source order
      const flat = items.flatMap(it => it.k === 'card-link' ? [{ k: 'text', text: (it.items || [])[0]?.text, role: 'p-num', _href: it.href }, ...(it.items || []).slice(1)] : [it]);
      for (const it of flat) {
        const r = it.role || '';
        if (r === 'p-num') { cur = { num: it.text, badge: '', name: '', tl: '', d: [], stack: '', stats: [], services: '', link: '', url: it._href || '' }; v.projects.push(cur); continue; }
        if (!cur) continue;
        if (it.k === 'h') cur.name = it.text;
        else if (it.k === 'link') { cur.url = it.href; cur.link = it.text; }
        else if (r === 'p-badge') cur.badge = it.text;
        else if (r === 'p-tagline') cur.tl = it.text;
        else if (r === 'p-stack') cur.stack = it.text;
        else if (r === 'p-stat-n') cur.stats.push({ v: it.text, k: '' });
        else if (r === 'p-stat-l') { const s = cur.stats.at(-1); if (s) s.k = it.text; }
        else if (r === 'p-services') cur.services = it.text;
        else if (r === 'p-link') cur.link = it.text;
        else if (it.k === 'text' && it.text) cur.d.push(it.text);
      }
      if (d.lang !== 'en') v.uk = true; // UK portfolio page: projects.json (as the IU Page template does)
      v.isProjects = true; out.push(v); return;
    }
    if (b.type === 'form' && /constructor/.test(d.path)) { v.isTool = true; v.items = items; out.push(v); return; }
    if (b.type === 'content' && d.template === '404') { v.is404 = true; v.items = items; out.push(v); return; }
    const flowMode = isArticle || b.type === 'content';

    let pendNum = '', pendTop = '', pendKey = '', cur = null, lastVal = null;
    const pushCard = c => { if (pendTop && !c.top) c.top = pendTop; pendTop = ''; c.list = c.list || []; c.more = c.more || ''; v.cards.push(c); cur = c; };
    items.forEach(it => {
      const role = it.role || '';
      if (it.k === 'decor' || it.k === 'img' || it.k === 'field' || it.k === 'button') return;
      if (it.k === 'table') {
        const rs = it.rows || [];
        const tb = { head: rs[0] || [], body: rs.slice(1).map(r => ({ cells: r, sec: r.filter(x => x != null && String(x).trim()).length === 1 })) };
        if (flowMode) v.flow.push({ table: tb }); else v.table = tb; return;
      }
      if (flowMode && it.k !== 'card-link' && b.type !== 'hero' && b.type !== 'cta' && b.type !== 'cta-form' && b.type !== 'faq') {
        if (it.k === 'h' && it.level <= 2) { if (it.level === 2) v.flow.push({ h2: true, text: it.text }); }
        else if (it.k === 'h') v.flow.push({ h3: true, text: it.text });
        else if (it.k === 'list') v.flow.push({ list: true, ordered: !!it.ordered, items: (it.items || []).map(x => typeof x === 'string' ? { text: x } : { text: x.text, href: x.href }) });
        else if (it.k === 'link') v.flow.push({ link: true, text: it.text, href: it.href });
        else if (it.k === 'text' && it.text && !role) v.flow.push({ p: true, text: it.text });
        else if (it.k === 'text' && it.text) v.flow.push({ meta: true, role, text: it.text });
        else if (it.k === 'faq') v.faq.push({ q: it.q, a: it.a });
        return;
      }
      if (it.k === 'h') { if (it.level <= 2) { if (!v.h) v.h = it.text; else if (it.text !== v.h && it.level === 2 && b.type !== 'hero') v.paras.push({ h: it.text }); } else { pushCard({ n: pendNum, t: it.text, d: '', tags: '', top: '', href: '' }); pendNum = ''; } return; }
      if (it.k === 'faq') { v.faq.push({ q: it.q, a: it.a }); return; }
      if (it.k === 'link') { v.ctas.push({ text: it.text, href: it.href }); return; }
      if (it.k === 'list' && cur && !cur.d && !(cur.list || []).length) { cur.list = (it.items || []).map(x => { const s = typeof x === 'string' ? x : x.text; const neg = /^[—−]/.test(s); return { t: s.replace(/^[—+−]\s*/, ''), neg }; }); return; }
      if (it.k === 'list' && cur && (cur.list || []).length) { cur.list.push(...(it.items || []).map(x => { const s = typeof x === 'string' ? x : x.text; return { t: s.replace(/^[—+−]\s*/, ''), neg: true }; })); return; }
      if (it.k === 'list') { (it.items || []).forEach((x, i) => { const s = typeof x === 'string' ? x : x.text; const sp = split(s); v.rows.push({ n: sp.n || String(i + 1).padStart(2, '0'), t: sp.t, d: sp.d, href: typeof x === 'string' ? '' : x.href }); }); return; }
      if (it.k === 'card-link') { pushCard(cardLink(it, v.cards.length)); return; }
      if (it.k !== 'text' || !it.text) return;
      if (b.type === 'hero') {
        const hr = role;
        if (/^article-(tag|date|read)$/.test(hr)) { v.label = v.label ? v.label + ' · ' + it.text : it.text; return; }
        if (/^hero-(tag|tag-text|badge|eyebrow|eyebrow-text|label)$/.test(hr)) { if (!v.label) v.label = it.text.replace(/^[\p{Extended_Pictographic}️\s·]+/u, ''); return; }
        if (hr === 'hm-val') { (v._hm = v._hm || []).push({ v: it.text, k: '' }); return; }
        if (hr === 'hm-key') { const l = v._hm && v._hm[v._hm.length - 1]; if (l && !l.k) l.k = it.text; return; }
        if (/^hm-|^fm-|coords|^ltype$|format-badge|^mh-|^flagship-|saving-text|trust-text/.test(hr)) return;
        if (/(stat-num|stat-n$|-val$|-v$)/.test(hr)) { lastVal = { v: it.text, k: '' }; v.stats.push(lastVal); return; }
        if (/(stat-label|stat-l$|-key$|-k$)/.test(hr) || (/-label$/.test(hr) && lastVal && !lastVal.k)) { if (lastVal && !lastVal.k) { lastVal.k = it.text; lastVal = null; } return; }
      }
      const txt = it.text;
      if (/badge|^tag$|-cat$/.test(role) && (pendNum || /^p-/.test(role))) { pendTop = txt; return; }
      if (cur && /stat-n$/.test(role)) { cur._sn = txt; return; }
      if (cur && /stat-l$/.test(role)) { cur.tags = (cur.tags ? cur.tags + ' · ' : '') + (cur._sn ? cur._sn + ' ' : '') + txt; cur._sn = ''; return; }
      if (cur && /-services$|-link$/.test(role)) return;
      if (cur && /tagline/.test(role)) { cur.d = txt + (cur.d ? ' ' + cur.d : ''); return; }
      if (lastVal && !lastVal.k && /(label$|-lab$|caption|-key$|-l$|-k$)/.test(role)) { lastVal.k = txt; lastVal = null; return; }
      if (/(result-|metric-)/.test(role) && /(val|num|value)$/.test(role)) { lastVal = { v: txt, k: '' }; v.stats.push(lastVal); return; }
      if (/label|badge|eyebrow|kicker/.test(role) && !/stat|ts-|card|tier|price|result-|metric-/.test(role) && !v.label) { v.label = txt; return; }
      if (/badge/.test(role) && cur) { cur.top = cur.top || txt; return; }
      if (/(-name|-title|name$|title$|-q$|-head$)/.test(role) && !/hero|sec|page/.test(role)) { pushCard({ n: pendNum, t: txt, d: '', tags: '', top: '', href: '' }); pendNum = ''; return; }
      if (/(-dot|-num|-idx|-no$|step-n)/.test(role) || (/^\d{2}$/.test(txt) && !cur)) { pendNum = txt.replace(/\D/g, '').slice(0, 2) || txt; return; }
      if (cur && /(-time|-term|-price|-tags?|-meta|-stack|-days?|-dur)/.test(role)) { cur.tags = (cur.tags ? cur.tags + ' · ' : '') + txt.replace(/^·\s*/, ''); return; }
      if (cur && /(-desc|-text|-body|-sub|-a$)/.test(role)) { cur.d = cur.d ? cur.d + ' ' + txt : txt; return; }
      if (/^\d{2}$/.test(txt)) { pendNum = txt; return; }
      if (!cur && /(stat-n$|-v$|value|metric|big-n|-big$)/.test(role)) { lastVal = { v: txt, k: pendKey }; pendKey = ''; v.stats.push(lastVal); if (lastVal.k) lastVal = null; return; }
      if (!cur && /(stat-l$|-l$|-k$|caption|-cap$)/.test(role)) { if (lastVal && !lastVal.k) { lastVal.k = txt; lastVal = null; } else pendKey = txt; return; }
      if (/(hm-val|^sn$|stat-num|-val$|-num$)/.test(role) && !/anatomy|proc|step|card|gs-|pf-|tier/.test(role)) { lastVal = { v: txt, k: '' }; v.stats.push(lastVal); return; }
      if (/(hm-key|^sl$|stat-label|-key$|-lbl$|-label$)/.test(role) && lastVal) { lastVal.k = txt; lastVal = null; return; }
      if (/num|^n$|-n$|idx/.test(role) || /^\d{2}$/.test(txt)) { pendNum = txt.replace(/\D/g, '').slice(0, 2) || txt; return; }
      if (cur && (/term|tag|stack|meta/.test(role) || /^·/.test(txt))) { cur.tags = (cur.tags ? cur.tags + ' · ' : '') + txt.replace(/^·\s*/, ''); return; }
      if (b.type === 'pricing-tiers' && /level-(price|note|price-note)/.test(role)) return; // shown from b.tiers
      if (cur && b.type !== 'cta') { if (!cur.d) cur.d = txt; else cur.d += ' ' + txt; return; }
      if (role && /snum|cta-num|counter|coords|code|bar|preview|progress/.test(role)) return;
      v.paras.push(txt);
    });
    if (b.tiers && b.tiers.length) v.tiers = b.tiers.map(t => ({ name: t.name, badge: t.badge || '', price: t.price, note: t.priceNote || t.term || '', inc: t.includes || [], cta: (t.cta || [])[0] || null }));
    // stat values without a label: the IU Page template takes short paragraphs as their labels
    { const empty = v.stats.filter(s => !s.k); if (empty.length) { const cand = v.paras.filter(p => typeof p === 'string' && p.length < 70); if (cand.length >= empty.length) { const use = cand.slice(0, empty.length); empty.forEach((s, i) => { s.k = use[i]; }); v.paras = v.paras.filter(p => !use.includes(p)); } } }
    v.tiles = []; v.chips = [];
    if (v.cards.length && v.cards.every(c => !c.d && !c.list.length && !c.tags && !c.href)) { v.tiles = v.cards.map(c => ({ t: c.t, n: c.n })); v.cards = []; }
    if (v.rows.length && v.rows.every(r => !r.d)) { v.chips = v.rows.map(r => { const neg = /^[—−]/.test(r.t); return { t: r.t.replace(/^[—+−]\s*/, ''), neg, href: r.href }; }); v.rows = []; }
    const ty = b.type;
    if (ty === 'hero' && !v.stats.length && v._hm) v.stats = v._hm.filter(s => s.k);
    if (ty === 'hero') v.stats = v.stats.filter(s => s.v && s.k).slice(0, 4);
    v.isHero = ty === 'hero';
    v.isTiers = !v.isHero && v.tiers.length > 0;
    v.isFaq = !v.isHero && !v.isTiers && (ty === 'faq' || (v.faq.length > 0 && !v.cards.length));
    v.isCta = ty === 'cta' || ty === 'cta-form';
    v.isProcess = ty === 'process' && v.cards.length > 1 && !v.isTiers;
    v.isCases = ty === 'portfolio' && v.cards.length > 0;
    v.isArticle = flowMode && !v.isHero && !v.isCta && !v.isFaq && v.flow.length > 0 && !v.cards.length;
    if (flowMode && v.cards.length && !v.h) v.h = (v.flow.find(f => f.h2) || {}).text || '';
    if (v.isHero) {
      const h1 = (items.find(x => x.k === 'h' && x.level === 1) || {}).text || d.h1 || v.h;
      v.h1 = h1;
      v.cta = (items.find(x => x.k === 'text' && /^[A-ZА-ЯІЇЄҐ ’'—\-]{6,}$/.test(x.text) && !x.role) || {}).text || '';
      v.paras = v.paras.filter(p => p !== v.cta);
    }
    if (v.isCta) { if (!v.h) v.h = T.ctaH; if (!v.paras.length) v.paras = [T.ctaP]; }
    out.push(v);
  });
  if (d.template !== '404' && !out.some(v => v.isCta)) out.push({ id: 'contact', isCta: true, h: T.ctaH, paras: [T.ctaP], label: '', ctas: [], n: -1 });
  if (!out.some(v => v.isHero || v.isTool || v.is404)) {
    // pages without a hero block (privacy): label + H1 of the content block, the description as the lead
    const c = (d.blocks || [])[0] || { items: [] };
    const role = r => ((c.items || []).find(x => x.role === r) || {}).text || '';
    out.unshift({ id: 'top', isHero: true, n: 0, label: role('hero-label') || d.keyword || '', h1: d.h1 || d.name || '', paras: [d.description || ''], meta: role('updated'), stats: [], cta: '' });
  }
  if (d.faq && d.faq.length && !out.some(v => v.isFaq)) { const i = out.findIndex(v => v.isCta); out.splice(i < 0 ? out.length : i, 0, { id: 'faq', isFaq: true, h: T.faq, faq: d.faq, paras: [], n: -2 }); }
  return out;
}

// ---------------------------------------------------------------- per-page render context
function makeCtx(d, p) {
  const L = d.lang === 'en' ? 'en' : 'uk', T = UI[L];
  const links = (d.internalLinks || []).filter(l => !l.card && l.text && l.text.length > 2);
  const hasContact = d.template !== '404';
  // real URL of a content link on this page: same page → in-page anchor; EN pages never link to UK-only pages
  const href = (h) => {
    if (!h) return '';
    if (isExt(h)) return h;
    const [pth, hs] = h.split('#');
    if (hs && (pth === d.path || (pth === (L === 'en' ? '/en/' : '/') && hs === 'contact' && hasContact))) return '#' + hs;
    if (pth === d.path && !hs) return '';
    if (L === 'en' && pth && !pth.startsWith('/en/') && !/^\/(assets|fonts)\//.test(pth)) {
      const alt = ALT.get(pth);
      if (!alt) { report.push(`${d.path}: EN link to a UK-only page dropped: ${h}`); return ''; }
      return alt + (hs ? '#' + hs : '');
    }
    return h;
  };
  const used = new Set();
  // escape a text and turn the block's internalLinks into in-text links (first occurrence, once per page)
  const rich = (text, n) => {
    let s = esc(text);
    for (const l of links) {
      if (l.block !== n || used.has(l.text + '|' + l.href)) continue;
      const u = href(l.href); if (!u || u.startsWith('#')) continue;
      const k = esc(l.text);
      // first occurrence in plain text: not inside a tag, not inside an existing <a>
      let i = -1, from = 0;
      while ((i = s.indexOf(k, from)) >= 0) { const pre = s.slice(0, i); const inTag = pre.lastIndexOf('<') > pre.lastIndexOf('>'); const inA = (pre.match(/<a /g) || []).length > (pre.match(/<\/a>/g) || []).length; if (!inTag && !inA) break; from = i + 1; }
      if (i < 0) continue;
      if (s.replace(/<[^>]+>/g, '').trim() === l.text.trim()) continue; // the whole text is a button/card, not prose
      used.add(l.text + '|' + l.href);
      s = s.slice(0, i) + `<a href="${esc(u)}">${k}</a>` + s.slice(i + k.length);
    }
    return s;
  };
  return { d, p, L, T, href, rich, hasContact };
}

// ---------------------------------------------------------------- components
const eyebrow = (t, cls = '') => t ? `<div class="v-eb ${cls}">${esc(t)}</div>` : '';
function head(v, ctx, { long } = {}) {
  if (!v.label && !v.h) return '';
  const lg = long || (v.h || '').length > 46;
  return `<div class="v-head" data-reveal>${eyebrow(v.label)}${v.h ? `<h2 class="v-h2${lg ? ' v-long' : ''}">${esc(v.h)}</h2>` : ''}</div>`;
}
const leads = (v, ctx) => (v.paras || []).map(p => typeof p === 'string' ? `<p class="v-lead" data-reveal>${ctx.rich(p, v.n)}</p>` : `<h3 class="v-h2 v-long" data-reveal>${esc(p.h)}</h3>`).join('');
function facts(stats) {
  if (!stats || !stats.length) return '';
  return `<ul class="v-facts">${stats.map(s => `<li class="v-fact" data-reveal><b class="${String(s.v).length > 12 ? 'v-fact-l' : ''}">${esc(s.v)}</b>${s.k ? `<span>${esc(s.k)}</span>` : ''}</li>`).join('')}</ul>`;
}
function clist(list, cls = 'v-card-l') {
  if (!list || !list.length) return '';
  return `<ul class="${cls}">${list.map(x => `<li${x.neg ? ' class="v-neg"' : ''}>${esc(x.t)}</li>`).join('')}</ul>`;
}

function cards(v, ctx, theme, hTag) {
  if (!v.cards.length) return '';
  const n = v.cards.length, cols = n === 2 || n === 4 ? ' v-c2' : '';
  if (theme === 'dark') {
    return `<div class="v-items v-grid-top">${v.cards.map((c, i) => {
      const u = c.href ? ctx.href(c.href) : '';
      const tag = u ? 'a' : 'div';
      return `<${tag} class="v-item"${u ? ` href="${esc(u)}"` : ''} data-reveal>${c.top ? `<div class="v-num">${esc(c.top)}</div>` : `<div class="v-num">${esc(c.n || String(i + 1).padStart(2, '0'))}</div>`}`
        + `<${hTag} class="v-h3">${esc(c.t)}</${hTag}>${c.d ? `<p>${u ? esc(c.d) : ctx.rich(c.d, v.n)}</p>` : ''}${clist(c.list)}${c.tags ? `<div class="v-tags">${esc(c.tags)}</div>` : ''}${u ? `<span class="v-more">${esc(sentence(c.more || ctx.T.more))} →</span>` : ''}</${tag}>`;
    }).join('')}</div>`;
  }
  return `<div class="v-cards${cols} v-grid-top">${v.cards.map((c, i) => {
    const u = c.href ? ctx.href(c.href) : '';
    const tag = u ? 'a' : 'div';
    return `<${tag} class="v-card"${u ? ` href="${esc(u)}"` : ''} data-reveal><div class="v-num">${esc(c.top || c.n || String(i + 1).padStart(2, '0'))}</div>`
      + `<${hTag} class="v-h3">${esc(c.t)}</${hTag}>${c.d ? `<p>${u ? esc(c.d) : ctx.rich(c.d, v.n)}</p>` : ''}${clist(c.list)}${c.tags ? `<div class="v-tags">${esc(c.tags)}</div>` : ''}${u ? `<span class="v-more">${esc(sentence(c.more || ctx.T.more))} →</span>` : ''}</${tag}>`;
  }).join('')}</div>`;
}
function tiles(v, hTag) {
  if (!v.tiles.length) return '';
  return `<div class="v-items v-grid-top">${v.tiles.map((c, i) => `<div class="v-item" data-reveal><div class="v-num">${esc(c.n || String(i + 1).padStart(2, '0'))}</div><${hTag} class="v-h3">${esc(c.t)}</${hTag}></div>`).join('')}</div>`;
}
function rows(v, ctx) {
  if (!v.rows.length) return '';
  return `<ol class="v-rows v-grid-top">${v.rows.map(r => `<li data-reveal><span class="v-num">${esc(r.n)}</span><b>${r.href && ctx.href(r.href) ? `<a href="${esc(ctx.href(r.href))}">${esc(r.t)}</a>` : esc(r.t)}</b>${r.d ? `<p>${ctx.rich(r.d, v.n)}</p>` : ''}</li>`).join('')}</ol>`;
}
function chips(list, ctx) {
  if (!list || !list.length) return '';
  return `<ul class="v-chips v-grid-top">${list.map(c => { const u = c.href ? ctx.href(c.href) : ''; return `<li>${u ? `<a class="v-chip" href="${esc(u)}">${esc(c.t)}</a>` : `<span class="v-chip${c.neg ? ' v-neg' : ''}">${esc(c.t)}</span>`}</li>`; }).join('')}</ul>`;
}
function table(tb, light) {
  if (!tb) return '';
  const nc = Math.max(...tb.body.map(r => r.cells.length), tb.head.length);
  const cell = (x, i) => { const s = String(x ?? ''); const parts = s.split(' · '); return i > 0 && parts.length > 1 ? `<td class="v-split">${parts.map(p => `<span>${esc(p)}</span>`).join('')}</td>` : `<td>${esc(s)}</td>`; };
  return `<div class="v-grid-top${light ? ' v-tbl-l' : ''}" data-reveal><table class="v-tbl">${tb.head.length ? `<thead><tr>${tb.head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>` : ''}<tbody>`
    + tb.body.map(r => r.sec ? `<tr class="v-tsec"><td colspan="${nc}">${esc(r.cells.find(x => x != null && String(x).trim()))}</td></tr>` : `<tr>${r.cells.map(cell).join('')}</tr>`).join('') + '</tbody></table></div>';
}
function ctaBtns(v, ctx, theme) {
  const list = (v.ctas || []).map(c => ({ text: c.text, u: ctx.href(c.href) })).filter(c => c.u);
  if (!list.length) return '';
  return `<div class="v-btns">${list.map((c, i) => `<a class="${i === 0 && theme !== 'dark' ? 'v-btn' : 'v-btn-o'}" href="${esc(c.u)}"${isExt(c.u) && /^https?:/.test(c.u) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(sentence(c.text))}</a>`).join('')}</div>`;
}

// ---- hero
const FAM = [[/constructor/, 'code', 'type'], [/websites/, 'code', 'type'], [/bots/, 'telegram', 'present'], [/platforms|ecosystems/, 'crm', 'present'], [/ads/, 'chart', 'point'], [/seo/, 'seo', 'point'], [/pricing/, 'happy', 'present'], [/portfolio/, 'happy', 'wave'], [/blog/, 'content', 'present'], [/404/, 'surprised', 'think']];
function stage(pathname, alt) {
  const [, expr, pose] = FAM.find(([re]) => re.test(pathname)) || [null, 'happy', 'idle'];
  const poster = 'd-' + pose;
  return `<div class="v-hero-stage" data-hero-stage aria-hidden="true">${still(poster, { w: 460, eager: true, alt: '', attrs: 'data-hero-static' })}`
    + `<iu-mascot theme="dark" expression="${expr}" pose="${pose}" yaw="-0.35" poster="${poster}" follow aria-hidden="true">${still(poster, { w: 460 })}</iu-mascot></div>`; // inner poster: adopted by iu-mascot.js, wakes after load (the static still above is the first paint)
  void alt;
}
function crumbs(ctx) {
  const c = ctx.d.breadcrumbs || [];
  if (c.length < 2) return '';
  return `<nav class="v-crumbs" aria-label="${esc(ctx.T.crumbs)}"><ol>${c.map((x, i) => i === c.length - 1 ? `<li><span aria-current="page">${esc(x.name)}</span></li>` : `<li><a href="${esc(ctx.href(x.url) || x.url)}">${esc(x.name)}</a></li>`).join('')}</ol></nav>`;
}
function h1(text) {
  const w = String(text).trim().split(/\s+/);
  const k = w.length >= 4 ? 2 : 1; // template: «Розробка сайтів <span>під ключ</span>»
  const a = w.slice(0, -k).join(' '), b = w.slice(-k).join(' ');
  return `<h1 class="v-h1${text.length > 44 ? ' v-long' : ''}">${esc(a)} <span class="v-acc">${esc(b)}</span></h1>`;
}
function hero(v, ctx) {
  const { T, L, d } = ctx;
  const article = d.template === 'blog-post' || /^\/blog\/.+/.test(d.path) || /privacy/.test(d.path);
  const prices = L === 'en' ? '/en/pricing/' : '/pricing/', pf = L === 'en' ? '/en/portfolio/' : '/portfolio/';
  const second = d.path === prices ? [T.portfolio, pf] : [T.allPrices, prices];
  const btns = article ? '' : `<div class="v-btns"><a class="v-btn" data-cta href="#contact">${esc(sentence(v.cta) || T.discuss)}</a><a class="v-btn-o" href="${second[1]}">${esc(second[0])}</a></div>`;
  return `<section id="top" class="v-hero${article ? ' v-hero-s' : ''}"><div class="v-hero-glow"></div><div class="v-hero-in"><div class="v-hero-t">`
    + crumbs(ctx) + (v.label ? `<div class="v-eb v-hero-eb">${esc(v.label)}</div>` : '') + h1(v.h1)
    + (v.paras || []).map(p => `<p class="v-sub">${ctx.rich(p, v.n)}</p>`).join('') + (v.meta ? `<p class="v-sub v-prose-meta">${esc(v.meta)}</p>` : '')
    + btns + facts(v.stats) + `</div>${article ? '' : stage(d.path)}</div></section>`;
}

// ---- process (phone: Home Final Mobile timeline; desktop: columns)
const PSTILL = ['d-think', 'd-present', 'd-type', 'd-cheer', 'd-wave', 'd-point'];
function processSec(v, ctx, first) {
  const hTag = v.h ? 'h3' : 'h2';
  return `<section id="${first ? 'process' : v.id}" class="v-sec v-dark"><div class="v-wrap">${head(v, ctx)}${leads(v, ctx)}`
    + `<div class="v-proc"${first ? ' data-progress' : ''}>${first ? '<div class="v-proc-line"><i data-fill></i></div>' : ''}<ol class="v-proc-l">`
    + v.cards.map((c, i) => `<li class="v-pstep"${first ? ' data-pstep' : ''}><div class="v-pstep-n"><span>${esc(c.n || String(i + 1).padStart(2, '0'))}</span>${first && i < 6 ? still(PSTILL[i], { w: 92, crop: true }) : ''}</div>`
      + `<${hTag}>${esc(c.t)}</${hTag}>${c.d ? `<p>${ctx.rich(c.d, v.n)}</p>` : ''}${c.list && c.list.length ? clist(c.list) : ''}${c.tags ? `<div class="v-pm">${esc(c.tags)}</div>` : ''}</li>`).join('')
    + `</ol></div>${chips(v.chips, ctx)}${ctaBtns(v, ctx, 'dark')}</div></section>`;
}

// ---- prices
function tiersSec(v, ctx, theme, b0) {
  const { T } = ctx;
  const notes = (v.paras || []).filter(p => typeof p === 'string');
  return `<section id="${v.id}" class="v-sec v-${theme}"><div class="v-wrap">${head(v, ctx)}<div class="v-tiers v-grid-top">`
    + v.tiers.map(t => {
      const hot = !!t.badge;
      const c = t.cta && ctx.href(t.cta.href);
      const btn = c && !c.startsWith('#') ? `<a class="${hot ? 'v-btn' : 'v-btn-o'}" href="${esc(c)}">${esc(sentence(t.cta.text))}</a>` : `<a class="${hot ? 'v-btn' : 'v-btn-o'}" href="#contact">${esc(t.cta ? sentence(t.cta.text) : T.discuss)}</a>`;
      const inc = t.inc.map(x => ({ t: x.replace(/^[—+−]\s*/, ''), neg: /^[—−]/.test(x) }));
      return `<div class="v-tier${hot ? ' v-hot' : ''}" data-reveal>${hot ? `<span class="v-badge">${esc(t.badge)}</span>` : ''}<h3>${esc(t.name)}</h3><div class="v-price">${esc(t.price)}</div>${t.note ? `<div class="v-pnote">${esc(t.note)}</div>` : ''}${clist(inc)}${btn}</div>`;
    }).join('') + `</div>${notes.map(p => `<p class="v-note">${ctx.rich(p, v.n)}</p>`).join('')}</div></section>`;
  void b0;
}

// ---- cases with real screenshots
const SHOTS = [['transfer', 'transferkharkiv'], ['parrot school', 'parrotschool'], ['studentik', 'studentik'], ['respect', 'respectcar'], ['labro', 'labrobiocore'], ['gym4fit', 'gym4fit'], ['true bar', 'truebar']];
const shotOf = (name, dom) => { const s = `${name || ''} ${dom || ''}`.toLowerCase(); if (/bot|app\b|mini app/.test((name || '').toLowerCase())) return ''; const m = SHOTS.find(([k]) => s.includes(k) || s.replace(/\s/g, '').includes(k.replace(/\s/g, ''))); return m ? m[1] : ''; };
const urlOf = name => { const c = CASES.find(x => x.url && (name || '').toLowerCase().startsWith(x.name.toLowerCase().slice(0, 6))); return c ? c.url : ''; };
function caseVisual(name, sh, chat, sub) {
  if (sh) return `<div class="v-case-shot">${shot(sh, `${name} — screenshot`)}</div>`;
  if (chat && chat.length) return `<div class="v-case-shot"><div class="v-chat">${chat.map(c => `<span>${esc(c)}</span>`).join('')}</div></div>`;
  return `<div class="v-case-shot" aria-hidden="true"><div class="v-case-ph">${esc(name)}${sub ? `<small>${esc(sub)}</small>` : ''}</div></div>`;
}
function casesSec(v, ctx, hTag) {
  const { T } = ctx;
  const notes = (v.paras || []).filter(p => typeof p === 'string');
  return `<section id="${v.id}" class="v-sec v-light"><div class="v-wrap">${head(v, ctx)}<div class="v-cases v-grid-top">`
    + v.cards.map((c, i) => {
      const sh = shotOf(c.t), url = urlOf(c.t);
      return `<article class="v-case" data-reveal>${caseVisual(c.t, sh, null, c.tags)}<div class="v-num">${esc(c.top || String(i + 1).padStart(2, '0') + ' / ' + String(v.cards.length).padStart(2, '0'))}</div><${hTag}>${esc(c.t)}</${hTag}>`
        + `${c.d ? `<p>${ctx.rich(c.d, v.n)}</p>` : ''}${clist(c.list)}<div class="v-case-ft">${c.tags ? `<div class="v-tags">${esc(c.tags)}</div>` : '<span></span>'}${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(T.visit)} ↗</a>` : ''}</div></article>`;
    }).join('') + `</div>${notes.map(p => `<p class="v-note">${ctx.rich(p, v.n)}</p>`).join('')}${ctaBtns(v, ctx, 'light')}</div></section>`;
}
function projectsSec(v, ctx) {
  const { T } = ctx;
  let list;
  if (v.uk) {
    list = PROJECTS.map((p, i) => ({ num: `${p.num || String(i + 1).padStart(2, '0')} / ${String(PROJECTS.length).padStart(2, '0')}`, badge: p.c, name: p.n, tl: p.l, d: [], list: (p.b || []).map(t => ({ t })), stats: [], stack: '', link: p.href ? T.visit : '', href: p.href || '', dom: p.d || '', chat: p.chat }));
  } else {
    list = v.projects.map(p => ({ ...p, list: [], href: p.url || urlOf(p.name), dom: p.url ? p.link : '' }));
  }
  v._items = list.map(p => ({ name: p.name, url: p.href || '' }));
  return `<section id="projects" class="v-sec v-light"><div class="v-wrap"><div class="v-cases">`
    + list.map(p => {
      const sh = shotOf(p.name, p.dom);
      const id = ctx.d.path === '/en/portfolio/' ? ` id="p-${p.name.toLowerCase().replace(/ by infinite union$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}"` : '';
      return `<article class="v-case"${id} data-reveal>${caseVisual(p.name, sh, p.chat, p.badge)}<div class="v-num">${esc(p.num)}${p.badge ? ` · ${esc(p.badge)}` : ''}</div><h2>${esc(p.name)}</h2>`
        + (p.tl ? `<p class="v-case-tl">${esc(p.tl)}</p>` : '') + p.d.map(x => `<p>${ctx.rich(x, v.n)}</p>`).join('') + clist(p.list)
        + (p.stats.length ? `<ul class="v-case-stats">${p.stats.map(s => `<li><b>${esc(s.v)}</b>${esc(s.k)}</li>`).join('')}</ul>` : '')
        + `<div class="v-case-ft">${p.stack || p.services ? `<div class="v-tags">${esc([p.stack, p.services].filter(Boolean).join(' · '))}</div>` : '<span></span>'}`
        + (p.href ? `<a href="${esc(p.href)}" target="_blank" rel="noopener noreferrer">${esc(p.dom || T.visit)} ↗</a>` : (p.link ? `<span class="v-tags">${esc(p.link)}</span>` : '')) + `</div></article>`;
    }).join('') + '</div></div></section>';
}

// ---- FAQ
function faqSec(v, ctx, first) {
  v._faq = v.faq.map(f => ({ q: f.q, a: f.a }));
  return `<section id="${first ? 'faq' : v.id}" class="v-faq"><div class="v-faq-in">${eyebrow(v.label)}<h2 class="v-h2${(v.h || '').length > 46 ? ' v-long' : ''}" data-reveal>${esc(v.h || ctx.T.faq)}</h2>`
    + `<div class="v-faq-l">${v.faq.map(f => `<details data-reveal><summary><h3>${esc(f.q)}</h3><span aria-hidden="true">+</span></summary><p class="v-faq-a">${ctx.rich(f.a, v.n)}</p></details>`).join('')}</div>${leads(v, ctx)}</div></section>`;
}

// ---- prose (blog posts, privacy, constructor text)
function proseSec(v, ctx) {
  const parts = [];
  if (v.h && !v.flow.some(f => f.h2)) parts.push(`<h2>${esc(v.h)}</h2>`);
  for (const f of v.flow) {
    if (f.h2) { const m = f.text.match(/^(\d{1,2})\./); parts.push(`<h2${m ? ` id="s${+m[1]}"` : ''}>${esc(f.text)}</h2>`); }
    else if (f.h3) parts.push(`<h3>${esc(f.text)}</h3>`);
    else if (f.p) parts.push(`<p>${ctx.rich(f.text, v.n)}</p>`);
    else if (f.meta) parts.push(`<div class="v-eb">${esc(f.text)}</div>`);
    else if (f.list) { const t = f.ordered ? 'ol' : 'ul'; parts.push(`<${t}>${f.items.map(x => { const u = x.href ? ctx.href(x.href) : ''; return `<li>${u ? `<a href="${esc(u)}">${esc(x.text)}</a>` : ctx.rich(x.text, v.n)}</li>`; }).join('')}</${t}>`); }
    else if (f.link) { const u = ctx.href(f.href); parts.push(u ? `<p><a class="v-prose-lnk" href="${esc(u)}">${esc(f.text)}</a></p>` : `<p>${esc(f.text)}</p>`); }
    else if (f.table) parts.push(table(f.table, true));
  }
  return `<section id="${v.id}" class="v-prose-s"><div class="v-prose">${parts.join('')}</div></section>`;
}

// ---- contact (template CTA + lead form, the field contract of the home page / site.js forms())
function contactSec(v, ctx) {
  const { T, L } = ctx;
  const ms = [['Telegram', CONTACTS.tg], ['WhatsApp', CONTACTS.wa], ['Viber', CONTACTS.viber], [CONTACTS.tel.replace(/^\+380(\d\d)(\d{3})(\d\d)(\d\d)$/, '+380 $1 $2 $3 $4'), 'tel:' + CONTACTS.tel]];
  const tool = /constructor/.test(ctx.d.path);
  return `<section id="contact" class="v-ct"><div id="m-contact"></div><div class="v-ct-glow"></div><div class="v-ct-in">${eyebrow(v.label)}<h2 class="v-ct-h" data-reveal>${esc(v.h)}</h2>`
    + (v.paras || []).filter(p => typeof p === 'string').map(p => `<p class="v-ct-sub" data-reveal>${ctx.rich(p, v.n)}</p>`).join('')
    + `<ul class="v-ct-ms">${ms.map(([t, u]) => `<li><a href="${u}"${/^https/.test(u) ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(t).replace(/ /g, /^tel:/.test(u) ? '&nbsp;' : ' ')}</a></li>`).join('')}</ul>`
    + `<div class="v-ct-row"><div class="v-ct-m" aria-hidden="true">${still('d-point', { w: 560 })}</div>`
    + `<form class="v-form" data-lead novalidate aria-label="${esc(T.form)}"><input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="iu-hp">`
    + `<input class="v-in" type="text" name="cn" id="cn" placeholder="${esc(T.name)}" aria-label="${esc(T.name)}" autocomplete="name" aria-required="true">`
    + `<input class="v-in" type="text" name="cc" id="cc" placeholder="${esc(T.phone)}" aria-label="${esc(T.phone)}" autocomplete="tel" inputmode="text" aria-required="true">`
    + `<select class="v-in" name="ctype" aria-label="${esc(T.service)}"><option value="">${esc(T.service)}</option>${T.srv.map(s => `<option>${esc(s)}</option>`).join('')}</select>`
    + (tool ? `<textarea class="v-in" name="cp" placeholder="${esc(T.about)}" aria-label="${esc(T.about)}"></textarea>` : '')
    + `<button type="submit" class="v-send">${esc(T.send)}</button>`
    + `<a class="v-tg" href="${CONTACTS.tg}" target="_blank" rel="noopener noreferrer"><span>${esc(T.tg)}</span><span>@infiniteunion_manager</span></a>`
    + `<p class="v-consent">${esc(T.consent)} <a href="${L === 'en' ? '/en/services/privacy/' : '/services/privacy/'}">${esc(T.policy)}</a>.</p>`
    + `<div class="v-sent" data-sent role="status" aria-live="polite" hidden>${esc(T.ok)}</div></form></div></div></section>`;
}

// ---- generic block (problem, included-cards, types, cards, why-us, not-included, pricing-cards, related-*, stats …)
const LIGHT = new Set(['types', 'cards', 'related-services', 'related-posts', 'pricing-cards', 'pricing-tiers', 'posts-list', 'filters']);
const WHITE = new Set(['stats']);
function stdSec(v, ctx, theme) {
  const hTag = v.h ? 'h3' : 'h2';
  const body = leads(v, ctx) + facts(v.stats) + cards(v, ctx, theme, hTag) + tiles(v, hTag) + rows(v, ctx) + chips(v.chips, ctx) + table(v.table) + ctaBtns(v, ctx, theme);
  if (!body && !v.h) return '';
  return `<section id="${v.id}" class="v-sec v-${theme}"><div class="v-wrap">${head(v, ctx)}${body}</div></section>`;
}
function linksSec(v, ctx) {
  return `<section id="${v.id}" class="v-sec v-light" style="padding-top:0"><div class="v-wrap"><ul class="v-chips">${v.links.map(l => { const u = ctx.href(l.href); return u ? `<li><a class="v-chip" href="${esc(u)}">${esc(l.text)}</a></li>` : ''; }).join('')}</ul></div></section>`;
}
function postsSec(v, ctx) {
  return `<section id="posts" class="v-sec v-light"><div class="v-wrap"><div class="v-cards">${v.posts.map(p => (p.sec ? `<div class="v-head" style="flex-basis:100%;margin-top:24px">${eyebrow(p.sec)}</div>` : '')
    + `<a class="v-card" href="${esc(ctx.href(p.href))}" data-reveal><div class="v-num">${esc(p.tag)}</div><h2 class="v-h3">${esc(p.t)}</h2>${p.d ? `<p>${esc(p.d)}</p>` : ''}${p.meta ? `<div class="v-tags">${esc(p.meta)}</div>` : ''}<span class="v-more">${esc(sentence(p.more || ctx.T.more))} →</span></a>`).join('')}</div></div></section>`;
}
function stackSec(v, ctx) {
  return `<section id="${v.id}" class="v-sec v-dark"><div class="v-wrap">${head(v, ctx)}${leads(v, ctx)}<div class="v-stack v-grid-top">${v.groups.map(g => `<div class="v-stack-g" data-reveal>${g.cat ? `<div class="v-num">${esc(g.cat)}</div>` : ''}<ul>${g.items.map(x => `<li><b>${esc(x.t)}</b>${x.d ? `<span>${esc(x.d)}</span>` : ''}</li>`).join('')}</ul></div>`).join('')}</div></div></section>`;
}
function tickSec(v) {
  const one = v.marquee.map(t => `<span>${esc(t)}</span>`).join('');
  const dup = v.marquee.map(t => `<span class="v-dup" aria-hidden="true">${esc(t)}</span>`).join('');
  const secs = Math.max(18, Math.round(v.marquee.join('').length / 6));
  return `<div class="v-tick"><div class="v-tick-tr" data-marquee="${secs}">${one}${dup}</div></div>`;
}

// ---- 404 (content block: status, H1, text, links, geo)
function notFound(v, ctx) {
  const it = v.items; const role = r => (it.find(x => x.role === r) || {}).text || '';
  const h = (it.find(x => x.k === 'h' && x.level === 1) || {}).text || ctx.d.h1;
  const p = it.filter(x => x.k === 'text' && !x.role).map(x => x.text);
  const links = it.filter(x => x.k === 'link' && x.text !== 'INFINITE UNION');
  const [main, ...rest] = links; const contact = rest.find(l => /#contact/.test(l.href)); const chipsL = rest.filter(l => l !== contact);
  return `<section id="top" class="v-404"><div class="v-404-big" aria-hidden="true">404</div><div class="v-hero-glow"></div><div class="v-hero-in"><div class="v-hero-t">`
    + `<div class="v-eb">${esc(role('status'))}</div>${h1(h)}${p.map(x => `<p class="v-sub">${esc(x)}</p>`).join('')}`
    + `<div class="v-btns"><a class="v-btn" href="${esc(main.href)}">${esc(sentence(main.text.replace(/^←\s*/, '')))}</a>${contact ? `<a class="v-btn-o" href="${esc(contact.href)}">${esc(sentence(contact.text))}</a>` : ''}</div>`
    + `<ul class="v-chips v-grid-top">${chipsL.map(l => `<li><a class="v-chip" href="${esc(l.href)}">${esc(l.text)}</a></li>`).join('')}</ul><div class="v-404-geo">${esc(role('geo'))}</div></div>${stage('/404')}</div></section>`;
}

// ---- AI constructor (form block): hero + the tool
function toolSec(v, ctx) {
  const it = v.items, role = r => it.filter(x => x.role === r).map(x => x.text);
  const h = (it.find(x => x.k === 'h' && x.level === 1) || {}).text || ctx.d.h1;
  const plain = it.filter(x => x.k === 'text' && !x.role).map(x => x.text);
  const fields = it.filter(x => x.k === 'field'), buttons = it.filter(x => x.k === 'button');
  const ta = fields.find(f => f.type === 'textarea'), sels = fields.filter(f => f.type === 'select');
  // plain texts in source order: sub, «СТИЛЬ», «ТИП САЙТУ», «Генерацій сьогодні», order note
  const [sub, lStyle, lType, lRate, orderNote] = plain;
  const sel = (f, lbl, data) => `<label><span class="v-cx-lbl">${esc(lbl)}</span><select class="v-in" name="${esc(f.name)}" ${data}>${f.options.map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('')}</select></label>`;
  return `<section id="top" class="v-hero v-hero-s" style="align-items:flex-start"><div class="v-hero-glow"></div><div class="v-wrap" style="position:relative;width:100%">`
    + crumbs(ctx) + `<div class="v-eb v-hero-eb">${esc(role('panel-badge')[0] || '')}</div>${h1(h)}<p class="v-sub">${esc(sub)}</p>`
    + `<div class="v-cx" data-cx><div class="v-cx-p"><div class="v-cx-lbl">${esc(role('examples-label')[0] || '')}</div><div class="v-cx-chips">${role('chip').map(c => `<button type="button" data-cx-ex aria-pressed="false">${esc(c)}</button>`).join('')}</div>`
    + `<label class="v-cx-lbl" for="cx-prompt">${esc(role('input-label')[0] || '')}</label><textarea class="v-in" id="cx-prompt" name="prompt" data-cx-prompt rows="5" placeholder="${esc(ta ? ta.placeholder : '')}"></textarea>`
    + `<div class="v-cx-two">${sel(sels[0], lStyle, 'data-cx-style')}${sel(sels[1], lType, 'data-cx-type')}</div>`
    + `<button type="button" class="v-send" data-cx-go>${esc(buttons[0] ? buttons[0].text : '')}</button>`
    + `<div class="v-cx-rate"><span>${esc(lRate)}</span><span class="v-cx-dots" data-cx-dots aria-hidden="true"><i></i><i></i><i></i></span></div><p class="v-cx-rate" data-cx-status role="status" aria-live="polite" style="margin:0"></p>`
    + `<div class="v-cx-order" data-cx-order hidden><button type="button" class="v-btn-o" style="white-space:normal">${esc(buttons[1] ? buttons[1].text : '')}</button></div><p class="v-cx-order" style="margin:0"><span style="font-size:15px;line-height:1.45;color:#b8b0ab">${esc(orderNote)}</span></p></div>`
    + `<div class="v-cx-v"><div class="v-cx-bar" aria-hidden="true"><i></i><i></i><i></i><span class="v-cx-url" data-cx-url>${esc(role('toolbar-url')[0] || '')}</span></div><div class="v-cx-frame">`
    + `<div class="v-cx-empty" data-cx-empty>${still('d-think', { w: 160 })}<b>${esc(role('empty-title')[0] || '')}</b><span>${esc(role('empty-sub')[0] || '')}</span></div>`
    + `<div class="v-cx-load" data-cx-load hidden><b data-cx-lt>${esc(role('loading-text')[0] || '')}</b><div class="v-cx-prog"><i data-cx-prog></i></div><span data-cx-ls>${esc(role('loading-step')[0] || '')}</span></div>`
    + `<iframe title="${esc(role('empty-title')[0] || 'Preview')}" sandbox="" hidden></iframe><div class="v-cx-wm" aria-hidden="true">${esc(role('watermark')[0] || '')}</div></div></div></div></div></section>`;
}

// ---------------------------------------------------------------- chrome: header, menu, footer, sticky bar
function langSwitch(ctx) {
  const { p, L } = ctx;
  const alt = p.alt || (L === 'en' ? '/' : '/en/');
  const uk = L === 'uk' ? p.path : alt, en = L === 'en' ? p.path : alt;
  return `<div class="v-lang"><a href="${uk}" hreflang="uk" lang="uk"${L === 'uk' ? ' aria-current="true"' : ''}>UA</a><a href="${en}" hreflang="en" lang="en"${L === 'en' ? ' aria-current="true"' : ''}>EN</a></div>`;
}
const logo = (L, tag = 'a') => `<${tag} class="v-logo"${tag === 'a' ? ` href="${L === 'en' ? '/en/' : '/'}"` : ''} translate="no"><span class="v-logo-b">IU</span><span class="v-logo-t">INFINITE UNION</span></${tag}>`;
function header(ctx) {
  const { T, L, p, hasContact } = ctx;
  const cta = hasContact ? '#contact' : (L === 'en' ? '/en/#contact' : '/#contact');
  const cur = u => u === p.path ? ' aria-current="page"' : '';
  return `<header class="v-hd"><div class="v-hd-in">${logo(L)}<nav class="v-nav" aria-label="${L === 'en' ? 'Main' : 'Головне меню'}">${T.nav.map(([t, u]) => `<a href="${u}"${cur(u)}>${esc(t)}</a>`).join('')}</nav>`
    + `<div class="v-hd-r">${langSwitch(ctx)}<a class="v-btn-s" href="${cta}">${esc(T.discuss)}</a></div>`
    + `<button type="button" class="v-burger" data-open-menu aria-controls="v-menu" aria-expanded="false" aria-haspopup="dialog" aria-label="${esc(T.menu)}"><span></span><span></span></button></div></header>`
    + `<div id="v-menu" class="v-menu" data-menu data-off="translateY(-14px)" role="dialog" aria-modal="true" aria-hidden="true" aria-label="${esc(T.menu)}">`
    + `<div class="v-menu-top">${logo(L, 'span')}<button type="button" class="v-menu-x" data-close-menu aria-label="${esc(T.close)}">×</button></div>`
    + `<nav class="v-menu-nav" aria-label="${esc(T.menu)}">${T.nav.map(([t, u]) => `<a href="${u}"${cur(u)}>${esc(t)}</a>`).join('')}<a class="v-menu-cta" href="${cta}">${esc(T.discuss)}</a></nav>`
    + langSwitch(ctx) + still('d-wave', { w: 216, cls: 'v-menu-still' }) + '</div>';
}
function footer(ctx) {
  const { T, L, p } = ctx;
  const cur = u => u === p.path ? ' aria-current="page"' : '';
  const col = (title, links) => `<details class="v-ft-c" data-foot open><summary><span>${esc(title)}</span><span aria-hidden="true">+</span></summary><div class="v-ft-l">${links.map(([t, u, ext]) => `<a href="${u}"${cur(u)}${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}${u === '/en/' && L === 'uk' ? ' hreflang="en" lang="en"' : ''}${u === '/' && L === 'en' && t === 'Українська' ? ' hreflang="uk" lang="uk"' : ''}>${esc(t)}</a>`).join('')}</div></details>`;
  const contacts = [['Telegram: @infiniteunion_manager', CONTACTS.tg, 1], ['WhatsApp', CONTACTS.wa, 1], ['Viber', CONTACTS.viber], [CONTACTS.tel, 'tel:' + CONTACTS.tel], [CONTACTS.email, 'mailto:' + CONTACTS.email], ['Instagram', CONTACTS.instagram, 1], [L === 'en' ? 'Telegram channel' : 'Telegram-канал', CONTACTS.channel, 1]];
  return `<footer class="v-ft"><div class="v-ft-g"><div class="v-ft-brand">${logo(L)}<p>${esc(T.footAbout)}</p></div>${T.foot.map(([t, l]) => col(t, l)).join('')}${col(T.contacts, contacts)}</div>`
    + `<div class="v-ft-b"><span translate="no">© 2026 INFINITE UNION</span><a href="${L === 'en' ? '/en/services/privacy/' : '/services/privacy/'}">${esc(T.privacy)}</a></div></footer>`;
}
function bar(ctx) {
  const { T, L, p, hasContact } = ctx;
  const prices = L === 'en' ? '/en/pricing/' : '/pricing/';
  const second = p.path === prices ? [T.portfolio, L === 'en' ? '/en/portfolio/' : '/portfolio/'] : [T.price, prices];
  return `<div class="v-bar" data-bar><a href="${hasContact ? '#contact' : (L === 'en' ? '/en/#contact' : '/#contact')}">${esc(T.discuss)}</a><a href="${second[1]}">${esc(second[0])}</a></div>`;
}

// ---------------------------------------------------------------- page assembly
function renderMain(blocks, ctx) {
  const out = []; let alt = 0, prevTheme = '', procFirst = true, faqFirst = true, ctaDone = false;
  for (const v of blocks) {
    let html = '', theme = '';
    if (v.is404) html = notFound(v, ctx);
    else if (v.isTool) html = toolSec(v, ctx);
    else if (v.isHero) html = hero(v, ctx);
    else if (v.isMarquee) html = tickSec(v);
    else if (v.isLinks) html = linksSec(v, ctx);
    else if (v.isPosts) html = postsSec(v, ctx);
    else if (v.isProjects) html = projectsSec(v, ctx);
    else if (v.isStack) html = stackSec(v, ctx);
    else if (v.isCta && !ctaDone) { html = contactSec(v, ctx); ctaDone = true; }
    else if (v.isCta) { theme = 'dark'; html = stdSec({ ...v, ctas: [{ text: ctx.T.discuss, href: '#contact' }, ...(v.ctas || [])] }, ctx, theme); }
    else if (v.isFaq) { html = faqSec(v, ctx, faqFirst); faqFirst = false; }
    else if (v.isProcess) { html = processSec(v, ctx, procFirst); procFirst = false; theme = 'dark'; }
    else if (v.isTiers) { theme = 'light'; html = tiersSec(v, ctx, theme); }
    else if (v.isCases) html = casesSec(v, ctx, v.h ? 'h3' : 'h2');
    else if (v.isArticle) html = proseSec(v, ctx);
    else {
      theme = WHITE.has(v.type) ? 'white' : LIGHT.has(v.type) ? 'light' : (v.type === 'problem' || v.type === 'included-cards' || v.type === 'not-included' || v.type === 'pricing-table') ? 'dark' : (alt++ % 2 ? 'light' : 'dark');
      html = stdSec(v, ctx, theme);
    }
    if (!html) continue;
    // two sections of the same background in a row get a hairline between them
    if (theme && theme === prevTheme) html = html.replace(/class="v-sec /, 'class="v-sec v-sep ');
    prevTheme = theme || (v.isCases || v.isProjects || v.isPosts ? 'light' : v.isFaq ? 'white' : '');
    out.push(html);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- assets: CSS + JS (one bundle for all inner pages)
const critical = minCss(read('src/v3/fonts.css')) + minCss(read('src/v3/v3.css')) + minCss(read('src/v3/pages.css'));
const jsSrc = siteJs() + '\n' + read('src/v3/pages.js');
const js = (await minify(jsSrc, { module: true, compress: { passes: 2 }, mangle: true })).code;
const jsName = `v3p.${hash(js)}.js`;
fs.mkdirSync('assets/js', { recursive: true });
for (const f of fs.readdirSync('assets/js')) if (/^v3p\.[0-9a-f]{10}\.js$/.test(f) && f !== jsName) fs.rmSync(path.join('assets/js', f));
fs.writeFileSync(path.join('assets/js', jsName), js + '\n');

const OG = { pricing: 'pricing', portfolio: 'portfolio', blog: 'blog', post: 'blog', '404': 'home' };
const P404 = { path: '/404.html', lang: 'uk', type: '404', name: '404', noindex: true, title: '404 — сторінку не знайдено | Infinite Union', description: 'Сторінку не знайдено. Поверніться на головну Infinite Union або оберіть послугу: сайти, Telegram-боти, реклама та SEO.' };

const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json') && !SKIP.has(f)).sort();
for (const f of files) {
  const key = f.replace(/\.json$/, '');
  if (only.length && !only.includes(key)) continue;
  const d = JSON.parse(read(path.join(DIR, f)));
  const p = d.template === '404' ? P404 : byPath.get(d.path);
  if (!p) { report.push(`${f}: no pages.json entry for ${d.path}`); continue; }
  const ctx = makeCtx(d, p);
  const blocks = norm(d, ctx.T);
  const mainHtml = renderMain(blocks, ctx);
  const faq = blocks.filter(v => v._faq).flatMap(v => v._faq);
  const items = (blocks.find(v => v._items) || {})._items || [];
  const scripts = [GTM, GTAG, BOOT, SPEC];
  const L = ctx.L;
  const preFonts = [CORE_FONT]; // the Onest core subset (scripts/v3-fonts.mjs) renders the whole first screen, UK and EN
  const og = `/assets/img/og/${L === 'en' ? 'en' : (OG[p.type] || 'service')}.jpg`;
  const out = `<!DOCTYPE html>
<html lang="${L}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="${csp(scripts.map(sha256))}">
<meta name="referrer" content="strict-origin-when-cross-origin">
${seoHead(p, { faq, items, ogImage: og })}
<script>${BOOT}</script>
${preFonts.map(x => `<link rel="preload" href="${x}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<style>${critical}</style>
<script>${GTM}</script>
<script>${GTAG}</script>
<script type="speculationrules">${SPEC}</script>
</head>
<body>
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-WXZW3NHF" height="0" width="0" style="display:none;visibility:hidden" title="Google Tag Manager"></iframe></noscript>
<a class="iu-skip" href="#main">${esc(ctx.T.skip)}</a>
<!--email_off-->
<div class="v-root" data-v3="m">
${header(ctx)}
<main id="main">
${mainHtml}
</main>
${footer(ctx)}
${bar(ctx)}
</div>
<!--/email_off-->
<script type="module" src="/assets/js/${jsName}"></script>
</body>
</html>
`;
  const file = d.template === '404' ? '404.html' : d.path.slice(1) + 'index.html';
  fs.mkdirSync(path.dirname(file) || '.', { recursive: true });
  fs.writeFileSync(file, fontStacks(out).replace(/[ \t]+$/gm, ''));
  console.log(`wrote ${file} (${(Buffer.byteLength(out) / 1024).toFixed(0)} KB, faq ${faq.length}${items.length ? ', items ' + items.length : ''})`);
}
for (const r of report) console.warn('warn', r);
console.log(`bundle ${jsName} (${(js.length / 1024).toFixed(1)} KB), critical CSS ${(critical.length / 1024).toFixed(1)} KB`);
