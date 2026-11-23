import * as THREE from 'three';
import { WORLD_SIZE, STREETS, PAVED_HALF_WIDTH } from './config.js';
import { createRoads, pavingMaterial } from './roads.js';
import { flatRect } from './surfaces.js';
import { createBuilding, createBikeShop, createGarage, createSMarket } from './buildings.js';
import { createJumps, heightAt, JUMPS_AREA } from './jumps.js';
import { createTown } from './town.js';

export { WORLD_SIZE };

// Map layout (north is -z, east is +x; seen from the start the camera looks north).
// The center of town is hand-made, around the crossroads at (0, 0):
//
//   [ square bldg ][S]  | [      BIKE SHOP      ][GARAGE]     S = S-market, ride in from the east
//   --------------------+-----------------------   east-west road
//   [ crooked building] | [ dirt jumps          ]
//                       north-south road
//
// Around it is a grid of streets every 100 m with generated blocks and parks (town.js).
//
// Returns what the player and moped need to know about the world.
export function createWorld(scene) {
  // Lights. Their colors, strength and direction are driven by the day/night cycle
  // (daynight.js), and the sun's shadow area follows the player.
  const hemi = new THREE.HemisphereLight(0xbfe3ff, 0x4a6b3a, 0.8);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = 45;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 200 });
  sun.shadow.bias = -0.0005;
  sun.position.set(30, 50, 20);
  scene.add(sun);
  scene.add(sun.target);

  // Grass ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE),
    new THREE.MeshStandardMaterial({ map: createGrassTexture(), roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  createRoads(scene);
  createJumps(scene);

  // Paved forecourt between the road and the bike shop and its garage
  scene.add(flatRect(13, -11, 61, -6, 0.04, pavingMaterial()));

  // Buildings (each one also becomes a solid collider)
  const special = [
    // North-west: square building. Its ground floor is split: the west part has the door
    // facing the crossing, the east part is the S-market (below)
    createBuilding(scene, { x: -28, z: -23, width: 12, depth: 22, height: 3.5, parapet: false, wall: '#d9c9a3', front: 'south' }),
    // North-east: the bike shop along the road
    createBikeShop(scene, { x: 31, z: -18, width: 36, depth: 14, height: 6 }),
    // South-west: slightly crooked building, like in the sketch
    createBuilding(scene, {
      x: -24, z: 24, width: 22, depth: 19, height: 14, rot: 0.1,
      wall: '#b9c6cf', trim: '#4a5560', glass: '#2b3f52', front: 'north',
    }),
  ].map((b) => b.collider);

  // The square building's upper floors, over its whole footprint (no collider: they're
  // above your head), and the S-market in the east part of its ground floor, facing the
  // north-south road, with paving from the sidewalk up to the door. You can ride in.
  const squareTop = createBuilding(scene, {
    x: -23, z: -23, width: 22, depth: 22, height: 10.5, base: 3.5, door: false, wall: '#d9c9a3',
  });
  const smarket = createSMarket(scene, { x0: -22, x1: -12, z0: -34, z1: -12, hide: [squareTop.group] });
  special.push(...smarket.colliders);
  scene.add(flatRect(-12, -33, -6, -13, 0.04, pavingMaterial()));

  // Garage on the east end of the bike shop: drive in to pick a moped
  const garage = createGarage(scene, { x0: 49, x1: 61, z0: -24, z1: -11 });
  special.push(...garage.colliders);

  // The rest of the town: generated blocks, parks and streetlights
  const town = createTown(scene);
  const colliders = [...special, ...town.colliders];

  return { sun, hemi, colliders, heightAt, surfaceAt, town, garage, smarket };
}

// Tyre grip (friction coefficient) and rolling resistance of the ground at a point
const SURFACES = {
  asphalt: { name: 'asphalt', grip: 1.0, roll: 0.015 },
  dirt: { name: 'dirt', grip: 0.8, roll: 0.035 },
  grass: { name: 'grass', grip: 0.6, roll: 0.06 },
};
export function surfaceAt(x, z) {
  const a = JUMPS_AREA;
  if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return SURFACES.dirt;
  if (STREETS.some((c) => Math.abs(x - c) < PAVED_HALF_WIDTH || Math.abs(z - c) < PAVED_HALF_WIDTH)) return SURFACES.asphalt;
  if (x > 13 && x < 61 && z > -24 && z < -6) return SURFACES.asphalt; // bike shop forecourt and garage floor
  if (x > -22 && x < -6 && z > -33 && z < -13) return SURFACES.asphalt; // S-market floor and the paving in front
  return SURFACES.grass;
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
