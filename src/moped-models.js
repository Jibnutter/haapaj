import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createFiddyEngine } from './engine-model.js';
import { createSpokedWheel } from './wheel-model.js';

// The 3D models a moped can look like, and how to rig each one: which parts spin with
// the wheels and which turn with the handlebars, where the rider sits and where the
// headlight is. Every model is scaled so its wheels get WHEEL_RADIUS.
//
// All model facts are in the file's own units, after its node transforms, with +y up and
// +z forward. axleY is the height of the wheel axles.
export const WHEEL_RADIUS = 0.3; // m

const MODELS = {
  // "mopo" by constantin.parvu, CC-BY-4.0 (see CREDITS.md)
  mopo: {
    url: '/models/mopo.glb',
    wheelRadius: 0.649,
    axleY: 0,
    frontWheelZ: -0.022,
    rearWheelZ: -3.065,
    centerX: -0.07,
    rake: Math.atan2(0.42, 1.8), // the fork runs from the axle up to the bars
    // Parts are separate nodes in this file
    parts: {
      frontWheel: ['Cylinder007_18', 'Cylinder002_1'], // tire + axle
      rearWheel: ['Cylinder005_9', 'Cylinder006_14'],
      // Front wheel, forks, bars, grips, number plate, front fender
      steering: ['Cylinder004_2', 'Cylinder001_5', 'Cylinder003_6', 'Cylinder008_26', 'Cylinder009_27',
        'Cylinder010_28', 'Cylinder011_29', 'Cube017_17', 'Cube018_19', 'Cube_3', 'Cube001_4', 'Cube019_20'],
    },
    paintMaterial: 'material_0', // the plain white material on the frame and plastics
    exhaust: true, // has a mount for the krm expansion chamber
    // m, body frame: up from the ground, forward from the middle between the wheels.
    // engine: where the 50cc engine block sits, in the empty triangle of the frame
    engine: { up: 0.46, fwd: -0.04, scale: 1.1 },
    // Supermoto wheels with spokes replace the model's solid wheels (its tyre parts are
    // hidden; the axles stay)
    supermoto: { hide: ['Cylinder007_18', 'Cylinder005_9'] },
    seat: { up: 0.06, fwd: -0.22 },
    riderPose: { legs: -0.55, arms: -1.05, spread: 0.18 },
    // Where the rider's hands and feet go (m, body frame; side = out from the middle)
    grips: { side: 0.36, up: 1.145, fwd: 0.52 },
    pegs: { side: 0.2, up: 0.36, fwd: -0.08 },
    headlight: { up: 1.01, fwd: 0.59 },
  },

  // "Moped of Pain and Suffering" by nytemart, CC-BY-4.0 (see CREDITS.md)
  pain: {
    url: '/models/pain.glb',
    wheelRadius: 1.795,
    axleY: 1.915,
    frontWheelZ: 7.12,
    rearWheelZ: -3.325,
    centerX: 0.56,
    rake: 0.56, // scooter steering column, about 32° back
    // The whole scooter is one mesh, so it is cut into its separate pieces and each piece
    // goes where its bounding box fits (checked in this order)
    split: {
      frontWheel: { z: [5.3, 9.0], y: [0, 3.8] }, // tyre, rim, spokes, axle
      rearWheel: { z: [-5.2, -1.5], y: [0, 3.8] },
      steering: { z: [3.3, 7.3], y: [1.8, 9.5] }, // forks, bars, mirrors, headlight
      hidden: { z: [1.6, 2.0], y: [-0.2, 1.6] }, // the kickstand, which would stay down while riding
    },
    // Almost fully metallic in the file, which renders black without reflections to show
    material: { metalness: 0.25, roughness: 0.55 },
    exhaust: false,
    seat: { up: 0.12, fwd: -0.47 },
    riderPose: { legs: -0.75, arms: -0.95, spread: 0.2 },
    grips: { side: 0.33, up: 1.22, fwd: 0.36 },
    pegs: { side: 0.15, up: 0.32, fwd: 0.08 }, // on the floorboard
    headlight: { up: 1.08, fwd: 0.54 },
  },
};

const loader = new GLTFLoader();

