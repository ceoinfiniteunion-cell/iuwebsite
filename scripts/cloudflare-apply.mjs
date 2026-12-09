// Cloudflare hardening for infiniteunion.com.ua — idempotent, dry-run by default.
//
//   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node scripts/cloudflare-apply.mjs            # dry run: backup + plan
//   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node scripts/cloudflare-apply.mjs --apply    # make the changes
//   … --apply --only=origin,csp,cache,settings,pages                                            # subset
//
// Token (My Profile → API Tokens → Create custom token):
//   Zone · infiniteunion.com.ua: Zone Read, Zone Settings Edit, Zone WAF Edit, Transform Rules Edit, Cache Rules Edit
//   Account: Cloudflare Pages Edit            (the token value is read from the env only and never printed)
//
// (a) origin   — the POST guard on api.infiniteunion.com.ua checks Origin instead of Referer
//                (allowed: https://infiniteunion.com.ua, https://www.infiniteunion.com.ua; OPTIONS passes)
// (b) csp      — Content-Security-Policy response header = the CSP <meta> of the current build + frame-ancestors 'none'
//                (site hosts only; the existing security headers are kept). The applied value is written to
//                scripts/cloudflare-csp.applied.txt — `npm run check:static` warns when the build's CSP drifts from it,
//                because header + meta are BOTH enforced: re-run `--only=csp` after changing an inline script.
// (c) cache    — /assets/{js,css,3d}/ (content-hashed) → public, max-age=31536000, immutable; fonts/img → 30 days;
//                HTML → no-cache (revalidate with ETag on every visit, so a deploy is visible at once)
// (d) pages    — Cloudflare Pages project iu-preview (production branch main), deploys _preview/ (noindex build)
// (e) settings — SSL Full (strict) [only if the origin cert verifies], Always Use HTTPS, HTTP/3, Brotli, Early Hints
//
// Every run first writes cloudflare-backup-<date>.json (all touched rulesets + settings) for rollback.
import fs from 'node:fs';
import tls from 'node:tls';
import { execFileSync } from 'node:child_process';

const ZONE_NAME = 'infiniteunion.com.ua';
const SITE_HOSTS = ['infiniteunion.com.ua', 'www.infiniteunion.com.ua'];
const API_HOST = 'api.infiniteunion.com.ua';
const PAGES_PROJECT = 'iu-preview';
const arg = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1];
const APPLY = process.argv.includes('--apply');
const ONLY = new Set((arg('only') || 'origin,csp,cache,settings,pages').split(','));
const TOKEN = process.env.CLOUDFLARE_API_TOKEN;
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
if (!TOKEN) { console.error('CLOUDFLARE_API_TOKEN is not set'); process.exit(2); }

const cf = async (method, path, body) => {
  const r = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!j.success) throw new Error(`${method} ${path} → ${r.status} ${JSON.stringify(j.errors || j).slice(0, 300)}`);
  return j.result;
};
const log = (...a) => console.log(APPLY ? '[apply]' : '[dry-run]', ...a);
const entrypoint = async (zone, phase) => {
  try { return await cf('GET', `/zones/${zone}/rulesets/phases/${phase}/entrypoint`); } catch (e) { if (/10003|not found|404/i.test(e.message)) return null; throw e; }
};
// add or replace one rule (matched by its description) in a phase entrypoint
const upsertRule = async (zone, phase, rule) => {
  const ep = await entrypoint(zone, phase);
  const old = ep?.rules?.find(r => r.description === rule.description);
  if (old && old.expression === rule.expression && JSON.stringify(old.action_parameters || {}) === JSON.stringify(rule.action_parameters || {}) && old.action === rule.action) { log(`${phase}: "${rule.description}" already up to date`); return; }
  log(`${phase}: ${old ? 'update' : 'create'} "${rule.description}"`);
  if (!APPLY) return;
  if (!ep) await cf('PUT', `/zones/${zone}/rulesets/phases/${phase}/entrypoint`, { rules: [rule] });
  else if (old) await cf('PATCH', `/zones/${zone}/rulesets/${ep.id}/rules/${old.id}`, rule);
  else await cf('POST', `/zones/${zone}/rulesets/${ep.id}/rules`, rule);
};

