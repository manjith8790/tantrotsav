import * as THREE from 'three';
import { PAL } from './palette.js';
import { CONFIG } from '../config.js';

// 3D gallery carousel — cards sit on a cylinder you spin with a swipe.
//   • velocity-based bend + RGB split (the faster you swipe, the more it warps)
//   • inertia + snap-to-card, auto-advance while idle, prev/next + keyboard API
//   • rounded corners come from an SDF in the fragment shader (one cheap plane per card)
// Photos: list image paths in src/config.js → GALLERY_IMAGES (add the key; it isn't there yet). Until then the cards
// show generated placeholder artwork in black & white, labelled "photo coming soon".

const TAU = Math.PI * 2;
const CARD_W = 1.12, CARD_H = 1.56;

const vert = /* glsl */ `
uniform float uBend;
varying vec2 vUv;
void main(){
  vUv = uv;
  vec3 p = position;
  p.z += sin(uv.x * 3.14159265) * uBend;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
}
`;
const frag = /* glsl */ `
uniform sampler2D uTex;
uniform float uVel, uFocus;
uniform vec3 uRim;
varying vec2 vUv;
float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec2 p = (vUv - .5) * vec2(${CARD_W.toFixed(2)}, ${CARD_H.toFixed(2)});
  float d = sdRound(p, vec2(${(CARD_W / 2).toFixed(2)}, ${(CARD_H / 2).toFixed(2)}), .09);
  float alpha = 1. - smoothstep(-.004, .004, d);
  if(alpha < .01) discard;
  float sh = uVel * .014;
  vec3 col = vec3(texture2D(uTex, vUv + vec2(sh, 0.)).r, texture2D(uTex, vUv).g, texture2D(uTex, vUv - vec2(sh, 0.)).b);
  float rim = smoothstep(-.02, -.002, d);
  col = mix(col, uRim, rim * (.16 + .7*uFocus));
  col *= mix(.36, 1., uFocus);
  gl_FragColor = vec4(col, alpha);
}
`;

/* ───────────── placeholder artwork (canvas 2D) ───────────── */

const HEX = { violet: '#8c8c88', violet2: '#d9d9d5', magenta: '#a9a9a5', amber: '#c4c4bf', lime: '#ffffff' };
const PAIRS = [
  ['violet2', 'magenta'], ['magenta', 'amber'], ['amber', 'lime'], ['violet2', 'lime'], ['magenta', 'violet2'],
  ['amber', 'magenta'], ['lime', 'violet2'], ['violet2', 'amber'], ['magenta', 'lime']
];
const alphaHex = (a) => Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');

function blob(c, x, y, r, color, a) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color + alphaHex(a)); g.addColorStop(1, color + '00');
  c.fillStyle = g; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
}

