import * as THREE from 'three';
import { STREETS_X, STREETS_Z, ROAD_WIDTH, WORLD_SIZE } from './config.js';
import { wallet } from './money.js';
import { createPerson } from './person.js';

// Jobs you take on the phone (phone.js). Each job is a pick-up and a drop-off somewhere in
// town, marked with a tall glowing beacon (and on the phone's map). The pick-up is a talk:
// for courier runs and bombs a gangster waits on the sidewalk, for pizza it's the chef at
// the pizzeria's counter (pizzeria.js). Get off the bike, walk up and press F. Riding or
// walking into the drop-off beacon finishes the job. A tracker in the bottom-left corner shows the step, distance,
// direction and any time limit.
//
//   courier – pick up a package nobody asks about and get it to the buyer before time
//             runs out
//   bomb    – pick up a device, take it to the target; it arms itself there with a 10 s
//             fuse. Be 30 m away when it goes off, or there's no pay.
//   pizza   – an honest job: a hot pizza to someone's door before it goes cold
//
// While you carry something it rides on your back.

const ARRIVE = 4; // m from a beacon to count as there
const FUSE = 10; // s
const SAFE_DISTANCE = 30; // m from the blast to get paid

const KINDS = {
  courier: {
    title: 'Courier run',
    blurb: 'Pick up a package and take it to the buyer. Don\'t ask what\'s in it.',
    pickup: 'Meet the gangster for the package', dropoff: 'Take the package to the buyer', color: 0x9b5cff,
    pay: (d) => 60 + d * 0.25, time: (d) => 25 + d / 7,
  },
  bomb: {
    title: 'Bomb job',
    blurb: 'Pick up the device, take it to the target and get away before it blows.',
    pickup: 'Meet the gangster for the device', dropoff: 'Take the device to the target', color: 0xff3b2f,
    pay: (d) => 150 + d * 0.3, time: () => null,
  },
  pizza: {
    title: 'Pizza delivery',
    blurb: 'A hot pizza to the customer\'s door before it goes cold.',
    pickup: 'Get the pizza from the chef at the pizzeria', dropoff: 'Take the pizza to the customer', color: 0xffb020,
    pay: (d) => 18 + d * 0.06, time: (d) => 20 + d / 6,
  },
};

