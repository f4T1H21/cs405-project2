// Game cameras, all driven by our own cubic Bézier code (S2). Every curve advances by REAL time:
// t += realDt / T, so the cameras keep moving (and settle) while the game clock is frozen.
//   intro   (S2a) two C1 chains (position, look-at) of 3 cubic segments, 6 s, ending exactly at the chase pose
//   chase   (S2b) a chain of 0.25 s segments; each starts where the camera is, with its velocity
//                 (P1 = P0 + v T/3), and ends at the predicted chase point with the ship's velocity (P2 = P3 - v T/3)
//   cockpit (S2c) key C: a 1 s cubic defined in the SHIP'S LOCAL FRAME, so its end point moves with the ship;
//                 then the camera is rigidly attached to an empty node in the hull. C again flies back out.
import * as THREE from 'three/webgpu';
import { Segment, C1Chain } from './bezier.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const CHASE_OFFSET = v3(0, 2.6, 10);       // behind and above the ship
export const LOOK_OFFSET = v3(0, 0.6, -14);       // a point ahead of the ship
const CHASE_T = 0.25, SWITCH_T = 1.0;
// Orientation during the C and God-mode transitions: quaternion slerp whose parameter is itself a cubic
// Bezier of the curve's t, with control values (0, 0, 1, 1): B(t) = 3t^2(1-t) + t^3 = 3t^2 - 2t^3.
// Its slope is 0 at both ends, so the view starts and stops turning smoothly.
export const ease = t => t * t * (3 - 2 * t);
export const INTRO_TIME = 6;

// Intro chains, hand-picked control points around the start (ship at the origin, planet far ahead on -z).
// First segment: P0..P3; later segments: (P2, P3), their P1 is the C1 mirror of the previous handle.
// Must-haves: the planet is in frame at the start, and the chain ends at the chase pose.
const INTRO_POS = new C1Chain(
  [v3(70, 35, 140), v3(55, 45, 70), v3(95, 30, -10), v3(60, 18, -70)],
  [[v3(-10, 25, -110), v3(-35, 12, -30)],
   [v3(-6, 5, 30), CHASE_OFFSET]], INTRO_TIME);
const INTRO_LOOK = new C1Chain(
  [v3(0, 0, -7250), v3(0, 200, -5000), v3(1500, 900, -2500), v3(2500, 1100, 600)],   // planet, then a swing toward the star
  [[v3(-20, -10, 60), v3(0, 0, 0)],                                                   // down to the ship
   [v3(0, 0.5, -6), LOOK_OFFSET]], INTRO_TIME);

