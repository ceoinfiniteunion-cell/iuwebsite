// Behaviour for "Home Final Mobile". Hooks are data-attributes in the template.
window.IUMobile = class IUMobile {
  constructor() { this.lang = 'ua'; this.peeks = new Map(); this.drag = 0; this.tilt = 0; }
  $(s, r) { return (r || document).querySelector(s); }
  $$(s, r) { return Array.from((r || document).querySelectorAll(s)); }
  text(key) { const S = window.IU_SAY_M || {}, d = S[this.lang] || {}, u = S.ua || {}, base = key.replace(/\.\d+$/, ''); return d[key] || d[base] || u[key] || u[base] || ''; }
  type(el, key) {
    if (!el) return; clearInterval(el._ty); el._key = key;
    const txt = this.text(key); let i = 0; el.textContent = '';
    el._ty = setInterval(() => { i++; el.textContent = txt.slice(0, i); if (i >= txt.length) clearInterval(el._ty); }, 24);
  }
  start() {
    const pre = this.$('[data-preloader]');
    setTimeout(() => { if (pre) { pre.style.opacity = 0; pre.style.pointerEvents = 'none'; setTimeout(() => { pre.style.display = 'none'; }, 500); } }, 1300);
    if (location.hash) [500, 1800].forEach((t) => setTimeout(() => { const el = document.getElementById(location.hash.slice(1)); if (el && (t === 500 || window.scrollY < 10)) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 56, behavior: 'instant' }); }, t));
    this.io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return; const el = e.target;
      if (el.hasAttribute('data-reveal')) { el.style.opacity = 1; el.style.transform = 'none'; }
      if (el.hasAttribute('data-say-auto')) this.type(el, el.getAttribute('data-say'));
      if (el.hasAttribute('data-count')) this.count(el);
      if (el.hasAttribute('data-inview')) this.play(el);
      this.io.unobserve(el);
    }), { rootMargin: '0px 0px -10% 0px' });
    this.pio = new IntersectionObserver((es) => es.forEach((e) => {
      const el = this.peeks.get(e.target); if (!el) return;
      clearTimeout(el._pk);
      if (e.isIntersecting) { el.style.transform = 'none'; if (el.getAttribute('data-peek') === 'once') el._pk = setTimeout(() => { el.style.transform = el._hid; }, 4500); }
      else el.style.transform = el._hid;
    }), { threshold: 0.35 });
    this.onScroll = () => { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.fx(); }); };
    window.addEventListener('scroll', this.onScroll, { passive: true });
    this.onClick = (e) => {
      const t = e.target.closest ? e.target : null; if (!t) return;
      const show = (sel, on) => { const el = this.$(sel); if (el) { el.style.opacity = on ? 1 : 0; el.style.pointerEvents = on ? 'auto' : 'none'; el.style.transform = on ? 'none' : el.getAttribute('data-off') || 'none'; } };
      if (t.closest('[data-open-menu]')) show('[data-menu]', true);
      else if (t.closest('[data-close-menu]') || t.closest('[data-menu] a')) show('[data-menu]', false);
      if (t.closest('[data-open-sheet]')) { show('[data-sheet-bg]', true); show('[data-sheet]', true); }
      else if (t.closest('[data-sheet-bg]') || t.closest('[data-sheet] a')) { show('[data-sheet-bg]', false); show('[data-sheet]', false); }
      const lb = t.closest('[data-lang]'); if (lb) this.setLang(lb.getAttribute('data-lang'));
      const chip = t.closest('[data-chip]');
      if (chip) this.$$('[data-chip]').forEach((c) => { const on = c === chip; c.style.background = on ? '#d40000' : 'transparent'; c.style.borderColor = on ? '#d40000' : 'rgba(255,255,255,.22)'; c.setAttribute('aria-pressed', on); });
    };
    document.addEventListener('click', this.onClick);
    document.addEventListener('ready', () => { const i = this.$('[data-hero-static]'), g = this.$('[data-hero-glow]'); if (i) i.style.opacity = 0; if (g) g.style.opacity = 1; }, { once: true });
    this.onTilt = (e) => { if (e.gamma != null) { this.tilt = Math.max(-1, Math.min(1, e.gamma / 45)) * 0.7; this.spin(); } };
    window.addEventListener('deviceorientation', this.onTilt);
    this.timer = setInterval(() => this.scan(), 700);
    this.scan(); this.fx();
    const post = () => { if (window.parent !== window) window.parent.postMessage({ iuHeight: document.documentElement.scrollHeight }, '*'); };
    [1500, 4000, 8000].forEach((t) => setTimeout(post, t));
  }
  stop() { window.removeEventListener('scroll', this.onScroll); document.removeEventListener('click', this.onClick); window.removeEventListener('deviceorientation', this.onTilt); clearInterval(this.timer); this.io.disconnect(); this.pio.disconnect(); }
  spin() { const m = this.$('[data-hero-stage] iu-mascot'); if (m) m.spin = this.drag + this.tilt; }
  scan() {
    this.$$('[data-reveal]:not([data-rv]),[data-say-auto]:not([data-rv]),[data-count]:not([data-rv]),[data-inview]:not([data-rv])').forEach((el) => {
      el.setAttribute('data-rv', '1');
      if (el.hasAttribute('data-reveal')) { el.style.opacity = 0; el.style.transform = 'translateY(24px)'; el.style.transition = 'opacity .8s cubic-bezier(.2,.7,.2,1), transform .8s cubic-bezier(.2,.7,.2,1)'; }
      this.io.observe(el);
    });
    this.$$('[data-peek]:not([data-pk])').forEach((el) => {
      el.setAttribute('data-pk', '1'); el._hid = el.getAttribute('data-from') === 'right' ? 'translateX(110%)' : 'translateY(110%)';
      el.style.transform = el._hid; el.style.transition = 'transform .6s cubic-bezier(.3,1.3,.5,1)';
      this.peeks.set(el.parentElement, el); this.pio.observe(el.parentElement);
    });
    this.$$('[data-carousel]:not([data-cr])').forEach((c) => { c.setAttribute('data-cr', '1'); c._i = -1; c.addEventListener('scroll', () => this.slide(c), { passive: true }); this.slide(c); });
    this.$$('[data-autoscroll]:not([data-as])').forEach((el) => { el.setAttribute('data-as', '1'); el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-58%)' }], { duration: 12000, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' }); });
    this.$$('[data-marquee]:not([data-mq])').forEach((el) => { el.setAttribute('data-mq', '1'); el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }], { duration: (+el.getAttribute('data-marquee') || 20) * 1000, iterations: Infinity }); });
    const st = this.$('[data-hero-stage]:not([data-hs])');
    if (st) {
      st.setAttribute('data-hs', '1'); let px = null;
      st.addEventListener('pointerdown', (e) => { px = e.clientX; });
      window.addEventListener('pointerup', () => { px = null; });
      st.addEventListener('pointermove', (e) => { if (px == null) return; this.drag += (e.clientX - px) * 0.012; px = e.clientX; this.spin(); });
    }
  }
  slide(c) {
    const mid = c.scrollLeft + c.clientWidth / 2; let i = 0, bd = 1e9;
    Array.from(c.children).forEach((ch, k) => { const d = Math.abs(ch.offsetLeft + ch.offsetWidth / 2 - mid); if (d < bd) { bd = d; i = k; } });
    if (i === c._i) return; const first = c._i === -1; c._i = i;
    const sec = c.closest('section');
    this.$$('[data-dots] span', sec).forEach((d, k) => { d.style.background = k === i ? '#d40000' : 'rgba(17,17,17,.2)'; d.style.width = k === i ? '22px' : '8px'; });
    const ip = c.getAttribute('data-img-prefix'), img = this.$('[data-slide-img]', sec); if (ip && img) img.setAttribute('static', ip + (i + 1));
    const sp = c.getAttribute('data-say-prefix'), b = this.$('[data-slide-say]', sec);
    if (sp && b) { const key = sp + '.' + (i + 1); if (first) b.setAttribute('data-say', key); else this.type(b, key); }
  }
  play(el) {
    const kind = el.getAttribute('data-inview');
    if (kind === 'num') {
      const to = +el.getAttribute('data-to'), dec = +el.getAttribute('data-dec') || 0, suf = el.getAttribute('data-suffix') || '', t0 = performance.now();
      const fmt = (v) => v.toFixed(dec).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
      const tick = () => { const p = Math.min(1, (performance.now() - t0) / 1400), e = 1 - Math.pow(1 - p, 3); el.textContent = fmt(to * e) + (p >= 1 ? suf : ''); if (p < 1) requestAnimationFrame(tick); };
      tick();
    } else if (kind === 'chart') {
      const l = this.$('[data-line]', el); if (l && l.getTotalLength) { const n = l.getTotalLength(); l.style.strokeDasharray = n; l.animate([{ strokeDashoffset: n }, { strokeDashoffset: 0 }], { duration: 1800, easing: 'cubic-bezier(.3,.6,.2,1)', fill: 'both' }); }
    } else if (kind === 'timer') {
      const c = this.$('[data-ring]', el); if (c) { const n = 2 * Math.PI * 28; c.style.strokeDasharray = n; c.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: n }], { duration: 6000, iterations: Infinity }); }
    } else if (kind === 'pop') {
      this.$$('[data-pop]', el).forEach((b, i) => b.animate([{ opacity: 0, transform: 'translateY(10px) scale(.9)', offset: 0 }, { opacity: 1, transform: 'none', offset: 0.12 }, { opacity: 1, transform: 'none', offset: 0.85 }, { opacity: 0, transform: 'none', offset: 1 }], { duration: 4200, delay: i * 550, iterations: Infinity, fill: 'both' }));
    } else if (kind === 'flow') {
      const steps = this.$$('[data-flow-step]', el), lines = this.$$('[data-flow-line]', el), sec = el.closest('section');
      steps.forEach((s, i) => setTimeout(() => { s.style.background = '#d40000'; s.style.borderColor = '#d40000'; s.style.color = '#fff'; if (lines[i]) lines[i].style.transform = 'scaleX(1)'; }, 300 + i * 650));
      setTimeout(() => { const inf = this.$('[data-flow-inf]', el); if (inf) { inf.style.opacity = 1; inf.style.transform = 'scale(1)'; } }, 300 + steps.length * 650);
      setTimeout(() => { const n = this.$('[data-flow-note]', sec); if (n) { n.style.opacity = 1; n.style.transform = 'none'; } const sb = this.$('[data-sys-say]', sec); if (sb) { const w = sb.closest('[data-sys-bubble]'); if (w) w.style.visibility = 'visible'; this.type(sb, 'sys'); } }, 700 + steps.length * 650);
    }
  }
  count(el) {
    const v = el.getAttribute('data-count');
    if (!/^\d+$/.test(v)) { el.style.transition = 'transform .7s cubic-bezier(.3,1.5,.5,1), opacity .5s'; el.style.transform = 'scale(1)'; el.style.opacity = 1; return; }
    let n = 0; const t = setInterval(() => { n++; el.textContent = n >= 10 ? v : String((+v + 10 - n) % 10); if (n >= 10) clearInterval(t); }, 70);
  }
  fx() {
    const y = window.scrollY, vh = window.innerHeight, full = vh > 2000;
    const up = y < (this.py || 0) - 2, down = y > (this.py || 0) + 2; this.py = y;
    const form = this.$('#contact'), nearForm = form && form.getBoundingClientRect().top < vh * 0.6;
    if (up) this.barOn = true; if (down) this.barOn = false;
    const bar = this.$('[data-bar]'), on = full || (this.barOn && y > 400 && !nearForm);
    if (bar) bar.style.transform = on ? 'none' : 'translateY(130%)';
    const fab = this.$('[data-fab]'); if (fab) { fab.style.transform = y > 400 || full ? 'none' : 'translateY(200px)'; fab.style.bottom = on ? '92px' : '16px'; }
    const pr = this.$('[data-progress]');
    if (pr) {
      const r = pr.getBoundingClientRect(), p = Math.max(0, Math.min(1, (vh * 0.6 - r.top) / r.height));
      const f = this.$('[data-fill]', pr); if (f) f.style.transform = 'scaleY(' + p + ')';
      this.$$('[data-pstep]', pr).forEach((s) => { const q = s.getBoundingClientRect(); s.style.opacity = q.top < vh * 0.62 ? 1 : 0.35; });
    }
  }
  formSent() { const i = this.$('[data-cta-img]'); if (i) i.setAttribute('static', 'd-heart'); this.type(this.$('[data-cta-say]'), 'sent'); }
  setLang(l) {
    this.lang = l; const d = (window.IU_I18N || {})[l] || {};
    document.documentElement.lang = l === 'ua' ? 'uk' : l;
    this.$$('[data-t]').forEach((el) => { if (el._ua == null) el._ua = el.innerHTML; const v = l === 'ua' ? el._ua : d[el.getAttribute('data-t')]; if (v != null && el.innerHTML !== v) el.innerHTML = v; });
    this.$$('[data-tp]').forEach((el) => { if (el._uap == null) el._uap = el.getAttribute('placeholder'); el.setAttribute('placeholder', l === 'ua' ? el._uap : d[el.getAttribute('data-tp')] || el._uap); });
    this.$$('[data-lang]').forEach((b) => { const on = b.getAttribute('data-lang') === l; b.style.background = on ? '#f3eeeb' : 'transparent'; b.style.color = on ? '#111111' : '#f3eeeb'; });
    this.$$('[data-say],[data-slide-say],[data-sys-say],[data-cta-say]').forEach((el) => { if (el._key) { clearInterval(el._ty); el.textContent = this.text(el._key); } });
  }
};
