// Preview build for Cloudflare Pages (iu-preview): a copy of _site/ that can never be indexed.
// _preview/ = _site/ + `X-Robots-Tag: noindex` on every response (_headers), robots.txt Disallow: /,
// <meta name="robots" content="noindex, nofollow"> on every page, no CNAME. Production output is untouched.
// Usage: npm run build:site && node scripts/build-preview.mjs && npx wrangler pages deploy _preview --project-name iu-preview --branch <branch>
import fs from 'node:fs';
import path from 'node:path';

const SRC = '_site', OUT = '_preview';
if (!fs.existsSync(SRC)) { console.error('run `npm run build:site` first'); process.exit(1); }
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(SRC, OUT, { recursive: true });
fs.rmSync(path.join(OUT, 'CNAME'), { force: true });
fs.writeFileSync(path.join(OUT, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
fs.writeFileSync(path.join(OUT, '_headers'), '/*\n  X-Robots-Tag: noindex, nofollow\n');

let n = 0;
const walk = d => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.html')) {
      const s = fs.readFileSync(p, 'utf8');
      const t = s.replace(/<meta name="robots" content="[^"]*">/, '<meta name="robots" content="noindex, nofollow">');
      fs.writeFileSync(p, t.includes('content="noindex, nofollow"') ? t : t.replace('<head>', '<head><meta name="robots" content="noindex, nofollow">'));
      n++;
    }
  }
};
walk(OUT);
console.log(`build-preview: ${n} pages → ${OUT}/ (noindex everywhere)`);
