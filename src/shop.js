import * as THREE from 'three';
import { createPerson } from './person.js';

// Shopping in the S-market. Single products stand on the shelf ledges; walk up to one
// and press F to put it in your basket. Take the basket to the checkout, where the clerk
// stands, and press F to pay. Paid things go in your shopping bag. Walk out with unpaid
// things and the alarm goes off and they go back on the shelves.
//
// Pointing: a small ring cursor sits on the product F would take, with its name and price.
// Hover the mouse over a product within reach to pick it (in first person, the dot in the
// middle of the screen does the same); otherwise it's the nearest one you're facing.
//
// smarket: from createSMarket (shelves, register, isInside). camera: for the cursor.

const START_MONEY = 30; // € in your wallet each time the game starts
const REACH = 1.15; // m from the person to a product they can take (by facing it)
const POINT_REACH = 1.8; // m, how far away a product can be picked with the mouse
const PAY_DISTANCE = 1.4; // m from the customer's spot at the checkout

// Product kinds: name, price, look. shape picks the 3D model, colors its label.
const PRODUCTS = [
  { id: 'milk', name: 'Maito 1 l', price: 1.19, shape: 'carton', colors: ['#2a6fc9', '#ffffff'], label: 'MAITO' },
  { id: 'juice', name: 'Appelsiinimehu 1 l', price: 2.29, shape: 'carton', colors: ['#f28c1b', '#fff4d6'], label: 'MEHU' },
  { id: 'rye', name: 'Ruisleipä', price: 2.49, shape: 'loaf', colors: ['#5b3a22', '#d9b88c'], label: 'RUIS' },
  { id: 'coffee', name: 'Kahvi 500 g', price: 5.49, shape: 'bag', colors: ['#b3171d', '#f3d27a'], label: 'KAHVI' },
  { id: 'chips', name: 'Sipsit', price: 2.39, shape: 'chips', colors: ['#f0c419', '#c8281e'], label: 'SIPSIT' },
  { id: 'candy', name: 'Irtokarkit', price: 2.99, shape: 'chips', colors: ['#e6407a', '#ffffff'], label: 'KARKKI' },
  { id: 'energy', name: 'Energiajuoma', price: 1.89, shape: 'can', colors: ['#1d1f24', '#7cf03c'], label: 'ENERGY' },
  { id: 'soda', name: 'Limsa 1,5 l', price: 2.19, shape: 'bottle', colors: ['#c62a20', '#ffffff'], label: 'LIMSA' },
  { id: 'sausage', name: 'Lenkkimakkara', price: 3.29, shape: 'sausage', colors: ['#8d3b2c', '#e9c9a0'], label: '' },
  { id: 'banana', name: 'Banaanit', price: 1.59, shape: 'banana', colors: ['#f2d23c', '#6b5a22'], label: '' },
  { id: 'oil', name: 'Kaksitahtiöljy 1 l', price: 9.9, shape: 'jug', colors: ['#2b8a3e', '#f2f2f2'], label: '2T' },
];
const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

// Which products go on which ledge: [bottom, middle, top] for each shelf side
const LAYOUT = [
  ['soda', 'energy', 'candy'],
  ['milk', 'juice', 'coffee'],
  ['oil', 'sausage', 'rye'],
  ['banana', 'chips', 'candy'],
  ['soda', 'juice', 'chips'],
  ['milk', 'coffee', 'rye'],
  ['oil', 'energy', 'sausage'],
  ['banana', 'chips', 'coffee'],
];

export const euro = (v) => `${v.toFixed(2).replace('.', ',')} €`;

// A product's 3D model by id (shared geometry, own material), for anywhere it's shown
const lookCache = {};
export function productMesh(id) {
  const product = byId[id];
  if (!product) return null;
  const look = (lookCache[id] ??= buildLook(product));
  const mesh = new THREE.Mesh(look.geometry, look.material.clone());
  mesh.castShadow = true;
  mesh.userData.width = look.width;
  return mesh;
}
export const productName = (id) => byId[id]?.name ?? id;

