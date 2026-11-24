import * as THREE from 'three';
import { wallMaterial } from './buildings.js';
import { createPerson } from './person.js';
import { productMesh, productInfo, euro } from './shop.js';
import { wallet } from './money.js';

// The drugstore (Apteekki) on the lot x0..x1, z0..z1, door and windows on the east side
// (x1), facing the main street. Inside: white walls, pale floor, shelves of medicine boxes
// behind the counter and a pharmacist in a white coat. Walk up to the counter and press F:
// a menu of medicine to buy. What you buy goes in your backpack (backpack.js); medicine
// raises your health (needs.js) when you take it.
//
// createDrugstore(scene, { x0, x1, z0, z1, backpack })
//   → { colliders, update(dt, focus, keepRoof, walking), interact() → bool, isInside }

const MEDICINE = ['burana', 'panadol', 'vitamins', 'firstaid'];
const ABOUT = {
  burana: 'Ibuprofen for aches and pains. Health +25',
  panadol: 'Paracetamol, gentle on the stomach. Health +20',
  vitamins: 'Effervescent vitamin C. Health +10',
  firstaid: 'Bandages, plasters and antiseptic. Health +60',
};

export function createDrugstore(scene, { x0, x1, z0, z1, height = 4, backpack }) {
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

  // ---- Walls: pale green outside, white inside ----
  const inside = plain(0xf4f6f4, { roughness: 0.9 });
  const outNS = wallMaterial('#cfe0d4', '#3d5a73', w, height);
  const outW = wallMaterial('#cfe0d4', '#3d5a73', d, height);
  box(w, height, T, cx, height / 2, z0 + T / 2, [inside, inside, inside, inside, inside, outNS], true); // north
  box(w, height, T, cx, height / 2, z1 - T / 2, [inside, inside, inside, inside, outNS, inside], true); // south
  box(T, height, d, x0 + T / 2, height / 2, zc, [inside, outW, inside, inside, inside, inside], true); // west
  // Front (east): a glass door in the middle, a shop window on each side
  const door = 1.6;
  const doorH = 2.4;
  const white = plain(0xf2f4f2);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 1, thickness: 0.02 });
  const fx = x1 - T / 2;
  const front = (za, zb) => {
    const len = zb - za;
    const mz = (za + zb) / 2;
    box(T, 0.6, len, fx, 0.3, mz, white, true);
    box(T, height - 2.6, len, fx, (height + 2.6) / 2, mz, white);
    box(T, 2, 0.4, fx, 1.6, za + 0.2, white);
    box(T, 2, 0.4, fx, 1.6, zb - 0.2, white);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2, len - 0.8), glass);
    pane.position.set(fx, 1.6, mz);
    group.add(pane);
    colliders.push({ x: fx, z: mz, hw: T / 2, hd: len / 2, rot: 0 });
  };
  front(z0, zc - door / 2);
  front(zc + door / 2, z1);
  box(T, height - doorH, door, fx, (height + doorH) / 2, zc, white);

  // Sign over the windows, and a green cross sticking out from the wall, lit
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 0.9), new THREE.MeshStandardMaterial({
    map: signTexture(), emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5,
  }));
  sign.material.emissiveMap = sign.material.map;
  sign.rotation.y = Math.PI / 2;
  sign.position.set(x1 + 0.02, 3.3, zc);
  group.add(sign);
  const crossMat = new THREE.MeshStandardMaterial({ color: 0x1fa64a, emissive: 0x22c45a, emissiveIntensity: 1.6 });
  const cross = new THREE.Group();
  cross.add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 0.26), crossMat), new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.8), crossMat));
  cross.rotation.y = Math.PI / 2;
  cross.position.set(x1 + 0.7, 3.2, z1 - 0.8);
  group.add(cross);
  box(0.6, 0.06, 0.06, x1 + 0.3, 3.2, z1 - 0.8, plain(0x888888, { metalness: 0.6 })); // bracket

  // ---- Floor, roof, light ----
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * T, d - 2 * T).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xdfe3df, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  floor.position.set(cx, 0.05, zc);
  floor.receiveShadow = true;
  group.add(floor);
  const roof = box(w + 0.3, 0.2, d + 0.3, cx, height + 0.1, zc, plain(0x5a5c61, { roughness: 0.9 }));
  const light = new THREE.PointLight(0xf4fbff, 9, 15, 1.3);
  light.position.set(cx, height - 0.5, zc);
  group.add(light);

  // ---- Counter, shelves behind it, the pharmacist ----
  const counterX = x0 + 4.4; // the counter's front (the customer's side, east)
  box(0.8, 1.0, 5, counterX - 0.4, 0.5, zc, plain(0xf2f4f2, { roughness: 0.5 }), true);
  box(0.9, 0.04, 5.1, counterX - 0.4, 1.02, zc, plain(0x1fa64a, { roughness: 0.4 }));
  box(0.35, 0.28, 0.3, counterX - 0.45, 1.18, zc + 1.6, plain(0x2a2a2a)); // till
  // Shelves along the back (west) wall, stocked with medicine boxes
  for (let level = 0; level < 4; level++) {
    const y = 0.5 + level * 0.45;
    box(0.35, 0.03, d - 1.2, x0 + T + 0.18, y, zc, plain(0xffffff, { roughness: 0.4 }));
    let z = z0 + 0.9;
    let k = level;
    while (z < z1 - 0.9) {
      const m = productMesh(MEDICINE[k++ % 3]);
      m.position.set(x0 + T + 0.2, y + 0.015, z);
      m.rotation.y = Math.PI / 2;
      group.add(m);
      z += 0.14;
    }
  }
  box(0.36, 2.0, d - 1.2, x0 + T + 0.02, 1.2, zc, plain(0xe9ecea), true); // the shelves' back
  // A stand of first aid kits by the door
  box(0.5, 0.9, 0.5, x1 - 1.2, 0.45, z0 + 1.0, plain(0xf2f4f2), true);
  for (let i = 0; i < 3; i++) {
    const kit = productMesh('firstaid');
    kit.position.set(x1 - 1.2, 0.9 + i * 0.145, z0 + 1.0);
    kit.rotation.y = -Math.PI / 2;
    group.add(kit);
  }

  const pharmacist = createPerson({ shirt: 0xf8f8f8, pants: 0x3a3f4a, skin: 0xf1c27d, hair: 0xb07a3a, shoes: 0xf2f2f2 });
  pharmacist.position.set(counterX - 1.4, 0, zc);
  pharmacist.rotation.y = Math.PI / 2; // facing the door
  // Glasses
  const frame = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4 });
  for (const s of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 16), frame);
    ring.position.set(s * 0.038, 0.13, 0.11);
    pharmacist.userData.head.add(ring);
  }
  scene.add(pharmacist);
  colliders.push({ x: pharmacist.position.x, z: pharmacist.position.z, hw: 0.3, hd: 0.3, rot: 0 });

  const isInside = (p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;
  const spot = { x: counterX + 0.5, z: zc }; // where you stand to be served
  let atCounter = false;
  const ui = createUi();

  function update(dt, focus, keepRoof, walking) {
    roof.visible = keepRoof || !isInside(focus);
    const head = pharmacist.userData.head;
    const want = isInside(focus) ? THREE.MathUtils.clamp(wrap(Math.atan2(focus.x - pharmacist.position.x, focus.z - pharmacist.position.z) - pharmacist.rotation.y), -1.2, 1.2) : 0;
    head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 4);
    pharmacist.userData.animate(dt, 0);
    atCounter = walking && Math.hypot(focus.x - spot.x, focus.z - spot.z) < 1.4;
    if (!atCounter && ui.open) ui.close();
    ui.prompt(atCounter && !ui.open ? 'F – talk to the pharmacist' : '');
  }

  function interact() {
    if (!atCounter) return false;
    if (ui.open) ui.close();
    else ui.show(MEDICINE.map(productInfo), buy);
    return true;
  }

  function buy(id) {
    const item = productInfo(id);
    if (wallet.money < item.price) return 'You can\'t afford that.';
    if (!backpack.add(id)) return 'Your backpack is full.';
    wallet.add(-item.price);
    return `Pharmacist: ${item.name}, here you go. Take care!`;
  }

  return { colliders, update, interact, isInside };
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function signTexture() {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 116;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1b8f43';
  ctx.fillRect(0, 0, 768, 116);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(40, 40, 60, 36);
  ctx.fillRect(52, 28, 36, 60);
  ctx.fillStyle = '#1b8f43';
  ctx.fillRect(58, 46, 24, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(64, 34, 12, 48);
  ctx.fillRect(46, 52, 48, 12);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 72px Arial, sans-serif';
  ctx.fillText('APTEEKKI', 420, 62);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---- Screen: the prompt and the pharmacist's menu ----
function createUi() {
  const prompt = document.createElement('div');
  Object.assign(prompt.style, {
    position: 'fixed', bottom: '86px', left: '50%', transform: 'translateX(-50%)', padding: '7px 14px', borderRadius: '6px',
    background: 'rgba(20,110,55,0.92)', color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
    whiteSpace: 'nowrap',
  });
  const menu = document.createElement('div');
  Object.assign(menu.style, {
    position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', width: 'min(560px, 92vw)', padding: '18px 20px',
    borderRadius: '14px', background: 'rgba(250,252,250,0.97)', color: '#1a1a1a', font: '14px system-ui, sans-serif',
    boxShadow: '0 20px 60px rgba(0,0,0,0.5)', display: 'none', zIndex: '25', borderTop: '6px solid #1b8f43',
  });
  document.body.append(prompt, menu);
  let open = false;
  let list = [];
  let buy = null;
  let note = '';
  const render = () => {
    menu.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center">
        <div><div style="font:700 20px Georgia, serif;color:#1b6b38">✚ Apteekki</div>
        <div style="opacity:.6;font-size:12px">Wallet: ${euro(wallet.money)} · items go in your backpack (Q)</div></div>
        <button data-close style="all:unset;cursor:pointer;padding:6px 12px;border-radius:8px;background:#e2e8e3;font-weight:700">Close (Esc)</button></div>
      ${list.map((p) => `<div style="display:flex;gap:12px;align-items:center;padding:10px 12px;margin-top:10px;border-radius:10px;background:#fff;
          box-shadow:0 2px 8px rgba(0,0,0,0.07)">
        <div style="flex:1"><div style="font-weight:700">${p.name}</div><div style="opacity:.7;font-size:13px">${ABOUT[p.id]}</div></div>
        <div style="font-weight:800;color:#1b6b38;width:64px;text-align:right">${euro(p.price)}</div>
        <button data-buy="${p.id}" style="all:unset;cursor:pointer;padding:8px 14px;border-radius:9px;background:#1b8f43;color:#fff;font-weight:700">Buy</button>
      </div>`).join('')}
      <div style="min-height:20px;margin-top:12px;font-size:13px;color:#1b6b38">${note}</div>`;
  };
  menu.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) return api.close();
    const b = e.target.closest('[data-buy]');
    if (b) {
      note = buy(b.dataset.buy);
      render();
    }
  });
  addEventListener('keydown', (e) => { if (open && e.code === 'Escape') api.close(); });
  const api = {
    get open() { return open; },
    show(items, onBuy) {
      list = items;
      buy = onBuy;
      note = 'Pharmacist: Hello! What can I get you?';
      open = true;
      if (document.pointerLockElement) document.exitPointerLock();
      render();
      menu.style.display = 'block';
    },
    close() {
      open = false;
      menu.style.display = 'none';
    },
    prompt(text) {
      prompt.textContent = text;
      prompt.style.display = text ? 'block' : 'none';
    },
  };
  return api;
}
