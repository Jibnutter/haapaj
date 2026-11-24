import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPerson } from './person.js';
import { wallet } from './money.js';

// Shopping in the S-market. Single products stand on the shelf ledges; walk up to one
// and press F to put it in your basket. Take the basket to the checkout, where the clerk
// stands, and press F to pay. Paid things go in your backpack (backpack.js, Q), and you can only buy what fits in it. Walk out with unpaid
// things and the alarm goes off and they go back on the shelves.
//
// Pointing: a small ring cursor sits on the product F would take, with its name and price.
// Hover the mouse over a product within reach to pick it (in first person, the dot in the
// middle of the screen does the same); otherwise it's the nearest one you're facing.
//
// smarket: from createSMarket (shelves, register, isInside). camera: for the cursor.

const REACH = 1.15; // m from the person to a product they can take (by facing it)
const POINT_REACH = 1.8; // m, how far away a product can be picked with the mouse
const PAY_DISTANCE = 1.4; // m from the customer's spot at the checkout

// Product kinds: name, price, look. shape picks the 3D model, colors its label.
const PRODUCTS = [
  { id: 'milk', name: 'Milk 1 l', price: 1.19, shape: 'carton', colors: ['#2a6fc9', '#ffffff'], label: 'MAITO' },
  { id: 'juice', name: 'Orange juice 1 l', price: 2.29, shape: 'carton', colors: ['#f28c1b', '#fff4d6'], label: 'MEHU' },
  { id: 'rye', name: 'Rye bread', price: 2.49, shape: 'loaf', colors: ['#5b3a22', '#d9b88c'], label: 'RUIS' },
  { id: 'coffee', name: 'Coffee 500 g', price: 5.49, shape: 'bag', colors: ['#b3171d', '#f3d27a'], label: 'KAHVI' },
  { id: 'chips', name: 'Crisps', price: 2.39, shape: 'chips', colors: ['#f0c419', '#c8281e'], label: 'SIPSIT' },
  { id: 'candy', name: 'Pick & mix sweets', price: 2.99, shape: 'chips', colors: ['#e6407a', '#ffffff'], label: 'KARKKI' },
  { id: 'energy', name: 'Energy drink', price: 1.89, shape: 'can', colors: ['#1d1f24', '#7cf03c'], label: 'ENERGY',
    wrap: '/textures/kong-strong.jpg' }, // a printed design all the way around the can
  { id: 'soda', name: 'Soda 1.5 l', price: 2.19, shape: 'bottle', colors: ['#c62a20', '#ffffff'], label: 'LIMSA' },
  { id: 'sausage', name: 'Ring sausage', price: 3.29, shape: 'sausage', colors: ['#8d3b2c', '#e9c9a0'], label: '' },
  { id: 'banana', name: 'Bananas', price: 1.59, shape: 'banana', colors: ['#f2d23c', '#6b5a22'], label: '' },
  { id: 'oil', name: '2-stroke oil 1 l', price: 9.9, shape: 'jug', colors: ['#2b8a3e', '#f2f2f2'], label: '2T' },
  // Tobacco: in the cabinet by the checkout (the clerk asks for ID)
  { id: 'cigs', name: 'Cigarettes, 20 pack', price: 9.2, shape: 'pack', colors: ['#c8102e', '#ffffff'], label: 'NORTH',
    logo: '/textures/marlboro.svg', photo: '/textures/anton.jpg' }, // a printed brand logo and warning photo
  { id: 'cigs-blue', name: 'Cigarettes Blue, 20 pack', price: 9.2, shape: 'pack', colors: ['#1d4e9a', '#ffffff'], label: 'NORTH',
    logo: '/textures/marlboro.svg', photo: '/textures/low-cortisol.jpg' },
  { id: 'snus', name: 'Snus, original', price: 6.5, shape: 'snus', colors: ['#2a2a2a', '#d9b44a'], label: 'GENERAL' },
  { id: 'snus-mint', name: 'Snus, mint white', price: 6.9, shape: 'snus', colors: ['#e8f4f2', '#1f8a7a'], label: 'ICE' },
  { id: 'beer', name: 'Beer 0.33 l', price: 2.49, shape: 'model', model: '/models/beer-bottle.glb', height: 0.24, width: 0.08, colors: ['#5a2a08', '#d9b23a'] },
  // Medicine: sold at the drugstore (drugstore.js), not on the S-market's shelves
  { id: 'burana', name: 'Burana 400 mg', price: 6.9, shape: 'pills', colors: ['#ffffff', '#d6262e'], label: 'BURANA' },
  { id: 'panadol', name: 'Panadol 500 mg', price: 5.5, shape: 'pills', colors: ['#1d4e9a', '#ffffff'], label: 'PANADOL' },
  { id: 'vitamins', name: 'Vitamin C', price: 4.9, shape: 'pills', colors: ['#f28c1b', '#ffffff'], label: 'C-VIT' },
  { id: 'firstaid', name: 'First aid kit', price: 19.9, shape: 'kit', colors: ['#2b8a3e', '#ffffff'], label: '' },
  // Brewed at home (apartment.js), not sold
  { id: 'coffee-cup', name: 'Cup of coffee', price: 0, shape: 'mug', colors: ['#f2efe8', '#3a2414'], label: '' },
];
const byId = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));

