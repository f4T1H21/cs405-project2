// The asteroid field (G3) drawn with instancing (further technique): 3 InstancedMeshes, one per base rock
// shape, 40 asteroids in total. Each instance has its own matrix (position, tumble rotation, non-uniform
// scale) and its own colour, both read on the GPU by instance index: one draw call per shape.
import * as THREE from 'three/webgpu';
import { colourTexture, dataTexture } from './textures.js';

export const COUNT = 40;
const SHAPES = 3;
const FIRST = 100, LAST = 6500;                    // from 100 m ahead of the start to the win sphere (z = -6500)
const SLOT = (LAST - FIRST) / COUNT;               // 160 m per bin
const HALF_W = 30, HALF_H = 20;                    // corridor 60 x 40 m
const SEED = 405;

// mulberry32, from the Week 9 race lib.js: the same numbers on every run and laptop (repeatable video / demo)
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 3D value noise, from the Week 9 race lib.js: random values on an integer grid, blended with
// smoothstep weights by trilinear interpolation of the 8 corners of the cube around the point.
function noise3(seed) {
  const R = rng(seed), H = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) H[i] = R();
  const hash = (x, y, z) => H[((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 4095];
  const smooth = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  return (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const fx = smooth(x - X), fy = smooth(y - Y), fz = smooth(z - Z);
    const z0 = lerp(lerp(hash(X, Y, Z), hash(X + 1, Y, Z), fx), lerp(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), fx), fy);
    const z1 = lerp(lerp(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), fx), lerp(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), fx), fy);
    return lerp(z0, z1, fz);
  };
}

// A lumpy rock: a low-poly sphere (built-in UVs kept, T1) displaced along its normal, p' = p + h(p) n (Week 7).
// h is computed from the unit DIRECTION, so the duplicated seam and pole vertices (same direction) move
// together and no crack opens. Then normalised so the largest radius is exactly 1 (collision radius rule).
function rockGeometry(seed) {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const n3 = noise3(seed), pos = geo.attributes.position, v = new THREE.Vector3();
  let maxR = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const h = 1 + 0.35 * (n3(v.x * 2.2 + 10, v.y * 2.2, v.z * 2.2) - 0.5)
                + 0.12 * (n3(v.x * 6 + 3, v.y * 6, v.z * 6) - 0.5);
    v.multiplyScalar(h);
    pos.setXYZ(i, v.x, v.y, v.z);
    maxR = Math.max(maxR, h);
  }
  geo.scale(1 / maxR, 1 / maxR, 1 / maxR);
  geo.computeVertexNormals();                      // area-weighted vertex normals (Week 6)
  return geo;
}

