import * as THREE from 'three';
import { wallMaterial } from './buildings.js';
import { createPerson } from './person.js';
import { wallet } from './money.js';

// Real estate:
//   the broker – "Kaarenlathi Homes", a small office in the suburbs. Talk to the broker
//                (F) to see the listings and buy.
//   the house  – €10 000, a house in the suburbs. Locked until you own it; then the door
//                opens as you walk up.
//   the tower  – €30 000, a penthouse on top of a glass skyscraper. The lobby is open to
//                everyone; the elevator only takes owners up (and back down).
// What you own is saved (localStorage).
//
// Things on the penthouse floor use height-limited colliders (y0..y1), so they don't get
// in the way in the lobby under it (collision.js).

const OWNED_KEY = 'haapajarvi.properties';
const BROKER = { x0: 120, x1: 132, z0: 162, z1: 172 }; // door on the south side (street at z 180)
const HOUSE = { x0: 140, x1: 150, z0: 188, z1: 197 }; // door on the north side (street at z 180)
const TOWER = { x0: 108, x1: 128, z0: -48, z1: -28 }; // door on the west side (street at x 100)
const TOWER_HEIGHT = 72;
const PENT_Y = 68; // the penthouse floor
const LISTINGS = [
  { id: 'house', name: 'House in the suburbs', price: 10000, icon: '🏡',
    blurb: 'A cosy two-room house on a quiet street, with a yard and a tree. Close to the broker, far from trouble.' },
  { id: 'penthouse', name: 'Penthouse in the Tower', price: 30000, icon: '🏙',
    blurb: 'The top floor of the tallest building in Kaarenlathi. Glass walls, the whole town at your feet, private elevator.' },
];