const [zone] = await cf('GET', `/zones?name=${ZONE_NAME}`).then(z => z.map(x => x.id));
if (!zone) { console.error(`token has no access to ${ZONE_NAME}`); process.exit(2); }

// ---------------------------------------------------------------- backup
const PHASES = ['http_request_firewall_custom', 'http_response_headers_transform', 'http_request_cache_settings'];
const SETTINGS = ['ssl', 'always_use_https', 'http3', 'brotli', 'early_hints'];
const backup = { zone: ZONE_NAME, at: new Date().toISOString(), rulesets: {}, settings: {} };
for (const ph of PHASES) backup.rulesets[ph] = await entrypoint(zone, ph);
for (const s of SETTINGS) backup.settings[s] = (await cf('GET', `/zones/${zone}/settings/${s}`)).value;
const bf = `cloudflare-backup-${backup.at.slice(0, 10)}.json`;
if (!fs.existsSync(bf)) fs.writeFileSync(bf, JSON.stringify(backup, null, 2) + '\n');
console.log(`backup → ${bf} (restore: PUT /zones/:zone/rulesets/phases/<phase>/entrypoint with the saved rules; PATCH settings)`);

// ---------------------------------------------------------------- (a) POST guard by Origin
if (ONLY.has('origin')) {
  const fw = backup.rulesets.http_request_firewall_custom;
  const allowed = SITE_HOSTS.map(h => `"https://${h}"`).join(' ');
  const expression = `(http.host eq "${API_HOST}" and http.request.method eq "POST" and not any(http.request.headers["origin"][*] in {${allowed}}))`;
  const old = fw?.rules?.find(r => r.action === 'block' && r.expression.includes(API_HOST) && /referer|origin/i.test(r.expression));
  const rule = { action: 'block', expression, description: old?.description || 'api: POST only from the site (Origin)', enabled: true };
  if (old && old.expression === expression) log('firewall: Origin rule already in place');
  else {
    log(`firewall: ${old ? `replace rule ${old.id} (Referer → Origin)` : 'create Origin rule'}\n    ${expression}`);
    if (APPLY) {
      if (old) await cf('PATCH', `/zones/${zone}/rulesets/${fw.id}/rules/${old.id}`, rule);
      else await upsertRule(zone, 'http_request_firewall_custom', rule);
    }
  }
}

// ---------------------------------------------------------------- (b) CSP header
if (ONLY.has('csp')) {
  const html = fs.readFileSync('index.html', 'utf8');
  const meta = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];
  if (!meta) throw new Error('no CSP <meta> in index.html — build first');
  const csp = `${meta.replace(/;\s*$/, '')}; frame-ancestors 'none'`;
  await upsertRule(zone, 'http_response_headers_transform', {
    action: 'rewrite', enabled: true, description: 'site: Content-Security-Policy header (= meta + frame-ancestors)',
    expression: `(http.host in {${SITE_HOSTS.map(h => `"${h}"`).join(' ')}})`,
    action_parameters: { headers: { 'Content-Security-Policy': { operation: 'set', value: csp } } },
  });
  if (APPLY) fs.writeFileSync('scripts/cloudflare-csp.applied.txt', csp + '\n');
}