// Which products go on which ledge: [bottom, middle, top] for each shelf side
const LAYOUT = [
  ['soda', 'energy', 'candy'],
  ['milk', 'juice', 'coffee'],
  ['oil', 'sausage', 'rye'],
  ['banana', 'chips', 'candy'],
  ['beer', 'juice', 'chips'],
  ['milk', 'coffee', 'rye'],
  ['oil', 'beer', 'sausage'],
  ['banana', 'chips', 'coffee'],
];

export const euro = (v) => `€${v.toFixed(2)}`;

// A product's 3D model by id (shared geometry, own material), for anywhere it's shown
const lookCache = {};
export function productMesh(id) {
  const product = byId[id];
  if (!product) return null;
  if (product.shape === 'model') return modelProduct(product);
  const look = (lookCache[id] ??= buildLook(product));
  const mesh = new THREE.Mesh(look.geometry, look.material.clone());
  mesh.castShadow = true;
  mesh.userData.width = look.width;
  return mesh;
}
// Products made from a 3D model file (the beer bottle, CREDITS.md): a group that gets its
// parts once the file has loaded (now, if it already has). Each copy has its own
// materials, and `material.emissive.setHex()` lights up all of them (the cursor's highlight)
// like on a single-mesh product. userData.loaded tells whether the parts are in yet.
const models = {}; // url → { template, waiting: [fill functions of groups made before it loaded] }
function modelProduct(product) {
  const group = new THREE.Group();
  group.userData.width = product.width;
  group.userData.loaded = false;
  group.material = { emissive: { setHex: (v) => group.traverse((o) => { if (o.isMesh) o.material.emissive?.setHex(v); }) } };
  const fill = (template) => {
    const copy = template.clone(true);
    copy.traverse((o) => {
      if (o.isMesh) {
        o.material = o.material.clone();
        o.castShadow = true;
      }
    });
    group.add(copy);
    group.userData.loaded = true;
  };
  let m = models[product.model];
  if (!m) {
    m = models[product.model] = { template: null, waiting: [] };
    new GLTFLoader().load(product.model, (gltf) => {
      // Stand it up on its bottom at the origin, product.height tall
      const t = gltf.scene;
      t.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(t);
      const size = box.getSize(new THREE.Vector3());
      const wrap = new THREE.Group();
      t.scale.multiplyScalar(product.height / size.y);
      t.updateMatrixWorld(true);
      box.setFromObject(t);
      const c = box.getCenter(new THREE.Vector3());
      t.position.x -= c.x;
      t.position.z -= c.z;
      t.position.y -= box.min.y;
      wrap.add(t);
      m.template = wrap;
      for (const fillOne of m.waiting) fillOne(wrap);
      m.waiting = [];
    }, undefined, (err) => console.error('Could not load', product.model, err));
  }
  if (m.template) fill(m.template);
  else m.waiting.push(fill);
  return group;
}

