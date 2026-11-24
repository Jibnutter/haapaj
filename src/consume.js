import * as THREE from 'three';

// Drinking and smoking what you hold in your left hand (the fridge's food, apartment.js).
//
//   drink (cans, bottles, cartons): up to the mouth, tipped back, glug glug glug, down,
//          crumpled in the fist and thrown on the ground, where it stays.
//   smoke (a cigarette pack): the right hand takes one cigarette out and lights it (click,
//          flame), then three drags: to the mouth, the tip glows as you inhale, down, and you
//          blow out smoke. Then the butt is flicked on the ground, where it smoulders a
//          moment. The pack stays in your hand until it's empty (20 cigarettes).
//
// Poses are set on the person for the arms (fp-arms.js / person.js): userData.leftHold
// 'front' | 'drink' | 'smoke' | 'puff' | 'throw' and userData.rightPose 'take' | 'light'.
//
// createConsumer(scene, { person, camera, groundAt(position) }) →
//   { kindOf(id), start(held, onDone(keep)), update(dt), active, status }

const DRINKS = new Set(['energy', 'soda', 'juice', 'milk', 'beer', 'coffee-cup', 'oil']);
const SNUS = new Set(['snus', 'snus-mint']);
const TIN = 10; // pouches in a tin of snus
const SMOKES = new Set(['cigs', 'cigs-blue']);
const PACK = 20; // cigarettes in a new pack
const PUFFS = 3;
const MAX_LITTER = 40;

