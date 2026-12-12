// The ship: a scene graph built from primitives (S1). Local frame: -z forward (flight direction), y up.
//   ship (root: position + bank roll)
//    └ hull (pivot)            ── body, nose cone, cockpit dome (leaf meshes), cockpit camera anchor
//       ├ wingL (pivot) ── wing plate (leaf)
//       │   └ engine (pivot) ── pod (leaf)
//       │       └ flame (leaf, animated: its length flickers)
//       └ wingR … the same, mirrored
// Rule from Weeks 2–4: W_child = W_parent · L_child; sizes and non-uniform scales live only on leaf meshes,
// so a parent's scale never squashes its children. Pivots are Groups with no mesh.
import * as THREE from 'three/webgpu';
import { vec3, float, positionWorld, cameraPosition, normalWorld, reflect, dot, max, min, pow } from 'three/tsl';
import { colourTexture, dataTexture, paintPanelLights, sphUV, wrapped } from './textures.js';
import { STAR_DIR } from './sky.js';

// cockpit dome reflection (environment mapping)
const GLINT_POWER = 120;                           // width of the star glint on the dome (higher = smaller spot)
const GLINT_COLOUR = vec3(2.5, 2.1, 1.75);         // glint brightness (just above 1: a small glow)
const SKY_GAIN = 25;                               // exposure of the reflected sky
export function makeShip(skyTex) {
  // ---- materials (S3: PBR metallic-roughness; T1 colour map, T4 normal map, T6 emissive map)
  const metalColour = colourTexture('textures/blue_metal_plate_diff_1k.jpg', true);   // Poly Haven Blue Metal Plate
  const metalNormal = dataTexture('textures/blue_metal_plate_nor_gl_1k.jpg', true);  // OpenGL-convention normal map
  const lights = paintPanelLights();
  metalColour.repeat.set(3, 2); metalNormal.repeat.set(3, 2);   // the lights tile once: fewer, larger panels
  const hullMat = new THREE.MeshStandardNodeMaterial({
    map: metalColour, normalMap: metalNormal,
    metalness: 0.25, roughness: 0.55,              // low: a metal with no environment map reflects nothing and looks black (Week 8)
    emissiveMap: lights, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 3,   // > 1: the panels bloom
  });
  const podMat = new THREE.MeshStandardNodeMaterial({ map: metalColour, normalMap: metalNormal, metalness: 0.3, roughness: 0.5, color: 0x8899aa });
  const flameMat = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(4, 1.8, 0.5) });   // HDR orange: blooms

  // environment mapping (further technique): the cockpit dome is a mirror of the star sky.
  // V runs from the eye to the point; R = reflect(V, n) = V - 2 (n.V) n; the sky is looked up in direction R.
  const domeMat = new THREE.MeshBasicNodeMaterial();
  const V = positionWorld.sub(cameraPosition).normalize();
  const R = reflect(V, normalWorld);
  // wrapped(): the same seam fix as the planet and the sky, so no line where R crosses u = 0.
  // Exposure: a mirror sphere squeezes the whole sky into a few hundred pixels, so the mip chain averages
  // the star map (mean linear value about 0.0004) to almost black. A gain of SKY_GAIN brings the Milky Way
  // band out; min() caps it below the bloom threshold, so single stars do not glow.
  const skyRefl = min(wrapped(skyTex, sphUV(R)).rgb.mul(SKY_GAIN), float(0.85)).mul(vec3(0.85, 0.95, 1.15));   // blue glass tint
  // Glass reflects more at grazing angles (Fresnel, Schlick's 5th power): the dome's rim is brighter.
  const fresnel = float(0.5).add(float(0.5).mul(pow(float(1).sub(dot(V.negate(), normalWorld).abs()), float(5))));
  // The star is a separate mesh, not part of the sky picture, so the mirror adds it itself: a small glint
  // where R points at the star (a Phong-like lobe on the reflected direction). Just above 1, so it glows a little.
  const L = vec3(STAR_DIR.x, STAR_DIR.y, STAR_DIR.z);
  const glint = pow(max(dot(R, L), float(0)), float(GLINT_POWER)).mul(GLINT_COLOUR);
  domeMat.colorNode = skyRefl.mul(fresnel).add(glint).add(vec3(0.02, 0.035, 0.06));

  // ---- the graph
  const ship = new THREE.Group(); ship.name = 'ship';
  const hull = new THREE.Group(); hull.name = 'hull'; ship.add(hull);

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 3.0, 24), hullMat);   // back r 0.55, front r 0.45 = nose base
  body.rotation.x = Math.PI / 2;                   // cylinder axis y -> z
  hull.add(body);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.2, 24), hullMat);
  nose.rotation.x = -Math.PI / 2;                  // tip points to -z
  nose.position.z = -2.1;
  hull.add(nose);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.42, 32, 16), domeMat);
  dome.position.set(0, 0.32, -0.7);
  dome.scale.set(0.9, 0.65, 1.6);                  // non-uniform scale on a LEAF only
  hull.add(dome);

  const cockpitAnchor = new THREE.Object3D();      // empty node: where the cockpit camera sits (S2c)
  cockpitAnchor.position.set(0, 0.58, -0.75);   // inside the canopy: its outside faces are culled, the nose is ahead
  hull.add(cockpitAnchor);

  const flames = [];
  for (const side of [-1, 1]) {
    const wing = new THREE.Group(); wing.name = side < 0 ? 'wingL' : 'wingR';
    wing.position.set(side * 0.5, 0, 0.5);
    wing.rotation.z = side * -0.08;                // slight dihedral
    hull.add(wing);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 1.3), hullMat);
    plate.position.x = side * 0.85;
    wing.add(plate);

    const engine = new THREE.Group(); engine.name = 'engine';
    engine.position.set(side * 1.55, 0, 0.2);
    wing.add(engine);
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.5, 16), podMat);
    pod.rotation.x = Math.PI / 2;
    engine.add(pod);

    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1, 16), flameMat);
    flame.name = 'flame';
    flame.geometry.translate(0, 0.5, 0);           // base at the origin, tip at y = +1
    flame.rotation.x = Math.PI / 2;                // local +y -> +z: the tip points backwards
    flame.position.z = 0.75;                       // at the back of the pod
    engine.add(flame);
    flames.push(flame);
  }
  return { ship, hull, cockpitAnchor, flames };
}

// S1 animated part: the flames flicker in length (local scale of a leaf node only).
export function animateFlames(flames, time, speed) {
  const base = 0.8 + (speed - 40) / 60 * 0.9;      // longer flames at higher speed
  flames.forEach((f, i) => {
    const flick = 0.85 + 0.15 * Math.sin(time * 37 + i * 2.1) + 0.08 * Math.sin(time * 71 + i);
    f.scale.set(1, base * flick, 1);               // the cone's length axis is its local y
  });
}
