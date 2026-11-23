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

// A garage with an open roll-up door, built onto the east end of the bike shop.
// x0..x1 and z0 (back) .. z1 (front, door side, facing south) are its outside edges.
// Returns the walls as colliders, the area inside where the garage menu opens, where
// the bike is shown, and a camera spot for looking at it.
export function createGarage(scene, { x0, x1, z0, z1, height = 4.5, door = 8, doorHeight = 3.2 }) {
  const group = new THREE.Group();
  scene.add(group);
  const T = 0.3; // wall thickness
  const width = x1 - x0;
  const depth = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.85 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1f5fa8, roughness: 0.8 });
  const colliders = [];

  const box = (w, h, d, x, y, z, material, solid = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (solid) colliders.push({ x, z, hw: w / 2, hd: d / 2, rot: 0 });
    return m;
  };

  // Walls. The west side is the bike shop's own end wall.
  box(width, height, T, cx, height / 2, z0 + T / 2, wallMat, true); // back
  box(T, height, depth, x1 - T / 2, height / 2, cz, wallMat, true); // east
  const side = (width - door) / 2;
  box(side, height, T, x0 + side / 2, height / 2, z1 - T / 2, wallMat, true); // front, left of the door
  box(side, height, T, x1 - side / 2, height / 2, z1 - T / 2, wallMat, true); // front, right of the door
  // Over the door: the wall, a blue stripe like the shop's, and a sign
  const header = box(door, height - doorHeight, T, cx, (height + doorHeight) / 2, z1 - T / 2, wallMat);
  const stripe = box(width, 0.4, 0.1, cx, height - 0.3, z1 + 0.05, trimMat);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.8),
    new THREE.MeshStandardMaterial({ map: createGarageSignTexture(), roughness: 0.6 }));
  sign.position.set(cx, doorHeight + 0.5, z1 + 0.02);
  group.add(sign);

  // The roll-up door, rolled up under the ceiling just inside the opening
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, door, 16).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.5, metalness: 0.5 }));
  roll.position.set(cx, doorHeight + 0.3, z1 - T - 0.3);
  group.add(roll);

  const roof = box(width + 0.3, 0.25, depth + 0.3, cx, height + 0.125, cz,
    new THREE.MeshStandardMaterial({ color: 0x5a5a5e, roughness: 0.9 }));

  // Concrete floor with a painted parking box where the bike is shown. It reaches under
  // the walls so no grass shows along the edges.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x8d8f91, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  floor.position.set(cx, 0.05, cz);
  floor.receiveShadow = true;
  group.add(floor);
  const spot = { x: cx, z: cz + 0.5, yaw: 0 }; // yaw 0 = facing +z, out through the door
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xe8c547, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  for (const [w, d, px, pz] of [[2.2, 0.1, 0, -1.6], [2.2, 0.1, 0, 1.6], [0.1, 3.3, -1.1, 0], [0.1, 3.3, 1.1, 0]]) {
    const line = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), lineMat);
    line.position.set(spot.x + px, 0.06, spot.z + pz);
    group.add(line);
  }

  // Workbench and a stack of tyres along the walls
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.8 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x4a4f57, roughness: 0.5, metalness: 0.4 });
  box(3.5, 0.08, 0.9, x0 + 2.6, 0.95, z0 + T + 0.5, wood, true);
  for (const dx of [-1.6, 1.6]) box(0.08, 0.95, 0.8, x0 + 2.6 + dx, 0.475, z0 + T + 0.5, steel);
  box(3.5, 1.2, 0.05, x0 + 2.6, 1.8, z0 + T + 0.03, new THREE.MeshStandardMaterial({ color: 0x6e5b43, roughness: 0.9 })); // tool board
  const tyre = new THREE.TorusGeometry(0.3, 0.1, 8, 20).rotateX(Math.PI / 2);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 });
  for (let i = 0; i < 5; i++) {
    const t = new THREE.Mesh(tyre, rubber);
    t.position.set(x1 - T - 0.6, 0.1 + i * 0.2, z0 + T + 0.6);
    t.castShadow = true;
    group.add(t);
  }
  colliders.push({ x: x1 - T - 0.6, z: z0 + T + 0.6, hw: 0.4, hd: 0.4, rot: 0 });

  // A ceiling lamp, so the inside isn't dark in the roof's shadow
  const lamp = new THREE.PointLight(0xfff1dd, 18, 14, 1.4);
  lamp.position.set(cx, height - 0.4, cz);
  group.add(lamp);
  box(1.4, 0.06, 0.2, cx, height - 0.05, cz, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff6e8, emissiveIntensity: 1.5 }));

  // Driving in (inside the walls, past the door) opens the garage menu
  const zone = { x0: x0 + 1, x1: x1 - 1, z0: z0 + 1.5, z1: z1 - 1.5 };
  const isInside = (p, margin = 0) => p.x > x0 - margin && p.x < x1 + margin && p.z > z0 - margin && p.z < z1 + margin;

  // Camera for the garage menu: front-left corner inside, aimed a bit to the right of the
  // bike so it sits left of the menu panel
  const view = {
    position: new THREE.Vector3(spot.x - 3.1, 1.7, spot.z + 3.0),
    target: new THREE.Vector3(spot.x + 0.75, 0.55, spot.z + 0.65),
  };

  // Hide the roof and the wall over the door while the player is inside, so the
  // third-person camera can see in. showAll: the camera is inside (garage menu).
  function update(focus, showAll = false) {
    const inside = !showAll && isInside(focus, 0.5);
    roof.visible = !inside;
    header.visible = !inside;
    stripe.visible = !inside;
    sign.visible = !inside;
    roll.visible = !inside;
  }

  return {
    colliders, spot, view, update,
    inZone: (p) => p.x > zone.x0 && p.x < zone.x1 && p.z > zone.z0 && p.z < zone.z1,
  };
}

function createGarageSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 114;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f6fbf';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 80px "Arial Black", Impact, sans-serif';
  ctx.fillText('GARAGE', canvas.width / 2, canvas.height / 2 + 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// An S-market grocery store on the ground floor of a building's wall: shop windows, a
// glass entrance in the middle, and a navy sign band above with the store's logo.
// x, z: the middle of the wall at ground level. rot: the direction the store faces
// (0 = +z, Math.PI / 2 = +x). length: how much of the wall the store covers.
export function createSMarket(scene, { x, z, rot = 0, length = 20, height = 3.5 }) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rot;
  scene.add(group);

  const add = (w, h, d, px, py, pz, material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(px, py, pz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  // White panel covering the ground floor, with the windows and door set into it
  add(length, height, 0.1, 0, height / 2, 0.05, new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.8 }));

  // Shop windows on both sides of the entrance, lit from inside
  const glass = new THREE.MeshStandardMaterial({
    color: 0xbfd9e6, emissive: 0xfff3d6, emissiveIntensity: 0.25, roughness: 0.1, metalness: 0.3,
  });
  const frame = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.6, metalness: 0.4 });
  const doorW = 2.6;
  const winW = (length - doorW) / 2 - 1.4;
  for (const s of [-1, 1]) {
    const cx = s * (doorW / 2 + 0.7 + winW / 2);
    add(winW, 2.2, 0.06, cx, 1.45, 0.13, glass);
    add(winW + 0.2, 0.1, 0.1, cx, 0.3, 0.14, frame);
    add(winW + 0.2, 0.1, 0.1, cx, 2.6, 0.14, frame);
  }

  // Sliding glass doors, slightly apart, in a dark frame
  for (const s of [-1, 1]) add(doorW / 2 - 0.15, 2.4, 0.05, s * (doorW / 4 + 0.08), 1.25, 0.15, glass);
  add(doorW + 0.3, 0.15, 0.12, 0, 2.5, 0.15, frame);
  for (const s of [-1, 1]) add(0.12, 2.5, 0.12, s * (doorW / 2 + 0.1), 1.25, 0.15, frame);

  // Navy sign band along the top, with the white logo sign over the door
  const navy = new THREE.MeshStandardMaterial({ color: 0x054373, roughness: 0.6 });
  add(length + 0.4, 1.3, 0.3, 0, height - 0.05, 0.2, navy);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({
    map: createSMarketSignTexture(), emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.5,
  }));
  sign.material.emissiveMap = sign.material.map;
  sign.position.set(0, height - 0.05, 0.36);
  group.add(sign);

  // Doormat
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.4).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  mat.position.set(0, 0.06, 0.9);
  group.add(mat);

  return group;
}

// The S-market logo: a navy, slanted S band with a thin white line along its middle,
// then MARKET in heavy italic capitals, on white. Drawn in the coordinates of a 500 px
// wide reference logo and scaled to fit the canvas.
function createSMarketSignTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const blue = '#054373';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Logo box in reference coordinates: x 8..480, y 110..222
  const k = Math.min((canvas.width - 80) / 472, (canvas.height - 40) / 112);
  ctx.translate((canvas.width - 472 * k) / 2 - 8 * k, (canvas.height - 112 * k) / 2 - 110 * k);
  ctx.scale(k, k);

  // The S: a bar from the top right, a slanted stem, and a bar to the bottom left
  const sPath = () => {
    ctx.beginPath();
    ctx.moveTo(80, 129);
    ctx.arcTo(48, 129, 33, 205, 24);
    ctx.arcTo(33, 205, 8, 205, 24);
    ctx.lineTo(8, 205);
  };
  sPath();
  ctx.strokeStyle = blue;
  ctx.lineWidth = 30;
  ctx.stroke();
  sPath();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.stroke();

  // MARKET: heavy italic capitals, sized to the reference's cap height and width, and
  // outlined in the same blue to make them as bold as the logo whatever font is found
  ctx.fillStyle = blue;
  ctx.strokeStyle = blue;
  ctx.lineJoin = 'round';
  ctx.textBaseline = 'alphabetic';
  ctx.font = 'italic 900 100px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  const m = ctx.measureText('MARKET');
  const left = 96;
  ctx.translate(left, 217);
  ctx.scale((476 - left) / m.width, 55 / m.actualBoundingBoxAscent);
  ctx.lineWidth = 7;
  ctx.strokeText('MARKET', 0, 0);
  ctx.fillText('MARKET', 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