export const productName = (id) => byId[id]?.name ?? id;
export const productInfo = (id) => byId[id] ?? null; // { id, name, price, … }

// backpack: where paid things go (backpack.js); the basket only takes what will fit in it
export function createShop(scene, smarket, camera, backpack) {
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
        items.push({ mesh, product, home: mesh.position.clone(), homeRot: mesh.rotation.clone(), onShelf: true });
      }
    });
  });

  // The tobacco cabinet by the checkout: a kind per ledge, packs facing the shop (-x)
  const tob = smarket.tobacco;
  [['snus', 'snus-mint'], ['cigs'], ['cigs-blue']].forEach((kinds, level) => {
    let k = 0;
    const y = tob.levels[level];
    for (let z = tob.z0; z <= tob.z1 + 1e-6;) {
      const product = byId[kinds[k++ % kinds.length]];
      const mesh = productMesh(product.id);
      mesh.position.set(tob.x, y, z);
      mesh.rotation.y = -Math.PI / 2;
      scene.add(mesh);
      items.push({ mesh, product, home: mesh.position.clone(), homeRot: mesh.rotation.clone(), onShelf: true });
      z += mesh.userData.width + 0.035;
    }
  });

  // The clerk behind the checkout, in a navy work shirt
  const clerk = createPerson({ shirt: 0x054373, pants: 0x22252b, skin: 0xe8b98f, hair: 0x9a6a3a });
  const { x: kx, z: kz, yaw } = smarket.register.clerk;
  clerk.position.set(kx, 0, kz);
  clerk.rotation.y = yaw;
  scene.add(clerk);
  const clerkCollider = { x: kx, z: kz, hw: 0.3, hd: 0.3, rot: 0 };

  const basket = []; // items in the basket, not paid: { mesh, product, home, homeRot }
  let target = null; // the product you'd take with F
  let atRegister = false;
  let atBaskets = false;
  let wasInside = false;
  let message = '';
  let messageTime = 0;
  const ui = createShopUi();

  function say(text) {
    message = text;
    messageTime = 3.5;
  }

  // ---- Baskets: a stack by the door; you carry one in your right hand ----
  const stackSpot = smarket.baskets;
  const stack = [];
  for (let i = 0; i < 6; i++) {
    const b = createBasketMesh();
    b.position.set(stackSpot.x, 0.05 + i * 0.045, stackSpot.z);
    b.rotation.y = 0.04 * (i % 2 ? 1 : -1);
    b.userData.handle.visible = false; // handles folded down in the stack
    scene.add(b);
    stack.push(b);
  }
  stack.at(-1).visible = false; // the one you can take is shown in your hand instead
  const held = createBasketMesh();
  held.visible = false;
  scene.add(held);
  let holding = false;
  const handPos = new THREE.Vector3();
  // Slots for products in the basket (basket frame): 3 across x 2 along, then a second layer
  const slot = (i) => new THREE.Vector3(((i % 2) - 0.5) * 0.12, 0.03 + Math.floor(i / 6) * 0.07, (Math.floor(i / 2) % 3 - 1) * 0.12);
  const IN_BASKET = 0.5; // products are shown this size in the basket

  function takeBasket(person) {
    holding = true;
    person.userData.carry = true;
    held.visible = true;
    stack.at(-1).visible = false;
  }
  function returnBasket(person) {
    holding = false;
    person.userData.carry = false;
    held.visible = false;
  }

  // ---- Moving products: flying into the basket, onto the belt, along the belt ----
  const flights = []; // { item, from, to(): Vector3, t, time, then() }
  function fly(item, to, time, then) {
    const from = new THREE.Vector3();
    item.mesh.getWorldPosition(from);
    scene.attach(item.mesh);
    flights.push({ item, from, to, t: 0, time, then, scale0: item.mesh.scale.x });
  }
  function updateFlights(dt) {
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i];
      f.t = Math.min(1, f.t + dt / f.time);
      const e = f.t * f.t * (3 - 2 * f.t);
      const to = f.to();
      f.item.mesh.position.lerpVectors(f.from, to, e);
      f.item.mesh.position.y += Math.sin(f.t * Math.PI) * 0.25; // a little arc
      if (f.scaleTo) f.item.mesh.scale.setScalar(THREE.MathUtils.lerp(f.scale0, f.scaleTo, e));
      if (f.t >= 1) {
        flights.splice(i, 1);
        f.then?.();
      }
    }
  }

  function putInBasket(item) {
    item.onShelf = false;
    basket.push(item);
    const index = basket.length - 1;
    const f = { to: () => held.localToWorld(slot(index).clone()) };
    fly(item, f.to, 0.45, () => {
      held.attach(item.mesh);
      item.mesh.position.copy(slot(index));
      item.mesh.rotation.set(0, 0, 0);
      item.mesh.scale.setScalar(IN_BASKET);
    });
    flights.at(-1).scaleTo = IN_BASKET;
  }

  // ---- Checkout: one by one onto the belt, along it to the scanner, beep, into the backpack ----
  const belt = smarket.register.belt;
  const bagging = smarket.register.bagging;
  const BELT_SPEED = 0.55; // m/s
  const GAP = 0.2; // m between things on the belt
  let checkout = null; // { queue, onBelt: [{ item, z, scanned }], wait, sum }

  function startCheckout() {
    const sum = Math.round(total() * 100) / 100;
    if (sum > wallet.money + 1e-9) {
      say(`Clerk: That's ${euro(sum)}, but you only have ${euro(wallet.money)}. Put something back.`);
      return;
    }
    checkout = { queue: [...basket], onBelt: [], wait: 0, sum, landing: 0 };
    const tobacco = basket.some((it) => it.product.shape === 'pack' || it.product.shape === 'snus' || it.product.id === 'beer');
    say(tobacco ? 'Clerk: Can I see some ID? …Mm. Okay, fine. On the belt.' : 'Clerk: Hi! Let\'s put your things on the belt.');
  }

  function updateCheckout(dt) {
    if (!checkout) return;
    const c = checkout;
    // Next product from the basket onto the start of the belt, when there's room
    c.wait -= dt;
    const last = c.onBelt.at(-1);
    if (c.queue.length && c.wait <= 0 && c.landing === 0 && (!last || last.z > belt.z0 + GAP)) {
      const item = c.queue.shift();
      basket.splice(basket.indexOf(item), 1);
      c.landing++;
      const spot = new THREE.Vector3(belt.x, belt.y, belt.z0);
      fly(item, () => spot, 0.4, () => {
        item.mesh.rotation.set(0, -Math.PI / 2, 0); // label toward the customer
        c.onBelt.push({ item, z: belt.z0, scanned: false });
        c.landing--;
      });
      flights.at(-1).scaleTo = 1;
      c.wait = 0.35;
    }
    // Along the belt, keeping a gap behind the one in front; beep over the scanner
    let moving = false;
    let ahead = Infinity;
    for (let i = 0; i < c.onBelt.length; i++) {
      const b = c.onBelt[i];
      const limit = b.scanned ? bagging.z : Math.min(belt.z1, ahead - GAP);
      const next = Math.min(limit, b.z + BELT_SPEED * dt);
      if (next > b.z + 1e-4) moving = true;
      b.z = next;
      b.item.mesh.position.set(belt.x, b.scanned ? bagging.y : belt.y, b.z);
      if (!b.scanned && b.z >= belt.z1 - 1e-3) {
        b.scanned = true; // the clerk slides it over the scanner
        ui.beep();
      }
      if (b.scanned && b.z >= bagging.z - 1e-3) {
        // Into your backpack
        b.item.mesh.visible = false;
        b.item.mesh.scale.setScalar(1);
        if (!backpack.add(b.item.product.id)) say(`No room in your backpack for the ${b.item.product.name}!`);
        c.onBelt.splice(i--, 1);
        continue;
      }
      ahead = b.scanned ? Infinity : b.z;
    }
    if (moving) belt.texture.offset.y -= (BELT_SPEED * dt) / 1.6 * belt.texture.repeat.y;
    // All done: pay
    if (!c.queue.length && !c.onBelt.length && !c.landing) {
      wallet.add(-c.sum);
      say(`Clerk: ${euro(c.sum)}, thanks! Have a nice day!`);
      ui.paid();
      checkout = null;
    }
  }

  // person: the player's Object3D; walking: on foot (you can't shop from the bike)
  function update(dt, person, walking) {
    const p = person.position;
    const inside = smarket.isInside(p);

    // Walking out with things you haven't paid for
    if (wasInside && !inside && basket.length && !checkout) {
      for (const item of basket.splice(0)) putBack(item);
      say('BEEP BEEP! Alarm – the unpaid items went back on the shelves.');
      ui.alarm();
    }
    // The basket goes back on the stack when you leave or get on the bike
    if (holding && (!inside || !walking) && !checkout) {
      for (const item of basket.splice(0)) putBack(item);
      returnBasket(person);
    }
    // Shelves are restocked while you're away
    if (!inside && wasInside && !checkout) for (const item of items) if (!item.onShelf && !basket.includes(item)) putBack(item);
    wasInside = inside;
    stack.at(-1).visible = !holding;

    // The basket hangs from your right hand, upright
    if (holding) {
      person.userData.rightHand.localToWorld(handPos.set(0, -0.06, 0));
      held.position.copy(handPos).y -= held.userData.handleTop;
      held.rotation.set(0, person.rotation.y, 0);
      held.updateMatrixWorld(true);
    }
    updateFlights(dt);
    updateCheckout(dt);

    // The product you're pointing at, within reach
    if (target) target.mesh.material.emissive.setHex(0x000000);
    target = null;
    atRegister = false;
    atBaskets = false;
    if (inside && walking) {
      // Pointed at with the mouse (or the middle of the screen in first person)
      const locked = !!document.pointerLockElement;
      if (locked || mouseSeen) {
        raycaster.setFromCamera(locked ? screenPos.set(0, 0, 0) : mouse, camera);
        const visible = items.filter((item) => item.onShelf);
        const hit = raycaster.intersectObjects(visible.map((item) => item.mesh), true)[0];
        if (hit) {
          // (a product made of several parts, like the beer bottle: the part's product)
          let item = null;
          for (let o = hit.object; o && !item; o = o.parent) item = visible.find((it) => it.mesh === o);
          if (item && Math.hypot(item.mesh.position.x - p.x, item.mesh.position.z - p.z) < POINT_REACH) target = item;
        }
      }
    }
    if (inside && walking && !target) {
      const fx = Math.sin(person.rotation.y);
      const fz = Math.cos(person.rotation.y);
      let best = REACH;
      for (const item of items) {
        if (!item.onShelf) continue;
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
      atBaskets = Math.hypot(p.x - stackSpot.x, p.z - stackSpot.z) < 1.4;
    }

    // The clerk watches the scanner while scanning, otherwise turns their head toward you
    const head = clerk.userData.head;
    const lookAt = checkout ? { x: belt.x, z: belt.z1 } : p;
    const toIt = Math.atan2(lookAt.x - kx, lookAt.z - kz) - yaw;
    const look = checkout || Math.hypot(p.x - kx, p.z - kz) < 6 ? THREE.MathUtils.clamp(wrap(toIt), -1.2, 1.2) : 0;
    head.rotation.y += (look - head.rotation.y) * Math.min(1, dt * 4);
    clerk.userData.animate(dt, 0);

    messageTime = Math.max(0, messageTime - dt);
    let prompt = '';
    if (checkout) prompt = 'The clerk is scanning your items…';
    else if (atRegister && basket.length) prompt = `F – pay ${euro(total())} at the checkout`;
    else if (atBaskets) prompt = holding ? (basket.length ? '' : 'F – put the basket back') : 'F – take a shopping basket';
    else if (target) prompt = holding ? `F – take ${target.product.name} (${euro(target.product.price)})` : 'Take a shopping basket by the door first';
    else if (atRegister) prompt = 'Checkout – take some items from the shelves first';
    ui.render({ prompt, message: messageTime > 0 ? message : '', wallet: wallet.money, basket, bag: backpack.items.map((e) => e.id), inside, room: backpack.free });

    // The cursor on the product you're pointing at
    if (target) {
      // Halfway up the product (a model product, like the beer bottle, has no geometry of its own)
      const geo = target.mesh.geometry;
      if (geo && !geo.boundingBox) geo.computeBoundingBox();
      const midY = geo ? (geo.boundingBox.min.y + geo.boundingBox.max.y) / 2 : (target.product.height ?? 0.2) / 2;
      screenPos.set(0, midY, 0).add(target.mesh.position).project(camera);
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
    scene.attach(item.mesh);
    item.mesh.position.copy(item.home);
    item.mesh.rotation.copy(item.homeRot);
    item.mesh.scale.setScalar(1);
    item.mesh.visible = true;
    item.onShelf = true;
    const f = flights.findIndex((fl) => fl.item === item);
    if (f >= 0) flights.splice(f, 1);
  }

  // F: take or return a basket, take the product you point at, or pay. Returns true if used.
  function interact(person) {
    if (checkout) return true;
    if (atRegister && basket.length) {
      startCheckout();
      return true;
    }
    if (atBaskets && !holding) {
      takeBasket(person);
      say('You took a shopping basket');
      return true;
    }
    if (atBaskets && holding && !basket.length) {
      returnBasket(person);
      return true;
    }
    if (target) {
      if (!holding) {
        say('Take a shopping basket first – they\'re by the door, on the left.');
        return true;
      }
      if (basket.length >= backpack.free) {
        say(backpack.free === 0 ? 'Your backpack is full – you can only carry 5 things.'
          : `Your backpack only fits ${backpack.free} more – that's all you can buy.`);
        return true;
      }
      putInBasket(target);
      say(`${target.product.name} in the basket`);
      target.mesh.material.emissive.setHex(0x000000);
      target = null;
      return true;
    }
    return false;
  }

  return { update, interact, colliders: [clerkCollider], wallet, get target() { return target?.mesh ?? null; } };
}

// A plastic shopping basket: blue walls with a grid of holes, a black rim and a handle
// arching over the top. Origin at the bottom middle; long side along z.
// userData.handleTop: height of the top of the handle (where the hand holds it).
const basketMaterial = (() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1d4fa0';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#0b2550';
  for (let y = 6; y < 58; y += 12) for (let x = 4; x < 60; x += 10) ctx.fillRect(x, y, 6, 7);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
})();
const rimMaterial = new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.5 });
function createBasketMesh() {
  const b = new THREE.Group();
  const L = 0.42;
  const W = 0.3;
  const H = 0.2;
  const add = (geometry, material, x, y, z) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    b.add(m);
    return m;
  };
  add(new THREE.BoxGeometry(W - 0.04, 0.012, L - 0.04), basketMaterial, 0, 0.006, 0); // bottom
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.01, H, L), basketMaterial, s * (W / 2), H / 2, 0).rotation.z = s * -0.08; // long sides, splayed
    add(new THREE.BoxGeometry(W, H, 0.01), basketMaterial, 0, H / 2, s * (L / 2)).rotation.x = s * 0.08; // ends
    add(new THREE.BoxGeometry(0.02, 0.02, L + 0.02), rimMaterial, s * (W / 2 + 0.008), H, 0); // rim
    add(new THREE.BoxGeometry(W + 0.02, 0.02, 0.02), rimMaterial, 0, H, s * (L / 2 + 0.008));
  }
  // Handle: an arch across the top, from one long side to the other
  const handle = add(new THREE.TorusGeometry(W / 2, 0.009, 6, 20, Math.PI), rimMaterial, 0, H, 0);
  handle.rotation.y = 0;
  b.userData.handle = handle;
  b.userData.handleTop = H + W / 2;
  return b;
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
      if (product.wrap) return { geometry: silverCaps(g), material: mat({ map: wrapTexture(product), metalness: 0.45, roughness: 0.35 }), width: 0.07 };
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
    case 'pack': { // a cigarette pack: a white box with a colored top and a warning on the front
      const g = new THREE.BoxGeometry(0.055, 0.088, 0.024).translate(0, 0.044, 0);
      if (product.logo) return { geometry: g, material: mat({ map: printedPack(product), roughness: 0.45 }), width: 0.06 };
      const map = labelTex(128, 200, (ctx) => {
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 128, 200);
        ctx.fillStyle = main;
        ctx.fillRect(0, 0, 128, 70);
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 26px Arial, sans-serif';
        ctx.fillText(product.label, 64, 38, 118);
        ctx.fillStyle = '#111';
        ctx.fillRect(6, 92, 116, 100);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 17px Arial, sans-serif';
        ctx.fillText('TUPAKOINTI', 64, 125, 110);
        ctx.fillText('TAPPAA', 64, 150, 110);
      });
      return { geometry: g, material: mat({ map, roughness: 0.45 }), width: 0.06 };
    }
    case 'snus': { // a round snus tin, lying flat
      const g = new THREE.CylinderGeometry(0.034, 0.034, 0.024, 24).translate(0, 0.012, 0);
      const top = labelTex(128, 128, (ctx) => {
        ctx.fillStyle = main;
        ctx.fillRect(0, 0, 128, 128);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.arc(64, 64, 52, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = accent;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 22px Arial, sans-serif';
        ctx.fillText(product.label, 64, 66, 96);
      });
      return { geometry: g, material: mat({ map: top, roughness: 0.4 }), width: 0.075 };
    }
    case 'pills': { // a small medicine box
      const g = new THREE.BoxGeometry(0.1, 0.06, 0.03).translate(0, 0.03, 0);
      const map = labelTex(200, 120, (ctx) => {
        ctx.fillStyle = main;
        ctx.fillRect(0, 0, 200, 120);
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 200, 30);
        ctx.fillRect(0, 104, 200, 16);
        ctx.fillStyle = main === '#ffffff' ? accent : '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 34px Arial, sans-serif';
        ctx.fillText(product.label, 100, 66, 186);
      });
      return { geometry: g, material: mat({ map, roughness: 0.5 }), width: 0.11 };
    }
    case 'kit': { // a green first aid box with a white cross
      const g = new THREE.BoxGeometry(0.2, 0.14, 0.07).translate(0, 0.07, 0);
      const map = labelTex(128, 96, (ctx) => {
        ctx.fillStyle = main;
        ctx.fillRect(0, 0, 128, 96);
        ctx.fillStyle = accent;
        ctx.fillRect(52, 20, 24, 56);
        ctx.fillRect(36, 36, 56, 24);
      });
      return { geometry: g, material: mat({ map, roughness: 0.5 }), width: 0.21 };
    }
    case 'mug': { // a white mug of black coffee
      const body = new THREE.LatheGeometry([[0, 0], [0.04, 0], [0.042, 0.005], [0.045, 0.095], [0.04, 0.095], [0.037, 0.08], [0, 0.08]]
        .map(([r, y]) => new THREE.Vector2(r, y)), 22);
      const handle = new THREE.TorusGeometry(0.026, 0.007, 8, 14, Math.PI).rotateZ(-Math.PI / 2).translate(0.045, 0.05, 0);
      return { geometry: mergeAll([body, handle]), material: mat({ color: main, roughness: 0.25 }), width: 0.1 };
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

// A can's printed design: the picture twice around (so it isn't stretched much), and a silver
// strip along the top for the rim. Loads in the background, redrawn when it arrives.
function wrapTexture(product) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 816;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const rim = () => {
    const g = ctx.createLinearGradient(0, 0, 0, 16);
    g.addColorStop(0, '#d8dadc');
    g.addColorStop(1, '#8c9094');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1024, 16);
  };
  ctx.fillStyle = product.colors[0];
  ctx.fillRect(0, 0, 1024, 816);
  rim();
  const img = new Image();
  img.onload = () => {
    ctx.drawImage(img, 0, 16, 512, 800);
    ctx.drawImage(img, 512, 16, 512, 800);
    rim();
    tex.needsUpdate = true;
  };
  img.src = product.wrap;
  return tex;
}
// The can's top and bottom show the silver strip of its texture
function silverCaps(geometry) {
  const uv = geometry.attributes.uv;
  const index = geometry.index;
  for (const group of geometry.groups.slice(1)) { // [side, top, bottom]
    for (let i = group.start; i < group.start + group.count; i++) uv.setXY(index.getX(i), 0.5, 0.995);
  }
  return geometry;
}

