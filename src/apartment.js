import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { wallMaterial } from './buildings.js';
import { productMesh, productName, productInfo } from './shop.js';
import { createLocker } from './locker.js';
import { createConsumer, createSmoke } from './consume.js';

// The player's apartment: the west part of the square building's ground floor, x0..x1
// and z0..z1 (outside edges). The front door is on the south side (z1), facing the
// crossroads, and opens by itself when you walk up to it.
//
//   ---- closed wall (the rest of the floor plan, north, isn't used) ----
//   mattress along that wall
//   living room (west) sofa, TV, rug  |  kitchen (east): fridge, counter, stove, sink, table
//   It's a run-down place: stained wallpaper, worn floor, pizza boxes, cans, a trash bag,
//   and one bare bulb hanging in the middle of the room.
//   front door (south)
//
// The TV plays a video (tv.js) while you're home; F next to it switches it off and on.
//
// The sofa: F to sit down facing the TV. The mattress: F after 18:00 to lie down and sleep
// through the night to 06:00 (the screen fades to black and the clock jumps ahead).
//
// The fridge (open/close sound: public/sounds/fridge-door.mp3): walk up to it and press F. If you're carrying shopping (from the S-market),
// it all goes in the fridge, where it stands on the shelves; otherwise F opens or closes
// the door. With the door open, point at something (a ring cursor shows which) and press F
// to take it in your left hand. At the fridge, F puts it back (G eats it there); anywhere
// else F eats it. What's in the fridge is saved between
// visits (localStorage).
//
// A metal locker against the back wall has a code lock (locker.js): F and type the code.
//
// hide: things above (the upper floors) to hide while you're inside, so the third-person
// camera can see in. Returns { colliders, update, interact, isInside }.

const FRIDGE_KEY = 'haapajarvi.fridge';
const FRIDGE_REACH = 1.6; // m from the fridge's front
const DOOR_OPEN_DISTANCE = 2.6;

