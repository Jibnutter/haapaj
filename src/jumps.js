import * as THREE from 'three';
import { canvasTexture, speckle, groundMaterial } from './surfaces.js';

// Dirt jumps area in the south-east corner of the map (x and z both positive).
export const JUMPS_AREA = { x0: 13, z0: 13, x1: 86, z1: 86 };
const EDGE = 1.5; // m, how far the sides of a jump slope down to the ground

// Each jump runs in a direction (dir = angle like rotation.y, 0 = +z, PI/2 = +x),
// starting at (x, z). halfWidth is half its width across. Profiles give height
// along the jump (s = meters from the start).
const FEATURES = [
  // Two tabletops in a row along the road
  { type: 'tabletop', x: 18, z: 24, dir: Math.PI / 2, halfWidth: 3, h: 1.3, up: 4.5, top: 5, down: 6 },
  { type: 'tabletop', x: 42, z: 24, dir: Math.PI / 2, halfWidth: 3, h: 1.8, up: 5, top: 6, down: 7 },
  // A gap jump: kicker, 4.5 m gap, landing (needs some speed or you case it)
  { type: 'kicker', x: 20, z: 46, dir: Math.PI / 2, halfWidth: 2.5, h: 1.5, up: 4.5, back: 2.5 },
  { type: 'landing', x: 31.5, z: 46, dir: Math.PI / 2, halfWidth: 3, h: 1.5, front: 2.5, down: 7 },
  // Rollers along the east side
  { type: 'rollers', x: 76, z: 20, dir: 0, halfWidth: 3, h: 0.6, len: 7, count: 5 },
  // Big tabletop going back west
  { type: 'tabletop', x: 72, z: 74, dir: -Math.PI / 2, halfWidth: 3.5, h: 2.2, up: 6, top: 7, down: 8 },
  // Round hills
  { type: 'dome', x: 48, z: 60, r: 8, h: 2.5 },
  { type: 'dome', x: 24, z: 72, r: 6, h: 1.5 },
];

const smooth = (t) => t * t * (3 - 2 * t);

// Take-off ramp shape (0..1 -> 0..1): curves up for the first 60%, then a straight lip,
// like real kickers. A lip that is still curving would flip the bike backwards.
const CURVE_PART = 0.6;
const LIP_SLOPE = 1 / (1 - CURVE_PART / 2);
const kicker = (t) => (t < CURVE_PART ? (LIP_SLOPE * t * t) / (2 * CURVE_PART) : LIP_SLOPE * (t - CURVE_PART / 2));

function profile(f, s) {
  switch (f.type) {
    case 'tabletop': {
      if (s < 0 || s > f.up + f.top + f.down) return 0;
      if (s < f.up) return f.h * kicker(s / f.up);
      if (s < f.up + f.top) return f.h;
      return f.h * (1 - smooth((s - f.up - f.top) / f.down));
    }
    case 'kicker': {
      if (s < 0 || s > f.up + f.back) return 0;
      if (s < f.up) return f.h * kicker(s / f.up);
      return f.h * (1 - smooth((s - f.up) / f.back));
    }
    case 'landing': {
      if (s < 0 || s > f.front + f.down) return 0;
      if (s < f.front) return f.h * smooth(s / f.front);
      return f.h * (1 - smooth((s - f.front) / f.down));
    }
    case 'rollers': {
      if (s < 0 || s > f.len * f.count) return 0;
      return f.h * 0.5 * (1 - Math.cos((2 * Math.PI * s) / f.len));
    }
    default:
      return 0;
  }
}

function featureHeight(f, x, z) {
  const dx = x - f.x;
  const dz = z - f.z;
  if (f.type === 'dome') {
    const d = Math.hypot(dx, dz);
    return d >= f.r ? 0 : f.h * 0.5 * (1 + Math.cos((Math.PI * d) / f.r));
  }
  const fx = Math.sin(f.dir);
  const fz = Math.cos(f.dir);
  const s = dx * fx + dz * fz; // along the jump
  const l = Math.abs(dx * fz - dz * fx); // sideways from its center line
  if (l > f.halfWidth + EDGE) return 0;
  const h = profile(f, s);
  if (h === 0 || l <= f.halfWidth) return h;
  return h * (1 - smooth((l - f.halfWidth) / EDGE));
}

// Ground height anywhere in the world (0 outside the jumps area)
export function heightAt(x, z) {
  const a = JUMPS_AREA;
  if (x < a.x0 || x > a.x1 || z < a.z0 || z > a.z1) return 0;
  let h = 0;
  for (const f of FEATURES) h = Math.max(h, featureHeight(f, x, z));
  return h;
}

export function createJumps(scene) {
  const a = JUMPS_AREA;
  const width = a.x1 - a.x0;
  const depth = a.z1 - a.z0;
  const step = 0.4; // m between terrain vertices
  const geometry = new THREE.PlaneGeometry(width, depth, Math.round(width / step), Math.round(depth / step));
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(a.x0 + width / 2, 0, a.z0 + depth / 2);

  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightAt(x, z) + 0.03);
    uv.setXY(i, x / 4, z / 4);
  }
  geometry.computeVertexNormals();

  const dirt = new THREE.Mesh(geometry, groundMaterial(createDirtTexture(), 1));
  dirt.receiveShadow = true;
  dirt.castShadow = true;
  dirt.name = 'jumps';
  scene.add(dirt);

  scene.add(createSign('JUMPS', 15.5, 14.5, -3 * Math.PI / 4));
  return dirt;
}

function createDirtTexture() {
  return canvasTexture(256, (ctx, size) => {
    ctx.fillStyle = '#8a6a45';
    ctx.fillRect(0, 0, size, size);
    speckle(ctx, size, 9000, () => {
      const v = Math.random();
      return v < 0.5 ? 'rgba(100, 74, 46, 0.6)' : v < 0.85 ? 'rgba(160, 128, 90, 0.5)' : 'rgba(70, 52, 34, 0.7)';
    });
  });
}

// A wooden sign on two posts, facing the given direction
function createSign(text, x, z, rot) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rot;
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 });
  for (const px of [-1.1, 1.1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 0.15), wood);
    post.position.set(px, 1.2, -0.06);
    post.castShadow = true;
    group.add(post);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a77b4f';
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#1f5fa8';
  ctx.font = 'bold 120px "Comic Sans MS", "Marker Felt", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 100);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.05, 0.08),
    [wood, wood, wood, wood, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), wood]);
  board.position.y = 1.9;
  board.castShadow = true;
  group.add(board);
  return group;
}
