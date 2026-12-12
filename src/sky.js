// Sky sphere (T3), the star and the lights (S3).
import * as THREE from 'three/webgpu';
import { positionGeometry, vec3 } from 'three/tsl';
import { colourTexture, sphUV, wrapped } from './textures.js';

// direction TOWARDS the star: right, slightly up, slightly behind the ship (about 110 deg from the flight axis -z)
export const STAR_DIR = new THREE.Vector3(0.85, 0.35, 0.35).normalize();
const SKY_RADIUS = 15000;                          // inside the camera's far plane (20,000 m)
const STAR_DISTANCE = 14000;                       // inside the sky sphere

export function makeSky(scene) {
  const skyTex = colourTexture('textures/8k_stars_milky_way.jpg');   // Solar System Scope stars + Milky Way, equirectangular

  // T3: a sphere seen from INSIDE (BackSide), unlit (Basic: the sky is a picture, not a lit surface),
  // mapped with the same sphUV as the planet. It follows the camera, so it is always "at infinity",
  // and it writes no depth, so it can never hide anything.
  const skyMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  skyMat.colorNode = wrapped(skyTex, sphUV(positionGeometry.normalize()));
  const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 64, 32), skyMat);
  sky.renderOrder = -1;                            // drawn first
  sky.frustumCulled = false;
  scene.add(sky);

  // the visible star: a bright HDR disc (colour > 1, so the bloom pass makes it glow)
  const starMat = new THREE.MeshBasicNodeMaterial();
  starMat.colorNode = vec3(14, 12, 9);
  const star = new THREE.Mesh(new THREE.SphereGeometry(250, 32, 16), starMat);
  star.frustumCulled = false;
  scene.add(star);

  // S3: the star is a DIRECTIONAL light (parallel rays, no fall-off: only its direction matters)
  const sun = new THREE.DirectionalLight(0xfff2e0, 3.0);
  sun.position.copy(STAR_DIR).multiplyScalar(100);   // light travels from position to target (the origin)
  scene.add(sun);
  // a small ambient term so the night side is not pure black ("physically wrong, visually useful", Week 2/6)
  scene.add(new THREE.AmbientLight(0xbfd0ff, 0.12));

  // sky and star move with the camera each frame (after the cameras have moved)
  const follow = camera => {
    sky.position.copy(camera.position);
    star.position.copy(camera.position).addScaledVector(STAR_DIR, STAR_DISTANCE);
  };
  return { skyTex, sky, star, sun, follow };
}