export function createConsumer(scene, { person, camera, groundAt }) {
  const sfx = createSfx();
  const smoke = createSmoke(scene);
  const flying = []; // thrown things in the air: { obj, v, spin, rest, lie, sound }
  const litter = []; // on the ground: { obj, ember, t }
  let job = null;

  const kindOf = (id) => (DRINKS.has(id) ? 'drink' : SMOKES.has(id) ? 'smoke' : SNUS.has(id) ? 'snus' : 'food');

  // held: { id, mesh } (mesh in the left hand). onDone(keep): keep the held thing or not
  function start(held, onDone) {
    const kind = kindOf(held.id);
    if (kind === 'food' || job) return false;
    if (kind === 'smoke') held.left ??= PACK;
    if (kind === 'snus') held.left ??= TIN;
    job = { kind, held, t: 0, onDone, events: new Set(), tilt: 0 };
    return true;
  }

  // Run fn once when the job's clock passes `at`
  const once = (name, at, fn) => {
    if (job.t >= at && !job.events.has(name)) {
      job.events.add(name);
      fn();
    }
  };

  const ud = person.userData;
  const tmp = new THREE.Vector3();
  const fwd = new THREE.Vector3();

  function update(dt) {
    if (job) ({ drink, smoke: smokeIt, snus: snusIt })[job.kind](dt);
    // Things in the air: fall, spin, land
    for (let i = flying.length - 1; i >= 0; i--) {
      const f = flying[i];
      f.v.y -= 9.8 * dt;
      f.obj.position.addScaledVector(f.v, dt);
      f.obj.rotation.x += f.spin.x * dt;
      f.obj.rotation.z += f.spin.z * dt;
      const ground = groundAt(f.obj.position);
      if (f.obj.position.y <= ground + f.rest && f.v.y < 0) {
        f.obj.position.y = ground + f.rest;
        f.obj.rotation.set(0, Math.random() * Math.PI * 2, 0);
        if (f.lie) f.obj.rotateZ(Math.PI / 2);
        f.sound?.();
        flying.splice(i, 1);
        litter.push({ obj: f.obj, ember: f.ember, t: 0 });
        if (litter.length > MAX_LITTER) litter.shift().obj.removeFromParent();
      }
    }
    // Butts smoulder for a while
    for (const l of litter) {
      if (!l.ember) continue;
      l.t += dt;
      const glow = Math.max(0, 1 - l.t / 8);
      l.ember.material.emissiveIntensity = 2 * glow * (0.7 + 0.3 * Math.sin(l.t * 7));
      if (glow > 0 && Math.random() < dt * 5) smoke.puff(l.ember.getWorldPosition(tmp), 1, 0.15, 0.25);
      if (glow === 0) l.ember = null;
    }
    // A thin trail off a lit cigarette
    if (job?.ember && job.lit && Math.random() < dt * 7) smoke.puff(job.ember.getWorldPosition(tmp), 1, 0.12, 0.2);
    smoke.update(dt);
  }

  // ---- Drinking ----
  function drink(dt) {
    const mesh = job.held.mesh;
    job.t += dt;
    const t = job.t;
    const up = t < 2.2;
    ud.leftHold = t < 2.2 ? 'drink' : t < 2.85 ? 'front' : 'throw';
    job.tilt += ((up && t > 0.15 ? 1 : 0) - job.tilt) * Math.min(1, dt * 6);
    mesh.rotation.x = Math.PI / 2 - job.tilt * 1.9; // tipped back toward you
    for (const [i, at] of [0.6, 1.05, 1.5, 1.95].entries()) once(`gulp${i}`, at, () => sfx.gulp(i));
    if (job.held.id === 'coffee-cup') { // a mug: no crumpling or throwing, it goes in the sink
      if (t >= 2.6) {
        mesh.removeFromParent();
        finish(false);
      }
      return;
    }
    if (job.held.id === 'beer' && t >= 2.5 && !job.events.has('crumple')) job.events.add('crumple'); // glass: no crumpling
    once('crumple', 2.5, () => {
      sfx.crumple();
      job.crumple = 0;
    });
    if (job.crumple !== undefined && job.crumple < 1) {
      job.crumple = Math.min(1, job.crumple + dt * 7);
      const c = job.crumple;
      mesh.scale.set(0.85 * (1 + 0.15 * c), 0.85 * (1 - 0.55 * c), 0.85 * (1 + 0.15 * c));
      mesh.rotation.z = 0.25 * c;
    }
    once('throw', 3.1, () => {
      throwIt(mesh, { rest: 0.028, lie: true, sound: () => sfx.clink() });
      finish(false);
    });
  }

  // ---- Smoking ----
  function smokeIt(dt) {
    const pack = job.held.mesh;
    job.t += dt;
    const t = job.t;
    // 0–0.5 take one out, 0.5–1.3 light it, then the drags, then flick it away
    const first = 1.6;
    const drag = 2.8;
    const end = first + PUFFS * drag;
    ud.rightPose = t < 0.55 ? 'take' : t < 1.3 ? 'light' : null;
    once('take', 0.5, () => {
      sfx.rustle();
      pack.visible = false;
      job.cig = makeCigarette();
      job.ember = job.cig.userData.ember;
      ud.leftHand.add(job.cig);
    });
    once('light', 0.75, () => {
      sfx.lighter();
      job.flame = 0.55;
    });
    if (job.flame > 0) {
      job.flame -= dt;
      smoke.flame(job.ember.getWorldPosition(tmp), job.flame > 0);
      if (job.flame <= 0.25) job.lit = true;
    }
    let pose = t < 0.5 ? 'front' : t < 1.3 ? 'puff' : 'smoke';
    let inhale = 0;
    for (let i = 0; i < PUFFS; i++) {
      const s = t - (first + i * drag);
      if (s < 0 || s > drag) continue;
      if (s < 1.5) pose = 'puff';
      if (s >= 0.45 && s < 1.5) inhale = (s - 0.45) / 1.05;
      once(`inhale${i}`, first + i * drag + 0.45, () => sfx.inhale());
      once(`exhale${i}`, first + i * drag + 1.85, () => {
        sfx.exhale();
        camera.getWorldDirection(fwd);
        camera.getWorldPosition(tmp).addScaledVector(fwd, 0.22).y -= 0.06;
        for (let k = 0; k < 16; k++) smoke.puff(tmp, 1, 0.5, 0.55, fwd);
      });
    }
    if (job.ember && job.lit) job.ember.material.emissiveIntensity = 1.2 + inhale * 7 + Math.random() * 0.4;
    if (t >= end) pose = 'throw';
    ud.leftHold = pose;
    once('flick', end + 0.3, () => {
      sfx.flick();
      throwIt(job.cig, { rest: 0.005, lie: true, ember: job.ember, speed: 1.4 });
      job.cig = null;
      job.held.left--;
      pack.visible = true;
      if (job.held.left <= 0) throwIt(pack, { rest: 0.012, lie: true });
      finish(job.held.left > 0);
    });
  }

  // ---- Snus: the tin comes up, the lid flips open (pouches inside), the right hand picks
  // one out, lifts it to your mouth and tucks it under the lip; the lid snaps shut ----
  function snusIt(dt) {
    job.t += dt;
    const t = job.t;
    const tin = job.held.mesh;
    if (!job.lid) {
      // A lid on a hinge at the back edge, and the pouches it covers
      const look = tin.material;
      job.hinge = new THREE.Group();
      job.hinge.position.set(0, 0.024, 0.034); // the far edge
      job.lid = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.006, 24), look.clone());
      job.lid.position.set(0, 0.003, -0.034);
      job.hinge.add(job.lid);
      job.pouches = new THREE.Group();
      const pouchMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9 });
      for (let i = 0; i < Math.min(6, job.held.left); i++) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.016), pouchMat);
        p.position.set(((i % 2) - 0.5) * 0.032, 0.024 + Math.floor(i / 4) * 0.004, (Math.floor(i / 2) % 3 - 1) * 0.019);
        p.rotation.y = (Math.random() - 0.5) * 0.3;
        job.pouches.add(p);
      }
      tin.add(job.hinge, job.pouches);
    }
    ud.leftHold = 'snus';
    // Tip the tin's top toward you so you see into it
    const tip = Math.min(1, t / 0.3) * (t < 2.0 ? 1 : Math.max(0, 1 - (t - 2.0) / 0.3));
    tin.rotation.x = Math.PI / 2 - tip * 0.9;
    ud.rightPose = t < 0.35 ? null : t < 1.0 ? 'take' : t < 1.85 ? 'mouth' : null;
    // Lid: open 0.2–0.45, shut 1.95–2.1
    const open = t < 0.2 ? 0 : t < 0.45 ? (t - 0.2) / 0.25 : t < 1.95 ? 1 : Math.max(0, 1 - (t - 1.95) / 0.15);
    job.hinge.rotation.x = open * 1.9;
    once('lid', 0.2, () => sfx.lid());
    once('pick', 0.9, () => { // a pouch from the tin into the right fingers
      job.pouches.children.at(-1)?.removeFromParent();
      job.pouch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.016), new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.9 }));
      job.pouch.position.set(0, -0.12, 0.03);
      job.pouch.rotation.set(Math.PI / 2, 0, 0.4);
      ud.rightHand.add(job.pouch);
      sfx.rustle();
    });
    once('tuck', 1.7, () => {
      job.pouch?.removeFromParent();
      sfx.tuck();
    });
    once('shut', 1.95, () => sfx.lid());
    once('done', 2.3, () => {
      job.hinge.removeFromParent();
      job.pouches.removeFromParent();
      job.held.left--;
      if (job.held.left <= 0) throwIt(tin, { rest: 0.034, lie: false, sound: () => sfx.clink() });
      finish(job.held.left > 0);
    });
  }

  function finish(keep) {
    const done = job.onDone;
    ud.leftHold = keep ? 'front' : null;
    ud.rightPose = null;
    job = null;
    done(keep);
  }

  // Let go: from the hand into the world, forward and down onto the ground
  function throwIt(obj, { rest, lie, sound, ember, speed = 1.8 }) {
    obj.visible = true;
    scene.attach(obj); // keeps where it is in the world
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    const v = fwd.clone().multiplyScalar(speed).add(new THREE.Vector3(-fwd.z, 0, fwd.x).multiplyScalar(-0.5));
    v.y = 1.4;
    flying.push({ obj, v, spin: new THREE.Vector3(6 + Math.random() * 6, 0, 3 + Math.random() * 4), rest, lie, sound, ember });
  }

  return {
    kindOf, start, update,
    get active() { return !!job; },
    get status() {
      if (!job) return '';
      if (job.kind === 'drink') return job.held.id === 'coffee-cup' ? 'Sip sip…' : 'Glug glug…';
      if (job.kind === 'snus') return 'Snus…';
      const puff = Math.min(PUFFS, Math.max(1, Math.floor((job.t - 1.6) / 2.8) + 1));
      return job.t < 1.3 ? 'Lighting up…' : `Smoking… drag ${puff}/${PUFFS}`;
    },
  };
}

