import { CONFIG } from './config.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Tantrotsav 5.0 — every page is its own URL (index / about / events / gallery / contact .html), and every link
//  works without JavaScript. With JavaScript this file upgrades the site:
//    • a tiny router swaps <main> in place, so the ONE WebGL canvas (backdrop, dust, Tantu, 3D pieces) never reloads
//      and Tantu glides from page to page;
//    • each page gets its own entrance (letters rise, bubble speaks, cards lean in 3D).
//  three.js (~130 KB gzipped) loads in its own chunk after the first paint, so text is on screen immediately.
// ─────────────────────────────────────────────────────────────────────────────

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const saveData = navigator.connection?.saveData === true || /(^|-)2g$/.test(navigator.connection?.effectiveType || '');
// Haptic tick on Android — only after a real user tap (browsers block it otherwise); no-op on iOS.
const buzz = (ms) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); };

const PAGES = ['home', 'about', 'events', 'gallery', 'contact'];
const LABELS = { home: 'Home', about: 'About', events: 'Events', gallery: 'Gallery', contact: 'Contact' };
const FILES = { home: 'index.html', about: 'about.html', events: 'events.html', gallery: 'gallery.html', contact: 'contact.html' };

let scene = null, guide = null;
let main = $('#main');
let pageCtl = new AbortController();          // everything a page wires up is removed when the next page arrives
let moodTimer = 0;

/* ───────── 3D scene (loaded after first paint, in its own chunk) ───────── */
async function loadScene() {
  if (saveData || new URLSearchParams(location.search).has('nogl')) { root.classList.add('no-gl'); return; }       // data-saver / 2G: skip three.js entirely, show the still mascot
  try {
    const { createScene } = await import('./gl/scene.js');
    scene = createScene({ canvas: $('#gl'), probe: $('#vh-probe'), lite: reduced, reduced });
    if (!scene) { root.classList.add('no-gl'); return; }
    guide = scene.guide;
    window.__tantro = { scene };
  } catch (err) {
    console.error('[tantrotsav] 3D unavailable — showing the still mascot.', err);
    root.classList.add('no-gl');
  }
}
const poke = () => scene?.invalidate();

/* ───────── register / notify buttons ───────── */
function wireRegister(scope) {
  const subject = encodeURIComponent('Tantrotsav 5.0 — notify me');
  for (const a of $$('[data-register]', scope)) {
    if (CONFIG.REGISTER_URL) { a.href = CONFIG.REGISTER_URL; a.target = '_blank'; a.rel = 'noopener'; }
    else if (a.hasAttribute('data-mail')) {
      a.href = `mailto:${CONFIG.CONTACT_EMAIL}?subject=${subject}`;
      const l = $('.lbl', a); if (l) l.textContent = 'Notify me by email';
    }
  }
}

/* ───────── speech bubbles: words appear one by one while Tantu's mouth moves ───────── */
const WORD_MS = 95;
const bubbleTimers = new WeakMap();
function fillBubble(el, text) {
  el.textContent = '';
  const words = text.split(/\s+/).filter(Boolean);
  words.forEach((w, i) => {
    const s = document.createElement('span');
    s.className = 'w'; s.textContent = w;
    el.appendChild(s);
    if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
  });
}
function say(bubble, text) {
  if (!bubble) return;
  (bubbleTimers.get(bubble) || []).forEach(clearTimeout);
  if (text) fillBubble(bubble, text);
  const ws = $$('.w', bubble);
  ws.forEach((w) => w.classList.remove('on'));
  if (reduced) { ws.forEach((w) => w.classList.add('on')); return; }
  const timers = [];
  let at = 120;
  for (const w of ws) { timers.push(setTimeout(() => w.classList.add('on'), at)); at += WORD_MS + (/[.,!?—]$/.test(w.textContent) ? 140 : 0); }
  bubbleTimers.set(bubble, timers);
  guide?.speak((at - 120) / 1000 + 0.15);
  poke();
}
const showAll = (bubble) => { (bubbleTimers.get(bubble) || []).forEach(clearTimeout); $$('.w', bubble).forEach((w) => w.classList.add('on')); };

