import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WORLD_SIZE } from './world.js';

const MODEL_URL = '/models/mopo.glb'; // "mopo" by constantin.parvu, CC-BY-4.0 (see CREDITS.md)

const MAX_SPEED = 13; // m/s (about 45 km/h, like a real moped)
const MAX_REVERSE = 2;
const ACCEL = 5;
const BRAKE = 12;
const DRAG = 1.5;
const MAX_STEER = 0.5; // rad
const WHEEL_RADIUS = 0.3; // m, the model is scaled so its wheels get this size

// Facts about the model file (in its own units; it is already +y up and +z forward)
const MODEL = {
  wheelRadius: 0.649,
  frontWheelZ: -0.022,
  rearWheelZ: -3.065,
  centerX: -0.07,
  frontWheel: ['Cylinder007_18', 'Cylinder002_1'], // tire + axle
  rearWheel: ['Cylinder005_9', 'Cylinder006_14'],
  // Turns with the handlebars: front wheel, forks, bars, grips, number plate, front fender
  steering: ['Cylinder004_2', 'Cylinder001_5', 'Cylinder003_6', 'Cylinder008_26', 'Cylinder009_27',
    'Cylinder010_28', 'Cylinder011_29', 'Cube017_17', 'Cube018_19', 'Cube_3', 'Cube001_4', 'Cube019_20'],
};
const SCALE = WHEEL_RADIUS / MODEL.wheelRadius;
const WHEELBASE = (MODEL.frontWheelZ - MODEL.rearWheelZ) * SCALE;

// The moped. Origin is on the ground, midway between the wheels; front is +z.
//   moped           – position and heading (yaw)
//     body          – leans into turns; rider sits here
//       steerAxis   – tilted like the fork
//         steer     – front end that turns with the handlebars
// The 3D model loads in the background; driving works before it has loaded.
export function createMoped() {
  const moped = new THREE.Group();
  moped.name = 'moped';

  const body = new THREE.Group();
  moped.add(body);

  // The fork is tilted back (rake), so steering turns around that tilted axis
  const steerAxis = new THREE.Group();
  steerAxis.position.set(0, WHEEL_RADIUS, WHEELBASE / 2); // at the front axle
  steerAxis.rotation.x = -Math.atan2(0.42, 1.8); // fork runs from the axle up to the bars
  body.add(steerAxis);
  const steer = new THREE.Group();
  steerAxis.add(steer);

  // Wheel spin pivots at each axle
  const frontSpin = new THREE.Group();
  steer.add(frontSpin);
  const rearSpin = new THREE.Group();
  rearSpin.position.set(0, WHEEL_RADIUS, -WHEELBASE / 2);
  body.add(rearSpin);

  // Where the rider sits (the person's feet origin), and how they sit
  const seat = new THREE.Object3D();
  seat.position.set(0, 0.06, -0.22);
  body.add(seat);
  const riderPose = { legs: -0.55, arms: -1.05, spread: 0.18 };

  new GLTFLoader().load(MODEL_URL, (gltf) => {
    const model = gltf.scene;
    model.scale.setScalar(SCALE);
    model.position.set(
      -MODEL.centerX * SCALE,
      MODEL.wheelRadius * SCALE,
      -((MODEL.frontWheelZ + MODEL.rearWheelZ) / 2) * SCALE,
    );
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    body.add(model);

    // Move parts into the steering/spinning pivots, keeping where they are
    moped.updateMatrixWorld(true);
    const move = (names, parent) => names.forEach((name) => {
      const node = model.getObjectByName(name);
      if (node) parent.attach(node);
      else console.warn(`moped model: missing part ${name}`);
    });
    move(MODEL.steering, steer);
    move(MODEL.frontWheel, frontSpin);
    move(MODEL.rearWheel, rearSpin);
  }, undefined, (err) => console.error('Could not load moped model', err));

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
    frontSpin.rotation.x += roll;
    rearSpin.rotation.x += roll;
  }

  return { object: moped, seat, riderPose, state, update };
}
