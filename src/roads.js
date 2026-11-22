import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_SIZE, ROAD_WIDTH, SIDEWALK_WIDTH, STREETS } from './config.js';
import { canvasTexture, speckle, groundMaterial, flatRectGeometry } from './surfaces.js';

const TEXTURE_LENGTH = 8; // m of road covered by one repeat of the marked road texture
const ROAD_Y = 0.02;
const SIDEWALK_Y = 0.04;

// A grid of streets (see STREETS in config.js) with sidewalks and zebra crossings.
// All the pieces sharing a material are merged into one mesh, so the whole network is
// only a handful of draw calls.
export function createRoads(scene) {
  const roads = new THREE.Group();
  roads.name = 'roads';
  scene.add(roads);

  const half = ROAD_WIDTH / 2;
  const outer = half + SIDEWALK_WIDTH;
  const edge = WORLD_SIZE / 2;
  // Points along a street where it starts, crosses another street, or ends
  const stops = [-edge, ...STREETS, edge];

  const marked = [];
  const plain = [];
  const sidewalks = [];
  const stripes = [];

  for (const c of STREETS) {
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      const startCrossing = STREETS.includes(a);
      const endCrossing = STREETS.includes(b);
      const a0 = startCrossing ? a + half : a;
      const b0 = endCrossing ? b - half : b;
      // Road running north-south at x = c, and east-west at z = c
      marked.push(roadStrip(c, a0, c, b0), roadStrip(a0, c, b0, c));

      // Sidewalks. East-west ones run into the corners; north-south ones stop short of them.
      const sa = startCrossing ? a + outer : a;
      const sb = endCrossing ? b - outer : b;
      for (const s of [-1, 1]) {
        sidewalks.push(flatRectGeometry(c + s * half, sa, c + s * outer, sb, SIDEWALK_Y));
        sidewalks.push(flatRectGeometry(startCrossing ? a + half : a, c + s * half, endCrossing ? b - half : b, c + s * outer, SIDEWALK_Y));
      }
    }
  }

  // Crossings: plain asphalt in the middle and a zebra crossing on each arm
  const count = 6;
  const stripeW = 0.5;
  for (const x of STREETS) {
    for (const z of STREETS) {
      plain.push(flatRectGeometry(x - half, z - half, x + half, z + half, ROAD_Y, 4));
      const from = half + 1;
      const to = from + 3;
      for (const s of [-1, 1]) {
        for (let i = 0; i < count; i++) {
          const o = -half + 0.5 + i * ((ROAD_WIDTH - 1 - stripeW) / (count - 1));
          stripes.push(flatRectGeometry(x + o, z + s * from, x + o + stripeW, z + s * to, ROAD_Y));
          stripes.push(flatRectGeometry(x + s * from, z + o, x + s * to, z + o + stripeW, ROAD_Y));
        }
      }
    }
  }

  const add = (geometries, material) => {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
    mesh.receiveShadow = true;
    roads.add(mesh);
  };
  add(marked, groundMaterial(createMarkedRoadTexture(), 1));
  add(plain, groundMaterial(createAsphaltTexture(), 1));
  add(sidewalks, pavingMaterial());
  add(stripes, groundMaterial(null, 3, { color: 0xe8e8e0 }));
  return roads;
}

// A straight road strip from (x0, z0) to (x1, z1). u runs across the road, v along it.
function roadStrip(x0, z0, x1, z1) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const length = Math.hypot(dx, dz);
  const sx = (-dz / length) * (ROAD_WIDTH / 2);
  const sz = (dx / length) * (ROAD_WIDTH / 2);
  const v = length / TEXTURE_LENGTH;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    x0 - sx, ROAD_Y, z0 - sz,
    x0 + sx, ROAD_Y, z0 + sz,
    x1 - sx, ROAD_Y, z1 - sz,
    x1 + sx, ROAD_Y, z1 + sz,
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, v, 1, v], 2));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  // Wind the triangles so they face up whichever way the strip runs
  // (y of (v2 - v0) x (v1 - v0) is dz*sx - dx*sz; positive means the first order faces up)
  const firstFacesUp = dz * sx - dx * sz > 0;
  geometry.setIndex(firstFacesUp ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]);
  return geometry.toNonIndexed();
}

function drawAsphalt(ctx, w, h) {
  ctx.fillStyle = '#4a4a4f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < (w * h) / 10; i++) {
    const shade = 55 + Math.random() * 40;
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade + 4}, 0.5)`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }
}

// Asphalt with white edge lines and a dashed center line (3 m dash, 5 m gap)
function createMarkedRoadTexture() {
  const w = 256;
  const h = Math.round(256 * (TEXTURE_LENGTH / ROAD_WIDTH));
  const pxPerM = w / ROAD_WIDTH;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawAsphalt(ctx, w, h);
  const lineW = 0.15 * pxPerM;
  const inset = 0.3 * pxPerM;
  ctx.fillStyle = '#e8e8e0';
  ctx.fillRect(inset, 0, lineW, h);
  ctx.fillRect(w - inset - lineW, 0, lineW, h);
  ctx.fillRect(w / 2 - lineW / 2, 0, lineW, 3 * pxPerM);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createAsphaltTexture() {
  return canvasTexture(256, (ctx, size) => drawAsphalt(ctx, size, size));
}

// Paving for sidewalks and forecourts
let paving = null;
export function pavingMaterial(layer = 2) {
  if (!paving) paving = groundMaterial(createSidewalkTexture(), layer);
  return paving;
}

// Concrete slabs, one 2 m slab per tile
function createSidewalkTexture() {
  return canvasTexture(128, (ctx, size) => {
    ctx.fillStyle = '#b9b6ae';
    ctx.fillRect(0, 0, size, size);
    speckle(ctx, size, 1500, () => `rgba(${120 + Math.random() * 80}, ${118 + Math.random() * 80}, 110, 0.35)`);
    ctx.strokeStyle = '#8f8c85';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, size - 2, size - 2);
  });
}