// ---------------------------------------------------------------- (c) caching
if (ONLY.has('cache')) {
  const host = `http.host in {${SITE_HOSTS.map(h => `"${h}"`).join(' ')}}`;
  const hashed = `(${host} and (starts_with(http.request.uri.path, "/assets/js/") or starts_with(http.request.uri.path, "/assets/css/") or starts_with(http.request.uri.path, "/assets/3d/")))`;
  const media = `(${host} and (starts_with(http.request.uri.path, "/assets/fonts/") or starts_with(http.request.uri.path, "/assets/img/")))`;
  const html = `(${host} and not starts_with(http.request.uri.path, "/assets/") and (ends_with(http.request.uri.path, "/") or ends_with(http.request.uri.path, ".html")))`;
  const year = 31536000, month = 2592000;
  await upsertRule(zone, 'http_request_cache_settings', { action: 'set_cache_settings', enabled: true, description: 'site: hashed assets — 1 year at the edge', expression: hashed, action_parameters: { cache: true, edge_ttl: { mode: 'override_origin', default: year }, browser_ttl: { mode: 'override_origin', default: year } } });
  await upsertRule(zone, 'http_request_cache_settings', { action: 'set_cache_settings', enabled: true, description: 'site: fonts/img — 30 days', expression: media, action_parameters: { cache: true, edge_ttl: { mode: 'override_origin', default: month }, browser_ttl: { mode: 'override_origin', default: month } } });
  // the browser gets an explicit Cache-Control (immutable for hashed files; HTML always revalidates)
  await upsertRule(zone, 'http_response_headers_transform', { action: 'rewrite', enabled: true, description: 'site: Cache-Control immutable for hashed assets', expression: hashed, action_parameters: { headers: { 'Cache-Control': { operation: 'set', value: `public, max-age=${year}, immutable` } } } });
  await upsertRule(zone, 'http_response_headers_transform', { action: 'rewrite', enabled: true, description: 'site: Cache-Control 30 days for fonts/img', expression: media, action_parameters: { headers: { 'Cache-Control': { operation: 'set', value: `public, max-age=${month}` } } } });
  await upsertRule(zone, 'http_response_headers_transform', { action: 'rewrite', enabled: true, description: 'site: HTML revalidates every visit', expression: html, action_parameters: { headers: { 'Cache-Control': { operation: 'set', value: 'no-cache' } } } });
}

// ---------------------------------------------------------------- (e) zone settings
if (ONLY.has('settings')) {
  // Full (strict) needs a valid certificate on the origin (GitHub Pages) — verify before switching
  const ok = await new Promise(res => { const s = tls.connect({ host: 'ceoinfiniteunion-cell.github.io', servername: ZONE_NAME, port: 443, timeout: 10000 }, () => { res(s.authorized); s.end(); }); s.on('error', () => res(false)); s.on('timeout', () => { s.destroy(); res(false); }); });
  const want = { ssl: ok ? 'strict' : backup.settings.ssl, always_use_https: 'on', http3: 'on', brotli: 'on', early_hints: 'on' };
  if (!ok) console.warn('origin certificate for the zone does not verify — SSL mode left as is');
  for (const [k, v] of Object.entries(want)) {
    if (backup.settings[k] === v) { log(`setting ${k} = ${v} (already)`); continue; }
    log(`setting ${k}: ${backup.settings[k]} → ${v}`);
    if (APPLY) await cf('PATCH', `/zones/${zone}/settings/${k}`, { value: v });
  }
}

// ---------------------------------------------------------------- (d) Pages preview
if (ONLY.has('pages')) {
  if (!ACCOUNT) console.warn('CLOUDFLARE_ACCOUNT_ID not set — skipping Pages');
  else {
    const exists = await cf('GET', `/accounts/${ACCOUNT}/pages/projects/${PAGES_PROJECT}`).then(() => true, () => false);
    log(`pages: project ${PAGES_PROJECT} ${exists ? 'exists' : 'will be created'}`);
    if (APPLY) {
      if (!exists) await cf('POST', `/accounts/${ACCOUNT}/pages/projects`, { name: PAGES_PROJECT, production_branch: 'main' });
      execFileSync('npm', ['run', 'build:site'], { stdio: 'inherit' });
      execFileSync('node', ['scripts/build-preview.mjs'], { stdio: 'inherit' });
      const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD']).toString().trim();
      execFileSync('npx', ['--yes', 'wrangler@4', 'pages', 'deploy', '_preview', '--project-name', PAGES_PROJECT, '--branch', branch, '--commit-dirty=true'], { stdio: 'inherit', env: process.env });
      console.log(`preview: https://${branch.replace(/[^a-z0-9-]/gi, '-').toLowerCase()}.${PAGES_PROJECT}.pages.dev/`);
    }
  }
}
console.log(APPLY ? 'done.' : 'dry run only — add --apply to make these changes.');
