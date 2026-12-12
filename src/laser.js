// The laser (G4): Space fires a thin glowing bolt from the ship's nose, at most 4 shots per second.
// Bolts are a small pool of meshes; their HDR colour (> 1) makes them bloom.
import * as THREE from 'three/webgpu';
import { segmentHitsSphere } from './collision.js';

const COOLDOWN = 0.25;                             // s between shots -> 4 shots/s
const BOLT_SPEED = 600;                            // m/s on top of the ship's speed
const LIFETIME = 1.5;                              // s (range about 1 km)
const POOL = 8;                                    // 1.5 s x 4 shots/s = 6 bolts alive at most

export function makeLaser(scene) {
  const geo = new THREE.CylinderGeometry(0.14, 0.14, 6, 8);
  geo.rotateX(Math.PI / 2);                        // length along z
  const mat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(6, 1.2, 1.0) });   // HDR red
  const bolts = [];
  for (let i = 0; i < POOL; i++) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    scene.add(mesh);
    bolts.push({ mesh, vel: new THREE.Vector3(), age: 0, alive: false });
  }
  let cooldown = 0;
  const A = new THREE.Vector3();

  function reset() { cooldown = 0; for (const b of bolts) { b.alive = false; b.mesh.visible = false; } }

  // called every frame while playing; fires if Space is held and the cooldown has run out
  function trigger(held, dt, nose, shipSpeed) {
    cooldown = Math.max(0, cooldown - dt);
    if (!held || cooldown > 0) return;
    const b = bolts.find(b => !b.alive);
    if (!b) return;
    cooldown = COOLDOWN;
    b.alive = true; b.age = 0;
    b.mesh.position.copy(nose);
    b.vel.set(0, 0, -(shipSpeed + BOLT_SPEED));
    b.mesh.visible = true;
  }

  // move bolts by vel * dt and test each one's segment of travel against every live asteroid.
  // If several are hit in one frame, the first one along the bolt (smallest t) is hit.
  function update(dt, rocks, onHit) {
    for (const b of bolts) {
      if (!b.alive) continue;
      b.age += dt;
      if (b.age > LIFETIME) { b.alive = false; b.mesh.visible = false; continue; }
      A.copy(b.mesh.position);                                  // where it was
      b.mesh.position.addScaledVector(b.vel, dt);               // where it is now (B)
      let best = null, bestT = 2;
      for (const a of rocks) {
        if (!a.alive) continue;
        const t = segmentHitsSphere(A, b.mesh.position, a.pos, a.r);
        if (t >= 0 && t < bestT) { bestT = t; best = a; }
      }
      if (best) { b.alive = false; b.mesh.visible = false; onHit(best); }
    }
  }
  return { reset, trigger, update, bolts };
}
