import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  "Tantu" — the festival guide. A friendly little human character who lives in the
//  shared canvas, glides from page to page, waves hello, points things out, laughs
//  when you tap him and cheers at the finish line.
//
//  He is built procedurally (a handful of soft clay shapes, ~40 draw calls' worth of
//  geometry, no textures to download) so the page works today. Every part has a
//  stable NAME (Head, Eye.L, Shoulder.R, Hand.L …). When a Blender-made model is
//  ready, export it as GLB using the same node names and pass it to `bind()` —
//  the animation below drives whatever it finds by name (see README → "Blender").
// ─────────────────────────────────────────────────────────────────────────────

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

/* ───────────── "clay" material: soft half-lambert + warm bounce + cool rim ───────────── */
const clayVert = /* glsl */ `
varying vec3 vN;
void main(){
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;
const clayFrag = /* glsl */ `
uniform vec3 uCol, uShade, uRim;
uniform float uAmt;
varying vec3 vN;
void main(){
  vec3 n = normalize(vN);
  vec3 L = normalize(vec3(-.5, .75, .55));
  float t = smoothstep(.1, .95, dot(n, L) * .5 + .5);
  vec3 c = mix(uShade, uCol, t);
  c += uRim * pow(1. - clamp(n.z, 0., 1.), 2.4) * .55;                       // cool rim light
  c += vec3(1., .24, .6) * .10 * clamp(dot(n, normalize(vec3(.8, -.5, .3))), 0., 1.);   // magenta bounce
  vec3 H = normalize(L + vec3(0., 0., 1.));
  c += pow(max(dot(n, H), 0.), 34.) * .13;                                   // soft sheen
  c += uCol * uAmt;
  gl_FragColor = vec4(c, 1.);
}`;
const clay = (col, shade, rim = 0x9b7bff, amt = 0, side = THREE.FrontSide) => new THREE.ShaderMaterial({
  vertexShader: clayVert, fragmentShader: clayFrag, side,
  uniforms: { uCol: { value: new THREE.Color(col) }, uShade: { value: new THREE.Color(shade) }, uRim: { value: new THREE.Color(rim) }, uAmt: { value: amt } }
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
    vec3 c = vec3(.9) * fill * .16 + vec3(1.) * (ring * .8 + ring2 * .4 + rip * 1.2);
    float edge = smoothstep(1., .86, e);
    c *= edge;
    gl_FragColor = vec4(c, clamp(max(c.r, max(c.g, c.b)) * 1.15, 0., 1.));
  }`
});

/* ───────────── shared geometry ───────────── */
const SPH = new THREE.SphereGeometry(1, 28, 20);
const capsule = (r, len) => new THREE.CapsuleGeometry(r, len, 6, 14);

const NAMES = [
  'Rig', 'Body', 'Head', 'Eye.L', 'Eye.R', 'Pupil.L', 'Pupil.R', 'Brow.L', 'Brow.R', 'Smile', 'Mouth.Open',
  'Shoulder.L', 'Shoulder.R', 'Elbow.L', 'Elbow.R', 'Hand.L', 'Hand.R', 'ScarfTail', 'Diya', 'Platform'
];