export function createJobs(scene, { person, clock, pizzeria }) {
  let offers = [];
  let job = null; // { kind, from, to, pay, step: 'pickup' | 'dropoff' | 'fuse', timeLeft, fuse }
  let message = '';
  let messageTime = 0;
  const say = (text, time = 3.5) => {
    message = text;
    messageTime = time;
  };

  refreshOffers();

  // ---- The beacon over the current target ----
  const beacon = new THREE.Group();
  const beamMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 80, 20, 1, true).translate(0, 40, 0), beamMat);
  const ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(ARRIVE - 0.6, 0.12, 8, 40).rotateX(Math.PI / 2).translate(0, 0.15, 0), ringMat);
  beacon.add(beam, ring);
  beacon.visible = false;
  scene.add(beacon);

  // ---- What you carry on your back ----
  const carried = {
    courier: makeBox(0.34, 0.24, 0.24, 0x8a6a45, 0xc9b27a), // brown box with tape
    bomb: makeBomb(),
    pizza: makeBox(0.4, 0.06, 0.4, 0xe8dcc0, 0xc62a20),
  };
  for (const m of Object.values(carried)) {
    m.visible = false;
    m.position.set(0, 1.28, -0.2); // on the back (person frame; scaled with the person)
    person.add(m);
  }
  const setCarried = (kind) => {
    for (const [k, m] of Object.entries(carried)) m.visible = k === kind;
  };

  // ---- The planted bomb and the blast ----
  const planted = makeBomb();
  planted.visible = false;
  scene.add(planted);
  const blasts = [];
  const sounds = createSounds();

  const ui = createTracker();

  function refreshOffers() {
    offers = ['courier', 'bomb', 'pizza'].map((kind) => makeOffer(kind));
  }

  function makeOffer(kind) {
    const from = kind === 'pizza' ? { x: pizzeria.door.x, z: pizzeria.door.z } : randomSpot();
    let to = randomSpot();
    for (let i = 0; i < 10 && dist(from, to) < 120; i++) to = randomSpot();
    const d = dist(from, to);
    const k = KINDS[kind];
    return { kind, from, to, pay: Math.round(k.pay(d)), time: k.time(d), distance: d };
  }

  function accept(index) {
    if (job) return false;
    const offer = offers[index];
    if (!offer) return false;
    job = { ...offer, step: 'pickup', timeLeft: null, fuse: 0 };
    offers.splice(index, 1, makeOffer(offer.kind));
    if (job.kind !== 'pizza') spawnGangster(job.from);
    say(job.kind === 'pizza' ? 'Pizza delivery: go to the pizzeria and ask the chef for the order. It\'s marked on the map.'
      : `${KINDS[job.kind].title}: meet the contact on the street. It's marked on the map.`);
    sounds.ping();
    return true;
  }

  function cancel() {
    if (!job || job.step === 'fuse') return false;
    say('Job cancelled.');
    finish();
    return true;
  }

  function finish() {
    job = null;
    if (gangster) gangster.userData.leaving = true;
    setCarried(null);
    beacon.visible = false;
  }

  // ---- The gangster who hands over packages and devices ----
  let gangster = null;
  function spawnGangster(spot) {
    if (gangster) scene.remove(gangster);
    gangster = createPerson({ shirt: 0x1b1b1e, pants: 0x26262a, shoes: 0x141414, hair: 0x15100c, skin: [0xf1c27d, 0xc68642, 0x8d5524][Math.floor(Math.random() * 3)] });
    // A black cap with the brim forward
    const capMat = new THREE.MeshStandardMaterial({ color: 0x111113, roughness: 0.7 });
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.122, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    cap.position.set(0, 0.17, 0);
    gangster.userData.head.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.12), capMat);
    brim.position.set(0, 0.18, 0.13);
    gangster.userData.head.add(brim);
    gangster.position.set(spot.x, 0, spot.z);
    gangster.rotation.y = spot.yaw ?? 0;
    gangster.userData.yaw = gangster.rotation.y;
    scene.add(gangster);
  }
  function updateGangster(dt, personPos) {
    if (!gangster) return;
    const dx = personPos.x - gangster.position.x;
    const dz = personPos.z - gangster.position.z;
    const d = Math.hypot(dx, dz);
    // Watches you when you're close
    const head = gangster.userData.head;
    const want = d < 12 ? THREE.MathUtils.clamp(wrap(Math.atan2(dx, dz) - gangster.rotation.y), -1.1, 1.1) : 0;
    head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 4);
    gangster.userData.animate(dt, 0);
    // Gone once the deal is done and you're out of sight
    if (gangster.userData.leaving && d > 45) {
      scene.remove(gangster);
      gangster = null;
    }
  }

  // ---- Talking: F next to the gangster or the pizza chef ----
  const TALK = 2.2; // m
  let canTalk = null; // 'gangster' | 'chef' | null
  let needWalk = false;
  const LINES = {
    courier: [
      'Here. Buyer\'s waiting – don\'t be late, and don\'t open it.',
      'You didn\'t get this from me. Move.',
      'Take it straight there. No detours, no questions.',
    ],
    bomb: [
      'Careful with this. Put it at the spot and get far away.',
      'It arms itself when you get there. Then you run.',
      'Don\'t drop it. Seriously. Don\'t.',
    ],
    pizza: [
      'One large pepperoni for delivery – still hot, go go go!',
      'Ah, the delivery! Here you go – don\'t let it get cold.',
      'Kebab pizza, extra garlic. Customer\'s hungry!',
    ],
  };
  // F: talk to whoever gives you the job's goods. Returns true if used.
  function interact() {
    if (!job || job.step !== 'pickup' || !canTalk) return false;
    const k = KINDS[job.kind];
    const who = canTalk === 'chef' ? 'Chef' : 'Gangster';
    say(`${who}: ${LINES[job.kind][Math.floor(Math.random() * 3)]}`, 4.5);
    job.step = 'dropoff';
    job.timeLeft = job.time;
    setCarried(job.kind);
    sounds.ping();
    if (gangster && canTalk === 'gangster') gangster.userData.leaving = true;
    setTimeout(() => job && say(`${k.dropoff}${job.time ? ` – you have ${Math.round(job.time)} s` : ''}!`), 2600);
    return true;
  }

  // focus: where you are (you or the bike); personPos: where you are on foot; walking: on foot
  function update(dt, focus, personPos = focus, walking = true) {
    messageTime = Math.max(0, messageTime - dt);
    updateBlasts(dt);
    updateGangster(dt, personPos);
    // Close enough to talk?
    canTalk = null;
    needWalk = false;
    if (job?.step === 'pickup') {
      const talker = job.kind === 'pizza' ? pizzeria.counter : gangster?.position;
      const near = talker && Math.hypot(personPos.x - talker.x, personPos.z - talker.z) < (job.kind === 'pizza' ? 1.6 : TALK);
      if (near && walking) canTalk = job.kind === 'pizza' ? 'chef' : 'gangster';
      else if (!walking && talker && Math.hypot(focus.x - talker.x, focus.z - talker.z) < 6) needWalk = true;
    }

    if (job) {
      const k = KINDS[job.kind];
      const target = job.step === 'pickup' ? job.from : job.to;
      const d = Math.hypot(focus.x - target.x, focus.z - target.z);

      if (job.step === 'dropoff') {
        if (job.timeLeft !== null) {
          job.timeLeft -= dt;
          if (job.timeLeft <= 0) {
            say(job.kind === 'pizza' ? 'The pizza went cold – the customer won\'t pay.' : 'Too late – the buyer left. No money.');
            sounds.fail();
            finish();
          }
        }
        if (job && d < ARRIVE) {
          if (job.kind === 'bomb') {
            // Arm it here and get away
            job.step = 'fuse';
            job.fuse = FUSE;
            setCarried(null);
            planted.position.set(job.to.x, 0.05, job.to.z);
            planted.visible = true;
            say(`Device armed! Get away – ${FUSE} seconds!`);
            sounds.arm();
          } else {
            wallet.add(job.pay);
            say(`${job.kind === 'pizza' ? 'Pizza delivered' : 'Package delivered'}! +€${job.pay}`);
            sounds.cash();
            finish();
          }
        }
      } else if (job.step === 'fuse') {
        const before = job.fuse;
        job.fuse -= dt;
        if (Math.ceil(job.fuse) !== Math.ceil(before) && job.fuse > 0) sounds.tick(job.fuse < 3);
        if (job.fuse <= 0) {
          explode(job.to);
          const away = Math.hypot(focus.x - job.to.x, focus.z - job.to.z);
          if (away >= SAFE_DISTANCE) {
            wallet.add(job.pay);
            say(`BOOM! Job done. +€${job.pay}`);
            sounds.cash(0.9);
          } else {
            say(`BOOM! You were too close (${Math.round(away)} m) – no pay.`);
          }
          finish();
        }
      }
    }

    // Beacon on the current target, gently pulsing
    if (job && job.step !== 'fuse') {
      const target = job.step === 'pickup' ? job.from : job.to;
      beacon.visible = true;
      beacon.position.set(target.x, 0, target.z);
      beamMat.color.setHex(KINDS[job.kind].color);
      ringMat.color.setHex(KINDS[job.kind].color);
      const t = performance.now() / 1000;
      // The beam fades out up close, so it doesn't swallow whoever stands in it
      const near = THREE.MathUtils.clamp((Math.hypot(focus.x - target.x, focus.z - target.z) - 4) / 8, 0, 1);
      beamMat.opacity = (0.16 + 0.08 * Math.sin(t * 3)) * near;
      ring.scale.setScalar(1 + 0.05 * Math.sin(t * 4));
    } else {
      beacon.visible = false;
    }
    // The planted device's light blinks faster as it counts down
    if (planted.visible && job?.step === 'fuse') {
      const rate = job.fuse < 3 ? 8 : 3;
      planted.userData.light.material.color.setHex(Math.sin(performance.now() / 1000 * rate * Math.PI) > 0 ? 0xff2010 : 0x300000);
    }

    const prompt = canTalk === 'chef' ? 'F – ask the chef for the pizza' : canTalk === 'gangster' ? 'F – talk to the gangster'
      : needWalk ? 'Get off the moped (E) to talk' : '';
    ui.render({ job, focus, message: messageTime > 0 ? message : '', prompt });
  }

  // ---- Explosion: flash, fireball, smoke, a scorch mark, and a boom ----
  function explode(at) {
    planted.visible = false;
    sounds.boom();
    const group = new THREE.Group();
    group.position.set(at.x, 0, at.z);
    scene.add(group);
    const light = new THREE.PointLight(0xffa040, 600, 80, 1.5);
    light.position.y = 3;
    group.add(light);
    const fireMat = new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 1, depthWrite: false });
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), fireMat);
    fire.position.y = 1.5;
    group.add(fire);
    const smoke = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x2a2826, transparent: true, opacity: 0, depthWrite: false, roughness: 1 }));
      m.position.set((Math.random() - 0.5) * 4, 1 + Math.random() * 2, (Math.random() - 0.5) * 4);
      m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 3, 3 + Math.random() * 4, (Math.random() - 0.5) * 3);
      group.add(m);
      smoke.push(m);
    }
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(4.5, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
      color: 0x0d0b09, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8,
    }));
    scorch.position.set(at.x, 0.07, at.z);
    scene.add(scorch); // stays
    blasts.push({ group, light, fire, fireMat, smoke, t: 0 });
  }

  function updateBlasts(dt) {
    for (let i = blasts.length - 1; i >= 0; i--) {
      const b = blasts[i];
      b.t += dt;
      const t = b.t;
      b.light.intensity = 600 * Math.exp(-t * 4);
      const grow = Math.min(1, t / 0.5);
      b.fire.scale.setScalar(1 + 7 * Math.sqrt(grow));
      b.fireMat.opacity = Math.max(0, 1 - t / 0.9);
      b.fireMat.color.setHSL(0.09 - 0.05 * grow, 1, 0.6 - 0.2 * grow);
      for (const s of b.smoke) {
        s.position.addScaledVector(s.userData.v, dt);
        s.userData.v.multiplyScalar(Math.exp(-dt * 0.8));
        s.scale.setScalar(1.5 + t * 1.8);
        s.material.opacity = Math.min(0.75, t * 2) * Math.max(0, 1 - t / 6);
      }
      if (t > 6.5) {
        scene.remove(b.group);
        blasts.splice(i, 1);
      }
    }
  }

  return {
    update, accept, cancel, interact,
    get offers() { return offers; },
    get job() { return job; },
    // The current target, for the map: { x, z, color } or null
    get target() {
      if (!job) return null;
      const t = job.step === 'pickup' ? job.from : job.to;
      return { x: t.x, z: t.z, color: KINDS[job.kind].color };
    },
    kinds: KINDS,
  };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A random spot on a sidewalk, away from crossings and the edge of the world
