import * as THREE from 'three';

const FLOOR_HEIGHT = 3.5; // m per window row
const WINDOW_SPACING = 3.5; // m per window column

// A simple building: walls with windows, a flat roof with a low edge, and a door.
// front: which side the door is on, 'north' (-z), 'south' (+z), 'east' (+x) or 'west' (-x),
// before rotation. Returns { group, collider } where collider is used by collision.js.
export function createBuilding(scene, {
  x, z, width, depth, height, rot = 0,
  wall = '#d9c9a3', trim = '#6b5a45', glass = '#3d5a73', front = 'south', windows = true,
}) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rot;
  scene.add(group);

  // Walls: BoxGeometry face order is +x, -x, +y, -y, +z, -z
  const sideMat = windows ? wallMaterial(wall, glass, depth, height) : new THREE.MeshStandardMaterial({ color: wall, roughness: 0.85 });
  const frontMat = windows ? wallMaterial(wall, glass, width, height) : sideMat;
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x5a5a5e, roughness: 0.9 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth),
    [sideMat, sideMat, roofMat, roofMat, frontMat, frontMat]);
  box.position.y = height / 2;
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);

  // Roof edge (parapet)
  const trimMat = new THREE.MeshStandardMaterial({ color: trim, roughness: 0.8 });
  const edge = (w, d, px, pz) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), trimMat);
    m.position.set(px, height + 0.3, pz);
    m.castShadow = true;
    group.add(m);
  };
  edge(width + 0.3, 0.3, 0, depth / 2);
  edge(width + 0.3, 0.3, 0, -depth / 2);
  edge(0.3, depth, width / 2, 0);
  edge(0.3, depth, -width / 2, 0);

  // Door
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.5, 0.12),
    new THREE.MeshStandardMaterial({ color: trim, roughness: 0.6 }));
  door.position.y = 1.25;
  placeOnSide(door, front, width, depth, 0.06);
  group.add(door);

  return { group, collider: { x, z, hw: width / 2, hd: depth / 2, rot } };
}

// The bike shop: a long low building with big shop windows and a sign facing south.
export function createBikeShop(scene, { x, z, width = 36, depth = 14, height = 6 }) {
  const shop = createBuilding(scene, {
    x, z, width, depth, height, wall: '#eef1f4', trim: '#1f5fa8', glass: '#2f4b63', front: 'south', windows: false,
  });
  const { group } = shop;

  // Blue stripe along the top of the front
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(width, 0.5, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x1f6fbf }));
  stripe.position.set(0, height - 0.5, depth / 2 + 0.05);
  group.add(stripe);

  // Shop windows on both sides of the door
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4e0, roughness: 0.1, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(width / 2 - 3, 2.2, 0.1), glassMat);
    win.position.set(side * (width / 4 + 0.75), 1.6, depth / 2 + 0.05);
    group.add(win);
  }

  // Sign above the windows
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.4),
    new THREE.MeshStandardMaterial({ map: createSignTexture(), roughness: 0.6 }));
  sign.position.set(0, height - 2, depth / 2 + 0.12);
  group.add(sign);

  return shop;
}

function placeOnSide(mesh, side, width, depth, out) {
  switch (side) {
    case 'north': mesh.position.z = -depth / 2 - out; mesh.rotation.y = Math.PI; break;
    case 'east': mesh.position.x = width / 2 + out; mesh.rotation.y = Math.PI / 2; break;
    case 'west': mesh.position.x = -width / 2 - out; mesh.rotation.y = -Math.PI / 2; break;
    default: mesh.position.z = depth / 2 + out;
  }
}

// Wall texture: one window per tile, repeated to fit a wall of the given size
function wallMaterial(wall, glass, length, height) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; // frame
  ctx.fillRect(16, 18, 32, 30);
  ctx.fillStyle = glass;
  ctx.fillRect(18, 20, 28, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.15)'; // reflection
  ctx.fillRect(18, 20, 28, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(Math.max(1, Math.round(length / WINDOW_SPACING)), Math.max(1, Math.round(height / FLOOR_HEIGHT)));
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
}

// "BIKE SHOP" sign in the style of the sketch: blue BIKE, black SHOP
function createSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 205;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#1f6fbf';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, canvas.width - 14, canvas.height - 14);
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 150px "Arial Black", Impact, sans-serif';
  const bike = 'BIKE';
  const shop = ' SHOP';
  const total = ctx.measureText(bike + shop).width;
  let x = (canvas.width - total) / 2;
  ctx.fillStyle = '#1f6fbf';
  ctx.fillText(bike, x, canvas.height / 2 + 6);
  x += ctx.measureText(bike).width;
  ctx.fillStyle = '#1a1a1a';
  ctx.fillText(shop, x, canvas.height / 2 + 6);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