export function createShop(scene, smarket, camera) {
  // Mouse position in normalized screen coordinates; the middle when the mouse is captured
  const mouse = new THREE.Vector2(0, 0);
  let mouseSeen = false;
  addEventListener('pointermove', (e) => {
    mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    mouseSeen = true;
  });
  const raycaster = new THREE.Raycaster();
  const screenPos = new THREE.Vector3();
  const items = []; // every product on the shelves: { mesh, product, home }

  // Fill the ledges, one kind per ledge, spaced by the product's width
  smarket.shelves.forEach((shelf, i) => {
    const row = LAYOUT[i % LAYOUT.length];
    shelf.levels.forEach((y, level) => {
      const product = byId[row[level]];
      const step = productMesh(product.id).userData.width + 0.06;
      for (let x = shelf.x0; x <= shelf.x1; x += step) {
        const mesh = productMesh(product.id);
        mesh.position.set(x, y, shelf.z);
        mesh.rotation.y = shelf.side > 0 ? 0 : Math.PI; // label faces the aisle
        scene.add(mesh);
        items.push({ mesh, product, home: mesh.position.clone() });
      }
    });
  });

  // The clerk behind the checkout, in a navy work shirt
  const clerk = createPerson({ shirt: 0x054373, pants: 0x22252b, skin: 0xe8b98f, hair: 0x9a6a3a });
  const { x: kx, z: kz, yaw } = smarket.register.clerk;
  clerk.position.set(kx, 0, kz);
  clerk.rotation.y = yaw;
  scene.add(clerk);
  const clerkCollider = { x: kx, z: kz, hw: 0.3, hd: 0.3, rot: 0 };

  const wallet = { money: START_MONEY };
  const basket = []; // items picked up, not paid
  const bag = []; // product ids you have bought
  let target = null; // the product you'd take with F
  let atRegister = false;
  let wasInside = false;
  let message = '';
  let messageTime = 0;

  const ui = createShopUi();

  function say(text) {
    message = text;
    messageTime = 3.5;
  }

  // person: the player's Object3D; walking: on foot (you can't shop from the bike)
  function update(dt, person, walking) {
    const p = person.position;
    const inside = smarket.isInside(p);

    // Walking out with things you haven't paid for
    if (wasInside && !inside && basket.length) {
      for (const item of basket.splice(0)) putBack(item);
      say('PIIP PIIP! Hälytys – maksamattomat tuotteet palautettiin hyllyyn.');
      ui.alarm();
    }
    // Shelves are restocked while you're away
    if (!inside && wasInside) for (const item of items) if (!item.mesh.visible && !basket.includes(item)) putBack(item);
    wasInside = inside;

    // The nearest product in front of you, within reach
    if (target) target.mesh.material.emissive.setHex(0x000000);
    target = null;
    atRegister = false;
    if (inside && walking) {
      // Pointed at with the mouse (or the middle of the screen in first person)
      const locked = !!document.pointerLockElement;
      if (locked || mouseSeen) {
        raycaster.setFromCamera(locked ? screenPos.set(0, 0, 0) : mouse, camera);
        const visible = items.filter((item) => item.mesh.visible);
        const hit = raycaster.intersectObjects(visible.map((item) => item.mesh), false)[0];
        if (hit) {
          const item = visible.find((it) => it.mesh === hit.object);
          if (Math.hypot(item.mesh.position.x - p.x, item.mesh.position.z - p.z) < POINT_REACH) target = item;
        }
      }
    }
    if (inside && walking && !target) {
      const fx = Math.sin(person.rotation.y);
      const fz = Math.cos(person.rotation.y);
      let best = REACH;
      for (const item of items) {
        if (!item.mesh.visible) continue;
        const dx = item.mesh.position.x - p.x;
        const dz = item.mesh.position.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < best && (dx * fx + dz * fz) / (d || 1) > 0.35) {
          best = d;
          target = item;
        }
      }
    }
    if (target) target.mesh.material.emissive.setHex(0x3a3a20);
    if (inside && walking) {
      const c = smarket.register.customer;
      atRegister = Math.hypot(p.x - c.x, p.z - c.z) < PAY_DISTANCE;
    }

    // The clerk turns their head toward you when you're close
    const head = clerk.userData.head;
    const toYou = Math.atan2(p.x - kx, p.z - kz) - yaw;
    const look = Math.hypot(p.x - kx, p.z - kz) < 6 ? THREE.MathUtils.clamp(wrap(toYou), -1, 1) : 0;
    head.rotation.y += (look - head.rotation.y) * Math.min(1, dt * 4);
    clerk.userData.animate(dt, 0);

    messageTime = Math.max(0, messageTime - dt);
    let prompt = '';
    if (atRegister && basket.length) prompt = `F – maksa ${euro(total())} kassalla`;
    else if (target) prompt = `F – ota ${target.product.name} (${euro(target.product.price)})`;
    else if (atRegister) prompt = 'Kassa – ota ensin tuotteita hyllystä';
    ui.render({ prompt, message: messageTime > 0 ? message : '', wallet: wallet.money, basket, bag, inside });

    // The cursor on the product you're pointing at
    if (target) {
      target.mesh.geometry.computeBoundingBox();
      const box = target.mesh.geometry.boundingBox;
      screenPos.set(0, (box.min.y + box.max.y) / 2, 0).add(target.mesh.position).project(camera);
      const onScreen = screenPos.z < 1 && Math.abs(screenPos.x) < 1 && Math.abs(screenPos.y) < 1;
      ui.cursor(onScreen ? { x: (screenPos.x + 1) / 2 * innerWidth, y: (1 - screenPos.y) / 2 * innerHeight } : null,
        `${target.product.name} · ${euro(target.product.price)}`);
    } else {
      ui.cursor(null);
    }
    ui.crosshair(inside && walking && !!document.pointerLockElement);
  }

  function total() {
    return basket.reduce((sum, item) => sum + item.product.price, 0);
  }

  function putBack(item) {
    item.mesh.position.copy(item.home);
    item.mesh.visible = true;
  }

  // F: take the product in front of you, or pay at the checkout. Returns true if used.
  function interact() {
    if (atRegister && basket.length) {
      const sum = Math.round(total() * 100) / 100;
      if (sum > wallet.money + 1e-9) {
        say(`Kassa: Se tekee ${euro(sum)}, mutta sinulla on vain ${euro(wallet.money)}. Jätä jotain pois.`);
        return true;
      }
      wallet.money = Math.round((wallet.money - sum) * 100) / 100;
      bag.push(...basket.map((item) => item.product.id));
      basket.length = 0; // the bought items stay off the shelf until it's restocked
      say(`Kassa: ${euro(sum)}, kiitos! Hyvää päivänjatkoa!`);
      ui.beep();
      return true;
    }
    if (target) {
      target.mesh.visible = false;
      basket.push(target);
      say(`${target.product.name} koriin`);
      target = null;
      return true;
    }
    return false;
  }

  return { update, interact, colliders: [clerkCollider], wallet, bag };
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// ---- Product models -------------------------------------------------------------------
// Each kind gets one geometry (origin at the bottom middle, label facing +z) and a material
// with a printed label. Returns { geometry, material, width }.
function buildLook(product) {
  const [main, accent] = product.colors;
  const labelTex = (w, h, draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    draw(ctx, w, h);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  };
  const printed = (w, h) => labelTex(w, h, (ctx) => {
    ctx.fillStyle = main;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = accent;
    ctx.fillRect(0, h * 0.62, w, h * 0.12);
    if (product.label) {
      ctx.fillStyle = accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${Math.round(h * 0.2)}px "Arial Black", Impact, sans-serif`;
      ctx.fillText(product.label, w / 2, h * 0.38, w * 0.9);
    }
  });
  const mat = (opts) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...opts });

  switch (product.shape) {
    case 'carton': { // milk/juice carton with a gable top
      const shape = new THREE.Shape();
      shape.moveTo(-0.035, 0);
      shape.lineTo(0.035, 0);
      shape.lineTo(0.035, 0.2);
      shape.lineTo(0, 0.235);
      shape.lineTo(-0.035, 0.2);
      shape.closePath();
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }).translate(0, 0, -0.035);
      planarUv(g, 0.07, 0.235);
      return { geometry: g, material: mat({ map: printed(128, 256) }), width: 0.075 };
    }
    case 'can': {
      const g = new THREE.CylinderGeometry(0.033, 0.033, 0.16, 20).translate(0, 0.08, 0);
      return { geometry: g, material: mat({ map: printed(256, 128), metalness: 0.6, roughness: 0.35 }), width: 0.07 };
    }
    case 'bottle': {
      const g = new THREE.LatheGeometry([[0, 0], [0.045, 0], [0.047, 0.02], [0.047, 0.2], [0.03, 0.25], [0.014, 0.28], [0.014, 0.31], [0, 0.31]]
        .map(([r, y]) => new THREE.Vector2(r, y)), 20);
      return { geometry: g, material: mat({ map: printed(256, 128), roughness: 0.15, transparent: true, opacity: 0.92 }), width: 0.1 };
    }
    case 'jug': {
      const g = new THREE.BoxGeometry(0.1, 0.22, 0.06, 1, 1, 1).translate(0, 0.11, 0);
      return { geometry: g, material: mat({ map: printed(128, 256), roughness: 0.4 }), width: 0.11 };
    }
    case 'bag': { // coffee: a squarish pack
      const g = new THREE.BoxGeometry(0.1, 0.16, 0.06).translate(0, 0.08, 0);
      return { geometry: g, material: mat({ map: printed(128, 200) }), width: 0.11 };
    }
    case 'chips': { // a puffy bag, wider in the middle
      const g = new THREE.BoxGeometry(0.16, 0.22, 0.07, 6, 6, 1);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 0.11;
        const x = pos.getX(i) / 0.08;
        pos.setZ(i, pos.getZ(i) * (1 - 0.7 * y * y) * (1 - 0.3 * x * x));
      }
      g.computeVertexNormals();
      g.translate(0, 0.11, 0);
      return { geometry: g, material: mat({ map: printed(160, 220), roughness: 0.3, metalness: 0.2 }), width: 0.17 };
    }
    case 'loaf': { // round flat rye bread
      const g = new THREE.CylinderGeometry(0.1, 0.1, 0.045, 24).translate(0, 0.0225, 0);
      const map = labelTex(128, 128, (ctx) => {
        ctx.fillStyle = main;
        ctx.fillRect(0, 0, 128, 128);
        for (let i = 0; i < 300; i++) {
          ctx.fillStyle = Math.random() < 0.5 ? accent : '#3e2716';
          ctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
        }
      });
      return { geometry: g, material: mat({ map, roughness: 0.95 }), width: 0.2 };
    }
    case 'sausage': { // a ring sausage standing on its edge
      const g = new THREE.TorusGeometry(0.075, 0.022, 10, 24, Math.PI * 1.85).rotateZ(Math.PI / 2 + 0.25).translate(0, 0.1, 0);
      return { geometry: g, material: mat({ color: main, roughness: 0.45 }), width: 0.2 };
    }
    case 'banana': { // a bunch of curved bananas
      const parts = [];
      for (let i = 0; i < 4; i++) {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(-0.08, 0.02, 0), new THREE.Vector3(0, 0.08, 0.03), new THREE.Vector3(0.08, 0.03 + i * 0.012, 0));
        const tube = new THREE.TubeGeometry(curve, 10, 0.025, 7, false);
        tube.translate(0, i * 0.012, (i - 1.5) * 0.03);
        parts.push(tube);
      }
      const g = mergeAll(parts);
      return { geometry: g, material: mat({ color: main, roughness: 0.55 }), width: 0.2 };
    }
    default:
      return { geometry: new THREE.BoxGeometry(0.1, 0.1, 0.1), material: mat({ color: main }), width: 0.1 };
  }
}

// UVs for an extruded front: map x/y across the label
function planarUv(geometry, w, h) {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h);
}

function mergeAll(geometries) {
  const merged = new THREE.BufferGeometry();
  const arrays = { position: [], normal: [] };
  for (const g of geometries) {
    const ng = g.index ? g.toNonIndexed() : g;
    arrays.position.push(...ng.attributes.position.array);
    arrays.normal.push(...ng.attributes.normal.array);
  }
  merged.setAttribute('position', new THREE.Float32BufferAttribute(arrays.position, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normal, 3));
  return merged;
}

// ---- Screen: prompt, receipt panel, messages, beeps --------------------------------------
function createShopUi() {
  const panel = document.createElement('div');
  Object.assign(panel.style, {
    position: 'fixed', top: '52px', right: '12px', width: '230px', padding: '10px 12px', borderRadius: '8px',
    background: 'rgba(255,255,255,0.92)', color: '#1a1a1a', font: '13px system-ui, sans-serif',
    boxShadow: '0 4px 16px rgba(0,0,0,0.25)', pointerEvents: 'none', display: 'none',
  });
  const prompt = document.createElement('div');
  Object.assign(prompt.style, {
    position: 'fixed', bottom: '86px', left: '50%', transform: 'translateX(-50%)', padding: '7px 14px',
    borderRadius: '6px', background: 'rgba(5,67,115,0.92)', color: '#fff', font: '15px system-ui, sans-serif',
    pointerEvents: 'none', display: 'none', whiteSpace: 'nowrap',
  });
  const note = document.createElement('div');
  Object.assign(note.style, {
    position: 'fixed', top: '64px', left: '50%', transform: 'translateX(-50%)', padding: '8px 16px',
    borderRadius: '6px', background: 'rgba(0,0,0,0.7)', color: '#fff', font: '15px system-ui, sans-serif',
    pointerEvents: 'none', display: 'none', maxWidth: '80vw', textAlign: 'center',
  });
  // Ring cursor on the pointed product, with its name; a dot in the middle in first person
  const ring = document.createElement('div');
  Object.assign(ring.style, {
    position: 'fixed', width: '18px', height: '18px', marginLeft: '-11px', marginTop: '-11px', borderRadius: '50%',
    border: '2px solid #fff', boxShadow: '0 0 0 1.5px rgba(5,67,115,0.9), inset 0 0 0 1.5px rgba(5,67,115,0.9)',
    pointerEvents: 'none', display: 'none',
  });
  const tag = document.createElement('div');
  Object.assign(tag.style, {
    position: 'fixed', transform: 'translate(-50%, 14px)', padding: '2px 7px', borderRadius: '4px',
    background: 'rgba(5,67,115,0.9)', color: '#fff', font: '12px system-ui, sans-serif', whiteSpace: 'nowrap',
    pointerEvents: 'none', display: 'none',
  });
  const dot = document.createElement('div');
  Object.assign(dot.style, {
    position: 'fixed', left: '50%', top: '50%', width: '6px', height: '6px', margin: '-3px 0 0 -3px', borderRadius: '50%',
    background: '#fff', boxShadow: '0 0 0 1.5px rgba(0,0,0,0.6)', pointerEvents: 'none', display: 'none',
  });
  document.body.append(panel, prompt, note, ring, tag, dot);

  let audio = null;
  const tone = (freq, start, len, type = 'square', gain = 0.08) => {
    audio ??= new AudioContext();
    const t = audio.currentTime + start;
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + len);
  };

  let last = '';
  return {
    render({ prompt: p, message, wallet, basket, bag, inside }) {
      prompt.textContent = p;
      prompt.style.display = p ? 'block' : 'none';
      note.textContent = message;
      note.style.display = message ? 'block' : 'none';

      const show = inside || basket.length || bag.length;
      const counts = (ids) => {
        const c = new Map();
        for (const id of ids) c.set(id, (c.get(id) ?? 0) + 1);
        return [...c].map(([id, n]) => `${n > 1 ? `${n} × ` : ''}${PRODUCTS.find((x) => x.id === id).name}`);
      };
      const basketTotal = basket.reduce((s, i) => s + i.product.price, 0);
      const html = !show ? '' : `
        <div style="display:flex;align-items:center;gap:6px;font-weight:700;color:#054373">
          <span style="background:#054373;color:#fff;border-radius:50%;width:18px;height:18px;display:inline-flex;align-items:center;justify-content:center;font-size:12px">S</span>
          S-market</div>
        <div style="margin-top:6px">Lompakko: <b>${euro(wallet)}</b></div>
        ${basket.length ? `<div style="margin-top:6px;font-weight:600">Kori (${euro(basketTotal)})</div>
          <div style="font-size:12px;opacity:.85">${counts(basket.map((i) => i.product.id)).join('<br>')}</div>` : ''}
        ${bag.length ? `<div style="margin-top:6px;font-weight:600">Ostoskassi</div>
          <div style="font-size:12px;opacity:.85">${counts(bag).join('<br>')}</div>` : ''}
        ${inside && !basket.length && !bag.length ? '<div style="font-size:12px;opacity:.7;margin-top:4px">Ota tuotteita hyllystä (F) ja maksa kassalla.</div>' : ''}`;
      if (html !== last) {
        panel.innerHTML = html;
        last = html;
      }
      panel.style.display = show ? 'block' : 'none';
    },
    cursor(at, text = '') {
      ring.style.display = tag.style.display = at ? 'block' : 'none';
      if (!at) return;
      ring.style.left = tag.style.left = `${at.x}px`;
      ring.style.top = tag.style.top = `${at.y}px`;
      if (tag.textContent !== text) tag.textContent = text;
    },
    crosshair(on) {
      dot.style.display = on ? 'block' : 'none';
    },
    beep() {
      tone(1568, 0, 0.12, 'sine', 0.12);
    },
    alarm() {
      for (let i = 0; i < 6; i++) tone(i % 2 ? 1100 : 1500, i * 0.18, 0.16, 'square', 0.06);
    },
  };
}
