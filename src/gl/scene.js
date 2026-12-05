import * as THREE from 'three';
import { TIERS, pickTier } from './quality.js';
import { createBackground } from './background.js';
import { createSparks } from './sparks.js';
import { createGuide } from './guide.js';

// ─────────────────────────────────────────────────────────────────────────────
//  ONE canvas, ONE renderer, ONE loop — and it stays alive while you move between the separate pages
//  (the router swaps <main>; this scene never reloads).
//
//  What is in it, on purpose: a soft grey smoke backdrop, a little dust, and Tantu. Nothing else is 3D —
//  every other page element is plain HTML/CSS, so scrolling stays on the browser's own smooth path.
//
//  Built for phones:
//   • the smoke is drawn into a tiny offscreen target, and only every 3rd frame (it drifts very slowly)
//   • when nothing is moving (Tantu just breathing, nobody scrolling or touching) it renders at ~30 fps instead of 60
//   • multisampling is off at retina densities (the pixel density already hides jaggies) — a big saving on mobile GPUs
//   • a frame-rate governor steps quality down quickly if frames get slow, and remembers the level for the session
// ─────────────────────────────────────────────────────────────────────────────

THREE.ColorManagement.enabled = false;   // plain sRGB maths

const FOV = 30;                          // narrow lens: Tantu never gets stretched near the screen edges
const HALF0 = 4.66;                      // world half-height of the view (kept constant so sizes stay stable)
const CAM_Z = HALF0 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const GUIDE_FIT = { h: 2.78, w: 2.4, cy: 0.1 };   // Tantu + his ring fit a stage 2.78 units tall × 2.4 wide, centred 0.1 below his origin
const IDLE_STEP = 1 / 30;                          // render interval while nothing is moving
const LEVEL_KEY = 'tt-q';

// Debug flags (handy on a real phone):  ?tier=low|mid|high   ?nogov
const params = new URLSearchParams(location.search);
const chooseTier = () => (TIERS[params.get('tier')] ? params.get('tier') : pickTier());

