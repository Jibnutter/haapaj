import * as THREE from 'three';
import { productMesh, productName } from './shop.js';

// Your backpack: 5 slots for things you've bought, plus a slot for what you hold in your
// hand. Q opens it (Esc or Q closes): a leather window where you drag things between the
// slots, into your hand (to eat, drink or smoke it anywhere) and back.
//
// Entries are { id, left? } (left: cigarettes left in a pack). The backpack is saved between
// visits (localStorage). What you hold comes from the apartment (apartment.js): set
// backpack.hand = { get() → entry|null, hold(entry) → bool, release() → entry|null }.
//
// The S-market puts what you pay for in here (and won't sell you more than fits); at home
// the fridge takes the food (tobacco stays in the backpack).

export const SLOTS = 5;
const KEY = 'haapajarvi.backpack';
const STAYS_IN_BAG = (id) => /^(cigs|snus)/.test(id); // not for the fridge

export function createBackpack() {
  const slots = load();
  let open = false;
  const ui = createUi();
  const api = {
    slots,
    hand: null,
    get items() { return slots.filter(Boolean); },
    get count() { return slots.filter(Boolean).length; },
    get free() { return SLOTS - api.count; },
    get isOpen() { return open; },
    // Into the first free slot; false if full
    add(entry) {
      const i = slots.indexOf(null);
      if (i < 0) return false;
      slots[i] = typeof entry === 'string' ? { id: entry } : entry;
      changed();
      return true;
    },
    // What the fridge would take (everything but tobacco)
    get forFridge() { return slots.filter((e) => e && !STAYS_IN_BAG(e.id)); },
    takeForFridge() {
      const out = [];
      slots.forEach((e, i) => {
        if (e && !STAYS_IN_BAG(e.id)) {
          out.push(e);
          slots[i] = null;
        }
      });
      if (out.length) changed();
      return out;
    },
    toggle() { (open ? close : show)(); },
    close,
    refresh() { if (open) ui.render(slots, api.hand?.get() ?? null, api.hand?.busy); },
  };

  function changed() {
    save(slots);
    api.refresh();
  }
  function show() {
    open = true;
    if (document.pointerLockElement) document.exitPointerLock(); // so you can drag
    ui.show(true);
    api.refresh();
  }
  function close() {
    open = false;
    ui.show(false);
  }

  // Dragging: from a slot ('0'..'4' or 'hand') to another
  ui.onMove = (from, to) => {
    if (from === to) return;
    const hand = api.hand;
    if (from !== 'hand' && to !== 'hand') {
      [slots[from], slots[to]] = [slots[to], slots[from]];
    } else if (hand && !hand.busy) {
      const slot = from === 'hand' ? to : from;
      const inSlot = slots[slot];
      const held = hand.release(); // (null if empty)
      if (inSlot && !hand.hold(inSlot)) { // couldn't take it: undo
        if (held) hand.hold(held);
        api.refresh();
        return;
      }
      slots[slot] = held;
    }
    changed();
  };

  addEventListener('keydown', (e) => {
    if (e.repeat || document.body.dataset.menu) return;
    if (e.target instanceof HTMLInputElement) return; // typing a code somewhere
    if (e.code === 'KeyQ') api.toggle();
    else if (e.code === 'Escape' && open) close();
  });
  // Keep the hand slot up to date while it's open (eating, drinking…)
  let lastHand = '';
  setInterval(() => {
    if (!open) return;
    const h = api.hand?.get();
    const key = h ? `${h.id}:${h.left ?? ''}:${api.hand.busy}` : '';
    if (key !== lastHand) {
      lastHand = key;
      api.refresh();
    }
  }, 200);
  return api;
}

function load() {
  const slots = new Array(SLOTS).fill(null);
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved)) saved.slice(0, SLOTS).forEach((e, i) => { if (e && typeof e.id === 'string') slots[i] = e; });
  } catch {
    // a fresh backpack
  }
  return slots;
}
function save(slots) {
  try {
    localStorage.setItem(KEY, JSON.stringify(slots));
  } catch {
    // not saved
  }
}

