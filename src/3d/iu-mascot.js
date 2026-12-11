// <iu-mascot> — production Unit v8 mascot (GLB from scripts/export-mascot.mjs). See README-mascot.md.
// Port of docs/UI mockups…/iu-mascot.js: same attributes, poses, face and studio light; one shared WebGL renderer
// (one context, one PMREM per theme) blitted into per-instance canvases, at most MAX_LIVE animated at a time.
import * as THREE from './vendor/three.module.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';

const MAX_LIVE = 2, FPS_MIN = 45, FPS_WINDOW = 2000, LOWFPS_KEY = 'iu-mascot-lowfps';
const JN = ['pelvis', 'neck', 'head', 'shoulder_L', 'shoulder_R', 'elbow_L', 'elbow_R'];
// pose = joint -> [x,y,z] euler offset (parent space) on top of the built stance
const POSES = {
  idle: {},
  wave: { shoulder_R: [-0.45, 0, -2.1], elbow_R: [0, 0, -0.5], head: [0, 0, 0.1] },
  point: { shoulder_L: [-0.25, 0, 1.4], head: [0, 0.35, 0], pelvis: [0, 0.25, 0] },
  pointR: { shoulder_R: [-0.25, 0, -1.4], head: [0, -0.35, 0], pelvis: [0, -0.25, 0] },
  reach: { shoulder_R: [-1.35, 0, -0.15], head: [0.08, 0, 0] },
  think: { shoulder_R: [-0.8, 0, 0.25], elbow_R: [-2.0, 0, 0], head: [0.1, 0, -0.12] },
  cheer: { shoulder_L: [-0.4, 0, 2.2], shoulder_R: [-0.4, 0, -2.2] },
  present: { shoulder_L: [-0.3, 0, 0.7], shoulder_R: [-0.3, 0, -0.7], elbow_L: [-0.9, 0, 0], elbow_R: [-0.9, 0, 0] },
  hold: { shoulder_L: [-1.2, 0, 0.25], shoulder_R: [-1.2, 0, -0.25], elbow_L: [-0.4, 0, 0], elbow_R: [-0.4, 0, 0] },
  type: { shoulder_L: [-0.7, 0, 0.1], shoulder_R: [-0.7, 0, -0.1], elbow_L: [-1.2, 0, 0], elbow_R: [-1.2, 0, 0], head: [0.2, 0, 0] },
};
const ICONS = ['code', 'telegram', 'crm', 'chart', 'seo', 'content', 'redesign']; // = l-srv1…l-srv7
const POSE_STILLS = new Set(['idle', 'wave', 'point', 'think', 'cheer', 'present', 'type']);

const mq = (q) => matchMedia(q).matches;
const yieldMain = () => new Promise((r) => (globalThis.scheduler && scheduler.yield ? scheduler.yield().then(r) : setTimeout(r, 0)));
const isNarrow = () => innerWidth < 820 || mq('(pointer: coarse)');
const lowFps = () => { try { return sessionStorage.getItem(LOWFPS_KEY) === '1'; } catch { return false; } };
/** Device/user gates that keep WebGL off entirely (the still is shown instead). */
function liveAllowed() {
  if (mq('(prefers-reduced-motion: reduce)')) return false;
  const c = navigator.connection;
  if (c && c.saveData) return false;
  if (c && /(^|-)(2g|3g)$/.test(c.effectiveType || '')) return false;
  if (navigator.deviceMemory && navigator.deviceMemory <= 4) return false;
  if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) return false;
  return !lowFps();
}
const pageIdle = new Promise((res) => {
  const go = () => (window.requestIdleCallback ? requestIdleCallback(() => res(), { timeout: 3000 }) : setTimeout(res, 300));
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
});