export function createRealEstate(scene, { colliders }) {
  const owned = new Set(loadOwned());
  const T = 0.25;
  const plain = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const group = new THREE.Group();
  scene.add(group);
  // A box; solid: add a collider (with an optional height range)
  const box = (w, h, d, x, y, z, material, solid = false, levels = null) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (solid) colliders.push({ x, z, hw: w / 2, hd: d / 2, rot: 0, ...(levels ? { y0: levels[0], y1: levels[1] } : {}) });
    return m;
  };
  const floorPlane = (x0, z0, x1, z1, y, material) => {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), material);
    f.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    f.receiveShadow = true;
    group.add(f);
    return f;
  };
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.2, depthWrite: false });
  const woodFloor = new THREE.MeshStandardMaterial({ color: 0x9a7048, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const lightFloor = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const fabric = (c) => plain(c, { roughness: 1 });

  // A shell of four walls with a door gap in one of them. side: 'n' | 's' | 'w'
  function shell(r, height, side, doorW, outsideColor, insideMat, y = 0, levels = null) {
    const w = r.x1 - r.x0;
    const d = r.z1 - r.z0;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const outNS = wallMaterial(outsideColor, '#3d5a73', w, height);
    const outEW = wallMaterial(outsideColor, '#3d5a73', d, height);
    const i = insideMat;
    const wall = (len, alongX, x, z, outFace) => {
      const mats = [i, i, i, i, i, i];
      mats[outFace] = alongX ? outNS : outEW;
      return box(alongX ? len : T, height, alongX ? T : len, x, y + height / 2, z, mats, true, levels);
    };
    // BoxGeometry faces: +x, -x, +y, -y, +z, -z
    const doorAt = (len, alongX, fixed, center, outFace) => {
      const a = (len - doorW) / 2;
      const start = alongX ? r.x0 : r.z0;
      for (const [s, l] of [[start, a], [start + a + doorW, a]]) {
        const mid = s + l / 2;
        wall(l, alongX, alongX ? mid : fixed, alongX ? fixed : mid, outFace);
      }
      box(alongX ? doorW : T, height - 2.3, alongX ? T : doorW, alongX ? center : fixed, y + (height + 2.3) / 2, alongX ? fixed : center, i, false);
    };
    if (side === 'n') doorAt(w, true, r.z0 + T / 2, cx, 5); else wall(w, true, cx, r.z0 + T / 2, 5);
    if (side === 's') doorAt(w, true, r.z1 - T / 2, cx, 4); else wall(w, true, cx, r.z1 - T / 2, 4);
    if (side === 'w') doorAt(d, false, r.x0 + T / 2, cz, 1); else wall(d, false, r.x0 + T / 2, cz, 1);
    wall(d, false, r.x1 - T / 2, cz, 0);
  }

  // ---- The broker's office ----------------------------------------------------------------
  const B = BROKER;
  const bcx = (B.x0 + B.x1) / 2;
  const bcz = (B.z0 + B.z1) / 2;
  shell(B, 3.2, 's', 1.6, '#dfe3e6', plain(0xeeece6, { roughness: 0.9 }));
  floorPlane(B.x0 + T, B.z0 + T, B.x1 - T, B.z1 - T, 0.05, new THREE.MeshStandardMaterial({ color: 0x3a4a5a, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  box(B.x1 - B.x0 + 0.3, 0.2, B.z1 - B.z0 + 0.3, bcx, 3.3, bcz, plain(0x4a4c52, { roughness: 0.9 }));
  const officeLight = new THREE.PointLight(0xfff1dd, 6, 12, 1.4);
  officeLight.position.set(bcx, 2.8, bcz);
  group.add(officeLight);
  box(6.5, 0.9, 0.12, bcx, 2.55, B.z1 + 0.08, new THREE.MeshStandardMaterial({ map: textTexture('KAARENLATHI HOMES', '#ffffff', '#1d3557', 700, 96, 'bold 52px Georgia, serif'), roughness: 0.5 }));
  // Desk, the broker behind it facing the door, two chairs for customers
  box(2.4, 0.06, 1, bcx, 0.76, bcz - 1.2, plain(0x5a3e28, { roughness: 0.5 }), true);
  for (const dx of [-1.1, 1.1]) box(0.08, 0.74, 0.9, bcx + dx, 0.37, bcz - 1.2, plain(0x3a2a20));
  box(0.5, 0.35, 0.05, bcx - 0.5, 1.0, bcz - 1.45, plain(0x1a1a1a, { roughness: 0.3 })); // monitor
  for (const dx of [-0.6, 0.6]) {
    box(0.5, 0.06, 0.5, bcx + dx, 0.46, bcz + 0.1, fabric(0x2b4a6b), true);
    box(0.5, 0.5, 0.06, bcx + dx, 0.75, bcz + 0.33, fabric(0x2b4a6b));
  }
  const broker = createPerson({ shirt: 0x2f3338, pants: 0x22252a, skin: 0xe0b48c, hair: 0x6b4a2a, shoes: 0x1a1a1a });
  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.02), plain(0xa8202a));
  tie.position.set(0, 0.36, 0.11);
  broker.userData.head.parent.add(tie); // on the torso (the head's parent)
  broker.position.set(bcx, 0, bcz - 1.9);
  scene.add(broker);
  colliders.push({ x: broker.position.x, z: broker.position.z, hw: 0.3, hd: 0.3, rot: 0 });
  // Framed pictures of the listings on the back wall, and a plant
  box(1.2, 0.9, 0.04, bcx - 2.6, 1.8, B.z0 + T + 0.03, new THREE.MeshStandardMaterial({ map: listingPicture('house'), roughness: 0.6 }));
  box(1.2, 0.9, 0.04, bcx + 2.6, 1.8, B.z0 + T + 0.03, new THREE.MeshStandardMaterial({ map: listingPicture('penthouse'), roughness: 0.6 }));
  box(0.4, 0.45, 0.4, B.x1 - 0.7, 0.22, B.z1 - 0.8, plain(0x8a4a2a), true);
  const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), plain(0x3f7a34, { flatShading: true }));
  leaves.position.set(B.x1 - 0.7, 0.85, B.z1 - 0.8);
  group.add(leaves);
  const brokerSpot = { x: bcx, z: bcz - 0.3 }; // where you stand to talk

  // ---- The house in the suburbs -----------------------------------------------------------
  const H = HOUSE;
  const hcx = (H.x0 + H.x1) / 2;
  const hcz = (H.z0 + H.z1) / 2;
  const hH = 3;
  shell(H, hH, 'n', 1.3, '#e8d8a8', plain(0xf0e8d8, { roughness: 0.9 }));
  floorPlane(H.x0 + T, H.z0 + T, H.x1 - T, H.z1 - T, 0.05, woodFloor);
  box(H.x1 - H.x0 - 0.1, 0.08, H.z1 - H.z0 - 0.1, hcx, hH - 0.04, hcz, plain(0xf4f2ec)); // ceiling
  houseRoof(group, H.x0, H.z0, H.x1, H.z1, hH);
  const houseLight = new THREE.PointLight(0xffe2b8, 5, 10, 1.4);
  houseLight.position.set(hcx, hH - 0.4, hcz);
  group.add(houseLight);
  // Living room (west) and bedroom corner (east), kitchen along the back
  box(0.9, 0.42, 2, H.x0 + T + 0.45, 0.21, hcz, fabric(0x6a4a7a), true); // sofa
  box(0.25, 0.8, 2, H.x0 + T + 0.12, 0.4, hcz, fabric(0x6a4a7a));
  box(1.8, 0.02, 2.4, H.x0 + 2.2, 0.06, hcz, fabric(0xb0484a)); // rug
  box(1.6, 0.4, 2.1, H.x1 - 1.1, 0.2, H.z0 + 1.6, plain(0x5a3e28), true); // bed
  box(1.5, 0.15, 2, H.x1 - 1.1, 0.47, H.z0 + 1.6, plain(0xf4f4f0));
  box(1.52, 0.1, 1.3, H.x1 - 1.1, 0.58, H.z0 + 1.95, fabric(0x4a6a8a));
  box(3.2, 0.9, 0.6, hcx + 0.5, 0.45, H.z1 - T - 0.3, plain(0xf2f2ee), true); // kitchen counter
  box(3.3, 0.04, 0.64, hcx + 0.5, 0.92, H.z1 - T - 0.3, plain(0x6a5a4a));
  box(0.7, 1.8, 0.65, hcx - 1.5, 0.9, H.z1 - T - 0.35, plain(0xe8e8e8, { roughness: 0.4 }), true); // fridge
  box(1, 0.05, 0.8, hcx + 0.5, 0.75, hcz + 0.4, plain(0x8a6440), true); // table
  // Door: locked (solid) until you own the house, then it swings open as you come
  const doorHinge = new THREE.Group();
  doorHinge.position.set(hcx - 0.65, 0, H.z0 + T / 2);
  group.add(doorHinge);
  const doorLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.28, 0.06), plain(0x2b5a3a, { roughness: 0.5 }));
  doorLeaf.position.set(0.63, 1.14, 0);
  doorLeaf.castShadow = true;
  doorHinge.add(doorLeaf);
  const houseDoorCollider = { x: hcx, z: H.z0 + T / 2, hw: 0.7, hd: 0.15, rot: 0 };
  colliders.push(houseDoorCollider);
  const forSale = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshStandardMaterial({ map: textTexture('FOR SALE', '#c62a20', '#ffffff', 256, 170, 'bold 44px system-ui') }));
  forSale.position.set(hcx + 2.4, 1.5, H.z0 - 2.2);
  forSale.rotation.y = Math.PI;
  group.add(forSale);
  box(0.06, 1.5, 0.06, hcx + 2.4, 0.75, H.z0 - 2.18, plain(0x5a4030));
  let houseDoorOpen = 0;

  // ---- The skyscraper ---------------------------------------------------------------------
  const W = TOWER;
  const tcx = (W.x0 + W.x1) / 2;
  const tcz = (W.z0 + W.z1) / 2;
  const tw = W.x1 - W.x0;
  const td = W.z1 - W.z0;
  const lobbyH = 5;
  // Lobby: glass front with a door, stone floor, a reception desk, the elevator
  shell(W, lobbyH, 'w', 2.2, '#2a3440', plain(0xd8d4cc, { roughness: 0.6 }), 0, [-1, 12]);
  floorPlane(W.x0 + T, W.z0 + T, W.x1 - T, W.z1 - T, 0.05, lightFloor);
  box(2.6, 1.1, 0.8, tcx - 2, 0.55, tcz - 4, plain(0x1d2630, { roughness: 0.4 }), true, [-1, 12]); // reception
  const lobbyLight = new THREE.PointLight(0xfff4e6, 8, 18, 1.4);
  lobbyLight.position.set(tcx, lobbyH - 0.6, tcz);
  group.add(lobbyLight);
  box(5.5, 1, 0.15, W.x0 - 0.1, lobbyH + 0.6, tcz, new THREE.MeshStandardMaterial({ map: textTexture('THE TOWER', '#ffffff', '#111820', 600, 110, 'bold 70px system-ui'), roughness: 0.4 })).rotation.y = -Math.PI / 2;
  // The body: glass-and-steel facade from the lobby up to the penthouse floor
  const facadeH = PENT_Y - lobbyH;
  const facade = new THREE.MeshStandardMaterial({ map: facadeTexture(tw, facadeH), roughness: 0.25, metalness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(tw, facadeH, td), [facade, facade, plain(0x3a3c40), plain(0x3a3c40), facade, facade]);
  body.position.set(tcx, lobbyH + facadeH / 2, tcz);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  // Penthouse: a floor on top of the body, glass walls, a roof slab
  floorPlane(W.x0 + 0.2, W.z0 + 0.2, W.x1 - 0.2, W.z1 - 0.2, PENT_Y + 0.02, woodFloor);
  const PH = TOWER_HEIGHT - PENT_Y;
  const pentLevels = [PENT_Y - 2, PENT_Y + 6];
  for (const [w, d, x, z] of [[tw, 0.1, tcx, W.z0 + 0.05], [tw, 0.1, tcx, W.z1 - 0.05], [0.1, td, W.x0 + 0.05, tcz], [0.1, td, W.x1 - 0.05, tcz]]) {
    const g = new THREE.Mesh(new THREE.BoxGeometry(w, PH, d), glassMat);
    g.position.set(x, PENT_Y + PH / 2, z);
    group.add(g);
    colliders.push({ x, z, hw: w / 2 + 0.1, hd: d / 2 + 0.1, rot: 0, y0: pentLevels[0], y1: pentLevels[1] });
  }
  for (const [x, z] of [[W.x0, W.z0], [W.x1, W.z0], [W.x0, W.z1], [W.x1, W.z1]]) box(0.3, PH, 0.3, x, PENT_Y + PH / 2, z, plain(0x2a2e33, { metalness: 0.5 })); // corner posts
  box(tw + 0.6, 0.4, td + 0.6, tcx, TOWER_HEIGHT + 0.2, tcz, plain(0x3a3c40, { roughness: 0.8 })); // roof
  box(0.25, 12, 0.25, tcx + 4, TOWER_HEIGHT + 6, tcz - 4, plain(0x8a9096, { metalness: 0.6 })); // mast
  const mastLight = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020 }));
  mastLight.position.set(tcx + 4, TOWER_HEIGHT + 12.2, tcz - 4);
  group.add(mastLight);
  // Penthouse furniture
  const py = PENT_Y + 0.02;
  box(3.2, 0.45, 1, tcx - 4, py + 0.225, tcz + 3, fabric(0xe8e2d4), true, pentLevels); // white sofa
  box(3.2, 0.8, 0.25, tcx - 4, py + 0.4, tcz + 3.55, fabric(0xe8e2d4));
  box(1.4, 0.35, 0.8, tcx - 4, py + 0.175, tcz + 1.6, plain(0x2a2a2a, { roughness: 0.3 }), true, pentLevels); // coffee table
  box(3.8, 2.1, 0.12, tcx - 4, py + 1.4, tcz - 1.2, plain(0x0c0d10, { roughness: 0.15 }), true, pentLevels); // TV wall
  box(3.2, 0.03, 2.6, tcx - 4, py + 0.02, tcz + 2.3, fabric(0x6a6e78)); // rug
  box(2, 0.45, 2.2, tcx + 5, py + 0.225, tcz + 5.5, plain(0x2a2a2e), true, pentLevels); // bed
  box(1.9, 0.18, 2.1, tcx + 5, py + 0.54, tcz + 5.5, plain(0xf4f4f0));
  box(1.92, 0.1, 1.4, tcx + 5, py + 0.66, tcz + 5.9, fabric(0x3a4a6a));
  box(3, 0.95, 1.1, tcx + 3, py + 0.475, tcz - 5, plain(0xf2f2f2, { roughness: 0.3 }), true, pentLevels); // kitchen island
  box(3.1, 0.05, 1.2, tcx + 3, py + 0.97, tcz - 5, plain(0x1a1a1a, { roughness: 0.2 }));
  for (const [x, z] of [[W.x0 + 1, W.z0 + 1], [W.x0 + 1, W.z1 - 1], [W.x1 - 1.5, W.z1 - 1]]) {
    box(0.5, 0.6, 0.5, x, py + 0.3, z, plain(0x1a1a1a), true, pentLevels);
    const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 0), plain(0x3f7a34, { flatShading: true }));
    plant.position.set(x, py + 1.2, z);
    group.add(plant);
  }
  const pentLight = new THREE.PointLight(0xffe8cc, 6, 20, 1.3);
  pentLight.position.set(tcx, PENT_Y + 3.4, tcz);
  group.add(pentLight);

  // The elevator: the same shaft on the east wall, doors in the lobby and in the penthouse
  const elevX = W.x1 - 1.2;
  const elevZ = tcz;
  const elevFront = { x: W.x1 - 2.6, z: tcz }; // where you stand to call it
  const doors = [];
  for (const [y, levels] of [[0, [-1, 12]], [PENT_Y, pentLevels]]) {
    box(2.2, 3, 2.2, elevX + 0.1, y + 1.5, elevZ, plain(0x8a9096, { metalness: 0.7, roughness: 0.3 }), true, levels); // shaft
    const pair = [-1, 1].map((s) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.4, 0.6), plain(0xc9ced3, { metalness: 0.85, roughness: 0.25 }));
      m.position.set(elevX - 1.03, y + 1.2, elevZ + s * 0.3);
      m.userData.side = s;
      group.add(m);
      return m;
    });
    doors.push(pair);
    box(0.06, 0.12, 0.08, elevX - 1.05, y + 1.2, elevZ + 0.9, new THREE.MeshBasicMaterial({ color: 0x40ff60 })); // call button
  }

  // ---- Update, talking, buying, the elevator ride -----------------------------------------
  const ui = createUi();
  let message = '';
  let messageTime = 0;
  let prompt = '';
  let near = null; // 'broker' | 'elevator' | 'house-locked' | null
  let ride = null; // { t, up } while riding the elevator
  const say = (text, time = 3.5) => {
    message = text;
    messageTime = time;
  };

  function setOwnedLooks() {
    forSale.visible = !owned.has('house');
    const i = colliders.indexOf(houseDoorCollider);
    if (owned.has('house') && i >= 0) colliders.splice(i, 1);
  }
  setOwnedLooks();

  // player: { position, floorY, teleport(), sitting } (the seating handle from player.js)
  function update(dt, player, walking) {
    const p = player.position;
    messageTime = Math.max(0, messageTime - dt);
    const up = player.floorY !== null;

    // House door swings open when the owner comes near
    const nearHouseDoor = Math.hypot(p.x - hcx, p.z - H.z0) < 2.6;
    houseDoorOpen += ((owned.has('house') && nearHouseDoor ? 1 : 0) - houseDoorOpen) * Math.min(1, dt * 5);
    doorHinge.rotation.y = -houseDoorOpen * 1.6;

    // People turn their heads to you
    lookAt(broker, p, dt);
    broker.userData.animate(dt, 0);

    // Elevator ride: doors close, black, the floors count, ding, doors open
    const doorGap = ride ? Math.max(0, 1 - ride.t * 2.5) : near === 'elevator' && (up || owned.has('penthouse')) ? 1 : 0;
    for (const pair of doors) for (const m of pair) m.position.z = elevZ + m.userData.side * (0.3 + 0.55 * doorGap);
    if (ride) {
      ride.t += dt;
      const t = ride.t;
      ui.fade(t < 0.5 ? t / 0.5 : t < 2.2 ? 1 : Math.max(0, 1 - (t - 2.2) / 0.5),
        t > 0.5 && t < 2.2 ? `${ride.up ? '▲' : '▼'} ${Math.round(ride.up ? 1 + (t - 0.5) / 1.7 * 19 : 20 - (t - 0.5) / 1.7 * 19)}` : '');
      if (t >= 1.3 && !ride.moved) {
        ride.moved = true;
        if (ride.up) player.teleport(elevFront.x, elevFront.z, PENT_Y + 0.02, -Math.PI / 2);
        else player.teleport(elevFront.x, elevFront.z, null, -Math.PI / 2);
      }
      if (t >= 2.0 && !ride.dinged) {
        ride.dinged = true;
        ui.ding();
      }
      if (t >= 2.7) {
        ride = null;
        ui.fade(0, '');
      }
    }

    // What can you do here?
    near = null;
    prompt = '';
    if (walking && !ride) {
      if (!up && Math.hypot(p.x - brokerSpot.x, p.z - brokerSpot.z) < 1.4) {
        near = 'broker';
        prompt = 'F – talk to the broker';
      } else if (Math.hypot(p.x - elevFront.x, p.z - elevFront.z) < 1.5) {
        near = 'elevator';
        prompt = up ? 'F – take the elevator down' : owned.has('penthouse') ? 'F – take the elevator up to your penthouse'
          : 'The elevator needs a key card – buy the penthouse at the broker';
      } else if (!up && !owned.has('house') && Math.hypot(p.x - hcx, p.z - (H.z0 - 1)) < 2) {
        near = 'house-locked';
        prompt = 'Locked – for sale, €10,000 (visit the broker)';
      }
    }
    ui.render({ prompt: ui.listingsOpen ? '' : prompt, message: messageTime > 0 ? message : '' });
  }

  function lookAt(person, p, dt) {
    const head = person.userData.head;
    const d = Math.hypot(p.x - person.position.x, p.z - person.position.z);
    const want = d < 6 ? THREE.MathUtils.clamp(wrap(Math.atan2(p.x - person.position.x, p.z - person.position.z) - person.rotation.y), -1.2, 1.2) : 0;
    head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 4);
  }

  // F. Returns true if used.
  function interact(player) {
    if (ride) return true;
    if (ui.listingsOpen) {
      ui.closeListings();
      return true;
    }
    if (near === 'broker') {
      say('Broker: Welcome to Kaarenlathi Homes! Have a look at what we have.', 3);
      ui.openListings(LISTINGS, owned, buy);
      return true;
    }
    if (near === 'elevator') {
      const up = player.floorY === null;
      if (up && !owned.has('penthouse')) return true;
      ride = { t: 0, up };
      ui.ding(0.6);
      return true;
    }
    return false;
  }

  function buy(id) {
    const l = LISTINGS.find((x) => x.id === id);
    if (!l || owned.has(id)) return;
    if (wallet.money < l.price) {
      say(`Broker: That one is €${l.price.toLocaleString('en')}. Come back when you have the money.`);
      return;
    }
    wallet.add(-l.price);
    owned.add(id);
    saveOwned([...owned]);
    setOwnedLooks();
    ui.paid();
    ui.openListings(LISTINGS, owned, buy); // refresh
    say(id === 'house' ? 'Broker: Congratulations! Here are the keys to your house.' : 'Broker: Congratulations! Here is the key card to your penthouse elevator.', 4.5);
  }

  return {
    update, interact, owned,
    // For footsteps (world.footMaterial)
    material(x, z, y) {
      const inR = (r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;
      if (inR(TOWER)) return y > PENT_Y - 1 ? 'wood' : 'tile';
      if (inR(HOUSE)) return 'wood';
      if (inR(BROKER)) return 'concrete';
      return null;
    },
  };
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// A pitched roof for the house, ridge along x
function houseRoof(group, x0, z0, x1, z1, y) {
  const o = 0.4;
  x0 -= o; z0 -= o; x1 += o; z1 += o;
  const mz = (z0 + z1) / 2;
  const top = y + (z1 - z0) * 0.38;
  const v = (x, yy, z) => [x, yy, z];
  const c = [v(x0, y, z0), v(x1, y, z0), v(x1, y, z1), v(x0, y, z1)];
  const r0 = v(x0, top, mz);
  const r1 = v(x1, top, mz);
  const tris = [[c[0], r0, r1], [c[0], r1, c[1]], [c[2], r1, r0], [c[2], r0, c[3]], [c[3], r0, c[0]], [c[1], r1, c[2]]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x7a3328, roughness: 0.8, side: THREE.DoubleSide }));
  m.castShadow = true;
  group.add(m);
}

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function textTexture(text, fg, bg, w, h, font) {
  return canvasTex(w, h, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = fg;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 3, w * 0.92);
  });
}
// A simple picture of each listing, for the office wall
function listingPicture(kind) {
  return canvasTex(160, 120, (ctx, w, h) => {
    ctx.fillStyle = '#c9a84a';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#9cc0e8';
    ctx.fillRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#5b8a4a';
    ctx.fillRect(8, h - 36, w - 16, 28);
    if (kind === 'house') {
      ctx.fillStyle = '#e8d8a8';
      ctx.fillRect(45, 55, 70, 35);
      ctx.fillStyle = '#7a3328';
      ctx.beginPath();
      ctx.moveTo(38, 56);
      ctx.lineTo(80, 28);
      ctx.lineTo(122, 56);
      ctx.fill();
    } else {
      ctx.fillStyle = '#2a3440';
      ctx.fillRect(62, 14, 36, 80);
      ctx.fillStyle = '#9fc4d8';
      for (let y = 18; y < 90; y += 8) ctx.fillRect(66, y, 28, 4);
    }
  });
}
// Glass curtain wall: dark blue-grey glass with steel mullions, one tile per 3 x 3.5 m
function facadeTexture(w, h) {
  const t = canvasTex(64, 64, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, '#5a7a96');
    g.addColorStop(1, '#22344a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#9aa3ab';
    ctx.fillRect(0, 0, 3, 64);
    ctx.fillRect(0, 0, 64, 5);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 3, h / 3.5);
  return t;
}

