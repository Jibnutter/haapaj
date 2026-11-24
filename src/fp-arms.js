import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// First-person arms: "First Person arms" (public/models/fp-arms.glb, see CREDITS.md), a
// rigged pair of arms in black sleeves and fingerless gloves, hung on the camera. Shown on
// foot in first person, instead of the player model's own arms (which are hidden then).
//
// The arms bob and sway as you walk and lag a little behind the mouse. Each arm is posed
// with two-bone IK (shoulder → elbow → wrist) toward a target in the model's space:
//   idle     both arms hang at your sides (out of view)
//   reaching the right hand reaches out toward what the shelf/fridge cursor is on
//   holding  food (person.userData.leftHold 'front'): the left hand lifts it into view;
//            'eat' / 'drink' / 'puff': to the mouth; 'smoke': a cigarette held low;
//            'throw': arm out to toss it (consume.js). The held thing moves from the
//            player model's hand into this left hand while it's shown.
//   person.userData.rightPose 'take' / 'light': the right hand takes a cigarette from the
//            pack and lights it.
//   carrying a basket (person.userData.carry): the right arm hangs down out of view.
//
// createFpArms(camera, person) → { update(dt, visible, reach) }

const SCALE = 0.0125; // model units → m
const OFFSET = new THREE.Vector3(0, -0.11, 0); // below the eye
// From the palm to where the held food's hand-frame origin goes (model units)
// The right hand stops a little short of (in front of, below) what it reaches for
const REACH_OFFSET = new THREE.Vector3(-2, -3, 0);
const REACH = 0.5; // m from the eye
// Held things sit higher in the fist in some poses (model units): the can up at the lips
const HOLD_LIFT = { snus: [-2, 6, 2], drink: [-2, 9, 0], puff: [-3, 10, 0], smoke: [-1, 9, 0], throw: [0, 6, 0] };
const PALM = new THREE.Vector3(-5, (-0.03 - 0.05) / SCALE, -0.12 / SCALE);
const R_PALM = new THREE.Vector3(0, -0.03 / SCALE, -0.12 / SCALE); // (a held thing's hand-frame offset undone)

// Wrist targets in model space (+z forward, +x the left hand's side, y up; the eye is at
// y ≈ 9 with OFFSET)
const TARGETS = {
  // idle: hanging at your side (out of view); front: holding something up; eat/drink/puff:
  // to the mouth; smoke: cigarette held low between drags; throw: arm out to toss it
  left: { idle: [23, -36, 2], front: [10, -7, 25], eat: [4, -4, 16], drink: [3, 0, 14], puff: [2, -2, 12],
    smoke: [14, -14, 22], throw: [12, -1, 31], snus: [7, -3, 21] },
  // take: to the left hand (taking a cigarette from the pack); light: the lighter at the tip
  right: { idle: [-23, -36, 2], carry: [-23, -36, 2], take: [3, -8, 24], light: [-4, -8, 15], mouth: [-2, -4, 12] },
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
  const ownSet = new Set([...person.userData.leftHand.children, ...person.userData.rightHand.children]);

  let model = null;
  let arms = null; // { left, right }: { upper, fore, wrist, bindUpper, bindFore, a, b, pole, target }
  let anchor = null; // in the left hand: held food goes here
  let knuckle = null; // the left middle finger's base
  let rAnchor = null; // the same in the right hand (a snus pouch on its way to the mouth)
  let rKnuckle = null;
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
    rAnchor = new THREE.Object3D();
    rAnchor.scale.setScalar(1 / SCALE);
    rAnchor.rotation.set(-Math.PI / 2, 0, 0);
    root.add(rAnchor);
    rKnuckle = bones.R_middle1_036;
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
  const eye = new THREE.Vector3();
  const lift = new THREE.Vector3();

  // reach: a world position the right hand reaches out toward (what the cursor is on), or null
  function update(dt, visible, reach = null) {
    const show = visible && !!arms;
    if (show !== root.visible) {
      root.visible = show;
      for (const m of ownArmMeshes) m.visible = !show;
      if (arms) {
        if (show) {
          moveHeld(person.userData.leftHand, anchor);
          moveHeld(person.userData.rightHand, rAnchor);
        } else {
          moveHeld(anchor, person.userData.leftHand);
          moveHeld(rAnchor, person.userData.rightHand);
        }
      }
      camera.getWorldPosition(lastPos);
      lastYaw = camera.rotation.y;
      lastPitch = camera.rotation.x;
    }
    if (!show) return;
    if (person.userData.leftHand.children.some((c) => !ownSet.has(c) && !c.isBone)) moveHeld(person.userData.leftHand, anchor);
    if (person.userData.rightHand.children.some((c) => !ownSet.has(c) && !c.isBone)) moveHeld(person.userData.rightHand, rAnchor);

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
    arms.left.target.lerp(goal.set(...(TARGETS.left[hold] ?? TARGETS.left[hold ? 'front' : 'idle'])), k);
    const rightPose = person.userData.rightPose;
    if (rightPose) goal.set(...TARGETS.right[rightPose]);
    else if (reach) {
      // Along your line of sight toward it, at arm's length, so you see the hand go for it
      camera.getWorldPosition(eye);
      goal.copy(reach).sub(eye);
      goal.multiplyScalar(Math.min(REACH, goal.length() - 0.05) / goal.length()).add(eye);
      model.worldToLocal(goal).add(REACH_OFFSET);
    }
    else goal.set(...TARGETS.right[person.userData.carry ? 'carry' : 'idle']);
    arms.right.target.lerp(goal, reach && !rightPose ? Math.min(1, dt * 9) : k);
    solve(arms.left);
    solve(arms.right);
    // The food sits in the left palm: a bit past the wrist along the forearm, and up
    model.worldToLocal(arms.left.wrist.getWorldPosition(T));
    model.worldToLocal(knuckle.getWorldPosition(E));
    lift.lerp(goal.set(...(HOLD_LIFT[hold] ?? [0, 0, 0])), k);
    anchor.position.copy(T).lerp(E, 0.6).add(PALM).add(lift);
    // Right: between the fingertips
    model.worldToLocal(arms.right.wrist.getWorldPosition(T));
    model.worldToLocal(rKnuckle.getWorldPosition(E));
    rAnchor.position.copy(T).lerp(E, 1.3).add(R_PALM);
  }

  return { update, root, get arms() { return arms; } };
}
