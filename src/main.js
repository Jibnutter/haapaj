import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWorld } from './world.js';
import { createPlayer, SPAWN } from './player.js';
import { createDayNight } from './daynight.js';
import { createPostProcessing } from './post.js';
import { createTv } from './tv.js';
import { createJobs } from './jobs.js';
import { createNpcs } from './npcs.js';
import { createFpArms } from './fp-arms.js';
import { createPhone } from './phone.js';
import { wallet } from './money.js';
import { createRain } from './rain.js';
import { createStartScreen } from './startscreen.js';
import { createNeeds } from './needs.js';
import { createDrugstore } from './drugstore.js';
import { createCameraApp } from './camera-app.js';

// Renderer
// alpha: the canvas can be see-through where the TV screen is (tv.js)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Filmic tone mapping (applied at the end of post-processing) for natural-looking light
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.9;
document.body.appendChild(renderer.domElement);

// Scene + camera
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 2000);
scene.add(camera); // so things hung on it (the first-person arms) are drawn
const world = createWorld(scene);
const player = createPlayer(scene, camera, world);
const dayNight = createDayNight(scene, world, renderer);
world.apartment.clock = dayNight.state; // sleeping moves the clock to the morning
world.apartment.camera = camera; // for pointing at things in the fridge
world.apartment.person = player.person; // food is held in this person's hand
const post = createPostProcessing(renderer, scene, camera);
// The apartment TV plays "KEESH 3" by Keesh (YouTube)
// Jobs (taken on the phone) and the phone itself (X)
const jobs = createJobs(scene, { person: player.person, clock: dayNight.state, pizzeria: world.pizzeria, doorSpots: world.town.doorSpots });
jobs.prewarm(renderer, camera); // the bomb blast's materials, so it doesn't stall when it goes off
world.jobs = jobs; // F talks to job contacts first (player.js)
const npcs = createNpcs(scene, { heightAt: world.heightAt });
world.npcs = npcs; // then to people on the street
// Health, hunger, thirst and sanity (the phone's Health app). At 0 health you pass out
// and wake up at home – only on foot (on the moped it waits until you get off)
const collapseFade = document.createElement('div');
Object.assign(collapseFade.style, {
  position: 'fixed', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none', zIndex: '12', transition: 'opacity 1s',
  display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', font: '22px system-ui, sans-serif',
});
document.body.appendChild(collapseFade);
const needs = createNeeds({
  clock: dayNight.state,
  onCollapse: () => {
    if (player.mode !== 'walking') return false;
    collapseFade.textContent = 'You collapsed…';
    collapseFade.style.opacity = '1';
    setTimeout(() => {
      player.seating.teleport(SPAWN.person.x, SPAWN.person.z, null, SPAWN.person.yaw);
      collapseFade.textContent = 'You wake up at home. Look after yourself.';
      setTimeout(() => { collapseFade.style.opacity = '0'; }, 2200);
    }, 1200);
    return true;
  },
});
world.apartment.needs = needs; // eating, drinking, smoking… change them
// The drugstore across the main street from the pizzeria (medicine for health)
const drugstore = createDrugstore(scene, { x0: -20, x1: -8, z0: -52, z1: -40, backpack: player.backpack });
world.colliders.push(...drugstore.colliders);
world.drugstore = drugstore; // F at its counter (player.js)

// The phone's camera: zoom and take photos (camera-app.js)
const cameraApp = createCameraApp({ camera, renderer, controls: () => controls, lockable: () => firstPerson });

const phone = createPhone({
  wallet, clock: dayNight.state, jobs, needs, cameraApp, colliders: world.colliders,
  player: () => ({ x: focus.x, z: focus.z, yaw: player.mode === 'riding' ? player.heading : player.person.rotation.y }),
});
const tv = createTv(renderer, scene, camera, {
  screen: world.apartment.tv.screen,
  videoId: '7AwrJuLR-Qk',
  occluders: [world.apartment.group, ...world.apartmentHide, player.person, player.bike.object],
  isOn: () => world.apartment.tv.on && world.apartment.isInside(focus),
});