function loadOwned() {
  try {
    const v = JSON.parse(localStorage.getItem(OWNED_KEY));
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function saveOwned(list) {
  try {
    localStorage.setItem(OWNED_KEY, JSON.stringify(list));
  } catch {
    // not saved
  }
}

// ---- Screen: prompt, messages, the listings window, the elevator fade, sounds ---------------
function createUi() {
  const prompt = document.createElement('div');
  Object.assign(prompt.style, {
    position: 'fixed', bottom: '86px', left: '50%', transform: 'translateX(-50%)', padding: '7px 14px', borderRadius: '6px',
    background: 'rgba(29,53,87,0.92)', color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
    whiteSpace: 'nowrap',
  });
  const note = document.createElement('div');
  Object.assign(note.style, {
    position: 'fixed', top: '64px', left: '50%', transform: 'translateX(-50%)', padding: '8px 16px', borderRadius: '6px',
    background: 'rgba(0,0,0,0.72)', color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
  });
  const fade = document.createElement('div');
  Object.assign(fade.style, {
    position: 'fixed', inset: '0', background: '#000', opacity: '0', pointerEvents: 'none', zIndex: '15',
    display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffb347', font: '700 48px system-ui, monospace',
  });
  const listings = document.createElement('div');
  Object.assign(listings.style, {
    position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 'min(640px, 92vw)', padding: '20px 22px',
    borderRadius: '16px', background: 'rgba(250,248,244,0.97)', color: '#1a1a1a', font: '14px system-ui, sans-serif',
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)', display: 'none', zIndex: '25',
  });
  document.body.append(prompt, note, fade, listings);

  let open = false;
  let audio = null;
  const ready = () => (audio ??= new AudioContext());
  addEventListener('keydown', ready, { once: true });
  const tone = (f, at, len, gain = 0.12, type = 'sine') => {
    const c = ready();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(gain, c.currentTime + at);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + len);
    o.connect(g).connect(c.destination);
    o.start(c.currentTime + at);
    o.stop(c.currentTime + at + len + 0.05);
  };
  addEventListener('keydown', (e) => {
    if (open && e.code === 'Escape') close();
  });
  function close() {
    open = false;
    listings.style.display = 'none';
  }

  return {
    get listingsOpen() { return open; },
    render({ prompt: p, message }) {
      prompt.textContent = p;
      prompt.style.display = p ? 'block' : 'none';
      note.textContent = message;
      note.style.display = message ? 'block' : 'none';
    },
    fade(amount, text) {
      fade.style.opacity = String(amount);
      if (fade.textContent !== text) fade.textContent = text;
    },
    openListings(list, owned, buy) {
      open = true;
      if (document.pointerLockElement) document.exitPointerLock();
      const cards = list.map((l) => {
        const mine = owned.has(l.id);
        return `<div style="display:flex;gap:16px;align-items:center;padding:14px;border-radius:12px;background:#fff;margin-top:12px;
          box-shadow:0 2px 10px rgba(0,0,0,0.08)">
          <div style="font-size:54px;width:72px;text-align:center">${l.icon}</div>
          <div style="flex:1"><div style="font-weight:700;font-size:16px">${l.name}</div>
            <div style="opacity:.75;margin-top:3px">${l.blurb}</div>
            <div style="margin-top:6px;font-weight:800;font-size:18px;color:#1d3557">€${l.price.toLocaleString('en')}</div></div>
          <div>${mine ? '<span style="font-weight:700;color:#2b8a3e">Owned ✓</span>'
            : `<button data-buy="${l.id}" style="all:unset;cursor:pointer;padding:9px 16px;border-radius:10px;background:#1d3557;color:#fff;font-weight:700">Buy</button>`}</div>
        </div>`;
      }).join('');
      listings.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center">
          <div><div style="font:700 20px Georgia, serif;color:#1d3557">Kaarenlathi Homes</div>
          <div style="opacity:.6;font-size:12px">Your balance: €${wallet.money.toFixed(2)}</div></div>
          <button data-close style="all:unset;cursor:pointer;padding:6px 12px;border-radius:8px;background:#e6e2da;font-weight:700">Close (Esc)</button>
        </div>${cards}`;
      listings.style.display = 'block';
      listings.onclick = (e) => {
        if (e.target.closest('[data-close]')) close();
        const b = e.target.closest('[data-buy]');
        if (b) buy(b.dataset.buy);
      };
    },
    closeListings: close,
    ding(at = 0) {
      tone(1318, at, 0.5, 0.1);
      tone(1046, at + 0.18, 0.7, 0.1);
    },
    paid() {
      tone(1046, 0, 0.12, 0.1, 'triangle');
      tone(1318, 0.1, 0.12, 0.1, 'triangle');
      tone(1568, 0.2, 0.3, 0.1, 'triangle');
    },
  };
}