// A cigarette, lying across the hand (along x): orange filter on the -x end, the glowing
// tip (userData.ember) on the +x end. Held like the food: 12 cm down the hand, turned up.
function makeCigarette() {
  const cig = new THREE.Group();
  const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.062, 10).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.8 }));
  paper.position.x = 0.012;
  const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.024, 10).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xc98a3a, roughness: 0.8 }));
  filter.position.x = -0.031;
  const ember = new THREE.Mesh(new THREE.CylinderGeometry(0.0044, 0.0044, 0.004, 10).rotateZ(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x3a2a20, emissive: 0xff5a10, emissiveIntensity: 0 }));
  ember.position.x = 0.045;
  cig.add(paper, filter, ember);
  cig.userData.ember = ember;
  cig.position.set(0, -0.12, 0.03);
  cig.rotation.set(Math.PI / 2, 0, 0);
  return cig;
}

// ---- Smoke: soft grey sprites that drift, grow and fade; and a lighter flame ----
export function createSmoke(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  const pool = [];
  const live = [];
  const flameMat = new THREE.SpriteMaterial({ map: tex, color: 0xffa030, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const flame = new THREE.Sprite(flameMat);
  flame.scale.setScalar(0.035);
  flame.visible = false;
  scene.add(flame);

  // A puff at p: n sprites, opacity, size it grows to, and an optional push direction
  function puff(p, n, opacity, size, dir = null) {
    for (let i = 0; i < n; i++) {
      const s = pool.pop() ?? new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xd8d8d8, transparent: true, depthWrite: false }));
      s.position.copy(p);
      s.scale.setScalar(0.03);
      s.material.opacity = opacity;
      const v = new THREE.Vector3((Math.random() - 0.5) * 0.15, 0.12 + Math.random() * 0.1, (Math.random() - 0.5) * 0.15);
      if (dir) v.addScaledVector(dir, 0.35 + Math.random() * 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3));
      scene.add(s);
      live.push({ s, v, age: 0, life: dir ? 1.8 + Math.random() : 1.4, opacity, size });
    }
  }
  function update(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i];
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        p.s.removeFromParent();
        pool.push(p.s);
        live.splice(i, 1);
        continue;
      }
      p.v.multiplyScalar(Math.exp(-dt * 1.2));
      p.v.y += 0.08 * dt;
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.setScalar(0.03 + p.size * k);
      p.s.material.opacity = p.opacity * (1 - k) * Math.min(1, p.age * 8);
    }
  }
  return {
    puff, update,
    flame(p, on) {
      flame.visible = on;
      flame.position.copy(p);
      flame.scale.set(0.03, 0.05 + Math.random() * 0.015, 1);
    },
  };
}