/* ---------------- face (own canvas per instance; redrawn only when its picture changes) ---------------- */
const FW = 512, FH = 448;
function makeFace(S, aniso) {
  const cv = document.createElement('canvas'); cv.width = FW * S; cv.height = FH * S;
  const c = cv.getContext('2d'); c.setTransform(S, 0, 0, S, 0, 0);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
  const L = 0.3125 * FW, R = 0.6875 * FW, EY = 0.45 * FH, CX = FW / 2;
  const glow = (paint, a = 1) => { c.save(); c.globalAlpha = a; c.shadowColor = 'rgba(255,28,8,.95)'; c.shadowBlur = 40 * S; paint(); c.shadowBlur = 0; paint(); c.restore(); };
  const ink = () => { c.fillStyle = '#f01208'; c.strokeStyle = '#f01208'; c.lineCap = 'round'; c.lineJoin = 'round'; };
  const pill = (x, y, w, h) => glow(() => { ink(); c.beginPath(); c.roundRect(x - w / 2, y - h / 2, w, h, Math.min(w, h) / 2); c.fill(); });
  const arc = (x, y) => glow(() => { ink(); c.lineWidth = 23; c.beginPath(); c.arc(x, y + 22, 37, Math.PI + 0.38, 2 * Math.PI - 0.38); c.stroke(); });
  const line = (pts, w = 24, close) => glow(() => { ink(); c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); if (close) c.closePath(); c.stroke(); });
  const heart = (x, y, s) => glow(() => { ink(); c.beginPath(); c.moveTo(x, y + s * 0.62); c.bezierCurveTo(x - s * 1.15, y - s * 0.1, x - s * 0.62, y - s * 0.98, x, y - s * 0.38); c.bezierCurveTo(x + s * 0.62, y - s * 0.98, x + s * 1.15, y - s * 0.1, x, y + s * 0.62); c.fill(); });
  const Y = EY + 20;
  const icons = {
    code: () => { line([[CX - 70, Y - 70], [CX - 150, Y], [CX - 70, Y + 70]]); line([[CX + 70, Y - 70], [CX + 150, Y], [CX + 70, Y + 70]]); line([[CX + 22, Y - 86], [CX - 22, Y + 86]], 20); },
    telegram: () => { line([[CX - 150, Y - 6], [CX + 140, Y - 110], [CX + 70, Y + 110], [CX - 10, Y + 36]], 22, true); line([[CX - 10, Y + 36], [CX + 140, Y - 110]], 16); },
    chart: () => { [[-120, 40], [-40, 90], [40, 140], [120, 200]].forEach(([dx, h]) => pill(CX + dx, Y + 100 - h / 2, 46, h)); },
    seo: () => { glow(() => { ink(); c.lineWidth = 26; c.beginPath(); c.arc(CX - 26, Y - 22, 78, 0, 7); c.stroke(); }); line([[CX + 36, Y + 40], [CX + 120, Y + 124]], 30); },
    crm: () => { [[-95, -62], [0, -62], [95, -62], [-95, 34], [0, 34], [95, 34]].forEach(([dx, dy]) => pill(CX + dx, Y + dy, 70, 70)); },
    content: () => glow(() => { ink(); c.beginPath(); c.moveTo(CX - 70, Y - 100); c.lineTo(CX + 110, Y); c.lineTo(CX - 70, Y + 100); c.closePath(); c.fill(); }),
    redesign: () => { glow(() => { ink(); c.lineWidth = 24; c.beginPath(); c.arc(CX, Y, 92, -0.4, Math.PI * 1.45); c.stroke(); }); line([[CX + 40, Y - 120], [CX + 100, Y - 52], [CX + 14, Y - 30]], 22); },
    inf: () => glow(() => { ink(); c.lineWidth = 30; c.beginPath(); for (let i = 0; i <= 80; i++) { const t = (i / 80) * Math.PI * 2, s = Math.sin(t), d = 1 + s * s, x = CX + (170 * Math.cos(t)) / d, y = Y + (190 * s * Math.cos(t)) / d; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }),
  };
  let expr = 'neutral', talkUntil = 0, last = '';
  const blink = (t) => { const q = t % 4.2; return q > 4.02 ? Math.abs(Math.cos(((q - 4.02) / 0.18) * Math.PI)) : 1; };
  const dot = (t, k) => ((((t * 1.6 - k * 0.33) % 1) + 1) % 1 < 0.5 ? 1 : 0.28);
  const draw = (t) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, FW, FH);
    if (performance.now() < talkUntil) { const k = 0.35 + 0.65 * Math.abs(Math.sin(t * 17) * Math.sin(t * 5.3)); pill(L, EY, 59, 118 * k + 14); pill(R, EY, 59, 118 * k + 14); pill(CX, EY + 120, 60 + 40 * k, 12 + 26 * k); }
    else if (icons[expr]) icons[expr]();
    else if (expr === 'happy') { arc(L, EY); arc(R, EY); }
    else if (expr === 'wink') { pill(L, EY, 59, 118); arc(R, EY + 5); }
    else if (expr === 'heart') { heart(L, EY + 3, 66); heart(R, EY + 3, 66); }
    else if (expr === 'surprised') { [L, R].forEach((x) => glow(() => { ink(); c.lineWidth = 16; c.beginPath(); c.arc(x, EY, 48, 0, 7); c.stroke(); })); pill(CX, EY + 125, 34, 44); }
    else if (expr === 'off') { /* dark */ }
    else if (expr === 'loading') { const ph = t * 5.6; [L, R].forEach((x) => { glow(() => { ink(); c.lineWidth = 13; c.beginPath(); c.arc(x, EY, 38, 0, 7); c.stroke(); }, 0.22); glow(() => { ink(); c.lineWidth = 13; c.beginPath(); c.arc(x, EY, 38, ph, ph + 1.9); c.stroke(); }); }); }
    else if (expr === 'thinking') { pill(L + 17, EY - 23, 56, 103); pill(R + 17, EY - 29, 56, 71); line([[R - 20, EY - 90], [R + 48, EY - 103]], 11); [0, 1, 2].forEach((k) => glow(() => { ink(); c.beginPath(); c.arc(0.6 * FW + k * 32, 0.8 * FH, 8.5, 0, 7); c.fill(); }, dot(t, k))); }
    else { const k = blink(t); pill(L, EY, 59, Math.max(13, 118 * k)); pill(R, EY, 59, Math.max(13, 118 * k)); }
    tex.needsUpdate = true;
  };
  // key = what the screen would show now; the canvas (and the texture upload) is redone only when it changes
  const key = (t) => {
    if (performance.now() < talkUntil) return 'talk' + t;
    if (expr === 'neutral') { const k = blink(t); return k === 1 ? 'n' : 'n' + k.toFixed(2); }
    if (expr === 'thinking') return 'th' + dot(t, 0) + dot(t, 1) + dot(t, 2);
    if (expr === 'loading') return 'ld' + Math.round(t * 30);
    return expr;
  };
  return {
    tex, cv,
    set(e) { expr = e || 'neutral'; last = ''; },
    talk(ms) { talkUntil = performance.now() + ms; },
    tick(t) { const k = key(t); if (k !== last) { draw(t); last = k; } },
  };
}

