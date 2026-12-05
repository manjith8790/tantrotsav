import * as THREE from 'three';
import { PAL } from './palette.js';

// Festival sparks — a GPU-only particle field. Every position is derived in the
// vertex shader from a per-particle seed, so the CPU does nothing per frame.
// Particles live on many depth layers (parallax on scroll), swirl around the
// finger/cursor, and stretch with scroll velocity. A second, tiny pool handles
// tap bursts.

const sparkVert = /* glsl */ `
uniform float uTime, uPx, uScrollY, uVel, uPs;
uniform vec2 uHalf, uPointer, uTilt;
uniform vec3 uCols[4];
attribute vec4 aSeed;
varying vec3 vCol;
varying float vA;

void main(){
  float layer = aSeed.z;
  float depth = mix(-6., 2.2, layer);
  float f = (10. - depth) / 10.;                       // perspective factor at this depth
  vec2 area = uHalf * f * 1.28;

  float speed = mix(.06, .26, aSeed.w);
  float yRange = area.y * 2.;
  float x = (aSeed.x*2. - 1.) * area.x + sin(uTime*.35 + aSeed.y*21.) * .18;
  float y = mod(aSeed.y*yRange + uTime*speed + uScrollY*(.18 + layer*.62), yRange) - area.y;

  vec2 pos = vec2(x, y) + uTilt * (layer - .25) * .55;

  // swirl around pointer (measured on the z=0 plane)
  vec2 pz = pos / f;
  vec2 d = uPointer - pz;
  float r = length(d);
  float inf = smoothstep(2.4, 0., r) * uPs;
  pos += (d / (r + .15)) * inf * .55 * f;
  pos += vec2(-d.y, d.x) / (r + .35) * inf * .32 * f;

  vec4 mv = modelViewMatrix * vec4(pos, depth, 1.);
  gl_Position = projectionMatrix * mv;

  float tw = .55 + .45 * sin(uTime*(1. + aSeed.w*3.) + aSeed.x*40.);
  float size = mix(2., 6.4, aSeed.w*aSeed.w) * (1. + abs(uVel)*1.3);
  gl_PointSize = size * uPx * (10. / -mv.z);

  int ci = int(mod(floor(aSeed.w * 997.), 4.));
  vCol = uCols[ci];
  vA = tw * mix(.22, .8, layer);
}
`;

const sparkFrag = /* glsl */ `
varying vec3 vCol;
varying float vA;
void main(){
  float d = length(gl_PointCoord - .5);
  float glow = smoothstep(.5, 0., d); glow *= glow;
  float core = smoothstep(.16, 0., d);
  gl_FragColor = vec4(vCol * (glow + core*.7), (glow + core) * vA);
}
`;

const burstVert = /* glsl */ `
uniform float uTime, uPx;
attribute vec3 aOrigin;     // xy origin, z = birth time
attribute vec3 aVel;        // xy velocity, z = colour index
varying vec3 vCol;
varying float vA;
uniform vec3 uCols[4];
void main(){
  float age = uTime - aOrigin.z;
  float life = 1.15;
  if(age < 0. || age > life){ gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vA = 0.; vCol = vec3(0.); return; }
  float k = age / life;
  vec2 p = aOrigin.xy + aVel.xy * (1. - exp(-age*2.6)) * 1.5 - vec2(0., age*age*.55);
  vec4 mv = modelViewMatrix * vec4(p, 1.2, 1.);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (5. - 3.2*k) * uPx * (10. / -mv.z);
  vCol = uCols[int(aVel.z)];
  vA = (1. - k) * (1. - k);
}
`;

export function createSparks(S) {
  const colors = [PAL.violet2.clone(), PAL.magenta.clone(), PAL.amber.clone(), PAL.lime.clone()];
  const shared = { uTime: { value: 0 }, uPx: { value: 1 }, uCols: { value: colors } };

  // ---- ambient field ----
  const MAX = S.tier.sparks;
  const seeds = new Float32Array(MAX * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const mat = new THREE.ShaderMaterial({
    vertexShader: sparkVert, fragmentShader: sparkFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {
      ...shared,
      uScrollY: { value: 0 }, uVel: { value: 0 }, uPs: { value: 0 },
      uHalf: { value: new THREE.Vector2(1, 1) },
      uPointer: { value: new THREE.Vector2() },
      uTilt: { value: new THREE.Vector2() }
    }
  });
  const field = new THREE.Points(geo, mat);
  field.frustumCulled = false;
  field.renderOrder = -50;

  // ---- tap bursts (pool of 10 × 22 particles) ----
  const SLOTS = 10, PER = 22, BN = SLOTS * PER;
  const bGeo = new THREE.BufferGeometry();
  const origin = new Float32Array(BN * 3).fill(0);
  const vel = new Float32Array(BN * 3).fill(0);
  for (let i = 0; i < BN; i++) origin[i * 3 + 2] = -100;       // all "dead"
  bGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BN * 3), 3));
  bGeo.setAttribute('aOrigin', new THREE.BufferAttribute(origin, 3));
  bGeo.setAttribute('aVel', new THREE.BufferAttribute(vel, 3));
  const bMat = new THREE.ShaderMaterial({
    vertexShader: burstVert, fragmentShader: sparkFrag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...shared }
  });
  const bursts = new THREE.Points(bGeo, bMat);
  bursts.frustumCulled = false;
  bursts.renderOrder = 50;
  let slot = 0;

  const group = new THREE.Group();
  group.add(field, bursts);

  return {
    group,
    burst(x, y, strong = false) {
      if (!S.q.fx) return;
      const n = strong ? PER : 14;
      for (let j = 0; j < PER; j++) {
        const i = slot * PER + j;
        if (j >= n) { origin[i * 3 + 2] = -100; continue; }
        const a = (j / n) * Math.PI * 2 + Math.random() * .6;
        const s = .5 + Math.random() * 1.1;
        origin[i * 3] = x; origin[i * 3 + 1] = y; origin[i * 3 + 2] = S.time;
        vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = Math.sin(a) * s;
        vel[i * 3 + 2] = Math.floor(Math.random() * 4);
      }
      slot = (slot + 1) % SLOTS;
      bGeo.attributes.aOrigin.needsUpdate = true;
      bGeo.attributes.aVel.needsUpdate = true;
    },
    update() {
      shared.uTime.value = S.time;
      shared.uPx.value = S.renderer.getPixelRatio();
      const u = mat.uniforms;
      u.uScrollY.value = S.scrollY * S.k;
      u.uVel.value = S.vel;
      u.uPs.value = S.pointer.s;
      u.uHalf.value.set(S.half.x, S.half.y);
      u.uPointer.value.set(S.pointer.x, S.pointer.y);
      u.uTilt.value.set(S.tilt.x, S.tilt.y);
      geo.setDrawRange(0, Math.max(60, Math.floor(MAX * S.q.sparkFrac)));
    }
  };
}
