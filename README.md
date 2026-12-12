# Space Racer · CS405 Project 2

Şefik Efe · 35801

Fly a small ship from the start to a planet 7 km away through a field of 40 tumbling asteroids. Shoot them for points; each one that hits you costs one of three lives. Built with three.js r187 (`WebGPURenderer` + TSL), no game engine, no physics engine, no camera add-ons.

**GitHub:** https://github.com/f4T1H21/cs405-project2

## How to run

ES modules do not load from `file://`, so serve the folder over HTTP. In a terminal, go into the unzipped folder (the one that contains `index.html`) and run:

```
python3 -m http.server 8405
```

Then open http://localhost:8405/ in Chrome. three.js is bundled in `vendor/`, so no internet and no `npm install` are needed. (Backup server: `npx serve`.)

If the GPU or browser has no WebGPU, three.js falls back to WebGL 2 on its own; `http://localhost:8405/?webgl` forces the WebGL 2 backend.

## Controls

| Key | Action |
|---|---|
| ← → ↑ ↓ | steer left / right, up / down (inside a 60 × 40 m corridor; the ship slows down smoothly near its walls) |
| W / S | faster / slower (40–100 m/s, start 70 m/s) |
| Space | fire the laser (hold for auto-fire, 4 shots/s) |
| C | switch chase / cockpit view |
| P | pause |
| G | God mode: free camera (drag to look, W A S D move, Q / E down / up, Shift fast); G again flies back and resumes |
| R | restart (no page reload) |
| Enter or Space | start (on the start screen) |

## Files

| File | What it holds |
|---|---|
| `index.html` | import map, HUD and screens (plain DOM), error box |
| `src/main.js` | renderer, scene, game state machine, two clocks, ship motion, collisions, lives, score, main loop |
| `src/bezier.js` | cubic Bézier (de Casteljau), derivative, time-driven `Segment`, C1 `C1Chain` |
| `src/cameras.js` | intro fly-in, chase camera, cockpit transition (all Bézier) |
| `src/godmode.js` | God mode free camera and the Bézier return flight |
| `src/ship.js` | ship scene graph, materials, flame animation, cockpit mirror dome |
| `src/asteroids.js` | instanced asteroid field, seeded placement, tumble, drift, hit flash |
| `src/laser.js` | laser bolts, fire rate, segment-vs-sphere hits |
| `src/collision.js` | sphere–sphere and segment–sphere tests |
| `src/planet.js` | planet with own spherical mapping |
| `src/sky.js` | sky sphere, visible star, directional + ambient light |
| `src/textures.js` | texture set-up (colour space, mipmaps), `sphUV`, seam fix `wrapped`, canvas emissive map |
| `src/post.js` | render pipeline: scene pass, bloom, vignette, red hit flash |
| `src/hud.js` | HUD text and screen switching |
| `textures/` | downloaded texture files (see Assets) |

## Technique table