// Third-person camera: orbit around the player with the mouse
const CAMERA_TARGET_HEIGHT = 1.4;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 3;
controls.maxDistance = 30;
controls.maxPolarAngle = Math.PI / 2 - 0.05; // don't go below the ground
// Handle for poking at the game from the browser console while developing
const fpArms = createFpArms(camera, player.person);
player.backpack.hand = world.apartment.handSlot; // the backpack's hand slot is what you hold
const reachAt = new THREE.Vector3();

// Dizzy (needs.js: too much beer or smoking): the view rolls and sways, the picture blurs,
// and on foot you drift from side to side
let dizzyTime = 0;
let lastBlur = '';
function updateDizzy(dt) {
  const d = needs.dizzy;
  dizzyTime += dt;
  if (d > 0.001) {
    const t = dizzyTime;
    camera.rotateZ((Math.sin(t * 0.9) + 0.5 * Math.sin(t * 2.3)) * 0.1 * d);
    camera.rotateX(Math.sin(t * 0.63) * 0.05 * d);
    camera.rotateY(Math.sin(t * 0.47 + 1) * 0.07 * d);
    if (player.mode === 'walking') {
      const p = player.person;
      const side = Math.sin(t * 0.8) * 0.9 * d * dt;
      p.position.x += Math.cos(p.rotation.y) * side;
      p.position.z -= Math.sin(p.rotation.y) * side;
    }
  }
  const blur = d > 0.01 ? `blur(${(d * 2.5).toFixed(1)}px) saturate(${(1 + d * 0.5).toFixed(2)})` : '';
  if (blur !== lastBlur) {
    renderer.domElement.style.filter = blur;
    lastBlur = blur;
  }
}
if (import.meta.env.DEV) window.haapaj = { scene, camera, controls, world, player, dayNight, jobs, phone, fpArms, renderer };
const focus = player.getFocus(new THREE.Vector3());
controls.target.copy(focus).setY(focus.y + CAMERA_TARGET_HEIGHT);
camera.position.copy(focus).add(new THREE.Vector3(1, 4, 14)); // (replaced by the start screen camera, then Play)

// ---- First person / third person -----------------------------------------------------
// On foot (walking, sitting, lying) the view is always first person: the mouse aims the
// view (click to capture the mouse, Esc to release).
// On the moped, V switches between first person (a helmet cam that moves with the bike;
// the mouse glances around and the view drifts back to straight ahead) and third person
// (an orbit camera behind the bike). During a crash the view is third person until
// you're back on the bike.
const MOUSE_SENSITIVITY = 0.0025;
const FIRST_PERSON_FOV = 75;
const THIRD_PERSON_FOV = 60;
const GARAGE_FOV = 55;
const RIDING_LOOK_DOWN = 0.3; // rad, riders look a bit down the track, which also shows the bars
let ridingFirstPerson = false; // your choice for the moped (V)
let firstPerson = false; // what the camera is doing right now
const look = { yaw: 0, pitch: 0, lastMove: 0 }; // walking: absolute; riding: offset from the bike
let lastMode = player.mode;
let usingOrbit = true;
let inGarageView = false;

const eyePos = new THREE.Vector3();
const eyeQuat = new THREE.Quaternion();
const turnAround = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); // the eye looks +z, a camera looks -z
const glance = new THREE.Quaternion();
const glanceEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const dir = new THREE.Vector3();

function cameraYaw() {
  camera.getWorldDirection(dir);
  return Math.atan2(-dir.x, -dir.z);
}

const onFoot = () => player.mode === 'walking' || player.mode === 'sitting';

function setFirstPerson(on) {
  firstPerson = on;
  player.setFirstPerson(on);
  camera.fov = on ? FIRST_PERSON_FOV : THIRD_PERSON_FOV;
  camera.updateProjectionMatrix();
  resetLook();
  if (!on && document.pointerLockElement) document.exitPointerLock();
}

// Start looking where the camera already looks (walking) or straight ahead (riding)
function resetLook() {
  look.yaw = player.mode === 'walking' ? cameraYaw() : 0;
  look.pitch = 0;
}

// Put the orbit camera behind the player, looking along yaw (default: the current viewing direction)
function placeOrbitCamera(yaw = cameraYaw()) {
  player.getFocus(focus);
  controls.target.copy(focus).setY(focus.y + CAMERA_TARGET_HEIGHT);
  camera.position.set(focus.x + Math.sin(yaw) * 8, focus.y + 4, focus.z + Math.cos(yaw) * 8);
  camera.lookAt(controls.target);
}