/* ---------------- studio light (same rig as the mockup) ---------------- */
function envScene(dark) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.MeshBasicMaterial({ color: dark ? 0x1c1c1e : 0x8d8d8a, side: THREE.BackSide })));
  const box = (c, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
  box(0xffffff, 0, 8, 2, 9, 6); box(0xffffff, -7, 2, 4, 3, 7); box(0xdddddd, 7, 3, 3, 3, 6);
  if (dark) { box(0xff2a1c, -6, 1, -6, 3, 8); box(0xff2a1c, 6, 1, -6, 3, 8); }
  return env;
}
function lights(scene, dark) {
  scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x101010 : 0x404040, dark ? 0.35 : 0.7));
  const key = new THREE.DirectionalLight(0xffffff, dark ? 2.2 : 1.6); key.position.set(0.6, 1.6, 1.4); scene.add(key);
  if (dark) [[-1.6, 0.8, 0.5], [1.6, 0.6, 0.35]].forEach(([x, y, i]) => { const r = new THREE.DirectionalLight(0xff1c14, i); r.position.set(x, y, -1.4); scene.add(r); });
}

/* ---------------- shared engine: one renderer, one GLB, one PMREM per theme, one rAF ---------------- */
let cfg = null, engineP = null, engine = null, dead = false, raf = 0;
const live = new Set(), waiting = new Set();
const fps = { t0: 0, n: 0, last: 0, done: false };

