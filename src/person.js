import * as THREE from 'three';

// A person (about 1.8 m tall) built from rounded shapes, with a jointed skeleton:
//
//   person (feet on the ground, +z forward)
//     pelvis ── hip L/R ── knee ── ankle (sneaker)
//       torso (bends forward at the waist)
//         shoulder L/R ── elbow ── wrist (hand)
//         neck, head (face, hair, ears)
//
// animate(dt, speed, pose):
//   pose null              – standing / walking at speed m/s (legs and arms swing, knees and
//                            elbows bend, the body bobs a little)
//   pose { grips, pegs }   – riding: grips are the handlebar ends and pegs the footrests, as
//                            world positions [left, right]. The torso leans forward until the
//                            hands reach, then two-bone IK puts the hands exactly on the grips
//                            and the feet on the pegs, every frame. lean: extra forward lean.
//   pose { lie: true }     – lying on the back, relaxed (the caller lays the person flat)
//   pose { sit: h }        – sitting on a seat h m above the feet (thighs level, feet on
//                            the floor, hands on the knees)
//   pose { legs, arms, spread } – a fixed pose (the crash ragdoll)
//
// size scales the whole person (1 = 1.8 m tall). userData.seatDrop: how far to lower the
// person on a bike seat so the hips stay where an unscaled rider's would.

const UPPER_ARM = 0.29;
const FOREARM = 0.27;
const HAND = 0.07; // wrist to the middle of the grip
const THIGH = 0.43;
const SHIN = 0.42;
const PELVIS_Y = 0.92;
const SHOULDER = { x: 0.19, y: 0.45 }; // from the waist joint
const HIP_X = 0.095;