// Builds the pivot groups for a model right away and adds the model's parts to them once
// the file has loaded (onLoad(rig) is called then). Riding works before that.
//   root          – add to the bike body (pitch and lean)
//     steerAxis   – at the front axle, tilted back like the fork
//       steer     – turns with the handlebars
//         frontSpin
//     rearSpin
export function createRig(name, onLoad) {
  const def = MODELS[name];
  const scale = WHEEL_RADIUS / def.wheelRadius;
  const wheelbase = (def.frontWheelZ - def.rearWheelZ) * scale;

  const root = new THREE.Group();
  const steerAxis = new THREE.Group();
  steerAxis.position.set(0, WHEEL_RADIUS, wheelbase / 2);
  steerAxis.rotation.x = -def.rake;
  root.add(steerAxis);
  const steer = new THREE.Group();
  steerAxis.add(steer);
  const frontSpin = new THREE.Group();
  steer.add(frontSpin);
  const rearSpin = new THREE.Group();
  rearSpin.position.set(0, WHEEL_RADIUS, -wheelbase / 2);
  root.add(rearSpin);

  const rig = {
    name, root, steerAxis, steer, frontSpin, rearSpin, wheelbase,
    exhaust: def.exhaust,
    seat: def.seat,
    riderPose: def.riderPose,
    // Handlebar grips in the steering frame (they turn with the bars), footpegs in the body
    // frame; both [left (-x), right (+x)]
    grips: [-1, 1].map((s) => {
      steerAxis.updateMatrix();
      return new THREE.Vector3(s * def.grips.side, def.grips.up, def.grips.fwd).applyMatrix4(steerAxis.matrix.clone().invert());
    }),
    pegs: [-1, 1].map((s) => new THREE.Vector3(s * def.pegs.side, def.pegs.up, def.pegs.fwd)),
    paintMaterial: null,
    // Headlight position and aim in the steering frame
    headlight: toSteer(def.headlight.up - WHEEL_RADIUS, def.headlight.fwd - wheelbase / 2, def.rake),
    headlightTarget: toSteer(def.headlight.up - WHEEL_RADIUS - 1.75, def.headlight.fwd - wheelbase / 2 + 10.6, def.rake),
  };

  if (def.engine) {
    const engine = createFiddyEngine();
    engine.position.set(0, def.engine.up, def.engine.fwd);
    engine.scale.setScalar(def.engine.scale ?? 1);
    root.add(engine);
  }

  loader.load(def.url, (gltf) => {
    const model = def.split ? splitModel(gltf.scene, def) : gltf.scene;
    model.scale.setScalar(scale);
    model.position.set(
      -def.centerX * scale,
      WHEEL_RADIUS - def.axleY * scale,
      -((def.frontWheelZ + def.rearWheelZ) / 2) * scale,
    );
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      if (def.material) Object.assign(o.material, def.material);
      if (o.material.name === def.paintMaterial) rig.paintMaterial = o.material;
    });
    root.add(model);

    // Move parts into the steering/spinning pivots, keeping where they are
    root.updateMatrixWorld(true);
    const move = (names, parent) => names.forEach((partName) => {
      const node = model.getObjectByName(partName);
      if (node) parent.attach(node);
      else console.warn(`${name} model: missing part ${partName}`);
    });
    const parts = def.parts ?? { frontWheel: ['frontWheel'], rearWheel: ['rearWheel'], steering: ['steering'] };
    move(parts.steering, steer);
    move(parts.frontWheel, frontSpin);
    move(parts.rearWheel, rearSpin);
    if (def.supermoto) {
      for (const partName of def.supermoto.hide) {
        const node = root.getObjectByName(partName); // moved out of the model into the spin pivots by now
        if (node) node.visible = false;
      }
      frontSpin.add(createSpokedWheel({ radius: WHEEL_RADIUS, width: 0.1, disc: 0.13, discSide: -1 }));
      rearSpin.add(createSpokedWheel({ radius: WHEEL_RADIUS, width: 0.125, disc: 0.1, discSide: 1, sprocket: 0.1 }));
    }
    onLoad?.(rig);
  }, undefined, (err) => console.error(`Could not load ${name} model`, err));

  return rig;
}

// Body-frame offset from the front axle (up, forward) -> position in the tilted steering frame
function toSteer(up, fwd, rake) {
  const c = Math.cos(rake);
  const s = Math.sin(rake);
  return new THREE.Vector3(0, up * c - fwd * s, up * s + fwd * c);
}

// Cuts a model made of one big mesh into meshes named frontWheel, rearWheel, steering and
// body. Pieces are found as connected triangles (sharing vertex positions), and each piece
// goes to the first group whose box contains its whole bounding box. A group named
// hidden is left out.
function splitModel(scene, def) {
  scene.updateMatrixWorld(true);
  const out = new THREE.Group();
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry.toNonIndexed();
    geometry.applyMatrix4(mesh.matrixWorld);
    const pos = geometry.attributes.position;
    const count = pos.count / 3;

    // Union-find over triangles, joined where they share a vertex position
    const parent = Array.from({ length: count }, (_, i) => i);
    const find = (i) => {
      while (parent[i] !== i) i = parent[i] = parent[parent[i]];
      return i;
    };
    const firstAt = new Map();
    for (let v = 0; v < pos.count; v++) {
      const key = `${pos.getX(v).toFixed(4)},${pos.getY(v).toFixed(4)},${pos.getZ(v).toFixed(4)}`;
      const t = Math.floor(v / 3);
      if (firstAt.has(key)) parent[find(t)] = find(firstAt.get(key));
      else firstAt.set(key, t);
    }

    // Bounding box of each piece
    const boxes = new Map();
    for (let v = 0; v < pos.count; v++) {
      const root = find(Math.floor(v / 3));
      let b = boxes.get(root);
      if (!b) boxes.set(root, (b = new THREE.Box3()));
      b.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, v));
    }
    const fits = (b, r) => b.min.z >= r.z[0] && b.max.z <= r.z[1] && b.min.y >= r.y[0] && b.max.y <= r.y[1];
    const groupOf = new Map();
    for (const [root, b] of boxes) {
      groupOf.set(root, Object.keys(def.split).find((g) => fits(b, def.split[g])) ?? 'body');
    }

    // One geometry per group, copying every attribute of its triangles
    const names = ['frontWheel', 'rearWheel', 'steering', 'body'];
    for (const name of names) {
      const tris = [];
      for (let t = 0; t < count; t++) if (groupOf.get(find(t)) === name) tris.push(t);
      if (!tris.length) continue;
      const part = new THREE.BufferGeometry();
      for (const [attrName, attr] of Object.entries(geometry.attributes)) {
        const size = attr.itemSize;
        const data = new attr.array.constructor(tris.length * 3 * size);
        tris.forEach((t, i) => {
          for (let k = 0; k < 3 * size; k++) data[i * 3 * size + k] = attr.array[t * 3 * size + k];
        });
        part.setAttribute(attrName, new THREE.BufferAttribute(data, size, attr.normalized));
      }
      const piece = new THREE.Mesh(part, mesh.material);
      piece.name = name;
      out.add(piece);
    }
  });
  return out;
}