| # | Technique | File · function | Where it shows in the game |
|---|---|---|---|
| T1 | UV colour maps, sRGB for colour, linear for data | `textures.js` `colourTexture` (SRGBColorSpace), `dataTexture` (NoColorSpace); used in `ship.js` `makeShip`, `asteroids.js` `makeAsteroids` | metal panels on the hull, rock surface on every asteroid |
| T2 | Planet: equirectangular map with our own spherical mapping from object-space position; seam fix | `textures.js` `sphUV`, `wrapped`; `planet.js` `makePlanet` (`positionGeometry`) | the planet ahead; no seam line, the map stays fixed as the planet spins |
| T3 | Sky sphere (stars, nebula) | `sky.js` `makeSky` (BackSide, unlit, follows the camera, `depthWrite = false`) | the star field and nebula all around |
| T4 | Normal maps | `asteroids.js` `makeAsteroids` (rock normal map), `ship.js` `makeShip` (metal panel normal map) | crater bumps on the rocks, panel seams on the hull under the side light |
| T5 | Mipmaps, trilinear filtering, anisotropy | `textures.js` `setup` (`LinearMipmapLinearFilter`, `anisotropy`) | far asteroids and the far planet do not shimmer |
| T6 | Texture used for something other than colour: emissive map | `textures.js` `paintPanelLights` (canvas), `ship.js` `makeShip` (`emissiveMap`, intensity 3) | glowing amber and cyan panel lights on the ship, with bloom |
| S1 | Ship scene graph, 4 levels, animated part | `ship.js` `makeShip` (ship → hull → wing → engine → flame), `animateFlames`; banking in `main.js` `updateShip` | flames flicker and grow with speed; the ship rolls when steering |
| S2a | Intro fly-in, 3 cubic segments joined C1 | `bezier.js` `C1Chain`; `cameras.js` `INTRO_POS`, `INTRO_LOOK`, `update` | 6 s camera flight after Enter: planet, swing past the star, down behind the ship |
| S2b | Chase camera on Bézier segments | `bezier.js` `Segment.set` (P1 = P0 + v·T/3, P2 = P3 − v·T/3); `cameras.js` `update` (mode `chase`) | the camera trails the ship smoothly while steering and changing speed |
| S2c | Second view (cockpit) with a transition curve in the ship's local frame | `cameras.js` `toggleView`, `update` (modes `toCockpit`, `toChase`, `cockpit`) | key C: 1 s flight into the cockpit and back out |
| S3 | Star as light source, PBR materials, day/night line | `sky.js` `makeSky` (DirectionalLight from `STAR_DIR`, visible star), `MeshStandardNodeMaterial` in `planet.js`, `ship.js`, `asteroids.js` | planet lit on the right with a dark side on the left; side light on rocks and hull |
| S4 | God mode: frozen game, free camera, Bézier return | `godmode.js` `makeGodMode` (`enter`, `update`, `startReturn`); `main.js` `frame` (gameDt = 0) | key G; drag, WASD, Q/E, Shift; G again flies back along a curve, then the game resumes |
| Further 1 | Instancing | `asteroids.js` `makeAsteroids`, `reset`, `update` (3 InstancedMeshes, per-instance matrix and colour, zero-scale matrix for destroyed rocks) | all 40 asteroids, each with its own size, shape, tint and tumble |
| Further 2 | Multi-pass post-processing | `post.js` `makePost` (scene pass → bloom → vignette and red flash) | glow on laser, flames, star and panel lights; dark corners; red flash when hit |
| Further 3 | Environment mapping: our own TSL reflection lookup, **not** `scene.environment` or a `CubeCamera` | `ship.js` `makeShip` (`domeMat`: `R = reflect(V, normalWorld)` looked up with `sphUV` + `wrapped` in the sky map, exposure gain so the small mirror is not averaged to black, Fresnel rim, star glint along R) | the cockpit glass mirrors the star sky and shows a moving glint of the star; best seen in God mode, flying around the dome |
| Extra | Procedural geometry (listed in §3.3): asteroids displaced by noise | `asteroids.js` `makeAsteroids` (SphereGeometry vertices pushed along the radius by two octaves of `noise3`, normals recomputed) | the three lumpy rock shapes; no two asteroids look the same |

Game items G1–G8: ship motion and controls (`main.js` `updateShip`), planet and win sphere (`planet.js`, `main.js` `updatePlaying`), 40 asteroids (`asteroids.js`), laser (`laser.js`), collisions, three lives and 2 s blinking invulnerability (`main.js` `updatePlaying`, `collision.js`), score and HUD (`hud.js`), game states and `reset()` (`main.js`).

### Notes on the approach

