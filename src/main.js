import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createWorld } from './world.js';
import { createPlayer } from './player.js';

// Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// Scene + camera
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(0, 5, 12);

createWorld(scene);
const player = createPlayer(scene, camera);

// Third-person camera: orbit around the player with the mouse
const CAMERA_TARGET_HEIGHT = 1.4;
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.minDistance = 3;
controls.maxDistance = 30;
controls.maxPolarAngle = Math.PI / 2 - 0.05; // don't go below the ground
const focus = player.getFocus(new THREE.Vector3());
controls.target.copy(focus).setY(CAMERA_TARGET_HEIGHT);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Game loop
const clock = new THREE.Clock();
const before = new THREE.Vector3();
const delta = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);

  player.getFocus(before);
  player.update(dt);

  // Move the camera along with the player (or moped) so it keeps following
  delta.subVectors(player.getFocus(focus), before);
  camera.position.add(delta);
  controls.target.add(delta);

  controls.update(dt);
  renderer.render(scene, camera);
});