const MOTIFS = [
  // rings
  (c, w, h, c1, c2) => {
    const cx = w / 2, cy = h * .46;
    for (let k = 1; k <= 9; k++) { c.beginPath(); c.arc(cx, cy, k * w * .052, 0, TAU); c.lineWidth = 2 + k * .4; c.strokeStyle = k % 2 ? c1 : c2; c.globalAlpha = .95 - k * .08; c.stroke(); }
    c.globalAlpha = 1; c.beginPath(); c.arc(cx, cy, w * .035, 0, TAU); c.fillStyle = '#fff'; c.fill();
  },
  // kolam dot lattice + diamonds
  (c, w, h, c1, c2) => {
    const n = 9, gap = w * .085, ox = w / 2 - (n - 1) / 2 * gap, oy = h * .46 - (n - 1) / 2 * gap;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const m = Math.abs(a - 4) + Math.abs(b - 4); if (m > 5) continue;
      c.beginPath(); c.arc(ox + a * gap, oy + b * gap, m % 2 ? w * .013 : w * .022, 0, TAU); c.fillStyle = m < 3 ? c1 : c2; c.fill();
    }
    c.strokeStyle = c2; c.lineWidth = 2.5; c.globalAlpha = .8;
    for (let k = 1; k <= 3; k++) { const r = k * gap * 1.15, cy = h * .46; c.beginPath(); c.moveTo(w / 2, cy - r); c.lineTo(w / 2 + r, cy); c.lineTo(w / 2, cy + r); c.lineTo(w / 2 - r, cy); c.closePath(); c.stroke(); }
    c.globalAlpha = 1;
  },
  // diagonal bands
  (c, w, h, c1, c2) => {
    c.save(); c.translate(w / 2, h * .46); c.rotate(-.5);
    for (let k = -6; k <= 6; k++) { c.fillStyle = k % 2 ? c1 : c2; c.globalAlpha = .75 - Math.abs(k) * .05; c.fillRect(-w, k * w * .075, w * 2, w * .04); }
    c.restore(); c.globalAlpha = 1;
  },
  // sunrise burst
  (c, w, h, c1, c2) => {
    const cx = w / 2, cy = h * .6;
    for (let k = 0; k < 28; k++) { const a = Math.PI + (k / 27) * Math.PI; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, w * .62, a - .035, a + .035); c.closePath(); c.fillStyle = k % 2 ? c1 : c2; c.globalAlpha = .8; c.fill(); }
    c.globalAlpha = 1; c.beginPath(); c.arc(cx, cy, w * .17, 0, TAU); c.fillStyle = '#fff'; c.fill();
  },
  // waves
  (c, w, h, c1, c2) => {
    for (let k = 0; k < 14; k++) {
      c.beginPath();
      for (let x = 0; x <= w; x += 6) { const y = h * .28 + k * h * .034 + Math.sin(x * .02 + k * .5) * w * .05; x ? c.lineTo(x, y) : c.moveTo(x, y); }
      c.lineWidth = 3; c.strokeStyle = k % 2 ? c1 : c2; c.globalAlpha = .9 - k * .03; c.stroke();
    }
    c.globalAlpha = 1;
  },
  // hex field
  (c, w, h, c1, c2) => {
    const r = w * .095;
    for (let row = -3; row <= 3; row++) for (let col = -2; col <= 2; col++) {
      const x = w / 2 + col * r * 1.75 + (row % 2 ? r * .87 : 0), y = h * .46 + row * r * 1.5;
      c.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + Math.PI / 6; k ? c.lineTo(x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9) : c.moveTo(x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9); }
      c.closePath(); c.lineWidth = 2.5; c.strokeStyle = (row + col) % 2 ? c1 : c2; c.globalAlpha = .9 - (Math.abs(row) + Math.abs(col)) * .1; c.stroke();
      if (!((row + col) % 3)) { c.globalAlpha = .35; c.fillStyle = c1; c.fill(); }
    }
    c.globalAlpha = 1;
  },
  // nested arcs
  (c, w, h, c1, c2) => {
    const cx = w / 2, cy = h * .62;
    for (let k = 1; k <= 8; k++) { c.beginPath(); c.arc(cx, cy, k * w * .06, Math.PI, 0); c.lineWidth = w * .03; c.strokeStyle = k % 2 ? c1 : c2; c.globalAlpha = 1 - k * .08; c.stroke(); }
    c.globalAlpha = 1;
  },
  // orbits
  (c, w, h, c1, c2) => {
    const cx = w / 2, cy = h * .46;
    for (let k = 0; k < 5; k++) {
      c.save(); c.translate(cx, cy); c.rotate(k * .63); c.beginPath(); c.ellipse(0, 0, w * .38, w * .15, 0, 0, TAU);
      c.lineWidth = 3; c.strokeStyle = k % 2 ? c1 : c2; c.stroke();
      c.beginPath(); c.arc(w * .38, 0, w * .022, 0, TAU); c.fillStyle = '#fff'; c.fill(); c.restore();
    }
    c.beginPath(); c.arc(cx, cy, w * .06, 0, TAU); c.fillStyle = c1; c.fill();
  },
  // equaliser bars
  (c, w, h, c1, c2) => {
    const n = 15, bw = w * .035, gap = w * .027, ox = w / 2 - (n * (bw + gap)) / 2;
    for (let k = 0; k < n; k++) {
      const v = (Math.sin(k * .7) * .5 + .5) * .55 + .2, bh = h * v * .6;
      const g = c.createLinearGradient(0, h * .72 - bh, 0, h * .72); g.addColorStop(0, c1); g.addColorStop(1, c2);
      c.fillStyle = g; c.beginPath();
      // roundRect is missing on older Safari — fall back to a plain rect
      if (c.roundRect) c.roundRect(ox + k * (bw + gap), h * .72 - bh, bw, bh, bw / 2);
      else c.rect(ox + k * (bw + gap), h * .72 - bh, bw, bh);
      c.fill();
    }
  }
];

