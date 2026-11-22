import * as THREE from 'three';
import { createPerson } from './person.js';
import { WORLD_SIZE } from './world.js';

const WALK_SPEED = 4; // m/s
const RUN_SPEED = 8; // m/s, hold Shift
const TURN_RATE = 12;

// The player: a person you walk around with WASD / arrow keys.
// Movement is relative to where the camera is looking.
export function createPlayer(scene, camera) {
  const person = createPerson();
  scene.add(person);
  person.position.set(0, 0, 4);

  const keys = new Set();
  addEventListener('keydown', (e) => keys.add(e.code));
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  function update(dt) {
    const x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const z = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);

    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, up);

    move.set(0, 0, 0).addScaledVector(forward, z).addScaledVector(right, x);
    let speed = 0;
    if (move.lengthSq() > 0) {
      move.normalize();
      speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? RUN_SPEED : WALK_SPEED;
      person.position.addScaledVector(move, speed * dt);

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

    person.userData.animate(dt, speed);
  }

  return { object: person, update };
}