// ---- Product pictures for the slots: each product rendered once, small ----
const thumbs = new Map();
let thumbRig = null;
function thumb(id) {
  if (thumbs.has(id)) return thumbs.get(id);
  if (!thumbRig) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(128, 128, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x554433, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(1, 2, 3);
    scene.add(sun);
    thumbRig = { renderer, scene, camera: new THREE.PerspectiveCamera(30, 1, 0.01, 10) };
  }
  const { renderer, scene, camera } = thumbRig;
  const mesh = productMesh(id);
  let url = '';
  if (mesh) {
    mesh.rotation.y = -0.5;
    scene.add(mesh);
    const box = new THREE.Box3().setFromObject(mesh);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    camera.position.copy(center).add(new THREE.Vector3(0, size * 0.45, size * 1.9));
    camera.lookAt(center);
    renderer.render(scene, camera);
    url = renderer.domElement.toDataURL();
    scene.remove(mesh);
  }
  if (mesh?.userData.loaded === false) return url; // its model isn't in yet: try again next time
  thumbs.set(id, url);
  return url;
}

// ---- The window: brown leather with stitching ----
function createUi() {
  const style = document.createElement('style');
  const grain = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'>
    <filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' seed='7'/>
    <feColorMatrix values='0 0 0 0 0.12  0 0 0 0 0.07  0 0 0 0 0.03  0 0 0 0.55 0'/></filter>
    <rect width='100%' height='100%' filter='url(#n)'/></svg>`)}")`;
  style.textContent = `
    #backpack { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 30; display: none;
      padding: 22px 26px 24px; border-radius: 18px; user-select: none; font-family: Georgia, 'Times New Roman', serif; color: #f3e2c4;
      background: ${grain}, radial-gradient(ellipse at 30% 20%, #8a5a33 0%, #6b4226 45%, #4a2c17 100%);
      box-shadow: 0 24px 60px rgba(0,0,0,0.6), inset 0 2px 0 rgba(255,220,170,0.18), inset 0 -3px 8px rgba(0,0,0,0.45); }
    #backpack::before { content: ''; position: absolute; inset: 8px; border-radius: 12px; pointer-events: none;
      border: 2px dashed rgba(240,214,170,0.55); }
    #backpack h2 { margin: 0 0 4px; font: 700 22px Georgia, serif; letter-spacing: 0.12em; text-transform: uppercase;
      text-shadow: 0 1px 0 rgba(0,0,0,0.6), 0 -1px 0 rgba(255,220,170,0.15); color: #f6e7cc; }
    #backpack .sub { font: 12px system-ui, sans-serif; opacity: 0.7; margin-bottom: 14px; }
    #backpack .row { display: flex; gap: 10px; align-items: flex-end; }
    #backpack .slot { position: relative; width: 76px; height: 76px; border-radius: 10px; display: flex; align-items: center;
      justify-content: center; background: radial-gradient(ellipse at 50% 35%, #3d2414, #2a170c);
      box-shadow: inset 0 3px 8px rgba(0,0,0,0.75), inset 0 -1px 0 rgba(255,220,170,0.12), 0 1px 0 rgba(255,220,170,0.15);
      border: 1px solid #241208; }
    #backpack .slot.over { outline: 2px solid #f2c46d; }
    #backpack .slot img { width: 64px; height: 64px; pointer-events: none; filter: drop-shadow(0 3px 3px rgba(0,0,0,0.6)); }
    #backpack .slot[data-full] { cursor: grab; }
    #backpack .slot .n { position: absolute; right: 5px; bottom: 3px; font: 700 11px system-ui, sans-serif; color: #f6e7cc;
      text-shadow: 0 1px 2px #000; }
    #backpack .hand { margin-left: 18px; padding-left: 18px; border-left: 2px dashed rgba(240,214,170,0.35); text-align: center; }
    #backpack .hand .slot { width: 84px; height: 84px; background: radial-gradient(ellipse at 50% 35%, #4a2d18, #2e1a0d); }
    #backpack .label { font: 11px system-ui, sans-serif; letter-spacing: 0.15em; text-transform: uppercase; opacity: 0.75; margin-top: 6px; text-align: center; }
    #backpack .name { height: 18px; margin-top: 12px; font: 13px system-ui, sans-serif; text-align: center; opacity: 0.9; }
    #backpack .buckle { position: absolute; top: -10px; left: 50%; transform: translateX(-50%); width: 64px; height: 22px; border-radius: 6px;
      background: linear-gradient(#c9a25a, #8a6a2a); box-shadow: 0 3px 6px rgba(0,0,0,0.5), inset 0 1px 0 #f0d79a; }
    #backpack-ghost { position: fixed; width: 64px; height: 64px; pointer-events: none; z-index: 31; transform: translate(-50%, -50%);
      filter: drop-shadow(0 6px 6px rgba(0,0,0,0.6)); }
  `;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'backpack';
  document.body.appendChild(root);

  const ui = { onMove: null };
  let names = {};
  ui.show = (on) => { root.style.display = on ? 'block' : 'none'; };
  ui.render = (slots, held, busy) => {
    const cell = (key, e) => `<div class="slot" data-slot="${key}" ${e ? 'data-full' : ''}>${e
      ? `<img src="${thumb(e.id)}">${e.left !== undefined ? `<span class="n">${e.left}</span>` : ''}` : ''}</div>`;
    names = { hand: held ? productName(held.id) : '' };
    slots.forEach((e, i) => { names[i] = e ? productName(e.id) : ''; });
    root.innerHTML = `<div class="buckle"></div><h2>Backpack</h2>
      <div class="sub">Drag things between the slots, or into your hand · Q or Esc to close</div>
      <div class="row">
        <div><div class="row">${slots.map((e, i) => cell(i, e)).join('')}</div><div class="label">${slots.filter(Boolean).length} / ${slots.length}</div></div>
        <div class="hand">${cell('hand', held)}<div class="label">${busy ? 'Busy…' : 'Hand'}</div></div>
      </div>
      <div class="name"></div>`;
  };

  // Hover shows the name; drag moves
  let drag = null; // { from, ghost }
  const slotAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('#backpack .slot');
  root.addEventListener('pointermove', (e) => {
    const s = slotAt(e.clientX, e.clientY);
    const name = root.querySelector('.name');
    if (name) name.textContent = s ? names[s.dataset.slot] ?? '' : '';
  });
  root.addEventListener('pointerdown', (e) => {
    const s = e.target.closest('.slot[data-full]');
    if (!s || e.button !== 0) return;
    e.preventDefault();
    const ghost = document.createElement('img');
    ghost.id = 'backpack-ghost';
    ghost.src = s.querySelector('img').src;
    document.body.appendChild(ghost);
    drag = { from: s.dataset.slot, ghost, origin: s };
    s.querySelector('img').style.opacity = '0.3';
    moveGhost(e);
  });
  function moveGhost(e) {
    drag.ghost.style.left = `${e.clientX}px`;
    drag.ghost.style.top = `${e.clientY}px`;
    root.querySelectorAll('.slot.over').forEach((s) => s.classList.remove('over'));
    slotAt(e.clientX, e.clientY)?.classList.add('over');
  }
  addEventListener('pointermove', (e) => { if (drag) moveGhost(e); });
  addEventListener('pointerup', (e) => {
    if (!drag) return;
    const target = slotAt(e.clientX, e.clientY);
    drag.ghost.remove();
    const from = drag.from;
    drag = null;
    const key = (k) => (k === 'hand' ? 'hand' : Number(k));
    if (target) ui.onMove?.(key(from), key(target.dataset.slot));
    else root.querySelectorAll('.slot img').forEach((i) => { i.style.opacity = ''; });
  });
  return ui;
}