// Legibility gradient + small labels, drawn over both placeholder art and real photos
function drawLabels(c, w, h, i, n, c2, hasPhoto = false) {
  const fade = c.createLinearGradient(0, h * .6, 0, h); fade.addColorStop(0, 'rgba(10,10,10,0)'); fade.addColorStop(1, 'rgba(10,10,10,.9)');
  c.fillStyle = fade; c.fillRect(0, h * .6, w, h * .4);
  const top = c.createLinearGradient(0, 0, 0, h * .16); top.addColorStop(0, 'rgba(10,10,10,.55)'); top.addColorStop(1, 'rgba(10,10,10,0)');
  c.fillStyle = top; c.fillRect(0, 0, w, h * .16);
  const u = w / 512;
  c.fillStyle = 'rgba(255,255,255,.85)'; c.font = `500 ${15 * u}px "Space Grotesk", system-ui, sans-serif`; c.textBaseline = 'top';
  c.textAlign = 'left'; c.fillText('4TH EDITION', 30 * u, 30 * u);
  c.textAlign = 'right'; c.fillText('TANTROTSAV', w - 30 * u, 30 * u);
  c.textAlign = 'left'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#fff'; c.font = `800 ${58 * u}px Unbounded, "Arial Black", sans-serif`;
  c.fillText(String(i + 1).padStart(2, '0'), 30 * u, h - 34 * u);
  c.fillStyle = c2; c.font = `500 ${14 * u}px "Space Grotesk", system-ui, sans-serif`;
  c.fillText('/ ' + String(n).padStart(2, '0'), 30 * u + 96 * u, h - 38 * u);
  if (!hasPhoto) { c.textAlign = 'right'; c.fillStyle = 'rgba(255,255,255,.6)'; c.fillText('PHOTO COMING SOON', w - 30 * u, h - 38 * u); c.textAlign = 'left'; }
}

// photoMode = real photos are coming: draw a calm loading card instead of the decorative art
function drawArt(c, w, h, i, n, photoMode) {
  const [k1, k2] = PAIRS[i % PAIRS.length], c1 = HEX[k1], c2 = HEX[k2];
  const bg = c.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#2a2a2a'); bg.addColorStop(1, '#0a0a0a');
  c.fillStyle = bg; c.fillRect(0, 0, w, h);
  blob(c, w * .15, h * .2, w * .8, c1, photoMode ? .28 : .5); blob(c, w * .9, h * .85, w * .9, c2, photoMode ? .22 : .45);
  if (!photoMode) { c.save(); MOTIFS[i % MOTIFS.length](c, w, h, c1, c2); c.restore(); }
  drawLabels(c, w, h, i, n, c2);
}

function drawPhoto(c, w, h, img, i, n) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
  c.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
  drawLabels(c, w, h, i, n, HEX[PAIRS[i % PAIRS.length][1]], true);
}

/* ───────────── piece ───────────── */

