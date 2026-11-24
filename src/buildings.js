import * as THREE from 'three';

const FLOOR_HEIGHT = 3.5; // m per window row
const WINDOW_SPACING = 3.5; // m per window column

// A simple building: walls with windows, a flat roof with a low edge, and a door.
// front: which side the door is on, 'north' (-z), 'south' (+z), 'east' (+x) or 'west' (-x),
// before rotation. base: where the walls start, for upper floors over something else.
// Returns { group, collider } where collider is used by collision.js.
export function createBuilding(scene, {
  x, z, width, depth, height, rot = 0, base = 0, parapet = true, door: hasDoor = true,
  wall = '#d9c9a3', trim = '#6b5a45', glass = '#3d5a73', front = 'south', windows = true,
}) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.rotation.y = rot;
  scene.add(group);

  // Walls: BoxGeometry face order is +x, -x, +y, -y, +z, -z
  const wallHeight = height - base;
  const sideMat = windows ? wallMaterial(wall, glass, depth, wallHeight) : new THREE.MeshStandardMaterial({ color: wall, roughness: 0.85 });
  const frontMat = windows ? wallMaterial(wall, glass, width, wallHeight) : sideMat;
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x5a5a5e, roughness: 0.9 });
  const box = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, depth),
    [sideMat, sideMat, roofMat, roofMat, frontMat, frontMat]);
  box.position.y = base + wallHeight / 2;
  box.castShadow = true;
  box.receiveShadow = true;
  group.add(box);

  // Roof edge (parapet)
  const trimMat = new THREE.MeshStandardMaterial({ color: trim, roughness: 0.8 });
  const edge = (w, d, px, pz) => {
    if (!parapet) return;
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
  if (!hasDoor) return { group, collider: { x, z, hw: width / 2, hd: depth / 2, rot } };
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

// Wall texture: one window per tile, repeated to fit a wall of the given size. A matching
// roughness map makes the glass glossy (it reflects the sky) and the plaster matte.
export function wallMaterial(wall, glass, length, height) {
  const size = 128;
  const k = size / 64;
  const tile = (draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas.getContext('2d'));
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.repeat.set(Math.max(1, Math.round(length / WINDOW_SPACING)), Math.max(1, Math.round(height / FLOOR_HEIGHT)));
    return tex;
  };
  const map = tile((ctx) => {
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, size, size);
    for (let n = 0; n < 900; n++) { // plaster grain
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
      ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; // reveal shadow
    ctx.fillRect(15 * k, 17 * k, 34 * k, 32 * k);
    ctx.fillStyle = '#e9e7e2'; // frame
    ctx.fillRect(16.5 * k, 18.5 * k, 31 * k, 29 * k);
    const g = ctx.createLinearGradient(0, 20 * k, 0, 46 * k);
    g.addColorStop(0, '#7a8c9c');
    g.addColorStop(0.55, glass);
    g.addColorStop(1, '#222c36');
    ctx.fillStyle = g;
    ctx.fillRect(18 * k, 20 * k, 28 * k, 26 * k);
    ctx.fillStyle = '#e9e7e2'; // mullion
    ctx.fillRect(31.25 * k, 20 * k, 1.5 * k, 26 * k);
    ctx.fillStyle = '#9a9894'; // sill
    ctx.fillRect(15 * k, 47.5 * k, 34 * k, 2 * k);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(15 * k, 49.5 * k, 34 * k, 1.5 * k);
  });
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = tile((ctx) => {
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(16.5 * k, 18.5 * k, 31 * k, 29 * k);
    ctx.fillStyle = '#141414';
    ctx.fillRect(18 * k, 20 * k, 28 * k, 26 * k);
  });
  return new THREE.MeshStandardMaterial({ map, roughnessMap, roughness: 1 });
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

// An S-market grocery store you can walk or ride into, filling a building's ground floor
// from x0 to x1 and z0 to z1 (outside edges). The shop front faces east (+x) at x1, with an
// open doorway in the middle. Inside: shelves, fridges along the back wall, a checkout and
// ceiling lights. hide: things to hide while the player is inside (the floors above), so
// the third-person camera can see in. Returns { colliders, update(focus), isInside(p) }.
export function createSMarket(scene, { x0, x1, z0, z1, height = 3.5, wall = '#d9c9a3', glass = '#3d5a73', hide = [] }) {
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const T = 1; // side walls, as thick as the gap between the shop front and the corners
  const F = 0.3; // shop front
  const zc = (z0 + z1) / 2;
  const door = 3; // doorway width
  const doorHeight = 2.6;

  const box = (w, h, d, x, y, z, material, solid = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (solid) colliders.push({ x, z, hw: w / 2, hd: d / 2, rot: 0 });
    return m;
  };
  const plain = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const white = plain(0xf2f2ee);
  const frame = plain(0x3a3d40, { roughness: 0.6, metalness: 0.4 });

  // Side walls: windows outside like the rest of the building, plain inside
  const outside = wallMaterial(wall, glass, x1 - x0, height);
  const w = x1 - x0;
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z
  box(w, height, T, (x0 + x1) / 2, height / 2, z0 + T / 2, [white, white, white, white, white, outside], true);
  box(w, height, T, (x0 + x1) / 2, height / 2, z1 - T / 2, [white, white, white, white, outside, white], true);
  // Back wall lining, over the windowed wall of the building behind it
  box(0.05, height, z1 - z0 - 2 * T, x0 + 0.025, height / 2, zc, white);

  // Shop front: big clear windows either side of the doorway, set in white panels (a sill
  // below, a header above and posts at the ends), and a header over the doorway. The glass
  // is see-through, with reflections of the street.
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.02, metalness: 0, transmission: 1, thickness: 0.02, ior: 1.5,
    specularIntensity: 1, envMapIntensity: 1.2,
  });
  const fx = x1 - F / 2;
  const sill = 0.4;
  const top = 2.6;
  const post = 0.5;
  const panel = (za, zb) => {
    const len = zb - za;
    const mz = (za + zb) / 2;
    box(F, sill, len, fx, sill / 2, mz, white);
    box(F, height - top, len, fx, (height + top) / 2, mz, white);
    box(F, top - sill, post, fx, (sill + top) / 2, za + post / 2, white);
    box(F, top - sill, post, fx, (sill + top) / 2, zb - post / 2, white);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.03, top - sill, len - 2 * post), glassMat);
    pane.position.set(fx, (sill + top) / 2, mz);
    group.add(pane);
    // Thin dark frame around the glass, and a mullion in the middle
    box(0.08, 0.06, len - 2 * post, x1 + 0.01, sill + 0.03, mz, frame);
    box(0.08, 0.06, len - 2 * post, x1 + 0.01, top - 0.03, mz, frame);
    box(0.08, top - sill, 0.06, x1 + 0.01, (sill + top) / 2, mz, frame);
    colliders.push({ x: fx, z: mz, hw: F / 2, hd: len / 2, rot: 0 }); // the glass is solid
  };
  panel(z0 + T, zc - door / 2);
  panel(zc + door / 2, z1 - T);
  box(F, height - doorHeight, door, fx, (height + doorHeight) / 2, zc, white);
  box(0.15, 0.15, door + 0.2, x1 + 0.02, doorHeight, zc, frame);
  for (const s of [-1, 1]) box(0.15, doorHeight, 0.15, x1 + 0.02, doorHeight / 2, zc + s * (door / 2 + 0.05), frame);
  // The sliding glass doors, slid open behind the panels
  for (const s of [-1, 1]) {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.4, door / 2), glassMat);
    slide.position.set(x1 - F - 0.1, 1.2, zc + s * (door * 0.75));
    group.add(slide);
  }

  // Navy sign band along the top, with the logo over the door
  const navy = plain(0x054373, { roughness: 0.6 });
  box(0.3, 1.3, z1 - z0 - 1.6, x1 + 0.2, height - 0.05, zc, navy);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({
    map: createSMarketSignTexture(), emissive: 0xffffff, emissiveIntensity: 0.35, roughness: 0.5,
  }));
  sign.material.emissiveMap = sign.material.map;
  sign.position.set(x1 + 0.36, height - 0.05, zc);
  sign.rotation.y = Math.PI / 2;
  group.add(sign);

  // Floor tiles, a doormat and a white ceiling with light panels
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTexture(), roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  const floorGeo = new THREE.PlaneGeometry(w, z1 - z0 - 2 * T).rotateX(-Math.PI / 2);
  floorGeo.attributes.uv.array.forEach((v, i, arr) => (arr[i] = v * (i % 2 ? (z1 - z0 - 2 * T) : w) / 0.6));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set((x0 + x1) / 2, 0.05, zc);
  floor.receiveShadow = true;
  group.add(floor);
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(1.6, door).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 1, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  mat.position.set(x1 - 1.2, 0.06, zc);
  group.add(mat);
  const ceiling = box(w, 0.1, z1 - z0 - 2 * T, (x0 + x1) / 2, height - 0.05, zc, white);
  const lightPanel = plain(0xffffff, { emissive: 0xfffaf0, emissiveIntensity: 1.6 });
  const lightPanels = [];
  for (let x = x0 + 2; x < x1 - 1; x += 3) {
    for (const dz of [-6, 0, 6]) lightPanels.push(box(1.2, 0.05, 0.4, x, height - 0.12, zc + dz, lightPanel));
  }
  for (const dz of [-5, 5]) {
    const lamp = new THREE.PointLight(0xfff6e8, 6, 14, 1.3);
    lamp.position.set((x0 + x1) / 2, height - 0.4, zc + dz);
    group.add(lamp);
  }

  // Fridges along the back wall, lit from inside, leaving room at both ends
  const fridgeBody = plain(0xe8e8e8, { roughness: 0.5 });
  const fridgeGlass = new THREE.MeshStandardMaterial({
    map: productTexture(true), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.2,
  });
  fridgeGlass.emissiveMap = fridgeGlass.map;
  const fridgeLen = z1 - z0 - 2 * T - 3;
  box(0.8, 2.1, fridgeLen, x0 + 0.45, 1.05, zc, fridgeBody, true);
  const fridgeFront = new THREE.Mesh(new THREE.PlaneGeometry(fridgeLen - 0.4, 1.7), fridgeGlass);
  fridgeFront.material.map.repeat.set(Math.round(fridgeLen / 2), 1);
  fridgeFront.position.set(x0 + 0.86, 1.1, zc);
  fridgeFront.rotation.y = Math.PI / 2;
  group.add(fridgeFront);

  // Shelf rows running front to back, with a wide aisle down the middle from the door.
  // Each side has three ledges where single products stand (see shop.js); the packed
  // texture behind them is the rest of the stock.
  const shelfBody = plain(0xdcdcdc, { roughness: 0.6 });
  const ledgeMat = plain(0xf4f4f4, { roughness: 0.5 });
  const priceStrip = plain(0xf2c230, { roughness: 0.6 });
  const goods = new THREE.MeshStandardMaterial({ map: productTexture(false), roughness: 0.8 });
  const shelfLen = 4;
  const sx = x0 + 2.2 + shelfLen / 2;
  const shelves = [];
  const LEDGE_DEPTH = 0.24;
  for (const dz of [-7.5, -4.2, 4.2, 7.5]) {
    const z = zc + dz;
    box(shelfLen, 1.7, 0.9, sx, 0.85, z, shelfBody);
    colliders.push({ x: sx, z, hw: shelfLen / 2, hd: 0.45 + LEDGE_DEPTH, rot: 0 });
    for (const side of [-1, 1]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(shelfLen - 0.1, 1.5), goods);
      face.position.set(sx, 0.85, z + side * 0.46);
      if (side < 0) face.rotation.y = Math.PI;
      group.add(face);
      const levels = [0.12, 0.62, 1.12];
      for (const y of levels) {
        box(shelfLen - 0.1, 0.04, LEDGE_DEPTH, sx, y, z + side * (0.45 + LEDGE_DEPTH / 2), ledgeMat);
        box(shelfLen - 0.1, 0.035, 0.01, sx, y - 0.005, z + side * (0.45 + LEDGE_DEPTH), priceStrip);
      }
      shelves.push({ x0: sx - shelfLen / 2 + 0.2, x1: sx + shelfLen / 2 - 0.2, z: z + side * (0.45 + LEDGE_DEPTH / 2), side, levels: levels.map((y) => y + 0.02) });
    }
  }

  // Checkout by the door: a counter with a black belt, a till and a card reader. The
  // clerk stands between it and the shop window; customers come from the shelves' side.
  const cx = x1 - 2.3;
  const cz = zc - 3.4;
  box(0.9, 0.9, 2.4, cx, 0.45, cz, plain(0x054373), true);
  // The belt runs from the customer's end (-z) to the scanner (+z); its ribbed texture
  // scrolls while things ride on it (shop.js)
  const beltTex = (() => {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1a1a1a';
    ctx.fillRect(0, 0, 16, 64);
    ctx.fillStyle = '#2c2c2c';
    for (let y = 0; y < 64; y += 8) ctx.fillRect(0, y, 16, 3);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 6);
    return tex;
  })();
  const beltMat = new THREE.MeshStandardMaterial({ map: beltTex, roughness: 0.85 });
  box(0.6, 0.04, 1.6, cx, 0.92, cz - 0.4, [plain(0x161616), plain(0x161616), beltMat, plain(0x161616), plain(0x161616), plain(0x161616)]);
  box(0.6, 0.02, 0.6, cx, 0.91, cz + 0.85, plain(0x3a3d40, { metalness: 0.5, roughness: 0.4 })); // bagging area
  // Scanner window in the counter, with its red light
  box(0.36, 0.012, 0.18, cx, 0.94, cz + 0.5, new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.1, metalness: 0.3 }));
  box(0.3, 0.004, 0.012, cx, 0.948, cz + 0.5, new THREE.MeshBasicMaterial({ color: 0xff2a1a }));
  box(0.35, 0.3, 0.3, cx + 0.25, 1.1, cz + 0.85, plain(0x2a2a2a)); // till
  box(0.08, 0.14, 0.06, cx - 0.3, 1.0, cz + 0.4, plain(0x3a3a3a)); // card reader
  // Tobacco cabinet at the start of the checkout, facing the shop (-x): a dark case with a
  // TUPAKKA sign and three glass-fronted ledges (shop.js stocks them)
  const tx = cx + 0.12;
  const tz = cz - 1.75;
  const caseMat = plain(0x1f2226, { roughness: 0.5 });
  box(0.36, 1.7, 0.9, tx, 0.85, tz, caseMat, true);
  const tobaccoLevels = [0.72, 1.02, 1.32];
  for (const y of tobaccoLevels) box(0.2, 0.025, 0.82, tx - 0.2, y, tz, plain(0xc8ccd0, { metalness: 0.5, roughness: 0.3 }));
  box(0.012, 0.95, 0.84, tx - 0.31, 1.08, tz, new THREE.MeshStandardMaterial({ color: 0xd8eef5, transparent: true, opacity: 0.18, roughness: 0.05 }));
  const tobSign = document.createElement('canvas');
  tobSign.width = 256;
  tobSign.height = 64;
  const tctx = tobSign.getContext('2d');
  tctx.fillStyle = '#111';
  tctx.fillRect(0, 0, 256, 64);
  tctx.fillStyle = '#f2c230';
  tctx.font = 'bold 38px Arial, sans-serif';
  tctx.textAlign = 'center';
  tctx.textBaseline = 'middle';
  tctx.fillText('TUPAKKA', 128, 34);
  const tobSignMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.21), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(tobSign) }));
  tobSignMesh.position.set(tx - 0.185, 1.6, tz);
  tobSignMesh.rotation.y = -Math.PI / 2;
  group.add(tobSignMesh);
  const tobacco = { x: tx - 0.2, z0: tz - 0.34, z1: tz + 0.34, levels: tobaccoLevels.map((y) => y + 0.015) };

  const register = {
    customer: { x: cx - 0.95, z: cz },
    clerk: { x: cx + 0.8, z: cz + 0.4, yaw: -Math.PI / 2 },
    belt: { x: cx, y: 0.94, z0: cz - 1.1, z1: cz + 0.5, texture: beltTex }, // z1: the scanner
    bagging: { x: cx, y: 0.92, z: cz + 0.85 },
  };
  // Shopping baskets stacked on the floor just inside the door, on your left as you come in
  const baskets = { x: x1 - F - 0.45, z: zc + door / 2 + 0.55 };
  colliders.push({ x: baskets.x, z: baskets.z, hw: 0.2, hd: 0.26, rot: 0 });

  // While the player is inside, hide the floors above and the ceiling so the third-person
  // camera can see in. keepRoof: the camera is first person, inside the room already.
  const isInside = (p) => p.x > x0 && p.x < x1 && p.z > z0 + T && p.z < z1 - T;
  function update(focus, keepRoof = false) {
    const show = keepRoof || !isInside(focus);
    for (const o of [...hide, ceiling, ...lightPanels]) o.visible = show;
  }

  return { colliders, update, isInside, shelves, register, baskets, tobacco };
}

