import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// A person (1.8 m tall) made from a low-poly mannequin model (public/models/person.glb).
// The model is one mesh, so it is cut into head, torso, arms and legs here, and the arms
// and legs hang from pivot groups at the shoulders and hips so they can swing.
// +z is forward. The model loads in the background; the person is empty until then.

const HEIGHT = 1.8;
const SHOULDER = { x: 0.22, y: 1.42 };
const HIP = { x: 0.09, y: 0.9 };
const NECK = 1.54;

const loader = new GLTFLoader();
let modelGeometry = null; // shared, loaded once
const waiting = [];
loader.load('/models/person.glb', (gltf) => {
  gltf.scene.updateMatrixWorld(true);
  let mesh;
  gltf.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  const geometry = mesh.geometry.toNonIndexed().applyMatrix4(mesh.matrixWorld);
  // The model faces -z and is about 8.5 units tall: turn it around, stand it on the
  // ground, center it and scale it to HEIGHT
  geometry.rotateY(Math.PI / 2);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const center = box.getCenter(new THREE.Vector3());
  geometry.translate(-center.x, -box.min.y, -center.z);
  const s = HEIGHT / (box.max.y - box.min.y);
  geometry.scale(s, s, s);
  modelGeometry = geometry;
  waiting.splice(0).forEach((build) => build());
});

export function createPerson({
  shirt = 0x3b6fd8,
  pants = 0x2d2d3a,
  skin = 0xf1c27d,
} = {}) {
  const person = new THREE.Group();
  person.name = 'person';

  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true });
  const skinMat = mat(skin);
  const shirtMat = mat(shirt);
  const pantsMat = mat(pants);
  const shoeMat = mat(0x222222);

  const head = new THREE.Group();
  head.position.y = NECK;
  person.add(head);

  // Where a first-person camera goes (between the eyes, looking along +z)
  const eye = new THREE.Object3D();
  eye.position.set(0, 0.13, 0.08);
  head.add(eye);
  person.userData.head = head;
  person.userData.eye = eye;

  const pivot = (x, y) => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    person.add(g);
    return g;
  };
  const leftArm = pivot(-SHOULDER.x, SHOULDER.y);
  const rightArm = pivot(SHOULDER.x, SHOULDER.y);
  const leftLeg = pivot(-HIP.x, HIP.y);
  const rightLeg = pivot(HIP.x, HIP.y);

  // Sort every triangle into a body part by where its middle is, and color it like
  // clothes: shirt, trousers, skin on the head and hands, shoes on the feet
  function build() {
    const pos = modelGeometry.attributes.position;
    const parts = new Map(); // key -> { parent, material, positions[] }
    const add = (key, parent, material, origin, tri) => {
      if (!parts.has(key)) parts.set(key, { parent, material, origin, positions: [] });
      const p = parts.get(key);
      for (const v of tri) p.positions.push(v.x - origin.x, v.y - origin.y, v.z - origin.z);
    };
    const zero = new THREE.Vector3();
    const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const mid = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      tri.forEach((v, k) => v.fromBufferAttribute(pos, i + k));
      mid.copy(tri[0]).add(tri[1]).add(tri[2]).divideScalar(3);
      const ax = Math.abs(mid.x);
      const side = mid.x < 0 ? 'left' : 'right';
      if (mid.y > NECK) {
        add('head', head, skinMat, new THREE.Vector3(0, NECK, 0), tri);
      } else if (mid.y < HIP.y - 0.02 && ax < 0.2) {
        const leg = side === 'left' ? leftLeg : rightLeg;
        const foot = mid.y < 0.07;
        add(`${side}Leg${foot ? 'Foot' : ''}`, leg, foot ? shoeMat : pantsMat, leg.position, tri);
      } else if (ax > (mid.y > 1.35 ? 0.19 : 0.165) && mid.y < SHOULDER.y + 0.03) {
        const arm = side === 'left' ? leftArm : rightArm;
        const hand = mid.y < 0.97;
        add(`${side}Arm${hand ? 'Hand' : ''}`, arm, hand ? skinMat : shirtMat, arm.position, tri);
      } else {
        add(mid.y < 1.0 ? 'hips' : 'torso', person, mid.y < 1.0 ? pantsMat : shirtMat, zero, tri);
      }
    }
    for (const { parent, material, positions } of parts.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, material);
      m.castShadow = true;
      parent.add(m);
    }
  }
  if (modelGeometry) build();
  else waiting.push(build);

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
