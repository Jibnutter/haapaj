import * as THREE from 'three';
import { wallMaterial } from './buildings.js';
import { createPerson } from './person.js';

// A small pizzeria you can walk into, on the lot x0..x1, z0..z1 (outside edges), with its
// door and shop window on the west side (x0), facing the street. Inside: a checkered floor,
// a counter with the pizza chef behind it, a domed pizza oven, a menu board and two tables.
// Pizza jobs (jobs.js) start here: talk to the chef at the counter.
//
// Returns { colliders, update(focus, keepRoof, look), isInside, door, counter, chef }.

export function createPizzeria(scene, { x0, x1, z0, z1, height = 4 }) {
  const group = new THREE.Group();
  scene.add(group);
  const colliders = [];
  const T = 0.25;
  const w = x1 - x0;
  const d = z1 - z0;
  const cx = (x0 + x1) / 2;
  const zc = (z0 + z1) / 2;
  const plain = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const box = (bw, bh, bd, x, y, z, material, solid = false) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    if (solid) colliders.push({ x, z, hw: bw / 2, hd: bd / 2, rot: 0 });
    return m;
  };

  // ---- Walls: warm plaster outside, a terracotta wash inside ----
  const inside = plain(0xd9a27a, { roughness: 0.9 });
  const outNS = wallMaterial('#e8d2b0', '#3d5a73', w, height);
  const outE = wallMaterial('#e8d2b0', '#3d5a73', d, height);
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z
  box(w, height, T, cx, height / 2, z0 + T / 2, [inside, inside, inside, inside, inside, outNS], true); // north
  box(w, height, T, cx, height / 2, z1 - T / 2, [inside, inside, inside, inside, outNS, inside], true); // south
  box(T, height, d, x1 - T / 2, height / 2, zc, [outE, inside, inside, inside, inside, inside], true); // east
  // Front (west): door in the middle, a shop window on each side
  const door = 1.6;
  const doorH = 2.4;
  const white = plain(0xf2ede4);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 1, thickness: 0.02 });
  const front = (za, zb) => {
    const len = zb - za;
    const mz = (za + zb) / 2;
    box(T, 0.6, len, x0 + T / 2, 0.3, mz, white, true); // under the window
    box(T, height - 2.6, len, x0 + T / 2, (height + 2.6) / 2, mz, white); // above it
    box(T, 2, 0.4, x0 + T / 2, 1.6, za + 0.2, white);
    box(T, 2, 0.4, x0 + T / 2, 1.6, zb - 0.2, white);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2, len - 0.8), glass);
    pane.position.set(x0 + T / 2, 1.6, mz);
    group.add(pane);
    colliders.push({ x: x0 + T / 2, z: mz, hw: T / 2, hd: len / 2, rot: 0 });
  };
  front(z0, zc - door / 2);
  front(zc + door / 2, z1);
  box(T, height - doorH, door, x0 + T / 2, (height + doorH) / 2, zc, white);

  // Striped awning over the front and a sign above it
  const awningTex = (() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 8;
    const ctx = c.getContext('2d');
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#f4f1ea' : '#c62a20';
      ctx.fillRect(i * 8, 0, 8, 8);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.set(d / 4, 1);
    return t;
  })();
  const awning = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.06, d - 0.4), new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.8 }));
  awning.material.map.rotation = Math.PI / 2;
  awning.position.set(x0 - 0.75, 2.85, zc);
  awning.rotation.z = 0.35;
  awning.castShadow = true;
  group.add(awning);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 0.9), new THREE.MeshStandardMaterial({
    map: signTexture(), emissive: 0xffffff, emissiveIntensity: 0.5, roughness: 0.5,
  }));
  sign.material.emissiveMap = sign.material.map;
  sign.rotation.y = -Math.PI / 2;
  sign.position.set(x0 - 0.02, 3.45, zc);
  group.add(sign);

  // ---- Floor, ceiling, light ----
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * T, d - 2 * T).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: checkerTexture(w, d), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  floor.position.set(cx, 0.05, zc);
  floor.receiveShadow = true;
  group.add(floor);
  const roof = box(w + 0.3, 0.2, d + 0.3, cx, height + 0.1, zc, plain(0x5a5c61, { roughness: 0.9 }));
  const light = new THREE.PointLight(0xffd7a0, 8, 14, 1.4);
  light.position.set(cx, height - 0.5, zc);
  group.add(light);

  // ---- Counter, chef, oven, menu, tables ----
  const counterX = x0 + 6.2; // the customer's side of the counter
  box(0.8, 1.05, 6, counterX + 0.4, 0.525, zc - 0.5, plain(0x7a3b22, { roughness: 0.6 }), true);
  box(0.95, 0.05, 6.1, counterX + 0.4, 1.075, zc - 0.5, plain(0xe8e2d4, { roughness: 0.3 }));
  box(0.4, 0.3, 0.35, counterX + 0.45, 1.25, zc + 1.6, plain(0x2a2a2a)); // till
  // Pizza boxes stacked on the counter
  const pizzaBox = plain(0xe8dcc0, { roughness: 0.9 });
  for (let i = 0; i < 4; i++) box(0.42, 0.05, 0.42, counterX + 0.4, 1.125 + i * 0.052, zc - 2.6, pizzaBox);
  // Domed oven against the back wall, glowing inside
  const oven = new THREE.Mesh(new THREE.SphereGeometry(1.3, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), plain(0xa9583a, { roughness: 0.95 }));
  oven.position.set(x1 - 1.3, 0.9, zc - 3.5);
  oven.castShadow = true;
  group.add(oven);
  box(2.4, 0.9, 2.4, x1 - 1.3, 0.45, zc - 3.5, plain(0x8a8278, { roughness: 1 }), true);
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.42, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xff7a20 }));
  mouth.rotation.y = -Math.PI / 2;
  mouth.position.set(x1 - 2.55, 0.92, zc - 3.5);
  group.add(mouth);
  const ovenGlow = new THREE.PointLight(0xff7a30, 3, 5, 2);
  ovenGlow.position.set(x1 - 2.9, 1.1, zc - 3.5);
  group.add(ovenGlow);
  // Menu board above the chef
  const menu = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.3), new THREE.MeshStandardMaterial({ map: menuTexture(), roughness: 0.7 }));
  menu.rotation.y = -Math.PI / 2;
  menu.position.set(x1 - T - 0.01, 2.75, zc + 1);
  group.add(menu);
  // Two small tables with stools by the window
  for (const tz of [z0 + 2.2, z1 - 2.2]) {
    box(0.8, 0.04, 0.8, x0 + 1.6, 0.75, tz, plain(0x3a2a20), true);
    box(0.08, 0.73, 0.08, x0 + 1.6, 0.365, tz, plain(0x2a2a2a));
    for (const s of [-1, 1]) box(0.38, 0.45, 0.38, x0 + 1.6 + s * 0.7, 0.225, tz, plain(0xc62a20, { roughness: 0.5 }), true);
  }

  // The chef: white shirt, chef's hat, behind the counter facing the door
  const chef = createPerson({ shirt: 0xf4f4f0, pants: 0x2b2b2e, skin: 0xd9a27a, hair: 0x2b1d14 });
  chef.position.set(counterX + 1.3, 0, zc - 0.5);
  chef.rotation.y = -Math.PI / 2;
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.2, 14), plain(0xffffff, { roughness: 0.7 }));
  hat.position.set(0, 0.32, -0.005);
  chef.userData.head.add(hat);
  const puff = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 10), hat.material);
  puff.scale.set(1, 0.6, 1);
  puff.position.set(0, 0.44, 0);
  chef.userData.head.add(puff);
  scene.add(chef);
  colliders.push({ x: chef.position.x, z: chef.position.z, hw: 0.3, hd: 0.3, rot: 0 });

  const isInside = (p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;

  // focus: the player; keepRoof: first person (the roof stays); lookAt: who the chef watches
  function update(dt, focus, keepRoof) {
    roof.visible = keepRoof || !isInside(focus);
    // The chef turns their head toward you when you're inside
    const head = chef.userData.head;
    const want = isInside(focus) ? THREE.MathUtils.clamp(Math.atan2(focus.x - chef.position.x, focus.z - chef.position.z) - chef.rotation.y, -1.2, 1.2) : 0;
    head.rotation.y += (wrap(want) - head.rotation.y) * Math.min(1, dt * 4);
    chef.userData.animate(dt, 0);
    ovenGlow.intensity = 2.6 + Math.random() * 0.8; // the fire flickers
  }

  return {
    colliders, update, isInside, chef,
    door: { x: x0 - 1.6, z: zc }, // just outside, where the beacon goes
    counter: { x: counterX - 0.5, z: zc - 0.5 }, // where you stand to talk to the chef
  };
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// "PIZZERIA" in white on Italian green, white and red
function signTexture() {
  return canvas(768, 128, (ctx, w, h) => {
    ctx.fillStyle = '#1d6b35';
    ctx.fillRect(0, 0, w / 3, h);
    ctx.fillStyle = '#f4f1ea';
    ctx.fillRect(w / 3, 0, w / 3, h);
    ctx.fillStyle = '#c62a20';
    ctx.fillRect((w * 2) / 3, 0, w / 3, h);
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(0, 18, w, h - 36);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 900 78px Georgia, "Times New Roman", serif';
    ctx.fillText('PIZZERIA', w / 2, h / 2 + 4);
  });
}

// Black and white floor tiles, 40 cm each
function checkerTexture(w, d) {
  const t = canvas(64, 64, (ctx) => {
    ctx.fillStyle = '#f0ede6';
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = '#1e1e20';
    ctx.fillRect(0, 0, 32, 32);
    ctx.fillRect(32, 32, 32, 32);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(w / 0.8, d / 0.8);
  return t;
}

// A chalkboard menu
function menuTexture() {
  return canvas(512, 208, (ctx, w, h) => {
    ctx.fillStyle = '#1f2421';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#8a6a45';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#f4f1ea';
    ctx.font = 'bold 30px "Comic Sans MS", system-ui, sans-serif';
    ctx.fillText('MENU', 30, 50);
    ctx.font = '22px "Comic Sans MS", system-ui, sans-serif';
    [['Margherita', '9.50'], ['Pepperoni', '11.00'], ['Kebab pizza', '12.50'], ['Quattro formaggi', '12.00']].forEach(([n, p], i) => {
      ctx.fillText(n, 30, 90 + i * 30);
      ctx.fillText(`€${p}`, 380, 90 + i * 30);
    });
  });
}
