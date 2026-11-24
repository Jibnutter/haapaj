import * as THREE from 'three';
import { createPerson } from './person.js';
import { createMoped } from './moped.js';
import { WORLD_SIZE } from './config.js';
import { pushOut } from './collision.js';
import { createEngineSound } from './engine-sound.js';
import { createGarageMenu } from './garage-menu.js';
import { BIKES } from './bikes.js';
import { createShop } from './shop.js';
import { createBackpack } from './backpack.js';
import { createFootsteps } from './footsteps.js';

const WALK_SPEED = 4; // m/s
const RUN_SPEED = 8; // m/s, hold Shift
const TURN_RATE = 12; // how quickly the person turns to face the walking direction
const UP = new THREE.Vector3(0, 1, 0);
const MOUNT_DISTANCE = 2.2; // how close you must be to get on the bike
const PERSON_RADIUS = 0.35; // m, for bumping into buildings
const GRAVITY = 14;
const CRASH_RESET_TIME = 3; // s before you're put back on the bike after a crash
const SOUND_GEARING_SPEED = 25; // m/s, the top speed the engine sound's gearbox is tuned for
const SAVED_BIKE_KEY = 'haapajarvi.bike';
// Where you start: in front of home (the apartment door is at x -28, z -12, facing the
// street), the moped parked beside you, nose toward the street. You face the moped.
export const SPAWN = {
  person: { x: -28, z: -9.6, yaw: Math.atan2(2.6, 0.4) },
  bike: { x: -25.4, z: -9.2, yaw: Math.PI / 2 },
};

