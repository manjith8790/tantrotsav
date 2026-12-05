import * as THREE from 'three';
import { PAL } from './palette.js';

// Event-track crystals. Faceted (flat-shaded via screen-space derivatives, so no
// normals needed), each with its own palette. They turn with the horizontal
// position of their card — swiping the rail spins them like a showroom turntable.

const vert = /* glsl */ `
varying vec3 vP;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vP = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;
const frag = /* glsl */ `
uniform vec3 uA, uB, uRim; uniform float uTime;
varying vec3 vP;
void main(){
  vec3 N = normalize(cross(dFdx(vP), dFdy(vP)));
  vec3 V = normalize(-vP);
  if(dot(N, V) < 0.) N = -N;
  vec3 L = normalize(vec3(.45, .8, .6));
  float d = max(dot(N, L), 0.);
  float fres = pow(1. - max(dot(N, V), 0.), 2.6);
  float g = clamp(N.y*.5 + .5 + sin(uTime*.7 + N.x*2.2)*.16, 0., 1.);
  vec3 col = mix(uA, uB, g) * (.32 + .95*d);
  col += uRim * fres * .85;
  col += pow(max(dot(reflect(-L, N), V), 0.), 26.) * .5;
  gl_FragColor = vec4(col, 1.);
}
`;

function crystalMat(a, b, rim) {
  return new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag,
    uniforms: { uA: { value: a.clone() }, uB: { value: b.clone() }, uRim: { value: rim.clone() }, uTime: { value: 0 } }
  });
}
const glow = (color, o = .22) => new THREE.MeshBasicMaterial({
  color, wireframe: true, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false
});

const BUILDERS = {
  // Hackathons — an interlaced loop: code that never stops
  hack(group, S) {
    const m = crystalMat(PAL.violet, PAL.magenta, PAL.lime);
    const knot = new THREE.Mesh(new THREE.TorusKnotGeometry(.5, .17, S.lite ? 70 : 110, 12, 2, 3), m);
    const wire = new THREE.Mesh(knot.geometry, glow(PAL.violet2, .16));
    wire.scale.setScalar(1.045);
    group.add(knot, wire);
    return { mats: [m], spin: [knot, wire], extra: null };
  },
  // Workshops — a cut gem with orbiting shards: skills being shaped
  work(group) {
    const m = crystalMat(PAL.magenta, PAL.amber, PAL.violet2);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.62, 0), m);
    gem.scale.y = 1.35;
    const wire = new THREE.Mesh(gem.geometry, glow(PAL.amber, .2));
    wire.scale.set(1.06, 1.35 * 1.06, 1.06);
    const orbit = new THREE.Group();
    const shardM = crystalMat(PAL.amber, PAL.lime, PAL.magenta);
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(.11, 0), shardM);
      const a = (i / 3) * Math.PI * 2;
      s.position.set(Math.cos(a) * .95, Math.sin(a * 2) * .3, Math.sin(a) * .95);
      orbit.add(s);
    }
    group.add(gem, wire, orbit);
    return { mats: [m, shardM], spin: [gem, wire], extra: orbit };
  },
  // Competitions — a faceted trophy-crystal with a victory ring
  comp(group) {
    const m = crystalMat(PAL.amber, PAL.magenta, PAL.lime);
    const body = new THREE.Mesh(new THREE.DodecahedronGeometry(.6, 0), m);
    const wire = new THREE.Mesh(body.geometry, glow(PAL.lime, .2));
    wire.scale.setScalar(1.06);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(.98, .012, 6, 120),
      new THREE.MeshBasicMaterial({ color: PAL.lime, transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.x = Math.PI / 2.4;
    group.add(body, wire, ring);
    return { mats: [m], spin: [body, wire], extra: ring };
  }
};

export function createShape(S, el) {
  const group = new THREE.Group();
  const kind = el.dataset.shape || 'hack';
  const built = BUILDERS[kind](group, S);
  const phase = Math.random() * 6;

  return {
    group,
    fit: 'min',
    update(S, a) {
      const t = S.time + phase;
      for (const m of built.mats) m.uniforms.uTime.value = t;
      // turntable: card's horizontal screen position drives the yaw
      const yaw = t * .45 + a.nx * 2.4 + S.tilt.x * .5;
      const pitch = Math.sin(t * .5) * .25 + .25 + S.tilt.y * .4 + S.vel * .6;
      for (const o of built.spin) o.rotation.set(pitch, yaw, 0);
      if (built.extra) {
        if (kind === 'work') built.extra.rotation.y = -t * .9;
        else { built.extra.rotation.z = t * .5; built.extra.rotation.y = a.nx * .8; }
      }
      // gentle bob (the group's own position belongs to the scene's anchor system)
      for (const o of built.spin) o.position.y = Math.sin(t * 1.2) * .05;
    }
  };
}