function randomSpot() {
  const edge = WORLD_SIZE / 2 - 15;
  const sign = Math.random() < 0.5 ? -1 : 1;
  const side = sign * (ROAD_WIDTH / 2 + 1.7); // toward the back of the sidewalk
  for (;;) {
    const t = (Math.random() * 2 - 1) * edge;
    if (Math.random() < 0.5) {
      const x = STREETS_X[Math.floor(Math.random() * STREETS_X.length)];
      if (STREETS_Z.some((z) => Math.abs(t - z) < 14)) continue;
      return { x: x + side, z: t, yaw: Math.atan2(-sign, 0) }; // facing the road
    }
    const z = STREETS_Z[Math.floor(Math.random() * STREETS_Z.length)];
    if (STREETS_X.some((x) => Math.abs(t - x) < 14)) continue;
    return { x: t, z: z + side, yaw: Math.atan2(0, -sign) };
  }
}

function makeBox(w, h, d, color, tape) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  box.castShadow = true;
  g.add(box);
  const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.005, h + 0.005, 0.05), new THREE.MeshStandardMaterial({ color: tape, roughness: 0.6 }));
  g.add(band);
  return g;
}

function makeBomb() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.24), new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.6 }));
  body.position.y = 0.1;
  body.castShadow = true;
  g.add(body);
  for (const [x, c] of [[-0.08, 0xc62a20], [0, 0x2a6fc9], [0.08, 0xf2c230]]) { // wires
    const wire = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 12, Math.PI), new THREE.MeshStandardMaterial({ color: c }));
    wire.position.set(x, 0.2, 0);
    wire.rotation.y = Math.PI / 2;
    g.add(wire);
  }
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2010 }));
  light.position.set(0.12, 0.21, 0.08);
  g.add(light);
  g.userData.light = light;
  return g;
}