// The player: a person you walk around with, who can ride the bike.
//
// On foot:     WASD / arrows walk relative to the camera, Shift runs, E gets on the bike,
//              F takes a product / pays in the S-market (shop.js), and stocks or opens the
//              fridge at home (apartment.js). G eats the food you hold.
// On the bike: W throttle, S brake (and paddle backwards when stopped), A/D steer,
//              ↑/↓ shift your weight forward/back (wheelies, stoppies, pitch in the air),
//              ←/→ whip the bike sideways in the air (straighten it before you land!),
//              R resets the bike, E gets off when stopped.
// Riding into the bike shop's garage opens a menu where you pick which moped to ride.
// world: { heightAt, surfaceAt, colliders } from createWorld.
export function createPlayer(scene, camera, world) {
  // Start at home (Koti): outside the apartment's front door, with the bike parked next
  // to you. SPAWN is also where main.js points the camera when you press Play.
  const person = createPerson();
  person.position.set(SPAWN.person.x, 0, SPAWN.person.z);
  person.rotation.y = SPAWN.person.yaw;
  scene.add(person);

  const bike = createMoped(world);
  scene.add(bike.object);
  bike.placeAt(SPAWN.bike.x, SPAWN.bike.z, SPAWN.bike.yaw);
  bike.setBike(loadSavedBike() ?? bike.bike.id);

  // Garage: opens when you ride in, and again only after you've ridden out
  const garage = world.garage;
  let garageArmed = true;
  const garageMenu = createGarageMenu({
    onPreview: (id) => bike.setBike(id),
    onClose: (id) => {
      bike.setBike(id);
      saveBike(id);
    },
  });

  let mode = 'walking'; // 'walking' | 'riding' | 'crashed'
  let firstPerson = false;
  const ragdoll = { velocity: new THREE.Vector3(), spin: 0 };

  const keys = new Set();
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (garageMenu.handleKey(e.code)) {
      e.preventDefault();
      return;
    }
    if (e.repeat) return;
    if (e.code === 'KeyE' && mode !== 'sitting') toggleRide();
    if (e.code === 'KeyF' && world.realEstate?.interact(seating)) return; // broker, elevator
    if (e.code === 'KeyF' && world.jobs?.interact()) return; // talking to a job contact
    if (e.code === 'KeyF' && world.drugstore?.interact()) return; // the pharmacist
    if (e.code === 'KeyF' && world.npcs?.interact()) return; // talking to people on the street
    if (e.code === 'KeyF' && !world.apartment.interact(backpack, seating)) shop.interact(person);
    if (e.code === 'KeyG') world.apartment.eat(); // eat what you hold (also at the fridge, where F puts it back)
    if (e.code === 'KeyR' && mode !== 'walking') resetBike();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const hud = createHud();
  const footsteps = createFootsteps();
  let stride = 0; // m walked since the last footstep
  const backpack = createBackpack(); // Q
  const shop = createShop(scene, world.smarket, camera, backpack);
  world.colliders.push(...shop.colliders); // the clerk
  const sound = createEngineSound();
  const cameraPos = new THREE.Vector3();

  const pressed = (...codes) => codes.some((c) => keys.has(c));
  const forward = new THREE.Vector3();
  const side = new THREE.Vector3();
  const move = new THREE.Vector3();

  // Standing on an upper floor (the skyscraper penthouse): your floor height, else null
  let floorY = null;

  function nearBike() {
    if (floorY !== null) return false; // the bike is down on the street
    const dx = person.position.x - bike.object.position.x;
    const dz = person.position.z - bike.object.position.z;
    return Math.hypot(dx, dz) < MOUNT_DISTANCE;
  }

  function sitOnBike() {
    bike.seat.add(person);
    person.position.set(0, 0, 0);
    person.rotation.set(0, 0, 0);
  }

  function toggleRide() {
    if (mode === 'walking' && nearBike() && !bike.state.crashed) {
      mode = 'riding';
      sitOnBike();
    } else if (mode === 'riding') {
      // Only get off when (almost) stopped and on the ground
      if (Math.abs(bike.state.speed) > 1.5 || bike.state.airborne) return;
      mode = 'walking';
      bike.state.speed = 0;
      scene.add(person);
      // Step off to the left side of the bike
      const yaw = bike.object.rotation.y;
      side.set(Math.cos(yaw), 0, -Math.sin(yaw));
      person.position.copy(bike.object.position).addScaledVector(side, 0.9);
      pushOut(person.position, PERSON_RADIUS, world.colliders);
      person.position.y = world.heightAt(person.position.x, person.position.z);
      person.rotation.set(0, yaw, 0);
    }
  }

  // Throw the rider off the bike
  function ejectRider() {
    mode = 'crashed';
    scene.attach(person); // keeps its current place in the world
    person.rotation.set(0, bike.object.rotation.y, 0);
    ragdoll.velocity.copy(bike.velocity).multiplyScalar(0.8);
    ragdoll.velocity.y = Math.max(ragdoll.velocity.y, 0) + 3;
    ragdoll.spin = 4 + Math.abs(bike.state.speed) * 0.4;
  }

  // Put the bike back on its wheels where it is, with the rider on it
  function resetBike() {
    const p = bike.object.position.clone();
    pushOut(p, 1, world.colliders);
    bike.placeAt(p.x, p.z, bike.object.rotation.y);
    mode = 'riding';
    sitOnBike();
  }

  // Walking is relative to the camera: W walks away from the camera, A/D strafe
  // left/right on screen, and the person turns to face where they walk.
  function updateWalking(dt) {
    const x = (pressed('KeyD', 'ArrowRight') ? 1 : 0) - (pressed('KeyA', 'ArrowLeft') ? 1 : 0);
    const z = (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0);

    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    side.crossVectors(forward, UP);

    move.set(0, 0, 0).addScaledVector(forward, z).addScaledVector(side, x);
    let speed = 0;
    const fromX = person.position.x;
    const fromZ = person.position.z;
    if (move.lengthSq() > 0) {
      move.normalize();
      speed = pressed('ShiftLeft', 'ShiftRight') ? RUN_SPEED : WALK_SPEED;
      person.position.addScaledVector(move, speed * dt);
      pushOut(person.position, PERSON_RADIUS, world.colliders);

      // Stay inside the world
      const limit = WORLD_SIZE / 2 - 1;
      person.position.x = THREE.MathUtils.clamp(person.position.x, -limit, limit);
      person.position.z = THREE.MathUtils.clamp(person.position.z, -limit, limit);

      // Turn smoothly to face the walking direction (first person: see below)
      const targetYaw = Math.atan2(move.x, move.z);
      let diff = targetYaw - person.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      person.rotation.y += diff * (1 - Math.exp(-dt * TURN_RATE));
    }

    // In first person the body faces where you look, so the camera in its head points the same way
    if (firstPerson) person.rotation.y = Math.atan2(forward.x, forward.z);

    person.position.y = floorY ?? world.heightAt(person.position.x, person.position.z);
    person.userData.animate(dt, speed);

    // Footsteps by the distance actually covered (walking into a wall makes no steps),
    // sounding like whatever is underfoot
    const moved = Math.hypot(person.position.x - fromX, person.position.z - fromZ);
    if (moved < 1e-4) {
      stride = Math.min(stride, 0.5); // the first step comes soon after you start
    } else {
      const running = speed > WALK_SPEED;
      stride += moved;
      const length = running ? 1.25 : 0.78;
      if (stride >= length) {
        stride -= length;
        footsteps.step(world.footMaterial(person.position.x, person.position.z, person.position.y), running ? 1 : 0.65);
      }
    }
  }

  function bikeInput() {
    return {
      throttle: pressed('KeyW') ? 1 : 0,
      brake: pressed('KeyS') ? 1 : 0,
      steer: (pressed('KeyA') ? 1 : 0) - (pressed('KeyD') ? 1 : 0),
      lean: (pressed('ArrowUp') ? 1 : 0) - (pressed('ArrowDown') ? 1 : 0),
      whip: (pressed('ArrowLeft') ? 1 : 0) - (pressed('ArrowRight') ? 1 : 0),
    };
  }

  // Sitting on a seat (the apartment's sofa). Any walking key or F gets you up.
  let sitSeat = null;
  const seating = {
    get sitting() { return mode === 'sitting'; },
    // Move to a spot on an upper floor (y) or back down to the ground (y = null)
    teleport(x, z, y = null, yaw = person.rotation.y) {
      floorY = y;
      person.position.set(x, y ?? world.heightAt(x, z), z);
      person.rotation.y = yaw;
    },
    get floorY() { return floorY; },
    get seat() { return sitSeat; },
    get position() { return person.position; },
    sit(seat) {
      mode = 'sitting';
      sitSeat = seat;
      if (seat.lie) {
        // On the back: turn first (yaw), then tip over backwards so the head points the
        // way the person faced and the face points up; raised so the back is on the bed
        person.rotation.order = 'YXZ';
        person.rotation.set(-Math.PI / 2, seat.yaw, 0);
        person.position.set(seat.x, seat.height + 0.14 * person.scale.y, seat.z);
      } else {
        person.position.set(seat.x, 0, seat.z);
        person.rotation.set(0, seat.yaw, 0);
      }
    },
    standUp({ x, z, yaw }) {
      mode = 'walking';
      sitSeat = null;
      person.rotation.order = 'XYZ';
      person.position.set(x, world.heightAt(x, z), z);
      person.rotation.set(0, yaw, 0);
    },
  };
  function updateSitting(dt) {
    person.userData.animate(dt, 0, sitSeat.lie ? { lie: true } : { sit: sitSeat.height });
    if (!sitSeat.busy && pressed('KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight')) {
      const yaw = sitSeat.yaw;
      if (sitSeat.lie) seating.standUp({ x: sitSeat.x - 0.95, z: sitSeat.z + 1.0, yaw: 0 }); // beside the mattress
      else seating.standUp({ x: sitSeat.x + Math.sin(yaw) * 0.8, z: sitSeat.z + Math.cos(yaw) * 0.8, yaw });
    }
  }

  // The rider moves their body with the lean input
  let riderLean = 0;
  function updateRider(dt, lean) {
    riderLean += (lean - riderLean) * (1 - Math.exp(-dt * 10));
    person.position.set(0, -person.userData.seatDrop, riderLean * 0.12);
    person.rotation.x = 0;
    // Hands always on the grips and feet on the pegs; leaning forward bends the back more
    const { grips, pegs } = bike.riderTargets();
    person.userData.animate(dt, 0, { grips, pegs, lean: riderLean * 0.3 });
  }

  // Tumble through the air, then slide to a stop lying on the ground
  function updateRagdoll(dt) {
    const p = person.position;
    ragdoll.velocity.y -= GRAVITY * dt;
    p.addScaledVector(ragdoll.velocity, dt);
    pushOut(p, PERSON_RADIUS, world.colliders);
    const ground = world.heightAt(p.x, p.z) + 0.15;
    if (p.y <= ground) {
      p.y = ground;
      ragdoll.velocity.y = 0;
      const friction = Math.exp(-dt * 3);
      ragdoll.velocity.x *= friction;
      ragdoll.velocity.z *= friction;
      ragdoll.spin *= Math.exp(-dt * 6);
      // Settle lying on the back
      person.rotation.x += (-Math.PI / 2 - person.rotation.x) * (1 - Math.exp(-dt * 6));
    }
    person.rotation.x -= ragdoll.spin * dt;
    person.userData.animate(dt, 0, { legs: -0.3, arms: -2.6, spread: 0.45 });
  }

  // Ride into the garage: park the bike on the display spot, facing out, and open the menu
  function checkGarage() {
    const inside = garage.inZone(bike.object.position);
    if (!inside) garageArmed = true;
    else if (garageArmed && mode === 'riding' && !bike.state.airborne) {
      garageArmed = false;
      bike.placeAt(garage.spot.x, garage.spot.z, garage.spot.yaw);
      garageMenu.open(bike.bike.id);
    }
  }

  let revving = false;
  function update(dt) {
    let input = null;
    revving = false;
    if (garageMenu.isOpen) {
      bike.update(dt); // parked while you choose
      updateRider(dt, 0);
    } else if (mode === 'riding') {
      input = bikeInput();
      // Brake + gas while slow: the brake stops and holds the bike, the clutch is in, and
      // the engine revs freely. Let go of the brake to launch. (Plain S at a standstill
      // paddles backwards, so while revving the brake only stops forward rolling and any
      // backward roll is stopped too.)
      revving = input.brake > 0 && input.throttle > 0 && Math.abs(bike.state.speed) < 4;
      if (revving && bike.state.speed < 0) bike.state.speed *= Math.exp(-dt * 10);
      bike.update(dt, revving ? { ...input, throttle: 0, brake: bike.state.speed > 0.05 ? 1 : 0 } : input);
      if (bike.state.crashed) ejectRider();
      else updateRider(dt, input.lean);
      checkGarage();
    } else if (mode === 'sitting') {
      bike.update(dt);
      updateSitting(dt);
    } else if (mode === 'crashed') {
      bike.update(dt);
      updateRagdoll(dt);
      if (bike.state.crashTime > CRASH_RESET_TIME) resetBike();
    } else {
      bike.update(dt); // lets it roll to a stop if you jump off
      updateWalking(dt);
    }
    // The engine runs while you're on the bike
    camera.getWorldPosition(cameraPos);
    sound.update(dt, {
      // Short-geared bikes rev higher at the same speed
      speed: revving ? 0 : bike.state.speed * (SOUND_GEARING_SPEED / bike.bike.topSpeed),
      throttle: input ? input.throttle : 0,
      rearGrounded: bike.state.grounded[1],
      running: mode === 'riding',
    }, cameraPos.distanceTo(bike.object.position));

    shop.update(dt, person, mode === 'walking');

    if (garageMenu.isOpen) hud.show('garage');
    else hud.show(mode, bike.state, nearBike(), sound.engine);
  }

  // World position the camera should follow
  function getFocus(target) {
    return (mode === 'walking' || mode === 'sitting' ? person : bike.object).getWorldPosition(target);
  }

  // First person: hide the head so it doesn't block the view
  function setFirstPerson(on) {
    firstPerson = on;
    person.userData.head.visible = !on;
  }

  // World position and orientation of the eyes
  function getEye(position, quaternion) {
    person.userData.eye.getWorldPosition(position);
    person.userData.eye.getWorldQuaternion(quaternion);
  }

  return {
    update, getFocus, setFirstPerson, getEye,
    // Camera spot while the garage menu is open, otherwise null
    get garageView() { return garageMenu.isOpen ? garage.view : null; },
    get heading() { return bike.object.rotation.y; },
    bike,
    setNight: (night) => bike.setNight(mode === 'riding' ? night : 0), // headlight only while riding
    get mode() { return mode; },
    person,
    seating, // position, floorY, teleport() (for the elevator)
    get sitting() { return mode === 'sitting'; },
    shop,
    backpack, // product ids bought and carried (the apartment's fridge takes them)
  };
}

