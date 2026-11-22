import * as THREE from 'three';
import { createPerson } from './person.js';
import { createMoped } from './moped.js';
import { WORLD_SIZE } from './world.js';

const WALK_SPEED = 4; // m/s
const RUN_SPEED = 8; // m/s, hold Shift
const BACKWARD_FACTOR = 0.5; // walking backward is slower
const TURN_SPEED = 2.5; // rad/s
const MOUNT_DISTANCE = 2.2; // how close you must be to get on the moped

// The player: a person you walk around with WASD / arrow keys.
// W/S walk forward/backward in the direction the person faces, A/D turn.
// Press E next to the moped to ride it; E again to get off.
// The camera does not affect movement, so you can look around freely.
export function createPlayer(scene) {
  const person = createPerson();
  scene.add(person);

  const moped = createMoped();
  moped.object.position.set(3, 0, 3);
  moped.object.rotation.y = -Math.PI / 4;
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

  function nearMoped() {
    return person.position.distanceTo(moped.object.position) < MOUNT_DISTANCE;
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
      person.position.y = 0;
      person.rotation.set(0, yaw, 0);
    }
  }

  function updateWalking(dt) {
    const turn = (pressed('KeyA', 'ArrowLeft') ? 1 : 0) - (pressed('KeyD', 'ArrowRight') ? 1 : 0);
    const walk = (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0);

    person.rotation.y += turn * TURN_SPEED * dt;

    let speed = 0;
    if (walk !== 0) {
      speed = pressed('ShiftLeft', 'ShiftRight') ? RUN_SPEED : WALK_SPEED;
      if (walk < 0) speed *= BACKWARD_FACTOR;
      // The person's front is +z, rotated by their yaw
      forward.set(Math.sin(person.rotation.y), 0, Math.cos(person.rotation.y));
      person.position.addScaledVector(forward, walk * speed * dt);

      // Stay inside the world
      const limit = WORLD_SIZE / 2 - 1;
      person.position.x = THREE.MathUtils.clamp(person.position.x, -limit, limit);
      person.position.z = THREE.MathUtils.clamp(person.position.z, -limit, limit);
    } else if (turn !== 0) {
      speed = 1.5; // shuffle feet when turning in place
    }

    person.userData.animate(dt, speed);
  }

  function update(dt) {
    if (riding) {
      const throttle = (pressed('KeyW', 'ArrowUp') ? 1 : 0) - (pressed('KeyS', 'ArrowDown') ? 1 : 0);
      const steer = (pressed('KeyA', 'ArrowLeft') ? 1 : 0) - (pressed('KeyD', 'ArrowRight') ? 1 : 0);
      moped.update(dt, throttle, steer);
      person.userData.animate(dt, 0, true);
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