function getEngine() {
  if (engineP) return engineP;
  engineP = (async () => {
    const off = typeof OffscreenCanvas === 'function' && 'transferToImageBitmap' in OffscreenCanvas.prototype;
    const canvas = off ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' }); }
    catch { return null; }
    renderer.setPixelRatio(1); renderer.setClearColor(0x000000, 0); renderer.toneMapping = THREE.NeutralToneMapping;
    canvas.addEventListener('webglcontextlost', () => degrade(false));
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); // meshopt GLB (scripts/v3-3d.mjs)
    const gltf = await loader.loadAsync(cfg.glb);
    const hcv = document.createElement('canvas'); hcv.width = hcv.height = 64;
    const hx = hcv.getContext('2d'), hg = hx.createRadialGradient(32, 32, 0, 32, 32, 32);
    hg.addColorStop(0, 'rgba(255,40,20,1)'); hg.addColorStop(0.35, 'rgba(255,24,8,0.35)'); hg.addColorStop(1, 'rgba(255,0,0,0)');
    hx.fillStyle = hg; hx.fillRect(0, 0, 64, 64);
    const halo = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(hcv), transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending });
    engine = { renderer, canvas, off, proto: gltf.scene, halo, env: {}, aniso: Math.min(8, renderer.capabilities.getMaxAnisotropy()) };
    return engine;
  })().catch((e) => { console.warn('iu-mascot', e); return null; });
  return engineP;
}
function envFor(dark) {
  const k = dark ? 'd' : 'l';
  if (!engine.env[k]) { const pm = new THREE.PMREMGenerator(engine.renderer); engine.env[k] = pm.fromScene(envScene(dark), 0.03).texture; pm.dispose(); }
  return engine.env[k];
}
function kick() { if (!raf && !dead && document.visibilityState === 'visible' && [...live].some((m) => m._inView)) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = 0;
  if (dead || document.visibilityState !== 'visible') { fps.last = 0; return; }
  let n = 0;
  if (!drawNow(now)) { // skipped (calm): still a display frame for the fps probe
    if (![...live].some((m) => m._inView)) { fps.last = 0; return; }
    if (!fps.done && fps.last && now - fps.last <= 250) fps.n++;
    fps.last = now; raf = requestAnimationFrame(frame); return;
  }
  for (const m of live) if (m._inView && m._draw(now)) n++;
  if (!n) { fps.last = 0; return; } // nothing to draw: stop the loop entirely, kick() restarts it
  if (!fps.done) {
    if (!fps.last || now - fps.last > 250) { fps.t0 = now; fps.n = 0; } // (re)start the window after a pause
    else if (++fps.n > 2 && now - fps.t0 >= FPS_WINDOW) { fps.done = true; if ((fps.n * 1000) / (now - fps.t0) < FPS_MIN) return degrade(true); }
    fps.last = now;
  }
  raf = requestAnimationFrame(frame);
}
// Calm (no pointer / scroll / touch for 3 s): the idle sway is slow, every other display frame is enough — half the GPU
// and battery. Input brings full rate back at once. The fps probe above counts display frames, not drawn ones.
let calmFrom = 0, skip = false;
const stir = () => { calmFrom = performance.now() + 3000; };
['pointermove', 'pointerdown', 'scroll', 'touchstart', 'keydown'].forEach((e) => addEventListener(e, stir, { passive: true, capture: true }));
stir();
const drawNow = (now) => { if (now < calmFrom) return true; skip = !skip; return skip; };
// bfcache-friendly: no unload handler. Leaving pauses the loop; a real unload (not persisted) frees the GPU objects.
addEventListener('pagehide', (e) => {
  if (raf) cancelAnimationFrame(raf); raf = 0; fps.last = 0;
  if (!e.persisted && engine && !dead) { dead = true; engine.renderer.dispose(); }
});
addEventListener('pageshow', (e) => { if (e.persisted) { fps.last = 0; kick(); } });
/** Too slow / context lost: drop WebGL for the rest of the page (and the session if slow). */
function degrade(slow) {
  if (dead) return; dead = true;
  if (slow) try { sessionStorage.setItem(LOWFPS_KEY, '1'); } catch { /* private mode */ }
  if (raf) cancelAnimationFrame(raf); raf = 0;
  for (const m of [...live, ...waiting]) m._toStill();
  live.clear(); waiting.clear();
  // no forceContextLoss(): on an OffscreenCanvas it crashed Chromium's renderer in tests; shrink + drop refs instead
  if (engine) { engine.renderer.dispose(); engine.canvas.width = engine.canvas.height = 1; engine = null; }
}
function release(m) {
  live.delete(m);
  for (const w of waiting) if (w._near) { waiting.delete(w); w._activate(); break; }
}
document.addEventListener('visibilitychange', () => { fps.last = 0; kick(); });