// The last bike picked in the garage, kept between visits
function loadSavedBike() {
  try {
    const id = localStorage.getItem(SAVED_BIKE_KEY);
    return BIKES.some((b) => b.id === id) ? id : null;
  } catch {
    return null;
  }
}
function saveBike(id) {
  try {
    localStorage.setItem(SAVED_BIKE_KEY, id);
  } catch {
    // not saved; the game works without it
  }
}

// On-screen text: speed and controls while riding, prompts and crash messages
function createHud() {
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)',
    padding: '8px 14px', borderRadius: '6px', background: 'rgba(0,0,0,0.55)', textAlign: 'center',
    color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
  });
  const main = document.createElement('div');
  const help = document.createElement('div');
  Object.assign(help.style, { fontSize: '12px', opacity: '0.75', marginTop: '3px' });
  box.append(main, help);
  document.body.appendChild(box);

  return {
    show(mode, state, nearBike, engine) {
      let text = '';
      let helpText = '';
      if (mode === 'riding') {
        const kmh = Math.round(Math.abs(state.speed) * 3.6);
        const gear = Math.abs(state.speed) < 1 ? 'N' : engine.gear;
        text = `${kmh} km/h · gear ${gear} · ${Math.round(engine.rpm / 100) * 100} rpm${state.airborne ? ' · AIR' : ''}`;
        // Show the last jump for a couple of seconds after landing
        const jump = state.lastJump;
        if (jump && performance.now() - jump.time < 2500) {
          const deg = Math.round((jump.whip * 180) / Math.PI);
          text += deg >= 20 ? ` · ${jump.clean ? 'Whip' : 'Sketchy whip'} ${deg}° · ${jump.air.toFixed(1)} s air`
            : ` · ${jump.air.toFixed(1)} s air`;
        }
        helpText = 'W gas · S brake · S+W rev it · A/D steer · ↑/↓ lean · ←/→ whip (in the air) · R reset'
          + (Math.abs(state.speed) < 1.5 ? ' · E get off' : '');
      } else if (mode === 'crashed') {
        text = `Crashed! ${state.crashReason}`;
        helpText = 'R to reset';
      } else if (nearBike) {
        text = 'E – ride bike';
      }
      main.textContent = text;
      help.textContent = helpText;
      box.style.display = text ? 'block' : 'none';
    },
  };
}
