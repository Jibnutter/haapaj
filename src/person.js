import * as THREE from 'three';

// A simple low-poly person (about 1.8 m tall) built from basic shapes.
// Arms and legs hang from pivot groups at the shoulders and hips so they can swing.
export function createPerson({
  shirt = 0x3b6fd8,
  pants = 0x2d2d3a,
  skin = 0xf1c27d,
  hair = 0x3b2a1a,
} = {}) {
  const person = new THREE.Group();
  person.name = 'person';

  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  const skinMat = mat(skin);
  const shirtMat = mat(shirt);
  const pantsMat = mat(pants);
  const hairMat = mat(hair);
  const shoeMat = mat(0x222222);

  const part = (geometry, material, parent, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Torso
  part(new THREE.BoxGeometry(0.5, 0.6, 0.28), shirtMat, person, 0, 1.25, 0);

  // Head
  const head = new THREE.Group();
  head.position.y = 1.55;
  person.add(head);
  part(new THREE.BoxGeometry(0.12, 0.08, 0.12), skinMat, head, 0, 0.04, 0); // neck
  part(new THREE.BoxGeometry(0.3, 0.32, 0.3), skinMat, head, 0, 0.24, 0);
  part(new THREE.BoxGeometry(0.32, 0.1, 0.32), hairMat, head, 0, 0.4, 0);
  part(new THREE.BoxGeometry(0.32, 0.2, 0.08), hairMat, head, 0, 0.3, -0.13);
  // Eyes on the front (+z is forward)
  const eyeMat = mat(0x111111);
  part(new THREE.BoxGeometry(0.05, 0.05, 0.02), eyeMat, head, -0.07, 0.26, 0.15);
  part(new THREE.BoxGeometry(0.05, 0.05, 0.02), eyeMat, head, 0.07, 0.26, 0.15);

  // Where a first-person camera goes (between the eyes, looking along +z)
  const eye = new THREE.Object3D();
  eye.position.set(0, 0.26, 0.12);
  head.add(eye);
  person.userData.head = head;
  person.userData.eye = eye;

  // Limbs: the pivot sits at the joint, the mesh hangs below it
  const limb = (x, y, w, h, material, endMat, endH) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    person.add(pivot);
    part(new THREE.BoxGeometry(w, h, w), material, pivot, 0, -h / 2, 0);
    part(new THREE.BoxGeometry(w * 1.02, endH, w * (endMat === shoeMat ? 1.4 : 1.02)), endMat, pivot,
      0, -h - endH / 2, endMat === shoeMat ? 0.04 : 0);
    return pivot;
  };

  const leftArm = limb(-0.33, 1.52, 0.14, 0.52, shirtMat, skinMat, 0.12);
  const rightArm = limb(0.33, 1.52, 0.14, 0.52, shirtMat, skinMat, 0.12);
  const leftLeg = limb(-0.13, 0.95, 0.18, 0.85, pantsMat, shoeMat, 0.1);
  const rightLeg = limb(0.13, 0.95, 0.18, 0.85, pantsMat, shoeMat, 0.1);

  let phase = 0;

  // speed: current ground speed in m/s. Swings limbs while walking, eases back when standing.
  // sitPose: { legs, arms, spread } angles for riding, or null when on foot.
  person.userData.animate = (dt, speed, sitPose = null) => {
    const k = 1 - Math.exp(-dt * 12);
    const lerp = (obj, value, axis = 'x') => (obj.rotation[axis] += (value - obj.rotation[axis]) * k);

    const spread = sitPose ? sitPose.spread : 0;
    lerp(leftLeg, -spread, 'z');
    lerp(rightLeg, spread, 'z');

    if (sitPose) {
      lerp(leftLeg, sitPose.legs);
      lerp(rightLeg, sitPose.legs);
      lerp(leftArm, sitPose.arms);
      lerp(rightArm, sitPose.arms);
      return;
    }

    const moving = speed > 0.01;
    if (moving) phase += dt * speed * 2.2;
    const target = moving ? Math.sin(phase) * Math.min(speed / 4, 1) * 0.8 : 0;
    lerp(leftLeg, target);
    lerp(rightLeg, -target);
    lerp(leftArm, -target);
    lerp(rightArm, target);
  };

  return person;
}