/* ───────────── the character ───────────── */
function buildProcedural() {
  const root = new THREE.Group(); root.name = 'Guide';
  const rig = new THREE.Group(); rig.name = 'Rig'; root.add(rig);

  const M = {
    skin: clay(0xcb8d62, 0x7a3d33, 0xffc2a0),
    skinD: clay(0xb87850, 0x6a3030, 0xffc2a0),
    hair: clay(0x2e1d68, 0x0d0626, 0x9b7bff),
    kurta: clay(0x7c5cff, 0x351a96, 0xcdbdff),
    scarf: clay(0xffb347, 0xe0522a, 0xffe2a8),
    scarf2: clay(0xff3d9a, 0x9a0f58, 0xffb0d8),
    pants: clay(0x3b2b88, 0x140c36, 0x7c5cff),
    shoe: clay(0xff3d9a, 0x8a0f4e, 0xffb0d8),
    sclera: clay(0xffffff, 0xcfc8ee, 0xffffff),
    phone: clay(0xff3d9a, 0x8a0f4e, 0xffb0d8),
    bowl: clay(0xe8743b, 0x6c2412, 0xffc79a, 0, THREE.DoubleSide)
  };
  const mesh = (geo, mat, parent, name, pos, scl, rot) => {
    const m = new THREE.Mesh(geo, mat);
    if (name) m.name = name;
    if (pos) m.position.set(...pos);
    if (scl) m.scale.set(...scl);
    if (rot) m.rotation.set(...rot);
    parent.add(m);
    return m;
  };
  const group = (parent, name, pos) => {
    const g = new THREE.Group(); g.name = name; if (pos) g.position.set(...pos); parent.add(g); return g;
  };

  /* legs & shoes */
  for (const s of [-1, 1]) {
    mesh(capsule(0.1, 0.1), M.pants, rig, `Leg.${s < 0 ? 'L' : 'R'}`, [s * 0.15, -0.8, 0]);
    mesh(SPH, M.shoe, rig, `Shoe.${s < 0 ? 'L' : 'R'}`, [s * 0.15, -0.95, 0.07], [0.15, 0.1, 0.22]);
  }

  /* torso (kurta), scarf, badge */
  const body = mesh(SPH, M.kurta, rig, 'Body', [0, -0.38, 0], [0.4, 0.46, 0.34]);
  mesh(new THREE.TorusGeometry(0.31, 0.085, 12, 28), M.scarf, rig, 'Scarf', [0, 0.04, 0.01], [1, 0.9, 1], [Math.PI / 2, 0, 0]);
  const tail = group(rig, 'ScarfTail', [0.17, 0.0, 0.27]);
  mesh(capsule(0.06, 0.2), M.scarf2, tail, '', [0, -0.15, 0], [1, 1, 0.55], [0, 0, 0.1]);

  const bc = document.createElement('canvas'); bc.width = bc.height = 128;
  const b = bc.getContext('2d');
  const bg = b.createLinearGradient(0, 0, 128, 128); bg.addColorStop(0, '#d4ff4f'); bg.addColorStop(1, '#ffb347');
  b.fillStyle = bg; b.beginPath(); b.arc(64, 64, 60, 0, TAU); b.fill();
  b.fillStyle = '#1b0f3d'; b.font = '800 78px Unbounded, "Arial Black", sans-serif'; b.textAlign = 'center'; b.textBaseline = 'middle';
  b.fillText('T', 64, 70);
  const badgeTex = new THREE.CanvasTexture(bc); badgeTex.minFilter = THREE.LinearFilter; badgeTex.generateMipmaps = false;
  mesh(new THREE.CircleGeometry(0.1, 24), new THREE.MeshBasicMaterial({ map: badgeTex }), rig, 'Badge', [-0.1, -0.22, 0.332]);

  /* head (pivot at the neck; the head centre is HC above it) */
  const HC = 0.38, HX = 0.52, HY = 0.47, HZ = 0.47;
  const surf = (x, yRel) => HZ * Math.sqrt(Math.max(0.02, 1 - (x / HX) ** 2 - (yRel / HY) ** 2));
  const head = group(rig, 'Head', [0, 0.12, 0]);
  mesh(SPH, M.skin, head, 'HeadMesh', [0, HC, 0], [HX, HY, HZ]);
  mesh(SPH, M.hair, head, 'Hair', [0, HC + 0.19, -0.12], [0.545, 0.52, 0.54]);
  mesh(SPH, M.hair, head, 'Bun', [0.02, HC + 0.8, -0.1], [0.17, 0.16, 0.17]);                       // top-knot above the headphones
  mesh(SPH, M.hair, head, 'Fringe', [-0.12, HC + 0.285, 0.325], [0.36, 0.12, 0.17], [0, 0, 0.32]);  // side-swept fringe
  mesh(SPH, M.hair, head, 'Fringe2', [0.2, HC + 0.3, 0.29], [0.2, 0.09, 0.15], [0, 0, -0.35]);
  for (const s of [-1, 1]) mesh(SPH, M.skinD, head, `Ear.${s < 0 ? 'L' : 'R'}`, [s * 0.5, HC - 0.02, 0], [0.07, 0.1, 0.08]);

  // headphones — band + cups with a lime glow ring (tech-fest touch)
  const band = mesh(new THREE.TorusGeometry(0.68, 0.04, 10, 36, Math.PI), M.phone, head, 'HeadphoneBand', [0, HC + 0.02, 0]);
  band.scale.set(1, 0.95, 1);
  for (const s of [-1, 1]) {
    const cup = group(head, `Cup.${s < 0 ? 'L' : 'R'}`, [s * 0.64, HC + 0.01, 0]);
    mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 24), M.phone, cup, '', null, null, [0, 0, Math.PI / 2]);
    mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.14, 20), flat(0xd4ff4f), cup, '', null, null, [0, 0, Math.PI / 2]);
  }

  // face
  const ey = -0.03, ex = 0.185;
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const eye = group(head, `Eye.${k}`, [s * ex, HC + ey, surf(ex, ey)]);
    mesh(SPH, M.sclera, eye, `Sclera.${k}`, [0, 0, 0], [0.105, 0.125, 0.06]);
    const pupil = group(eye, `Pupil.${k}`, [0, 0, 0.045]);
    mesh(SPH, flat(0x170c33), pupil, '', [0, 0, 0], [0.07, 0.088, 0.03]);
    mesh(SPH, flat(0xffffff), pupil, '', [0.026, 0.034, 0.03], [0.022, 0.022, 0.01]);
    const bx = s * 0.19, by = 0.115;
    const brow = mesh(capsule(0.014, 0.1), flat(0x180c3a), head, `Brow.${k}`, [bx, HC + by, surf(bx, by) + 0.006], null, [0, 0, Math.PI / 2 - s * 0.12]);
    brow.userData.base = [bx, HC + by, surf(bx, by) + 0.006];
    const cx = s * 0.315, cy = -0.12;
    mesh(SPH, flat(0xff5c8a, 0.42), head, `Cheek.${k}`, [cx, HC + cy, surf(cx, cy) - 0.002], [0.075, 0.047, 0.012], [0, s * Math.atan2(cx, surf(cx, cy)) * 0.9, 0]);
  }
  mesh(SPH, M.skinD, head, 'Nose', [0, HC - 0.1, surf(0, -0.1) + 0.018], [0.04, 0.036, 0.04]);
  const mouthZ = surf(0, -0.2);
  const open = mesh(new THREE.CircleGeometry(0.075, 22, Math.PI, Math.PI), flat(0x56102f), head, 'Mouth.Open', [0, HC - 0.185, mouthZ + 0.004], [1, 0.0001, 1]);
  open.userData.base = [0, HC - 0.185, mouthZ + 0.004];
  const smile = mesh(new THREE.TorusGeometry(0.085, 0.014, 6, 20, Math.PI), flat(0x3a1226), head, 'Smile', [0, HC - 0.165, mouthZ + 0.008], null, [-0.12, 0, Math.PI]);
  smile.userData.base = [0, HC - 0.165, mouthZ + 0.008];

  /* arms: Shoulder → Elbow → Hand */
  for (const s of [-1, 1]) {
    const k = s < 0 ? 'L' : 'R';
    const sh = group(rig, `Shoulder.${k}`, [s * 0.37, -0.1, 0]);
    mesh(capsule(0.085, 0.13), M.kurta, sh, `UpperArm.${k}`, [0, -0.15, 0]);
    const el = group(sh, `Elbow.${k}`, [0, -0.28, 0]);
    mesh(capsule(0.075, 0.11), M.skin, el, `Forearm.${k}`, [0, -0.14, 0]);
    group(el, `Hand.${k}`, [0, -0.3, 0]);
    mesh(SPH, M.skin, el, `Fist.${k}`, [0, -0.3, 0], [0.1, 0.1, 0.1]);
  }

  /* the diya (festival lamp) — follows the left hand */
  const diya = group(rig, 'Diya');
  mesh(new THREE.SphereGeometry(0.11, 18, 10, 0, TAU, Math.PI / 2, Math.PI / 2), M.bowl, diya, 'Bowl', [0, 0.02, 0], [1, 0.62, 1]);
  mesh(new THREE.CircleGeometry(0.1, 18), flat(0xffb347), diya, 'Oil', [0, 0.021, 0], null, [-Math.PI / 2, 0, 0]);
  mesh(new THREE.PlaneGeometry(0.26, 0.4), flameMat, diya, 'Flame', [0, 0.2, 0.01]).renderOrder = 5;
  mesh(new THREE.PlaneGeometry(0.9, 0.9), haloMat, diya, 'Halo', [0, 0.2, 0]).renderOrder = 4;

  /* the stage ring he stands on */
  const platform = mesh(new THREE.PlaneGeometry(2.6, 0.66), ringMat, root, 'Platform', [0, -1.0, 0]);
  platform.renderOrder = 1;

  rig.scale.setScalar(0.9);
  rig.position.y = -0.05;
  return root;
}

