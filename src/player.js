import * as THREE from 'three';
import { createPerson } from './person.js';
import { createMoped } from './moped.js';
import { WORLD_SIZE } from './config.js';
import { pushOut } from './collision.js';

const WALK_SPEED = 4; // m/s
const RUN_SPEED = 8; // m/s, hold Shift
const TURN_RATE = 12; // how quickly the person turns to face the walking direction
const UP = new THREE.Vector3(0, 1, 0);
const MOUNT_DISTANCE = 2.2; // how close you must be to get on the moped
const PERSON_RADIUS = 0.35; // m, for bumping into buildings

// The player: a person you walk around with WASD / arrow keys.
// WASD walks relative to the camera (W = away from the camera).
// Press E next to the moped to ride it; E again to get off.
// On the moped, W/S is throttle/brake and A/D steers.
// world: { heightAt(x, z), colliders } from createWorld.
export function createPlayer(scene, camera, world) {
  // Start outside the bike shop, with the moped parked next to you
  const person = createPerson();
  person.position.set(28, 0, -7.5);
  scene.add(person);

  const moped = createMoped(world);
  moped.object.position.set(33, 0, -8.6);
  moped.object.rotation.y = Math.PI / 2;
  scene.add(moped.object);

  let riding = false;

  const keys = new Set();
  addEventListener('keydown', (e) => {
    keys.add(e.code);
    if (e.code === 'KeyE' && !e.repeat) toggleRide();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const hint = document.createElement('div');
  Object.assign(hint.style, {
    position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)',
    padding: '8px 14px', borderRadius: '6px', background: 'rgba(0,0,0,0.55)',
    color: '#fff', font: '15px system-ui, sans-serif', pointerEvents: 'none', display: 'none',
  });
  document.body.appendChild(hint);
  const setHint = (text) => {
    hint.textContent = text;
    hint.style.display = text ? 'block' : 'none';
  };

  const pressed = (...codes) => codes.some((c) => keys.has(c));
  const forward = new THREE.Vector3();
  const side = new THREE.Vector3();
  const move = new THREE.Vector3();

  function nearMoped() {
    const dx = person.position.x - moped.object.position.x;
    const dz = person.position.z - moped.object.position.z;
    return Math.hypot(dx, dz) < MOUNT_DISTANCE;
  }

  function toggleRide() {
    if (!riding && nearMoped()) {
      riding = true;
      moped.seat.add(person);
      person.position.set(0, 0, 0);
      person.rotation.set(0, 0, 0);
    } else if (riding) {
      // Only get off when (almost) stopped
      if (Math.abs(moped.state.speed) > 1.5) return;
      riding = false;
      moped.state.speed = 0;
      scene.add(person);
      // Step off to the left side of the moped
      const yaw = moped.object.rotation.y;
      side.set(Math.cos(yaw), 0, -Math.sin(yaw));
      person.position.copy(moped.object.position).addScaledVector(side, 0.9);
      pushOut(person.position, PERSON_RADIUS, world.colliders);
      person.position.y = world.heightAt(person.position.x, person.position.z);
      person.rotation.set(0, yaw, 0);
    }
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
    if (move.lengthSq() > 0) {
      move.normalize();
      speed = pressed('ShiftLeft', 'ShiftRight') ? RUN_SPEED : WALK_SPEED;
      person.position.addScaledVector(move, speed * dt);
      pushOut(person.position, PERSON_RADIUS, world.colliders);

      // Stay inside the world
      const limit = WORLD_SIZE / 2 - 1;
      person.position.x = THREE.MathUtils.clamp(person.position.x, -limit, limit);
      person.position.z = THREE.MathUtils.clamp(person.position.z, -limit, limit);

      // Turn smoothly to face the walking direction
      const targetYaw = Math.atan2(move.x, move.z);
      let diff = targetYaw - person.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      person.rotation.y += diff * (1 - Math.exp(-dt * TURN_RATE));
    }

    person.position.y = world.heightAt(person.position.x, person.position.z);
    person.userData.animate(dt, speed);
  }

  function update(dt) {
    if (riding) {
      const throttle = (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0);
      const steer = (pressed('KeyA', 'ArrowLeft') ? 1 : 0) - (pressed('KeyD', 'ArrowRight') ? 1 : 0);
      moped.update(dt, throttle, steer);
      person.userData.animate(dt, 0, moped.riderPose);
      const kmh = Math.round(Math.abs(moped.state.speed) * 3.6);
      setHint(Math.abs(moped.state.speed) > 1.5 ? `${kmh} km/h` : `${kmh} km/h · E – get off`);
    } else {
      moped.update(dt); // lets it coast to a stop if you jump off
      updateWalking(dt);
      setHint(nearMoped() ? 'E – ride moped' : '');
    }
  }

  // World position the camera should follow
  function getFocus(target) {
    return (riding ? moped.object : person).getWorldPosition(target);
  }

  return { update, getFocus };
}
