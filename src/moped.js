import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WORLD_SIZE } from './config.js';
import { pushOut } from './collision.js';
import { BIKES, DEFAULT_BIKE } from './bikes.js';

const MODEL_URL = '/models/mopo.glb'; // "mopo" by constantin.parvu, CC-BY-4.0 (see CREDITS.md)
// "krm90/100 exhaust" by veeti22, CC-BY-4.0 (see CREDITS.md). Simplified copy: centered,
// header end pointing forward (+z), real size in meters.
const EXHAUST_URL = '/models/exhaust.glb';
const EXHAUST_POSITION = new THREE.Vector3(-0.12, 0.45, -0.04); // on the right side, under the frame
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
const PAINT_MATERIAL = 'material_0'; // the plain white material on the frame and plastics
const SCALE = WHEEL_RADIUS / MODEL.wheelRadius;
const WHEELBASE = (MODEL.frontWheelZ - MODEL.rearWheelZ) * SCALE;

// ---- Physics tuning (SI units) -------------------------------------------------
// The bike is simulated as a rigid body pitching in its own vertical plane, held up by
// a spring-damper on each wheel. Engine and brake forces act at the tyre contact
// patch, below the centre of mass, which is what makes wheelies and nose dives happen.
const GRAVITY = 14; // m/s², stronger than Earth so jumps don't feel floaty at this scale
const MASS = 180; // kg, bike + rider
const PITCH_INERTIA = 110; // kg·m²
const CG_HEIGHT = 0.85; // m above the ground at rest
const SPRING = 15000; // N/m per wheel
const DAMPING = 1200; // N·s/m per wheel
const MAX_DAMPER_FORCE = 2000; // N, dampers soften on big hits like real high-speed valving
const SAG = (MASS * GRAVITY) / (2 * SPRING); // static compression
const TRAVEL = 0.3; // m of suspension travel before bottoming out
const BOTTOM_SPRING = 250000; // N/m once bottomed out
const BOTTOM_DAMPING = 6000;
// Engine power, low-gear pull and top speed depend on which bike you ride (see bikes.js).
// The KRM 90's 1400 N pull is just under what lifts the front by itself, so wheelies need you to lean back.
const MAX_BRAKE = 1450; // N, likewise just short of a stoppie unless you lean forward
const MAX_REVERSE = 1.5; // m/s, paddling backwards with your feet
const BRAKE_GRIP = 0.95; // share of available grip the brakes can use
const AIR_DRAG = 0.35; // N per (m/s)²
const MAX_STEER = 0.55; // rad at walking speed
const RIDER_DAMPING = 900; // N·m·s, the rider's arms and legs soak up pitching relative to the ground
const LEAN_TORQUE = 650; // N·m from shifting the rider's weight on the ground
const AIR_LEAN_ACCEL = 4.5; // rad/s² of pitch from body English in the air
const AIR_THROTTLE_ACCEL = 0.8; // rad/s², spinning the rear wheel lifts the nose
const AIR_BRAKE_ACCEL = 3; // rad/s², tapping the rear brake drops the nose
const AIR_STABILITY = 4.5; // rad/s² per rad, a neutral rider drifts toward the flight path
const AIR_RATE_DAMPING = 3; // 1/s, and stops the bike spinning by itself

// Whip: in the air the rider throws the bike sideways (nose turned, bike laid over) and
// must pull it straight again before landing.
const WHIP_ACCEL = 10; // rad/s² while throwing it
const WHIP_RETURN = 16; // rad/s² per rad pulling it back once you let go (weaker while holding)
const WHIP_DAMPING = 5; // 1/s
const MAX_WHIP = 1.2; // rad (about 70°)
const WHIP_ROLL = 0.85; // how far the bike lays over per radian of whip
const CRASH_WHIP_ANGLE = 0.55; // rad, landing more crossed-up than this throws you off
const WHIP_SCRUB = 0.6; // share of speed lost per radian still crossed-up on landing
const SUBSTEP = 1 / 240; // s, physics runs in small steps so the springs stay stable
const BODY_RADIUS = 0.45; // m, two circles (front and back half) for building collisions

// Crash rules
const CRASH_LOOP_ANGLE = 1.25; // rad, wheelie past this and you loop out
const CRASH_LANDING_ANGLE = 0.95; // rad, landing this far off the slope throws you off
const CRASH_IMPACT_SPEED = 11; // m/s into bottomed-out suspension (casing a jump)
const CRASH_WALL_SPEED = 8; // m/s into a building

// Wheel positions in body space (relative to the ground point under the middle of the bike)
const WHEELS = [
  { z: WHEELBASE / 2, front: true },
  { z: -WHEELBASE / 2, front: false },
];

