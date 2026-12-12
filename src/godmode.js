// God mode (S4). G freezes the game clock (gameDt = 0; the render loop keeps running) and hands the
// camera to the player. Free camera adapted from the Week 9 race CameraRig (startFree / turnFree / updateFree):
// drag to look (yaw, pitch), W A S D move, Q / E down / up, Shift faster. G again flies back to the game
// camera along a 1.5 s cubic Bézier that starts with the free camera's current velocity (P1 = P0 + v T/3),
// while the view turns by quaternion slerp; then the game resumes. (The race game snaps back; this is new.)
import * as THREE from 'three/webgpu';
import { Segment } from './bezier.js';
import { ease } from './cameras.js';

const RETURN_T = 1.5;

export function makeGodMode(camera, canvas) {
  const god = { active: false, returning: false };
  let yaw = 0, pitch = 0, dragging = false, lx = 0, ly = 0;
  const prev = new THREE.Vector3(), vel = new THREE.Vector3(), seg = new Segment();
  const qStart = new THREE.Quaternion(), qEnd = new THREE.Quaternion();
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), move = new THREE.Vector3();

  canvas.addEventListener('pointerdown', e => {
    if (!god.active || god.returning) return;
    dragging = true; lx = e.clientX; ly = e.clientY; canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', e => {
    if (!dragging) return;
    yaw -= (e.clientX - lx) * 0.004;
    pitch = THREE.MathUtils.clamp(pitch - (e.clientY - ly) * 0.004, -1.5, 1.5);   // never straight up/down
    lx = e.clientX; ly = e.clientY;
  });
  canvas.addEventListener('pointerup', () => { dragging = false; });

  function enter() {                               // keep the current view: yaw and pitch from it
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    yaw = Math.atan2(dir.x, dir.z);
    pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    prev.copy(camera.position); vel.set(0, 0, 0);
    god.active = true; god.returning = false;
  }

  // G again: one cubic from here (with our velocity) to the game camera's pose, at rest there
  function startReturn(targetPos, targetQuat) {
    seg.set(camera.position, vel, targetPos, new THREE.Vector3(), RETURN_T);
    qStart.copy(camera.quaternion); qEnd.copy(targetQuat);
    god.returning = true; dragging = false;
  }

  // every frame on REAL time (the game clock is 0); returns true when the return flight has ended
  function update(realDt, key) {
    if (god.returning) {
      seg.advance(realDt);
      seg.point(camera.position);
      camera.quaternion.slerpQuaternions(qStart, qEnd, ease(seg.t));   // cubic Bezier easing of t, as in cameras.js
      if (seg.done()) { god.active = false; god.returning = false; return true; }
      return false;
    }
    fwd.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    right.set(-Math.cos(yaw), 0, Math.sin(yaw));
    const speed = (key.Shift ? 60 : 15) * realDt;  // 15 m/s, Shift 60 m/s
    move.set(0, 0, 0);
    if (key.w) move.add(fwd);
    if (key.s) move.sub(fwd);
    if (key.d) move.add(right);
    if (key.a) move.sub(right);
    if (key.e) move.y += 1;
    if (key.q) move.y -= 1;
    camera.position.addScaledVector(move, speed);
    camera.lookAt(camera.position.clone().add(fwd));
    if (realDt > 0) vel.subVectors(camera.position, prev).divideScalar(realDt);   // for P1 of the return curve
    prev.copy(camera.position);
    return false;
  }
  return Object.assign(god, { enter, startReturn, update });
}
