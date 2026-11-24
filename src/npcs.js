import * as THREE from 'three';
import { createPerson } from './person.js';
import { ROAD_WIDTH, SIDEWALK_WIDTH, STREETS_X, STREETS_Z } from './config.js';

// People walking around town on the sidewalks. Each one walks from street corner to street
// corner, then picks a new way (now and then over a zebra crossing). Walk up to someone and
// press F to talk: they stop, turn to you and say something (a speech bubble over their
// head); F again for the next line. Ride into one on the moped and they go down, then get
// up and tell you what they think of you.
//
// Only COUNT people exist; anyone far from you is moved to a sidewalk some way off, so the
// town around you always has people in it.
//
// createNpcs(scene, { heightAt }) → { update(dt, focus, personPos, walking, bike, camera,
// person), interact(), people }

const COUNT = 18;
const WALK_OFFSET = ROAD_WIDTH / 2 + SIDEWALK_WIDTH * 0.62; // m from a road's middle to where people walk
const TALK_REACH = 2.3; // m
const KEEP = 140; // m: further than this from you and they're moved
const ANIMATE = 70; // m: closer than this they're animated (and shown)

const NAMES = ['Matti', 'Jari', 'Pekka', 'Teemu', 'Juha', 'Mikko', 'Sami', 'Ville', 'Eino', 'Veikko', 'Olavi', 'Aino', 'Liisa',
  'Sanna', 'Riikka', 'Tuula', 'Kaarina', 'Irma', 'Raili', 'Olga', 'Dmitri', 'Niko', 'Jonne', 'Henna', 'Tiina'];

