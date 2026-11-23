import * as THREE from 'three';

// Rain: thousands of falling streaks in a box that follows the camera, and the sound of
// rain (filtered noise). amount: 0 (none) .. 1 (heavy); set() fades toward it.

const COUNT = 7000;
const BOX = { w: 90, h: 50 }; // m around the camera
const SPEED = 22; // m/s
const STREAK = 0.55; // m long

export function createRain(scene) {
  const positions = new Float32Array(COUNT * 6); // two points per streak
  const drops = new Float32Array(COUNT * 3); // the top of each streak, relative to the box
  for (let i = 0; i < COUNT; i++) {
    drops[i * 3] = (Math.random() - 0.5) * BOX.w;
    drops[i * 3 + 1] = Math.random() * BOX.h;
    drops[i * 3 + 2] = (Math.random() - 0.5) * BOX.w;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.LineBasicMaterial({ color: 0xaab8c8, transparent: true, opacity: 0, depthWrite: false, fog: true });
  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;
  scene.add(lines);

  let amount = 0;
  let target = 0;
  const wind = new THREE.Vector2(1.5, 0.6); // m/s sideways, so it falls at a slight slant

  // Sound: noise through a band-pass, loud as the rain
  let audio = null;
  const startSound = () => {
    if (audio) return;
    const ctx = new AudioContext();
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2600;
    band.Q.value = 0.4;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 7000;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(band).connect(low).connect(gain).connect(ctx.destination);
    src.start();
    audio = { ctx, gain };
  };
  addEventListener('keydown', startSound, { once: true });
  addEventListener('pointerdown', startSound, { once: true });

  function update(dt, cameraPos) {
    amount += (target - amount) * Math.min(1, dt * 0.8);
    lines.visible = amount > 0.01;
    material.opacity = 0.55 * amount;
    if (audio) audio.gain.gain.setTargetAtTime(0.16 * amount, audio.ctx.currentTime, 0.2);
    if (!lines.visible) return;
    const fall = SPEED * dt;
    const visible = Math.floor(COUNT * amount);
    const sx = (wind.x / SPEED) * STREAK;
    const sz = (wind.y / SPEED) * STREAK;
    for (let i = 0; i < COUNT; i++) {
      let y = drops[i * 3 + 1] - fall;
      if (y < 0) y += BOX.h;
      drops[i * 3 + 1] = y;
      let x = drops[i * 3] + wind.x * dt;
      let z = drops[i * 3 + 2] + wind.y * dt;
      if (x > BOX.w / 2) x -= BOX.w;
      if (z > BOX.w / 2) z -= BOX.w;
      drops[i * 3] = x;
      drops[i * 3 + 2] = z;
      const o = i * 6;
      if (i >= visible) { // hidden: both ends at the same point
        positions.fill(0, o, o + 6);
        continue;
      }
      // World position: the box is centered on the camera (with its bottom a bit below it)
      const wx = cameraPos.x + x;
      const wy = cameraPos.y - BOX.h * 0.35 + y;
      const wz = cameraPos.z + z;
      positions[o] = wx;
      positions[o + 1] = wy;
      positions[o + 2] = wz;
      positions[o + 3] = wx - sx;
      positions[o + 4] = wy - STREAK;
      positions[o + 5] = wz - sz;
    }
    geometry.attributes.position.needsUpdate = true;
  }

  return {
    update,
    set(value) { target = value; },
    get amount() { return amount; },
  };
}
