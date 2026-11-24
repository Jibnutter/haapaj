import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// First-person arms: "First Person arms" (public/models/fp-arms.glb, see CREDITS.md), a
// rigged pair of arms in black sleeves and fingerless gloves, hung on the camera. Shown on
// foot in first person, instead of the player model's own arms (which are hidden then).
//
// The arms bob and sway as you walk and lag a little behind the mouse. Each arm is posed
// with two-bone IK (shoulder → elbow → wrist) toward a target in the model's space:
//   idle     both hands out in front, low
//   holding  food (person.userData.leftHold 'front'): the left hand lifts it into view;
//            'eat': to the mouth. The food itself moves from the player model's hand into
//            this left hand while it's shown.
//   carrying a basket (person.userData.carry): the right arm hangs down out of view.
//
// createFpArms(camera, person) → { update(dt, visible) }

const SCALE = 0.0125; // model units → m
const OFFSET = new THREE.Vector3(0, -0.11, 0); // below the eye
// From the palm to where the held food's hand-frame origin goes (model units)
const PALM = new THREE.Vector3(-5, (-0.03 - 0.05) / SCALE, -0.12 / SCALE);

// Wrist targets in model space (+z forward, +x the left hand's side, y up; the eye is at
// y ≈ 9 with OFFSET)
const TARGETS = {
  left: { idle: [20, -6, 23], front: [10, -7, 25], eat: [4, -9, 17] },
  right: { idle: [-19.5, -6, 23], carry: [-21, -30, 4] },
};