// Kinds of people: how they look, how fast they walk, and what they talk about. Each talk
// is a short conversation (one line per F).
const KINDS = {
  kid: {
    look: () => ({ shirt: pick([0x1d1d22, 0x6b1f2a, 0x2a4d7a, 0x3d5a2a, 0x7a7a80]), pants: pick([0x1a1a1e, 0x3a3f4a, 0x2f3f5c]),
      shoes: pick([0xf2f2f2, 0x1a1a1a, 0xd23a2a]), size: 1.0 }),
    speed: [1.4, 1.8],
    cap: 0.5,
    talks: [
      ['Nice moped. What\'s in it, a 70 kit?', 'Mine does 80 down the hill by the S-market. Downhill. With wind.'],
      ['You been to the dirt jumps south of the crossroads?', 'Jonne tried a whip there last week. He\'s still limping.'],
      ['There\'s nothing to do in this town except ride.', 'And they won\'t let us out. So we ride.'],
      ['Don\'t tell anyone, but the bike shop fits bored cylinders if you pay cash.', 'Cops can\'t tell the difference anyway.'],
      ['Got a smoke?', '…No? Whatever.'],
      ['Heard the guys in black hoodies pay good money for runs.', 'Not that I\'d know anything about that.'],
    ],
  },
  elder: {
    look: () => ({ shirt: pick([0x6b5a44, 0x4a4a52, 0x7a6a5a, 0x3d4a3d]), pants: pick([0x3a3a3a, 0x4a3f33, 0x55524a]),
      hair: pick([0xcfcfcf, 0xa8a8a8, 0xe8e8e8]), shoes: 0x2a2018, size: 1.04 }),
    speed: [0.8, 1.1],
    cap: 0.4,
    talks: [
      ['Kaarenlathi. Finnish town, Russian forest all around.', 'After the war they let us keep it. Nobody ever told us why.', 'My theory? They forgot we were here.'],
      ['These young ones and their mopeds. All night, brrrap brrrap.', 'In my day we had one moped for the whole street. And we were grateful.'],
      ['I applied to visit my sister in Oulu.', 'Eleven years ago. Still waiting for the papers.'],
      ['Rain again. It\'s always raining here.', 'Even the weather can\'t get out of this town.'],
      ['Don\'t go near the fence, son.', 'The forest on the other side is not ours.'],
      ['The S-market raised the price of coffee again.', 'Criminals, the lot of them. And I mean the real ones too.'],
    ],
  },
  worker: {
    look: () => ({ shirt: pick([0xd8d4c8, 0x3b6fd8, 0x2f3338, 0x8a2a2a, 0x2a6b5a, 0xc9a23a]), pants: pick([0x2f3f5c, 0x22252a, 0x4a4a52]),
      shoes: pick([0x1a1a1a, 0x4a3020, 0xf2f2f2]), size: 1.08 }),
    speed: [1.2, 1.5],
    cap: 0.15,
    talks: [
      ['Sorry, I\'m in a hurry. Shift starts in ten.', 'Well, it\'s not like I can be late for a bus out of town.'],
      ['Watch your back after dark around here.', 'Someone\'s been planting things. Things that go boom.'],
      ['Hey, you\'re the one doing pizza deliveries?', 'Tell the chef his kebab pizza changed my life.'],
      ['Broker on the east side is selling a penthouse in the tower.', 'Thirty grand. Who in this town has thirty grand? Honestly.'],
      ['Moi!', 'Nice weather, huh? …That was a joke.'],
      ['My cousin got permission to leave last year.', 'Sends postcards from Helsinki. I don\'t read them anymore.'],
    ],
  },
  babushka: {
    look: () => ({ shirt: pick([0x5a2a4a, 0x2a3a5a, 0x6b3a2a]), pants: pick([0x3a2a33, 0x2a2a2a]), hair: 0x8a8a8a, shoes: 0x2a2018, size: 0.98 }),
    speed: [0.7, 0.95],
    scarf: true,
    talks: [
      ['Privet… ah, you\'re Finnish. Hello, hello.', 'My husband came over from the other side in 1991. Best decision he ever made.'],
      ['You look thin. Do you eat?', 'Go to the S-market, buy some bread. And put it in your fridge, not on the floor.'],
      ['These boys on the corners in black…', 'Don\'t work for them, dear. Or if you do, don\'t tell me.'],
      ['Thirty years I\'ve lived here.', 'Thirty years of rain. I miss the sun in Petrozavodsk.'],
    ],
  },
};
const KIND_WEIGHTS = [['kid', 4], ['worker', 4], ['elder', 2], ['babushka', 1.5]];
const HIT_LINES = ['Ouch! Watch where you\'re going!', 'Are you blind?! Idiot!', 'Hey! Mopo-idiootti!', 'My hip! You\'ll pay for this!',
  'Perkele! Learn to ride!'];
const BYE = ['Okay, see you around.', 'Moi moi.', 'Take care. Watch out for the hoodies.', 'Anyway, I have to go.'];
const SKINS = [0xf1c27d, 0xe0b48c, 0xffdbac, 0xc68642, 0x8d5524, 0xf6d1b0];
const HAIRS = [0x3b2a1a, 0x15100c, 0x6b4a2a, 0xc9a25a, 0x8a3a1a, 0x2b1d14];

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}
function pickKind() {
  let r = Math.random() * KIND_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  for (const [k, w] of KIND_WEIGHTS) if ((r -= w) < 0) return k;
  return 'worker';
}
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---- The sidewalk network: every street corner is a node ----
// A node is a corner of the crossing of STREETS_X[i] and STREETS_Z[j], on side sx, sz (±1).
function cornerPos(n) {
  return { x: STREETS_X[n.i] + n.sx * WALK_OFFSET, z: STREETS_Z[n.j] + n.sz * WALK_OFFSET };
}
function neighbors(n, crossings = true) {
  const out = [];
  const nx = STREETS_X.length, nz = STREETS_Z.length;
  if (n.sx > 0 && n.i + 1 < nx) out.push({ i: n.i + 1, j: n.j, sx: -1, sz: n.sz });
  if (n.sx < 0 && n.i > 0) out.push({ i: n.i - 1, j: n.j, sx: 1, sz: n.sz });
  if (n.sz > 0 && n.j + 1 < nz) out.push({ i: n.i, j: n.j + 1, sx: n.sx, sz: -1 });
  if (n.sz < 0 && n.j > 0) out.push({ i: n.i, j: n.j - 1, sx: n.sx, sz: 1 });
  if (crossings) {
    out.push({ i: n.i, j: n.j, sx: -n.sx, sz: n.sz, crossing: true });
    out.push({ i: n.i, j: n.j, sx: n.sx, sz: -n.sz, crossing: true });
  }
  return out;
}
const same = (a, b) => a && b && a.i === b.i && a.j === b.j && a.sx === b.sx && a.sz === b.sz;