/* ───────── per-page behaviour ───────── */
function setupReveal(scope, signal) {
  const items = $$('.rv', scope);
  if (!items.length) return;
  if (!('IntersectionObserver' in window) || reduced) { items.forEach((el) => el.classList.add('is-in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  items.forEach((el) => io.observe(el));
  signal.addEventListener('abort', () => io.disconnect());
}

// Events: cards lean toward the centre like a coverflow, driven by the rail's scroll position (transforms only)
function setupRail(scope, signal) {
  const rail = $('.rail', scope);
  if (!rail || reduced) return;
  const cards = $$('.card', rail);
  let raf = 0;
  const update = () => {
    raf = 0;
    const rr = rail.getBoundingClientRect(), mid = rr.left + rr.width / 2;
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      const d = clamp(((r.left + r.width / 2) - mid) / (rr.width * 0.62), -1.3, 1.3);
      c.style.setProperty('--ry', (-d * 28).toFixed(1) + 'deg');
      c.style.setProperty('--sc', (1 - Math.min(1, Math.abs(d)) * 0.1).toFixed(3));
    }
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(update); };
  rail.addEventListener('scroll', queue, { passive: true, signal });
  addEventListener('resize', queue, { passive: true, signal });
  update();
}

// Cards that lean toward a pointer (desktop) or tilt with the scroll position (touch)
function setupTilt(scope, signal) {
  const cards = $$('.tilt', scope);
  if (!cards.length || reduced) return;
  if (matchMedia('(hover: hover)').matches) {
    for (const c of cards) {
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect();
        c.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 16).toFixed(1) + 'deg');
        c.style.setProperty('--rx', (-((e.clientY - r.top) / r.height - 0.5) * 16).toFixed(1) + 'deg');
      }, { signal });
      c.addEventListener('pointerleave', () => { c.style.setProperty('--ry', '0deg'); c.style.setProperty('--rx', '0deg'); }, { signal });
    }
    return;
  }
  let raf = 0;
  const update = () => {
    raf = 0;
    const vh = innerHeight;
    cards.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      const d = clamp(((r.top + r.height / 2) - vh / 2) / vh, -1, 1);
      c.style.setProperty('--rx', (-d * 10).toFixed(1) + 'deg');
      c.style.setProperty('--ry', ((i % 2 ? -1 : 1) * d * 5).toFixed(1) + 'deg');
    });
  };
  const queue = () => { if (!raf) raf = requestAnimationFrame(update); };
  addEventListener('scroll', queue, { passive: true, signal });
  update();
}

// Gallery: prev / next / counter around the 3D carousel
function setupGallery(scope, signal) {
  const stage = $('#gallery-stage', scope);
  if (!stage) return;
  const count = $('#gal-count', scope);
  const go = (d) => { scene?.pieces.gallery?.go(d); buzz(6); };
  stage.addEventListener('gallery:index', (e) => {
    const { index, count: n } = e.detail;
    count.innerHTML = `${String(index + 1).padStart(2, '0')} <span>/ ${String(n).padStart(2, '0')}</span>`;
  }, { signal });
  $('#gal-prev', scope).addEventListener('click', () => go(-1), { signal });
  $('#gal-next', scope).addEventListener('click', () => go(1), { signal });
  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  }, { signal });
}

/* ───────── entering a page (first load and after every swap) ───────── */
function enterPage({ first = false } = {}) {
  main = $('#main');
  pageCtl.abort(); pageCtl = new AbortController();
  const { signal } = pageCtl;
  const name = main.dataset.page, idx = Math.max(0, PAGES.indexOf(name));

  document.body.dataset.page = name;
  const label = $('#top-page'); if (label) label.textContent = LABELS[name] || '';
  const dock = $('#dock');
  dock.style.setProperty('--i', idx);
  $$('a', dock).forEach((a) => { if (a.dataset.page === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });

  $$('.bubble', main).forEach((b) => fillBubble(b, b.dataset.say || b.textContent));
  wireRegister(main);
  setupGallery(main, signal);                  // before the scene rebinds: the carousel announces its first index on creation
  setupRail(main, signal);
  setupTilt(main, signal);

  if (scene) { scene.setPage(idx); scene.rebind(); scene.pieces.gallery?.load?.(); }   // gallery photos (when listed in config) load lazily
  void main.offsetWidth;                       // flush styles so the entrance transitions actually run
  main.classList.add('is-current');
  setupReveal(main, signal);

  // Tantu's mood for this page
  if (guide) {
    clearTimeout(moodTimer);
    const mood = main.dataset.mood || 'idle';
    guide.setMood(mood);
    if (!first) {
      setTimeout(() => guide.land(), reduced ? 0 : 620);        // he lands after the glide
      if (mood === 'cheer') setTimeout(() => guide.cheer(), reduced ? 0 : 640);
    }
    if (mood !== 'idle') moodTimer = setTimeout(() => { guide.setMood('idle'); poke(); }, (mood === 'wave' ? 3800 : 3300) + (first ? 900 : 700));
    poke();
  }
}

/* ───────── router ───────── */
const pageCache = new Map();
function pageKey(u) {
  if (u.origin !== location.origin) return null;
  const f = u.pathname.replace(/\/+$/, '').split('/').pop();
  if (f === '' || f === 'index.html') return 'home';
  const m = f.replace(/\.html$/, '');
  return PAGES.includes(m) ? m : null;
}
function fetchPage(u) {
  const k = u.origin + u.pathname;
  if (!pageCache.has(k)) {
    const p = fetch(u.pathname, { credentials: 'same-origin' }).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); });
    p.catch(() => pageCache.delete(k));
    pageCache.set(k, p);
  }
  return pageCache.get(k);
}
const prefetch = (href) => { try { const u = new URL(href, location.href); if (pageKey(u)) fetchPage(u).catch(() => {}); } catch { /* ignore */ } };