export function createPerson({
  shirt = 0x3b6fd8,
  pants = 0x2f3f5c,
  skin = 0xf1c27d,
  hair = 0x3b2a1a,
  shoes = 0xf2f2f2,
  size = 1.1,
} = {}) {
  const person = new THREE.Group();
  person.name = 'person';
  person.scale.setScalar(size);
  person.userData.seatDrop = PELVIS_Y * (size - 1);

  const shirtMat = new THREE.MeshStandardMaterial({ color: shirt, map: fabricTexture(), roughness: 0.92 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pants, map: denimTexture(), roughness: 0.95 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hair, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: shoes, roughness: 0.55 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.9 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf8f8f6, roughness: 0.3 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1e1712, roughness: 0.4 });
  const lips = new THREE.MeshStandardMaterial({ color: 0xb5655a, roughness: 0.6 });

  const mesh = (geometry, material, parent, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const group = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  // A rounded limb segment hanging down from its joint
  const segment = (parent, length, r0, r1, material) => {
    mesh(new THREE.CylinderGeometry(r1, r0, length, 14, 1).translate(0, -length / 2, 0), material, parent);
    mesh(new THREE.SphereGeometry(r0, 14, 10), material, parent); // rounded joint
  };

  // ---- Pelvis and legs -----------------------------------------------------------------
  const pelvis = group(person, 0, PELVIS_Y, 0);
  mesh(new THREE.SphereGeometry(0.15, 18, 12), pantsMat, pelvis, 0, 0, 0, 1.12, 0.75, 0.8);
  mesh(new THREE.CylinderGeometry(0.162, 0.162, 0.04, 20), new THREE.MeshStandardMaterial({ color: 0x2a1d14, roughness: 0.5 }),
    pelvis, 0, 0.09, 0, 1.04, 1, 0.74); // belt

  const legs = [-1, 1].map((side) => {
    const hip = group(pelvis, side * HIP_X, -0.02, 0);
    segment(hip, THIGH, 0.085, 0.064, pantsMat);
    const knee = group(hip, 0, -THIGH, 0);
    segment(knee, SHIN, 0.064, 0.052, pantsMat);
    const ankle = group(knee, 0, -SHIN, 0);
    // Sneaker: rounded upper on a darker sole
    mesh(new THREE.CapsuleGeometry(0.055, 0.17, 6, 12).rotateX(Math.PI / 2), shoeMat, ankle, 0, -0.035, 0.06, 1.05, 0.78, 1);
    mesh(new THREE.BoxGeometry(0.115, 0.03, 0.29), soleMat, ankle, 0, -0.07, 0.06);
    return { hip, knee, ankle, side };
  });

  // ---- Torso, arms, head ------------------------------------------------------------------
  const torso = group(pelvis, 0, 0.06, 0);
  mesh(new THREE.CapsuleGeometry(0.14, 0.26, 8, 18), shirtMat, torso, 0, 0.27, 0, 1.22, 1, 0.72); // chest and belly
  mesh(new THREE.SphereGeometry(0.14, 16, 10), shirtMat, torso, 0, 0.43, -0.005, 1.5, 0.6, 0.78); // shoulders
  mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.11, 12), skinMat, torso, 0, 0.54, 0.005); // neck
  const head = group(torso, 0, 0.57, 0.015);
  head.scale.setScalar(1.06);
  mesh(new THREE.SphereGeometry(0.112, 24, 18), skinMat, head, 0, 0.12, 0, 0.9, 1.08, 1); // skull and face
  mesh(new THREE.SphereGeometry(0.07, 16, 10), skinMat, head, 0, 0.055, 0.035, 1, 0.8, 1); // jaw
  for (const s of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.026, 10, 8), skinMat, head, s * 0.1, 0.115, -0.005, 0.5, 1, 0.8); // ears
    mesh(new THREE.SphereGeometry(0.016, 10, 8), white, head, s * 0.038, 0.13, 0.094); // eyes
    mesh(new THREE.SphereGeometry(0.009, 8, 6), dark, head, s * 0.038, 0.13, 0.108); // pupils
    mesh(new THREE.BoxGeometry(0.038, 0.008, 0.012), hairMat, head, s * 0.04, 0.158, 0.1).rotation.z = -s * 0.12; // brows
  }
  mesh(new THREE.ConeGeometry(0.016, 0.045, 8).rotateX(Math.PI / 2 + 0.35), skinMat, head, 0, 0.1, 0.112); // nose
  mesh(new THREE.BoxGeometry(0.038, 0.009, 0.01), lips, head, 0, 0.065, 0.1); // mouth
  // Hair: a cap over the top and back of the head, and a fringe
  mesh(new THREE.SphereGeometry(0.118, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.52), hairMat, head, 0, 0.135, -0.008, 0.93, 1.02, 1.05);
  mesh(new THREE.SphereGeometry(0.115, 20, 12, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.35), hairMat, head, 0, 0.12, -0.012, 0.94, 1.05, 1)
    .rotation.x = -0.5;
  mesh(new THREE.BoxGeometry(0.15, 0.03, 0.05), hairMat, head, 0, 0.205, 0.075).rotation.x = 0.35;

  // Where a first-person camera goes (between the eyes, looking along +z)
  const eye = new THREE.Object3D();
  eye.position.set(0, 0.13, 0.09);
  head.add(eye);
  person.userData.head = head;
  person.userData.eye = eye;
  // userData.carry: true while holding something in the right hand (the arm hangs still)
  person.userData.carry = false;

  const arms = [-1, 1].map((side) => {
    const shoulder = group(torso, side * SHOULDER.x, SHOULDER.y, 0);
    segment(shoulder, UPPER_ARM, 0.057, 0.048, shirtMat);
    const elbow = group(shoulder, 0, -UPPER_ARM, 0);
    segment(elbow, FOREARM, 0.047, 0.04, shirtMat);
    mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.03, 12), shirtMat, elbow, 0, -FOREARM + 0.02, 0); // cuff
    const wrist = group(elbow, 0, -FOREARM, 0);
    // Hand: palm, the fingers as one rounded block, and a thumb
    mesh(new THREE.BoxGeometry(0.035, 0.08, 0.075), skinMat, wrist, 0, -0.045, 0);
    mesh(new THREE.CapsuleGeometry(0.017, 0.045, 4, 8), skinMat, wrist, 0, -0.1, 0, 1, 1, 2);
    mesh(new THREE.CapsuleGeometry(0.012, 0.035, 4, 8), skinMat, wrist, side * -0.012, -0.04, 0.045).rotation.x = 0.6;
    return { shoulder, elbow, wrist, side };
  });
  person.userData.rightHand = arms[0].wrist; // side -1 is the person's right (they face +z)
  person.userData.leftHand = arms[1].wrist;
  // userData.leftHold: null, 'front' (holding something up in front) or 'eat' (to the mouth)
  person.userData.leftHold = null;

  // ---- Animation ---------------------------------------------------------------------------
  let phase = 0;
  let amp = 0;
  let ridePitch = 0.35;
  const DOWN = new THREE.Vector3(0, -1, 0);
  const start = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const bend = new THREE.Vector3();
  const upper = new THREE.Vector3();
  const lower = new THREE.Vector3();
  const midPos = new THREE.Vector3();
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const right = new THREE.Vector3();
  const fwd = new THREE.Vector3();
  const up = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const shoulderPos = new THREE.Vector3();
  const target = new THREE.Vector3();

  const ease = (dt, rate = 12) => 1 - Math.exp(-dt * rate);
  const toX = (joint, value, k) => {
    joint.rotation.x += (value - joint.rotation.x) * k;
  };

  // Two-bone IK: turn `root` and `mid` (both hanging along -y) so the chain of lengths a and
  // b ends at goal (world), bending toward pole (a world direction)
  function reach(root, mid, a, b, goal, bendToward) {
    root.updateWorldMatrix(true, false);
    start.setFromMatrixPosition(root.matrixWorld);
    dir.subVectors(goal, start);
    const dist = THREE.MathUtils.clamp(dir.length(), Math.abs(a - b) + 0.01, (a + b) * 0.999);
    dir.normalize();
    bend.copy(bendToward).addScaledVector(dir, -bendToward.dot(dir)).normalize();
    const cosA = THREE.MathUtils.clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1);
    upper.copy(dir).multiplyScalar(cosA).addScaledVector(bend, Math.sqrt(1 - cosA * cosA));
    midPos.copy(start).addScaledVector(upper, a);
    lower.copy(start).addScaledVector(dir, dist).sub(midPos).normalize();

    root.parent.getWorldQuaternion(qa).invert();
    root.quaternion.setFromUnitVectors(DOWN, upper.applyQuaternion(qa));
    root.updateWorldMatrix(false, false);
    root.getWorldQuaternion(qb).invert();
    mid.quaternion.setFromUnitVectors(DOWN, lower.applyQuaternion(qb));
  }

  // Give a joint the same world orientation as `like`, turned by (x, y, z)
  function orientLike(joint, like, x = 0, y = 0, z = 0) {
    joint.parent.updateWorldMatrix(true, false);
    like.getWorldQuaternion(qa).multiply(qb.setFromEuler(euler.set(x, y, z)));
    joint.parent.getWorldQuaternion(qb).invert();
    joint.quaternion.copy(qb.multiply(qa));
  }

  function shoulderWorld(arm, out) {
    return out.set(arm.side * SHOULDER.x, SHOULDER.y, 0).applyMatrix4(torso.matrixWorld);
  }

  // Left hand holding food up in front ('front'), or bringing it to the mouth ('eat')
  function holdPose(arm, k) {
    const hold = arm.side > 0 ? person.userData.leftHold : null;
    if (!hold) return false;
    const eat = hold === 'eat' || hold === 'drink' || hold === 'puff';
    toX(arm.shoulder, eat ? -0.75 : -0.35, k);
    arm.shoulder.rotation.z += ((eat ? -0.25 : 0.05) - arm.shoulder.rotation.z) * k; // hand in to the mouth
    toX(arm.elbow, eat ? -2.25 : -1.25, k);
    toX(arm.wrist, eat ? 0.4 : 0.2, k);
    return true;
  }

  person.userData.animate = (dt, speed, pose = null) => {
    const k = ease(dt);

    // ---- Riding: hands on the grips, feet on the pegs ----
    if (pose && pose.grips) {
      pelvis.position.y = PELVIS_Y;
      pelvis.rotation.set(0, 0, 0);
      person.updateWorldMatrix(true, false);
      right.setFromMatrixColumn(person.matrixWorld, 0).normalize();
      up.setFromMatrixColumn(person.matrixWorld, 1).normalize();
      fwd.setFromMatrixColumn(person.matrixWorld, 2).normalize();

      // Lean the torso forward just enough that both hands reach the grips comfortably
      const armReach = (UPPER_ARM + FOREARM + HAND) * size * 0.93;
      let pitch = 0.15 + (pose.lean ?? 0);
      for (; pitch < 1.2; pitch += 0.04) {
        torso.rotation.set(pitch, 0, 0);
        torso.updateWorldMatrix(true, false);
        if (arms.every((arm, i) => shoulderWorld(arm, shoulderPos).distanceTo(pose.grips[i]) < armReach)) break;
      }
      ridePitch += (pitch - ridePitch) * ease(dt, 8);
      torso.rotation.set(ridePitch, 0, 0);
      torso.updateWorldMatrix(true, false);
      head.rotation.set(-ridePitch * 0.75, 0, 0); // keep looking ahead

      arms.forEach((arm, i) => {
        // The grip is in the middle of the hand, a hand-length past the wrist
        shoulderWorld(arm, shoulderPos);
        target.copy(pose.grips[i]);
        target.addScaledVector(dir.subVectors(target, shoulderPos).normalize(), -HAND * size);
        pole.copy(right).multiplyScalar(arm.side * 0.8).addScaledVector(up, -0.6).addScaledVector(fwd, -0.2); // elbows out and down
        reach(arm.shoulder, arm.elbow, UPPER_ARM * size, FOREARM * size, target, pole);
        orientLike(arm.wrist, person, -Math.PI / 2 + 0.3, 0, 0); // hand forward, palm down over the bar
      });
      legs.forEach((leg, i) => {
        target.copy(pose.pegs[i]).addScaledVector(up, 0.075 * size); // the ankle sits above the sole
        pole.copy(fwd).addScaledVector(right, leg.side * 0.25).addScaledVector(up, 0.3); // knees forward
        reach(leg.hip, leg.knee, THIGH * size, SHIN * size, target, pole);
        orientLike(leg.ankle, person); // feet flat, pointing forward
      });
      return;
    }

    // Coming off the bike: ease the joints back to a plain rotation
    ridePitch = 0.35;
    head.rotation.x += -head.rotation.x * k;
    for (const j of [torso, ...arms.flatMap((a) => [a.shoulder, a.elbow, a.wrist]), ...legs.flatMap((l) => [l.hip, l.knee, l.ankle])]) {
      j.rotation.y += -j.rotation.y * k;
      j.rotation.z += -j.rotation.z * k;
    }

    // ---- Lying down (the person is laid flat by its parent; this straightens the body) ----
    if (pose && pose.lie) {
      pelvis.position.y += (PELVIS_Y - pelvis.position.y) * k;
      pelvis.rotation.y += -pelvis.rotation.y * k;
      toX(torso, 0, k);
      toX(head, -0.15, k); // on a pillow
      legs.forEach((leg) => {
        toX(leg.hip, -0.05, k);
        leg.hip.rotation.z += (leg.side * 0.05 - leg.hip.rotation.z) * k;
        toX(leg.knee, 0.12, k);
        toX(leg.ankle, 0.4, k); // toes up
      });
      arms.forEach((arm) => {
        toX(arm.shoulder, 0.05, k); // arms along the sides
        arm.shoulder.rotation.z += (arm.side * 0.12 - arm.shoulder.rotation.z) * k;
        toX(arm.elbow, -0.2, k);
        toX(arm.wrist, 0, k);
      });
      return;
    }

    // ---- Sitting on a seat ----
    if (pose && pose.sit !== undefined) {
      const hipY = pose.sit / size + 0.1; // hip joints a thigh's thickness above the seat
      pelvis.position.y += (hipY - pelvis.position.y) * k;
      pelvis.rotation.y += -pelvis.rotation.y * k;
      // Knees bent so the feet reach the floor
      const drop = THREE.MathUtils.clamp((hipY - 0.02 - 0.07) / SHIN, -1, 1);
      legs.forEach((leg) => {
        toX(leg.hip, -Math.PI / 2 + 0.05, k);
        leg.hip.rotation.z += (leg.side * 0.06 - leg.hip.rotation.z) * k; // knees a little apart
        toX(leg.knee, Math.acos(drop) - 0.05, k);
        toX(leg.ankle, 0, k);
      });
      toX(torso, -0.12, k); // leaning back
      toX(head, 0.08, k);
      arms.forEach((arm) => {
        if (holdPose(arm, k)) return; // eating on the sofa
        toX(arm.shoulder, -0.45, k);
        arm.shoulder.rotation.z += (arm.side * 0.12 - arm.shoulder.rotation.z) * k;
        toX(arm.elbow, -0.95, k); // hands resting on the thighs
        toX(arm.wrist, 0.3, k);
      });
      return;
    }

    // ---- Fixed pose (ragdoll) ----
    if (pose) {
      toX(torso, 0, k);
      legs.forEach((leg) => {
        toX(leg.hip, pose.legs, k);
        leg.hip.rotation.z += (leg.side * pose.spread - leg.hip.rotation.z) * k;
        toX(leg.knee, 0.3, k);
        toX(leg.ankle, 0, k);
      });
      arms.forEach((arm) => {
        toX(arm.shoulder, pose.arms, k);
        arm.shoulder.rotation.z += (arm.side * 0.4 - arm.shoulder.rotation.z) * k;
        toX(arm.elbow, -0.4, k);
        toX(arm.wrist, 0, k);
      });
      return;
    }

    // ---- Walking / standing ----
    const moving = speed > 0.05;
    if (moving) phase += dt * speed * 2.1;
    amp += ((moving ? Math.min(speed / 4, 1.25) : 0) - amp) * ease(dt, 6);
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    pelvis.position.y = PELVIS_Y + amp * 0.025 * Math.abs(c) - amp * 0.02; // bob
    pelvis.rotation.y = s * 0.08 * amp; // hips turn with the stride
    torso.rotation.y = -s * 0.14 * amp; // shoulders turn the other way
    toX(torso, amp * 0.06, k); // lean into it a little
    legs.forEach((leg) => {
      const swing = -leg.side * s; // left leg (side -1) forward when s > 0
      toX(leg.hip, -swing * 0.5 * amp, k);
      // The knee bends most while the leg swings forward
      const forward = Math.max(0, -leg.side * c);
      toX(leg.knee, amp * (0.08 + 0.85 * forward), k);
      toX(leg.ankle, -amp * 0.25 * forward + amp * 0.1 * Math.max(0, -swing), k);
    });
    arms.forEach((arm) => {
      const swing = arm.side * s; // arms swing opposite to their legs
      if (holdPose(arm, k)) return;
      if (person.userData.carry && arm.side < 0) { // right hand: holding a basket by its handle
        toX(arm.shoulder, swing * 0.08 * amp, k);
        arm.shoulder.rotation.z += (-0.16 - arm.shoulder.rotation.z) * k; // a little out from the leg
        toX(arm.elbow, -0.08, k);
        toX(arm.wrist, 0, k);
        return;
      }
      toX(arm.shoulder, swing * 0.42 * amp, k);
      arm.shoulder.rotation.z += (arm.side * 0.07 - arm.shoulder.rotation.z) * k; // hang a little away from the body
      toX(arm.elbow, -0.12 - amp * (0.25 + 0.35 * Math.max(0, -swing)), k); // bends more when forward
      toX(arm.wrist, 0, k);
    });
  };

  return person;
}

// Soft knit cotton (tinted by the material color)
function fabricTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.04})`;
    ctx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 1, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Denim: diagonal twill with lighter worn threads
function denimTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(0,0,30,0.16)';
  for (let i = -size; i < size * 2; i += 3) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.1 + Math.random() * 0.15})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