export function makeCameraRig(camera, ship, cockpitAnchor) {
  const rig = { mode: 'intro', introTime: 0 };
  const posSeg = new Segment(), lookSeg = new Segment(), localSeg = new Segment();
  const camVel = new THREE.Vector3(), lookVel = new THREE.Vector3(), look = new THREE.Vector3();
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), qStart = new THREE.Quaternion();
  const qEnd = new THREE.Quaternion(), dummy = new THREE.Object3D(), invQ = new THREE.Quaternion();

  const chasePoint = out => out.copy(ship.position).add(CHASE_OFFSET);
  const chaseLook = out => out.copy(ship.position).add(LOOK_OFFSET);

  // the orientation the camera has at `pos` looking at `target` (used as a slerp end)
  function lookQuat(pos, target, out) { dummy.position.copy(pos); dummy.up.set(0, 1, 0); dummy.lookAt(target); return out.copy(dummy.quaternion); }

  function startIntro() {
    rig.mode = 'intro'; rig.introTime = 0;
    INTRO_POS.point(0, camera.position);
    INTRO_LOOK.point(0, look);
    camera.lookAt(look);
  }

  // the chase chain continues from the camera's current position and velocity (C1)
  function startChase(vel = camVel, lvel = lookVel) {
    rig.mode = 'chase';
    camVel.copy(vel); lookVel.copy(lvel);
    posSeg.t = 1; lookSeg.t = 1;                   // "done": the next update builds a new segment from here
  }

  function update(realDt, shipVel) {
    if (rig.mode === 'intro') {
      rig.introTime = Math.min(INTRO_TIME, rig.introTime + realDt);
      const u = rig.introTime / INTRO_TIME;
      INTRO_POS.point(u, camera.position);
      INTRO_LOOK.point(u, look);
      camera.lookAt(look);
      if (u >= 1) {                                // hand over to the chase chain with the intro's end velocity
        INTRO_POS.velocity(1, tmp); INTRO_LOOK.velocity(1, tmp2);
        startChase(tmp, tmp2);
        return 'introDone';
      }
    } else if (rig.mode === 'chase') {
      // A segment rarely ends exactly at the end of a frame. So first spend this frame's time on the current
      // segment, and if it ends inside the frame, start the next one at that moment with the time that is left.
      // (Without this, the left-over part of the frame is lost and the camera stalls briefly every 0.25 s.)
      let rest = realDt;
      if (!posSeg.done()) {
        const use = Math.min(rest, (1 - posSeg.t) * CHASE_T);
        posSeg.advance(use); lookSeg.advance(use); rest -= use;
        posSeg.point(camera.position); posSeg.velocity(camVel);
        lookSeg.point(look); lookSeg.velocity(lookVel);
      }
      if (rest > 1e-6) {
        // New segment: P0 = where the camera is at that moment, v0 = its velocity (P1 = P0 + v0 T/3, C1);
        // P3 = where the chase point will be when the segment ends, v3 = ship velocity (P2 = P3 - v3 T/3).
        // The segment started `rest` seconds ago, so it ends T - rest from now.
        const ahead = CHASE_T - rest;
        chasePoint(tmp).addScaledVector(shipVel, ahead);
        posSeg.set(camera.position, camVel, tmp, shipVel, CHASE_T);
        chaseLook(tmp2).addScaledVector(shipVel, ahead);
        lookSeg.set(look, lookVel, tmp2, shipVel, CHASE_T);
        posSeg.advance(rest); lookSeg.advance(rest);
        posSeg.point(camera.position); posSeg.velocity(camVel);
        lookSeg.point(look); lookSeg.velocity(lookVel);
      }
      camera.lookAt(look);
    } else if (rig.mode === 'toCockpit' || rig.mode === 'toChase') {
      localSeg.advance(realDt);
      localSeg.point(tmp);
      camera.position.copy(ship.localToWorld(tmp));   // local frame -> world: the end point moves with the ship
      if (rig.mode === 'toCockpit') cockpitAnchor.getWorldQuaternion(qEnd);
      else lookQuat(chasePoint(tmp2), chaseLook(look), qEnd);
      const s = ease(localSeg.t);                    // the turn follows a 1D cubic Bezier of the same t
      camera.quaternion.slerpQuaternions(qStart, qEnd, s);          // shortest arc (sign check inside)
      if (localSeg.done()) {
        if (rig.mode === 'toCockpit') rig.mode = 'cockpit';
        else { chaseLook(look); startChase(shipVel, shipVel); }
      }
    }
    if (rig.mode === 'cockpit') {                  // rigidly attached: copy the anchor's world pose
      cockpitAnchor.getWorldPosition(camera.position);
      cockpitAnchor.getWorldQuaternion(camera.quaternion);
    }
    return null;
  }

  // key C: start a transition curve in the ship's local frame
  function toggleView(shipVel) {
    let from;
    if (rig.mode === 'chase' || rig.mode === 'toChase') from = 'chase';
    else if (rig.mode === 'cockpit' || rig.mode === 'toCockpit') from = 'cockpit';
    else return;
    ship.updateMatrixWorld(true);
    const p0 = ship.worldToLocal(camera.position.clone());          // camera position in ship coordinates
    // v0 = the camera's current velocity in the ship's frame, so the new curve continues C1 (P1 = P0 + v0 T/3):
    //   chase: world velocity relative to the ship, turned into the ship's frame (the ship only rolls)
    //   mid-transition (C pressed again): the local curve's own velocity, already in ship coordinates
    //   cockpit: rigidly attached, so it does not move relative to the ship (v0 = 0)
    let v0;
    if (rig.mode === 'chase') {
      invQ.copy(ship.quaternion).invert();
      v0 = camVel.clone().sub(shipVel).applyQuaternion(invQ);
    } else if (rig.mode === 'toCockpit' || rig.mode === 'toChase') v0 = localSeg.velocity(new THREE.Vector3());
    else v0 = new THREE.Vector3();
    const p3 = from === 'chase' ? cockpitAnchor.position.clone() : CHASE_OFFSET.clone();
    localSeg.set(p0, v0, p3, new THREE.Vector3(), SWITCH_T);
    qStart.copy(camera.quaternion);
    rig.mode = from === 'chase' ? 'toCockpit' : 'toChase';
  }

  // where the game camera wants to be right now (God mode flies back here)
  function targetPose(pos, quat) {
    if (rig.mode === 'cockpit' || rig.mode === 'toCockpit') {
      cockpitAnchor.getWorldPosition(pos); cockpitAnchor.getWorldQuaternion(quat);
    } else {
      chasePoint(pos); lookQuat(pos, chaseLook(look), quat);
    }
  }
  // after God mode has flown back: continue in the same view, at rest
  function resume() {
    if (rig.mode === 'cockpit' || rig.mode === 'toCockpit') rig.mode = 'cockpit';
    else { chaseLook(look); startChase(new THREE.Vector3(), new THREE.Vector3()); }
  }

  const label = () => ({ intro: 'intro fly-in', chase: 'chase camera', toCockpit: '→ cockpit', cockpit: 'cockpit view',
                         toChase: '→ chase' })[rig.mode] || rig.mode;
  return Object.assign(rig, { startIntro, update, toggleView, targetPose, resume, label });
}
