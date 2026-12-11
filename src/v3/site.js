// Redesign v3 — page behaviour (production port of the prototype's iu-site.js + iu-mobile.js, design/v3/).
// Hooks are the prototype's data-attributes. Two trees can live on one page: [data-v3=d] (desktop design, ≥ 820px)
// and [data-v3=m] (phone design, < 820px); only the visible one is driven. Performance rules: one rAF per scroll,
// all layout reads before style writes, IntersectionObserver for reveals, no timers while hidden.
const d = document, w = window, html = d.documentElement;
const LANG = html.lang === 'en' ? 'en' : 'uk';
const BASE_3D = '__3D_BASE__', GLB = '__GLB_UNIT__', GLB_M = '__GLB_UNIT_M__', STILLS = '/assets/img/unit/';
const SAY = __SAY__; // { desk: {...}, mob: {...} } for this page's language (filled at build time)
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const WIDE = matchMedia('(min-width: 820px)');
const $ = (s, r) => (r || d).querySelector(s);
const $$ = (s, r) => Array.from((r || d).querySelectorAll(s));
const idle = (fn, t = 2000) => (w.requestIdleCallback ? requestIdleCallback(fn, { timeout: t }) : setTimeout(fn, 200));

/* ------------------------------------------------------------------ stills (<picture data-still>) */
function setStill(el, name, force) {
  if (!el || (!force && el.getAttribute('data-still') === name)) return;
  el.setAttribute('data-still', name); el.removeAttribute('data-lz');
  const src = el.querySelector('source'), img = el.querySelector('img');
  if (src) src.srcset = `${STILLS}${name}-360.avif 360w, ${STILLS}${name}.avif 720w`;
  if (img) { img.srcset = `${STILLS}${name}-360.webp 360w, ${STILLS}${name}.webp 720w`; img.src = `${STILLS}${name}.webp`; }
}