// ---- Sounds ----------------------------------------------------------------------------------
function createSounds() {
  let ctx = null;
  const ready = () => (ctx ??= new AudioContext());
  addEventListener('keydown', ready, { once: true });
  const tone = (freq, at, len, type = 'sine', gain = 0.1) => {
    const c = ready();
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.05);
  };
  return {
    ping: () => { tone(880, 0, 0.12); tone(1320, 0.1, 0.18); },
    cash: (v = 0.1) => { tone(1046, 0, 0.1, 'triangle', v); tone(1318, 0.08, 0.1, 'triangle', v); tone(1568, 0.16, 0.25, 'triangle', v); },
    fail: () => { tone(330, 0, 0.25, 'sawtooth', 0.06); tone(220, 0.2, 0.4, 'sawtooth', 0.06); },
    arm: () => { tone(1400, 0, 0.08, 'square', 0.05); tone(1400, 0.12, 0.08, 'square', 0.05); },
    tick: (fast) => tone(fast ? 1800 : 1200, 0, 0.05, 'square', 0.05),
    boom() {
      const c = ready();
      const len = 2.5;
      const buffer = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
      const d = buffer.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 2.2);
      const src = c.createBufferSource();
      src.buffer = buffer;
      const low = c.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.setValueAtTime(1800, c.currentTime);
      low.frequency.exponentialRampToValueAtTime(120, c.currentTime + 1.5);
      const g = c.createGain();
      g.gain.value = 1.2;
      src.connect(low).connect(g).connect(c.destination);
      src.start();
      // The thump
      const o = c.createOscillator();
      const og = c.createGain();
      o.frequency.setValueAtTime(90, c.currentTime);
      o.frequency.exponentialRampToValueAtTime(30, c.currentTime + 0.8);
      og.gain.setValueAtTime(0.9, c.currentTime);
      og.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 1.2);
      o.connect(og).connect(c.destination);
      o.start();
      o.stop(c.currentTime + 1.3);
    },
  };
}