export function makeAsteroids(scene) {
  const colour = colourTexture('textures/rock_boulder_dry_diff_1k.jpg', true);   // T1: sRGB colour map (Poly Haven Rock Boulder Dry)
  const normal = dataTexture('textures/rock_boulder_dry_nor_gl_1k.jpg', true);  // T4: linear normal map, OpenGL convention
  const mat = new THREE.MeshStandardNodeMaterial({ map: colour, normalMap: normal, roughness: 0.95, metalness: 0 });
  const perShape = Math.ceil(COUNT / SHAPES);
  const meshes = [];
  for (let k = 0; k < SHAPES; k++) {
    const mesh = new THREE.InstancedMesh(rockGeometry(11 + k * 7), mat, perShape);
    mesh.frustumCulled = false;                    // one bounding sphere for all instances would be wrong as they move
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    meshes.push(mesh);
  }

  const rocks = [];
  for (let i = 0; i < COUNT; i++) rocks.push({
    mesh: meshes[i % SHAPES], j: Math.floor(i / SHAPES),
    pos: new THREE.Vector3(), x0: 0, q: new THREE.Quaternion(), axis: new THREE.Vector3(), spin: 0,
    scale: new THREE.Vector3(), r: 1, tint: new THREE.Color(),
    drift: null, alive: true, flash: -1,
  });

  const m = new THREE.Matrix4(), dq = new THREE.Quaternion(), s = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const white = new THREE.Color(1, 1, 1), HOT = new THREE.Color(8, 6, 4), c = new THREE.Color();
  let time = 0;

  // place everything from the same seed: a restart gives the same field (G8 reset)
  function reset() {
    const R = rng(SEED);
    time = 0;
    for (let i = 0; i < COUNT; i++) {
      const a = rocks[i];
      // bins: asteroid i gets a random depth inside its own 160 m slot -> no long empty gaps
      a.pos.set((R() - 0.5) * 2 * HALF_W, (R() - 0.5) * 2 * HALF_H, -(FIRST + (i + R()) * SLOT));
      a.x0 = a.pos.x;
      a.scale.set(2 + 6 * R(), 2 + 6 * R(), 2 + 6 * R());   // radius 2-8 m per axis (base mesh radius is 1)
      a.r = Math.max(a.scale.x, a.scale.y, a.scale.z);       // collision radius = largest axis: encloses the rock
      a.q.setFromEuler(new THREE.Euler(R() * 6.28, R() * 6.28, R() * 6.28));
      a.axis.set(R() - 0.5, R() - 0.5, R() - 0.5).normalize();   // tumble: random unit axis ...
      a.spin = 0.2 + 0.8 * R();                                  // ... and angular speed (rad/s)
      const g = 0.75 + 0.35 * R();
      a.tint.setRGB(g * (0.95 + 0.15 * R()), g, g * (0.85 + 0.15 * R()));   // per-instance colour
      // drift (~30 %): a sideways sine sway x = x0 + A sin(w t + phase), with A <= 30 - |x0| so the rock
      // never leaves the corridor (no wall bounce needed); peak speed A w is 1-3 m/s
      a.drift = null;
      if (R() < 0.3) {
        const A = Math.min(HALF_W - Math.abs(a.x0), 6 + 10 * R());
        if (A > 1.5) a.drift = { A, w: (1 + 2 * R()) / A, phase: R() * 6.28 };
      }
      a.alive = true; a.flash = -1;
      a.mesh.setColorAt(a.j, a.tint);
    }
    for (const mesh of meshes) {
      for (let j = 0; j < mesh.count; j++) mesh.setMatrixAt(j, zero);
      mesh.instanceColor.needsUpdate = true;
    }
    update(0);
  }

  // every frame, on gameDt (freezes in pause and God mode)
  function update(dt) {
    time += dt;
    let colours = false;
    for (const a of rocks) {
      if (!a.alive && a.flash < 0) continue;       // destroyed and finished: stays hidden
      // tumble: q <- dq(axis, spin dt) q, normalised against drift (Week 4: store quaternions)
      dq.setFromAxisAngle(a.axis, a.spin * dt);
      a.q.premultiply(dq).normalize();
      if (a.drift) a.pos.x = a.x0 + a.drift.A * Math.sin(a.drift.w * time + a.drift.phase);
      s.copy(a.scale);
      if (a.flash >= 0) {                          // laser hit: 0.3 s white-hot flash, growing, then hidden
        a.flash += dt;
        const k = Math.min(1, a.flash / 0.3);
        a.mesh.setColorAt(a.j, c.copy(white).lerp(HOT, 1 - k));   // > 1: passes the bloom threshold
        colours = true;
        s.multiplyScalar(1 + 0.5 * k);
        if (k >= 1) { a.flash = -1; a.mesh.setMatrixAt(a.j, zero); continue; }   // zero-scale: hidden
      }
      m.compose(a.pos, a.q, s);
      a.mesh.setMatrixAt(a.j, m);
    }
    for (const mesh of meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      if (colours && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  // laser kill: out of the tests at once, then the flash
  function explode(a) { a.alive = false; a.flash = 0; }
  // collision with the ship: removed at once (no score)
  function remove(a) {
    a.alive = false; a.flash = -1;
    a.mesh.setMatrixAt(a.j, zero);
    a.mesh.instanceMatrix.needsUpdate = true;
  }

  reset();
  return { rocks, meshes, reset, update, explode, remove };
}
