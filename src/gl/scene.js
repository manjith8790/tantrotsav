import * as THREE from 'three';
import { TIERS, pickTier } from './quality.js';
import { createBackground } from './background.js';
import { createSparks } from './sparks.js';
import { createGuide } from './guide.js';
import { createShape } from './shapes.js';
import { createGallery } from './gallery.js';
import { createHorizon } from './horizon.js';

// ─────────────────────────────────────────────────────────────────────────────
//  ONE canvas, ONE renderer, ONE loop for the whole page (the single biggest
//  mobile-performance decision: no per-section WebGL contexts).
//
//  3D "set pieces" are anchored to DOM elements marked  data-gl="…". Each frame
//  the anchor's rect is read and its group is placed/scaled over that element,
//  so the 3D follows native scrolling and any responsive layout for free.
//  Off-screen anchors are hidden and skipped entirely.
// ─────────────────────────────────────────────────────────────────────────────

THREE.ColorManagement.enabled = false;   // plain sRGB maths: exact brand colours, cheaper shaders

const CAM_Z = 10;
const FOV = 50;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const FACTORIES = { shape: createShape, gallery: createGallery, horizon: createHorizon };

// Debug flags (handy for testing on a real phone):  ?tier=low|mid|high   ?nogov
const params = new URLSearchParams(location.search);
const chooseTier = () => (TIERS[params.get('tier')] ? params.get('tier') : pickTier());