// The bike. Its origin is on the ground, midway between the wheels; front is +z.
//   moped           – position and heading (yaw)
//     body          – pitch and lean; rider sits here
//       steerAxis   – tilted like the fork
//         steer     – front end that turns with the handlebars
// The 3D model loads in the background; riding works before it has loaded.
// world: { heightAt(x, z), surfaceAt(x, z), colliders } from createWorld.
export function createMoped(world) {
  const moped = new THREE.Group();
  moped.name = 'moped';

  const body = new THREE.Group();
  body.rotation.order = 'YXZ'; // whip (yaw), then pitch, then lean
  moped.add(body);

  // The fork is tilted back (rake), so steering turns around that tilted axis
  const steerAxis = new THREE.Group();
  steerAxis.position.set(0, WHEEL_RADIUS, WHEELBASE / 2); // at the front axle
  steerAxis.rotation.x = -Math.atan2(0.42, 1.8); // fork runs from the axle up to the bars
  body.add(steerAxis);
  const steer = new THREE.Group();
  steerAxis.add(steer);

  // Wheel pivots at each axle; they spin, and slide with the suspension
  const frontSpin = new THREE.Group();
  steer.add(frontSpin);
  const rearSpin = new THREE.Group();
  rearSpin.position.set(0, WHEEL_RADIUS, -WHEELBASE / 2);
  body.add(rearSpin);

  // Headlight: turns with the handlebars, switched on at night (see setNight)
  const headlight = new THREE.SpotLight(0xfff2d6, 0, 70, 0.5, 0.45, 1.4);
  headlight.position.set(0, 0.72, 0.05);
  // Aim about 1 m down at 10 m ahead (the steering frame is tilted back with the fork)
  headlight.target.position.set(0, -3.4, 10);
  headlight.visible = false;
  steer.add(headlight, headlight.target);
  const lampGlow = new THREE.Mesh(new THREE.CircleGeometry(0.06, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff2d6, transparent: true, opacity: 0 }));
  lampGlow.position.set(0, 0.72, 0.1);
  steer.add(lampGlow);

  // Where the rider sits (the person's feet origin), and how they sit
  const seat = new THREE.Object3D();
  seat.position.set(0, 0.06, -0.22);
  body.add(seat);
  const riderPose = { legs: -0.55, arms: -1.05, spread: 0.18 };

  let spec = BIKES.find((b) => b.id === DEFAULT_BIKE);
  let paintMaterial = null; // the model's white painted parts, recolored per bike
  let pipe = null;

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
        if (o.material.name === PAINT_MATERIAL) paintMaterial = o.material;
      }
    });
    body.add(model);
    applyLooks();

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

  // Expansion chamber exhaust
  new GLTFLoader().load(EXHAUST_URL, (gltf) => {
    pipe = gltf.scene;
    pipe.position.copy(EXHAUST_POSITION);
    pipe.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    body.add(pipe);
    applyLooks();
  }, undefined, (err) => console.error('Could not load exhaust model', err));

  // ---- State --------------------------------------------------------------------
  // The centre of mass (x, y, z) moves; the bike pitches around it.
  const state = {
    speed: 0, // m/s along the heading
    vy: 0, // m/s vertical
    pitch: 0, // rad, nose up is positive
    pitchRate: 0,
    steer: 0,
    lean: 0, // visual lean into turns
    compression: [SAG, SAG],
    grounded: [true, true],
    airborne: false,
    crashed: false,
    crashReason: '',
    crashTime: 0,
    terrainPitch: 0,
    whip: 0, // rad, nose turned sideways from the direction of travel (+ = left)
    whipRate: 0,
    airTime: 0,
    maxWhip: 0,
    lastJump: null, // { air, whip, clean, time } of the last landed jump, for the HUD
  };
  const cg = new THREE.Vector3();
  const probe = new THREE.Vector3();
  const limit = WORLD_SIZE / 2 - 1.5;

  // Put the bike upright and still, sitting on its suspension at (x, z)
  function placeAt(x, z, yaw = moped.rotation.y) {
    moped.rotation.y = yaw;
    cg.set(x, world.heightAt(x, z) + CG_HEIGHT, z);
    Object.assign(state, {
      speed: 0, vy: 0, pitch: 0, pitchRate: 0, steer: 0, lean: 0,
      compression: [SAG, SAG], grounded: [true, true], airborne: false,
      crashed: false, crashReason: '', crashTime: 0, terrainPitch: 0,
      whip: 0, whipRate: 0, airTime: 0, maxWhip: 0,
    });
    body.rotation.set(0, 0, 0);
    syncObject();
  }

  function heading() {
    return { fx: Math.sin(moped.rotation.y), fz: Math.cos(moped.rotation.y) };
  }

  // A point fixed to the bike: body-space height ly above the ground point and lz forward.
  // Returns its offset from the centre of mass: s (forward along heading) and y (up).
  function bodyPoint(ly, lz) {
    const c = Math.cos(state.pitch);
    const sn = Math.sin(state.pitch);
    const ry = ly - CG_HEIGHT;
    return { s: lz * c - ry * sn, y: lz * sn + ry * c };
  }

  // Ground height and slope (rise per meter along the heading) at a point
  function groundAt(x, z, fx, fz) {
    const e = 0.15;
    const h = world.heightAt(x, z);
    const slope = (world.heightAt(x + fx * e, z + fz * e) - world.heightAt(x - fx * e, z - fz * e)) / (2 * e);
    return { h, slope };
  }

  function crash(reason) {
    if (state.crashed) return;
    state.crashed = true;
    state.crashReason = reason;
    state.crashTime = 0;
  }

  // input: { throttle 0..1, brake 0..1, steer -1..1 (A = +1), lean -1..1 (forward = +1) }
  function step(dt, input) {
    const { fx, fz } = heading();
    const surface = world.surfaceAt(cg.x, cg.z);
    let totalLoad = 0;
    let rearLoad = 0;
    let frontLoad = 0;
    let force = 0; // vertical
    let torque = 0; // pitch
    let along = 0; // along the heading
    const wasAirborne = state.airborne;
    let impact = 0;

    // Suspension: each wheel pushes up when the ground is inside its reach
    WHEELS.forEach((w, i) => {
      const p = bodyPoint(WHEEL_RADIUS - SAG, w.z); // wheel centre with the spring fully extended
      const wx = cg.x + fx * p.s;
      const wz = cg.z + fz * p.s;
      const g = groundAt(wx, wz, fx, fz);
      const c = g.h + WHEEL_RADIUS - (cg.y + p.y); // how far the spring is squeezed
      const pointVy = state.vy + state.pitchRate * p.s;
      const closing = g.slope * state.speed - pointVy; // how fast it's being squeezed
      let f = 0;
      if (c > 0) {
        f = SPRING * c + THREE.MathUtils.clamp(DAMPING * closing, -MAX_DAMPER_FORCE, MAX_DAMPER_FORCE);
        if (c > TRAVEL) {
          f += BOTTOM_SPRING * (c - TRAVEL) + BOTTOM_DAMPING * Math.max(closing, 0);
          impact = Math.max(impact, closing);
        }
        f = Math.max(f, 0);
      }
      state.compression[i] = THREE.MathUtils.clamp(c, 0, TRAVEL);
      state.grounded[i] = c > 0;
      force += f;
      torque += p.s * f;
      along -= f * g.slope; // the ground pushes back when riding uphill
      totalLoad += f;
      if (w.front) frontLoad = f; else rearLoad = f;

      // Way past the end of travel (e.g. after a big drop): move the bike out of the ground
      if (c > TRAVEL + 0.12) {
        cg.y += c - TRAVEL - 0.12;
        state.vy = Math.max(state.vy, g.slope * state.speed - state.pitchRate * p.s);
      }
    });
    state.airborne = !state.grounded[0] && !state.grounded[1];

    // Rider damping: resist pitching faster than the ground under the wheels does
    const half = WHEELBASE / 2;
    const terrainPitch = Math.atan2(
      world.heightAt(cg.x + fx * half, cg.z + fz * half) - world.heightAt(cg.x - fx * half, cg.z - fz * half),
      WHEELBASE,
    );
    const terrainRate = dt > 0 ? (terrainPitch - state.terrainPitch) / dt : 0;
    state.terrainPitch = terrainPitch;
    // With one wheel up (wheelie, leaving a lip) the ground under the other wheel is no
    // reference, so then it only resists rotating at all.
    const bothDown = state.grounded[0] && state.grounded[1];
    if (!state.airborne) torque -= RIDER_DAMPING * (state.pitchRate - (bothDown ? terrainRate : 0));

    if (!state.crashed) {
      // Engine, through the rear tyre, limited by grip
      const rearGrip = surface.grip * rearLoad;
      if (input.throttle > 0 && state.grounded[1] && state.speed < spec.topSpeed) {
        const drive = input.throttle * Math.min(spec.power / Math.max(state.speed, 1), spec.drive, rearGrip);
        along += drive;
        torque += drive * CG_HEIGHT; // pushes the nose up (wheelie)
      }
      // Brakes, mostly the front, limited by grip
      if (input.brake > 0 && state.speed > 0.05) {
        const braking = input.brake * Math.min(BRAKE_GRIP * surface.grip * totalLoad, MAX_BRAKE);
        along -= braking;
        torque -= braking * CG_HEIGHT; // pushes the nose down
      } else if (input.brake > 0 && state.speed > -MAX_REVERSE && !state.airborne) {
        along -= input.brake * MASS * 1.5; // paddle backwards
      }
      // Rider weight: forward pushes the front down, back lifts it
      if (!state.airborne) torque -= input.lean * LEAN_TORQUE;
    }

    // Rolling resistance and air drag
    const roll = surface.roll * totalLoad;
    along -= Math.sign(state.speed) * (roll + AIR_DRAG * state.speed * state.speed);
    if (!state.airborne && totalLoad > 0 && Math.abs(state.speed) < 0.3 && !(input.throttle > 0) && !(input.brake > 0)) {
      along = 0; // parked
      state.speed *= 0.8;
    }

    // Integrate
    state.speed += (along / MASS) * dt;
    if (state.crashed) state.speed *= Math.exp(-dt * (state.airborne ? 0.2 : 2.5)); // sliding on its side
    state.vy += (force / MASS - GRAVITY) * dt;
    let pitchAccel = torque / PITCH_INERTIA;
    if (state.airborne && !state.crashed) {
      pitchAccel += -input.lean * AIR_LEAN_ACCEL + input.throttle * AIR_THROTTLE_ACCEL - input.brake * AIR_BRAKE_ACCEL;
      const flightPath = Math.atan2(state.vy, Math.max(Math.abs(state.speed), 2)) * 0.7;
      pitchAccel += AIR_STABILITY * (flightPath - state.pitch) - AIR_RATE_DAMPING * state.pitchRate;
    }
    state.pitchRate += pitchAccel * dt;
    state.pitch += state.pitchRate * dt;
    cg.y += state.vy * dt;

    // Whip: throw the bike sideways in the air; it springs back when you let go
    if (state.airborne && !state.crashed) {
      const whipIn = THREE.MathUtils.clamp((input.whip || 0) + 0.6 * input.steer, -1, 1);
      const pullBack = WHIP_RETURN * (whipIn === 0 ? 1 : 0.25);
      state.whipRate += (whipIn * WHIP_ACCEL - pullBack * state.whip - WHIP_DAMPING * state.whipRate) * dt;
      state.whip += state.whipRate * dt;
      if (Math.abs(state.whip) > MAX_WHIP) {
        state.whip = Math.sign(state.whip) * MAX_WHIP;
        state.whipRate = 0;
      }
      state.airTime += dt;
      state.maxWhip = Math.max(state.maxWhip, Math.abs(state.whip));
    } else if (!state.crashed) {
      state.whipRate = 0;
      state.whip *= Math.exp(-dt * 12); // the tyres pull it straight once down
    }

    // Steering: only with the front wheel down; grip limits how hard you can turn
    const maxSteer = MAX_STEER / (1 + Math.abs(state.speed) / 8);
    state.steer += ((state.crashed ? 0 : input.steer) * maxSteer - state.steer) * (1 - Math.exp(-dt * 8));
    let yawRate = 0;
    if (state.grounded[0] && !state.crashed) {
      yawRate = (state.speed * Math.tan(state.steer)) / WHEELBASE;
      const maxYaw = (surface.grip * GRAVITY) / Math.max(Math.abs(state.speed), 0.1);
      yawRate = THREE.MathUtils.clamp(yawRate, -maxYaw, maxYaw);
      moped.rotation.y += yawRate * dt;
    }
    cg.x += fx * state.speed * dt;
    cg.z += fz * state.speed * dt;

    // Lean into turns like a real bike: tan(lean) = sideways acceleration / gravity
    const targetLean = state.crashed ? 0 : -Math.atan((state.speed * yawRate) / GRAVITY);
    state.lean += (THREE.MathUtils.clamp(targetLean, -0.9, 0.9) - state.lean) * (1 - Math.exp(-dt * 6));

    // Crash checks
    if (!state.crashed) {
      const g = groundAt(cg.x, cg.z, fx, fz);
      const groundPitch = Math.atan(g.slope);
      if (state.pitch - groundPitch > CRASH_LOOP_ANGLE && !state.airborne) crash('Looped out');
      else if (state.pitch - groundPitch < -CRASH_LOOP_ANGLE && !state.airborne) crash('Went over the bars');
      else if (wasAirborne && !state.airborne && Math.abs(state.whip) > CRASH_WHIP_ANGLE) crash('Landed sideways');
      else if (wasAirborne && !state.airborne && Math.abs(state.pitch - groundPitch) > CRASH_LANDING_ANGLE) crash('Bad landing');
      else if (impact > CRASH_IMPACT_SPEED) crash('Cased it');
      else {
        const head = bodyPoint(2.1, -0.2);
        if (cg.y + head.y < world.heightAt(cg.x + fx * head.s, cg.z + fz * head.s) + 0.3) crash('Flipped');
      }
    }

    // Landed: lose speed if still a bit crossed-up, and remember the jump for the HUD
    if (wasAirborne && !state.airborne && !state.crashed) {
      state.speed *= 1 - Math.abs(state.whip) * WHIP_SCRUB;
      if (state.airTime > 0.35) {
        state.lastJump = { air: state.airTime, whip: state.maxWhip, clean: Math.abs(state.whip) < 0.15, time: performance.now() };
      }
      state.airTime = 0;
      state.maxWhip = 0;
    }
  }

  // Buildings and the edge of the world
  function collide() {
    const { fx, fz } = heading();
    for (const offset of [WHEELBASE / 4, -WHEELBASE / 4]) {
      probe.set(cg.x + fx * offset, 0, cg.z + fz * offset);
      if (pushOut(probe, BODY_RADIUS, world.colliders)) {
        cg.x = probe.x - fx * offset;
        cg.z = probe.z - fz * offset;
        if (Math.sign(state.speed) === Math.sign(offset)) {
          if (Math.abs(state.speed) > CRASH_WALL_SPEED) crash('Hit a wall');
          state.speed *= -0.2;
        }
      }
    }
    const cx = THREE.MathUtils.clamp(cg.x, -limit, limit);
    const cz = THREE.MathUtils.clamp(cg.z, -limit, limit);
    if (cx !== cg.x || cz !== cg.z) state.speed = 0;
    cg.x = cx;
    cg.z = cz;
  }

  // Place the 3D objects from the physics state
  function syncObject() {
    const { fx, fz } = heading();
    // The object's origin is the ground point under the middle of the bike
    const o = bodyPoint(0, 0);
    moped.position.set(cg.x + fx * o.s, cg.y + o.y, cg.z + fz * o.s);
    body.rotation.x = -state.pitch;
    body.rotation.y = state.whip;
    body.rotation.z = state.crashed ? body.rotation.z : state.lean - state.whip * WHIP_ROLL;
    // Wheels hang lower when the suspension is less compressed
    rearSpin.position.y = WHEEL_RADIUS - SAG + state.compression[1];
    frontSpin.position.y = -SAG + state.compression[0];
    steer.rotation.y = state.steer;
  }

  // input: { throttle, brake, steer, lean, whip } (whip -1..1, + = left; only does anything in the air)
  function update(dt, input = { throttle: 0, brake: 0, steer: 0, lean: 0, whip: 0 }) {
    if (!(dt > 0)) return; // the first frame can have dt = 0, which would divide by zero
    const steps = Math.max(1, Math.ceil(dt / SUBSTEP));
    for (let i = 0; i < steps; i++) {
      step(dt / steps, input);
      collide();
    }
    if (state.crashed) {
      // Fall over onto its side
      state.crashTime += dt;
      body.rotation.z += (1.35 - body.rotation.z) * (1 - Math.exp(-dt * 5));
      state.pitch *= Math.exp(-dt * 3);
      state.pitchRate = 0;
    }
    syncObject();

    const roll = (state.speed / WHEEL_RADIUS) * dt;
    frontSpin.rotation.x += roll;
    rearSpin.rotation.x += roll;
  }

  // night: 0 (day) .. 1 (night); the headlight comes on as it gets dark
  function setNight(night) {
    headlight.intensity = night * 120;
    headlight.visible = night > 0.02; // a light costs shading time even at zero brightness
    lampGlow.material.opacity = Math.min(1, night * 1.5);
  }

  // Paint and exhaust of the current bike (the models may still be loading)
  function applyLooks() {
    if (paintMaterial) paintMaterial.color.set(spec.paint ?? '#ffffff');
    if (pipe) pipe.visible = spec.pipe;
  }

  // Switch to another bike from bikes.js
  function setBike(id) {
    spec = BIKES.find((b) => b.id === id) ?? spec;
    applyLooks();
  }

  placeAt(0, 0, 0);

  return {
    object: moped, seat, riderPose, state, update, placeAt, setNight, setBike,
    get bike() { return spec; },
    get velocity() {
      const { fx, fz } = heading();
      return new THREE.Vector3(fx * state.speed, state.vy, fz * state.speed);
    },
  };
}
