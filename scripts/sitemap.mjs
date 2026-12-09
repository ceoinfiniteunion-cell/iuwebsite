// Generates sitemap.xml from scripts/pages.json.
// lastmod = the date the page's CONTENT last changed — not the file's commit date: every rebuild rewrites all HTML
// (hashed asset names, shared CSS), which stamped all 40 URLs with the same day and made lastmod a useless signal for
// Google (Search Console: «Discovered – currently not indexed»). A fingerprint of the <main> text (+ title and
// description) is kept in scripts/lastmod.json; the date moves only when that fingerprint changes.
// First sight of a page: if its text equals the version on `main`, the date of the last commit on `main` that touched
// its content source is used, otherwise today.
// Usage: node scripts/sitemap.mjs
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parse } from 'node-html-parser';

const cfg = JSON.parse(fs.readFileSync(new URL('./pages.json', import.meta.url)));
const STORE = new URL('./lastmod.json', import.meta.url);
const SITE = cfg.site;
const fileOf = p => (p.path === '/' ? 'index.html' : p.path.slice(1) + 'index.html');
const keyOf = p => (p.path === '/' ? 'home' : p.path.replace(/^\/|\/$/g, '').replace(/\//g, '__'));
const today = () => new Date().toISOString().slice(0, 10);
const git = args => { try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

function fingerprint(html) {
  const r = parse(html);
  const main = r.querySelector('main') || r.querySelector('body');
  if (!main) return '';
  for (const n of main.querySelectorAll('script, style, noscript, svg')) n.remove();
  const meta = [r.querySelector('title')?.text, r.querySelector('meta[name="description"]')?.getAttribute('content')].join('\n');
  const text = (meta + '\n' + main.text).replace(/\s+/g, ' ').trim();
  return crypto.createHash('sha1').update(text).digest('hex').slice(0, 16);
}

function seedDate(p, fp) {
  const onMain = git(['show', `main:${fileOf(p)}`]);
  if (onMain && fingerprint(onMain) === fp) {
    const src = [`design/content/${keyOf(p)}.json`, p.path === '/' ? 'design/IU Home v2.dc.html' : '', fileOf(p)].filter(Boolean);
    for (const s of src) { const d = git(['log', '-1', '--format=%cs', 'main', '--', s]); if (d) return d; }
  }
  return today();
}

export function sitemapXml() {
  const store = fs.existsSync(STORE) ? JSON.parse(fs.readFileSync(STORE, 'utf8')) : {};
  const pages = cfg.pages.filter(p => !p.noindex && fs.existsSync(fileOf(p)));
  const urls = pages.map(p => {
    const fp = fingerprint(fs.readFileSync(fileOf(p), 'utf8'));
    const s = store[p.path];
    if (!s || s.fp !== fp) store[p.path] = { fp, date: s ? today() : seedDate(p, fp) };
    const alt = p.alt ? [
      ['uk', p.lang === 'uk' ? p.path : p.alt],
      ['en', p.lang === 'en' ? p.path : p.alt],
      ['x-default', p.lang === 'uk' ? p.path : p.alt],
    ].map(([l, h]) => `\n    <xhtml:link rel="alternate" hreflang="${l}" href="${SITE}${h}"/>`).join('') : '';
    return `  <url>\n    <loc>${SITE}${p.path}</loc>\n    <lastmod>${store[p.path].date}</lastmod>${alt}\n  </url>`;
  });
  const keep = Object.fromEntries(Object.keys(store).sort().filter(k => pages.some(p => p.path === k)).map(k => [k, store[k]]));
  fs.writeFileSync(STORE, JSON.stringify(keep, null, 1) + '\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join('\n')}
</urlset>
`;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  fs.writeFileSync('sitemap.xml', sitemapXml());
  console.log('sitemap.xml written');
}
