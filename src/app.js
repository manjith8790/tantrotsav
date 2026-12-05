import { CONFIG } from './config.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Tantrotsav 5.0 — every page is its own URL (index / about / events / gallery / contact .html), and every link
//  works without JavaScript. With JavaScript this file upgrades the site:
//    • a tiny router swaps <main> in place, so the ONE WebGL canvas (smoke, dust, Tantu) never reloads
//      and Tantu glides from page to page;
//    • each page gets its own entrance (letters rise, the bubble speaks, sections fade up);
//    • the Gallery is a plain vertical photo feed with a swipeable full-screen viewer.
//  three.js (~150 KB gzipped) loads in its own chunk after the first paint, so text is on screen immediately.
// ─────────────────────────────────────────────────────────────────────────────

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
    const l = $('.lbl', a);
    if (CONFIG.REGISTER_URL) {
      a.href = CONFIG.REGISTER_URL; a.target = '_blank'; a.rel = 'noopener';
      if (l) l.textContent = 'Register now';
    } else if (a.hasAttribute('data-mail')) {
      a.href = `mailto:${CONFIG.CONTACT_EMAIL}?subject=${subject}`;
      if (l) l.textContent = 'Notify me by email';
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

// Desktop only: cards lean toward the pointer. Touch screens get no scroll-driven tilt (that is what made scrolling heavy).
function setupTilt(scope, signal) {
  if (reduced || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  for (const c of $$('.tilt', scope)) {
    c.addEventListener('pointermove', (e) => {
      const r = c.getBoundingClientRect();
      c.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 12).toFixed(1) + 'deg');
      c.style.setProperty('--rx', (-((e.clientY - r.top) / r.height - 0.5) * 12).toFixed(1) + 'deg');
    }, { signal });
    c.addEventListener('pointerleave', () => { c.style.setProperty('--ry', '0deg'); c.style.setProperty('--rx', '0deg'); }, { signal });
  }
}

// Gallery: tap a photo → full-screen viewer (swipe, arrow keys, buttons). One <dialog>, built on first use.
const CHEV = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
let lb = null;
function buildLightbox() {
  const d = document.createElement('dialog');
  d.className = 'lb';
  d.setAttribute('aria-label', 'Photo viewer');
  d.innerHTML = `
    <div class="lb__bar"><p class="lb__count" aria-live="polite"></p><button class="lb__x" type="button" aria-label="Close viewer">${CHEV('M6 6l12 12M18 6L6 18')}</button></div>
    <div class="lb__stage"><img class="lb__img" alt="" decoding="async"></div>
    <div class="lb__nav">
      <button class="lb__b" data-d="-1" type="button" aria-label="Previous photo">${CHEV('M15 6l-6 6 6 6')}</button>
      <button class="lb__b" data-d="1" type="button" aria-label="Next photo">${CHEV('M9 6l6 6-6 6')}</button>
    </div>`;
  document.body.appendChild(d);
  return { d, img: $('.lb__img', d), count: $('.lb__count', d), items: [], i: 0 };
}
function lbShow(i) {
  const n = lb.items.length;
  lb.i = (i + n) % n;
  const it = lb.items[lb.i];
  lb.img.classList.remove('is-in');
  lb.img.src = it.href; lb.img.alt = it.alt;
  lb.count.textContent = `${String(lb.i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  for (const k of [lb.i + 1, lb.i - 1]) { const o = lb.items[(k + n) % n]; if (o) new Image().src = o.href; }   // warm the neighbours
  if (lb.img.complete) lb.img.classList.add('is-in'); else lb.img.onload = () => lb.img.classList.add('is-in');
}
function setupLightbox(scope, signal) {
  const links = $$('a[data-lb]', scope);
  if (!links.length || typeof HTMLDialogElement === 'undefined') return;
  lb ||= buildLightbox();
  const { d } = lb;
  const items = links.map((a) => ({ href: a.href, alt: $('img', a)?.alt || '' }));
  const go = (k) => { lbShow(lb.i + k); buzz(5); };
  const open = (i) => { lb.items = items; lbShow(i); if (!d.open) d.showModal(); buzz(6); };
  links.forEach((a, i) => a.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(i); }, { signal }));

  let x0 = 0, y0 = 0, t0 = 0;
  d.addEventListener('click', (e) => {
    const b = e.target.closest('.lb__b');
    if (b) go(+b.dataset.d);
    else if (e.target === d || e.target.closest('.lb__x') || e.target.classList.contains('lb__stage')) d.close();
  }, { signal });
  d.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); }, { signal });
  d.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; t0 = e.timeStamp; }, { signal });
  d.addEventListener('pointerup', (e) => {
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && e.timeStamp - t0 < 700) go(dx < 0 ? 1 : -1);
  }, { signal });
  signal.addEventListener('abort', () => { if (d.open) d.close(); lb.items = []; });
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
  setupTilt(main, signal);
  setupLightbox(main, signal);

  if (scene) { scene.setPage(idx); scene.rebind(); }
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
  old.classList.add('is-leaving');                                   // a short opacity fade only — no layout-sized transforms
  let html;
  try { [html] = await Promise.all([fetchPage(u), wait(reduced ? 0 : 140)]); }
  catch { location.href = u.href; return; }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const next = doc.querySelector('#main');
  if (!next) { location.href = u.href; return; }

  const node = document.importNode(next, true);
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
   1. splash (brand mark)        2. splash fades; the page's entrance starts (letters rise, sections appear)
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
