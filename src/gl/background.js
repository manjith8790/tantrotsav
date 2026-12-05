import * as THREE from 'three';
import { PAL } from './palette.js';

// Full-screen domain-warped aurora. The expensive noise is rendered into a SMALL offscreen target
// (≈ 1/3 size — the aurora is soft and slow, so upscaling is invisible) and then shown by a trivial
// full-screen quad with a per-pixel dither. This removes the biggest GPU cost on phones.

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }
`;

const frag = /* glsl */ `
uniform float uTime, uScroll, uOct, uPs;
uniform vec2 uRes, uTilt, uPointer;
uniform vec3 uBase, uA, uB, uC;
varying vec2 vUv;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p), u = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  for(int i=0;i<4;i++){
    if(float(i) >= uOct) break;
    v += a*vnoise(p);
    p = p*2.03 + vec2(17.1, 9.7);
    a *= .5;
  }
  return v / (1. - pow(.5, uOct));
}

void main(){
  vec2 uv = vUv;
  float asp = uRes.x / uRes.y;
  vec2 p = (uv - .5) * vec2(asp, 1.) * 1.7;
  p.y += uScroll * .5;
  p += uTilt * .09;
  float t = uTime * .055;

  vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
  float f = fbm(p + 2.1*q + vec2(t*.6, -t*.4));

  // ambient base glow so no scroll position is ever flat black
  vec3 col = uBase + mix(uC, uA, smoothstep(0., 1., uv.y)) * .14;
  col = mix(col, uA, smoothstep(.22, .85, f) * .46);
  col = mix(col, uB, smoothstep(.45, 1.0, q.x) * .30);
  col = mix(col, uC, smoothstep(.5, 1.0, q.y*f*1.7) * .26);

  // soft light that follows the finger / cursor
  vec2 d = (uv - uPointer) * vec2(asp, 1.);
  col += uB * exp(-dot(d,d)*7.) * .22 * uPs;

  // vignette keeps edges dark so text stays legible
  vec2 v = uv - .5;
  col *= 1. - dot(v, v) * .85;

  // dither: prevents banding on dark gradients (very visible on OLED phones)
  gl_FragColor = vec4(col, 1.);
}
`;

// Greys only (kept dim so white text always has room). One keyframe per page — the backdrop eases between them
// as you travel Home → About → Events → Gallery → Contact (S.progress = page index / 4).
const G = (v) => new THREE.Color(v, v, v);
const KEYS = [
  [G(0.95), G(1.25), G(0.46)],   // Home     — soft, centred glow
  [G(1.10), G(1.20), G(0.52)],   // About    — a touch brighter
  [G(0.80), G(1.35), G(0.34)],   // Events   — deeper, more contrast
  [G(1.00), G(1.45), G(0.48)],   // Gallery  — lighter haze behind the cards
  [G(0.70), G(1.10), G(0.40)]    // Contact  — darkest: the moon carries the scene
];

export function createBackground(S) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uScroll: { value: 0 }, uOct: { value: S.q.oct }, uPs: { value: 0 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uTilt: { value: new THREE.Vector2() },
      uPointer: { value: new THREE.Vector2(.5, .5) },
      uBase: { value: PAL.ink.clone() },
      uA: { value: G(0.6) }, uB: { value: G(0.8) }, uC: { value: G(0.3) }
    }
  });
  const aurora = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  aurora.frustumCulled = false;
  const bgScene = new THREE.Scene();
  bgScene.add(aurora);
  const bgCam = new THREE.Camera();
  const rt = new THREE.WebGLRenderTarget(64, 64, { depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });

  // the quad that puts it on screen (full-res dither hides banding on dark gradients, very visible on OLED)
  const show = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tBg: { value: rt.texture } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.999, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tBg; varying vec2 vUv;
      float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
      void main(){ vec3 c = texture2D(tBg, vUv).rgb; c += (hash(gl_FragCoord.xy) - .5) * (2./255.); gl_FragColor = vec4(c, 1.); }`
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), show);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;

  const u = mat.uniforms;

  return {
    mesh,
    resize() {
      const f = S.tier.bg * S.q.bg;
      rt.setSize(Math.max(32, Math.round(S.W * f)), Math.max(32, Math.round(S.H * f)));
    },
    render(renderer) {
      renderer.setRenderTarget(rt);
      renderer.render(bgScene, bgCam);
      renderer.setRenderTarget(null);
    },
    update() {
      u.uTime.value = S.time;
      u.uScroll.value = S.scrollY / S.H;
      u.uOct.value = S.q.oct;
      u.uRes.value.set(S.W, S.H);
      u.uTilt.value.set(S.tilt.x, S.tilt.y);
      u.uPointer.value.set(S.pointer.px / S.W, 1 - S.pointer.py / S.H);
      u.uPs.value = S.pointer.s;

      // blend palette keyframes by scroll progress
      const p = Math.min(.9999, Math.max(0, S.progress)) * (KEYS.length - 1);
      const i = Math.floor(p), f = p - i;
      const a = KEYS[i], b = KEYS[i + 1];
      u.uA.value.copy(a[0]).lerp(b[0], f);
      u.uB.value.copy(a[1]).lerp(b[1], f);
      u.uC.value.copy(a[2]).lerp(b[2], f);
    }
  };
}
