// Multi-pass post-processing (further technique), adapted from the Week 9 race game step 9.
//   pass 1: the scene into an HDR texture (linear colour)
//   bloom:  BloomNode keeps pixels above the threshold, blurs them over a down/up-sampled chain, adds back
//   final:  full-screen pass: (scene + glow) x vignette, mixed toward red by the hit-flash uniform;
//           then the pipeline does the output colour-space encoding (sRGB) at the very end.
import * as THREE from 'three/webgpu';
import { pass, screenUV, float, vec3, vec4, uniform, mix } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

export function makePost(renderer, scene, camera) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const colour = pass(scene, camera).getTextureNode('output');
  const glow = bloom(colour, 0.6, 0.35, 0.92);     // strength, radius, threshold: only HDR values (> ~1) glow
  const toCentre = screenUV.sub(0.5);
  const vignette = float(1).sub(toCentre.length().mul(0.9).pow(2.5));   // 1 in the middle, darker corners
  const flash = uniform(0);                        // set to 1 when the ship is hit, decays on real time
  const base = colour.rgb.add(glow.rgb).mul(vignette);
  pipeline.outputNode = vec4(mix(base, vec3(1, 0.1, 0.1), flash.mul(0.5)), 1);
  return { pipeline, flash };
}