// Hero stills carry an inline 24 px blurred copy as background (data-lqip): the mascot's place is never empty. The stills
// have alpha, so the copy goes once the real image has loaded (decode first: no frame without either).
$$('img[data-lqip]').forEach(img => {
  const done = () => { img.style.backgroundImage = 'none'; };
  if (img.complete && img.naturalWidth) done();
  else img.addEventListener('load', () => (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(done), { once: true });
});

// Decorative stills ship without src (data-lz): wake them once the page has loaded, so the hero still and the fonts
// own the network until the first paint is done. They stay loading="lazy", so only the ones near the viewport fetch.
const wakeStills = () => $$('picture[data-lz]').forEach(p => setStill(p, p.getAttribute('data-still'), true));
const wakeLater = () => setTimeout(() => idle(wakeStills, 800), 300); // after load + a beat: the first paint owns the network
if (d.readyState === 'complete') wakeLater(); else w.addEventListener('load', wakeLater, { once: true });

/* ------------------------------------------------------------------ live mascot (lazy) */
let mascotP = null;
function loadMascot() {
  if (mascotP || !$('iu-mascot')) return mascotP;
  mascotP = import(BASE_3D + 'iu-mascot.js').then(m => m.defineMascot({ glb: (innerWidth < 820 || matchMedia('(pointer: coarse)').matches) && GLB_M ? GLB_M : GLB, renders: STILLS }) /* phones: lighter mesh */).catch(e => console.warn('mascot', e));
  return mascotP;
}
const act = (m, fn, ...a) => { if (m && typeof m[fn] === 'function') m[fn](...a); };

/* ------------------------------------------------------------------ typing bubbles */
function typeText(el, txt, actor) {
  if (!el) return;
  clearInterval(el._ty);
  if (RM) { el.textContent = txt; return; }
  let i = 0; el.textContent = '';
  if (actor) act(actor, 'talk', txt.length * 26 + 150);
  el._ty = setInterval(() => { i++; el.textContent = txt.slice(0, i); if (i >= txt.length) clearInterval(el._ty); }, 26);
}

/* ------------------------------------------------------------------ reveal (both trees) */
function initReveal(root) {
  const items = $$('[data-reveal]', root);
  if (RM || !('IntersectionObserver' in w)) { items.forEach(e => e.classList.add('in')); return; }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  items.forEach(e => io.observe(e));
}

/* ------------------------------------------------------------------ desktop tree */
function desktop(root) {
  const S = SAY.desk;
  const text = k => S[k] || '';
  const say = (key, bubble, actor) => {
    const t = text(key); if (!t || !bubble) return;
    const box = bubble.closest('[data-bubble-box]') || bubble;
    box.style.opacity = 1; box.style.transform = 'none';
    typeText(bubble, t, actor);
  };
  const guide = $('[data-guide]', root), gm = guide && $('iu-mascot', guide);
  const mood = (m, expr, ms) => {
    if (!m) return; clearTimeout(m._moodT);
    if (m._iuExpr == null) m._iuExpr = m.getAttribute('expression') || 'neutral';
    m.setAttribute('expression', expr);
    m._moodT = setTimeout(() => { m.setAttribute('expression', m._iuExpr); m._iuExpr = null; }, ms);
  };
  const setExpr = (m, e) => { if (!m) return; if (m._iuExpr != null) m._iuExpr = e; else m.setAttribute('expression', e); };
  const menu = guide && $('[data-guide-menu]', guide);
  const closeMenu = () => { if (menu) menu.style.display = 'none'; };
  const guideSay = key => { if (!guide) return; closeMenu(); say(key, $('[data-guide-bubble]', guide), gm); };
  let sent = false, sayKey = null, hoverFocus = null, hadFocus = false, snapState = null, lastAct = Date.now(), waving = false;

  root.addEventListener('pointerover', e => {
    const t = e.target;
    if (t.closest('[data-cta]')) mood($('[data-hero-mascot] iu-mascot', root), 'happy', 1200);
    if (t.closest('[data-social]')) mood(gm, 'wink', 1500);
    const hf = t.closest('[data-focus]'); if (hf !== hoverFocus) { hoverFocus = hf; kick(); }
  });
  let clicks = [];
  root.addEventListener('click', e => {
    const m = e.target.closest('iu-mascot'); if (!m) return;
    const now = Date.now(); clicks = clicks.filter(t => now - t < 2500); clicks.push(now);
    if (clicks.length >= 5) { clicks = []; act(m, 'flip'); mood(m, 'inf', 2600); }
    else if (m.closest('[data-guide]') && menu) { const open = menu.style.display !== 'flex'; menu.style.display = open ? 'flex' : 'none'; const b = $('[data-bubble-box]', guide); if (b && open) b.style.opacity = 0; }
  });
  root.addEventListener('focusin', e => {
    if (e.target.closest('[data-form]')) { const a = $('[data-form-actor]', root); if (a && !sent) { a.setAttribute('expression', 'thinking'); a.setAttribute('pose', 'think'); } }
  });
  w.addEventListener('pointermove', () => { lastAct = Date.now(); }, { passive: true });
  setInterval(() => {
    if (!gm || d.hidden || !WIDE.matches || waving || Date.now() - lastAct < 25000) return;
    waving = true; gm.setAttribute('pose', 'wave'); guideSay('idle');
    setTimeout(() => { gm.setAttribute('pose', 'idle'); waving = false; lastAct = Date.now(); sayKey = null; kick(); }, 4000);
  }, 1000);
  root.addEventListener('lead:sent', () => {
    sent = true; const a = $('[data-form-actor]', root); if (!a) return;
    a.setAttribute('pose', 'cheer'); a.setAttribute('expression', 'heart'); act(a, 'jump');
    say('sent', $('[data-form-bubble]', root), a);
  });

  if (!RM) $$('[data-autoscroll]', root).forEach(el => el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-62%)' }], { duration: 14000, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }));

  const steppers = $$('[data-stepper]', root).map(ps => ({ ps, steps: $$('[data-step]', ps), dots: $$('[data-dot]', ps), idx: $$('[data-index]', ps), actor: $('iu-mascot[data-actor]', ps), bubble: $('[data-bubble]', ps), bar: $('[data-bar]', ps), key: '' }));
  const pz = $('[data-puzzle]', root), pieces = pz ? $$('[data-piece]', pz) : [];
  const sections = $$('[data-say-section]', root), narr = $$('[data-narrate]', root).map(sec => ({ sec, items: $$('[data-focus]', sec) }));
  const locals = $$('[data-say-local]', root);
  const heroT = $('[data-hero-text]', root), heroM = $('[data-hero-mascot]', root);
  const sticky = $('[data-sticky-cta]', root), form = $('#contact', root);
  let py = 0, pt = 0, sT = 0, raf = 0;

  function fx() {
    raf = 0;
    if (!WIDE.matches) return;
    const y = w.scrollY, vh = w.innerHeight, vw = w.innerWidth, now = performance.now();
    // ---- read phase
    const st = steppers.map(s => ({ s, r: s.ps.getBoundingClientRect() }));
    const pzr = pz ? ($('[data-puzzle-stage]', pz) || pz).getBoundingClientRect() : null;
    const secHit = sections.map(s => ({ s, r: s.getBoundingClientRect() }));
    const narrHit = narr.map(n => ({ n, r: n.sec.getBoundingClientRect() }));
    let focus = null;
    for (const { n, r } of narrHit) {
      if (!(r.top < vh * 0.6 && r.bottom > vh * 0.4)) continue;
      let best = null, bd = 1e9;
      for (const it of n.items) { const q = it.getBoundingClientRect(), dd = Math.abs(q.top + q.height / 2 - vh / 2) + Math.abs(q.left + q.width / 2 - vw / 2) * 0.2; if (q.bottom > 0 && q.top < vh && dd <= bd) { bd = dd; best = it; } }
      if (hoverFocus && n.sec.contains(hoverFocus)) best = hoverFocus;
      focus = best;
    }
    const fq = focus && focus.getBoundingClientRect(), gr = guide && guide.getBoundingClientRect();
    const locR = locals.map(s => s.getBoundingClientRect());
    const formTop = form ? form.getBoundingClientRect().top : 1e9;
    // ---- write phase
    const v = Math.abs(y - py) / Math.max(1, now - (pt || now)); py = y; pt = now;
    if (v > 6 && now - sT > 2500) { sT = now; mood(gm, 'surprised', 900); }
    if (heroT && y < vh * 1.2 && !RM) {
      const p = Math.min(1, y / (vh * 0.7));
      heroT.style.opacity = 1 - p * 0.9; heroT.style.transform = `translateY(${-p * 60}px)`;
      if (heroM) { heroM.style.transform = `translateY(${p * 90}px) scale(${1 + p * 0.12})`; const m = $('iu-mascot', heroM); if (m) m.spin = -p * 0.7; }
    }
    let inStepper = false;
    for (const { s, r } of st) {
      const total = r.height - vh, raw = -r.top / Math.max(1, total), active = r.top < vh * 0.5 && r.bottom > vh * 0.5;
      if (active && s.actor) inStepper = true;
      const p = Math.max(0, Math.min(0.999, raw)), n = s.steps.length || 1, i = Math.floor(p * n), key = i + ':' + active;
      if (s.key !== key) {
        s.key = key;
        s.steps.forEach((el, k) => { el.style.opacity = k === i ? 1 : 0; el.style.transform = k === i ? 'none' : `translateY(${k < i ? -30 : 30}px)`; el.style.pointerEvents = k === i ? 'auto' : 'none'; el.setAttribute('aria-hidden', k === i ? 'false' : 'true'); });
        s.dots.forEach((el, k) => { el.style.background = k <= i ? '#d40000' : (s.ps.getAttribute('data-dot-off') || 'rgba(255,255,255,.16)'); });
        s.idx.forEach((el, k) => { el.style.opacity = k === i ? 1 : 0.38; });
        const cur = s.steps[i];
        if (cur && s.actor) { setExpr(s.actor, cur.getAttribute('data-expr') || 'neutral'); s.actor.setAttribute('pose', cur.getAttribute('data-pose') || 'idle'); s.actor.setAttribute('yaw', cur.getAttribute('data-yaw') || '0'); }
        if (cur && s.bubble && active && cur.getAttribute('data-say')) say(cur.getAttribute('data-say'), s.bubble, s.actor);
      }
      if (s.bar) s.bar.style.transform = `scaleX(${p})`;
    }
    if (pz && pzr) {
      const c = pzr.top + pzr.height / 2, p = RM ? 1 : Math.max(0, Math.min(1, (vh * 0.95 - c) / (vh * 0.4))), e = p * p * (3 - 2 * p);
      pieces.forEach(el => { el.style.transform = `translate(${(1 - e) * +el.getAttribute('data-dx')}px,${(1 - e) * +el.getAttribute('data-dy')}px) rotate(${(1 - e) * +el.getAttribute('data-rot')}deg)`; });
      const snap = p >= 1;
      if (snap !== snapState) {
        snapState = snap;
        const inf = $('[data-inf]', pz); if (inf) { inf.style.opacity = snap ? 1 : 0.12; inf.style.transform = snap ? 'scale(1)' : 'scale(.86)'; }
        $$('[data-snap-show]', pz).forEach(el => { el.style.opacity = snap ? 1 : 0; });
        $$('[data-snap-hide]', pz).forEach(el => { el.style.opacity = snap ? 0 : 1; });
        const pa = $('iu-mascot[data-puzzle-actor]', pz);
        if (pa) { pa.setAttribute('pose', snap ? 'cheer' : 'present'); pa.setAttribute('expression', snap ? 'inf' : 'neutral'); if (snap) { act(pa, 'jump'); say('sys', $('[data-bubble]', pz), pa); } }
        pieces.forEach(el => { el.style.borderColor = snap ? '#d40000' : ''; });
      }
    }
    if (guide) {
      let key = null, hide = inStepper || y < vh * 0.5;
      for (const { s, r } of secHit) if (r.top < vh * 0.55 && r.bottom > vh * 0.55) { key = s.getAttribute('data-say-section'); if (s.hasAttribute('data-noguide')) hide = true; }
      if (focus) {
        key = focus.getAttribute('data-say'); hide = false;
        if (gm) { setExpr(gm, focus.getAttribute('data-expr') || 'happy'); gm.setAttribute('pose', focus.getAttribute('data-pose') || (fq.left + fq.width / 2 < gr.left ? 'pointR' : 'present')); }
      } else if (hadFocus && gm) { setExpr(gm, 'neutral'); gm.setAttribute('pose', 'idle'); }
      if (!!focus !== hadFocus) { const big = !!focus && vw >= 1200 && vh >= 700; guide.style.width = big ? '190px' : '118px'; guide.style.height = big ? '270px' : '168px'; }
      hadFocus = !!focus;
      guide.style.transform = hide ? 'translateY(130%)' : 'none';
      if (!hide && key && key !== sayKey) { sayKey = key; guideSay(key); }
    }
    locals.forEach((s, k) => {
      const r = locR[k], key = s.getAttribute('data-say-local');
      if (r.top < vh * 0.6 && r.bottom > vh * 0.4 && s._said !== key && !sent) { s._said = key; say(key, $('[data-bubble]', s), $('iu-mascot', s)); }
    });
    if (sticky) sticky.style.transform = y < vh * 0.6 || formTop < vh * 0.7 ? 'translateY(120%)' : 'none';
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(fx); };
  w.addEventListener('scroll', () => { lastAct = Date.now(); kick(); }, { passive: true });
  w.addEventListener('resize', kick, { passive: true });
  WIDE.addEventListener('change', kick);
  kick();
}

/* ------------------------------------------------------------------ phone tree */
function phone(root) {
  const S = SAY.mob;
  const text = key => { const base = key.replace(/\.\d+$/, ''); return S[key] || S[base] || ''; };
  const type = (el, key) => { if (el) { el._key = key; typeText(el, text(key)); } };
  // menu + sheet: dialog semantics, scroll lock, Esc, focus return
  const layers = [], inerted = [];
  // everything outside the top open layer is inert (screen readers + Tab), except the sheet backdrop (tap to close)
  const syncInert = () => {
    inerted.splice(0).forEach(s => s.removeAttribute('inert'));
    const top = layers.length && layers[layers.length - 1].el;
    for (let n = top; n && n.parentElement && n !== d.body; n = n.parentElement) {
      for (const s of n.parentElement.children) {
        if (s === n || s.hasAttribute('inert') || s.hasAttribute('data-sheet-bg') || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(s.tagName)) continue;
        s.setAttribute('inert', ''); inerted.push(s);
      }
    }
  };
  const show = (sel, on, opener) => {
    const el = $(sel, root); if (!el) return;
    el.style.opacity = on ? 1 : 0; el.style.pointerEvents = on ? 'auto' : 'none'; el.style.visibility = on ? 'visible' : 'hidden';
    el.style.transform = on ? 'none' : el.getAttribute('data-off') || 'none';
    el.setAttribute('aria-hidden', on ? 'false' : 'true');
    if (on) el.removeAttribute('inert'); else el.setAttribute('inert', '');
    if (on) { layers.push({ el, opener }); html.classList.add('iu-lock'); const f = $('a,button,input', el); if (f) setTimeout(() => f.focus({ preventScroll: true }), 30); }
    else { const i = layers.findIndex(l => l.el === el); if (i >= 0) { const [l] = layers.splice(i, 1); syncInert(); if (l.opener) l.opener.focus({ preventScroll: true }); } if (!layers.length) html.classList.remove('iu-lock'); }
    if (on && !el.hasAttribute('data-sheet-bg')) syncInert();
  };
  const menuBtn = $('[data-open-menu]', root);
  const setMenu = (on, opener) => { show('[data-menu]', on, opener); if (menuBtn) menuBtn.setAttribute('aria-expanded', on ? 'true' : 'false'); };
  const setSheet = (on, opener) => { show('[data-sheet-bg]', on); show('[data-sheet]', on, opener); const b = $('[data-open-sheet]', root); if (b) b.setAttribute('aria-expanded', on ? 'true' : 'false'); };
  root.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('[data-open-menu]')) setMenu(true, t.closest('[data-open-menu]'));
    else if (t.closest('[data-close-menu]') || t.closest('[data-menu] a')) setMenu(false);
    if (t.closest('[data-open-sheet]')) setSheet(true, t.closest('[data-open-sheet]'));
    else if (t.closest('[data-sheet-bg]') || t.closest('[data-sheet] a')) setSheet(false);
    const chip = t.closest('[data-chip]');
    if (chip) {
      const form = chip.closest('form');
      $$('[data-chip]', form).forEach(c => { const on = c === chip; c.style.background = on ? '#d40000' : 'transparent'; c.style.borderColor = on ? '#d40000' : 'rgba(255,255,255,.22)'; c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      const h = $('input[name="ctype"]', form); if (h) h.value = chip.textContent.trim();
    }
  });
  d.addEventListener('keydown', e => {
    if (e.key === 'Escape' && layers.length) { const top = layers[layers.length - 1].el; if (top.hasAttribute('data-menu')) setMenu(false); else setSheet(false); return; }
    if (e.key === 'Tab' && layers.length) {
      // focus trap: we move focus ourselves — Safari skips links on Tab by default, so the native order can't be trusted
      const el = layers[layers.length - 1].el, f = $$('a[href],button:not([disabled]),input,select,textarea', el).filter(x => x.offsetParent !== null);
      if (!f.length) return;
      e.preventDefault();
      const i = f.indexOf(d.activeElement);
      f[(i < 0 ? 0 : i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    }
  });
  root.addEventListener('lead:sent', () => { setStill($('[data-cta-img]', root), 'd-heart'); type($('[data-cta-say]', root), 'sent'); });

  // in-view one-shots: typed bubbles, counters, charts, timers, flow
  const play = el => {
    const kind = el.getAttribute('data-inview');
    if (kind === 'num') {
      const to = +el.getAttribute('data-to'), dec = +el.getAttribute('data-dec') || 0, suf = el.getAttribute('data-suffix') || '', t0 = performance.now();
      const fmt = v => (LANG === 'en' ? v.toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ',') : v.toFixed(dec).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' '));
      if (RM) { el.textContent = fmt(to) + suf; return; }
      const tick = () => { const p = Math.min(1, (performance.now() - t0) / 1400), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e) + (p >= 1 ? suf : ''); if (p < 1) requestAnimationFrame(tick); };
      tick();
    } else if (kind === 'chart') {
      const l = $('[data-line]', el); if (l && l.getTotalLength && !RM) { const n = l.getTotalLength(); l.style.strokeDasharray = n; l.animate([{ strokeDashoffset: n }, { strokeDashoffset: 0 }], { duration: 1800, easing: 'cubic-bezier(.3,.6,.2,1)', fill: 'both' }); }
    } else if (kind === 'timer') {
      const c = $('[data-ring]', el); if (c && !RM) { const n = 2 * Math.PI * 28; c.style.strokeDasharray = n; el._anim = c.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: n }], { duration: 6000, iterations: Infinity }); }
    } else if (kind === 'pop') {
      if (!RM) $$('[data-pop]', el).forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(10px) scale(.9)', offset: 0 }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, transform: 'none', offset: 0.85 }, { opacity: 0, transform: 'none', offset: 1 }], { duration: 4200, delay: i * 550, iterations: Infinity, fill: 'both' }));
    } else if (kind === 'flow') {
      const steps = $$('[data-flow-step]', el), lines = $$('[data-flow-line]', el), sec = el.closest('section'), k = RM ? 0 : 1;
      steps.forEach((s, i) => setTimeout(() => { s.style.background = '#d40000'; s.style.borderColor = '#d40000'; s.style.color = '#fff'; if (lines[i]) lines[i].style.transform = 'scaleX(1)'; }, k * (300 + i * 650)));
      setTimeout(() => { const inf = $('[data-flow-inf]', el); if (inf) { inf.style.opacity = 1; inf.style.transform = 'scale(1)'; } }, k * (300 + steps.length * 650));
      setTimeout(() => { const n = $('[data-flow-note]', sec); if (n) { n.style.opacity = 1; n.style.transform = 'none'; } const sb = $('[data-sys-say]', sec); if (sb) { const wb = sb.closest('[data-sys-bubble]'); if (wb) wb.style.visibility = 'visible'; type(sb, 'sys'); } }, k * (700 + steps.length * 650));
    }
  };
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return; const el = e.target;
    if (el.hasAttribute('data-say-auto')) type(el, el.getAttribute('data-say'));
    if (el.hasAttribute('data-inview')) play(el);
    io.unobserve(el);
  }), { rootMargin: '0px 0px -10% 0px' });
  $$('[data-say-auto],[data-inview]', root).forEach(el => io.observe(el));
  // peeking stills
  const pio = new IntersectionObserver(es => es.forEach(e => {
    const el = e.target._peek; if (!el) return;
    el.style.transform = e.isIntersecting ? 'none' : el._hid;
  }), { threshold: 0.35 });
  $$('[data-peek]', root).forEach(el => {
    el._hid = el.getAttribute('data-from') === 'right' ? 'translateX(110%)' : 'translateY(110%)';
    if (RM) return;
    el.style.transform = el._hid; el.style.transition = 'transform .6s cubic-bezier(.3,1.3,.5,1)';
    el.parentElement._peek = el; pio.observe(el.parentElement);
  });
  // carousels (scroll-snap) → dots, Unit's line, still per slide
  $$('[data-carousel]', root).forEach(c => {
    c._i = -1;
    const sec = c.closest('section'), dots = $$('[data-dots] span', sec), kids = Array.from(c.children);
    let geo = null, raf = 0;
    const measure = () => { geo = kids.map(ch => ch.offsetLeft + ch.offsetWidth / 2); };
    const slide = () => {
      raf = 0; if (!geo) measure();
      const mid = c.scrollLeft + c.clientWidth / 2; let i = 0, bd = 1e9;
      geo.forEach((x, k) => { const dd = Math.abs(x - mid); if (dd < bd) { bd = dd; i = k; } });
      if (i === c._i) return; const first = c._i === -1; c._i = i;
      dots.forEach((dt, k) => { dt.style.background = k === i ? '#d40000' : (dt.getAttribute('data-off') || 'rgba(17,17,17,.2)'); dt.style.width = k === i ? '22px' : '8px'; });
      const ip = c.getAttribute('data-img-prefix'), img = $('[data-slide-img]', sec); if (ip && img) setStill(img, ip + (i + 1));
      const sp = c.getAttribute('data-say-prefix'), b = $('[data-slide-say]', sec);
      if (sp && b) { const key = sp + '.' + (i + 1); if (first) b.setAttribute('data-say', key); else type(b, key); }
    };
    c.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(slide); }, { passive: true });
    w.addEventListener('resize', () => { geo = null; }, { passive: true });
    slide();
  });
  // infinite tickers + autoscrolling screenshots: only while on screen
  const anims = [];
  if (!RM) {
    $$('[data-marquee]', root).forEach(el => anims.push({ el, a: el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration: (+el.getAttribute('data-marquee') || 20) * 1000, iterations: Infinity }) }));
    $$('[data-autoscroll]', root).forEach(el => anims.push({ el, a: el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-58%)' }], { duration: 12000, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }) }));
    const aio = new IntersectionObserver(es => es.forEach(e => { const x = anims.find(z => z.el === e.target); if (x) (e.isIntersecting ? x.a.play() : x.a.pause()); }));
    anims.forEach(x => { x.a.pause(); aio.observe(x.el); });
  }
  // hero: drag / tilt turns the live mascot
  const stage = $('[data-hero-stage]', root);
  if (stage) {
    let px = null, drag = 0, tilt = 0;
    const spin = () => { const m = $('iu-mascot', stage); if (m) m.spin = drag + tilt; };
    stage.addEventListener('pointerdown', e => { px = e.clientX; });
    w.addEventListener('pointerup', () => { px = null; }, { passive: true });
    stage.addEventListener('pointermove', e => { if (px == null) return; drag += (e.clientX - px) * 0.012; px = e.clientX; spin(); }, { passive: true });
    w.addEventListener('deviceorientation', e => { if (e.gamma != null && !WIDE.matches) { tilt = Math.max(-1, Math.min(1, e.gamma / 45)) * 0.7; spin(); } }, { passive: true });
    d.addEventListener('ready', e => { if (!stage.contains(e.target)) return; const i = $('[data-hero-static]', stage), g = $('[data-hero-glow]', stage); if (i) i.style.opacity = 0; if (g) g.style.opacity = 1; });
  }
  // sticky bar / fab / process progress
  const bar = $('[data-bar]', root), fab = $('[data-fab]', root), form = $('#m-contact', root), pr = $('[data-progress]', root);
  const fill = pr && $('[data-fill]', pr), psteps = pr ? $$('[data-pstep]', pr) : [];
  let py = 0, barOn = false, raf = 0;
  const fx = () => {
    raf = 0; if (WIDE.matches) return;
    const y = w.scrollY, vh = w.innerHeight;
    const formTop = form ? form.getBoundingClientRect().top : 1e9, prR = pr && pr.getBoundingClientRect(), ps = psteps.map(s => s.getBoundingClientRect().top);
    if (y < py - 2) barOn = true; if (y > py + 2) barOn = false; py = y;
    const on = barOn && y > 400 && formTop > vh * 0.6;
    if (bar) bar.style.transform = on ? 'none' : 'translateY(130%)';
    if (fab) { fab.style.transform = y > 400 ? 'none' : 'translateY(200px)'; fab.style.bottom = on ? 'calc(92px + env(safe-area-inset-bottom))' : 'calc(16px + env(safe-area-inset-bottom))'; }
    if (prR) { const p = Math.max(0, Math.min(1, (vh * 0.6 - prR.top) / prR.height)); if (fill) fill.style.transform = `scaleY(${p})`; psteps.forEach((s, k) => { s.classList.toggle('on', ps[k] < vh * 0.62); }); }
  };
  w.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(fx); }, { passive: true });
  fx();
}


