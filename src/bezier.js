// Cubic Bézier curves, evaluated by us (S2, S4). Week 6: de Casteljau, end tangents, C1 joins.
import * as THREE from 'three/webgpu';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _d = new THREE.Vector3(), _e = new THREE.Vector3();

// de Casteljau: lerp neighbours with the same t three times (6 lerps) -> the point P(t).
export function bezier3(P0, P1, P2, P3, t, out) {
  _a.lerpVectors(P0, P1, t); _b.lerpVectors(P1, P2, t); _c.lerpVectors(P2, P3, t);   // level 1
  _d.lerpVectors(_a, _b, t); _e.lerpVectors(_b, _c, t);                               // level 2
  return out.lerpVectors(_d, _e, t);                                                  // level 3
}

// Derivative with respect to t: P'(t) = 3[(1-t)^2 (P1-P0) + 2t(1-t)(P2-P1) + t^2 (P3-P2)].
// Velocity in m/s is P'(t) / T when t = time / T.
export function bezier3Deriv(P0, P1, P2, P3, t, out) {
  const u = 1 - t;
  _a.subVectors(P1, P0).multiplyScalar(3 * u * u);
  _b.subVectors(P2, P1).multiplyScalar(6 * t * u);
  _c.subVectors(P3, P2).multiplyScalar(3 * t * t);
  return out.copy(_a).add(_b).add(_c);
}

// One cubic segment driven by time: t += dt / T (never a fixed step per frame).
export class Segment {
  constructor() {
    this.P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.T = 1; this.t = 1;
  }
  // Start at position p0 moving with velocity v0, arrive at p3 moving with velocity v3, in T seconds.
  //   P1 = P0 + v0 T/3,   P2 = P3 - v3 T/3     (from P'(0) = 3(P1 - P0), P'(1) = 3(P3 - P2), velocity = P'/T)
  set(p0, v0, p3, v3, T) {
    const [P0, P1, P2, P3] = this.P;
    P0.copy(p0); P3.copy(p3);
    P1.copy(p0).addScaledVector(v0, T / 3);
    P2.copy(p3).addScaledVector(v3, -T / 3);
    this.T = T; this.t = 0;
    return this;
  }
  advance(dt) { this.t = Math.min(1, this.t + dt / this.T); return this.t; }
  done() { return this.t >= 1; }
  point(out) { const [P0, P1, P2, P3] = this.P; return bezier3(P0, P1, P2, P3, this.t, out); }
  velocity(out) {                                  // m/s
    const [P0, P1, P2, P3] = this.P;
    return bezier3Deriv(P0, P1, P2, P3, this.t, out).divideScalar(this.T);
  }
}

// A piecewise cubic chain with C1 joins (S2a intro). Give P0..P3 of the first segment and (P2, P3) of
// each later one; each later P1 is filled in as the mirror of the previous handle: Q1 = 2 P3 - P2.
// All segments have the same duration, so equal tangents also mean equal velocities (C1, Week 6).
export class C1Chain {
  constructor(first, rest, duration) {
    this.segs = [first.map(p => p.clone())];
    for (const [Q2, Q3] of rest) {
      const prev = this.segs[this.segs.length - 1];
      const Q0 = prev[3].clone();
      const Q1 = prev[3].clone().multiplyScalar(2).sub(prev[2]);   // C1: Q1 - Q0 = P3 - P2
      this.segs.push([Q0, Q1, Q2.clone(), Q3.clone()]);
    }
    this.duration = duration;                      // whole chain, seconds
  }
  // u in [0, 1] over the whole chain -> segment k and its local t
  locate(u) {
    const n = this.segs.length, x = Math.min(u, 1) * n;
    const k = Math.min(n - 1, Math.floor(x));
    return [this.segs[k], x - k];
  }
  point(u, out) { const [s, t] = this.locate(u); return bezier3(s[0], s[1], s[2], s[3], t, out); }
  velocity(u, out) {                               // m/s: each segment lasts duration / n seconds
    const [s, t] = this.locate(u);
    return bezier3Deriv(s[0], s[1], s[2], s[3], t, out).divideScalar(this.duration / this.segs.length);
  }
}
