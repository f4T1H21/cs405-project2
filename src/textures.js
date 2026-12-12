// Textures (T1, T4, T5, T6) and the spherical mapping used by the planet, the sky and the cockpit mirror (T2, T3).
// colourTexture and wrapped() are adapted from the Week 9 race game (step 2 and step 5).
import * as THREE from 'three/webgpu';
import { texture, vec2, atan, asin, abs, fract, select, dFdx, dFdy } from 'three/tsl';

let maxAniso = 8;
export function initTextures(renderer) { maxAniso = renderer.getMaxAnisotropy(); }

function setup(t, repeat) {
  t.anisotropy = maxAniso;                         // seen at grazing angles: up to 16 samples along the footprint
  t.generateMipmaps = true;                        // T5: mip chain, each level the 2x2 average of the one above
  t.minFilter = THREE.LinearMipmapLinearFilter;    // T5: trilinear = bilinear in two levels, blended
  t.magFilter = THREE.LinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;   // u, v beyond 1 wrap around: tiling
  return t;
}

// A COLOUR picture (image file or <canvas>): stored in sRGB, decoded to linear when sampled (T1, Week 1/7).
export function colourTexture(image, repeat = false) {
  const t = image instanceof HTMLCanvasElement ? new THREE.CanvasTexture(image)
                                               : new THREE.TextureLoader().load(image);
  t.colorSpace = THREE.SRGBColorSpace;
  return setup(t, repeat);
}

// A DATA picture (normal map): numbers, not colours, so never sRGB-decoded (T1, T4).
export function dataTexture(url, repeat = false) {
  const t = new THREE.TextureLoader().load(url);
  t.colorSpace = THREE.NoColorSpace;
  return setup(t, repeat);
}

// T2/T3: spherical mapping, direction -> (longitude, latitude). Same formula as Week 9 step 5:
//   u = atan2(d.z, d.x) / 2pi + 1/2,   v = asin(d.y) / pi + 1/2
export const sphUV = d => vec2(atan(d.z, d.x).div(2 * Math.PI).add(0.5),
                               asin(d.y.clamp(-1, 1)).div(Math.PI).add(0.5));

// T2 seam fix (Week 9 wrapped()). At the seam u jumps 1 -> 0 inside a 2x2 pixel quad, the derivative
// dFdx(u) becomes huge and the GPU would pick the smallest mip level: a line of wrong colour.
// st2 has u shifted by 1/2, so its jump is on the other side of the sphere. Per pixel we keep the
// smaller derivative of the two and pass it explicitly with .grad(); the sample itself is still at st.
export function wrapped(tex, st) {
  const st2 = vec2(fract(st.x.add(0.5)), st.y);
  const pick = d => select(abs(d(st).x).lessThan(abs(d(st2).x)), d(st), d(st2));
  return texture(tex, st).grad(pick(dFdx), pick(dFdy));
}

// T6: the ship's emissive map, painted on a 2D canvas: rows of small glowing panels.
// One seamless period (256 x 256, a power of two so the mip chain is clean); tiled with RepeatWrapping.
export function paintPanelLights() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);   // black = emits nothing
  let s = 7;                                       // tiny deterministic random numbers
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 4; col++) {
      if (rnd() < 0.6) continue;                   // only some panels are lit
      const warm = rnd() < 0.3;
      g.fillStyle = warm ? '#ffb347' : '#6fd8ff';  // amber or cyan lights
      g.fillRect(col * 64 + 16, row * 32 + 13, 32, 6);
    }
  }
  return colourTexture(c, true);                   // it holds colour -> sRGB, mipmaps on (T5)
}
