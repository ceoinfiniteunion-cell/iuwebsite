// Before/after tables (markdown) from two perf-audit runs: node scripts/perf-report.mjs docs/perf/before docs/perf/after
// before INP can come from a separate run dir (third arg) when the INP probe changed between runs.
import fs from 'node:fs';
import path from 'node:path';

const [B, A, BI] = process.argv.slice(2);
const j = (d, f) => { try { return JSON.parse(fs.readFileSync(path.join(d, f), 'utf8')); } catch { return {}; } };
const lb = j(B, 'lh.json'), la = j(A, 'lh.json'), fb = j(B, 'film.json'), fa = j(A, 'film.json'), ib = j(BI || B, 'inp.json'), ia = j(A, 'inp.json');
const pages = [...new Set(Object.keys(la).map(k => k.split(' ')[1]))];
const s = v => (v === undefined || v === null ? '—' : v);
const ar = (b, a) => `${s(b)} → **${s(a)}**`;
const sec = ms => (ms == null ? '—' : (ms / 1000).toFixed(2));
const inpMax = r => (r ? Math.max(0, ...Object.values(r).filter(v => typeof v === 'number' && v >= 0).slice(0, -1)) : null);
const out = [];
for (const form of ['mobile', 'desktop']) {
  out.push(`\n**Lighthouse ${form}** (median of 3; local prod-like server: Brotli, immutable assets; analytics blocked like LHCI)\n`);
  out.push('| page | Perf | LCP, s | CLS | TBT, ms | weight, KB | JS, KB | INP max, ms |', '|---|---|---|---|---|---|---|---|');
  for (const p of pages) {
    const b = lb[`${form} ${p}`] || {}, a = la[`${form} ${p}`] || {};
    out.push(`| ${p} | ${ar(b.perf, a.perf)} | ${ar(sec(b.lcp), sec(a.lcp))} | ${ar(b.cls, a.cls)} | ${ar(b.tbt, a.tbt)} | ${ar(b.kb, a.kb)} | ${ar(b.jsKb, a.jsKb)} | ${/404/.test(p) ? '—' : ar(inpMax(ib[`${form} ${p}`]), inpMax(ia[`${form} ${p}`]))} |`);
  }
}
for (const prof of ['slow4g', 'fast3g']) {
  out.push(`\n**Filmstrip ${prof === 'slow4g' ? 'slow 4G + CPU 4×' : 'fast 3G + CPU 6×'}, phone 390×844** — first paint / hero complete (h1 + mascot still) / empty hero frames after first paint / CLS, s\n`);
  out.push('| page | first paint | hero complete | empty hero after paint | CLS | long tasks after load |', '|---|---|---|---|---|---|');
  for (const p of pages) {
    const b = fb[`${prof} ${p}`] || {}, a = fa[`${prof} ${p}`] || {};
    const blank = r => (r.blankStage ? (r.blankStage.filter(t => t >= (r.firstPaint || 0)).length ? `${(r.blankStage.filter(t => t >= (r.firstPaint || 0)).length * 0.1).toFixed(1)} s` : '0') : '—');
    out.push(`| ${p} | ${ar(sec(b.firstPaint), sec(a.firstPaint))} | ${ar(sec(b.heroReady), sec(a.heroReady))} | ${ar(blank(b), blank(a))} | ${ar(b.cls, a.cls)} | ${ar(b.longTasks?.afterLoad, a.longTasks?.afterLoad)} |`);
  }
}
console.log(out.join('\n'));