export function createFpArms(camera, person) {
  const root = new THREE.Group();
  root.position.copy(OFFSET);
  root.rotation.y = Math.PI; // the model looks along +z, the camera along -z
  root.scale.setScalar(SCALE);
  root.visible = false;
  camera.add(root);

  // The player model's own arm meshes (hidden while these are shown); anything added to its
  // hands later (food) isn't in this list
  const ownArmMeshes = [];
  for (const hand of [person.userData.leftHand, person.userData.rightHand]) {
    hand.parent.parent.traverse((o) => { if (o.isMesh) ownArmMeshes.push(o); });
  }
  // What the left hand holds at the start is part of the hand; anything added later is food
  const ownSet = new Set(person.userData.leftHand.children);

  let model = null;
  let arms = null; // { left, right }: { upper, fore, wrist, bindUpper, bindFore, a, b, pole, target }
  let anchor = null; // in the left hand: held food goes here
  let knuckle = null; // the left middle finger's base
  new GLTFLoader().load('/models/fp-arms.glb', (gltf) => {
    model = gltf.scene;
    const bones = {};
    model.traverse((o) => {
      if (o.isBone) bones[o.name] = o;
      if (o.isMesh) {
        o.frustumCulled = false;
        o.castShadow = false;
        o.receiveShadow = false;
      }
    });
    root.add(model);
    root.updateMatrixWorld(true);
    const arm = (u, f, w, side) => {
      const p = (b) => model.worldToLocal(b.getWorldPosition(new THREE.Vector3()));
      const [S, E, W] = [p(bones[u]), p(bones[f]), p(bones[w])];
      return {
        upper: bones[u], fore: bones[f], wrist: bones[w],
        bindUpper: bones[u].quaternion.clone(), bindFore: bones[f].quaternion.clone(),
        a: S.distanceTo(E), b: E.distanceTo(W),
        pole: new THREE.Vector3(side, -1.2, -0.3), // elbows out and down
        target: new THREE.Vector3(...(side > 0 ? TARGETS.left.idle : TARGETS.right.idle)),
      };
    };
    arms = { left: arm('L_arm_02', 'L_elbow_03', 'L_wrist_04', 1), right: arm('R_arm_025', 'R_elbow_026', 'R_wrist_027', -1) };
    // Held food: at the left palm (placed every frame), upright, at life size. The food
    // comes with the hand-frame offset and tilt it had in the player model's hand
    // (apartment.js: 12 cm down the hand, stood up with a quarter turn), undone here.
    anchor = new THREE.Object3D();
    anchor.scale.setScalar(1 / SCALE);
    anchor.rotation.set(-Math.PI / 2, 0, 0);
    root.add(anchor);
    knuckle = bones.L_middle1_012;
  }, undefined, (err) => console.error('Could not load the first-person arms', err));

  // ---- Two-bone IK in the model's space ----
  const S = new THREE.Vector3(), E = new THREE.Vector3(), T = new THREE.Vector3(), dir = new THREE.Vector3(), perp = new THREE.Vector3();
  const cur = new THREE.Vector3(), want = new THREE.Vector3(), child = new THREE.Vector3();
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qd = new THREE.Quaternion();
  const toWorld = (v) => model.localToWorld(v);
  // Turn bone (in world space) so its child points at `to` (world)
  function aim(bone, childBone, to) {
    bone.updateWorldMatrix(true, true);
    bone.getWorldPosition(S);
    childBone.getWorldPosition(child);
    cur.subVectors(child, S).normalize();
    want.subVectors(to, S).normalize();
    qd.setFromUnitVectors(cur, want);
    bone.getWorldQuaternion(qa).premultiply(qd);
    bone.parent.getWorldQuaternion(qb).invert();
    bone.quaternion.copy(qb.multiply(qa));
    bone.updateWorldMatrix(false, true);
  }
  function solve(arm) {
    arm.upper.quaternion.copy(arm.bindUpper);
    arm.fore.quaternion.copy(arm.bindFore);
    arm.upper.updateWorldMatrix(true, true);
    model.worldToLocal(arm.upper.getWorldPosition(S));
    T.copy(arm.target);
    dir.subVectors(T, S);
    const d = THREE.MathUtils.clamp(dir.length(), Math.abs(arm.a - arm.b) + 0.01, arm.a + arm.b - 0.01);
    dir.normalize();
    T.copy(S).addScaledVector(dir, d);
    const cosA = (arm.a * arm.a + d * d - arm.b * arm.b) / (2 * arm.a * d);
    perp.copy(arm.pole).addScaledVector(dir, -arm.pole.dot(dir)).normalize();
    E.copy(S).addScaledVector(dir, cosA * arm.a).addScaledVector(perp, Math.sqrt(Math.max(0, 1 - cosA * cosA)) * arm.a);
    aim(arm.upper, arm.fore, toWorld(E.clone()));
    aim(arm.fore, arm.wrist, toWorld(T.clone()));
  }

  // ---- Moving the held food between the player model's hand and these arms ----
  function moveHeld(from, to) {
    for (const c of [...from.children]) {
      if (ownSet.has(c) || c.isBone) continue;
      to.add(c); // keeps its local position, rotation and scale
    }
  }

  let phase = 0;
  let bob = 0;
  const lastPos = new THREE.Vector3();
  let lastYaw = 0, lastPitch = 0;
  const sway = new THREE.Vector2();
  const goal = new THREE.Vector3();

  function update(dt, visible) {
    const show = visible && !!arms;
    if (show !== root.visible) {
      root.visible = show;
      for (const m of ownArmMeshes) m.visible = !show;
      if (arms) {
        if (show) moveHeld(person.userData.leftHand, anchor);
        else moveHeld(anchor, person.userData.leftHand);
      }
      camera.getWorldPosition(lastPos);
      lastYaw = camera.rotation.y;
      lastPitch = camera.rotation.x;
    }
    if (!show) return;
    if (person.userData.leftHand.children.some((c) => !ownSet.has(c) && !c.isBone)) moveHeld(person.userData.leftHand, anchor);

    // Walking bob: from how fast the camera moves over the ground
    const p = camera.getWorldPosition(new THREE.Vector3());
    const speed = dt > 0 ? Math.hypot(p.x - lastPos.x, p.z - lastPos.z) / dt : 0;
    lastPos.copy(p);
    bob += (Math.min(1, speed / 4) - bob) * Math.min(1, dt * 6);
    phase += dt * (4 + speed * 1.6);
    // Sway: the arms lag behind turning
    const dyaw = Math.atan2(Math.sin(camera.rotation.y - lastYaw), Math.cos(camera.rotation.y - lastYaw));
    const dpitch = camera.rotation.x - lastPitch;
    lastYaw = camera.rotation.y;
    lastPitch = camera.rotation.x;
    sway.x = THREE.MathUtils.clamp(sway.x + dyaw * 0.5, -0.05, 0.05);
    sway.y = THREE.MathUtils.clamp(sway.y - dpitch * 0.5, -0.04, 0.04);
    sway.multiplyScalar(Math.exp(-dt * 8));
    root.position.set(
      OFFSET.x + Math.sin(phase) * 0.012 * bob + sway.x,
      OFFSET.y - Math.abs(Math.cos(phase)) * 0.014 * bob + 0.004 * Math.sin(phase * 0.5) * (1 - bob) + sway.y,
      OFFSET.z,
    );

    // Pose
    const hold = person.userData.leftHold;
    const k = Math.min(1, dt * 7);
    arms.left.target.lerp(goal.set(...TARGETS.left[hold === 'eat' ? 'eat' : hold ? 'front' : 'idle']), k);
    arms.right.target.lerp(goal.set(...TARGETS.right[person.userData.carry ? 'carry' : 'idle']), k);
    solve(arms.left);
    solve(arms.right);
    // The food sits in the left palm: a bit past the wrist along the forearm, and up
    model.worldToLocal(arms.left.wrist.getWorldPosition(T));
    model.worldToLocal(knuckle.getWorldPosition(E));
    anchor.position.copy(T).lerp(E, 0.6).add(PALM);
  }

  return { update, root, get arms() { return arms; } };
}