export function createNpcs(scene, { heightAt }) {
  const people = [];
  const ui = createUi();

  function dress(kind) {
    const k = KINDS[kind];
    const look = { skin: pick(SKINS), hair: pick(HAIRS), ...k.look() };
    const body = createPerson(look);
    const head = body.userData.head;
    if (k.cap && Math.random() < k.cap) {
      const capMat = new THREE.MeshStandardMaterial({ color: pick([0x111113, 0x8a1a1a, 0x1d3557, 0xe8e8e8]), roughness: 0.7 });
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.122, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
      cap.position.set(0, 0.17, 0);
      head.add(cap);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.015, 0.12), capMat);
      brim.position.set(0, 0.18, 0.13);
      head.add(brim);
    }
    if (k.scarf) { // a headscarf
      const scarf = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
        new THREE.MeshStandardMaterial({ color: pick([0x8a2a3a, 0x3a5a8a, 0x6b6b2a, 0xb07a3a]), roughness: 0.95 }));
      scarf.position.set(0, 0.1, -0.015);
      scarf.rotation.x = -0.25;
      head.add(scarf);
    }
    body.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return body;
  }

  // Put someone on a random sidewalk between minD and maxD m from `around`
  function place(npc, around, minD, maxD) {
    for (let tries = 0; tries < 60; tries++) {
      const from = {
        i: Math.floor(Math.random() * STREETS_X.length), j: Math.floor(Math.random() * STREETS_Z.length),
        sx: Math.random() < 0.5 ? -1 : 1, sz: Math.random() < 0.5 ? -1 : 1,
      };
      const options = neighbors(from, false);
      if (!options.length) continue;
      const to = pick(options);
      const a = cornerPos(from), b = cornerPos(to);
      const t = Math.random();
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      const d = Math.hypot(x - around.x, z - around.z);
      if (d < minD || d > maxD) continue;
      Object.assign(npc, { from, to, a, b });
      npc.body.position.set(x, heightAt(x, z), z);
      npc.body.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      return true;
    }
    return false;
  }

  function nextLeg(npc) {
    let options = neighbors(npc.to);
    // Crossings now and then; don't turn straight back unless it's a dead end
    options = options.filter((o) => !o.crossing || Math.random() < 0.25);
    const forward = options.filter((o) => !same(o, npc.from));
    if (forward.length) options = forward;
    if (!options.length) options = neighbors(npc.to, false);
    const next = pick(options);
    npc.from = npc.to;
    npc.to = next;
    npc.a = cornerPos(npc.from);
    npc.b = cornerPos(npc.to);
    npc.wait = next.crossing ? Math.random() * 1.5 : 0; // look both ways
  }

  function spawn(around, minD, maxD) {
    const kind = pickKind();
    const k = KINDS[kind];
    const npc = {
      kind, name: pick(NAMES), body: dress(kind),
      speed: k.speed[0] + Math.random() * (k.speed[1] - k.speed[0]),
      talk: null, line: 0, talkTimer: 0, said: '', sayTimer: 0, down: 0, wait: 0, convo: Math.floor(Math.random() * k.talks.length),
    };
    scene.add(npc.body);
    if (!place(npc, around, minD, maxD)) place(npc, around, 0, 1e9);
    people.push(npc);
    return npc;
  }

  let started = false;
  let canTalk = null;
  const head = new THREE.Vector3();
  const projected = new THREE.Vector3();

  function say(npc, text, time = 4) {
    npc.said = text;
    npc.sayTimer = time;
  }

  function update(dt, focus, personPos, walking, bike, camera, person) {
    if (!started) {
      started = true;
      for (let i = 0; i < COUNT; i++) spawn(focus, 8, KEEP * 0.9);
    }
    canTalk = null;
    let bestTalk = TALK_REACH;
    const bikeSpeed = bike ? Math.abs(bike.state.speed) : 0;
    const bikePos = bike?.object.position;

    for (const npc of people) {
      const p = npc.body.position;
      const toFocus = Math.hypot(p.x - focus.x, p.z - focus.z);
      // Too far away: move them to a sidewalk nearer you (but out of sight)
      if (toFocus > KEEP && !npc.talk) {
        place(npc, focus, 60, KEEP * 0.9);
        npc.down = 0;
        npc.body.rotation.x = 0;
        continue;
      }
      const near = toFocus < ANIMATE;
      npc.body.visible = near;
      npc.sayTimer = Math.max(0, npc.sayTimer - dt);
      if (!near) {
        walk(npc, dt);
        continue;
      }

      // Hit by the moped: down for a few seconds, then up and angry
      if (!npc.down && bikePos && bikeSpeed > 3 && Math.hypot(p.x - bikePos.x, p.z - bikePos.z) < 1.0) {
        npc.down = 3.5;
        npc.talk = null;
        npc.fallYaw = Math.atan2(bikePos.x - p.x, bikePos.z - p.z); // facing the bike, knocked over backwards
        say(npc, '', 0);
      }
      if (npc.down > 0) {
        npc.down -= dt;
        npc.body.rotation.set(0, npc.fallYaw, 0);
        const lying = npc.down > 0.6 ? 1 : Math.max(0, npc.down / 0.6);
        npc.body.rotateX(-Math.PI / 2 * Math.min(1, (3.5 - npc.down) * 6) * lying);
        npc.body.userData.animate(dt, 0, npc.down > 0.6 ? { lie: true } : null);
        if (npc.down <= 0) {
          npc.down = 0;
          npc.body.rotation.set(0, npc.fallYaw, 0);
          say(npc, pick(HIT_LINES), 3.5);
          npc.talkTimer = 3; // stands there shouting a moment
        }
        continue;
      }

      // Talking (or just been hit): stand still and face you
      const dPerson = Math.hypot(p.x - personPos.x, p.z - personPos.z);
      if (npc.talk && (dPerson > 5 || !walking)) npc.talk = null; // you walked off
      if (npc.talk || npc.talkTimer > 0) {
        npc.talkTimer = Math.max(0, npc.talkTimer - dt);
        const want = Math.atan2(personPos.x - p.x, personPos.z - p.z);
        npc.body.rotation.y += wrap(want - npc.body.rotation.y) * Math.min(1, dt * 5);
        npc.body.userData.animate(dt, 0);
      } else {
        walk(npc, dt);
        npc.body.userData.animate(dt, npc.wait > 0 ? 0 : npc.speed);
      }
      // Look at you when you're close
      const h = npc.body.userData.head;
      const look = dPerson < 6 ? THREE.MathUtils.clamp(wrap(Math.atan2(personPos.x - p.x, personPos.z - p.z) - npc.body.rotation.y), -1.1, 1.1) : 0;
      h.rotation.y += (look - h.rotation.y) * Math.min(1, dt * 4);

      // Don't walk through people: push you out of them
      if (walking && person && dPerson < 0.6 && dPerson > 0.001) {
        const push = (0.6 - dPerson) / dPerson;
        person.position.x += (personPos.x - p.x) * push;
        person.position.z += (personPos.z - p.z) * push;
      }
      if (walking && dPerson < bestTalk) {
        bestTalk = dPerson;
        canTalk = npc;
      }
    }

    // Speech bubbles over heads, and the prompt
    let bubbles = [];
    if (camera) {
      for (const npc of people) {
        if (!npc.sayTimer || !npc.said || !npc.body.visible) continue;
        npc.body.userData.head.getWorldPosition(head);
        projected.copy(head).setY(head.y + 0.45).project(camera);
        if (projected.z > 1) continue;
        bubbles.push({ x: (projected.x + 1) / 2 * innerWidth, y: (1 - projected.y) / 2 * innerHeight, name: npc.name, text: npc.said });
      }
    }
    let prompt = '';
    if (canTalk) prompt = canTalk.talk ? (canTalk.line < canTalk.talk.length ? 'F – keep talking' : 'F – say bye')
      : `F – talk to ${canTalk.name}`;
    ui.render(prompt, bubbles);
  }

  function walk(npc, dt) {
    if (npc.wait > 0) {
      npc.wait -= dt;
      return;
    }
    const p = npc.body.position;
    const dx = npc.b.x - p.x, dz = npc.b.z - p.z;
    const d = Math.hypot(dx, dz);
    const step = npc.speed * dt;
    if (d <= step) {
      p.x = npc.b.x;
      p.z = npc.b.z;
      nextLeg(npc);
    } else {
      p.x += (dx / d) * step;
      p.z += (dz / d) * step;
      const want = Math.atan2(dx, dz);
      npc.body.rotation.y += wrap(want - npc.body.rotation.y) * Math.min(1, dt * 6);
    }
    p.y = heightAt(p.x, p.z);
  }

  // F next to someone: start talking, or the next line, or bye. Returns true if used.
  function interact() {
    const npc = canTalk;
    if (!npc || npc.down) return false;
    if (!npc.talk) {
      const talks = KINDS[npc.kind].talks;
      npc.talk = talks[npc.convo % talks.length];
      npc.convo++; // next time, something else
      npc.line = 0;
    }
    if (npc.line < npc.talk.length) {
      say(npc, npc.talk[npc.line++], 7);
    } else {
      say(npc, pick(BYE), 2.5);
      npc.talk = null;
      npc.talkTimer = 1.5; // a moment before walking on
    }
    return true;
  }

  return { update, interact, people };
}