const nearIO = new IntersectionObserver((es) => es.forEach((e) => e.target._setNear(e.isIntersecting)), { rootMargin: '200px' });
const viewIO = new IntersectionObserver((es) => es.forEach((e) => e.target._setInView(e.isIntersecting)));

const CSS = ':where(iu-mascot){display:block;position:relative}'
  + 'iu-mascot>picture{display:block;height:100%;transition:opacity .4s .1s}'
  + 'iu-mascot>picture>img{display:block;width:100%;height:100%;object-fit:contain;object-position:center bottom}'
  + 'iu-mascot[crop]>picture>img{object-fit:cover;object-position:top}'
  + 'iu-mascot>canvas{position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0;transition:opacity .4s;pointer-events:none}'
  + 'iu-mascot.iu-live>canvas{opacity:1}iu-mascot.iu-live>picture{opacity:0}';

/** Default still for a live element: the poster attribute, else by theme / expression / pose. */
function defaultStill(el) {
  const p = el.getAttribute('poster'); if (p) return p;
  const ex = el.getAttribute('expression') || '', pose = el.getAttribute('pose') || 'idle';
  if (el.getAttribute('theme') === 'light') { const i = ICONS.indexOf(ex); return i >= 0 ? 'l-srv' + (i + 1) : 'l-case'; }
  if (ex === 'heart') return 'd-heart';
  if (pose === 'pointR') return 'd-point';
  return 'd-' + (POSE_STILLS.has(pose) ? pose : 'idle');
}

class IUMascot extends HTMLElement {
  static get observedAttributes() { return ['expression', 'static', 'poster']; }
  constructor() { super(); this.spin = 0; this._mx = 0; this._my = 0; this._jumpT = -9; this._flipT = -9; }