export function createScene({ canvas, probe, lite = false, reduced = false }) {
  let renderer;
  const dprNow = window.devicePixelRatio || 1;
  try {
    const tn = chooseTier();
    renderer = new THREE.WebGLRenderer({
      canvas, antialias: dprNow < 2 && tn !== 'low', alpha: false, stencil: false, depth: true, powerPreference: 'high-performance'
    });
  } catch (err) {
    console.warn('[tantrotsav] WebGL unavailable — using the plain backdrop.', err);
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
  renderer.setClearColor(0x0a0a0a, 1);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  camera.position.z = CAM_Z;

  // Shared state read by every layer
  const S = {
    renderer, camera, tierName, tier, lite,
    W: innerWidth, H: innerHeight, k: 0.01, half: { x: 1, y: 1 },
    time: 0, dt: 0.016, motion: reduced ? 0 : 1,
    scrollY: 0, vel: 0, progress: 0, docMax: 1,
    pointer: { x: 0, y: 0, px: innerWidth / 2, py: innerHeight / 2, s: 0 },
    tilt: { x: 0, y: 0, tx: 0, ty: 0 },
    pulse: 0,
    q: { dpr: tier.dpr, sparkFrac: 1, fx: true, oct: tier.octaves, bg: 1 },
    guideScreen: { x: -999, y: -999, r: 0, ringY: 0 }
  };

  /* ───── layers ───── */
  const bg = createBackground(S);
  scene.add(bg.mesh);                                   // full-screen quad showing the low-res smoke
  const sparks = createSparks(S);
  scene.add(sparks.group);

  /* ───── the guide: one persistent character that glides between per-page stages ───── */
  const guide = createGuide(S);
  scene.add(guide.group);
  guide.on.burst = (strong) => sparks.burst(guide.group.position.x, guide.group.position.y + guide.group.scale.x * 0.4, strong !== false);

  let dirty = true;
  let stage = null, tgt = null;
  const G = { x: 0, y: 0, u: 1, ox: 0, oy: 0, ou: 0, t: 1, hop: 0, shown: false };
  const gprev = { x: 0, y: 0 };

  function readStage() {
    tgt = null;
    if (!stage || !stage.isConnected) return;
    const r = stage.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) return;
    tgt = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, u: Math.min(r.height / GUIDE_FIT.h, r.width / GUIDE_FIT.w) };
  }

  // Called after a page swap: find the new stage; Tantu glides there from wherever he was.
  function rebind(opts = {}) {
    const prev = G.shown ? { cx: G.x, cy: G.y, u: G.u } : null;
    stage = document.querySelector('[data-guide]');
    readStage();
    if (prev && tgt) {
      G.ox = prev.cx - tgt.cx; G.oy = prev.cy - tgt.cy; G.ou = prev.u - tgt.u;
      G.t = 0;
      G.hop = Math.min(tgt.u * 0.7, Math.hypot(G.ox, G.oy) * 0.25);
      if (!S.motion || opts.instant) { G.ox = G.oy = G.ou = 0; G.t = 1; }
    }
    measureDoc();
    dirty = true;
  }

  /* ───── sizing ───── */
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
    S.half.y = HALF0; S.half.x = HALF0 * camera.aspect;
    S.k = (2 * HALF0) / H;           // world units per CSS pixel on the z=0 plane
    bg.resize();
    bgDue = true;
    measureDoc();
    dirty = true;
  }
  function measureDoc() { S.docMax = Math.max(1, document.documentElement.scrollHeight - innerHeight); }
  let bgDue = true;
  addEventListener('resize', () => resize(false), { passive: true });
  addEventListener('orientationchange', () => setTimeout(() => resize(true), 250), { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(measureDoc).observe(document.body);
  addEventListener('scroll', () => { dirty = true; busyUntil = performance.now() + 450; }, { passive: true });
  let busyUntil = 0;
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
    dirty = true; busyUntil = performance.now() + 600;
  }, { passive: true });
  addEventListener('pointerdown', (e) => {
    S.pointer.px = e.clientX; S.pointer.py = e.clientY;
    const w = toWorld(e.clientX, e.clientY);
    S.pointer.x = w.x; S.pointer.y = w.y; S.pointer.s = 1;
    tapStart = { x: e.clientX, y: e.clientY, t: performance.now(), ui: !!e.target.closest?.('a,button,input,textarea,dialog') };
    busyUntil = performance.now() + 600;
  }, { passive: true });
  addEventListener('pointerup', (e) => {
    if (!tapStart) return;
    const moved = Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y);
    if (moved < 10 && performance.now() - tapStart.t < 450) {
      const g = S.guideScreen;
      if (g.r && Math.hypot(e.clientX - g.x, e.clientY - g.y) < g.r) {      // tapped Tantu → he reacts
        guide.poke();
        window.dispatchEvent(new CustomEvent('guide:poke'));
      } else if (S.motion && S.q.fx && !tapStart.ui) {
        const w = toWorld(e.clientX, e.clientY);
        sparks.burst(w.x, w.y);
        S.pulse = 1;
      }
      busyUntil = performance.now() + 1200;
    }
    tapStart = null;
  }, { passive: true });
  addEventListener('pointercancel', () => { tapStart = null; }, { passive: true });

  /* ───── input: gyroscope (tilt parallax). Only where no permission prompt is needed (Android / desktop). ───── */
  const gyro = { on: false, base: null };
  function onOrient(e) {
    if (e.gamma == null || e.beta == null || !S.motion) return;
    gyro.on = true;
    if (gyro.base === null) gyro.base = e.beta;
    gyro.base += (e.beta - gyro.base) * 0.002;                 // slowly re-centre to however the phone is held
    S.tilt.tx = clamp(e.gamma / 28, -1, 1);
    S.tilt.ty = clamp((e.beta - gyro.base) / 28, -1, 1);
    dirty = true;
  }
  const needsTiltPermission =
    typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function';
  if (!needsTiltPermission && matchMedia('(pointer: coarse)').matches && !reduced) addEventListener('deviceorientation', onOrient, { passive: true });

  /* ───── guide placement ─────
     Target = his stage on this page (re-measured every frame, so he stays with the page while it scrolls).
     When a page is swapped in, the difference between where he WAS and where he should be becomes an offset that
     eases to zero — he walks over to his new spot with a little hop instead of popping in. */
  function placeGuide(dt) {
    const g = guide.group;
    if (!tgt) { g.visible = false; G.shown = false; return; }
    const e = 1 - Math.exp(-dt * (S.motion ? 4.6 : 40));
    G.ox -= G.ox * e; G.oy -= G.oy * e; G.ou -= G.ou * e;
    G.t = Math.min(1, G.t + dt / 0.85);
    const hop = S.motion ? Math.sin(Math.PI * G.t) * G.hop : 0;
    const u = Math.max(8, tgt.u + G.ou);
    const cx = tgt.cx + G.ox, cy = tgt.cy + G.oy - hop;
    G.x = cx; G.y = cy; G.u = u; G.shown = true;

    const originY = cy - GUIDE_FIT.cy * u;
    const gx = (cx - S.W / 2) * S.k, gy = -(originY - S.H / 2) * S.k;
    g.position.set(gx, gy, 0);
    g.scale.setScalar(u * S.k);
    const onScreen = cy + u * 1.8 > -40 && cy - u * 1.8 < innerHeight + 40;
    g.visible = onScreen;
    S.guideScreen.x = cx; S.guideScreen.y = cy; S.guideScreen.r = u * 1.15;
    S.guideScreen.ringY = originY + u * 1.0;
    const vx = (gx - gprev.x) / Math.max(dt, 0.001), vy = (gy - gprev.y) / Math.max(dt, 0.001);
    gprev.x = gx; gprev.y = gy;
    if (onScreen) guide.update(dt, { gx, gy, vx: clamp(vx / (u * S.k * 2.4), -6, 6), vy });
  }

  /* ───── adaptive quality governor ─────
     Looks at 1-second windows of FULL-RATE frames only (idle 30 fps frames are intentional, not slowness).
     Two slow windows in a row → one step down. The level is remembered for the session, so the next page load starts there. */
  const gov = { acc: 0, n: 0, slow: 0, warm: 90, refresh: 1 / 30, level: 0 };
  let bgEvery = 3;
  function applyLevel(n) {
    const q = S.q;
    gov.level = n;
    q.sparkFrac = n >= 1 ? 0.5 : 1;
    q.oct = n >= 2 ? 2 : tier.octaves;
    q.bg = n >= 2 ? 0.75 : 1;
    q.fx = n < 3;
    q.dpr = n >= 4 ? Math.min(tier.dpr, 1.5) : tier.dpr;
    bgEvery = n >= 5 ? 10 : 3;
    if (n >= 5) q.sparkFrac = 0.3;
    applyDpr(); bg.resize(); bgDue = true; dirty = true;
  }
  const degrade = () => {
    if (gov.level >= 5) return;
    applyLevel(gov.level + 1);
    try { sessionStorage.setItem(LEVEL_KEY, String(gov.level)); } catch { /* private mode */ }
  };
  function govern(raw) {
    if (params.has('nogov')) return;
    if (gov.warm > 0) { gov.warm--; return; }     // ignore shader-compile hitches
    if (raw > 0.006) gov.refresh = Math.min(gov.refresh, raw);       // learn the display's refresh interval (60 / 90 / 120 Hz)
    gov.acc += raw; gov.n++;
    if (gov.acc < 1) return;
    const avg = gov.acc / gov.n;
    gov.acc = 0; gov.n = 0;
    const limit = Math.min(1 / 42, gov.refresh * 1.3);                // clearly short of the display's rate
    gov.slow = avg > limit ? gov.slow + 1 : 0;
    if (gov.slow >= 2) { gov.slow = 0; degrade(); }
  }

  function setLite(on) {
    S.lite = on;
    if (on) { S.q.dpr = 1.5; S.q.sparkFrac = 0.4; S.q.fx = false; S.q.oct = 2; S.q.bg = 0.8; applyDpr(); bg.resize(); bgDue = true; dirty = true; }
    else applyLevel(0);
  }
  if (lite) setLite(true);
  else {
    let saved = 0;
    try { saved = Number(sessionStorage.getItem(LEVEL_KEY)) || 0; } catch { /* private mode */ }
    if (saved > 0) applyLevel(clamp(saved, 0, 5));
  }

  /* ───── page mood (which page are we on → the backdrop's tone eases toward it) ───── */
  let pageIdx = 0, pageEase = 0;
  const setPage = (i) => { pageIdx = i; dirty = true; };

  /* ───── main loop ───── */
  let lastT = 0, lastY = window.scrollY, tick = 0;
  function frame(now) {
    const t = now / 1000;
    const calm = now > busyUntil && !guide.active() && G.t >= 1 && Math.abs(S.vel) < 0.02 && S.pointer.s < 0.02;
    if (calm && lastT && t - lastT < IDLE_STEP - 0.004) return;           // relaxed 30 fps while nothing moves
    const raw = lastT ? t - lastT : 0.016;
    lastT = t;
    if (reduced && !dirty) return;                                        // reduced-motion: render only on demand
    const dt = Math.min(0.05, raw);
    S.dt = dt;
    if (S.motion) S.time += dt;

    // scroll
    const y = window.scrollY;
    const v = (y - lastY) / Math.max(dt, 0.001);
    lastY = y;
    S.scrollY = y;
    S.vel += ((S.motion ? clamp(v / 2600, -1, 1) : 0) - S.vel) * (1 - Math.exp(-dt * 7));
    pageEase += (pageIdx - pageEase) * (1 - Math.exp(-dt * (S.motion ? 2.4 : 40)));
    S.progress = clamp(pageEase / 4, 0, 1);

    // easing of input-driven values
    const e = 1 - Math.exp(-dt * 5);
    S.tilt.x += (S.tilt.tx - S.tilt.x) * e;
    S.tilt.y += (S.tilt.ty - S.tilt.y) * e;
    S.pointer.s = Math.max(0, S.pointer.s - dt * 0.6);
    S.pulse *= Math.exp(-dt * 3.2);

    readStage();
    bg.update();
    sparks.update();
    placeGuide(dt);

    if (bgDue || ++tick % bgEvery === 0) { bg.render(renderer); bgDue = false; }   // the smoke drifts slowly: no need to redraw it every frame
    renderer.render(scene, camera);
    dirty = false;
    if (!reduced && !calm) govern(raw);
  }

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); }, false);

  // compile everything up-front so the first scroll doesn't hitch
  rebind({ instant: true });
  guide.group.visible = true;
  try { renderer.compile(scene, camera); } catch { /* non-fatal */ }
  guide.group.visible = false;                      // shown by guide.enter() during the intro
  renderer.setAnimationLoop(frame);

  const ready = new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));

  // Debug/test helper: advance the animation by n frames of `ms` each (lets a hidden/throttled tab be stepped by hand).
  const step = (n = 1, ms = 16.7) => { for (let i = 0; i < n; i++) frame(lastT * 1000 + ms); };

  return {
    ready, setLite, setPage, rebind, guide, S, step,
    get level() { return gov.level; },
    invalidate: () => { dirty = true; busyUntil = performance.now() + 500; },
    // a soft burst of dust from the middle of the screen (page-change moment)
    whoosh() { if (S.motion && S.q.fx) { sparks.burst(0, 0, true); S.pulse = 1; } dirty = true; busyUntil = performance.now() + 900; },
    enableTilt: async () => {
      try {
        if (needsTiltPermission) { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') return false; }
        addEventListener('deviceorientation', onOrient, { passive: true });
        return true;
      } catch { return false; }
    }
  };
}