// ---- Screen: the talk prompt and speech bubbles ----
function createUi() {
  const prompt = document.createElement('div');
  Object.assign(prompt.style, {
    position: 'fixed', bottom: '86px', left: '50%', transform: 'translateX(-50%)', padding: '7px 14px', borderRadius: '6px',
    background: 'rgba(30,40,55,0.92)', color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
    whiteSpace: 'nowrap',
  });
  const layer = document.createElement('div');
  Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '5' });
  document.body.append(prompt, layer);
  const pool = [];
  return {
    render(p, bubbles) {
      prompt.textContent = p;
      prompt.style.display = p ? 'block' : 'none';
      while (pool.length < bubbles.length) {
        const b = document.createElement('div');
        Object.assign(b.style, {
          position: 'absolute', transform: 'translate(-50%, -100%)', maxWidth: '260px', padding: '7px 11px', borderRadius: '12px',
          background: 'rgba(255,255,255,0.95)', color: '#1a1a1a', font: '14px/1.35 system-ui, sans-serif',
          boxShadow: '0 3px 12px rgba(0,0,0,0.35)', textAlign: 'left', width: 'max-content',
        });
        b.innerHTML = '<b style="display:block;font-size:12px;color:#1d3557"></b><span></span>';
        layer.appendChild(b);
        pool.push(b);
      }
      pool.forEach((b, i) => {
        const data = bubbles[i];
        b.style.display = data ? 'block' : 'none';
        if (!data) return;
        b.style.left = `${data.x}px`;
        b.style.top = `${data.y}px`;
        if (b.firstChild.textContent !== data.name) b.firstChild.textContent = data.name;
        if (b.lastChild.textContent !== data.text) b.lastChild.textContent = data.text;
      });
    },
  };
}