/* ───────────── poses (joint targets, radians) ───────────── */
const CH = ['sRx', 'sRz', 'eRx', 'eRz', 'sLx', 'sLz', 'eLx', 'eLz'];
const HOLD = { sLx: -0.55, sLz: -0.1, eLx: -1.0, eLz: 0 };           // left hand cradles the diya
const POSE = {
  idle: { sRx: 0.05, sRz: 0.17, eRx: -0.3, eRz: 0, ...HOLD },
  wave: { sRx: 0, sRz: 2.45, eRx: 0, eRz: 0, ...HOLD },
  present: { sRx: 0.05, sRz: 0.17, eRx: -0.3, eRz: 0, sLx: -0.12, sLz: -1.3, eLx: -0.1, eLz: -0.12 },
  cheer: { sRx: 0, sRz: 2.75, eRx: 0, eRz: 0, sLx: 0, sLz: -2.75, eLx: 0, eLz: 0 }
};

/* ───────────── controller ───────────── */
export function createGuide(S, model) {
  const root = model || buildProcedural();
  const R = {};
  const dummy = () => new THREE.Object3D();
  for (const n of NAMES) R[n] = root.getObjectByName(n) || dummy();   // missing nodes (e.g. in a Blender export) are simply ignored
  const flame = root.getObjectByName('Flame');

  const J = {}, V = {};
  for (const k of CH) { J[k] = POSE.idle[k]; V[k] = 0; }
  const A = {
    mood: 'idle', speak: 0, mouth: 0, mouthT: 0, blink: 2.2, blinkP: 0, surprise: 0,
    yaw: 0, pitch: 0, gx: 0, gy: 0, lean: 0,
    enter: -1, jumpY: 0, jumpV: 0, jumpT: 0.6, squash: 0, ripple: -1, happy: 0, hidden: true, t: 0,
    wander: { t: 0, x: 0, y: 0 }, tmp: new THREE.Vector3()
  };
  root.visible = false;
  const api = { group: root, rig: R, on: {} };

  api.setMood = (m) => { if (POSE[m]) A.mood = m; };
  api.speak = (sec = 1.6) => { A.speak = Math.max(A.speak, sec); };
  api.enter = () => { A.hidden = false; A.enter = 0; root.visible = true; };
  api.show = () => { A.hidden = false; A.enter = 9; root.visible = true; };
  api.poke = () => { A.surprise = 1; A.happy = 1.6; A.jumpV = Math.max(A.jumpV, 3.2); A.speak = Math.max(A.speak, 1.2); api.on.burst?.(); };
  api.land = () => { A.squash = 1; A.ripple = 0; };
  api.cheer = () => { A.happy = 2.4; A.jumpV = 4.2; api.on.burst?.(true); };
  api.mood = () => A.mood;
  // true while anything on him is moving on its own (speaking, laughing, jumping, waving, dropping in) — the scene renders at full rate then, and at a relaxed rate when he is just breathing
  api.active = () => A.speak > 0 || A.happy > 0 || A.surprise > 0.05 || A.enter < 5 || Math.abs(A.jumpY) > 0.001 || A.squash > 0.01 || A.mood !== 'idle';

  const lerpPose = (dt, osc) => {
    const p = POSE[A.mood];
    for (const k of CH) {
      let tgt = p[k];
      if (osc) {
        if (A.mood === 'wave') { if (k === 'eRz') tgt += Math.sin(A.t * 10) * 0.55; if (k === 'sRz') tgt += Math.sin(A.t * 10) * 0.05; }
        if (A.mood === 'cheer' || A.happy > 0.4) {
          const w = Math.sin(A.t * 8.5) * 0.16;
          if (k === 'sRz') tgt = Math.max(tgt, 2.5) + w; if (k === 'sLz') tgt = Math.min(tgt, -2.5) - w;
        }
        if (A.mood === 'idle' && k === 'sRz') tgt += Math.sin(A.t * 1.3) * 0.03;
      }
      if (S.motion) {
        const a = (tgt - J[k]) * 150 - V[k] * 14;      // slightly under-damped spring → a lively overshoot
        V[k] += a * dt; J[k] += V[k] * dt;
      } else { J[k] = tgt; V[k] = 0; }
    }
  };

  api.update = (dt, info) => {
    if (A.hidden) return;
    A.t += dt;
    const t = A.t, mo = S.motion;
    A.gx = info.gx; A.gy = info.gy;

    // timers
    A.speak = Math.max(0, A.speak - dt);
    A.happy = Math.max(0, A.happy - dt);
    A.surprise = Math.max(0, A.surprise - dt * 1.6);

    /* intro drop + landing squash */
    let drop = 0, sq = 0;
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
    sq = Math.sin(Math.PI * Math.min(1, (1 - A.squash))) * A.squash;
    if (A.ripple >= 0) { A.ripple += dt * 1.5; if (A.ripple > 1) A.ripple = -1; }

    /* body: breathing, sway, lean into motion */
    const breath = mo ? Math.sin(t * 2.3) * 0.014 : 0;
    A.lean = damp(A.lean, clamp(info.vx * 0.05, -0.28, 0.28), 8, dt);
    const sy = 1 + breath - sq * 0.2 + clamp(A.jumpV, -4, 4) * 0.012, sx = 1 - breath * 0.5 + sq * 0.13;
    R.Rig.scale.set(0.9 * sx, 0.9 * sy, 0.9 * sx);
    R.Rig.position.y = -0.05 + drop * 3.4 + A.jumpY + breath * 0.4;
    R.Rig.rotation.z = -A.lean + (mo ? Math.sin(t * 1.1) * 0.012 : 0);
    R.Rig.rotation.y = damp(R.Rig.rotation.y, clamp(S.tilt.x * 0.22 + A.yaw * 0.25, -0.35, 0.35), 3, dt);
    R.Body.scale.set(0.4 * (1 + breath * 0.6), 0.46 * (1 + breath), 0.34 * (1 + breath * 0.6));

    /* gaze: follow the last touch / mouse / tilt; wander when nobody is interacting */
    let tx, ty;
    if (S.pointer.s > 0.02 || Math.abs(S.tilt.x) > 0.05) {
      tx = clamp((S.pointer.x - A.gx) * 0.2 + S.tilt.x * 0.4, -1, 1);
      ty = clamp(-(S.pointer.y - A.gy) * 0.16 - S.tilt.y * 0.25, -0.8, 0.8);
    } else {
      A.wander.t -= dt;
      if (A.wander.t < 0) { A.wander.t = 1.4 + Math.random() * 2.2; A.wander.x = (Math.random() - 0.5) * 1.1; A.wander.y = (Math.random() - 0.4) * 0.5; }
      tx = A.wander.x; ty = A.wander.y;
    }
    if (!mo) { tx = 0; ty = 0; }
    A.yaw = damp(A.yaw, tx, 4.5, dt);
    A.pitch = damp(A.pitch, ty, 4.5, dt);
    R.Head.rotation.y = A.yaw * 0.5;
    R.Head.rotation.x = -A.pitch * 0.32 + (A.speak > 0 ? Math.sin(t * 9) * 0.03 : 0) - (A.happy > 0 ? 0.08 : 0);
    R.Head.rotation.z = Math.sin(t * 0.9) * (mo ? 0.025 : 0) - A.lean * 0.4 + (A.speak > 0 ? Math.sin(t * 5.2) * 0.03 : 0);
    R.Head.position.y = 0.12 + breath * 1.2;
    const lookX = clamp((tx - A.yaw) * 0.05 + tx * 0.03, -0.05, 0.05), lookY = clamp(ty * 0.04, -0.04, 0.04);
    for (const k of ['L', 'R']) { R[`Pupil.${k}`].position.x = lookX; R[`Pupil.${k}`].position.y = lookY; }

    /* blinking (+ squeezed "happy" eyes when laughing) */
    A.blink -= dt;
    if (A.blink < 0 && mo) { A.blinkP = 1; A.blink = 2.4 + Math.random() * 3.2; if (Math.random() < 0.18) A.blink = 0.28; }
    A.blinkP = Math.max(0, A.blinkP - dt * 7);
    const shut = Math.max(Math.sin(Math.PI * (1 - A.blinkP)) * (A.blinkP > 0 ? 1 : 0), A.happy > 0 ? 0.62 : 0);
    const wide = A.surprise * 0.25;
    for (const k of ['L', 'R']) { R[`Eye.${k}`].scale.set(1 + wide * 0.4, Math.max(0.12, 1 - shut * 0.88 + wide), 1); }

    /* mouth: talks in rhythm while speaking, big laugh when happy */
    const talk = A.speak > 0 ? 0.2 + 0.5 * Math.abs(Math.sin(t * 13)) * (0.6 + 0.4 * Math.sin(t * 5.1)) : 0;
    A.mouthT = Math.max(talk, A.happy > 0 ? 0.95 : 0, A.surprise * 0.8);
    A.mouth = damp(A.mouth, A.mouthT, 22, dt);
    R['Mouth.Open'].scale.set(1 + A.mouth * 0.25, Math.max(0.0001, A.mouth * 1.25), 1);
    R.Smile.scale.set(1 + A.happy * 0.12, A.mouth > 0.35 ? 0.0001 : 1, 1);
    const browUp = A.happy > 0 ? 0.045 : A.surprise * 0.05 + (A.speak > 0 ? 0.01 : 0);
    for (const k of ['L', 'R']) {
      const b = R[`Brow.${k}`]; const base = b.userData.base;
      if (base) b.position.y = damp(b.position.y, base[1] + browUp + (mo ? Math.sin(t * 0.7 + (k === 'L' ? 0 : 1)) * 0.003 : 0), 14, dt);
    }

    /* arms */
    lerpPose(dt, mo);
    R['Shoulder.R'].rotation.set(J.sRx, 0, J.sRz);
    R['Elbow.R'].rotation.set(J.eRx, 0, J.eRz);
    R['Shoulder.L'].rotation.set(J.sLx, 0, J.sLz);
    R['Elbow.L'].rotation.set(J.eLx, 0, J.eLz);
    R.ScarfTail.rotation.z = (mo ? Math.sin(t * 2.1) * 0.05 : 0) + A.lean * 1.4 + A.jumpV * 0.04;

    /* diya rides in the left hand */
    R.Rig.updateMatrixWorld(true);
    R['Hand.L'].getWorldPosition(A.tmp);
    R.Rig.worldToLocal(A.tmp);
    R.Diya.position.set(A.tmp.x, A.tmp.y + 0.1, A.tmp.z + 0.02);
    R.Diya.rotation.z = A.lean * 0.5;
    if (flame) {
      flameMat.uniforms.uTime.value = t;
      const p = 1;
      flameMat.uniforms.uPow.value = p; haloMat.uniforms.uPow.value = 0.85 + (mo ? Math.sin(t * 7) * 0.12 : 0);
    }

    ringMat.uniforms.uTime.value = t;
    ringMat.uniforms.uPulse.value = A.ripple;
  };

  return api;
}