/* ------------------------------------------------------------------ in-page anchors: phone tree uses m- ids */
function anchors() {
  const target = id => {
    if (!id) return null;
    if (id === 'main' && WIDE.matches) return $('[data-v3="d"] #top') || $('[data-v3="d"] section'); // skip link: <main> is the phone tree
    const m = !WIDE.matches && d.getElementById('m-' + id); return m || d.getElementById(id);
  };
  const go = (id, smooth) => {
    const el = target(id); if (!el) return false;
    el.scrollIntoView({ behavior: smooth && !RM ? 'smooth' : 'auto', block: 'start' });
    if (id === 'main') { if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); } // skip link moves focus too
    return true;
  };
  d.addEventListener('click', e => {
    const a = e.target.closest('a[href*="#"]'); if (!a) return;
    const u = new URL(a.href, location.href); if (u.pathname !== location.pathname || !u.hash) return;
    const id = u.hash.slice(1).replace(/^m-/, '');
    if (go(id, true)) { e.preventDefault(); history.replaceState(null, '', '#' + id); }
  });
  if (location.hash) { const id = location.hash.slice(1); requestAnimationFrame(() => go(id, false)); }
}

/* ------------------------------------------------------------------ lead forms → api.infiniteunion.com.ua/lead */
function forms() {
  const API = 'https://api.infiniteunion.com.ua/lead';
  // warm the API connection (DNS + TLS) as soon as someone starts filling a form, not on every page view
  d.addEventListener('focusin', function warm(e) {
    if (!e.target.closest || !e.target.closest('form')) return;
    d.removeEventListener('focusin', warm);
    const l = d.createElement('link'); l.rel = 'preconnect'; l.href = 'https://api.infiniteunion.com.ua'; l.crossOrigin = ''; d.head.appendChild(l);
  });
  const TX = {
    uk: { req: 'Заповніть це поле', contact: 'Вкажіть @username у Telegram або номер телефону', sending: 'Надсилаємо…', wait: 'Зачекайте 30 секунд перед повторною відправкою.', err: 'Не вдалося надіслати заявку', errTxt: 'Перевірте з’єднання або напишіть нам у', timeout: 'Сервер не відповів вчасно', tg: 'Telegram' },
    en: { req: 'Please fill in this field', contact: 'Enter your Telegram @username or phone number', sending: 'Sending…', wait: 'Please wait 30 seconds before sending again.', err: 'Could not send the request', errTxt: 'Check your connection or message us on', timeout: 'The server did not respond in time', tg: 'Telegram' },
  }[LANG];
  const toast = (title, msg) => {
    let el = d.getElementById('iu-toast');
    if (!el) { el = d.createElement('div'); el.id = 'iu-toast'; el.className = 'iu-toast'; el.setAttribute('role', 'alert'); d.body.appendChild(el); }
    el.textContent = '';
    const b = d.createElement('b'); b.textContent = title; el.appendChild(b);
    if (msg) { el.appendChild(d.createTextNode(' ' + msg + ' ')); const a = d.createElement('a'); a.href = 'https://t.me/infiniteunion_manager'; a.target = '_blank'; a.rel = 'noopener'; a.textContent = TX.tg; el.appendChild(a); }
    requestAnimationFrame(() => el.classList.add('on'));
    clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 7000);
  };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  $$('form[data-lead]').forEach(form => {
    const f = n => form.querySelector(`[name="${n}"]`);
    const btn = form.querySelector('button[type="submit"]'), label = btn ? btn.textContent : '';
    const sent = form.querySelector('[data-sent]');
    let key = uuid(), busy = false;
    const setErr = (input, msg) => {
      if (!input) return;
      let e = input.nextElementSibling && input.nextElementSibling.classList.contains('iu-err') ? input.nextElementSibling : null;
      if (!msg) { input.removeAttribute('aria-invalid'); if (e) e.remove(); return; }
      input.setAttribute('aria-invalid', 'true');
      if (!e) { e = d.createElement('span'); e.className = 'iu-err'; e.id = 'err-' + input.name + '-' + Math.random().toString(36).slice(2, 7); input.after(e); input.setAttribute('aria-describedby', e.id); }
      e.textContent = msg;
    };
    form.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid')) setErr(e.target, ''); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (busy) return;
      if (f('website') && f('website').value) return; // honeypot
      const v = x => (x ? x.value.trim() : '');
      const name = f('cn'), contact = f('cc');
      let bad = null;
      if (!v(name)) { setErr(name, TX.req); bad = name; } else setErr(name, '');
      const cv = v(contact), digits = cv.replace(/\D/g, '');
      if (!cv) { setErr(contact, TX.req); bad = bad || contact; }
      else if (!(/^@?[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(cv) || /t\.me\/[a-zA-Z0-9_]{4,}/.test(cv) || (digits.length >= 9 && digits.length <= 15 && /^[+\d\s()-]+$/.test(cv)))) { setErr(contact, TX.contact); bad = bad || contact; }
      else setErr(contact, '');
      if (bad) { bad.focus(); return; }
      let last = 0; try { last = +sessionStorage.getItem('_iu_ls') || 0; } catch (_) { /* ignore */ }
      if (Date.now() - last < 30000) { toast(TX.wait, ''); return; }
      busy = true;
      if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = TX.sending; }
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 10000);
      try {
        const res = await fetch(API, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal,
          body: JSON.stringify({ name: v(name), contact: cv, phone: /^[+\d\s()-]+$/.test(cv) ? cv : '', project_type: v(f('ctype')), budget: '', deadline: '', project: v(f('cp')), idempotency_key: key }),
        });
        clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        try { sessionStorage.setItem('_iu_ls', String(Date.now())); } catch (_) { /* ignore */ }
        key = uuid();
        form.reset();
        if (sent) sent.hidden = false;
        form.dispatchEvent(new CustomEvent('lead:sent', { bubbles: true }));
        (w.dataLayer = w.dataLayer || []).push({ event: 'form_success' });
        if (typeof w.gtag === 'function') w.gtag('event', 'conversion', { send_to: 'AW-18360841103/YwDACNqs1tocEI_nkLNE', value: 1.0, currency: 'UAH' });
      } catch (err) {
        clearTimeout(timer);
        toast(err.name === 'AbortError' ? TX.timeout : TX.err, TX.errTxt);
      } finally {
        busy = false;
        if (btn) { btn.disabled = false; btn.removeAttribute('aria-busy'); btn.textContent = label; }
      }
    });
  });
}

