import * as THREE from 'three';
import { createPerson } from './person.js';
import { WORLD_SIZE } from './world.js';

const WALK_SPEED = 4; // m/s
const RUN_SPEED = 8; // m/s, hold Shift
const BACKWARD_FACTOR = 0.5; // walking backward is slower
const TURN_SPEED = 2.5; // rad/s

// The player: a person you walk around with WASD / arrow keys.
// W/S walk forward/backward in the direction the person faces, A/D turn.
// The camera does not affect movement, so you can look around freely.
export function createPlayer(scene) {
  const person = createPerson();
  scene.add(person);
  person.position.set(0, 0, 4);

  const keys = new Set();
  addEventListener('keydown', (e) => keys.add(e.code));
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const forward = new THREE.Vector3();

  function update(dt) {
    const turn = (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) - (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0);
    const walk = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);

    person.rotation.y += turn * TURN_SPEED * dt;

    let speed = 0;
    if (walk !== 0) {
      speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN_SPEED : WALK_SPEED;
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

  return { object: person, update };
}
