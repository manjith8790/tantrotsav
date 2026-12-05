import { CONFIG } from './config.js';
import { createScene } from './gl/scene.js';

const root = document.documentElement;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Haptic tick on Android — only after a real user tap (browsers block it otherwise); no-op on iOS.
const buzz = (ms) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms); };

/* ───────── preferences ───────── */
/* No on-screen switch: the renderer scales itself with a live frame-rate governor, and
   reduced-motion / data-saver visitors start in the light mode automatically. */
const saveData = navigator.connection?.saveData === true;
const lite = reduced || saveData;
root.classList.toggle('lite', lite);

/* ───────── register / contact links ───────── */
(function wireRegister() {
  const subject = encodeURIComponent('Tantrotsav 5.0 — notify me');
  $$('[data-register]').forEach((a) => {
    if (CONFIG.REGISTER_URL) {
      a.href = CONFIG.REGISTER_URL; a.target = '_blank'; a.rel = 'noopener';
    } else if (a.hasAttribute('data-final')) {
      a.href = `mailto:${CONFIG.CONTACT_EMAIL}?subject=${subject}`;
      const l = $('.lbl', a); if (l) l.textContent = 'Notify me by email';
    }
  });
})();

/* ───────── wordmark: split into letters for the entrance ───────── */
const splitRun = new WeakMap();
$$('[data-split]').forEach((el) => {
  const group = el.closest('.wordmark') || el;
  const txt = el.textContent.trim();
  el.textContent = '';
  [...txt].forEach((c, k) => {
    const i = splitRun.get(group) || 0;      // running index across the whole wordmark → one continuous letter-rise
    splitRun.set(group, i + 1);
    const s = document.createElement('span');
    s.className = 'ch'; s.style.setProperty('--i', i); s.style.setProperty('--k', k); s.textContent = c;
    el.appendChild(s);
  });
});

/* ───────── 3D scene ───────── */
const canvas = $('#gl');
let scene = null;
try {
  scene = createScene({ canvas, probe: $('#vh-probe'), lite, reduced });
} catch (err) {
  console.error('[tantrotsav] scene init failed', err);
}
if (!scene) root.classList.add('no-gl');
window.__tantro = { scene };
const guide = scene?.guide || null;
const poke = () => scene?.invalidate();

/* ───────── speech bubbles: words appear one by one while the guide's mouth moves ───────── */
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
  return words.length;
}
// Text is laid out up-front (so the bubble never resizes while typing); only opacity animates.
$$('.bubble').forEach((b) => fillBubble(b, b.dataset.say || b.textContent));

function say(bubble, text) {
  if (!bubble) return;
  (bubbleTimers.get(bubble) || []).forEach(clearTimeout);
  if (text) fillBubble(bubble, text);
  const ws = $$('.w', bubble);
  ws.forEach((w) => w.classList.remove('on'));
  if (reduced) { ws.forEach((w) => w.classList.add('on')); return; }
  const timers = [];
  let at = 120;
  ws.forEach((w) => {
    timers.push(setTimeout(() => w.classList.add('on'), at));
    at += WORD_MS + (/[.,!?—]$/.test(w.textContent) ? 140 : 0);
  });
  bubbleTimers.set(bubble, timers);
  guide?.speak((at - 120) / 1000 + 0.15);
  poke();
}
const showAll = (bubble) => { (bubbleTimers.get(bubble) || []).forEach(clearTimeout); $$('.w', bubble).forEach((w) => w.classList.add('on')); };

/* ───────── pager: which page are we on? ───────── */
const pages = $$('.page');
const dock = $('#dock');
const navLinks = $$('[data-nav]', dock);
const NAMES = pages.map((p) => p.dataset.page);
let current = -1, started = false, moodTimer = 0;

function setActive(name) {
  const i = NAMES.indexOf(name);
  if (i < 0) return;
  dock.style.setProperty('--i', i);
  navLinks.forEach((l) => {
    const on = l.dataset.nav === name;
    l.classList.toggle('is-active', on);
    if (on) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current');
  });
}
dock.addEventListener('click', (e) => { if (e.target.closest('a')) buzz(8); });

const pageF = () => scrollY / (pages[0].offsetHeight || innerHeight);

