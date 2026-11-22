import * as THREE from 'three';
import { WORLD_SIZE } from './world.js';

const MAX_SPEED = 13; // m/s (about 45 km/h, like a real moped)
const MAX_REVERSE = 2;
const ACCEL = 5;
const BRAKE = 12;
const DRAG = 1.5;
const MAX_STEER = 0.5; // rad
const WHEELBASE = 1.25;
const WHEEL_RADIUS = 0.28;

// A blocky moped (front is +z). Parts:
//   moped           – position and heading (yaw)
//     body          – leans into turns; rider sits here
//       steer       – handlebars, headlight and front wheel turn together
export function createMoped({ color = 0xd83b3b } = {}) {
  const moped = new THREE.Group();
  moped.name = 'moped';

  const body = new THREE.Group();
  moped.add(body);

  const mat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...extra });
  const paint = mat(color, { metalness: 0.2, roughness: 0.4 });
  const black = mat(0x1c1c1c);
  const grey = mat(0x888888, { metalness: 0.6, roughness: 0.4 });
  const seatMat = mat(0x2a2018);

  const part = (geometry, material, parent, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  const wheel = (parent, z) => {
    const spin = new THREE.Group(); // rotates around x as the wheel rolls
    spin.position.set(0, WHEEL_RADIUS, z);
    parent.add(spin);
    const tire = part(new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.12, 16), black, spin, 0, 0, 0);
    tire.rotation.z = Math.PI / 2;
    const hub = part(new THREE.BoxGeometry(0.14, 0.3, 0.06), grey, spin, 0, 0, 0); // spoke, shows rotation
    hub.castShadow = false;
    return spin;
  };

  // Frame and bodywork
  const rearWheel = wheel(body, -0.6);
  part(new THREE.BoxGeometry(0.34, 0.08, 0.7), paint, body, 0, 0.3, 0.05); // floorboard
  part(new THREE.BoxGeometry(0.42, 0.38, 0.75), paint, body, 0, 0.55, -0.45); // rear body
  part(new THREE.BoxGeometry(0.34, 0.1, 0.62), seatMat, body, 0, 0.79, -0.32); // seat
  part(new THREE.BoxGeometry(0.2, 0.06, 0.25), grey, body, 0, 0.77, -0.78); // rear rack
  const shield = part(new THREE.BoxGeometry(0.38, 0.62, 0.08), paint, body, 0, 0.62, 0.45); // leg shield
  shield.rotation.x = -0.2;
  const tail = part(new THREE.BoxGeometry(0.14, 0.06, 0.03), mat(0xff2222, { emissive: 0x550000 }), body, 0, 0.62, -0.84);
  tail.castShadow = false;

  // Steering assembly
  const steer = new THREE.Group();
  steer.position.set(0, 0, 0.6);
  body.add(steer);
  const frontWheel = wheel(steer, 0.05);
  part(new THREE.BoxGeometry(0.06, 0.8, 0.06), grey, steer, 0, 0.62, -0.05); // fork / column
  part(new THREE.BoxGeometry(0.66, 0.05, 0.05), grey, steer, 0, 1.03, -0.12); // handlebar
  part(new THREE.BoxGeometry(0.08, 0.06, 0.12), black, steer, -0.31, 1.03, -0.12); // grips
  part(new THREE.BoxGeometry(0.08, 0.06, 0.12), black, steer, 0.31, 1.03, -0.12);
  part(new THREE.BoxGeometry(0.28, 0.16, 0.16), paint, steer, 0, 0.98, -0.04); // headlight housing
  const lamp = part(new THREE.BoxGeometry(0.16, 0.1, 0.02), mat(0xfff6c0, { emissive: 0xfff2a0, emissiveIntensity: 0.8 }), steer, 0, 0.98, 0.045);
  lamp.castShadow = false;
  part(new THREE.BoxGeometry(0.16, 0.04, 0.4), paint, steer, 0, 0.58, 0.05); // front mudguard

  // Where the rider sits, in body coordinates (feet origin of the person)
  const seat = new THREE.Object3D();
  seat.position.set(0, -0.12, -0.28);
  body.add(seat);

  const state = { speed: 0, steer: 0 };
  const limit = WORLD_SIZE / 2 - 1.5;

  // throttle: -1..1 (W/S), steerInput: -1..1 (A = +1 left, D = -1 right)
  function update(dt, throttle = 0, steerInput = 0) {
    // Speed
    if (throttle > 0) {
      state.speed += (state.speed < 0 ? BRAKE : ACCEL) * dt;
    } else if (throttle < 0) {
      state.speed -= (state.speed > 0 ? BRAKE : ACCEL * 0.5) * dt;
    } else {
      const drop = DRAG * dt;
      state.speed = Math.abs(state.speed) <= drop ? 0 : state.speed - Math.sign(state.speed) * drop;
    }
    state.speed = THREE.MathUtils.clamp(state.speed, -MAX_REVERSE, MAX_SPEED);

    // Steering: less steering angle at high speed so it stays controllable
    const maxSteer = MAX_STEER * (1 - 0.6 * Math.min(Math.abs(state.speed) / MAX_SPEED, 1));
    const k = 1 - Math.exp(-dt * 8);
    state.steer += (steerInput * maxSteer - state.steer) * k;
    steer.rotation.y = state.steer;

    // Bicycle model: turning rate depends on speed and steering angle
    moped.rotation.y += (state.speed * Math.tan(state.steer)) / WHEELBASE * dt;
    moped.position.x += Math.sin(moped.rotation.y) * state.speed * dt;
    moped.position.z += Math.cos(moped.rotation.y) * state.speed * dt;

    // Stop at the edge of the world
    const cx = THREE.MathUtils.clamp(moped.position.x, -limit, limit);
    const cz = THREE.MathUtils.clamp(moped.position.z, -limit, limit);
    if (cx !== moped.position.x || cz !== moped.position.z) state.speed = 0;
    moped.position.x = cx;
    moped.position.z = cz;

    // Lean into turns
    const lean = -state.steer * Math.min(Math.abs(state.speed) / MAX_SPEED, 1) * 1.1 * Math.sign(state.speed || 1);
    body.rotation.z += (lean - body.rotation.z) * k;

    // Roll the wheels
    const roll = (state.speed / WHEEL_RADIUS) * dt;
    frontWheel.rotation.x += roll;
    rearWheel.rotation.x += roll;
  }

  return { object: moped, seat, state, update };
}