// ---- Sounds, made with Web Audio ----
function createSfx() {
  let ctx = null;
  let noise = null;
  const ready = () => {
    if (ctx) return ctx;
    ctx = new AudioContext();
    noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  };
  // Filtered noise with an envelope: [time, gain] points
  function hiss(type, freq, q, points, offset = 0, rate = 1) {
    const c = ready();
    const t = c.currentTime + offset;
    const src = c.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = rate;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (const [at, v] of points) g.gain.linearRampToValueAtTime(v, t + at);
    src.connect(f).connect(g).connect(c.destination);
    const len = points.at(-1)[0] + 0.05;
    src.start(t, Math.random(), len);
    return { f, t };
  }
  function tone(type, f0, f1, len, gain, offset = 0) {
    const c = ready();
    const t = c.currentTime + offset;
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  }
  return {
    // A swallow: a wet low "glk" (falling tone and a muffled splash)
    gulp(i) {
      tone('sine', 230 - i * 12, 85, 0.16, 0.45);
      tone('triangle', 520, 260, 0.06, 0.08, 0.015);
      hiss('lowpass', 700, 0.8, [[0.01, 0.25], [0.12, 0.0001]], 0.03);
    },
    // Can or carton crushed in the fist: a burst of crackles
    crumple() {
      for (let i = 0; i < 14; i++) hiss('highpass', 1800 + Math.random() * 3000, 1, [[0.003, 0.35 + Math.random() * 0.3], [0.03, 0.0001]], Math.random() * 0.3);
      hiss('bandpass', 900, 0.6, [[0.05, 0.2], [0.3, 0.0001]]);
    },
    clink() {
      tone('sine', 2600, 2400, 0.12, 0.12);
      tone('sine', 3900, 3700, 0.08, 0.06, 0.01);
      hiss('highpass', 3000, 0.7, [[0.004, 0.15], [0.05, 0.0001]]);
    },
    rustle() {
      for (let i = 0; i < 5; i++) hiss('bandpass', 2500, 1.5, [[0.01, 0.15], [0.06, 0.0001]], i * 0.06);
    },
    // Lighter: the wheel click, then the flame's soft roar
    lighter() {
      hiss('highpass', 4000, 0.7, [[0.003, 0.5], [0.025, 0.0001]]);
      tone('square', 1800, 900, 0.02, 0.05);
      hiss('bandpass', 500, 0.7, [[0.08, 0.18], [0.45, 0.12], [0.6, 0.0001]], 0.05);
    },
    // A drag: breath in through the cigarette, with the tip crackling
    inhale() {
      const { f, t } = hiss('bandpass', 700, 1.2, [[0.3, 0.22], [0.9, 0.28], [1.05, 0.0001]]);
      f.frequency.linearRampToValueAtTime(1300, t + 1);
      for (let i = 0; i < 10; i++) hiss('highpass', 5000, 1, [[0.002, 0.12], [0.012, 0.0001]], 0.2 + Math.random() * 0.8);
    },
    exhale() {
      const { f, t } = hiss('bandpass', 900, 0.8, [[0.08, 0.3], [0.7, 0.12], [1.3, 0.0001]]);
      f.frequency.linearRampToValueAtTime(450, t + 1.3);
    },
    // A pouch pushed under the lip: a soft wet squelch
    tuck() {
      hiss('lowpass', 900, 1, [[0.02, 0.25], [0.15, 0.0001]]);
      tone('sine', 160, 90, 0.08, 0.12, 0.02);
    },
    // A snus tin's lid popping open (or snapping shut)
    lid() {
      tone('square', 900, 600, 0.03, 0.05);
      hiss('highpass', 3000, 0.8, [[0.003, 0.25], [0.03, 0.0001]]);
    },
    flick() {
      hiss('highpass', 2500, 0.8, [[0.005, 0.2], [0.04, 0.0001]]);
    },
  };
}
