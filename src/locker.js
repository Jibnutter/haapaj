import * as THREE from 'three';
import { wallet } from './money.js';

// A dented metal locker in the apartment with a code lock. Walk up to it, press F and type
// a code. The right one swings the door open on a bag of cash:
//
//   RAHA  →  +€100 000   (Finnish for "money"; not case sensitive)
//
// While the code box is open, the game's keys are blocked (Enter tries the code, Esc closes).
//
// createLocker(group, colliders, { x, z, yaw }): stands against a wall at x, z, its door
// facing yaw (0 = +z). Returns { near(p), open(), update(dt), isOpen }.

const CODES = { RAHA: 100000 };
const REACH = 1.2; // m from the locker's front

export function createLocker(group, colliders, { x, z, yaw = 0 }) {
  const W = 0.6, H = 1.85, D = 0.5;
  const locker = new THREE.Group();
  locker.position.set(x, 0, z);
  locker.rotation.y = yaw;
  group.add(locker);
  colliders.push({ x, z, hw: W / 2, hd: D / 2, rot: yaw });

  const metal = new THREE.MeshStandardMaterial({ color: 0x5d6b62, metalness: 0.6, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1b1d1e, roughness: 0.8 });
  const part = (w, h, d, px, py, pz, m, parent = locker) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(px, py, pz);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  // Hollow body: back, sides, top, bottom, a shelf
  part(W, H, 0.02, 0, H / 2, -D / 2 + 0.01, metal);
  for (const s of [-1, 1]) part(0.02, H, D, s * (W / 2 - 0.01), H / 2, 0, metal);
  part(W, 0.02, D, 0, H - 0.01, 0, metal);
  part(W, 0.06, D, 0, 0.03, 0, metal);
  part(W - 0.04, 0.02, D - 0.04, 0, 1.55, 0, metal);
  part(W - 0.04, H - 0.08, 0.005, 0, H / 2, -D / 2 + 0.025, dark); // dark inside

  // The door, hinged on its left edge
  const hinge = new THREE.Group();
  hinge.position.set(-W / 2, 0, D / 2);
  locker.add(hinge);
  part(W, H - 0.04, 0.02, W / 2, H / 2, 0.01, metal, hinge);
  for (let i = 0; i < 5; i++) part(0.3, 0.012, 0.01, W / 2, H - 0.18 - i * 0.035, 0.022, dark, hinge); // vents
  // Keypad and a handle
  const pad = part(0.09, 0.13, 0.02, W - 0.11, 1.05, 0.03, new THREE.MeshStandardMaterial({ color: 0x222426, roughness: 0.4 }), hinge);
  const led = part(0.015, 0.015, 0.01, 0.025, 0.05, 0.012, new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff2020, emissiveIntensity: 2 }), pad);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    part(0.016, 0.014, 0.008, (c - 1) * 0.025, 0.012 - r * 0.024, 0.012, new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.5 }), pad);
  }
  part(0.03, 0.14, 0.03, W - 0.11, 0.88, 0.035, new THREE.MeshStandardMaterial({ color: 0x9aa0a4, metalness: 0.8, roughness: 0.3 }), hinge);

  // A sports bag full of cash, shown inside once you open it
  const bag = new THREE.Group();
  bag.position.set(0, 0.06, 0);
  locker.add(bag);
  part(0.48, 0.28, 0.32, 0, 0.14, 0, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 }), bag);
  const cash = new THREE.MeshStandardMaterial({ color: 0x7fb08a, roughness: 0.8 });
  for (let i = 0; i < 6; i++) part(0.15, 0.04, 0.07, -0.13 + (i % 3) * 0.13, 0.3 + Math.floor(i / 3) * 0.04, (i % 2) * 0.05 - 0.02, cash, bag);
  bag.visible = false;

  // ---- The code box on screen ----
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', padding: '18px 22px', borderRadius: '12px',
    background: 'rgba(30,34,32,0.96)', color: '#e8ece9', font: '14px system-ui, sans-serif', zIndex: '25', display: 'none',
    boxShadow: '0 20px 60px rgba(0,0,0,0.6)', border: '1px solid #4a554e', textAlign: 'center', width: '260px',
  });
  box.innerHTML = `<div style="font-weight:700;letter-spacing:.15em">LOCKER</div>
    <div style="opacity:.6;font-size:12px;margin:4px 0 12px">Type the code</div>
    <input maxlength="12" spellcheck="false" autocomplete="off" style="all:unset;box-sizing:border-box;width:100%;padding:10px;border-radius:8px;
      background:#0d0f0e;color:#7dffa0;font:700 22px ui-monospace, monospace;letter-spacing:.3em;text-align:center;text-transform:uppercase">
    <div data-status style="min-height:18px;margin-top:10px;font-size:13px"></div>
    <div style="opacity:.5;font-size:11px;margin-top:6px">Enter – try · Esc – close</div>`;
  document.body.appendChild(box);
  const input = box.querySelector('input');
  const status = box.querySelector('[data-status]');

  let isOpen = false;
  let doorTarget = 0;
  let doorAmount = 0;
  let doorTimer = 0;

  let audio = null;
  const beep = (f, at = 0, len = 0.08) => {
    audio ??= new AudioContext();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = 'square';
    o.frequency.value = f;
    const t = audio.currentTime + at;
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  };

  function open() {
    isOpen = true;
    box.style.display = 'block';
    input.value = '';
    status.textContent = '';
    if (document.pointerLockElement) document.exitPointerLock();
    setTimeout(() => { input.value = ''; input.focus(); }, 0); // after the F that opened it
  }
  function close() {
    isOpen = false;
    box.style.display = 'none';
    input.blur();
  }
  function tryCode() {
    const code = input.value.trim().toUpperCase();
    const amount = CODES[code];
    if (amount) {
      wallet.add(amount);
      status.style.color = '#7dffa0';
      status.textContent = `Click. +€${amount.toLocaleString('en')}`;
      beep(1320);
      beep(1760, 0.1, 0.15);
      led.material.color.setHex(0x20ff40);
      led.material.emissive.setHex(0x20ff40);
      doorTarget = 1;
      doorTimer = 6;
      bag.visible = true;
      setTimeout(close, 900);
    } else {
      status.style.color = '#ff7070';
      status.textContent = code ? 'Wrong code' : '';
      beep(220, 0, 0.25);
      input.select();
    }
  }

  // While the box is open, keys go to it and not to the game (capture phase, runs first)
  addEventListener('keydown', (e) => {
    if (!isOpen) return;
    e.stopImmediatePropagation();
    if (e.code === 'Escape') close();
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') tryCode();
    else if (e.key.length === 1) beep(900, 0, 0.04);
  }, true);

  function update(dt) {
    if (doorTimer > 0) {
      doorTimer -= dt;
      if (doorTimer <= 0) {
        doorTarget = 0;
        led.material.color.setHex(0xff2020);
        led.material.emissive.setHex(0xff2020);
      }
    }
    doorAmount += (doorTarget - doorAmount) * Math.min(1, dt * 5);
    hinge.rotation.y = -doorAmount * 1.7;
    if (doorAmount < 0.02 && doorTarget === 0) bag.visible = false;
  }

  const front = new THREE.Vector3(Math.sin(yaw) * (D / 2 + 0.5), 0, Math.cos(yaw) * (D / 2 + 0.5)).add(new THREE.Vector3(x, 0, z));
  return {
    near: (p) => Math.hypot(p.x - front.x, p.z - front.z) < REACH,
    open,
    update,
    get isOpen() { return isOpen; },
  };
}
