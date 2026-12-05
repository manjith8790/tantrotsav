import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ─────────────────────────────────────────────────────────────────────────────
//  "Tantu" — the festival guide. A young adult in a festive kurta with a crew lanyard,
//  who glides from page to page, waves hello, points things out, laughs when you tap him
//  and cheers at the finish line.
//
//  He is built procedurally (soft skin/cloth shading, merged geometry → ~55 draw calls,
//  no textures to download) so the page works today. Every animated part has a stable NAME
//  (Head, Eye.L, Lid.L, Shoulder.R, Hand.L, Finger.R.0 …). A Blender-made model exported
//  as GLB with the same node names can be passed to createGuide(S, model) and the same
//  animation drives it (see README → "Blender").
// ─────────────────────────────────────────────────────────────────────────────

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/* ───────────── skin / cloth / hair material: half-lambert + terminator warmth + soft AO + rim ───────────── */
const clayVert = /* glsl */ `
varying vec3 vN;
void main(){
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;
const clayFrag = /* glsl */ `
uniform vec3 uCol, uShade, uRim;
uniform float uAmt, uSpec, uPow, uSSS;
varying vec3 vN;
void main(){
  vec3 n = normalize(vN);
  if(!gl_FrontFacing) n = -n;
  vec3 L = normalize(vec3(-.5, .75, .55));
  float h = dot(n, L) * .5 + .5;
  float t = smoothstep(.1, .95, h);
  vec3 c = mix(uShade, uCol, t);
  c += uSSS * vec3(1., .3, .18) * smoothstep(.18, .5, h) * (1. - smoothstep(.5, .86, h)) * .3;   // light bleeding through skin at the shadow edge
  c *= mix(.66, 1., smoothstep(-.95, .3, n.y));                                                // soft occlusion under chin / arms / hem
  c += uRim * pow(1. - clamp(n.z, 0., 1.), 2.4) * .5;                                          // cool rim light
  c += vec3(1., .24, .6) * .08 * clamp(dot(n, normalize(vec3(.8, -.5, .3))), 0., 1.);          // magenta bounce from the sunrise
  vec3 H = normalize(L + vec3(0., 0., 1.));
  c += pow(max(dot(n, H), 0.), uPow) * uSpec;
  c += uCol * uAmt;
  gl_FragColor = vec4(c, 1.);
}`;
const clay = (col, shade, rim = 0x9b7bff, o = {}) => new THREE.ShaderMaterial({
  vertexShader: clayVert, fragmentShader: clayFrag, side: o.side || THREE.FrontSide,
  uniforms: {
    uCol: { value: new THREE.Color(col) }, uShade: { value: new THREE.Color(shade) }, uRim: { value: new THREE.Color(rim) },
    uAmt: { value: o.amt || 0 }, uSpec: { value: o.spec ?? 0.1 }, uPow: { value: o.pow ?? 30 }, uSSS: { value: o.sss || 0 }
  }
});
const flat = (col, opacity = 1) => new THREE.MeshBasicMaterial({ color: col, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

/* ───────────── diya flame + stage ring shaders ───────────── */
const flameMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uPow: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
  uniform float uTime, uPow; varying vec2 vUv;
  void main(){
    float y = vUv.y;
    float sway = sin(uTime * 9. + y * 5.) * .06 * y + sin(uTime * 5.3) * .03 * y;
    float x = (vUv.x - .5) * 2. - sway;
    float w = pow(max(1. - y, 0.), 1.15) * (.62 + .26 * sin(uTime * 11.));
    float body = smoothstep(w, w * .55, abs(x));
    float core = smoothstep(w * .55, 0., abs(x)) * smoothstep(.75, .0, y);
    vec3 col = mix(vec3(1., .28, .12), vec3(1., .78, .25), smoothstep(.9, .1, y));
    col = mix(col, vec3(1., .97, .8), core);
    float a = body * smoothstep(1., .82, y) * smoothstep(0., .08, y);
    gl_FragColor = vec4(col * a * uPow, a);
  }`
});
const haloMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uPow: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform float uPow; varying vec2 vUv; void main(){ float d = length(vUv - .5) * 2.; float g = pow(max(1. - d, 0.), 2.4) * .5 * uPow; gl_FragColor = vec4(vec3(1., .62, .2) * g, g); }`
});
const ringMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uPulse: { value: -1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `
  uniform float uTime, uPulse; varying vec2 vUv;
  void main(){
    vec2 q = (vUv - .5) * 2.;
    float e = length(q);
    float fill = smoothstep(1., 0., e);
    float ring = smoothstep(.05, 0., abs(e - .8));
    float ph = fract(uTime * .32);
    float ring2 = smoothstep(.035, 0., abs(e - (.35 + .45 * ph))) * (1. - ph);
    float rip = uPulse >= 0. ? smoothstep(.07, 0., abs(e - uPulse)) * (1. - uPulse) : 0.;
    vec3 c = vec3(.49, .36, 1.) * fill * .5 + vec3(.83, 1., .31) * (ring * .85 + ring2 * .45 + rip * 1.3);
    float edge = smoothstep(1., .86, e);
    gl_FragColor = vec4(c * edge, 1.);
  }`
});

/* ───────────── builders ───────────── */
const SPH = new THREE.SphereGeometry(1, 24, 16);
const V3 = (a) => new THREE.Vector3(...a);

// Static decoration is merged into one mesh per material (fewer draw calls on phones).
function batch(mat) {
  const gs = [];
  const api = {
    add(geo, pos = [0, 0, 0], scl = [1, 1, 1], rot = [0, 0, 0]) {
      const g = geo.clone();
      g.applyMatrix4(new THREE.Matrix4().compose(V3(pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V3(scl)));
      gs.push(g); return api;
    },
    raw(geo) { gs.push(geo); return api; },
    build(parent, name) {
      const m = new THREE.Mesh(mergeGeometries(gs, false), mat);
      m.name = name; parent.add(m); gs.forEach((g) => g.dispose()); return m;
    }
  };
  return api;
}
const mesh = (geo, mat, parent, name, pos, scl, rot) => {
  const m = new THREE.Mesh(geo, mat);
  if (name) m.name = name;
  if (pos) m.position.set(...pos);
  if (scl) m.scale.set(...scl);
  if (rot) m.rotation.set(...rot);
  parent.add(m);
  return m;
};
const group = (parent, name, pos, rot) => {
  const g = new THREE.Group(); g.name = name;
  if (pos) g.position.set(...pos);
  if (rot) g.rotation.set(...rot);
  parent.add(g); return g;
};
const cyl = (rt, rb, h, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg, 1);

const NAMES = [
  'Rig', 'Body', 'Head', 'Eye.L', 'Eye.R', 'Pupil.L', 'Pupil.R', 'Lid.L', 'Lid.R', 'Brow.L', 'Brow.R',
  'Smile', 'Lip.Lower', 'Mouth.Open', 'Teeth', 'Shoulder.L', 'Shoulder.R', 'Elbow.L', 'Elbow.R', 'Hand.L', 'Hand.R', 'Hold.L',
  'ScarfTail', 'Diya', 'Platform',
  'Thumb.L', 'Thumb.R', ...[0, 1, 2, 3].flatMap((i) => [`Finger.L.${i}`, `Finger.R.${i}`])
];

/* ───────────── the character ───────────── */
function buildProcedural() {
  const root = new THREE.Group(); root.name = 'Guide';
  const rig = group(root, 'Rig');

  const M = {
    skin: clay(0xc88c61, 0x6e3327, 0xffc9a8, { sss: 1, spec: 0.07, pow: 24 }),
    hair: clay(0x24173f, 0x07030f, 0xa58bff, { spec: 0.42, pow: 18 }),
    kurta: clay(0x6d4df0, 0x2c1688, 0xcdbdff, { spec: 0.05, side: THREE.DoubleSide }),
    trim: clay(0xffc15a, 0xc9672a, 0xffe6b0, { spec: 0.18, pow: 40, side: THREE.DoubleSide }),
    pants: clay(0x2b2166, 0x0e0829, 0x7c5cff, { spec: 0.04 }),
    shoe: clay(0xf6f2ff, 0x9e93d0, 0xffffff, { spec: 0.12 }),
    sole: clay(0xff3d9a, 0x8a0f4e, 0xffb0d8),
    sclera: clay(0xfff9f2, 0xcdc4e4, 0xffffff, { spec: 0.2, pow: 60 }),
    lip: clay(0xb5524b, 0x6a2420, 0xffb4a0, { spec: 0.25, pow: 40 }),
    lanyard: clay(0xd4ff4f, 0x7fa81a, 0xf0ffb0),
    bowl: clay(0xe8743b, 0x6c2412, 0xffc79a, { side: THREE.DoubleSide })
  };

  /* ── legs, shoes ── */
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    mesh(cyl(0.105, 0.06, 0.66, 16), M.pants, rig, `Leg.${k}`, [s * 0.115, -0.58, 0]);
    mesh(SPH, M.shoe, rig, `Shoe.${k}`, [s * 0.115, -0.945, 0.05], [0.066, 0.052, 0.125]);
    mesh(SPH, M.sole, rig, `Sole.${k}`, [s * 0.115, -0.985, 0.05], [0.07, 0.017, 0.132]);
  }

  /* ── kurta (lathe, slightly flattened front-to-back) ── */
  const PROFILE = [[0.285, -0.58], [0.255, -0.35], [0.235, -0.1], [0.245, 0.02], [0.285, 0.18], [0.31, 0.29], [0.26, 0.33], [0.15, 0.355], [0.07, 0.37]];
  const DEPTH = 0.64;
  const kurtaR = (y) => {                                   // radius of the kurta at height y (for placing trim on its surface)
    for (let i = 0; i < PROFILE.length - 1; i++) {
      const [r0, y0] = PROFILE[i], [r1, y1] = PROFILE[i + 1];
      if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0));
    }
    return PROFILE[PROFILE.length - 1][0];
  };
  const onKurta = (x, y, lift = 0.004) => [x, y, Math.sqrt(Math.max(0, 1 - (x / kurtaR(y)) ** 2)) * kurtaR(y) * DEPTH + lift];
  mesh(new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 36), M.kurta, rig, 'Body', null, [1, 1, DEPTH]);

  // neck
  mesh(cyl(0.052, 0.058, 0.14, 14), M.skin, rig, 'Neck', [0, 0.405, 0]);

  // collar, placket and buttons (amber trim, one merged mesh)
  const trim = batch(M.trim);
  trim.add(new THREE.CylinderGeometry(0.076, 0.082, 0.045, 24, 1, true), [0, 0.365, 0], [1, 1, 0.9]);
  const placketPts = [0.34, 0.2, 0.05, -0.1, -0.3, -0.5].map((y) => V3(onKurta(0, y, 0.003)));
  trim.raw(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(placketPts), 24, 0.008, 5, false));
  for (const y of [0.25, 0.14, 0.03]) trim.add(SPH, onKurta(0, y, 0.006), [0.013, 0.013, 0.01]);
  trim.build(rig, 'Trim');

  // crew lanyard + ID badge
  const lan = batch(M.lanyard);
  for (const s of [-1, 1]) {
    const pts = [[s * 0.07, 0.355], [s * 0.09, 0.26], [s * 0.05, 0.14], [s * 0.012, 0.07]].map(([x, y]) => V3(onKurta(x, y, 0.006)));
    lan.raw(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.006, 5, false));
  }
  lan.build(rig, 'Lanyard');
  const bc = document.createElement('canvas'); bc.width = 192; bc.height = 256;
  const b = bc.getContext('2d');
  const bg = b.createLinearGradient(0, 0, 192, 256); bg.addColorStop(0, '#fffdf7'); bg.addColorStop(1, '#e9e2ff');
  b.fillStyle = bg; b.fillRect(0, 0, 192, 256);
  b.fillStyle = '#7c5cff'; b.fillRect(0, 0, 192, 58);
  b.fillStyle = '#fff'; b.font = '700 21px "JetBrains Mono", monospace'; b.textAlign = 'center'; b.fillText('TANTROTSAV', 96, 28); b.fillText('5.0 · CREW', 96, 50);
  const g2 = b.createLinearGradient(0, 80, 192, 190); g2.addColorStop(0, '#9b7bff'); g2.addColorStop(1, '#ff3d9a');
  b.fillStyle = g2; b.beginPath(); b.arc(96, 126, 44, 0, TAU); b.fill();
  b.fillStyle = '#fff'; b.font = '800 54px Unbounded, "Arial Black", sans-serif'; b.textBaseline = 'middle'; b.fillText('T', 96, 130);
  b.fillStyle = '#1a1033'; b.font = '700 22px "Space Grotesk", sans-serif'; b.textBaseline = 'alphabetic'; b.fillText('TANTU', 96, 208);
  b.font = '500 15px "JetBrains Mono", monospace'; b.fillStyle = '#6b5a9a'; b.fillText('FEST GUIDE', 96, 232);
  const badgeTex = new THREE.CanvasTexture(bc); badgeTex.minFilter = THREE.LinearFilter; badgeTex.generateMipmaps = false;
  mesh(new THREE.PlaneGeometry(0.1, 0.133), new THREE.MeshBasicMaterial({ map: badgeTex }), rig, 'Badge', onKurta(0, 0.0, 0.012), null, [-0.06, 0, 0]);

  /* ── head (pivot at the neck; centre HC above it). Slightly tapered jaw so it reads as a face, not a ball ── */
  const HX = 0.2, HY = 0.235, HZ = 0.215, HC = 0.28;
  const jaw = (yN) => (yN < 0 ? 1 - 0.3 * Math.pow(-yN, 1.7) : 1);
  const push = (yN) => (yN < -0.35 ? 0.03 * Math.pow((-yN - 0.35) / 0.65, 1.5) : 0);
  const surf = (x, y) => {                                              // z of the face surface at (x, y) relative to the head centre
    const yN = y / HY, k = jaw(yN), u = x / (HX * k), w2 = 1 - u * u - yN * yN;
    if (w2 <= 0) return 0;
    return (HZ * k + push(yN)) * Math.sqrt(w2);
  };
  const headGeo = new THREE.SphereGeometry(1, 44, 30);
  {
    const p = headGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = jaw(y);
      p.setXYZ(i, x * HX * k, y * HY, z * HZ * k + push(y) * Math.max(0, z));
    }
    headGeo.computeVertexNormals();
  }
  const head = group(rig, 'Head', [0, 0.44, 0.005]);

  const skin = batch(M.skin);
  skin.raw(headGeo.translate(0, HC, 0));
  for (const s of [-1, 1]) {
    skin.add(SPH, [s * 0.198, HC - 0.012, -0.004], [0.017, 0.036, 0.026], [0, 0, s * 0.12]);                 // ears
    skin.add(SPH, [s * 0.021, HC - 0.06, surf(s * 0.021, -0.06)], [0.011, 0.012, 0.012]);                    // nostril wings
  }
  skin.add(SPH, [0, HC - 0.062, surf(0, -0.062) + 0.006], [0.021, 0.019, 0.022]);                              // nose tip
  skin.add(SPH, [0, HC - 0.01, surf(0, -0.01) + 0.002], [0.016, 0.05, 0.014], [0.18, 0, 0]);                  // nose bridge
  skin.build(head, 'HeadMesh');

  /* hair: volume + side-swept fringe, merged into one mesh */
  const hair = batch(M.hair);
  hair.add(SPH, [0, HC + 0.075, -0.05], [0.218, 0.238, 0.222]);                                               // cap
  hair.add(SPH, [0.015, HC + 0.235, 0.035], [0.125, 0.07, 0.15], [0, 0, -0.18]);                              // quiff
  const lock = (x, y, z, sx, sy, sz, rz, ry) => hair.add(SPH, [x, HC + y, z], [sx, sy, sz], [0, ry, rz]);
  lock(-0.13, 0.178, 0.135, 0.075, 0.032, 0.05, 0.62, -0.5);
  lock(-0.06, 0.195, 0.15, 0.075, 0.03, 0.05, 0.4, -0.25);
  lock(0.02, 0.2, 0.15, 0.08, 0.03, 0.05, 0.18, 0);
  lock(0.1, 0.19, 0.14, 0.075, 0.03, 0.05, -0.1, 0.3);
  lock(0.165, 0.165, 0.1, 0.06, 0.03, 0.05, -0.45, 0.6);
  for (const s of [-1, 1]) {
    lock(s * 0.185, 0.085, 0.015, 0.04, 0.1, 0.07, s * 0.08, 0);                                              // sideburns / temple
    lock(s * 0.12, -0.03, -0.12, 0.09, 0.15, 0.09, 0, 0);                                                     // nape
  }
  hair.build(head, 'Hair');

  /* eyes: sclera + painted iris/pupil/highlight + a lid that hangs from the top and closes to blink */
  const ic = document.createElement('canvas'); ic.width = ic.height = 96;
  const c = ic.getContext('2d');
  const grad = c.createRadialGradient(48, 48, 6, 48, 48, 46);
  grad.addColorStop(0, '#2a160c'); grad.addColorStop(0.3, '#4a2a16'); grad.addColorStop(0.62, '#7d4d2a'); grad.addColorStop(0.9, '#2b170d'); grad.addColorStop(1, '#150a06');
  c.fillStyle = grad; c.beginPath(); c.arc(48, 48, 46, 0, TAU); c.fill();
  c.fillStyle = '#07030a'; c.beginPath(); c.arc(48, 48, 17, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.95)'; c.beginPath(); c.arc(60, 34, 8, 0, TAU); c.fill();
  c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.arc(37, 62, 4, 0, TAU); c.fill();
  const irisTex = new THREE.CanvasTexture(ic); irisTex.minFilter = THREE.LinearFilter; irisTex.generateMipmaps = false;
  const irisMat = new THREE.MeshBasicMaterial({ map: irisTex, transparent: true, depthWrite: false });
  const irisGeo = new THREE.CircleGeometry(0.0205, 22);
  const eyeY = 0.012, ex = 0.078;
  const lashMat = flat(0x140a14);
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const eye = group(head, `Eye.${k}`, [s * ex, HC + eyeY, surf(ex, eyeY) - 0.012], [0, s * 0.3, 0]);
    mesh(SPH, M.sclera, eye, `Sclera.${k}`, null, [0.036, 0.026, 0.02]);
    const pupil = group(eye, `Pupil.${k}`, [0, 0, 0.0204]);
    mesh(irisGeo, irisMat, pupil, `Iris.${k}`);
    const lid = group(eye, `Lid.${k}`, [0, 0.026, 0]);
    mesh(SPH, M.skin, lid, `LidMesh.${k}`, [0, -0.03, 0.001], [0.0395, 0.03, 0.0245]);
    mesh(SPH, lashMat, lid, `Lash.${k}`, [0, -0.0585, 0.0195], [0.034, 0.0038, 0.006]);
    // brow: a tapered arch, thicker toward the nose
    const bx = s * 0.082, by = 0.07;
    const arch = new THREE.QuadraticBezierCurve3(V3([-s * 0.034, -0.004, 0]), V3([0, 0.012, 0.004]), V3([s * 0.038, -0.006, 0]));
    const brow = mesh(new THREE.TubeGeometry(arch, 10, 0.0085, 6, false), M.hair, head, `Brow.${k}`, [bx, HC + by, surf(bx, by) + 0.004], null, [0, s * 0.3, 0]);
    brow.userData.base = [bx, HC + by, surf(bx, by) + 0.004];
    // blush
    const cx = s * 0.125, cy = -0.062;
    mesh(SPH, flat(0xff6e8f, 0.2), head, `Cheek.${k}`, [cx, HC + cy, surf(cx, cy) - 0.002], [0.04, 0.026, 0.008], [0, s * Math.atan2(cx, surf(cx, cy)) * 0.95, 0]);
  }

  /* mouth: upper + lower lip arcs, a dark opening and teeth that appear when he talks or laughs */
  const mz = surf(0, -0.125) + 0.003;
  const smile = group(head, 'Smile', [0, HC - 0.125, mz], [-0.12, 0, 0]);
  const arcU = 0.56 * Math.PI, arcL = 0.5 * Math.PI;
  mesh(new THREE.TorusGeometry(0.046, 0.0078, 8, 28, arcU), M.lip, smile, 'Lip.Upper', [0, 0.046, 0.002], [1, 1, 0.7], [0, 0, -Math.PI / 2 - arcU / 2]);
  const lower = mesh(new THREE.TorusGeometry(0.05, 0.0098, 8, 28, arcL), M.lip, smile, 'Lip.Lower', [0, 0.05 - 0.012, 0.002], [1, 1, 0.7], [0, 0, -Math.PI / 2 - arcL / 2]);
  lower.userData.base = lower.position.y;
  mesh(new THREE.CircleGeometry(0.04, 20, Math.PI, Math.PI), flat(0x45091f), smile, 'Mouth.Open', [0, -0.003, 0.0005], [1, 0.0001, 1]);
  mesh(new THREE.BoxGeometry(0.052, 0.012, 0.004), flat(0xfffaf0), smile, 'Teeth', [0, -0.011, 0.001], [1, 0.0001, 1]);

  /* ── arms: Shoulder → Elbow → Hand (+ fingers) ── */
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const sh = group(rig, `Shoulder.${k}`, [s * 0.3, 0.272, 0]);
    mesh(SPH, M.kurta, sh, `ShoulderCap.${k}`, [0, 0.004, 0], [0.058, 0.052, 0.058]);       // soft, sits inside the kurta's shoulder line
    mesh(cyl(0.057, 0.05, 0.27, 14), M.kurta, sh, `UpperArm.${k}`, [0, -0.135, 0]);
    const el = group(sh, `Elbow.${k}`, [0, -0.27, 0]);
    mesh(new THREE.TorusGeometry(0.049, 0.011, 8, 18), M.trim, el, `Cuff.${k}`, null, null, [Math.PI / 2, 0, 0]);
    mesh(cyl(0.046, 0.034, 0.245, 14), M.skin, el, `Forearm.${k}`, [0, -0.13, 0]);
    const hand = group(el, `Hand.${k}`, [0, -0.258, 0]);
    mesh(SPH, M.skin, hand, `Palm.${k}`, [0, -0.04, 0.004], [0.04, 0.048, 0.017]);
    const len = [0.07, 0.08, 0.075, 0.06];
    for (let i = 0; i < 4; i++) {
      const f = group(hand, `Finger.${k}.${i}`, [(i - 1.5) * 0.0215 * (s < 0 ? -1 : 1), -0.082, 0.004]);
      mesh(new THREE.CapsuleGeometry(0.0095, len[i] - 0.019, 3, 8), M.skin, f, '', [0, -len[i] / 2, 0]);
    }
    const th = group(hand, `Thumb.${k}`, [s * 0.04, -0.03, 0.01], [0, 0, s * -0.55]);
    mesh(new THREE.CapsuleGeometry(0.0105, 0.04, 3, 8), M.skin, th, '', [0, -0.026, 0]);
    if (s < 0) group(hand, 'Hold.L', [0, -0.05, 0.03]);
  }

  group(rig, 'ScarfTail', [0, 0.07, 0]);        // kept for the swing animation (the lanyard sways with it in a Blender model)

  /* ── the diya (festival lamp) — rides above the left palm ── */
  const diya = group(rig, 'Diya');
  mesh(new THREE.SphereGeometry(0.062, 18, 10, 0, TAU, Math.PI / 2, Math.PI / 2), M.bowl, diya, 'Bowl', [0, 0.012, 0], [1, 0.6, 1]);
  mesh(new THREE.CircleGeometry(0.058, 18), flat(0xffb347), diya, 'Oil', [0, 0.0125, 0], null, [-Math.PI / 2, 0, 0]);
  mesh(new THREE.PlaneGeometry(0.15, 0.23), flameMat, diya, 'Flame', [0, 0.12, 0.01]).renderOrder = 5;
  mesh(new THREE.PlaneGeometry(0.5, 0.5), haloMat, diya, 'Halo', [0, 0.12, 0]).renderOrder = 4;

  /* ── the stage ring he stands on ── */
  mesh(new THREE.PlaneGeometry(2.4, 0.62), ringMat, root, 'Platform', [0, -0.93, 0]).renderOrder = 1;

  rig.scale.setScalar(0.92);
  return root;
}

/* ───────────── poses (joint targets, radians) ───────────── */
const CH = ['sRx', 'sRz', 'eRx', 'eRz', 'sLx', 'sLz', 'eLx', 'eLz'];
const HOLD = { sLx: -0.42, sLz: -0.13, eLx: -1.18, eLz: 0 };           // left hand cradles the diya
const POSE = {
  idle: { sRx: 0.04, sRz: 0.1, eRx: -0.22, eRz: 0, ...HOLD },
  wave: { sRx: 0, sRz: 2.5, eRx: 0, eRz: 0, ...HOLD },
  present: { sRx: 0.04, sRz: 0.1, eRx: -0.22, eRz: 0, sLx: -0.1, sLz: -1.3, eLx: -0.08, eLz: -0.1 },
  cheer: { sRx: 0, sRz: 2.8, eRx: 0, eRz: 0, sLx: 0, sLz: -2.8, eLx: 0, eLz: 0 }
};
// finger curl per mood: [right hand, left hand]  (0 = open, 1 = closed fist)
const CURL = { idle: [0.35, 0.7], wave: [0.06, 0.7], present: [0.3, 0.12], cheer: [0.1, 0.1] };

/* ───────────── controller ───────────── */
export function createGuide(S, model) {
  const root = model || buildProcedural();
  const R = {};
  const dummy = () => new THREE.Object3D();
  for (const n of NAMES) R[n] = root.getObjectByName(n) || dummy();   // nodes missing from a Blender export are simply ignored
  const flame = root.getObjectByName('Flame');

  const J = {}, V = {};
  for (const k of CH) { J[k] = POSE.idle[k]; V[k] = 0; }
  const curl = [0.35, 0.7];
  const A = {
    mood: 'idle', speak: 0, mouth: 0, mouthT: 0, blink: 2.2, blinkP: 0, surprise: 0,
    yaw: 0, pitch: 0, gx: 0, gy: 0, lean: 0,
    enter: -1, jumpY: 0, jumpV: 0, jumpT: 0.6, squash: 0, ripple: -1, happy: 0, hidden: true, t: 0, landed: false,
    wander: { t: 0, x: 0, y: 0 }, tmp: new THREE.Vector3()
  };
  root.visible = false;
  const api = { group: root, rig: R, on: {} };

  api.setMood = (m) => { if (POSE[m]) A.mood = m; };
  api.speak = (sec = 1.6) => { A.speak = Math.max(A.speak, sec); };
  api.enter = () => { A.hidden = false; A.enter = 0; A.landed = false; root.visible = true; };
  api.show = () => { A.hidden = false; A.enter = 9; root.visible = true; };
  api.poke = () => { A.surprise = 1; A.happy = 1.6; A.jumpV = Math.max(A.jumpV, 3.2); A.speak = Math.max(A.speak, 1.2); api.on.burst?.(); };
  api.land = () => { A.squash = 1; A.ripple = 0; };
  api.cheer = () => { A.happy = 2.4; A.jumpV = 4.2; api.on.burst?.(true); };
  api.mood = () => A.mood;

  const lerpPose = (dt, osc) => {
    const p = POSE[A.mood];
    for (const k of CH) {
      let tgt = p[k];
      if (osc) {
        if (A.mood === 'wave') { if (k === 'eRz') tgt += Math.sin(A.t * 10) * 0.55; if (k === 'sRz') tgt += Math.sin(A.t * 10) * 0.05; }
        if (A.mood === 'cheer' || A.happy > 0.4) {
          const w = Math.sin(A.t * 8.5) * 0.16;
          if (k === 'sRz') tgt = Math.max(tgt, 2.5) + w;
          if (k === 'sLz') tgt = Math.min(tgt, -2.5) - w;
        }
        if (A.mood === 'idle' && k === 'sRz') tgt += Math.sin(A.t * 1.3) * 0.02;
      }
      if (S.motion) {
        const a = (tgt - J[k]) * 150 - V[k] * 15;      // slightly under-damped spring → a lively overshoot
        V[k] += a * dt; J[k] += V[k] * dt;
      } else { J[k] = tgt; V[k] = 0; }
    }
    const c = CURL[A.mood] || CURL.idle;
    curl[0] = damp(curl[0], c[0], 10, dt); curl[1] = damp(curl[1], c[1], 10, dt);
  };

  api.update = (dt, info) => {
    if (A.hidden) return;
    A.t += dt;
    const t = A.t, mo = S.motion;
    A.gx = info.gx; A.gy = info.gy;

    A.speak = Math.max(0, A.speak - dt);
    A.happy = Math.max(0, A.happy - dt);
    A.surprise = Math.max(0, A.surprise - dt * 1.6);

    /* intro drop + landing squash */
    let drop = 0;
    if (A.enter >= 0 && A.enter < 5) {
      A.enter += dt;
      const u = A.enter / 1.15;
      if (u < 0.5) drop = 1 - (u / 0.5) ** 2;
      else if (u < 0.74) drop = 0.14 * Math.sin(Math.PI * (u - 0.5) / 0.24);
      if (u >= 0.5 && !A.landed) { A.landed = true; api.land(); api.on.burst?.(); }
      if (u > 1.2) A.enter = 9;
    }

    /* jumps (cheer + poke) */
    if (A.mood === 'cheer' && A.enter >= 5 && A.jumpY <= 0.001) { A.jumpT -= dt; if (A.jumpT < 0) { A.jumpV = 3.6; A.jumpT = 1.15; } }
    if (mo) {
      A.jumpV -= 22 * dt; A.jumpY += A.jumpV * dt;
      if (A.jumpY < 0) { if (A.jumpV < -1.5) api.land(); A.jumpY = 0; A.jumpV = 0; }
    } else { A.jumpY = 0; A.jumpV = 0; }
    A.squash = Math.max(0, A.squash - dt * 4.2);
    const sq = Math.sin(Math.PI * Math.min(1, (1 - A.squash))) * A.squash;
    if (A.ripple >= 0) { A.ripple += dt * 1.5; if (A.ripple > 1) A.ripple = -1; }

    /* body: breathing, weight shift, lean into motion */
    const breath = mo ? Math.sin(t * 2.1) * 0.01 : 0;
    A.lean = damp(A.lean, clamp(info.vx * 0.05, -0.28, 0.28), 8, dt);
    const sy = 1 + breath - sq * 0.16 + clamp(A.jumpV, -4, 4) * 0.01, sx = 1 - breath * 0.5 + sq * 0.1;
    R.Rig.scale.set(0.92 * sx, 0.92 * sy, 0.92 * sx);
    R.Rig.position.y = drop * 3.4 + A.jumpY + breath * 0.25;
    R.Rig.rotation.z = -A.lean + (mo ? Math.sin(t * 0.8) * 0.014 : 0);
    R.Rig.rotation.y = damp(R.Rig.rotation.y, clamp(S.tilt.x * 0.2 + A.yaw * 0.2, -0.3, 0.3), 3, dt);
    R.Body.scale.set(1 + breath * 0.5, 1, 0.64 * (1 + breath * 1.2));

    /* gaze: follow the last touch / mouse / tilt; wander when nobody is interacting */
    let tx, ty;
    if (S.pointer.s > 0.02 || Math.abs(S.tilt.x) > 0.05) {
      tx = clamp((S.pointer.x - A.gx) * 0.2 + S.tilt.x * 0.4, -1, 1);
      ty = clamp(-(S.pointer.y - A.gy) * 0.16 - S.tilt.y * 0.25, -0.8, 0.8);
    } else {
      A.wander.t -= dt;
      if (A.wander.t < 0) { A.wander.t = 1.6 + Math.random() * 2.4; A.wander.x = (Math.random() - 0.5) * 1.0; A.wander.y = (Math.random() - 0.4) * 0.45; }
      tx = A.wander.x; ty = A.wander.y;
    }
    if (!mo) { tx = 0; ty = 0; }
    A.yaw = damp(A.yaw, tx, 4, dt);
    A.pitch = damp(A.pitch, ty, 4, dt);
    R.Head.rotation.y = A.yaw * 0.55;
    R.Head.rotation.x = -A.pitch * 0.3 + (A.speak > 0 ? Math.sin(t * 9) * 0.025 : 0) - (A.happy > 0 ? 0.07 : 0);
    R.Head.rotation.z = (mo ? Math.sin(t * 0.9) * 0.02 : 0) - A.lean * 0.4 + (A.speak > 0 ? Math.sin(t * 5.2) * 0.025 : 0);
    R.Head.position.y = 0.44 + breath * 0.8;
    const lookX = clamp((tx - A.yaw) * 0.012 + tx * 0.006, -0.011, 0.011), lookY = clamp(ty * 0.01, -0.008, 0.008);
    for (const k of ['L', 'R']) { R[`Pupil.${k}`].position.x = lookX; R[`Pupil.${k}`].position.y = lookY; }

    /* blinking (+ squinting "happy" eyes when laughing) */
    A.blink -= dt;
    if (A.blink < 0 && mo) { A.blinkP = 1; A.blink = 2.4 + Math.random() * 3.2; if (Math.random() < 0.18) A.blink = 0.28; }
    A.blinkP = Math.max(0, A.blinkP - dt * 7);
    const shut = Math.max(Math.sin(Math.PI * (1 - A.blinkP)) * (A.blinkP > 0 ? 1 : 0), A.happy > 0 ? 0.55 : 0);
    const lid = clamp(0.15 + shut * 0.85 - A.surprise * 0.13, 0.02, 1);
    R['Lid.L'].scale.y = lid; R['Lid.R'].scale.y = lid;

    /* mouth: talks in rhythm while speaking, big laugh when happy */
    const talk = A.speak > 0 ? 0.2 + 0.5 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 5.1)) : 0;
    A.mouthT = Math.max(talk, A.happy > 0 ? 0.9 : 0, A.surprise * 0.8);
    A.mouth = damp(A.mouth, A.mouthT, 22, dt);
    R['Mouth.Open'].scale.set(1 + A.mouth * 0.25, Math.max(0.0001, A.mouth * 1.6), 1);
    R.Teeth.scale.set(1, clamp((A.mouth - 0.22) * 3, 0.0001, 1), 1);
    const lipBase = R['Lip.Lower'].userData.base;
    if (lipBase !== undefined) R['Lip.Lower'].position.y = lipBase - A.mouth * 0.03;
    R.Smile.scale.x = 1 + A.happy * 0.14 + A.mouth * 0.05;
    const browUp = A.happy > 0 ? 0.008 : A.surprise * 0.012 + (A.speak > 0 ? 0.002 : 0);
    for (const k of ['L', 'R']) {
      const b = R[`Brow.${k}`]; const base = b.userData.base;
      if (base) b.position.y = damp(b.position.y, base[1] + browUp + (mo ? Math.sin(t * 0.7 + (k === 'L' ? 0 : 1)) * 0.0007 : 0), 14, dt);
    }

    /* arms + hands */
    lerpPose(dt, mo);
    R['Shoulder.R'].rotation.set(J.sRx, 0, J.sRz);
    R['Elbow.R'].rotation.set(J.eRx, 0, J.eRz);
    R['Shoulder.L'].rotation.set(J.sLx, 0, J.sLz);
    R['Elbow.L'].rotation.set(J.eLx, 0, J.eLz);
    for (let i = 0; i < 4; i++) {
      R[`Finger.R.${i}`].rotation.x = -curl[0] * (1.15 + i * 0.07);
      R[`Finger.L.${i}`].rotation.x = -curl[1] * (1.15 + i * 0.07);
    }
    R['Thumb.R'].rotation.x = -curl[0] * 0.5; R['Thumb.L'].rotation.x = -curl[1] * 0.5;
    R.ScarfTail.rotation.z = (mo ? Math.sin(t * 2.1) * 0.04 : 0) + A.lean * 1.2 + A.jumpV * 0.03;

    /* diya rides above the left palm */
    R.Rig.updateMatrixWorld(true);
    R['Hold.L'].getWorldPosition(A.tmp);
    R.Rig.worldToLocal(A.tmp);
    R.Diya.position.set(A.tmp.x, A.tmp.y + 0.005, A.tmp.z);
    R.Diya.rotation.z = A.lean * 0.5;
    if (flame) {
      flameMat.uniforms.uTime.value = t;
      flameMat.uniforms.uPow.value = S.q.fx ? 1 : 0.8;
      haloMat.uniforms.uPow.value = 0.85 + (mo ? Math.sin(t * 7) * 0.12 : 0);
    }
    ringMat.uniforms.uTime.value = t;
    ringMat.uniforms.uPulse.value = A.ripple;
  };

  return api;
}
