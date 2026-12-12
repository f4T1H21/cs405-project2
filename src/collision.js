// Collision tests, written by us from Week 1 vector algebra (dot product = projection) and Week 4
// bounding spheres. No physics engine.
import * as THREE from 'three/webgpu';

const _ab = new THREE.Vector3(), _ac = new THREE.Vector3(), _q = new THREE.Vector3();

// G5, ship vs asteroid: two spheres overlap when the distance between the centres is less than the
// sum of the radii. Squares on both sides, so no square root:  |c1 - c2|^2 < (r1 + r2)^2
export function spheresHit(c1, r1, c2, r2) {
  const R = r1 + r2;
  return c1.distanceToSquared(c2) < R * R;
}

// G4, laser bolt vs asteroid: the bolt moved from A to B this frame (about 11 m at 60 Hz, more than the
// smallest rock), so we test the whole SEGMENT, not only the bolt's current point.
// Project the centre c onto the segment, clamp to [0, 1], and test the closest point q.
// Returns the segment parameter t of the closest point (0 = A, 1 = B), or -1 for a miss.
export function segmentHitsSphere(A, B, c, r) {
  const ab = _ab.subVectors(B, A), ac = _ac.subVectors(c, A);
  const t = Math.max(0, Math.min(1, ac.dot(ab) / ab.dot(ab)));   // projection length / |ab|, clamped
  const q = _q.copy(A).addScaledVector(ab, t);                   // closest point on the segment
  return q.distanceToSquared(c) < r * r ? t : -1;
}