- **Two clocks.** `realDt = min(0.05, frame time)` drives the cameras, God mode and the red flash. `gameDt` equals `realDt` in the start, intro and playing states and is 0 when paused, in God mode and on the end screens; it drives the ship, asteroids, bolts and timers. So the cameras keep moving while the game is frozen.
- **Collisions** are our own: ship vs asteroid is `|c1 − c2|² < (r1 + r2)²`, with a 2.8 m ship sphere that encloses the whole hull (nose tip 2.7 m); a laser bolt tests the segment it travelled this frame against each asteroid sphere (projection, clamped to the segment), because a bolt moves about 11 m per frame, more than the smallest rock.
- **Environment mapping** reflects only the sky texture, not the scene: the dome looks up the reflected direction in the same star map as the sky sphere, so nearby asteroids do not appear in it (that would need a dynamic cube map).
- **Seeded random numbers** (mulberry32, seed 405): the asteroid field is the same on every run and after R.
- **Chase camera timing.** A 0.25 s segment rarely ends exactly at the end of a frame, so the time left in that frame starts the next segment (`cameras.js` `update`). Otherwise the camera would stall for a frame every 0.25 s at 60 Hz.
- **Camera orientation.** Positions always follow our Bézier curves. In the C transition and the God-mode return the view turns by quaternion slerp, and the slerp parameter is itself a cubic Bézier of the curve's t with control values (0, 0, 1, 1), i.e. 3t² − 2t³, so the turn starts and stops smoothly. The intro and chase cameras aim at a point that moves on its own Bézier curve.
- **Near and far planes.** Far is 20,000 m, which holds the sky sphere (15,000 m), the star (14,000 m) and the planet (7,250 m). Depth precision depends mainly on the near plane, so the chase and intro views use near = 0.5 m (far/near = 40,000, the same ratio as the race game). Only when the eye is in or near the canopy (cockpit view, the C transitions, God mode) does near drop to 0.1 m, because the cockpit eye sits 0.1 m above the hull and 0.5 m would cut a hole into it (`main.js` `frame`, `setNear`).
- **HUD distance** is the distance to the planet's surface. The run is won on entering the win sphere (1.5 × radius = 750 m from the centre), i.e. 250 m before the surface.
- **No tone mapping.** The HDR scene goes through bloom, then the vignette and flash, then the sRGB encoding. Only the glowing parts are above 1, and clipping them to white is the look we want, so no tone-mapping curve is applied.
- **No shadows.** The only light is one far star, and there is no ground or large surface for a shadow to fall on; the three chosen techniques are listed above.

### Cost of the techniques

| Technique | Visual effect | Cost |
|---|---|---|
| Instancing | 40 different, tumbling rocks | 3 draw calls instead of 40; per frame only the 40 instance matrices (and colours during a hit flash) are uploaded |
| Bloom (multi-pass) | glow on lasers, flames, star, panels | several extra full-screen passes (bright-pass, a blurred down/up mip chain, composite) every frame: the most expensive effect, it scales with screen resolution |
| Vignette and red flash | darker corners, hit feedback | a few operations per pixel in the final pass, which runs anyway |
| Environment mapping | mirror cockpit glass | one texture lookup per dome pixel; a `CubeCamera` would render the scene 6 more times per frame |
| Seam fix `wrapped()` | no seam line on the planet and sky | two extra derivative pairs and an explicit-gradient sample per pixel |
| Mipmaps | no shimmering on far rocks and the planet | 1/3 more texture memory |
| 8K sky map | sharp stars | about 128 MB decoded (about 170 MB with mipmaps) of GPU memory |

## Assets and licences

| Asset | Use | Source and licence |
|---|---|---|
| Ship model | hull, wings, engines | built from primitives in `ship.js`; own work |
| Rock Boulder Dry: colour map `rock_boulder_dry_diff_1k.jpg`, normal map `rock_boulder_dry_nor_gl_1k.jpg` (1k, OpenGL normal convention) | asteroids (T1, T4) | Poly Haven, https://polyhaven.com/a/rock_boulder_dry, by Dimitrios Savva and Rico Cilliers, CC0 |
| Blue Metal Plate: colour map `blue_metal_plate_diff_1k.jpg`, normal map `blue_metal_plate_nor_gl_1k.jpg` (1k, OpenGL normal convention) | ship hull and engine pods (T1, T4) | Poly Haven, https://polyhaven.com/a/blue_metal_plate, by Rob Tuytel, CC0 |
| 2K Mars `2k_mars.jpg` (2048 × 1024 equirectangular) | planet (T2) | Solar System Scope, https://www.solarsystemscope.com/textures/, CC BY 4.0 |
| 8K Stars + Milky Way `8k_stars_milky_way.jpg` (8192 × 4096 equirectangular) | sky sphere (T3) and the cockpit dome reflection | Solar System Scope, https://www.solarsystemscope.com/textures/, CC BY 4.0 |
| Ship emissive panel map | ship (T6) | painted on a canvas at run time in `textures.js` `paintPanelLights`; own work |
| three.js r187 and `BloomNode` add-on | engine library | copied from the Week 9 race game `vendor/` folder; MIT licence (`vendor/LICENSE-three.txt`) |