// ---- The job tracker in the bottom-left corner -----------------------------------------------
function createTracker() {
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', left: '12px', bottom: '24px', minWidth: '210px', padding: '9px 12px', borderRadius: '8px',
    background: 'rgba(12,14,20,0.82)', color: '#fff', font: '13px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
    boxShadow: '0 4px 14px rgba(0,0,0,0.35)',
  });
  const note = document.createElement('div');
  Object.assign(note.style, {
    position: 'fixed', top: '100px', left: '50%', transform: 'translateX(-50%)', padding: '8px 16px', borderRadius: '6px',
    background: 'rgba(20,10,10,0.78)', color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
  });
  const ask = document.createElement('div');
  Object.assign(ask.style, {
    position: 'fixed', bottom: '86px', left: '50%', transform: 'translateX(-50%)', padding: '7px 14px', borderRadius: '6px',
    background: 'rgba(40,10,10,0.9)', color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
    whiteSpace: 'nowrap',
  });
  document.body.append(box, note, ask);
  const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
  let last = '';
  return {
    render({ job, focus, message, prompt }) {
      ask.textContent = prompt;
      ask.style.display = prompt ? 'block' : 'none';
      note.textContent = message;
      note.style.display = message ? 'block' : 'none';
      let html = '';
      if (job) {
        const k = KINDS[job.kind];
        const color = `#${k.color.toString(16).padStart(6, '0')}`;
        if (job.step === 'fuse') {
          html = `<div style="font-weight:700;color:${color}">${k.title}</div>
            <div style="font-size:22px;font-weight:800;margin-top:2px">💣 ${Math.max(0, job.fuse).toFixed(1)} s</div>
            <div style="opacity:.8">Get at least ${SAFE_DISTANCE} m away!</div>`;
        } else {
          const t = job.step === 'pickup' ? job.from : job.to;
          const dx = t.x - focus.x;
          const dz = t.z - focus.z;
          const d = Math.hypot(dx, dz);
          // Compass direction on the map: north is -z, up on the screen
          const dir = arrows[Math.round(((Math.atan2(dx, -dz) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
          html = `<div style="font-weight:700;color:${color}">${k.title} · €${job.pay}</div>
            <div style="margin-top:2px">${job.step === 'pickup' ? k.pickup : k.dropoff}</div>
            <div style="opacity:.85;margin-top:2px">${dir} ${Math.round(d)} m${job.timeLeft !== null && job.step === 'dropoff'
              ? ` · <span style="color:${job.timeLeft < 10 ? '#ff6b5b' : '#fff'}">⏱ ${Math.ceil(job.timeLeft)} s</span>` : ''}</div>`;
        }
      }
      if (html !== last) {
        box.innerHTML = html;
        last = html;
      }
      box.style.display = html ? 'block' : 'none';
    },
  };
}
