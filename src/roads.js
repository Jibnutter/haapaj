import * as THREE from 'three';
import { WORLD_SIZE, ROAD_WIDTH, SIDEWALK_WIDTH } from './config.js';
import { canvasTexture, speckle, groundMaterial, flatRect } from './surfaces.js';

const TEXTURE_LENGTH = 8; // m of road covered by one repeat of the marked road texture
const ROAD_Y = 0.02;
const SIDEWALK_Y = 0.04;

// Two straight roads crossing in the middle of the map, with sidewalks and zebra crossings.
export function createRoads(scene) {
  const roads = new THREE.Group();
  roads.name = 'roads';
  scene.add(roads);

  const half = ROAD_WIDTH / 2;
  const end = WORLD_SIZE / 2;
  const roadMat = groundMaterial(createMarkedRoadTexture(), 1);
  const asphaltMat = groundMaterial(createAsphaltTexture(), 1);
  const sidewalkMat = groundMaterial(createSidewalkTexture(), 2);
  const stripeMat = groundMaterial(null, 3, { color: 0xe8e8e0 });

  // Four road arms going out from the crossing, plus plain asphalt in the middle
  const arms = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (const [dx, dz] of arms) {
    roads.add(roadArm(new THREE.Vector3(dx * half, 0, dz * half), new THREE.Vector3(dx * end, 0, dz * end), roadMat));
  }
  roads.add(flatRect(-half, -half, half, half, ROAD_Y, asphaltMat, 4));

  // Sidewalks along both sides of every arm. East-west ones run all the way to the
  // corner; north-south ones stop there so they don't overlap.
  const inner = half;
  const outer = half + SIDEWALK_WIDTH;
  for (const s of [-1, 1]) {
    roads.add(flatRect(inner, s * inner, end, s * outer, SIDEWALK_Y, sidewalkMat));
    roads.add(flatRect(-end, s * inner, -inner, s * outer, SIDEWALK_Y, sidewalkMat));
    roads.add(flatRect(s * inner, outer, s * outer, end, SIDEWALK_Y, sidewalkMat));
    roads.add(flatRect(s * inner, -end, s * outer, -outer, SIDEWALK_Y, sidewalkMat));
  }

  // Zebra crossings on each arm, just outside the crossing
  const stripes = 6;
  const stripeW = 0.5;
  const from = half + 1;
  const to = from + 3;
  for (const s of [-1, 1]) {
    for (let i = 0; i < stripes; i++) {
      const a = -half + 0.5 + i * ((ROAD_WIDTH - 1 - stripeW) / (stripes - 1));
      // across the north/south arms
      roads.add(flatRect(a, s * from, a + stripeW, s * to, ROAD_Y, stripeMat));
      // across the east/west arms
      roads.add(flatRect(s * from, a, s * to, a + stripeW, ROAD_Y, stripeMat));
    }
  }

  return roads;
}

// A straight road strip from start to end. u runs across the road, v along it.
function roadArm(start, end, material) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const length = dir.length();
  dir.normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(ROAD_WIDTH / 2);
  const v = length / TEXTURE_LENGTH;

  const positions = [
    start.x - side.x, ROAD_Y, start.z - side.z,
    start.x + side.x, ROAD_Y, start.z + side.z,
    end.x - side.x, ROAD_Y, end.z - side.z,
    end.x + side.x, ROAD_Y, end.z + side.z,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, v, 1, v], 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.computeVertexNormals();
  if (geometry.attributes.normal.getY(0) < 0) {
    geometry.setIndex([0, 1, 2, 1, 3, 2]);
    geometry.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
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
export function pavingMaterial(layer = 2) {
  return groundMaterial(createSidewalkTexture(), layer);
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