// A pack with pictures: the brand logo across the top, and the health warning below it, a
// photo with TUPAKOINTI TAPPAA ("smoking kills") under it, like on Finnish packs. The
// pictures load in the background; the texture is redrawn when each one arrives.
function printedPack(product) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 400;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const pics = {};
  const draw = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 400);
    if (pics.logo) ctx.drawImage(pics.logo, 0, 0, 256, 154);
    else {
      ctx.fillStyle = product.colors[0];
      ctx.fillRect(0, 0, 256, 150);
    }
    ctx.fillStyle = '#111';
    ctx.fillRect(6, 172, 244, 222);
    if (pics.photo) { // fitted whole into the box (on white if it's a different shape)
      const p = pics.photo;
      const k = Math.min(236 / p.width, 171 / p.height);
      const w = p.width * k;
      const h = p.height * k;
      if (w < 235 || h < 170) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(10, 176, 236, 171);
      }
      ctx.drawImage(p, 10 + (236 - w) / 2, 176 + (171 - h) / 2, w, h);
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText('TUPAKOINTI TAPPAA', 128, 372, 236);
    tex.needsUpdate = true;
  };
  draw();
  for (const key of ['logo', 'photo']) {
    const img = new Image();
    img.onload = () => {
      pics[key] = img;
      draw();
    };
    img.src = product[key];
  }
  return tex;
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
    render({ prompt: p, message, wallet, basket, bag, inside, room }) {
      prompt.textContent = p;
      prompt.style.display = p ? 'block' : 'none';
      note.textContent = message;
      note.style.display = message ? 'block' : 'none';

      const show = inside || basket.length;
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
        <div style="margin-top:6px">Wallet: <b>${euro(wallet)}</b></div>
        ${basket.length ? `<div style="margin-top:6px;font-weight:600">Basket (${euro(basketTotal)}) · ${basket.length}/${room}</div>
          <div style="font-size:12px;opacity:.85">${counts(basket.map((i) => i.product.id)).join('<br>')}</div>` : ''}
        ${bag.length ? `<div style="margin-top:6px;font-weight:600">Backpack (${bag.length}/5) · Q</div>
          <div style="font-size:12px;opacity:.85">${counts(bag).join('<br>')}</div>` : ''}
        ${inside && !basket.length && !bag.length ? '<div style="font-size:12px;opacity:.7;margin-top:4px">Take items from the shelves (F) and pay at the checkout.</div>' : ''}`;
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
    beep() { // the scanner
      tone(2730, 0, 0.11, 'square', 0.05);
    },
    paid() {
      tone(1046, 0, 0.12, 'sine', 0.1);
      tone(1568, 0.14, 0.2, 'sine', 0.1);
    },
    alarm() {
      for (let i = 0; i < 6; i++) tone(i % 2 ? 1100 : 1500, i * 0.18, 0.16, 'square', 0.06);
    },
  };
}