Attribution (CC BY 4.0): planet and sky textures by Solar System Scope (INOVE), https://www.solarsystemscope.com/, licensed under https://creativecommons.org/licenses/by/4.0/. The images are used unchanged. Poly Haven textures are CC0 (public domain) and need no attribution; they are credited above anyway.

The 8K sky map was chosen over the 2K one because the sky sphere is seen at full screen: at 2K, 1,280 screen pixels would show only about 600 texels and the stars would be blurry.

## Reused code

The Week 9 race game (`Week9/race/`) and the Lab 7 solution (`Week9/lab7-solution/`) were the starting point. These pieces were copied into our own files and adapted:

| Reused piece | From | Now in |
|---|---|---|
| bundled three.js r187, import map, static-server set-up | `Week9/race/vendor/`, `index.html` | `vendor/`, `index.html` |
| `rng(seed)` (mulberry32) and `noise3` (3D value noise) | race `lib.js` | `asteroids.js` |
| InstancedMesh pattern (`setMatrixAt`, `setColorAt`, `needsUpdate`) | race `lib.js` `buildScenery` | `asteroids.js` (extended with tumble, drift, hit flash and zero-scale hiding) |
| main loop with the clamped frame time, held-key map, resize | race `lib.js` `run` | `main.js` `frame` and key handlers |
| colour texture helper (sRGB, mipmaps, anisotropy) | race step 2 | `textures.js` `colourTexture`, `setup` |
| `sphUV` spherical mapping and the `wrapped()` seam fix | race step 5 | `textures.js` `sphUV`, `wrapped` |
| reflection lookup `reflect(V, normalWorld)` in a sky map | Lab 7 `envlab.js`, race | `ship.js` dome material |
| RenderPipeline with `pass` + `bloom` + vignette | race step 9 | `post.js` |
| free camera (yaw/pitch drag, WASD, Q/E, Shift) | race `lib.js` `CameraRig` free mode | `godmode.js` |
| `reset()` pattern of the race `Driver` | race `lib.js` | `main.js` `reset` |

Written new for this project: all Bézier code (`bezier.js`, `cameras.js`, God-mode return), collisions, laser, the asteroid field logic (placement, tumble, drift, hit flash), ship scene graph, game states and HUD.

## AI usage

I used an AI assistant as a tool while working on this project. I directed the design, chose the techniques and decided how each part should work. I reviewed and tested everything the assistant produced, checking it against the lecture material and by running the game before keeping it, and I can explain every part of the code. This is how I used it:

- **Discussing the design and implementation methods.** I talked through the details of the project with the assistant: how to structure the game, which further techniques from §3.3 to pick, and different ways to implement parts such as the Bézier cameras, the collision tests and the planet's spherical mapping.
- **Implementation.** I had AI assistance while writing the code itself: generating and adapting code for the parts I had planned, which I then read through, edited where needed and tested in the game.
- **Code comments.** The comments in the source files were generated with AI from the code, to make the codebase easier to read. I reviewed them so that they describe what the code actually does.
- **README and asset tracking.** I used the assistant to help write this README, to index the exact file and function references in the technique table, and to keep track of the asset sources and licences listed under Assets and licences.
- **Reviewing against the assignment.** I used it to go through the implementation item by item against the requirements (G1–G8, T1–T6, S1–S4, the further techniques and the shader-code rule) and to find anything missing or unclear.
- **Debugging.** When something did not work as expected, I used it to help find the cause and work out a fix, which I then tested in the game.
