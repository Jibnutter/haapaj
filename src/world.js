import * as THREE from 'three';
import { createRoads } from './roads.js';

export const WORLD_SIZE = 200;

export function createWorld(scene) {
  // Sky + fog
  const skyColor = new THREE.Color(0x87ceeb);
  scene.background = skyColor;
  scene.fog = new THREE.Fog(skyColor, 60, 180);

  // Lights
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x4a6b3a, 0.8);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.position.set(30, 50, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = 50;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 150 });
  scene.add(sun);

  // Ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE),
    new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  createRoads(scene);

  // Reference cube so you can judge scale and see shadows (1 unit = 1 meter)
  const cube = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: 0xe07a3f })
  );
  cube.position.set(-7, 0.5, -7);
  cube.castShadow = true;
  scene.add(cube);

  return { ground, sun };
}

// Procedural checkered grass texture, no image assets needed
function createGrassTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const half = size / 2;
  ctx.fillStyle = '#5a9e4b';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#528f44';
  ctx.fillRect(0, 0, half, half);
  ctx.fillRect(half, half, half, half);
  // Speckle noise for a bit of texture
  for (let i = 0; i < 3000; i++) {
    const shade = 70 + Math.random() * 60;
    ctx.fillStyle = `rgba(${shade * 0.6}, ${shade * 1.3}, ${shade * 0.5}, 0.25)`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(WORLD_SIZE / 4, WORLD_SIZE / 4); // each checker = 2m
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