export function createScene({ canvas, probe, lite = false, reduced = false }) {
  let renderer;
  try {
    const tn = chooseTier();
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: tn !== 'low', alpha: false, stencil: false, powerPreference: 'high-performance'
    });
  } catch (err) {
    console.warn('[tantrotsav] WebGL unavailable — falling back to CSS background.', err);
    return null;
  }
  if (!renderer.getContext()) return null;

  // A software rasteriser (SwiftShader / llvmpipe / "Basic Render Driver") has no real GPU — start at the lowest tier.
  let software = false;
  try {
    const gl0 = renderer.getContext(), dbg = gl0.getExtension('WEBGL_debug_renderer_info');
    software = !!dbg && /swiftshader|llvmpipe|software|basic render/i.test(String(gl0.getParameter(dbg.UNMASKED_RENDERER_WEBGL)));
  } catch { /* extension blocked — assume a real GPU */ }
  const tierName = software && !TIERS[params.get('tier')] ? 'low' : chooseTier();
  const tier = TIERS[tierName];
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0x07050f, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.z = CAM_Z;

  // Shared state read by every piece
  const S = {
    renderer, camera, tierName, tier, lite,
    W: innerWidth, H: innerHeight, k: 0.01, half: { x: 1, y: 1 },
    time: 0, dt: 0.016, motion: reduced ? 0 : 1,
    scrollY: 0, vel: 0, progress: 0, docMax: 1,
    pointer: { x: 0, y: 0, px: innerWidth / 2, py: innerHeight / 2, s: 0 },
    tilt: { x: 0, y: 0, tx: 0, ty: 0 },
    pulse: 0,
    q: { dpr: tier.dpr, sparkFrac: 1, fx: true, oct: tier.octaves }
  };

  /* ───── layers ───── */
  const bg = createBackground(S);
  scene.add(bg.mesh);                                   // a full-screen quad that shows the low-res aurora
  const sparks = createSparks(S);
  scene.add(sparks.group);

  /* ───── the guide: one persistent character that glides between per-page stages ───── */
  const pages = [...document.querySelectorAll('.page')];
  const stageOf = pages.map((p) => p.querySelector('[data-guide]'));
  const guide = createGuide(S);
  scene.add(guide.group);
  S.pageF = 0;
  S.guideScreen = { x: -999, y: -999, r: 0 };
  guide.on.burst = (strong) => sparks.burst(guide.group.position.x, guide.group.position.y + guide.group.scale.x * 0.4, strong !== false);

  /* ───── DOM-anchored pieces ───── */
  const anchors = [];
  const pieces = {};
  document.querySelectorAll('[data-gl]').forEach((el) => {
    const make = FACTORIES[el.dataset.gl];
    if (!make) return;
    let piece;
    try { piece = make(S, el); } catch (err) { console.error('[tantrotsav] piece failed:', el.dataset.gl, err); return; }
    piece.group.visible = false;
    scene.add(piece.group);
    const a = {
      el, piece, group: piece.group, w: 0, h: 0, nx: 0, ny: 0, progress: 0, vis: false,
      page: pages.indexOf(el.closest('.page')),
      drag: { x: 0, y: 0, dxFrame: 0, down: false }
    };
    if (el.hasAttribute('data-drag')) bindDrag(a);
    anchors.push(a);
    pieces[el.dataset.gl] = pieces[el.dataset.gl] || piece;
  });

  function bindDrag(a) {
    const el = a.el, d = a.drag;
    let id = -1, lx = 0, ly = 0;
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      id = e.pointerId; lx = e.clientX; ly = e.clientY; d.down = true;
      try { el.setPointerCapture(id); } catch { /* ignore */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (!d.down || e.pointerId !== id) return;
      const dx = e.clientX - lx, dy = e.clientY - ly;
      lx = e.clientX; ly = e.clientY;
      d.dxFrame += dx; d.x += dx; d.y += dy;
      dirty = true;
    });
    const up = (e) => { if (e.pointerId === id) { d.down = false; id = -1; } };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }

  /* ───── sizing ───── */
  let dirty = true;
  function applyDpr() {
    renderer.setPixelRatio(Math.min(S.q.dpr, window.devicePixelRatio || 1));
    renderer.setSize(S.W, S.H, false);
  }
  function resize(force) {
    const W = innerWidth;
    // 100lvh probe = height with browser chrome collapsed. Using it means the canvas
    // does NOT resize every time the mobile URL bar slides in/out (a classic jank source).
    const H = probe.offsetHeight || innerHeight;
    if (!force && W === S.W && Math.abs(H - S.H) < 2) return;
    S.W = W; S.H = H;
    applyDpr();
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    const halfH = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * CAM_Z;
    S.half.y = halfH; S.half.x = halfH * camera.aspect;
    S.k = (2 * halfH) / H;           // world units per CSS pixel on the z=0 plane
    bg.resize();
    measureDoc();
    dirty = true;
  }
  let pageH = innerHeight;
  function measureDoc() {
    S.docMax = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    pageH = pages[0]?.offsetHeight || innerHeight;      // cached: never read layout per frame just for this
  }
  addEventListener('resize', () => resize(false), { passive: true });
  addEventListener('orientationchange', () => setTimeout(() => resize(true), 250), { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(measureDoc).observe(document.body);
  addEventListener('scroll', () => { dirty = true; }, { passive: true });
  resize(true);

  /* ───── input: pointer / touch ───── */
  const toWorld = (px, py) => ({ x: (px - S.W / 2) * S.k, y: -(py - S.H / 2) * S.k });
  let tapStart = null;
  addEventListener('pointermove', (e) => {
    S.pointer.px = e.clientX; S.pointer.py = e.clientY;
    const w = toWorld(e.clientX, e.clientY);
    S.pointer.x = w.x; S.pointer.y = w.y; S.pointer.s = 1;
    if (e.pointerType === 'mouse' && !gyro.on && S.motion) {
      S.tilt.tx = (e.clientX / S.W) * 2 - 1;
      S.tilt.ty = (e.clientY / innerHeight) * 2 - 1;
    }
    dirty = true;
  }, { passive: true });
  addEventListener('pointerdown', (e) => {
    S.pointer.px = e.clientX; S.pointer.py = e.clientY;
    const w = toWorld(e.clientX, e.clientY);
    S.pointer.x = w.x; S.pointer.y = w.y; S.pointer.s = 1;
    tapStart = { x: e.clientX, y: e.clientY, t: performance.now() };
  }, { passive: true });
  addEventListener('pointerup', (e) => {
    if (!tapStart) return;
    const moved = Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y);
    if (moved < 10 && performance.now() - tapStart.t < 450) {
      const g = S.guideScreen;
      if (g.r && Math.hypot(e.clientX - g.x, e.clientY - g.y) < g.r) {      // tapped the guide → he reacts
        guide.poke();
        window.dispatchEvent(new CustomEvent('guide:poke'));
      } else if (S.motion) {
        const w = toWorld(e.clientX, e.clientY);
        sparks.burst(w.x, w.y);
        S.pulse = 1;
      }
    }
    tapStart = null;
  }, { passive: true });
  addEventListener('pointercancel', () => { tapStart = null; }, { passive: true });

  /* ───── input: gyroscope (tilt parallax) ───── */
  const gyro = { on: false, base: null, listening: false };
  function onOrient(e) {
    if (e.gamma == null || e.beta == null || !S.motion) return;
    gyro.on = true;
    if (gyro.base === null) gyro.base = e.beta;
    gyro.base += (e.beta - gyro.base) * 0.002;                 // slowly re-centre to however the phone is held
    S.tilt.tx = clamp(e.gamma / 28, -1, 1);
    S.tilt.ty = clamp((e.beta - gyro.base) / 28, -1, 1);
    dirty = true;
  }
  function listenGyro() {
    if (gyro.listening) return;
    gyro.listening = true;
    addEventListener('deviceorientation', onOrient, { passive: true });
  }
  const needsTiltPermission =
    typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
  if (!needsTiltPermission && matchMedia('(pointer: coarse)').matches && !reduced) listenGyro();

  async function enableTilt() {
    try {
      if (needsTiltPermission) {
        const r = await DeviceOrientationEvent.requestPermission();
        if (r !== 'granted') return false;
      }
      listenGyro();
      return true;
    } catch { return false; }
  }

  /* ───── anchors → 3D transforms ───── */
  function syncAnchors() {
    const vh = innerHeight, m = 90;
    // Only pieces on the current page and its neighbours are measured; the rest are skipped outright.
    for (const a of anchors) a.near = a.page < 0 || Math.abs(S.pageF - a.page) < 1.12;
    // read phase (all layout reads together)
    for (const a of anchors) if (a.near) a.rect = a.el.getBoundingClientRect();
    // write phase
    for (const a of anchors) {
      if (!a.near) { a.vis = false; a.group.visible = false; continue; }
      const r = a.rect;
      const vis = r.width > 0 && r.height > 0 && r.bottom > -m && r.top < vh + m && r.right > -m && r.left < S.W + m;
      a.vis = vis;
      a.group.visible = vis;
      if (!vis) continue;
      a.w = r.width; a.h = r.height;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      a.nx = (cx - S.W / 2) / (S.W / 2);
      a.ny = (cy - vh / 2) / (vh / 2);
      a.group.position.set((cx - S.W / 2) * S.k, -(cy - S.H / 2) * S.k, 0);
      const base = a.piece.fit === 'height' ? r.height / 2 : a.piece.fit === 'width' ? r.width / 2 : Math.min(r.width, r.height) / 2;
      a.group.scale.setScalar(base * S.k);
      a.progress = clamp((vh - r.top) / (vh + r.height), 0, 1);
    }
  }

  /* ───── guide placement ─────
     Every page owns a [data-guide] stage. We measure each stage as if its page were exactly in view,
     then slide the guide between stage A and stage B as the scroll position moves from page A to B,
     adding a little hop on the way. Result: he travels with you instead of popping in and out. */
  const rest = (i) => {
    const st = stageOf[i]; if (!st) return null;
    const r = st.getBoundingClientRect(), pr = pages[i].getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top - pr.top + r.height / 2, h: r.height };
  };
  let pgA = null, pgB = null, pgFrac = 0;
  function readGuide() {
    if (!pages.length) return;
    const i0 = Math.floor(S.pageF + 1e-4), i1 = Math.min(i0 + 1, pages.length - 1);
    pgFrac = S.pageF - i0;
    pgA = rest(i0); pgB = pgFrac > 0.002 && i1 !== i0 ? rest(i1) : pgA;
  }
  const gprev = { x: 0, y: 0 };
  function placeGuide(dt) {
    if (!pgA) return;
    const s = pgFrac * pgFrac * (3 - 2 * pgFrac);
    const cx = pgA.cx + (pgB.cx - pgA.cx) * s, cy = pgA.cy + (pgB.cy - pgA.cy) * s, h = pgA.h + (pgB.h - pgA.h) * s;
    const hop = S.motion ? Math.sin(Math.PI * s) * h * 0.4 : 0;
    const g = guide.group;
    // He fills ~80% of his stage and sits a little high, leaving room for the glowing ring under his feet
    const fy = cy - h * 0.105 - hop;
    const gx = (cx - S.W / 2) * S.k, gy = -(fy - S.H / 2) * S.k;
    g.position.set(gx, gy, 0);
    // never wider than the screen: the glowing ring under his feet is ~2.3× his scale across
    g.scale.setScalar(Math.min((h / 2) * 0.86, Math.min(S.W, 430) * 0.41) * S.k);
    S.guideScreen.x = cx; S.guideScreen.y = fy; S.guideScreen.r = h * 0.4;
    const vx = (gx - gprev.x) / Math.max(dt, 0.001), vy = (gy - gprev.y) / Math.max(dt, 0.001);
    gprev.x = gx; gprev.y = gy;
    guide.update(dt, { gx, gy, vx: clamp(vx / (h * S.k), -6, 6), vy });
  }

  /* ───── adaptive quality governor ───── */
  const gov = { acc: 0, n: 0, slow: 0, warm: 100, refresh: 1 / 30 };
  function degrade() {
    const q = S.q;
    if (q.dpr > 1.001) { q.dpr = Math.max(1, q.dpr - 0.25); applyDpr(); }
    else if (q.sparkFrac > 0.5) q.sparkFrac = 0.5;
    else if (q.fx) { q.fx = false; q.oct = 2; }
    else if (q.dpr > 0.76) { q.dpr = 0.75; applyDpr(); }
  }
  function govern(raw) {
    if (params.has('nogov')) return;
    if (gov.warm > 0) { gov.warm--; return; }     // ignore shader-compile hitches
    // Learn the display's refresh interval (60 Hz ≈ 16.7 ms, 120 Hz ≈ 8.3 ms, 30 Hz battery-saver ≈ 33 ms)
    // so a phone that is merely capped at 30 Hz isn't punished as if it were struggling.
    if (raw > 0.006) gov.refresh = Math.min(gov.refresh, raw);
    gov.acc += raw; gov.n++;
    if (gov.acc < 2) return;
    const avg = gov.acc / gov.n;
    gov.acc = 0; gov.n = 0;
    const limit = Math.max(1 / 38, gov.refresh * 1.6);   // "too slow" = clearly worse than the display can do
    gov.slow = avg > limit ? gov.slow + 1 : 0;           // two bad windows in a row
    if (gov.slow >= 2) { gov.slow = 0; degrade(); }
  }

  function setLite(on) {
    S.lite = on;
    if (on) {
      S.q.dpr = 1; S.q.sparkFrac = 0.45; S.q.fx = false; S.q.oct = 2;
    } else {
      S.q.dpr = tier.dpr; S.q.sparkFrac = 1; S.q.fx = true; S.q.oct = tier.octaves;
      gov.warm = 100; gov.slow = 0;
    }
    applyDpr();
    dirty = true;
  }
  if (lite) setLite(true);

  /* ───── main loop ───── */
  let lastT = 0, lastY = window.scrollY;
  function frame(now) {
    const t = now / 1000;
    const raw = lastT ? t - lastT : 0.016;
    lastT = t;
    if (reduced && !dirty) return;                 // reduced-motion: render only on demand
    const dt = Math.min(0.05, raw);
    S.dt = dt;
    if (S.motion) S.time += dt;

    // scroll
    const y = window.scrollY;
    const v = (y - lastY) / Math.max(dt, 0.001);
    lastY = y;
    S.scrollY = y;
    S.vel += ((S.motion ? clamp(v / 2600, -1, 1) : 0) - S.vel) * (1 - Math.exp(-dt * 7));
    S.progress = clamp(y / S.docMax, 0, 1);
    S.pageF = pages.length ? clamp(y / pageH, 0, pages.length - 1) : 0;

    // easing of input-driven values
    const e = 1 - Math.exp(-dt * 5);
    S.tilt.x += (S.tilt.tx - S.tilt.x) * e;
    S.tilt.y += (S.tilt.ty - S.tilt.y) * e;
    S.pointer.s = Math.max(0, S.pointer.s - dt * 0.6);
    S.pulse *= Math.exp(-dt * 3.2);

    syncAnchors();
    readGuide();
    bg.update();
    sparks.update();
    for (const a of anchors) if (a.vis) a.piece.update(S, a);
    placeGuide(dt);

    bg.render(renderer);                              // ~40k pixels instead of ~3M — the aurora is soft, so nobody can tell
    renderer.render(scene, camera);
    dirty = false;
    if (!reduced) govern(raw);
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }, false);

  // compile everything up-front so the first scroll doesn't hitch
  S.pageF = pages.length ? clamp(window.scrollY / pageH, 0, pages.length - 1) : 0;
  syncAnchors();
  readGuide(); guide.group.visible = true;
  for (const a of anchors) a.group.visible = true;
  try { renderer.compile(scene, camera); } catch { /* non-fatal */ }
  guide.group.visible = false;                      // shown by guide.enter() during the intro
  renderer.setAnimationLoop(frame);

  const ready = new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));

  // Debug/test helper: advance the animation by n frames of `ms` each (lets a hidden/throttled tab be stepped by hand).
  const step = (n = 1, ms = 16.7) => { for (let i = 0; i < n; i++) frame(lastT * 1000 + ms); };

  return { ready, setLite, enableTilt, needsTiltPermission, pieces, guide, S, step, invalidate: () => { dirty = true; } };
}