export function createApartment(scene, { x0, x1, z0, z1, height = 3.5, wall = '#d9c9a3', glass = '#3d5a73', hide = [] }) {
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const T = 0.25; // outer walls
  const width = x1 - x0;
  const depth = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;

  const plain = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const box = (w, h, d, x, y, z, material, solid = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (solid) colliders.push({ x, z, hw: w / 2, hd: d / 2, rot: 0 });
    return m;
  };

  // ---- Shell: outer walls with the building's windows outside, wallpaper inside --------
  const paper = new THREE.MeshStandardMaterial({ map: wallpaperTexture(), roughness: 0.95 });
  const outsideNS = wallMaterial(wall, glass, width, height);
  const outsideEW = wallMaterial(wall, glass, depth, height);
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z
  box(width, height, T, cx, height / 2, z0 + T / 2, [paper, paper, paper, paper, paper, outsideNS], true); // north
  box(T, height, depth, x0 + T / 2, height / 2, cz, [paper, outsideEW, paper, paper, paper, paper], true); // west
  // (The east side is the S-market's back wall; line it with wallpaper)
  box(0.05, height, depth - 2 * T, x1 - 0.025, height / 2, cz, paper);

  // South wall with the front door opening
  const doorX = cx;
  const doorW = 1.3;
  const doorH = 2.3;
  const leftLen = doorX - doorW / 2 - x0;
  const rightLen = x1 - (doorX + doorW / 2);
  const south = (len, mid) => box(len, height, T, mid, height / 2, z1 - T / 2,
    [paper, paper, paper, paper, wallMaterial(wall, glass, len, height), paper], true);
  south(leftLen, x0 + leftLen / 2);
  south(rightLen, x1 - rightLen / 2);
  box(doorW, height - doorH, T, doorX, (height + doorH) / 2, z1 - T / 2, plain(0xd9c9a3));
  const trim = plain(0x6b5a45, { roughness: 0.6 });
  box(doorW + 0.2, 0.12, T + 0.06, doorX, doorH + 0.06, z1 - T / 2, trim);
  for (const s of [-1, 1]) box(0.1, doorH, T + 0.06, doorX + s * (doorW / 2 + 0.05), doorH / 2, z1 - T / 2, trim);
  // The door leaf, hinged on its left side, swinging inward
  const hinge = new THREE.Group();
  hinge.position.set(doorX - doorW / 2, 0, z1 - T / 2);
  group.add(hinge);
  const leaf = new THREE.Mesh(new THREE.BoxGeometry(doorW - 0.04, doorH - 0.02, 0.06), plain(0x6b4a30, { roughness: 0.55 }));
  leaf.position.set(doorW / 2, doorH / 2, 0);
  leaf.castShadow = true;
  hinge.add(leaf);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), plain(0xc9a84a, { metalness: 0.8, roughness: 0.3 }));
  knob.position.set(doorW - 0.15, 1.05, 0.05);
  hinge.add(knob);
  // Name plate next to the door
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.12), new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.4 }));
  plate.position.set(doorX + doorW / 2 + 0.35, 1.55, z1 + 0.005);
  group.add(plate);

  // Floor: wooden boards; ceiling with lights
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width - 2 * T, depth - 2 * T).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: woodTexture(width, depth), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  floor.position.set(cx, 0.05, cz);
  floor.receiveShadow = true;
  group.add(floor);
  const ceiling = box(width - 2 * T, 0.1, depth - 2 * T, cx, height - 0.05, cz, plain(0xf4f2ec));
  // One bare light bulb hanging on its cord in the middle of the room. Warm, a bit dim,
  // and it flickers now and then (see update)
  const roomMid = { x: cx, z: (z0 + 10 + z1) / 2 };
  const cordLen = 0.75;
  const lampShades = []; // the parts that hang from the ceiling (hidden with it)
  lampShades.push(box(0.1, 0.03, 0.1, roomMid.x, height - 0.115, roomMid.z, plain(0xe8e4da))); // ceiling cup
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, cordLen, 6), plain(0x1a1a1a));
  cord.position.set(roomMid.x, height - 0.1 - cordLen / 2, roomMid.z);
  group.add(cord); // (stays visible when the ceiling is hidden, so the bulb still hangs from something)
  const bulbY = height - 0.1 - cordLen - 0.09;
  box(0.045, 0.06, 0.045, roomMid.x, bulbY + 0.07, roomMid.z, plain(0x8a7a5a, { metalness: 0.6, roughness: 0.4 })); // socket
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffc777, emissiveIntensity: 3, roughness: 0.2 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), bulbMat);
  bulb.scale.set(1, 1.2, 1);
  bulb.position.set(roomMid.x, bulbY, roomMid.z);
  group.add(bulb);
  const bulbLight = new THREE.PointLight(0xffc27a, 9, 14, 1.4);
  bulbLight.position.set(roomMid.x, bulbY - 0.05, roomMid.z);
  bulbLight.castShadow = true;
  bulbLight.shadow.mapSize.set(512, 512);
  bulbLight.shadow.bias = -0.002;
  group.add(bulbLight);
  let flicker = 0;

  // The apartment ends at a solid wall here; the north part of the floor plan isn't used
  const wallZ = z0 + 10;
  box(width - 2 * T, height, 0.15, cx, height / 2, wallZ, paper, true);

  // ---- Furniture ------------------------------------------------------------------------
  const wood = plain(0x8a6440, { roughness: 0.6 });
  const darkWood = plain(0x5a3e28, { roughness: 0.6 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x6b6a52, map: grimeTexture(0.55), roughness: 1 }); // faded, stained
  const white = plain(0xf2f2ee, { roughness: 0.5 });
  const steel = plain(0xb8bcc0, { metalness: 0.8, roughness: 0.3 });
  const blackGlass = plain(0x0c0d10, { roughness: 0.15, metalness: 0.3 });

  // Kitchen along the east wall: counter with a sink and a stove, cupboards above
  const kx = x1 - 0.05 - 0.32; // counter front-to-back middle
  const counterZ0 = z1 - 7.4;
  const counterZ1 = z1 - 1.2;
  const counterLen = counterZ1 - counterZ0;
  const counterZ = (counterZ0 + counterZ1) / 2;
  box(0.62, 0.88, counterLen, kx, 0.44, counterZ, white, true);
  box(0.66, 0.04, counterLen + 0.02, kx - 0.02, 0.9, counterZ, plain(0x3a3a3a, { roughness: 0.35 })); // worktop
  box(0.45, 0.03, 0.55, kx, 0.915, counterZ0 + 1.3, steel); // sink
  box(0.06, 0.25, 0.06, kx + 0.2, 1.05, counterZ0 + 1.3, steel); // tap
  box(0.55, 0.02, 0.6, kx, 0.925, counterZ1 - 1.0, blackGlass); // stove top
  for (const dz of [-0.15, 0.15]) {
    for (const dx of [-0.12, 0.12]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.006, 6, 20).rotateX(Math.PI / 2), plain(0x7a2a1a));
      ring.position.set(kx + dx, 0.94, counterZ1 - 1.0 + dz);
      group.add(ring);
    }
  }
  box(0.36, 0.7, counterLen, x1 - 0.05 - 0.18, 1.95, counterZ, white); // wall cupboards
  // Dining table with two chairs
  const tx = x1 - 2.6;
  const tz = z1 - 4.2;
  box(1.2, 0.05, 0.8, tx, 0.75, tz, wood, true);
  for (const [dx, dz] of [[-0.55, -0.35], [0.55, -0.35], [-0.55, 0.35], [0.55, 0.35]]) box(0.05, 0.73, 0.05, tx + dx, 0.365, tz + dz, wood);
  for (const s of [-1, 1]) {
    box(0.42, 0.05, 0.42, tx, 0.45, tz + s * 0.65, darkWood);
    box(0.42, 0.5, 0.05, tx, 0.72, tz + s * 0.85, darkWood);
    for (const [dx, dz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) box(0.04, 0.45, 0.04, tx + dx, 0.225, tz + s * 0.65 + dz, darkWood);
  }

  // Living room: sofa against the west wall, a rug, a coffee table and the TV
  const sz = z1 - 6;
  // (seat cushions on top at 0.45 m, a normal sitting height)
  box(0.9, 0.32, 2.2, x0 + T + 0.45, 0.16, sz, fabric, true);
  box(0.25, 0.85, 2.2, x0 + T + 0.12, 0.42, sz, fabric);
  for (const s of [-1, 1]) box(0.9, 0.58, 0.2, x0 + T + 0.45, 0.29, sz + s * 1.1, fabric);
  for (const s of [-0.5, 0.5]) box(0.66, 0.13, 0.98, x0 + T + 0.52, 0.385, sz + s, new THREE.MeshStandardMaterial({ color: 0x77755a, map: grimeTexture(0.6), roughness: 1 })); // saggy cushions
  // The two places to sit, facing the TV (+x)
  const SEAT_HEIGHT = 0.45;
  const seats = [-0.5, 0.5].map((dz) => ({ x: x0 + T + 0.52, z: sz + dz, yaw: Math.PI / 2, height: SEAT_HEIGHT }));
  const sofaFront = { x: x0 + T + 1.3, z: sz };
  let nearSofa = false;
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.2).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  rug.position.set(x0 + 2.6, 0.06, sz);
  group.add(rug);
  box(0.6, 0.04, 1.1, x0 + 2.4, 0.42, sz, wood, true);
  for (const [dx, dz] of [[-0.25, -0.5], [0.25, -0.5], [-0.25, 0.5], [0.25, 0.5]]) box(0.04, 0.4, 0.04, x0 + 2.4 + dx, 0.2, sz + dz, wood);
  box(0.45, 0.5, 1.6, x0 + 4.6, 0.25, sz, darkWood, true); // TV stand
  box(0.06, 0.62, 1.1, x0 + 4.62, 0.86, sz, blackGlass); // TV
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.04, 0.56), new THREE.MeshStandardMaterial({
    color: 0x111418, emissive: 0x2a4f7a, emissiveIntensity: 0.35, roughness: 0.2,
  }));
  screen.rotation.y = -Math.PI / 2;
  screen.position.set(x0 + 4.585, 0.86, sz);
  group.add(screen);
  const tvFront = { x: x0 + 3.9, z: sz }; // where you stand to switch it on or off
  let tvOn = true;
  let nearTv = false;

  // A sleeping-bag mattress on the floor along the back wall (public/models/mattress.glb)
  const MATTRESS = { x: x1 - 5.2, z: wallZ + 0.6, length: 1.95 };
  // Lying on it: feet at the east end, head to the west, on the back
  const bed = { x: MATTRESS.x + 0.95, z: MATTRESS.z, yaw: Math.PI / 2, lie: true, height: 0.3, busy: false };
  let nearMattress = false;
  colliders.push({ x: MATTRESS.x, z: MATTRESS.z, hw: MATTRESS.length / 2, hd: 0.45, rot: 0 });
  new GLTFLoader().load('/models/mattress.glb', (gltf) => {
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const box3 = new THREE.Box3().setFromObject(model);
    const size = box3.getSize(new THREE.Vector3());
    // Lay it flat with its long side along x, sized to MATTRESS.length
    if (size.z > size.x) model.rotation.y = Math.PI / 2;
    model.updateMatrixWorld(true);
    box3.setFromObject(model);
    box3.getSize(size);
    model.scale.setScalar(MATTRESS.length / Math.max(size.x, size.z));
    model.updateMatrixWorld(true);
    box3.setFromObject(model);
    const center = box3.getCenter(new THREE.Vector3());
    model.position.x += MATTRESS.x - center.x;
    model.position.z += MATTRESS.z - center.z;
    model.position.y += 0.05 - box3.min.y;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    group.add(model);
  }, undefined, (err) => console.error('Could not load the mattress', err));

  // A locker with a code lock against the back wall, between the plant and the mattress
  const locker = createLocker(group, colliders, { x: x0 + 2.5, z: wallZ + 0.35, yaw: 0 });
  let nearLocker = false;

  // ---- Mess: it's that kind of apartment -----------------------------------------------------
  const backZ = wallZ; // the closed wall at the back
  const mess = (geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  // Pizza boxes stacked by the sofa, the top one a bit askew
  const cardboard = new THREE.MeshStandardMaterial({ color: 0xb08a5a, map: grimeTexture(0.8), roughness: 0.95 });
  for (let i = 0; i < 3; i++) mess(new THREE.BoxGeometry(0.4, 0.045, 0.4), cardboard, x0 + T + 0.45, 0.07 + i * 0.046, sz + 1.6, 0, i * 0.25 - 0.2, 0);
  // Beer cans: two on the coffee table, a few on the floor (one lying down)
  const canGeo = new THREE.CylinderGeometry(0.033, 0.033, 0.12, 14);
  const canMats = [0x2f6b3a, 0xc9b23a, 0x3b5fa8].map((c) => new THREE.MeshStandardMaterial({ color: c, metalness: 0.7, roughness: 0.35 }));
  mess(canGeo, canMats[0], x0 + 2.35, 0.5, sz - 0.3);
  mess(canGeo, canMats[1], x0 + 2.5, 0.5, sz + 0.25);
  mess(canGeo, canMats[2], x0 + 1.6, 0.085, sz + 1.3, Math.PI / 2, 0.7, 0);
  mess(canGeo, canMats[0], x0 + 3.3, 0.11, sz - 1.4);
  mess(canGeo, canMats[1], x0 + 3.1, 0.085, sz - 1.7, Math.PI / 2, -0.3, 0);
  // A stuffed black trash bag by the kitchen counter, tied at the top
  const binBag = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.35, metalness: 0.1 });
  mess(new THREE.SphereGeometry(0.3, 14, 10), binBag, x1 - 0.55, 0.3, z1 - 0.75).scale.set(1, 1.15, 0.9);
  mess(new THREE.ConeGeometry(0.08, 0.15, 8), binBag, x1 - 0.55, 0.68, z1 - 0.75);
  colliders.push({ x: x1 - 0.55, z: z1 - 0.75, hw: 0.3, hd: 0.28, rot: 0 });
  // A pile of clothes next to the mattress
  const clothes = [0x3a3f4a, 0x7a2a2a, 0x2f4f6f, 0x55524a];
  clothes.forEach((c, i) => mess(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: c, roughness: 1 }),
    x1 - 3.75 + (i % 2) * 0.22, 0.08 + i * 0.03, backZ + 0.55 + (i > 1 ? 0.18 : 0)).scale.set(1.2, 0.3, 0.9));
  // A dead plant in the back corner
  const pot = mess(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 14), new THREE.MeshStandardMaterial({ color: 0x8a4a2a, roughness: 0.9 }), x0 + T + 0.25, 0.2, backZ + 0.3);
  colliders.push({ x: pot.position.x, z: pot.position.z, hw: 0.17, hd: 0.17, rot: 0 });
  const deadMat = new THREE.MeshStandardMaterial({ color: 0x5a4630, roughness: 1 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const stem = mess(new THREE.CylinderGeometry(0.006, 0.01, 0.5, 4), deadMat, x0 + T + 0.25 + Math.cos(a) * 0.05, 0.55, backZ + 0.3 + Math.sin(a) * 0.05);
    stem.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5 - (i === 2 ? 0.9 : 0)); // drooping
  }
  // Dirty plates by the sink
  const plateMat = new THREE.MeshStandardMaterial({ color: 0xe6e2d6, map: grimeTexture(1), roughness: 0.5 });
  for (let i = 0; i < 4; i++) mess(new THREE.CylinderGeometry(0.12, 0.1, 0.02, 18), plateMat, x1 - 0.38, 0.935 + i * 0.022, z1 - 5.4 + (i % 2) * 0.02);
  // Stains on the floor
  const stainMat = new THREE.MeshStandardMaterial({ color: 0x1a0f05, transparent: true, opacity: 0.45, roughness: 0.3,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, depthWrite: false });
  for (const [sx2, sz2, r] of [[x1 - 1.3, z1 - 7.8, 0.35], [x0 + 1.9, sz - 1.2, 0.25], [cx + 0.5, z1 - 2.2, 0.4], [x1 - 4.6, backZ + 1.5, 0.3]]) {
    const stain = new THREE.Mesh(new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2), stainMat);
    stain.scale.set(1, 1, 0.6 + Math.random() * 0.5);
    stain.position.set(sx2, 0.065, sz2);
    group.add(stain);
  }

  // ---- Coffee maker on the kitchen counter, between the sink and the stove ----------------
  // Hold a bag of coffee here and press F to fill it (12 cups); then F brews a cup (gurgling,
  // steam, the carafe fills) and a mug appears on the counter: F takes it, G drinks it.
  const BREW_TIME = 6; // s
  const mz = counterZ0 + 2.7;
  const makerFront = { x: kx - 0.95, z: mz };
  let nearMaker = false;
  const maker = { cups: loadCoffee(), brewing: 0, ready: false };
  const makerBody = plain(0x1a1b1d, { roughness: 0.45 });
  box(0.24, 0.05, 0.26, kx + 0.02, 0.945, mz, makerBody); // base plate
  box(0.12, 0.36, 0.26, kx + 0.08, 1.1, mz, makerBody); // back column
  box(0.26, 0.08, 0.26, kx + 0.01, 1.3, mz, makerBody); // top with the water tank
  const carafe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.14, 18, 1, true),
    new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 1, thickness: 0.01, side: THREE.DoubleSide }));
  carafe.position.set(kx - 0.03, 1.04, mz);
  group.add(carafe);
  const brew = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.07, 1, 18), plain(0x2a160a, { roughness: 0.2 }));
  brew.position.set(kx - 0.03, 0.975, mz);
  brew.scale.y = 0.001;
  group.add(brew);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.015, 0.03), new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2010, emissiveIntensity: 0 }));
  lamp.position.set(kx - 0.13, 0.96, mz + 0.08);
  group.add(lamp);
  const mug = productMesh('coffee-cup');
  mug.position.set(kx - 0.12, 0.94, mz - 0.27);
  mug.visible = false;
  group.add(mug);
  const steam = createSmoke(scene);
  const steamAt = new THREE.Vector3();
  function updateMaker(dt) {
    if (maker.brewing) {
      maker.brewing += dt;
      const k = Math.min(1, maker.brewing / BREW_TIME);
      brew.scale.y = 0.001 + 0.1 * k;
      brew.position.y = 0.975 + brew.scale.y / 2;
      lamp.material.emissiveIntensity = 2.5;
      if (Math.random() < dt * 8) steam.puff(steamAt.set(kx - 0.03, 1.36, mz), 1, 0.3, 0.18);
      if (k >= 1) {
        maker.brewing = 0;
        maker.ready = true;
        mug.visible = true;
        brew.scale.y = 0.001;
        lamp.material.emissiveIntensity = 0;
        message = 'Coffee\'s ready!';
        messageTime = 2.5;
      }
    }
    if (maker.ready && Math.random() < dt * 4) steam.puff(steamAt.set(mug.position.x, 1.05, mug.position.z), 1, 0.25, 0.12);
    steam.update(dt);
  }
  function fillMaker() {
    heldFood.mesh.removeFromParent();
    heldFood = null;
    maker.cups += 12;
    saveCoffee(maker.cups);
    message = `You filled the coffee maker – ${maker.cups} cups of coffee`;
    messageTime = 3;
  }

  // ---- Fridge ------------------------------------------------------------------------------
  // Tall, against the east wall at the north end of the kitchen counter, door facing west.
  // Built hollow (sides, back, top, bottom, shelves) so you can see in when it's open.
  const fridge = new THREE.Group();
  const fw = 0.7; // along z
  const fd = 0.66; // front to back
  const fh = 1.85;
  const fx = x1 - 0.05 - fd / 2;
  const fz = counterZ0 - fw / 2 - 0.05;
  fridge.position.set(fx, 0, fz);
  group.add(fridge);
  colliders.push({ x: fx, z: fz, hw: fd / 2, hd: fw / 2, rot: 0 });
  const shell = plain(0xf6f6f4, { roughness: 0.35 });
  const inner = plain(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
  const part = (w, h, d, x, y, z, m) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    fridge.add(mesh);
    return mesh;
  };
  // Local frame: front is -x (toward the room)
  part(0.03, fh, fw, fd / 2 - 0.015, fh / 2, 0, shell); // back
  part(fd, fh, 0.03, 0, fh / 2, -fw / 2 + 0.015, shell); // sides
  part(fd, fh, 0.03, 0, fh / 2, fw / 2 - 0.015, shell);
  part(fd, 0.04, fw, 0, fh - 0.02, 0, shell); // top
  part(fd, 0.1, fw, 0, 0.05, 0, shell); // bottom
  part(0.01, fh - 0.2, fw - 0.06, fd / 2 - 0.035, fh / 2, 0, inner); // lit back panel
  const shelfYs = [0.42, 0.82, 1.22];
  for (const y of shelfYs) part(fd - 0.08, 0.012, fw - 0.06, 0.01, y - 0.006, 0, plain(0xd8ecf5, { transparent: true, opacity: 0.6, roughness: 0.1 }));
  part(fd - 0.08, 0.02, fw - 0.06, 0.01, 1.58, 0, inner); // freezer floor
  const fridgeLight = new THREE.PointLight(0xeaf4ff, 0, 1.6, 2);
  fridgeLight.position.set(0, 1.5, 0);
  fridge.add(fridgeLight);
  // Door, hinged on the north edge, opening outward to about 110°
  const doorHinge = new THREE.Group();
  doorHinge.position.set(-fd / 2, 0, -fw / 2);
  fridge.add(doorHinge);
  const fdoor = new THREE.Mesh(new THREE.BoxGeometry(0.05, fh - 0.02, fw), shell);
  fdoor.position.set(-0.025, fh / 2, fw / 2);
  fdoor.castShadow = true;
  doorHinge.add(fdoor);
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.5, 0.03), steel);
  handle.position.set(-0.07, 1.1, fw - 0.06);
  doorHinge.add(handle);
  const fridgeFront = { x: fx - fd / 2 - 0.4, z: fz };

  // What's in the fridge (product ids), shown as products on the shelves
  let stock = loadFridge();
  const shown = new THREE.Group();
  fridge.add(shown);
  function showStock() {
    shown.clear();
    const slotsPerShelf = 5;
    stock.slice(0, shelfYs.length * slotsPerShelf).forEach((id, i) => {
      const mesh = productMesh(id);
      if (!mesh) return;
      const shelf = Math.floor(i / slotsPerShelf);
      const slot = i % slotsPerShelf;
      // Shrink anything too tall for the shelf, and face the labels out of the door
      const room = (shelfYs[shelf + 1] ?? 1.58) - shelfYs[shelf] - 0.03;
      if (mesh.geometry && !mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const tall = mesh.geometry ? mesh.geometry.boundingBox.max.y : productInfo(id)?.height ?? 0.2; // (model products: their height)
      if (tall > room) mesh.scale.setScalar(room / tall);
      mesh.position.set(-0.05, shelfYs[shelf] + 0.005, -fw / 2 + 0.09 + slot * ((fw - 0.18) / (slotsPerShelf - 1)));
      mesh.rotation.y = -Math.PI / 2;
      mesh.userData.stockIndex = i;
      shown.add(mesh);
    });
  }
  showStock();

  let fridgeOpen = false;
  // Opening and closing play the two halves of the door sound (public/sounds/fridge-door.mp3)
  function setFridge(open) {
    if (open === fridgeOpen) return;
    fridgeOpen = open;
    sounds.play(open ? 'open' : 'close');
  }
  let fridgeTarget = null; // the product you point at in the open fridge
  let heldFood = null; // { id, mesh } in your left hand
  let eating = 0; // s left of eating
  let consumer = null; // drinking and smoking (consume.js), made once there's a camera
  const mouse = new THREE.Vector2();
  let mouseSeen = false;
  addEventListener('pointermove', (e) => {
    mouse.set(e.clientX, e.clientY);
    mouseSeen = true;
  });
  const projected = new THREE.Vector3();
  let openAmount = 0;
  let doorAmount = 0;
  let nearFridge = false;
  let message = '';
  let messageTime = 0;
  const ui = createUi();

  const isInside = (p) => p.x > x0 + T && p.x < x1 && p.z > wallZ && p.z < z1 - T;

  // focus: player position; person: the player's Object3D; walking: on foot;
  // keepRoof: first-person camera; bag: product ids carried (from the shop)
  let sitting = false;
  function update(dt, focus, person, walking, keepRoof, bag, isSitting = false) {
    sitting = isSitting;
    const inside = isInside(focus);
    // Hide the floors above and our ceiling while inside (third person only). The
    // S-market's update has already shown them again if we're outside both.
    const hideRoof = inside && !keepRoof;
    if (hideRoof) for (const o of hide) o.visible = false;
    ceiling.visible = !hideRoof;
    for (const l of lampShades) l.visible = !hideRoof;
    // The bulb flickers: now and then it dips for a moment
    flicker = Math.max(0, flicker - dt);
    if (flicker === 0 && Math.random() < dt * 0.25) flicker = 0.08 + Math.random() * 0.35;
    const dip = flicker > 0 ? 0.35 + 0.4 * Math.random() : 0.95 + 0.05 * Math.random();
    bulbLight.intensity = 9 * dip;
    bulbMat.emissiveIntensity = 3 * dip;

    // Front door opens when you come close (inside or out)
    const nearDoor = Math.hypot(focus.x - doorX, focus.z - z1) < DOOR_OPEN_DISTANCE;
    doorAmount += ((nearDoor ? 1 : 0) - doorAmount) * Math.min(1, dt * 5);
    hinge.rotation.y = doorAmount * 1.6;

    // Fridge door and its light
    const p = person.position;
    nearFridge = walking && Math.hypot(p.x - fridgeFront.x, p.z - fridgeFront.z) < FRIDGE_REACH;
    nearMaker = walking && !nearFridge && Math.hypot(p.x - makerFront.x, p.z - makerFront.z) < 1.0;
    updateMaker(dt);
    nearTv = walking && !nearFridge && Math.hypot(p.x - tvFront.x, p.z - tvFront.z) < 1.3;
    nearSofa = walking && !nearFridge && !nearTv && Math.abs(p.z - sofaFront.z) < 1.3 && p.x > x0 && p.x < sofaFront.x + 0.6;
    nearLocker = walking && locker.near(p);
    locker.update(dt);
    nearMattress = walking && Math.abs(p.x - MATTRESS.x) < 1.6 && p.z > wallZ && p.z < MATTRESS.z + 1.4;
    updateSleep(dt);
    if (!nearFridge) setFridge(false);

    // Pointing at a product in the open fridge: the one nearest the mouse on screen (or the
    // middle of the screen in first person)
    if (fridgeTarget) fridgeTarget.material.emissive.setHex(0x000000);
    fridgeTarget = null;
    if (fridgeOpen && openAmount > 0.6 && api.camera && !(eating > 0 || consumer?.active)) {
      const locked = !!document.pointerLockElement;
      const mx = locked || !mouseSeen ? innerWidth / 2 : mouse.x;
      const my = locked || !mouseSeen ? innerHeight / 2 : mouse.y;
      let best = Infinity;
      for (const mesh of shown.children) {
        mesh.getWorldPosition(projected);
        projected.y += 0.06;
        projected.project(api.camera);
        const sx = (projected.x + 1) / 2 * innerWidth;
        const sy = (1 - projected.y) / 2 * innerHeight;
        const d = Math.hypot(sx - mx, sy - my);
        if (projected.z < 1 && d < best) {
          best = d;
          fridgeTarget = mesh;
          fridgeTarget.userData.screen = { x: sx, y: sy };
        }
      }
      if (fridgeTarget) fridgeTarget.material.emissive.setHex(0x3a3a20);
    }

    // Drinks and cigarettes (consume.js) pose the arms themselves while in use
    if (!consumer && api.camera) {
      consumer = createConsumer(scene, {
        person, camera: api.camera,
        groundAt: (q) => (isInside(q) ? 0.05 : person.position.y), // the apartment's floor boards, or where you stand
      });
    }
    consumer?.update(dt);
    // Food in your left hand; eating it bite by bite
    if (!consumer?.active) person.userData.leftHold = eating > 0 ? 'eat' : heldFood ? 'front' : null;
    if (eating > 0) {
      const before = eating;
      eating -= dt;
      // A bite at 1.0, 0.65 and 0.3 s left
      for (const at of [1.0, 0.65, 0.3]) {
        if (before > at && eating <= at && heldFood) {
          heldFood.mesh.scale.multiplyScalar(0.68);
          sounds.crunch();
        }
      }
      if (eating <= 0 && heldFood) {
        heldFood.mesh.removeFromParent();
        const fx = api.needs?.apply(heldFood.id) ?? '';
        const medicine = /^(burana|panadol|vitamins|firstaid)$/.test(heldFood.id);
        message = `${medicine ? 'You took' : 'Yum! You ate'}: ${productName(heldFood.id)}${fx ? ` · ${fx}` : ''}`;
        messageTime = 3;
        heldFood = null;
      }
    }
    openAmount += ((fridgeOpen ? 1 : 0) - openAmount) * Math.min(1, dt * 6);
    doorHinge.rotation.y = -openAmount * 1.9; // swings out into the room
    inner.emissiveIntensity = openAmount * 0.6;
    fridgeLight.intensity = openAmount * 1.2;

    messageTime = Math.max(0, messageTime - dt);
    let prompt = '';
    if (nearTv) prompt = tvOn ? 'F – turn the TV off' : 'F – turn the TV on';
    if (nearSofa) prompt = 'F – sit on the sofa';
    if (nearMattress) prompt = canSleep() ? 'F – go to sleep' : `You can sleep after 18:00 (now ${clockText()})`;
    if (nearLocker) prompt = locker.isOpen ? '' : 'F – type a code on the locker';
    if (sitting) prompt = sleep ? '' : 'F or WASD – get up';
    if (nearFridge) {
      // Pointing at something: take it (hand first, then the backpack). Otherwise F stores the
      // food you carry in the backpack, or opens / closes the door.
      if (fridgeTarget) prompt = `F – take ${productName(stock[fridgeTarget.userData.stockIndex])}`;
      else if (bag.forFridge.length) prompt = `F – put your food from the backpack in the fridge (${bag.forFridge.length})`;
      else prompt = fridgeOpen ? 'F – close the fridge' : 'F – open the fridge';
    }
    if (nearMaker && (!heldFood || heldFood.id === 'coffee')) {
      prompt = heldFood ? 'F – fill the coffee maker with coffee'
        : maker.ready ? 'F – take the cup of coffee'
        : maker.brewing ? 'Brewing coffee…'
        : maker.cups > 0 ? `F – brew a cup of coffee (${maker.cups} ${maker.cups === 1 ? 'cup' : 'cups'} of coffee left)`
        : 'Coffee maker – empty. Buy coffee at the S-market and fill it.';
    }
    if (heldFood && !sleep && !(nearMaker && heldFood.id === 'coffee')) {
      const name = productName(heldFood.id);
      const kind = consumer?.kindOf(heldFood.id) ?? 'food';
      const verb = kind === 'drink' ? 'drink' : kind === 'smoke' ? `smoke a cigarette (${heldFood.left ?? 20} left)` : 'eat';
      if (consumer?.active) prompt = consumer.status;
      else if (eating > 0) prompt = 'Nom nom…';
      else if (nearFridge && fridgeTarget) {
        const next = productName(stock[fridgeTarget.userData.stockIndex]);
        prompt = bag.free > 0 ? `F – take ${next} (into your backpack, ${bag.free} free) · G – ${verb}` : `Hands and backpack full · G – ${verb}`;
      } else if (nearFridge) prompt = `F – put ${name} back · G – ${verb}`;
      else prompt = `F – ${verb}${kind === 'smoke' ? '' : ` ${name}`}`;
    }
    ui.render({
      prompt,
      message: messageTime > 0 ? message : '',
      contents: nearFridge && (fridgeOpen || openAmount > 0.1) ? stock : null,
    });
    ui.cursor(fridgeTarget ? fridgeTarget.userData.screen : null,
      fridgeTarget ? productName(stock[fridgeTarget.userData.stockIndex]) : '');
  }

  // F at the fridge. Returns true if used.
  // ---- Sleeping: on the mattress after 18:00, through the night to 06:00 ----
  // clock: the day/night state { hour, day } (set by main.js once it exists)
  const api = { clock: null, camera: null, person: null };
  const sounds = createSounds();
  const canSleep = () => !api.clock || api.clock.hour >= 18 || api.clock.hour < 6;
  const clockText = () => {
    const h = api.clock?.hour ?? 0;
    return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
  };
  const fade = document.createElement('div');
  Object.assign(fade.style, {
    position: 'fixed', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none', zIndex: '10',
    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', font: '22px system-ui, sans-serif',
  });
  document.body.appendChild(fade);
  let sleep = null; // { t } while falling asleep / waking up
  function updateSleep(dt) {
    if (!sleep) return;
    sleep.t += dt;
    const t = sleep.t;
    // 0–1.5 s fade out, 1.5–3.5 s night (time jumps to the morning), 3.5–5 s fade in
    if (t < 1.5) fade.style.opacity = String(t / 1.5);
    else if (t < 3.5) {
      fade.style.opacity = '1';
      if (!sleep.slept && api.clock) {
        if (api.clock.hour >= 6) api.clock.day++;
        api.clock.hour = 6;
        sleep.slept = true;
        fade.textContent = 'Zzz…';
      }
    } else if (t < 5) {
      fade.style.opacity = String(1 - (t - 3.5) / 1.5);
      fade.textContent = '';
    } else {
      fade.style.opacity = '0';
      bed.busy = false;
      message = `Good morning! Day ${api.clock?.day ?? ''}, 06:00`;
      messageTime = 4;
      sleep = null;
    }
  }

  // Into your left hand: entry { id, left? } (from the fridge or the backpack)
  function hold(entry) {
    if (heldFood || !api.person) return false;
    const mesh = productMesh(entry.id);
    mesh.scale.setScalar(0.85);
    mesh.position.set(0, -0.12, 0.03);
    mesh.rotation.set(Math.PI / 2, 0, 0); // stands up out of the fist
    api.person.userData.leftHand.add(mesh);
    heldFood = { ...entry, mesh };
    return true;
  }
  // The backpack's hand slot (backpack.js)
  const handSlot = {
    get busy() { return eating > 0 || !!consumer?.active; },
    get() { return heldFood ? entryOf(heldFood) : null; },
    hold(entry) { return !handSlot.busy && hold(entry); },
    release() {
      if (!heldFood || handSlot.busy) return null;
      const entry = entryOf(heldFood);
      heldFood.mesh.removeFromParent();
      heldFood = null;
      return entry;
    },
  };
  const entryOf = (h) => (h.left !== undefined ? { id: h.id, left: h.left } : { id: h.id });

  function eat() {
    if (!heldFood || eating > 0 || consumer?.active) return !!heldFood;
    const held = heldFood;
    if (held.id === 'coffee') { // a bag of ground coffee: brew it first
      message = 'You can\'t eat coffee grounds – put them in the coffee maker at home (F).';
      messageTime = 3;
      return true;
    }
    const started = consumer?.start(held, (keep) => {
      // (a drink's can and an empty pack are on the ground now, not in your hand)
      const kind = consumer.kindOf(held.id);
      const fx = api.needs?.apply(held.id) ?? '';
      const what = kind === 'drink' ? `Ahh! You drank: ${productName(held.id)}`
        : kind === 'snus' ? (keep ? `Snus in · ${held.left} pouches left` : 'Snus in – that was the last pouch')
        : keep ? `${held.left} cigarettes left` : 'That was the last one';
      message = fx ? `${what} · ${fx}` : what;
      messageTime = 3.5;
      if (!keep) heldFood = null;
    });
    if (!started) eating = 1.2;
    return true;
  }
  // What you point at in the open fridge: into your hand, or if that's full, your backpack
  // (so you can take several things at once)
  function takeFromFridge(bag) {
    const index = fridgeTarget.userData.stockIndex;
    const id = stock[index];
    if (heldFood && bag.free <= 0) {
      message = 'Your hands and backpack are full.';
      messageTime = 2;
      return;
    }
    stock.splice(index, 1);
    saveFridge(stock);
    showStock();
    fridgeTarget = null;
    if (!heldFood) {
      hold({ id });
      message = `You took: ${productName(id)}`;
    } else {
      bag.add({ id });
      message = `${productName(id)} into your backpack (${bag.count}/5)`;
    }
    messageTime = 2;
  }

  // The food in your hand goes back in the fridge (the door opens if it was shut)
  function putBack() {
    stock.push(heldFood.id);
    saveFridge(stock);
    heldFood.mesh.removeFromParent();
    message = `${productName(heldFood.id)} back in the fridge`;
    messageTime = 2;
    heldFood = null;
    showStock();
    setFridge(true);
  }

  // player: { sit(seat), standUp(), sitting, seat, position } for the sofa and the mattress
  function interact(bag, player) {
    if (sleep) return true;
    // Holding food: at the fridge, put it back; anywhere else, eat it (even on the sofa)
    if (heldFood) {
      if (eating > 0 || consumer?.active) return true;
      if (nearMaker && heldFood.id === 'coffee') fillMaker();
      else if (nearFridge && fridgeOpen && fridgeTarget) takeFromFridge(bag); // your hand's full: into the backpack
      else if (nearFridge) putBack();
      else eat();
      return true;
    }
    // Take what you point at in the open fridge into your left hand
    if (nearFridge && fridgeOpen && fridgeTarget && api.person) {
      takeFromFridge(bag);
      return true;
    }
    if (player?.sitting) {
      const seat = player.seat;
      if (seat.lie) player.standUp({ x: MATTRESS.x, z: MATTRESS.z + 1.0, yaw: 0 });
      else player.standUp({ x: sofaFront.x, z: seat.z, yaw: Math.PI / 2 });
      return true;
    }
    if (nearLocker && !player?.sitting) {
      locker.open();
      return true;
    }
    if (nearMattress && player) {
      if (!canSleep()) {
        message = `Too early to sleep – you can go to bed after 18:00.`;
        messageTime = 3;
        return true;
      }
      bed.busy = true; // can't get up while sleeping
      player.sit(bed);
      sleep = { t: 0, slept: false };
      return true;
    }
    if (nearSofa && player) {
      // The free seat nearest to you
      const p = player.position;
      const seat = seats.reduce((a, b) => (Math.abs(a.z - p.z) <= Math.abs(b.z - p.z) ? a : b));
      player.sit(seat);
      return true;
    }
    if (nearMaker) {
      if (maker.ready) {
        maker.ready = false;
        mug.visible = false;
        hold({ id: 'coffee-cup' });
        message = 'A hot cup of coffee. G or F to drink it.';
        messageTime = 2.5;
      } else if (!maker.brewing && maker.cups > 0) {
        maker.brewing = 0.001;
        maker.cups--;
        saveCoffee(maker.cups);
        sounds.gurgle(BREW_TIME);
      } else if (!maker.brewing) {
        message = 'The coffee maker is empty – buy coffee at the S-market, hold it here and press F.';
        messageTime = 3.5;
      }
      return true;
    }
    if (nearTv) {
      tvOn = !tvOn;
      return true;
    }
    if (!nearFridge) return false;
    if (bag.forFridge.length) {
      const n = bag.forFridge.length;
      stock.push(...bag.takeForFridge().map((e) => e.id));
      saveFridge(stock);
      showStock();
      setFridge(true);
      message = `Into the fridge: ${n} ${n === 1 ? 'item' : 'items'}`;
      messageTime = 3;
    } else {
      setFridge(!fridgeOpen);
    }
    return true;
  }

  // (getters kept as getters: Object.assign would copy their values once)
  return Object.defineProperties(api, Object.getOwnPropertyDescriptors({
    colliders, update, interact, eat, isInside, group, get stock() { return stock; },
    get fridgeTarget() { return fridgeTarget; },
    get consumer() { return consumer; },
    get heldFood() { return heldFood; },
    handSlot,
    tv: { screen, get on() { return tvOn; } },
  }));
}

