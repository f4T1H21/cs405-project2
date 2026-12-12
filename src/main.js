// Space Racer, CS405 Project 2 (Şefik Efe, 35801). Entry point: renderer, scene, game state and the main loop.
// Structure follows the Week 9 race game: one state variable, two clocks, a reset() that puts everything back.
//   realDt = min(0.05, frame time)                     cameras, God mode, red flash decay
//   gameDt = realDt in start / intro / playing, else 0   ship, asteroids, bolts, timers
import * as THREE from 'three/webgpu';
import { initTextures } from './textures.js';
import { makeSky } from './sky.js';
import { makePlanet, PLANET_CENTRE, PLANET_RADIUS, WIN_RADIUS } from './planet.js';
import { makeShip, animateFlames } from './ship.js';
import { makeAsteroids } from './asteroids.js';
import { makeLaser } from './laser.js';
import { spheresHit } from './collision.js';
import { makeCameraRig } from './cameras.js';
import { makeGodMode } from './godmode.js';
import { makePost } from './post.js';
import { updateHud, showScreen } from './hud.js';

// ---- tuning values (starting values; behaviour is fixed, numbers can be tuned)
const SPEED_MIN = 40, SPEED_MAX = 100, SPEED_START = 70, SPEED_RATE = 30;   // m/s, m/s per second for W/S
const SLIDE = 28, SLIDE_TAU = 0.2;                 // arrow keys: target sideways speed, easing time constant
const WALL_TAU = 0.6;                              // soft corridor walls: time scale of the slow-down near a wall
const HALF_W = 30, HALF_H = 20;                    // corridor 60 x 40 m
const BANK = 0.22, BANK_TAU = 0.15;                // roll angle (rad, about 13 deg) at full sideways speed; roll easing time
const SHIP_RADIUS = 2.8;                           // ship collision sphere: encloses the hull (nose tip 2.7 m, pod corners 2.73 m)
const INVULN = 2;                                  // s after a hit
const NOSE = new THREE.Vector3(0, 0, -2.7);        // bolt spawn point in ship coordinates

// ---- renderer and scene
// WebGPU, falls back to WebGL 2 by itself; add ?webgl to the URL to force the WebGL 2 backend (old GPUs, testing)
const renderer = new THREE.WebGPURenderer({ antialias: true, forceWebGL: new URLSearchParams(location.search).has('webgl') });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
await renderer.init();
initTextures(renderer);

const scene = new THREE.Scene();
// Near plane (Week 4 depth precision: precision depends on near, so keep it as large as the view allows).
// Chase and intro views: near 0.5 m, far 20,000 m (ratio 40,000, the same as the race's 0.1 / 4,000).
// Only when the eye is in or near the canopy (cockpit view, the C transitions, God mode) do we drop to 0.1 m,
// because the cockpit eye sits about 0.1 m above the hull and a 0.5 m near plane cut a hole into it.
const NEAR_FAR = 0.5, NEAR_CLOSE = 0.1;
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, NEAR_FAR, 20000);
function setNear(n) { if (camera.near !== n) { camera.near = n; camera.updateProjectionMatrix(); } }

const sky = makeSky(scene);
const planet = makePlanet();
scene.add(planet);
const { ship, cockpitAnchor, flames } = makeShip(sky.skyTex);
scene.add(ship);
const asteroids = makeAsteroids(scene);
const laser = makeLaser(scene);
const rig = makeCameraRig(camera, ship, cockpitAnchor);
const god = makeGodMode(camera, renderer.domElement);
const post = makePost(renderer, scene, camera);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---- game variables (all put back by reset)
let state = 'start';
let speed = SPEED_START, lives = 3, score = 0, invuln = 0, time = 0, bank = 0;
const vel = new THREE.Vector3();                   // ship velocity (x, y eased; z = -speed)
const NO_VEL = new THREE.Vector3();
const nose = new THREE.Vector3(), godPos = new THREE.Vector3(), godQuat = new THREE.Quaternion();

function reset() {                                 // the race Driver.reset() pattern: no page reload
  speed = SPEED_START; lives = 3; score = 0; invuln = 0; bank = 0;
  vel.set(0, 0, -speed);
  ship.position.set(0, 0, 0);
  ship.rotation.set(0, 0, 0);
  ship.visible = true;
  planet.rotation.set(0, 0, 0.35);
  laser.reset();
  asteroids.reset();                               // same seed: the same field every run
  post.flash.value = 0;
  god.active = god.returning = false;
  rig.startIntro();                                // camera waits at the first intro pose
  state = 'start';
}

// ---- keyboard (§9.4): held keys in a map, one-shot keys on keydown
const key = {};
const name = e => (e.key.length === 1 ? e.key.toLowerCase() : e.key);   // 'w', ' ', 'ArrowLeft', 'Shift'
addEventListener('keydown', e => {
  if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();   // no page scrolling
  key[name(e)] = true;
  if (e.repeat) return;
  const k = name(e);
  if (state === 'start') {
    if (k === 'Enter' || k === ' ') { state = 'intro'; rig.startIntro(); clearKeys(); }   // a held Space must not fire later
    return;
  }
  if (k === 'r') { reset(); return; }
  if (k === 'p') {
    if (state === 'playing') state = 'paused';
    else if (state === 'paused') state = 'playing';
  } else if (k === 'g') {
    if (state === 'playing') { state = 'god'; god.enter(); }
    else if (state === 'god' && !god.returning) {   // fly back to where the game camera wants to be
      rig.targetPose(godPos, godQuat);
      god.startReturn(godPos, godQuat);
    }
  } else if (k === 'c') {
    if (state === 'playing') rig.toggleView(vel);
  }
});
addEventListener('keyup', e => { key[name(e)] = false; });
const clearKeys = () => { for (const k in key) key[k] = false; };
addEventListener('blur', clearKeys);