  connectedCallback() {
    if (this._init) return; this._init = true;
    const st = this.getAttribute('static');
    // the build renders the poster into the HTML (visible before any script): adopt it instead of making a second one
    const pre = this.querySelector(':scope > picture');
    if (pre && pre.querySelector('source') && pre.querySelector('img')) { this._pic = pre; if (st) this._setSrc(st); }
    else { this._pic = this._mkPic(st || defaultStill(this), this.hasAttribute('eager')); this.prepend(this._pic); }
    if (st) return; // static: never any WebGL
    this._onMove = (e) => { const r = this.getBoundingClientRect(); this._mx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (innerWidth * 0.5))); this._my = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height * 0.3)) / (innerHeight * 0.5))); };
    if (this.hasAttribute('follow')) addEventListener('pointermove', this._onMove, { passive: true });
    nearIO.observe(this); viewIO.observe(this);
  }
  disconnectedCallback() {
    if (!this._init) return; this._init = false;
    nearIO.unobserve(this); viewIO.unobserve(this);
    if (this._onMove) removeEventListener('pointermove', this._onMove);
    waiting.delete(this); release(this);
    this._inView = this._near = false;
    if (this._face) { this._face.tex.dispose(); this._faceMat.dispose(); this._face = null; }
    this._ro?.disconnect(); this._ro = null; this._scene = null; this._pending = null; this._started = false;
    this._cv?.remove(); this._cv = null; this._pic?.remove(); this._pic = null;
    this.classList.remove('iu-live');
  }
  attributeChangedCallback(n) {
    if (!this._pic) return;
    if (n === 'expression') { this._face?.set(this.getAttribute('expression')); if (!this._face && !this.hasAttribute('static')) this._setSrc(defaultStill(this)); }
    else if (n === 'static' && this.hasAttribute('static')) this._setSrc(this.getAttribute('static'));
    else if (n === 'poster' && !this.hasAttribute('static')) this._setSrc(defaultStill(this));
  }
  get live() { return live.has(this) && this.classList.contains('iu-live'); }
  jump() { this._jumpT = performance.now() / 1000; }
  flip() { this._flipT = performance.now() / 1000; }
  talk(ms) { this._talkMs = ms; this._face?.talk(ms); }

  /* ---- still ---- */
  _setSrc(name) {
    const b = cfg.renders, src = this._pic.querySelector('source'), img = this._pic.querySelector('img');
    this._pic.setAttribute('data-still', name); this._pic.removeAttribute('data-lz');
    src.srcset = `${b}${name}-360.avif 360w, ${b}${name}.avif 720w`;
    img.srcset = `${b}${name}-360.webp 360w, ${b}${name}.webp 720w`;
    img.src = `${b}${name}.webp`;
  }
  _mkPic(name, eager) {
    const pic = document.createElement('picture'), src = document.createElement('source'), img = document.createElement('img');
    src.type = 'image/avif';
    img.alt = this.getAttribute('alt') || ''; img.width = 720; img.height = 1000; img.decoding = 'async';
    img.loading = eager ? 'eager' : 'lazy'; if (eager) img.fetchPriority = 'high';
    src.sizes = img.sizes = (eager ? '' : 'auto, ') + Math.max(60, Math.ceil(this.clientWidth || 240)) + 'px';
    pic.append(src, img); this._pic = pic; this._setSrc(name);
    return pic;
  }
  _toStill() {
    this.classList.remove('iu-live'); this._cv?.remove(); this._cv = null; this._scene = null;
    this.dispatchEvent(new CustomEvent('fallback', { bubbles: true }));
  }

  /* ---- lifecycle: near (200px) → page idle → gates → slot → build → compileAsync → first frame ---- */
  _setNear(v) {
    this._near = v;
    if (!v) { waiting.delete(this); if (live.has(this)) release(this); return; }
    if (this._started) { if (!live.has(this) && this._scene) this._activate(); return; }
    this._started = true;
    pageIdle.then(() => {
      if (!this._init || dead) return;
      if (!liveAllowed()) return this._toStill();
      this._activate();
    });
  }
  _setInView(v) {
    this._inView = v;
    if (v) kick();
  }
  _activate() {
    if (dead || !this._init || !this._near) return;
    if (live.size >= MAX_LIVE) { waiting.add(this); this.classList.remove('iu-live'); return; }
    live.add(this);
    if (this._scene) { kick(); return; }
    if (!this._pending) this._pending = this._build().catch((e) => { console.warn('iu-mascot', e); live.delete(this); this._toStill(); });
  }
  async _build() {
    const E = await getEngine();
    if (!E) { degrade(false); return; }
    if (!this._init || dead) return;
    await yieldMain(); // each step below is its own task: no single long task, input stays responsive
    const dark = this.getAttribute('theme') !== 'light';
    const scene = new THREE.Scene(); scene.environment = envFor(dark);
    await yieldMain(); if (!this._init || dead) return; scene.environmentIntensity = dark ? 0.9 : 1.0; lights(scene, dark);
    const root = E.proto.clone(true);
    await yieldMain(); if (!this._init || dead) return;
    const face = makeFace(isNarrow() ? 1 : 2, E.aniso); face.set(this.getAttribute('expression'));
    root.traverse((o) => { if (o.isMesh && o.material && o.material.name === 'face_screen') { o.material = this._faceMat = o.material.clone(); o.material.emissiveMap = face.tex; } });
    const glowAt = root.getObjectByName('status_led_glow'); if (glowAt) glowAt.add(new THREE.Sprite(E.halo));
    const J = {}, base = {}, cur = {};
    JN.forEach((n) => { const j = root.getObjectByName(n); if (j) { J[n] = j; base[n] = j.quaternion.clone(); cur[n] = new THREE.Quaternion(); } });
    const pivot = new THREE.Group(); pivot.add(root); scene.add(pivot);
    const bust = this.getAttribute('frame') === 'bust';
    const camera = new THREE.PerspectiveCamera(22, 1, 0.01, 50);
    Object.assign(this, { _dark: dark, _root: root, _pivot: pivot, _J: J, _base: base, _cur: cur, _camera: camera, _face: face, _cy: bust ? 0.325 : 0.207, _rad: bust ? 0.135 : 0.225 });
    this._yaw = parseFloat(this.getAttribute('yaw') || '0');
    this._pr = +this.getAttribute('ratio') || (this.hasAttribute('lite') ? 1 : Math.min(devicePixelRatio || 1, isNarrow() ? 1.5 : 2));
    const cv = this._cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
    this._ctx = cv.getContext(E.off ? 'bitmaprenderer' : '2d');
    this.appendChild(cv);
    this._fit(); (this._ro = new ResizeObserver(() => this._fit())).observe(this);
    if (this._talkMs) face.talk(this._talkMs);
    face.tick(0);
    await yieldMain(); if (!this._init || dead) return;
    if (E.renderer.compileAsync) await E.renderer.compileAsync(scene, camera);
    await yieldMain();
    if (!this._init || dead) return;
    this._scene = scene; this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    if (live.has(this)) kick();
  }
  _fit() {
    const w = this.clientWidth || 1, h = this.clientHeight || 1, cam = this._camera;
    this._W = Math.max(1, Math.round(w * this._pr)); this._H = Math.max(1, Math.round(h * this._pr));
    cam.aspect = w / h;
    // framing = the stills' (rendered at 720×1000, aspect 0.72): in a wider box the live mascot is exactly as big as the
    // contained still, so the cross-fade has no size jump
    cam.position.set(0, this._cy + 0.02, this._rad / Math.sin((22 * Math.PI) / 360) / Math.min(1, Math.min(cam.aspect, 0.72) * 1.3));
    cam.lookAt(0, this._cy, 0); cam.updateProjectionMatrix();
  }
  _draw(now) {
    if (!this._scene || !engine) return false;
    const t = now / 1000, dt = this._lastT ? Math.min(0.1, t - this._lastT) : 1 / 60; this._lastT = t;
    const k = 1 - Math.pow(0.88, dt * 60), ky = 1 - Math.pow(0.92, dt * 60);
    this._face.tick(t);
    const name = this.getAttribute('pose'), pose = POSES[name] || POSES.idle, follow = !!this._onMove && this.hasAttribute('follow');
    for (const n of JN) {
      const j = this._J[n]; if (!j) continue;
      const o = pose[n] || [0, 0, 0]; let x = o[0], y = o[1], z = o[2];
      if (n === 'head') { if (follow) { y += this._mx * 0.6; x += this._my * 0.3; } x += Math.sin(t * 0.9) * 0.02; }
      if (name === 'wave' && n === 'elbow_R') z += Math.sin(t * 9) * 0.45;
      if (name === 'type' && n[0] === 'e') x += Math.sin(t * 14 + (n.endsWith('L') ? 0 : 2)) * 0.12;
      this._q.setFromEuler(this._e.set(x, y, z));
      this._cur[n].slerp(this._q, k);
      j.quaternion.copy(this._cur[n]).multiply(this._base[n]);
    }
    const target = parseFloat(this.getAttribute('yaw') || '0') + (this.spin || 0) + Math.sin(t * 0.6) * 0.05;
    this._yaw += (target - this._yaw) * ky;
    const pivot = this._pivot, root = this._root;
    pivot.rotation.set(0, this._yaw, 0);
    let py = Math.sin(t * 1.3) * 0.002;
    const jt = (t - this._jumpT) / 0.55; if (jt > 0 && jt < 1) py += Math.sin(jt * Math.PI) * 0.05;
    const ft = (t - this._flipT) / 0.9;
    if (ft > 0 && ft < 1) { py += Math.sin(ft * Math.PI) * 0.09; root.position.y = -0.2; pivot.position.y = 0.2 + py; pivot.rotation.x = -ft * Math.PI * 2; }
    else { root.position.y = 0; pivot.position.y = py; }

    const { renderer, canvas, off } = engine, W = this._W, H = this._H;
    if (canvas.width !== W || canvas.height !== H) renderer.setSize(W, H, false);
    renderer.toneMappingExposure = this._dark ? 0.95 : 0.9;
    renderer.render(this._scene, this._camera);
    const cv = this._cv;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    if (off) this._ctx.transferFromImageBitmap(canvas.transferToImageBitmap());
    else { this._ctx.clearRect(0, 0, W, H); this._ctx.drawImage(canvas, 0, 0); }
    if (!this.classList.contains('iu-live')) {
      this.classList.add('iu-live');
      if (!this._readyFired) { this._readyFired = true; this.dispatchEvent(new CustomEvent('ready', { bubbles: true })); }
    }
    return true;
  }
}

/**
 * Register <iu-mascot>.
 * @param {{ glb: string, renders?: string }} opts glb = URL of assets/3d/unit-v8-<hash>.glb; renders = base URL of
 *   the stills (…/d-wave.avif, …/d-wave-360.webp …), default '/assets/img/unit/'.
 */
export function defineMascot({ glb, renders = '/assets/img/unit/' } = {}) {
  if (customElements.get('iu-mascot')) return;
  cfg = { glb, renders: renders.endsWith('/') ? renders : renders + '/' };
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  customElements.define('iu-mascot', IUMascot);
}