function loadCoffee() {
  try {
    const n = Number(localStorage.getItem('haapajarvi.coffee'));
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}
function saveCoffee(n) {
  try {
    localStorage.setItem('haapajarvi.coffee', String(n));
  } catch {
    // not saved
  }
}

function loadFridge() {
  try {
    const saved = JSON.parse(localStorage.getItem(FRIDGE_KEY));
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}
function saveFridge(stock) {
  try {
    localStorage.setItem(FRIDGE_KEY, JSON.stringify(stock));
  } catch {
    // not saved; the fridge still works for this visit
  }
}

// ---- Textures ------------------------------------------------------------------------------
function canvasTex(w, h, draw, repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

// Old wallpaper: yellowed, faded stripes, water stains, peeling patches and grime along the
// bottom. One tile is about 4 m wide and the full wall height, so the stains don't repeat
// too obviously.
function wallpaperTexture() {
  return canvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#d6c9a4';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(120,100,60,0.12)';
    for (let x = 0; x < w; x += 24) ctx.fillRect(x, 0, 8, h);
    // Faded blotches
    for (let i = 0; i < 60; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(110,85,40,${0.05 + Math.random() * 0.08})`);
      g.addColorStop(1, 'rgba(110,85,40,0)');
      ctx.save();
      ctx.translate(Math.random() * w, Math.random() * h);
      ctx.scale(10 + Math.random() * 40, 10 + Math.random() * 40);
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
    // Water stains running down from the ceiling, with darker rims
    for (let i = 0; i < 4; i++) {
      const x = Math.random() * w;
      const len = 60 + Math.random() * 120;
      const g = ctx.createLinearGradient(0, 0, 0, len);
      g.addColorStop(0, 'rgba(120,90,40,0.35)');
      g.addColorStop(1, 'rgba(120,90,40,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, 0, 18 + Math.random() * 30, len, 0, 0, Math.PI);
      ctx.fill();
    }
    // Peeling patches showing the grey plaster under the paper
    for (let i = 0; i < 6; i++) {
      const x = Math.random() * w;
      const y = 20 + Math.random() * (h - 60);
      ctx.fillStyle = '#9d9a90';
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k < 7; k++) ctx.lineTo(x + (Math.random() - 0.3) * 30, y + (Math.random() - 0.3) * 24);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(240,230,200,0.6)'; // curled paper edge
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // Grime along the bottom and scuff marks
    const grime = ctx.createLinearGradient(0, h, 0, h - 50);
    grime.addColorStop(0, 'rgba(50,40,25,0.45)');
    grime.addColorStop(1, 'rgba(50,40,25,0)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, h - 50, w, 50);
    for (let i = 0; i < 40; i++) {
      ctx.fillStyle = 'rgba(40,35,30,0.25)';
      ctx.fillRect(Math.random() * w, h - 10 - Math.random() * 60, 4 + Math.random() * 20, 1 + Math.random() * 2);
    }
  }, [3, 1]);
}

// Worn floorboards: dark, scratched, with stains and paths worn pale where people walk
function woodTexture(width, depth) {
  return canvasTex(512, 512, (ctx, w, h) => {
    const plank = 48;
    for (let y = 0; y < h; y += plank) {
      let x = -Math.random() * 160;
      while (x < w) {
        const len = 140 + Math.random() * 160;
        const l = 22 + Math.random() * 10;
        ctx.fillStyle = `hsl(28, ${30 + Math.random() * 12}%, ${l}%)`;
        ctx.fillRect(x, y, len, plank);
        ctx.fillStyle = 'rgba(20,10,0,0.25)'; // grain
        for (let g = 0; g < 8; g++) ctx.fillRect(x, y + 3 + Math.random() * (plank - 6), len, 1);
        ctx.fillStyle = 'rgba(10,5,0,0.7)'; // gaps full of dirt
        ctx.fillRect(x, y, 3, plank);
        x += len;
      }
      ctx.fillStyle = 'rgba(10,5,0,0.65)';
      ctx.fillRect(0, y, w, 3);
    }
    // Scratches
    for (let i = 0; i < 120; i++) {
      ctx.strokeStyle = `rgba(200,170,130,${0.08 + Math.random() * 0.12})`;
      ctx.lineWidth = 1;
      const x = Math.random() * w;
      const y = Math.random() * h;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 60, y + (Math.random() - 0.5) * 12);
      ctx.stroke();
    }
    // Worn pale patches and dark stains
    for (let i = 0; i < 25; i++) {
      const dark = Math.random() < 0.6;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, dark ? 'rgba(15,8,0,0.45)' : 'rgba(170,140,100,0.18)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.translate(Math.random() * w, Math.random() * h);
      ctx.scale(15 + Math.random() * 50, 10 + Math.random() * 35);
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }, [width / 5, depth / 5]);
}

// Dirt and stains on fabric (tinted by the material color)
function grimeTexture(strength) {
  return canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.08 * strength})`;
      ctx.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
    for (let i = 0; i < 8; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, `rgba(70,50,20,${0.35 * strength})`);
      g.addColorStop(0.7, `rgba(70,50,20,${0.15 * strength})`);
      g.addColorStop(1, 'rgba(70,50,20,0)');
      ctx.save();
      ctx.translate(Math.random() * w, Math.random() * h);
      ctx.scale(6 + Math.random() * 16, 5 + Math.random() * 12);
      ctx.fillStyle = g;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }, [1, 1]);
}

// A striped rag rug (räsymatto)
function rugTexture() {
  return canvasTex(128, 160, (ctx, w, h) => {
    const colors = ['#8e4a3a', '#b8ab90', '#3f5866', '#a8894a', '#b8ab90', '#5f6e52']; // faded and dirty
    for (let y = 0, i = 0; y < h; y += 8, i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(0, y, w, 8);
      for (let n = 0; n < 40; n++) {
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(Math.random() * w, y + Math.random() * 8, 3, 1);
      }
    }
    for (let i = 0; i < 5; i++) { // spills
      ctx.fillStyle = `rgba(60,40,15,${0.2 + Math.random() * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * w, Math.random() * h, 6 + Math.random() * 14, 4 + Math.random() * 10, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

// Brass name plate by the front door
function plateTexture() {
  return canvasTex(256, 86, (ctx, w, h) => {
    ctx.fillStyle = '#c9a84a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8a7030';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    ctx.fillStyle = '#2a2014';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillText('KOTI', w / 2, h / 2 + 2);
  });
}

// ---- Sounds: the fridge door (two halves of one recording) and eating ----------------------
function createSounds() {
  let ctx = null;
  let buffer = null;
  const ready = () => {
    if (ctx) return ctx;
    ctx = new AudioContext();
    fetch('/sounds/fridge-door.mp3').then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))
      .then((decoded) => { buffer = decoded; }).catch((err) => console.error('Fridge sound failed', err));
    return ctx;
  };
  addEventListener('keydown', ready, { once: true }); // audio may only start after a key press
  // [start, end] in the recording: the door opening, then closing with a thud
  const PARTS = { open: [0.3, 1.7], close: [3.6, 5.3] };
  return {
    play(part) {
      const c = ready();
      if (!buffer) return;
      const [a, b] = PARTS[part];
      const src = c.createBufferSource();
      src.buffer = buffer;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.9, c.currentTime + (b - a) - 0.15);
      gain.gain.linearRampToValueAtTime(0, c.currentTime + (b - a)); // no click at the cut
      src.connect(gain).connect(c.destination);
      src.start(0, a, b - a);
    },
    // A coffee maker brewing: bubbling and hissing for `len` seconds
    gurgle(len) {
      const c = ready();
      const t0 = c.currentTime;
      for (let at = 0.2; at < len; at += 0.05 + Math.random() * 0.18) {
        const o = c.createOscillator();
        const g = c.createGain();
        const f = 250 + Math.random() * 500;
        o.frequency.setValueAtTime(f, t0 + at);
        o.frequency.exponentialRampToValueAtTime(f * 1.8, t0 + at + 0.04);
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(0.08 + Math.random() * 0.06, t0 + at + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + 0.05);
        o.connect(g).connect(c.destination);
        o.start(t0 + at);
        o.stop(t0 + at + 0.06);
      }
      const len2 = Math.ceil(c.sampleRate * len);
      const noise = c.createBuffer(1, len2, c.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < len2; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = noise;
      const band = c.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 3000;
      band.Q.value = 0.6;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.05, t0 + 1);
      g.gain.setValueAtTime(0.05, t0 + len - 0.8);
      g.gain.linearRampToValueAtTime(0.0001, t0 + len);
      src.connect(band).connect(g).connect(c.destination);
      src.start(t0);
    },
    crunch() {
      const c = ready();
      const len = 0.09;
      const noise = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2 * (Math.random() < 0.3 ? 1 : 0.4);
      const src = c.createBufferSource();
      src.buffer = noise;
      const band = c.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 1800 + Math.random() * 1500;
      band.Q.value = 0.8;
      const gain = c.createGain();
      gain.gain.value = 0.5;
      src.connect(band).connect(gain).connect(c.destination);
      src.start();
    },
  };
}

// ---- Screen: fridge prompt and what's inside -----------------------------------------------
function createUi() {
  const prompt = document.createElement('div');
  Object.assign(prompt.style, {
    position: 'fixed', bottom: '86px', left: '50%', transform: 'translateX(-50%)', padding: '7px 14px',
    borderRadius: '6px', background: 'rgba(60,45,30,0.92)', color: '#fff', font: '15px system-ui, sans-serif',
    pointerEvents: 'none', display: 'none', whiteSpace: 'nowrap',
  });
  const note = document.createElement('div');
  Object.assign(note.style, {
    position: 'fixed', top: '64px', left: '50%', transform: 'translateX(-50%)', padding: '8px 16px',
    borderRadius: '6px', background: 'rgba(0,0,0,0.7)', color: '#fff', font: '15px system-ui, sans-serif',
    pointerEvents: 'none', display: 'none',
  });
  const panel = document.createElement('div');
  Object.assign(panel.style, {
    position: 'fixed', top: '52px', left: '12px', width: '220px', padding: '10px 12px', borderRadius: '8px',
    background: 'rgba(240,248,252,0.94)', color: '#1a1a1a', font: '13px system-ui, sans-serif',
    boxShadow: '0 4px 16px rgba(0,0,0,0.25)', pointerEvents: 'none', display: 'none',
  });
  // Ring cursor on the product you point at in the fridge, with its name
  const ring = document.createElement('div');
  Object.assign(ring.style, {
    position: 'fixed', width: '18px', height: '18px', marginLeft: '-11px', marginTop: '-11px', borderRadius: '50%',
    border: '2px solid #fff', boxShadow: '0 0 0 1.5px rgba(60,45,30,0.9), inset 0 0 0 1.5px rgba(60,45,30,0.9)',
    pointerEvents: 'none', display: 'none',
  });
  const tag = document.createElement('div');
  Object.assign(tag.style, {
    position: 'fixed', transform: 'translate(-50%, 14px)', padding: '2px 7px', borderRadius: '4px',
    background: 'rgba(60,45,30,0.9)', color: '#fff', font: '12px system-ui, sans-serif', whiteSpace: 'nowrap',
    pointerEvents: 'none', display: 'none',
  });
  document.body.append(prompt, note, panel, ring, tag);
  let last = null;
  return {
    cursor(at, text = '') {
      ring.style.display = tag.style.display = at ? 'block' : 'none';
      if (!at) return;
      ring.style.left = tag.style.left = `${at.x}px`;
      ring.style.top = tag.style.top = `${at.y}px`;
      if (tag.textContent !== text) tag.textContent = text;
    },
    render({ prompt: p, message, contents }) {
      prompt.textContent = p;
      prompt.style.display = p ? 'block' : 'none';
      note.textContent = message;
      note.style.display = message ? 'block' : 'none';
      const key = contents ? contents.join(',') : null;
      if (key !== last) {
        last = key;
        if (contents) {
          const counts = new Map();
          for (const id of contents) counts.set(id, (counts.get(id) ?? 0) + 1);
          panel.innerHTML = `<div style="font-weight:700">Fridge</div>${contents.length
            ? [...counts].map(([id, n]) => `<div style="font-size:12px">${n} × ${productName(id)}</div>`).join('')
            : '<div style="font-size:12px;opacity:.7">Empty. Go to the S-market!</div>'}`;
        }
        panel.style.display = contents ? 'block' : 'none';
      }
    },
  };
}