export function createGallery(S, el) {
  const photos = CONFIG.GALLERY_IMAGES || [];
  const N = photos.length ? Math.max(4, Math.min(14, photos.length)) : 9;
  const step = TAU / N;
  // cylinder radius so neighbouring cards sit side by side without overlapping
  const R = Math.max(1.5, (CARD_W * 1.06) / (2 * Math.sin(Math.PI / N)));
  const group = new THREE.Group();

  const TW = Math.round(512 * S.tier.tex), TH = Math.round(TW * (CARD_H / CARD_W));
  const geo = new THREE.PlaneGeometry(CARD_W, CARD_H, 20, 1);
  const cards = [];

  for (let i = 0; i < N; i++) {
    const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    const cx = cv.getContext('2d');
    drawArt(cx, TW, TH, i, N, photos.length > 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;

    const mat = new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
      uniforms: { uTex: { value: tex }, uVel: { value: 0 }, uFocus: { value: 0 }, uBend: { value: 0 }, uRim: { value: PAL.violet.clone() } }
    });
    const mesh = new THREE.Mesh(geo, mat);
    group.add(mesh);
    cards.push({ mesh, mat, tex, cx, img: null });
  }

  // Photos load lazily (main.js calls load() when the gallery is a page or so away) so they never
  // compete with the first paint on a mobile connection. Order: nearest-to-front first.
  let started = false;
  function load() {
    if (started || !photos.length) return;
    started = true;
    const order = [...Array(N).keys()].sort((a, b) => Math.min(a, N - a) - Math.min(b, N - b));
    order.forEach((i, n) => setTimeout(() => {
      if (!photos[i]) return;
      const img = new Image(); img.decoding = 'async';
      img.onload = () => { cards[i].img = img; drawPhoto(cards[i].cx, TW, TH, img, i, N); cards[i].tex.needsUpdate = true; };
      img.src = photos[i];
    }, n * 90));
  }

  // Re-draw labels once webfonts are ready
  if (document.fonts?.ready) {
    document.fonts.ready.then(() => cards.forEach((k, i) => {
      if (k.img) drawPhoto(k.cx, TW, TH, k.img, i, N); else drawArt(k.cx, TW, TH, i, N, photos.length > 0);
      k.tex.needsUpdate = true;
    }));
  }

  let ang = 0, tgt = 0, vel = 0, idle = 0, dragging = false, index = -1;
  const emit = (i) => el.dispatchEvent(new CustomEvent('gallery:index', { detail: { index: i, count: N } }));
  emit(0);

  const rimTmp = new THREE.Color();

  return {
    group,
    fit: 'height',
    count: N,
    load,
    go(dir) { tgt = Math.round(tgt / step) * step + dir * step; idle = 0; },
    update(S, a) {
      const dt = Math.max(S.dt, .008), d = a.drag;

      if (d.down) {
        dragging = true; idle = 0;
        const da = -d.dxFrame / Math.max(a.w, 220) * 2.4;
        ang += da; tgt = ang;
        vel = vel * .5 + (da / dt) * .5;
      } else {
        if (dragging) { dragging = false; tgt = Math.round((ang + vel * .2) / step) * step; }
        idle += dt;
        if (idle > 4.2 && S.motion > 0 && S.q.fx) { tgt += step; idle = 0; }
        const prev = ang;
        ang += (tgt - ang) * (1 - Math.exp(-dt * 6.5));
        vel = (ang - prev) / dt;
      }
      d.dxFrame = 0;

      const idx = ((Math.round(ang / step) % N) + N) % N;
      if (idx !== index) { index = idx; emit(idx); }

      const nv = Math.max(-1, Math.min(1, vel / 5));
      group.rotation.set(S.tilt.y * .1, S.tilt.x * .12, 0);

      for (let i = 0; i < N; i++) {
        const c = cards[i];
        let th = i * step - ang;
        th = ((th + Math.PI) % TAU + TAU) % TAU - Math.PI;
        const front = Math.cos(th);
        c.mesh.visible = front > -.15;
        if (!c.mesh.visible) continue;
        const focus = Math.max(0, front) ** 3;
        c.mesh.position.set(Math.sin(th) * R, Math.sin(S.time * .8 + i) * .02, Math.cos(th) * R - R);
        c.mesh.rotation.y = th;
        c.mesh.scale.setScalar(1 + focus * .06);
        const u = c.mat.uniforms;
        u.uFocus.value = focus;
        u.uVel.value = nv;
        u.uBend.value = nv * .2;
        // rim tint travels around the palette as you spin
        rimTmp.copy(PAL.violet).lerp(PAL.violet2, (Math.sin(th * 1.5) + 1) / 2).lerp(PAL.lime, focus * .5);
        u.uRim.value.copy(rimTmp);
      }
    }
  };
}