// Light floor tiles with grey grout, one tile per texture
function floorTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#d8d6cf';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#b5b2a9';
  ctx.fillRect(0, 0, size, 2);
  ctx.fillRect(0, 0, 2, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Shelves full of colorful packages (or bottles and cartons behind fridge glass)
function productTexture(fridge) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');
  const colors = fridge
    ? ['#ffffff', '#e8f1ff', '#2f74c0', '#f2c230', '#d84a3a', '#5aa846', '#ffffff', '#86c5e8']
    : ['#d84a3a', '#f2c230', '#2f74c0', '#5aa846', '#e8853a', '#8c4bb5', '#f4f0e6', '#2a2a2a', '#c9302c', '#1f9e8f'];
  ctx.fillStyle = fridge ? '#cfe3ee' : '#8a8a8a';
  ctx.fillRect(0, 0, 256, 192);
  const rows = 4;
  const rowH = 192 / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    ctx.fillStyle = fridge ? '#b8ccd8' : '#c8c8c8'; // shelf edge
    ctx.fillRect(0, y0 + rowH - 5, 256, 5);
    let x = 3;
    while (x < 250) {
      const pw = 10 + Math.random() * 18;
      const ph = rowH * (0.45 + Math.random() * 0.4);
      ctx.fillStyle = colors[Math.floor(Math.random() * colors.length)];
      ctx.fillRect(x, y0 + rowH - 5 - ph, Math.min(pw, 253 - x), ph);
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; // label
      ctx.fillRect(x + 2, y0 + rowH - 5 - ph * 0.6, Math.min(pw, 253 - x) - 4, ph * 0.2);
      x += pw + 2;
    }
  }
  if (fridge) { // glass doors
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(0, 0, 256, 192);
    ctx.fillStyle = '#9aa3ab';
    ctx.fillRect(0, 0, 4, 192);
    ctx.fillRect(126, 0, 4, 192);
    ctx.fillRect(252, 0, 4, 192);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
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
