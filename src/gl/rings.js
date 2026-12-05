import * as THREE from 'three';

// "Tantra × Utsav" — two linked rings (one white, one black) inside a thin orbit with three small satellites.
// Matte shading only: smooth Lambert + a soft rim, no glow. Used once, on the About page.

const vert = /* glsl */ `
varying vec3 vN, vV;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;
const frag = /* glsl */ `
uniform vec3 uA, uB, uRim;
varying vec3 vN, vV;
void main(){
  vec3 N = normalize(vN), V = normalize(vV);
  vec3 L = normalize(vec3(.45, .8, .6));
  float d = max(dot(N, L), 0.);
  float f = pow(1. - max(dot(N, V), 0.), 2.4);
  vec3 c = mix(uA, uB, d) * (.4 + .85 * d);
  c += uRim * f * .75;
  c += pow(max(dot(reflect(-L, N), V), 0.), 40.) * .18;      // a faint satin highlight — matte, never glossy
  gl_FragColor = vec4(c, 1.);
}
`;
const mat = (a, b, rim) => new THREE.ShaderMaterial({
  vertexShader: vert, fragmentShader: frag,
  uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uRim: { value: new THREE.Color(rim) } }
});

export function createRings(S) {
  const group = new THREE.Group();          // the scene owns this group's position/scale
  const inner = new THREE.Group();
  inner.scale.setScalar(0.82);
  group.add(inner);
  const spin = new THREE.Group();
  inner.add(spin);

  const seg = S.lite || S.tierName === 'low' ? [18, 72] : [26, 120];
  const white = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.085, seg[0], seg[1]), mat('#9c9c97', '#ffffff', '#ffffff'));
  white.position.x = -0.3;                                    // ring in the XY plane
  const black = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.085, seg[0], seg[1]), mat('#101010', '#5d5d59', '#d9d9d5'));
  black.position.x = 0.3; black.rotation.x = Math.PI / 2;     // ring in the XZ plane → the two are linked
  spin.add(white, black);

  // orbit + satellites
  const orbit = new THREE.Group();
  const line = new THREE.Mesh(
    new THREE.TorusGeometry(1.08, 0.006, 4, 160),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42 })
  );
  orbit.add(line);
  const dotGeo = new THREE.SphereGeometry(0.045, 14, 10);
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const dots = [];
  for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(dotGeo, dotMat); orbit.add(d); dots.push(d); }
  orbit.rotation.set(1.15, 0.25, 0);
  inner.add(orbit);

  const phase = Math.random() * 6;
  return {
    group,
    fit: 'min',
    update(S, a) {
      const t = S.time + phase;
      // turns slowly on its own, leans with the pointer / phone tilt, and spins up with scroll speed
      spin.rotation.y = t * 0.5 + a.nx * 0.9 + S.tilt.x * 0.6 + S.vel * 1.4;
      spin.rotation.x = Math.sin(t * 0.4) * 0.28 + S.tilt.y * 0.45 + 0.25;
      spin.rotation.z = Math.sin(t * 0.27) * 0.18;
      orbit.rotation.z = -t * 0.35;
      for (let i = 0; i < dots.length; i++) {
        const ang = t * (0.9 + i * 0.12) + (i * Math.PI * 2) / 3;
        dots[i].position.set(Math.cos(ang) * 1.08, Math.sin(ang) * 1.08, 0);
      }
      inner.position.y = Math.sin(t * 1.1) * 0.03;             // gentle bob
    }
  };
}