addEventListener('keydown', (e) => {
  // V only changes the view on the moped; on foot it's always first person
  if (e.code === 'KeyV' && !e.repeat && !onFoot()) ridingFirstPerson = !ridingFirstPerson;
});
renderer.domElement.addEventListener('click', () => {
  if (firstPerson && !document.pointerLockElement) renderer.domElement.requestPointerLock();
});
addEventListener('mousemove', (e) => {
  if (!firstPerson || document.pointerLockElement !== renderer.domElement) return;
  const sens = MOUSE_SENSITIVITY / cameraApp.zoom; // slower when the phone camera zooms in
  look.yaw -= e.movementX * sens;
  look.pitch = THREE.MathUtils.clamp(look.pitch - e.movementY * sens, -1.4, 1.4);
  look.lastMove = performance.now();
});

function updateFirstPerson(dt) {
  player.getEye(eyePos, eyeQuat);
  camera.position.copy(eyePos);
  if (player.mode === 'riding') {
    // Glances drift back to straight ahead after a moment without mouse movement
    if (performance.now() - look.lastMove > 800) {
      const k = Math.exp(-dt * 2.5);
      look.yaw *= k;
      look.pitch *= k;
    }
    look.yaw = THREE.MathUtils.clamp(look.yaw, -2.2, 2.2);
    glance.setFromEuler(glanceEuler.set(look.pitch - RIDING_LOOK_DOWN, look.yaw, 0));
    camera.quaternion.copy(eyeQuat).multiply(turnAround).multiply(glance);
  } else {
    camera.rotation.set(look.pitch, look.yaw, 0, 'YXZ');
  }
}

// A small hint about the view keys
const viewHint = document.createElement('div');
Object.assign(viewHint.style, {
  position: 'fixed', top: '12px', left: '12px', padding: '6px 10px', borderRadius: '6px',
  background: 'rgba(0,0,0,0.4)', color: '#fff', font: '12px system-ui, sans-serif', pointerEvents: 'none',
});
document.body.appendChild(viewHint);
function updateViewHint() {
  const locked = document.pointerLockElement === renderer.domElement;
  const mouse = locked ? 'Esc – free mouse' : 'click to look around';
  viewHint.textContent = (onFoot() ? mouse
    : !firstPerson ? 'V – first person' : `V – third person · ${mouse}`)
    + ' · X – phone · hold T – fast-forward time';
}

// Clock in the top-right corner
const clockBox = document.createElement('div');
Object.assign(clockBox.style, {
  position: 'fixed', top: '12px', right: '12px', padding: '6px 10px', borderRadius: '6px',
  background: 'rgba(0,0,0,0.4)', color: '#fff', font: '14px system-ui, sans-serif', pointerEvents: 'none',
  fontVariantNumeric: 'tabular-nums',
});
document.body.appendChild(clockBox);
function updateClock() {
  const { hour, day, fast } = dayNight.state;
  const h = Math.floor(hour);
  const m = Math.floor((hour - h) * 60);
  clockBox.textContent = `Day ${day} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}${fast ? ' ⏩' : ''}`;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  post.setSize(window.innerWidth, window.innerHeight);
  tv.setSize(window.innerWidth, window.innerHeight);
});

