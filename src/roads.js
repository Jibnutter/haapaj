import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_SIZE, ROAD_WIDTH, SIDEWALK_WIDTH, PAVED_HALF_WIDTH, STREETS_X, STREETS_Z, AVENUES } from './config.js';
import { canvasTexture, speckle, groundMaterial, flatRectGeometry } from './surfaces.js';

const TEXTURE_LENGTH = 8; // m of road covered by one repeat of the marked road texture
const ROAD_Y = 0.02;
const SIDEWALK_Y = 0.04;
const AVENUE_Y = 0.045; // avenues are drawn over the streets they cross
const AVENUE_SIDEWALK_Y = 0.05;

// The streets (STREETS_X / STREETS_Z in config.js) with sidewalks and zebra crossings,
// and the diagonal avenues across them.
// All the pieces sharing a material are merged into one mesh, so the whole network is
// only a handful of draw calls.
export function createRoads(scene) {
  const roads = new THREE.Group();
  roads.name = 'roads';
  scene.add(roads);

  const half = ROAD_WIDTH / 2;
  const outer = half + SIDEWALK_WIDTH;
  const edge = WORLD_SIZE / 2;

  const marked = [];
  const plain = [];
  const sidewalks = [];
  const stripes = [];
  const avenues = [];
  const avenueWalks = [];

  // A street at `c` along one axis, crossed at `crossings` by the other axis's streets.
  // along(a, b) gives a flat rect from a to b along the street, between offsets u0..u1 across.
  const street = (c, crossings, ns) => {
    const stops = [-edge, ...crossings, edge];
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      const startCrossing = crossings.includes(a);
      const endCrossing = crossings.includes(b);
      const a0 = startCrossing ? a + half : a;
      const b0 = endCrossing ? b - half : b;
      marked.push(ns ? roadStrip(c, a0, c, b0) : roadStrip(a0, c, b0, c));
      // Sidewalks: east-west ones run into the corners; north-south ones stop short of them
      const sa = startCrossing ? a + (ns ? outer : half) : a;
      const sb = endCrossing ? b - (ns ? outer : half) : b;
      for (const s of [-1, 1]) {
        sidewalks.push(ns
          ? flatRectGeometry(Math.min(c + s * half, c + s * outer), sa, Math.max(c + s * half, c + s * outer), sb, SIDEWALK_Y)
          : flatRectGeometry(sa, Math.min(c + s * half, c + s * outer), sb, Math.max(c + s * half, c + s * outer), SIDEWALK_Y));
      }
    }
  };
  for (const x of STREETS_X) street(x, STREETS_Z, true);
  for (const z of STREETS_Z) street(z, STREETS_X, false);

  // Crossings: plain asphalt in the middle and a zebra crossing on each arm
  const count = 6;
  const stripeW = 0.5;
  for (const x of STREETS_X) {
    for (const z of STREETS_Z) {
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

  // Avenues: a marked road along each, and sidewalks in short pieces that leave gaps
  // where they cross the streets
  for (const a of AVENUES) {
    avenues.push(roadStrip(a.x0, a.z0, a.x1, a.z1, AVENUE_Y));
    const len = Math.hypot(a.x1 - a.x0, a.z1 - a.z0);
    const dx = (a.x1 - a.x0) / len;
    const dz = (a.z1 - a.z0) / len;
    const step = 2;
    for (let t = 0; t < len; t += step) {
      const mx = a.x0 + dx * (t + step / 2);
      const mz = a.z0 + dz * (t + step / 2);
      const nearStreet = STREETS_X.some((c) => Math.abs(mx - c) < PAVED_HALF_WIDTH + 2.5)
        || STREETS_Z.some((c) => Math.abs(mz - c) < PAVED_HALF_WIDTH + 2.5);
      if (nearStreet) continue;
      for (const s of [-1, 1]) avenueWalks.push(sideStrip(a.x0 + dx * t, a.z0 + dz * t, dx, dz, step, s * half, s * outer));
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
  add(avenues, groundMaterial(createMarkedRoadTexture(), 4));
  add(avenueWalks, groundMaterial(createSidewalkTexture(), 5));
  return roads;
}

// A flat strip `length` m long starting at (x, z) going along (dx, dz), between offsets
// u0 and u1 to its side. UVs in meters (one sidewalk slab per 2 m).
function sideStrip(x, z, dx, dz, length, u0, u1) {
  const nx = -dz;
  const nz = dx;
  const p = (along, across) => [x + dx * along + nx * across, AVENUE_SIDEWALK_Y, z + dz * along + nz * across];
  const g = new THREE.BufferGeometry();
  const quad = [p(0, u0), p(0, u1), p(length, u0), p(length, u1)];
  g.setAttribute('position', new THREE.Float32BufferAttribute(quad.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0 / 2, 0, u1 / 2, 0, u0 / 2, length / 2, u1 / 2, length / 2], 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  // Face up whichever way the strip runs
  const ax = quad[2][0] - quad[0][0];
  const az = quad[2][2] - quad[0][2];
  const bx = quad[1][0] - quad[0][0];
  const bz = quad[1][2] - quad[0][2];
  const up = az * bx - ax * bz > 0;
  g.setIndex(up ? [0, 2, 1, 1, 2, 3] : [0, 1, 2, 1, 3, 2]);
  return g.toNonIndexed();
}

// A straight road strip from (x0, z0) to (x1, z1). u runs across the road, v along it.
function roadStrip(x0, z0, x1, z1, y = ROAD_Y) {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const length = Math.hypot(dx, dz);
  const sx = (-dz / length) * (ROAD_WIDTH / 2);
  const sz = (dx / length) * (ROAD_WIDTH / 2);
  const v = length / TEXTURE_LENGTH;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    x0 - sx, y, z0 - sz,
    x0 + sx, y, z0 + sz,
    x1 - sx, y, z1 - sz,
    x1 + sx, y, z1 + sz,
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