// ---- per-frame game logic (only in 'playing'; dt is gameDt)
function updateShip(dt) {
  // W / S: speed at a fixed rate, clamped
  if (key.w) speed += SPEED_RATE * dt;
  if (key.s) speed -= SPEED_RATE * dt;
  speed = THREE.MathUtils.clamp(speed, SPEED_MIN, SPEED_MAX);
  // arrows: target sideways velocity, eased with 1 - e^(-dt/tau) (frame-rate independent)
  let tx = ((key.ArrowRight ? 1 : 0) - (key.ArrowLeft ? 1 : 0)) * SLIDE;
  let ty = ((key.ArrowUp ? 1 : 0) - (key.ArrowDown ? 1 : 0)) * SLIDE;
  // soft walls: toward a wall, the target speed is at most (distance left) / WALL_TAU, so the ship slows down
  // smoothly and stops at the wall, and the bank (which follows vel.x) eases back instead of snapping flat
  tx = THREE.MathUtils.clamp(tx, (-HALF_W - ship.position.x) / WALL_TAU, (HALF_W - ship.position.x) / WALL_TAU);
  ty = THREE.MathUtils.clamp(ty, (-HALF_H - ship.position.y) / WALL_TAU, (HALF_H - ship.position.y) / WALL_TAU);
  const k = 1 - Math.exp(-dt / SLIDE_TAU);
  vel.x += (tx - vel.x) * k;
  vel.y += (ty - vel.y) * k;
  vel.z = -speed;
  ship.position.addScaledVector(vel, dt);          // p += v dt
  // corridor walls: hard clamp as a safety net (with the soft walls above it is reached at almost zero speed)
  if (Math.abs(ship.position.x) > HALF_W) { ship.position.x = Math.sign(ship.position.x) * HALF_W; vel.x = 0; }
  if (Math.abs(ship.position.y) > HALF_H) { ship.position.y = Math.sign(ship.position.y) * HALF_H; vel.y = 0; }
  // bank into the turn (small angle, Euler is fine), eased with its own 1 - e^(-dt/tau) so the roll is gentle
  bank += (-BANK * vel.x / SLIDE - bank) * (1 - Math.exp(-dt / BANK_TAU));
  ship.rotation.z = bank;
}

function updatePlaying(dt) {
  updateShip(dt);
  ship.updateMatrixWorld(true);

  // laser (G4): auto-fire while Space is held, cooldown on gameDt; +1 per kill (G6)
  laser.trigger(key[' '], dt, ship.localToWorld(nose.copy(NOSE)), speed);
  laser.update(dt, asteroids.rocks, a => { asteroids.explode(a); score += 1; });

  // ship vs asteroids (G5): skipped while invulnerable; the ship blinks every 0.1 s
  invuln = Math.max(0, invuln - dt);
  if (invuln === 0) {
    for (const a of asteroids.rocks) {
      if (a.alive && spheresHit(ship.position, SHIP_RADIUS, a.pos, a.r)) {
        asteroids.remove(a);
        lives -= 1;
        invuln = INVULN;
        post.flash.value = 1;                      // red screen flash, decays on real time
        break;
      }
    }
  }
  ship.visible = invuln === 0 || Math.floor(invuln / 0.1) % 2 === 0;

  if (lives <= 0) { state = 'over'; ship.visible = true; return; }
  if (ship.position.distanceTo(PLANET_CENTRE) < WIN_RADIUS) { state = 'win'; ship.visible = true; }   // never end hidden mid-blink
}

function modeText() {
  if (state === 'start') return 'press Enter';
  if (state === 'paused') return 'paused';
  if (state === 'god') return god.returning ? 'returning…' : 'GOD MODE';
  if (state === 'over') return 'game over';
  if (state === 'win') return 'planet reached';
  return rig.label();
}

// ---- main loop
let last = performance.now();
function frame(now) {
  const realDt = Math.min(0.05, Math.max(0, (now - last) / 1000));   // clamp: no huge step after a tab switch
  last = now;
  const running = state === 'start' || state === 'intro' || state === 'playing';
  const gameDt = running ? realDt : 0;
  time += gameDt;

  // game objects (gameDt). In start and intro only the asteroids move.
  asteroids.update(gameDt);
  if (state === 'playing') updatePlaying(gameDt);
  planet.rotateY(0.01 * gameDt);                   // slow spin about its own (tilted) axis
  animateFlames(flames, time, speed);

  // cameras (realDt)
  if (state === 'god') {
    if (god.update(realDt, key)) { rig.resume(); state = 'playing'; clearKeys(); }   // God-mode W/S must not change speed
  } else if (state === 'intro') {
    if (rig.update(realDt, NO_VEL) === 'introDone') state = 'playing';
  } else if (state !== 'start') {
    rig.update(realDt, state === 'playing' ? vel : NO_VEL);   // frozen ship: the chase settles at rest
  }
  const close = state === 'god' || rig.mode === 'cockpit' || rig.mode === 'toCockpit' || rig.mode === 'toChase';
  setNear(close ? NEAR_CLOSE : NEAR_FAR);
  sky.follow(camera);                              // sky and star stay "at infinity"
  post.flash.value = Math.max(0, post.flash.value - realDt / 0.4);

  // G7: distance to the planet (to its surface; the run is won 250 m before it, inside the 750 m win sphere)
  updateHud(lives, score, ship.position.distanceTo(PLANET_CENTRE) - PLANET_RADIUS, speed, modeText());
  showScreen(state, score);
  post.pipeline.render();
}

reset();
renderer.setAnimationLoop(frame);