// Game loop
const clock = new THREE.Clock();
const before = new THREE.Vector3();
const personPos = new THREE.Vector3();
const delta = new THREE.Vector3();
// ---- Start screen: the town in the rain, the camera slowly circling over it ----------
const rain = createRain(scene);
rain.set(1);
dayNight.state.overcast = 1;
let clearing = false; // after Play: the rain stops and the sky clears
let menuAngle = 0.6;
const menuCenter = new THREE.Vector3(-5, 6, -15);
const start = createStartScreen({
  clock: dayNight.state,
  onPlay() {
    rain.set(0);
    clearing = true;
    // Start on foot at home, looking at your moped (first person picks this up)
    player.getFocus(focus);
    camera.fov = THIRD_PERSON_FOV;
    camera.position.copy(focus).setY(focus.y + 1.7);
    camera.lookAt(SPAWN.bike.x, focus.y + 1.2, SPAWN.bike.z);
  },
});
function updateMenu(dt) {
  menuAngle += dt * 0.035;
  camera.position.set(menuCenter.x + Math.sin(menuAngle) * 105, 30 + Math.sin(menuAngle * 0.7) * 6, menuCenter.z + Math.cos(menuAngle) * 105);
  camera.lookAt(menuCenter);
  start.update(dt);
  const night = dayNight.update(dt, menuCenter, camera.position);
  world.town.setNight(night);
  world.town.updateLights(dt, menuCenter);
  rain.update(dt, camera.position);
  post.setNight(night);
  post.render();
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (start.open) {
    updateMenu(dt);
    return;
  }
  start.update(dt);
  if (clearing) {
    dayNight.state.overcast = Math.max(0, dayNight.state.overcast - dt / 4);
    if (dayNight.state.overcast === 0 && rain.amount < 0.01) clearing = false;
  }
  rain.update(dt, camera.position);

  player.getFocus(before);
  player.update(dt);
  player.getFocus(focus);

  // First person on foot; on the moped whatever you chose with V
  const wantFirst = onFoot() || ridingFirstPerson;
  if (wantFirst !== firstPerson) setFirstPerson(wantFirst);
  // Getting on/off the bike changes what the first-person look angles mean
  if (player.mode !== lastMode) {
    if (firstPerson) resetLook();
    lastMode = player.mode;
  }

  const garageView = player.garageView;
  if (garageView) {
    // Garage menu: a fixed camera in the corner, looking at the bike
    if (!inGarageView) {
      inGarageView = true;
      if (document.pointerLockElement) document.exitPointerLock();
      camera.fov = GARAGE_FOV;
      camera.updateProjectionMatrix();
    }
    camera.position.copy(garageView.position);
    camera.lookAt(garageView.target);
    controls.enabled = false;
    player.setFirstPerson(false);
  } else {
    const orbit = !firstPerson || player.mode === 'crashed';
    if (inGarageView) {
      // Leaving the garage menu: back to the normal view, behind the bike
      inGarageView = false;
      camera.fov = firstPerson ? FIRST_PERSON_FOV : THIRD_PERSON_FOV;
      camera.updateProjectionMatrix();
      if (orbit) placeOrbitCamera(player.heading + Math.PI);
      else resetLook();
    } else if (orbit && !usingOrbit) placeOrbitCamera();
    if (orbit) {
      // Move the camera along with the player (or bike) so it keeps following
      delta.subVectors(focus, before);
      camera.position.add(delta);
      controls.target.add(delta);
    }
    controls.enabled = orbit;
    usingOrbit = orbit;
    player.setFirstPerson(firstPerson && !orbit);
    if (orbit) controls.update(dt);
    else updateFirstPerson(dt);
  }
  // First-person arms on foot (not while lying down, or in the garage menu)
  // The right hand reaches for what the cursor is on (not while holding up the phone's camera)
  const pointedAt = cameraApp.active ? null : player.shop.target ?? world.apartment.fridgeTarget;
  fpArms.update(dt, onFoot() && !usingOrbit && !garageView && !player.seating.seat?.lie,
    pointedAt ? pointedAt.getWorldPosition(reachAt) : null);
  updateDizzy(dt);
  cameraApp.update(dt);
  world.garage.update(focus, !!garageView);
  world.smarket.update(focus, !usingOrbit);
  // (after the S-market, which shows the floors above again when you're outside it)
  world.apartment.update(dt, focus, player.person, player.mode === 'walking', !usingOrbit, player.backpack, player.sitting);

  // Day and night: sky, sun/moon, and everything that lights up in the dark
  const night = dayNight.update(dt, focus, camera.position);
  world.town.setNight(night);
  world.town.updateLights(dt, focus);
  player.setNight(night);

  updateViewHint();
  updateClock();
  post.setNight(night);
  jobs.update(dt, focus, player.person.getWorldPosition(personPos), player.mode === 'walking');
  npcs.update(dt, focus, personPos, player.mode === 'walking', player.mode === 'riding' ? player.bike : null, camera, player.person);
  world.pizzeria.update(dt, focus, !usingOrbit);
  drugstore.update(dt, focus, !usingOrbit, player.mode === 'walking');
  needs.update();
  world.realEstate.update(dt, player.seating, player.mode === 'walking');
  phone.update();
  post.render();
  cameraApp.afterRender(); // (a photo is the frame just drawn)
  tv.render();
});
