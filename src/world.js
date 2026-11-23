import * as THREE from 'three';
import { WORLD_SIZE, onRoad, ROAD_WIDTH, STREETS_X, STREETS_Z, AVENUES, avenueDistance } from './config.js';
import { createRoads, pavingMaterial } from './roads.js';
import { flatRect } from './surfaces.js';
import { createBuilding, createBikeShop, createGarage, createSMarket } from './buildings.js';
import { createJumps, heightAt, JUMPS_AREA } from './jumps.js';
import { createApartment } from './apartment.js';
import { createForest } from './forest.js';
import { createPizzeria } from './pizzeria.js';
import { createRealEstate } from './realestate.js';
import { createTown } from './town.js';

export { WORLD_SIZE };

// Map layout (north is -z, east is +x; seen from the start the camera looks north).
// The center of town is hand-made, around the crossroads at (0, 0):
//
//   [ home ][S]         | [      BIKE SHOP      ][GARAGE]     home = your apartment, S = S-market
//   --------------------+-----------------------   east-west road
//   [ crooked building] | [ dirt jumps          ]
//                       north-south road
//
// Around it are unevenly spaced streets and two diagonal avenues (config.js), with
// generated blocks, houses and parks (town.js).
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
  sun.shadow.normalBias = 0.03;
  sun.position.set(30, 50, 20);
  scene.add(sun);
  scene.add(sun.target);

  // Grass ground: a repeating grass texture, with big soft patches of lighter, darker and
  // drier grass (vertex colors) so the repeats don't show
  const groundGeo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 150, 150).rotateX(-Math.PI / 2);
  groundGeo.setAttribute('color', grassPatches(groundGeo));
  const ground = new THREE.Mesh(groundGeo,
    new THREE.MeshStandardMaterial({ map: createGrassTexture(), vertexColors: true, roughness: 1 }));
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  createRoads(scene);
  createJumps(scene);

  // Paved forecourt between the road and the bike shop and its garage
  scene.add(flatRect(13, -11, 61, -6, 0.04, pavingMaterial()));

  // Buildings (each one also becomes a solid collider)
  const special = [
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
  // The west part of its ground floor is the player's apartment, front door facing the crossing
  const apartment = createApartment(scene, { x0: -34, x1: -22, z0: -34, z1: -12, hide: [squareTop.group] });
  special.push(...apartment.colliders);
  scene.add(flatRect(-12, -33, -6, -13, 0.04, pavingMaterial()));

  // Garage on the east end of the bike shop: drive in to pick a moped
  const garage = createGarage(scene, { x0: 49, x1: 61, z0: -24, z1: -11 });
  special.push(...garage.colliders);

  // A pizzeria on the main north-south street, just north of the bike shop (pizza jobs
  // start here)
  const pizzeria = createPizzeria(scene, { x0: 8, x1: 20, z0: -52, z1: -38 });
  special.push(...pizzeria.colliders);

  // The rest of the town: generated blocks, parks and streetlights
  const town = createTown(scene);
  // Around it all: a fence at the edge of the world, and forest beyond
  const forest = createForest(scene);
  const colliders = [...special, ...town.colliders, ...forest.colliders];
  // The broker, the house for sale and the skyscraper (they add their own colliders,
  // and take the house door's away once you own it)
  const realEstate = createRealEstate(scene, { colliders });

  // What your feet are on, for footstep sounds (see footsteps.js)
  function footMaterial(x, z, y = 0) {
    const p = { x, z };
    const owned = realEstate.material(x, z, y);
    if (owned) return owned;
    if (apartment.isInside(p)) return 'wood';
    if (smarket.isInside(p) || pizzeria.isInside(p)) return 'tile';
    if (x > 49 && x < 61 && z > -24 && z < -11) return 'concrete'; // the bike shop's garage
    const a = JUMPS_AREA;
    if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return 'dirt';
    const half = ROAD_WIDTH / 2;
    if (STREETS_X.some((c) => Math.abs(x - c) < half) || STREETS_Z.some((c) => Math.abs(z - c) < half)
      || AVENUES.some((av) => avenueDistance(x, z, av) < half)) return 'asphalt';
    if (onRoad(x, z)) return 'pavement'; // sidewalks
    if ((x > 13 && x < 61 && z > -11 && z < -6) || (x > -12 && x < -6 && z > -33 && z < -13)) return 'pavement'; // forecourts
    return 'grass';
  }

  return { sun, hemi, colliders, heightAt, surfaceAt, footMaterial, town, garage, smarket, apartment, pizzeria, realEstate, apartmentHide: [squareTop.group] };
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
  if (onRoad(x, z)) return SURFACES.asphalt;
  if (x > 13 && x < 61 && z > -24 && z < -6) return SURFACES.asphalt; // bike shop forecourt and garage floor
  if (x > -34 && x < -6 && z > -33.8 && z < -12.2) return SURFACES.asphalt; // apartment and S-market floors, paving
  return SURFACES.grass;
}

// Grass texture: many short blades in a few shades over dark soil, 4 m per tile
function createGrassTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4d6636';
  ctx.fillRect(0, 0, size, size);
  // Blades, drawn wrapped around the edges so the tile repeats without seams
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 3 + Math.random() * 6;
    const lean = (Math.random() - 0.5) * 3;
    const l = 24 + Math.random() * 24;
    const h = 70 + Math.random() * 32;
    ctx.strokeStyle = `hsl(${h}, ${22 + Math.random() * 22}%, ${l}%)`;
    ctx.lineWidth = 1 + Math.random() * 0.8;
    for (const [ox, oy] of [[0, 0], [-size, 0], [0, -size], [-size, -size]]) {
      if ((ox && x < size - 8) || (oy && y < size - 8)) continue;
      ctx.beginPath();
      ctx.moveTo(x + ox, y + oy);
      ctx.lineTo(x + ox + lean, y + oy - len);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(WORLD_SIZE / 4, WORLD_SIZE / 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

// Smooth random patches over the ground, as vertex colors that tint the grass texture
function grassPatches(geometry) {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const waves = Array.from({ length: 6 }, () => ({
    fx: (Math.random() - 0.5) * 0.08, fz: (Math.random() - 0.5) * 0.08, p: Math.random() * 6.3,
  }));
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    let n = 0;
    for (const w of waves) n += Math.sin(x * w.fx + z * w.fz + w.p);
    n /= waves.length; // about -1..1
    const dry = Math.max(0, Math.sin(x * 0.021 + 1.3) * Math.sin(z * 0.017 + 0.4)) * 0.5;
    c.setRGB(1 + dry * 0.6, 1 + dry * 0.2, 1 - dry * 0.35).multiplyScalar(1 + n * 0.3);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  return new THREE.BufferAttribute(colors, 3);
}
