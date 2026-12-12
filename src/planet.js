// The target planet (G2, T2, S3). Radius 500 m, centre 7,250 m ahead; the run is won inside 750 m (1.5 x radius).
import * as THREE from 'three/webgpu';
import { positionGeometry } from 'three/tsl';
import { colourTexture, sphUV, wrapped } from './textures.js';

export const PLANET_RADIUS = 500;
export const WIN_RADIUS = 1.5 * PLANET_RADIUS;     // 750 m
export const PLANET_CENTRE = new THREE.Vector3(0, 0, -7250);

export function makePlanet() {
  const mars = colourTexture('textures/2k_mars.jpg');   // Solar System Scope 2k Mars, equirectangular, sRGB
  // Lit PBR material (S3), so the star's Lambert term n.l gives the day/night line where it crosses 0.
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  // T2: our own spherical mapping instead of the sphere's built-in UVs. positionGeometry is the OBJECT-space
  // position, so the map stays glued to the planet while the planet rotates. wrapped() fixes the seam.
  const dir = positionGeometry.normalize();
  mat.colorNode = wrapped(mars, sphUV(dir));
  const planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS, 128, 64), mat);
  planet.position.copy(PLANET_CENTRE);
  planet.rotation.z = 0.35;                        // a tilted axis
  return planet;
}
