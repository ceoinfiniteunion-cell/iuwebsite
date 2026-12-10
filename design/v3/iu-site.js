// Shared page behaviour for Infinite Union pages. All hooks are data-attributes in the templates.
// new IUSite().start() in componentDidMount; site.refresh() after re-render; site.setLang('ua'|'ru'|'en'); site.formSent().
window.IUSite = class IUSite {
  constructor() { this.lang = 'ua'; this.steps = new Map(); this.sayKey = null; this.lastAct = Date.now(); this.clicks = []; }
  $(s, r) { return (r || document).querySelector(s); }
  $$(s, r) { return Array.from((r || document).querySelectorAll(s)); }
  mobile() { return window.innerWidth < 820; }
  start() {
    if (/nosite/.test(location.href)) return;
    this.onScroll = () => { this.lastAct = Date.now(); if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.fx(); }); };
    window.addEventListener('scroll', this.onScroll, { passive: true });
    this.onAct = () => { this.lastAct = Date.now(); };
    window.addEventListener('pointermove', this.onAct, { passive: true });
    this.io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.style.opacity = 1; e.target.style.transform = 'none'; this.io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    this.onOver = (e) => {
      const t = e.target.closest ? e.target : null; if (!t) return;
      if (t.closest('[data-cta]')) this.mood(this.$('[data-hero-mascot] iu-mascot'), 'happy', 1200);
      if (t.closest('[data-social]')) this.mood(this.guide(), 'wink', 1500);
      const hf = t.closest('[data-focus]'); if (hf !== this.hoverFocus) { this.hoverFocus = hf; this.fx(); }
    };
    document.addEventListener('pointerover', this.onOver);
    this.onClick = (e) => {
      const m = e.target.closest && e.target.closest('iu-mascot'); if (!m) return;
      const now = Date.now(); this.clicks = this.clicks.filter((t) => now - t < 2500); this.clicks.push(now);
      if (this.clicks.length >= 5) { this.clicks = []; m.flip(); this.mood(m, 'inf', 2600); }
      else if (m.closest('[data-guide]')) this.toggleMenu();
    };
    document.addEventListener('click', this.onClick);
    this.onFocus = (e) => { if (e.target.closest && e.target.closest('[data-form]')) { const a = this.$('[data-form-actor]'); if (a && !this.sent) { a.setAttribute('expression', 'thinking'); a.setAttribute('pose', 'think'); } } };
    document.addEventListener('focusin', this.onFocus);
    const pre = this.$('[data-preloader]');
    const done = () => { if (pre && !pre._done) { pre._done = true; pre.style.opacity = 0; pre.style.pointerEvents = 'none'; setTimeout(() => { pre.style.display = 'none'; }, 700); } };
    document.addEventListener('ready', () => setTimeout(done, 500), { once: true }); setTimeout(done, 12000);
    this.timer = setInterval(() => { this.scan(); this.idle(); }, 700);
    this.scan(); this.fx();
  }
  stop() {
    window.removeEventListener('scroll', this.onScroll); window.removeEventListener('pointermove', this.onAct);
    document.removeEventListener('pointerover', this.onOver); document.removeEventListener('click', this.onClick); document.removeEventListener('focusin', this.onFocus);
    clearInterval(this.timer); this.io && this.io.disconnect();
  }
  refresh() { clearTimeout(this.rt); this.rt = setTimeout(() => { this.scan(); if (this.lang !== 'ua') this.applyLang(); }, 80); }
  scan() {
    this.$$('[data-reveal]:not([data-rv])').forEach((el) => {
      el.setAttribute('data-rv', '1');
      if (el.getBoundingClientRect().top > window.innerHeight * 0.9) {
        el.style.opacity = 0; el.style.transform = 'translateY(36px)';
        el.style.transition = 'opacity .9s cubic-bezier(.2,.7,.2,1), transform .9s cubic-bezier(.2,.7,.2,1)';
        this.io.observe(el);
      }
    });
    this.$$('[data-autoscroll]:not([data-as])').forEach((el) => { el.setAttribute('data-as', '1'); el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-62%)' }], { duration: 14000, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }); });
    this.$$('[data-device-toggle]:not([data-dt])').forEach((b) => { b.setAttribute('data-dt', '1'); b.addEventListener('click', () => this.flipDevice(b)); });
  }
  guide() { return this.$('[data-guide] iu-mascot'); }
  mood(m, expr, ms) {
    if (!m) return; clearTimeout(m._moodT);
    if (m._base == null) m._base = m.getAttribute('expression') || 'neutral';
    m.setAttribute('expression', expr);
    m._moodT = setTimeout(() => { m.setAttribute('expression', m._base); m._base = null; }, ms);
  }
  setExpr(m, expr) { if (!m) return; if (m._base != null) m._base = expr; else m.setAttribute('expression', expr); }
  text(key) { const S = window.IU_SAY || {}; return (S[this.lang] || {})[key] || (S.ua || {})[key] || ''; }
  type(el, txt, actor) {
    if (!el) return; clearInterval(el._ty);
    let i = 0; el.textContent = '';
    if (actor && actor.talk) actor.talk(txt.length * 26 + 150);
    el._ty = setInterval(() => { i++; el.textContent = txt.slice(0, i); if (i >= txt.length) clearInterval(el._ty); }, 26);
  }
  say(key, bubble, actor) {
    const txt = this.text(key); if (!txt) return;
    const box = bubble.closest('[data-bubble-box]') || bubble;
    box.style.opacity = 1; box.style.transform = 'none';
    this.type(bubble, txt, actor);
  }
  guideSay(key) {
    const g = this.$('[data-guide]'); if (!g) return;
    this.closeMenu();
    this.say(key, this.$('[data-guide-bubble]', g), this.guide());
  }
  toggleMenu() { const m = this.$('[data-guide-menu]'); if (!m) return; const open = m.style.display !== 'flex'; m.style.display = open ? 'flex' : 'none'; const b = this.$('[data-guide] [data-bubble-box]'); if (b && open) b.style.opacity = 0; }
  closeMenu() { const m = this.$('[data-guide-menu]'); if (m) m.style.display = 'none'; }
  idle() {
    const g = this.guide(); if (!g) return;
    if (Date.now() - this.lastAct > 25000 && !this.waving) { this.waving = true; g.setAttribute('pose', 'wave'); this.guideSay('idle'); setTimeout(() => { g.setAttribute('pose', 'idle'); this.waving = false; this.lastAct = Date.now(); this.sayKey = null; this.fx(); }, 4000); }
  }
  flipDevice(btn) {
    const sec = btn.closest('[data-stepper]') || document, mock = this.$('[data-mock]', sec), actor = this.$('iu-mascot[data-actor]', sec); if (!mock) return;
    const phone = mock.getAttribute('data-device') !== 'phone';
    if (actor) { actor._pose = actor.getAttribute('pose'); actor.setAttribute('pose', 'hold'); }
    mock.style.transition = 'transform .35s ease-in'; mock.style.transform = 'perspective(1600px) rotateY(90deg)';
    setTimeout(() => {
      mock.setAttribute('data-device', phone ? 'phone' : 'laptop');
      mock.style.aspectRatio = phone ? '9/17' : '16/9.6'; mock.style.borderRadius = phone ? '36px' : '16px';
      const bar = this.$('[data-mock-bar]', mock); if (bar) bar.style.display = phone ? 'none' : 'flex';
      this.$$('[data-device-label]', sec).forEach((l) => { l.style.opacity = (l.getAttribute('data-device-label') === 'phone') === phone ? 1 : 0.4; });
      mock.style.transition = 'transform .45s cubic-bezier(.2,.7,.2,1)'; mock.style.transform = 'perspective(1600px) rotateY(0deg)';
      setTimeout(() => { if (actor) actor.setAttribute('pose', actor._pose || 'point'); }, 500);
    }, 360);
  }
  formSent() {
    this.sent = true; const a = this.$('[data-form-actor]'); if (!a) return;
    a.setAttribute('pose', 'cheer'); a.setAttribute('expression', 'heart'); a.jump();
    const b = this.$('[data-form-bubble]'); if (b) this.say('sent', b, a);
  }
  fx() {
    const y = window.scrollY, vh = window.innerHeight, lite = this.mobile(), now = performance.now();
    // fast scroll -> surprised
    const v = Math.abs(y - (this.py || 0)) / Math.max(1, now - (this.pt || now)); this.py = y; this.pt = now;
    if (v > 6 && now - (this.sT || 0) > 2500) { this.sT = now; this.mood(this.guide(), 'surprised', 900); }
    // hero parallax
    const ht = this.$('[data-hero-text]'), hm = this.$('[data-hero-mascot]');
    if (ht && y < vh * 1.2) {
      const p = Math.min(1, y / (vh * 0.7)); ht.style.opacity = 1 - p * 0.9;
      if (!lite) ht.style.transform = 'translateY(' + -p * 60 + 'px)';
      if (hm) { hm.style.transform = lite ? '' : 'translateY(' + p * 90 + 'px) scale(' + (1 + p * 0.12) + ')'; const m = hm.querySelector('iu-mascot'); if (m) m.spin = -p * 0.7; }
    }
    // steppers
    let inStepper = false;
    this.$$('[data-stepper]').forEach((ps) => {
      const r = ps.getBoundingClientRect(), total = r.height - vh, raw = -r.top / Math.max(1, total);
      const active = r.top < vh * 0.5 && r.bottom > vh * 0.5; if (active && ps.querySelector('iu-mascot[data-actor]')) inStepper = true;
      const p = Math.max(0, Math.min(0.999, raw)), steps = this.$$('[data-step]', ps), n = steps.length || 1, i = Math.floor(p * n);
      const actor = this.$('iu-mascot[data-actor]', ps), bubble = this.$('[data-bubble]', ps);
      const key = i + ':' + this.lang + ':' + active;
      if (this.steps.get(ps) !== key) {
        this.steps.set(ps, key);
        steps.forEach((s, k) => { s.style.opacity = k === i ? 1 : 0; s.style.transform = k === i ? 'none' : 'translateY(' + (k < i ? -30 : 30) + 'px)'; s.style.pointerEvents = k === i ? 'auto' : 'none'; });
        this.$$('[data-dot]', ps).forEach((d, k) => { d.style.background = k <= i ? '#d40000' : (ps.getAttribute('data-dot-off') || 'rgba(255,255,255,.16)'); });
        this.$$('[data-index]', ps).forEach((d, k) => { d.style.opacity = k === i ? 1 : 0.38; });
        const s = steps[i];
        if (s && actor) { this.setExpr(actor, s.getAttribute('data-expr') || 'neutral'); actor.setAttribute('pose', s.getAttribute('data-pose') || 'idle'); actor.setAttribute('yaw', s.getAttribute('data-yaw') || '0'); }
        if (s && bubble && active && s.getAttribute('data-say')) this.say(s.getAttribute('data-say'), bubble, actor);
      }
      const bar = this.$('[data-bar]', ps); if (bar) bar.style.transform = 'scaleX(' + p + ')';
    });
    // puzzle
    const pz = this.$('[data-puzzle]');
    if (pz) {
      const stg = this.$('[data-puzzle-stage]', pz) || pz, r = stg.getBoundingClientRect(), c = r.top + r.height / 2, p = Math.max(0, Math.min(1, (vh * 0.95 - c) / (vh * 0.4))), e = p * p * (3 - 2 * p);
      this.$$('[data-piece]', pz).forEach((el) => { el.style.transform = 'translate(' + (1 - e) * +el.getAttribute('data-dx') + 'px,' + (1 - e) * +el.getAttribute('data-dy') + 'px) rotate(' + (1 - e) * +el.getAttribute('data-rot') + 'deg)'; });
      const snap = p >= 1; if (snap !== this.snap || pz !== this.pzEl) { this.snap = snap; this.pzEl = pz; const inf = this.$('[data-inf]', pz); if (inf) { inf.style.opacity = snap ? 1 : 0.12; inf.style.transform = snap ? 'scale(1)' : 'scale(.86)'; }
        this.$$('[data-snap-show]', pz).forEach((el) => { el.style.opacity = snap ? 1 : 0; }); this.$$('[data-snap-hide]', pz).forEach((el) => { el.style.opacity = snap ? 0 : 1; });
        const pa = this.$('iu-mascot[data-puzzle-actor]', pz); if (pa) { pa.setAttribute('pose', snap ? 'cheer' : 'present'); pa.setAttribute('expression', snap ? 'inf' : 'neutral'); if (snap) { pa.jump(); this.say('sys', this.$('[data-bubble]', pz), pa); } } this.$$('[data-piece]', pz).forEach((el) => { el.style.borderColor = snap ? '#d40000' : 'rgba(255,255,255,.12)'; }); }
    }
    this.$$('iu-toys').forEach((t) => { const r = t.getBoundingClientRect(); t.spin = ((vh - r.top) / (vh + r.height)) * Math.PI * 2; });
    // guide narration by section
    const g = this.$('[data-guide]');
    if (g) {
      let key = null, hide = inStepper || y < vh * 0.5;
      this.$$('[data-say-section]').forEach((s) => { const r = s.getBoundingClientRect(); if (r.top < vh * 0.55 && r.bottom > vh * 0.55) { key = s.getAttribute('data-say-section'); if (s.hasAttribute('data-noguide')) hide = true; } });
      let focus = null;
      this.$$('[data-narrate]').forEach((sec) => {
        const r = sec.getBoundingClientRect(); if (!(r.top < vh * 0.6 && r.bottom > vh * 0.4)) return;
        let best = null, bd = 1e9;
        this.$$('[data-focus]', sec).forEach((it) => { const q = it.getBoundingClientRect(), d = Math.abs(q.top + q.height / 2 - vh / 2) + Math.abs(q.left + q.width / 2 - window.innerWidth / 2) * 0.2; if (q.bottom > 0 && q.top < vh && d <= bd) { bd = d; best = it; } });
        if (this.hoverFocus && sec.contains(this.hoverFocus)) best = this.hoverFocus;
        focus = best;
      });
      const gm = this.guide();
      if (focus) {
        key = focus.getAttribute('data-say'); hide = false;
        const q = focus.getBoundingClientRect(), gr = g.getBoundingClientRect();
        if (gm) { this.setExpr(gm, focus.getAttribute('data-expr') || 'happy'); gm.setAttribute('pose', focus.getAttribute('data-pose') || (q.left + q.width / 2 < gr.left ? 'pointR' : 'present')); }
      } else if (this.hadFocus && gm) { this.setExpr(gm, 'neutral'); gm.setAttribute('pose', 'idle'); }
      if (!!focus !== !!this.hadFocus) { const big = !!focus && window.innerWidth >= 1200 && vh >= 700; g.style.width = big ? '190px' : '118px'; g.style.height = big ? '270px' : '168px'; }
      this.hadFocus = !!focus;
      g.style.transform = hide ? 'translateY(130%)' : 'none';
      const k2 = key + ':' + this.lang;
      if (!hide && key && k2 !== this.sayKey) { this.sayKey = k2; this.guideSay(key); }
    }
    this.$$('[data-say-local]').forEach((s) => {
      const r = s.getBoundingClientRect(), k = s.getAttribute('data-say-local') + ':' + this.lang;
      if (r.top < vh * 0.6 && r.bottom > vh * 0.4 && s._said !== k && !this.sent) { s._said = k; this.say(s.getAttribute('data-say-local'), this.$('[data-bubble]', s), this.$('iu-mascot', s)); }
    });
    const bar = this.$('[data-sticky-cta]'), form = this.$('#contact');
    if (bar) { const hide = y < vh * 0.6 || (form && form.getBoundingClientRect().top < vh * 0.7); bar.style.transform = hide ? 'translateY(120%)' : 'none'; }
  }
  setLang(l) { this.lang = l; this.applyLang(); this.fx(); }
  applyLang() {
    const l = this.lang, d = (window.IU_I18N || {})[l] || {};
    const hl = l === 'ua' ? 'uk' : l; if (document.documentElement.lang !== hl) document.documentElement.lang = hl;
    this.$$('[data-t]').forEach((el) => { if (el._ua == null) el._ua = el.innerHTML; const v = l === 'ua' ? el._ua : d[el.getAttribute('data-t')]; if (v != null && el.innerHTML !== v) el.innerHTML = v; });
    this.$$('[data-tp]').forEach((el) => { if (el._uap == null) el._uap = el.getAttribute('placeholder'); const v = l === 'ua' ? el._uap : d[el.getAttribute('data-tp')] || el._uap; if (el.getAttribute('placeholder') !== v) el.setAttribute('placeholder', v); });
    this.$$('[data-lang]').forEach((b) => { const on = b.getAttribute('data-lang') === l; if (b._on !== on) { b._on = on; b.style.background = on ? '#f3eeeb' : 'transparent'; b.style.color = on ? '#111111' : '#a39c98'; } });
  }
};