let busy = false;
async function navigate(href, push = true) {
  const u = new URL(href, location.href);
  const key = pageKey(u);
  if (!key) { location.href = u.href; return; }
  if (key === main.dataset.page) { scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); return; }
  if (busy) return;
  busy = true;
  root.classList.add('is-nav');
  const old = main;
  old.classList.add('is-leaving');
  let html;
  try { [html] = await Promise.all([fetchPage(u), wait(reduced ? 0 : 230)]); }
  catch { location.href = u.href; return; }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const next = doc.querySelector('#main');
  if (!next) { location.href = u.href; return; }

  const node = document.importNode(next, true);
  node.classList.add('is-entering');
  old.replaceWith(node);
  document.title = doc.title;
  $('meta[name="description"]')?.setAttribute('content', next.dataset.desc || '');
  $('meta[property="og:title"]')?.setAttribute('content', doc.title);
  scrollTo(0, 0);
  if (push) history.pushState({ k: key }, '', u.pathname + u.search);

  enterPage();
  scene?.whoosh();
  node.setAttribute('tabindex', '-1');
  node.focus({ preventScroll: true });
  setTimeout(() => node.classList.remove('is-entering'), 800);
  root.classList.remove('is-nav');
  busy = false;

  // Tantu speaks once he has landed
  await wait(reduced ? 0 : 560);
  say($('.bubble', main));
}

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest?.('a[href]');
  if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
  const href = a.getAttribute('href');
  if (!href || href.startsWith('#') || /^(mailto|tel):/i.test(href)) return;
  const u = new URL(a.href, location.href);
  if (!pageKey(u)) return;
  e.preventDefault();
  buzz(8);
  navigate(a.href);
});
addEventListener('popstate', () => navigate(location.href, false));
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
// warm the next page the moment a finger or cursor lands on a link
for (const ev of ['pointerover', 'touchstart']) document.addEventListener(ev, (e) => { const a = e.target.closest?.('a[href]'); if (a) prefetch(a.href); }, { passive: true });

/* ───────── poke Tantu → he answers ───────── */
const POKES = ['Hehe, that tickles!', 'Boop! Hi again!', 'You found me!', 'Okay okay, I’m smiling!', 'Careful, the lamp!', 'See you at 5.0!'];
let pokeN = Math.floor(Math.random() * POKES.length), pokeRestore = 0;
addEventListener('guide:poke', () => {
  const b = $('.bubble', main);
  if (!b) return;
  buzz(12);
  pokeN = (pokeN + 1) % POKES.length;
  b.classList.remove('is-poked'); void b.offsetWidth; b.classList.add('is-poked');
  say(b, POKES[pokeN]);
  clearTimeout(pokeRestore);
  pokeRestore = setTimeout(() => { fillBubble(b, b.dataset.say); showAll(b); }, 3600);
});

/* ───────── boot → intro ─────────
   1. splash (brand mark)        2. splash fades; the page's entrance starts (letters rise, cards appear)
   3. Tantu drops in and lands   4. he waves and says hello, word by word           */
(async function boot() {
  const seen = root.classList.contains('no-boot');
  const sceneP = loadScene();
  const jobs = [wait(seen ? 60 : 650)];                                          // minimum splash time (brand moment)
  jobs.push(Promise.race([sceneP.then(() => scene && Promise.race([scene.ready, wait(3000)])), wait(5000)]));
  if (document.fonts?.ready) jobs.push(Promise.race([document.fonts.ready, wait(1800)]));
  await Promise.all(jobs);

  if (scene) root.classList.add('gl-on');
  root.classList.add('is-ready');
  try { sessionStorage.setItem('tt-seen', '1'); } catch { /* private mode */ }
  enterPage({ first: true });
  if (guide) await intro();
  else sceneP.then(() => { if (scene) lateStart(); else say($('.bubble', main)); });   // no 3D (failed / data-saver): the bubble still speaks

  // Quietly fetch the other pages so every tap after this is instant
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1200));
  idle(() => PAGES.forEach((p) => { if (p !== main.dataset.page) prefetch(FILES[p]); }));
})();

async function intro() {
  guide.setMood('idle');
  if (reduced) guide.show(); else { await wait(350); guide.enter(); }
  await wait(reduced ? 0 : 950);                                                  // let him land
  const mood = main.dataset.mood || 'idle';
  guide.setMood(mood);
  clearTimeout(moodTimer);
  if (mood !== 'idle') moodTimer = setTimeout(() => { guide.setMood('idle'); poke(); }, 4200);   // wave a little longer on the very first hello
  say($('.bubble', main));
  poke();
}
// three.js arrived after the splash had already gone (slow connection): bring the 3D in gently
function lateStart() {
  root.classList.add('gl-on');
  scene.setPage(Math.max(0, PAGES.indexOf(main.dataset.page)));
  scene.rebind({ instant: true });
  intro();
}