/* ------------------------------------------------------------------ boot */
anchors();
forms();
$$('[data-v3]').forEach(initReveal);
const dk = $('[data-v3="d"]'), mb = $('[data-v3="m"]');
if (dk) desktop(dk);
if (mb) phone(mb);
// Live 3D. The poster in the HTML is a render of the same model (same camera, light, pose), so the first screen is
// complete without WebGL; the live mascot cross-fades over it. It is fetched after load + idle, and only where it pays:
// never on reduced motion, Save-Data, 2g/3g, ≤ 4 GB RAM, ≤ 4 cores, a GPU-less (software) WebGL, or after this session
// already measured < 45 fps (iu-mascot.js). Nothing of three.js is downloaded on those devices. A scroll or a touch in
// progress postpones the start (it waits for 0.8 s of calm), so the parse never lands inside a gesture.
// ?static=1 (tests, screenshots): stills only.
function canLive() {
  if (RM || html.classList.contains('static')) return false;
  const c = navigator.connection || {};
  if (c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || '')) return false;
  if ((navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4) return false;
  try { if (sessionStorage.getItem('iu-mascot-lowfps') === '1') return false; } catch (_) { /* private mode */ }
  try { // a software rasterizer (no GPU, blocklisted driver) reports a "major performance caveat"
    const gl = d.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
    if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(gpu)) return false; // CPU-rendered WebGL
  } catch (_) { return false; }
  return true;
}
if ($('iu-mascot')) {
  let busyAt = 0;
  const busy = () => { busyAt = performance.now(); };
  ['scroll', 'wheel', 'touchmove', 'pointerdown'].forEach(e => addEventListener(e, busy, { capture: true, passive: true }));
  const start = () => {
    if (d.prerendering) { d.addEventListener('prerenderingchange', start, { once: true }); return; } // speculative: wait for a real visit
    if (d.hidden || performance.now() - busyAt < 800) { setTimeout(start, 800); return; }
    if (RM || html.classList.contains('static')) return;
    // CPU speed (before the WebGL probe, so slow devices never create a GL context): up to 3 samples of a fixed ~3 ms (fast laptop) loop, one per task; a device ≥ ~2.7× slower (budget
    // Android, Lighthouse's 4× mobile profile) keeps the still — its 3D build would be ~0.4 s long tasks there
    let n = 0, best = 1e9;
    const probe = () => {
      const t = performance.now(); let x = 0;
      for (let i = 0; i < 1e5; i++) x += Math.sqrt(i + (x % 7));
      best = Math.min(best, performance.now() - t + (x < 0 ? 1 : 0));
      if (best <= 9) { if (canLive()) idle(loadMascot, 2000); }
      else if (++n < 3) setTimeout(probe, 50);
    };
    probe();
  };
  const afterLoad = () => setTimeout(() => idle(start, 2500), 400);
  if (d.readyState === 'complete') afterLoad(); else addEventListener('load', afterLoad, { once: true });
}

/* ------------------------------------------------------------------ service worker + Sentry (as motion.js: off the critical path) */
function loadSentry() {
  if (location.hostname !== 'infiniteunion.com.ua' && location.hostname !== 'www.infiniteunion.com.ua') return;
  const s = document.createElement('script');
  s.src = 'https://js-de.sentry-cdn.com/bb98cf6e98bd2742343eeff2758f291b.min.js'; s.crossOrigin = 'anonymous';
  s.onload = () => window.Sentry && window.Sentry.onLoad(() => window.Sentry.init({
    dsn: 'https://bb98cf6e98bd2742343eeff2758f291b@o4511772270002176.ingest.de.sentry.io/4511772279177296',
    tracesSampleRate: 0.1, environment: 'production', allowUrls: [/https:\/\/(www\.)?infiniteunion\.com\.ua/],
  }));
  document.head.appendChild(s);
}
addEventListener('load', () => {
  if (html.classList.contains('static')) return; // ?static=1: tests / screenshots
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('/sw.js').catch(() => {});
  setTimeout(() => idle(loadSentry, 4000), 3000);
}, { once: true });
