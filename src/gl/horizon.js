import * as THREE from 'three';
import { PAL } from './palette.js';

// "Festival sunrise over the tech grid" — finale scene behind the CTA.
// A single quad; the whole scene (banded sun, glow, perspective grid) is
// computed in the fragment shader, so it costs almost nothing on mobile.

const vert = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }
`;

const frag = /* glsl */ `
uniform float uTime, uAspect, uVel, uHz;
uniform vec3 uSunA, uSunB, uGrid;
varying vec2 vUv;

void main(){
  vec2 p = (vUv - .5) * vec2(uAspect, 1.) * 2.;     // x ∈ [-asp, asp], y ∈ [-1, 1]
  float hz = uHz;                                   // horizon sits right under the guide's feet (set from his stage)

  // sun + glow — a halo rising behind him
  vec2 sc = vec2(0., hz + .1);
  float sr = .46;
  float sd = length(p - sc) - sr;
  float sunBody = 1. - smoothstep(-.004, .006, sd);
  float yy = clamp((p.y - (sc.y - sr)) / (2.*sr), 0., 1.);
  float bands = step(.5, fract(p.y*20. - uTime*.12));
  float cut = 1. - smoothstep(sc.y - .46, sc.y + .02, p.y);
  float sunMask = sunBody * mix(1., bands, cut) * step(hz, p.y);
  vec3 sunCol = mix(uSunB, uSunA, yy);

  float glow = exp(-max(sd, 0.) * 3.4) * .42;
  vec4 outc = vec4(uSunB * glow, glow * .85);

  // grid maths runs for every pixel (derivatives must not sit inside divergent branches on mobile GPUs)
  float dy = max(hz - p.y, 1e-3);
  float z = .32 / dy;
  vec2 g = vec2(p.x * z * 1.15, z + uTime*.85 + uVel*.6);
  vec2 w = fwidth(g) * 1.25;
  vec2 gr = abs(fract(g - .5) - .5) / max(w, vec2(1e-4));
  float line = 1. - min(min(gr.x, gr.y), 1.);

  // ground
  if(p.y < hz){
    float near = smoothstep(0., .16, dy);
    vec3 ground = mix(vec3(.16, .05, .34), vec3(.04, .02, .1), clamp(dy*1.4, 0., 1.));
    vec3 col = ground + uGrid * line * near * 1.25;
    float al = smoothstep(0., .02, dy) * .95;
    al *= smoothstep(-1.05, hz - .5, p.y);                         // dissolve toward the CTA copy
    al *= 1. - smoothstep(uAspect*.7, uAspect, abs(p.x));          // soft side fade
    outc = vec4(mix(outc.rgb, col, al), max(outc.a, al));
  }

  outc.rgb = mix(outc.rgb, sunCol, sunMask);
  outc.a = max(outc.a, sunMask);
  gl_FragColor = outc;
}
`;

export function createHorizon(S, el) {
  const stage = el.closest('.page')?.querySelector('[data-guide]');
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false,
    uniforms: {
      uTime: { value: 0 }, uAspect: { value: 1 }, uVel: { value: 0 }, uHz: { value: 0.1 },
      uSunA: { value: PAL.amber.clone() }, uSunB: { value: PAL.magenta.clone() }, uGrid: { value: PAL.violet2.clone() }
    }
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  const group = new THREE.Group();
  group.add(mesh);

  return {
    group,
    fit: 'height',            // 1 unit = half the stage height → plane is [-asp,asp] × [-1,1]
    update(S, a) {
      const asp = a.w / a.h;
      mesh.scale.x = asp;
      mat.uniforms.uAspect.value = asp;
      mat.uniforms.uTime.value = S.time;
      mat.uniforms.uVel.value = S.vel;
      if (stage) {                                      // keep the ground line exactly at Tantu's glowing ring
        const sr = stage.getBoundingClientRect();
        const ringY = sr.top + sr.height * 0.82;
        mat.uniforms.uHz.value = -(ringY - (a.rect.top + a.h / 2)) / (a.h / 2);
      }
    }
  };
}