function enterPage(idx, first = false) {
  const page = pages[idx];
  current = idx;
  document.body.dataset.page = page.dataset.page;
  setActive(page.dataset.page);

  if (page.dataset.page === 'gallery') scene?.pieces.gallery?.load?.();

  if (guide) {
    clearTimeout(moodTimer);
    const mood = page.dataset.mood || 'idle';
    if (!first) { guide.land(); }
    guide.setMood(mood);
    if (mood === 'cheer') guide.cheer();
    if (mood !== 'idle') moodTimer = setTimeout(() => { guide.setMood('idle'); poke(); }, mood === 'wave' ? 3600 : 3200);
    poke();
  }
  if (!first) say($('.bubble', page));          // on first load the intro script speaks
}

function updatePager() {
  if (!started) return;
  const f = pageF();
  pages.forEach((p, i) => {
    const d = Math.abs(f - i);
    if (d < 0.4) p.classList.add('is-current'); else if (d > 0.7) p.classList.remove('is-current');
  });
  const idx = Math.round(clamp(f, 0, pages.length - 1));
  if (idx !== current && Math.abs(f - idx) < 0.12) enterPage(idx);
}
let ticking = false;
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => { ticking = false; updatePager(); });
}, { passive: true });
addEventListener('resize', () => requestAnimationFrame(updatePager), { passive: true });

/* ───────── poke the guide → he answers ───────── */
const POKES = ['Hehe, that tickles!', 'Boop! Hi again!', 'You found me!', 'Okay okay, I’m smiling!', 'Careful, the lamp!', 'Tantu says: see you at 5.0!'];
let pokeN = Math.floor(Math.random() * POKES.length), pokeRestore = 0;
addEventListener('guide:poke', () => {
  const page = pages[Math.max(0, current)];
  const b = $('.bubble', page);
  if (!b) return;
  buzz(12);
  pokeN = (pokeN + 1) % POKES.length;
  b.classList.remove('is-poked'); void b.offsetWidth; b.classList.add('is-poked');
  say(b, POKES[pokeN]);
  clearTimeout(pokeRestore);
  pokeRestore = setTimeout(() => { fillBubble(b, b.dataset.say); showAll(b); }, 3600);
});

/* ───────── gallery controls ───────── */
const stage = $('#gallery-stage');
const count = $('#gal-count');
stage.addEventListener('gallery:index', (e) => {
  const { index, count: n } = e.detail;
  count.innerHTML = `${String(index + 1).padStart(2, '0')} <span>/ ${String(n).padStart(2, '0')}</span>`;
});
const go = (d) => { scene?.pieces.gallery?.go(d); buzz(6); };
$('#gal-prev').addEventListener('click', () => go(-1));
$('#gal-next').addEventListener('click', () => go(1));
stage.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
});

/* ───────── boot → intro ─────────
   1. splash (brand mark)         2. splash fades, Home entrance starts (wordmark rises)
   3. Tantu drops in and lands    4. he waves and says hello, word by word               */
(async function boot() {
  const jobs = [wait(650)];                                         // minimum splash time (brand moment)
  if (scene) jobs.push(Promise.race([scene.ready, wait(4000)]));
  if (document.fonts?.ready) jobs.push(Promise.race([document.fonts.ready, wait(1800)]));
  await Promise.all(jobs);
  if (scene) root.classList.add('gl-on');
  root.classList.add('is-ready');

  started = true;
  const idx = Math.round(clamp(pageF(), 0, pages.length - 1));
  pages.forEach((p, i) => p.classList.toggle('is-current', i === idx));
  enterPage(idx, true);

  if (guide) {
    guide.setMood('idle');
    if (reduced) { guide.show(); poke(); } else { await wait(350); guide.enter(); }
  }
  await wait(reduced ? 0 : 950);                                    // let him land
  const mood = pages[idx].dataset.mood || 'idle';
  guide?.setMood(mood);
  clearTimeout(moodTimer);
  if (guide && mood !== 'idle') moodTimer = setTimeout(() => { guide.setMood('idle'); poke(); }, 4200);   // wave a little longer on the very first hello
  say($('.bubble', pages[idx]));
  poke();
})();
