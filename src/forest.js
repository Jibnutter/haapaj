import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_SIZE } from './config.js';

// The edge of the world: a chain-link fence all the way around the town, and a forest
// outside it (spruces and pines, with birches here and there) on a darker forest floor
// that reaches out into the haze. Everything is instanced or merged: a handful of draw
// calls for thousands of trees.
//
// Returns { colliders } for the fence.

const FENCE_AT = WORLD_SIZE / 2 - 0.8; // m from the middle to the fence line
const FENCE_HEIGHT = 2.2;
const POST_SPACING = 3;
const FOREST_FROM = WORLD_SIZE / 2 + 3; // trees start just outside the fence
const FOREST_TO = WORLD_SIZE / 2 + 110;
const TREE_SPACING = 4.6; // m between trees (jittered)

export function createForest(scene) {
  const random = seededRandom(7041);
  const rand = (a, b) => a + random() * (b - a);
  const e = FENCE_AT;

  // ---- Forest floor: a big dark plane under the town's ground, reaching past the fence ----
  const floorSize = (FOREST_TO + 60) * 2;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(floorSize, floorSize).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: forestFloorTexture(floorSize), roughness: 1 }));
  floor.position.y = -0.02;
  floor.receiveShadow = true;
  scene.add(floor);

  // ---- Fence: posts, a top rail and chain-link mesh along all four sides ----
  const metal = new THREE.MeshStandardMaterial({ color: 0x8a9096, metalness: 0.7, roughness: 0.45 });
  const sides = [ // start and end of each side
    [-e, -e, e, -e], [e, -e, e, e], [e, e, -e, e], [-e, e, -e, -e],
  ];
  const posts = [];
  const panels = [];
  const rails = [];
  for (const [x0, z0, x1, z1] of sides) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const dx = (x1 - x0) / len;
    const dz = (z1 - z0) / len;
    for (let t = 0; t < len; t += POST_SPACING) posts.push([x0 + dx * t, z0 + dz * t]);
    // One long quad of chain-link, UVs in meters so the mesh pattern doesn't stretch
    const quad = new THREE.PlaneGeometry(len, FENCE_HEIGHT - 0.1);
    const uv = quad.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / 1.2, uv.getY(i) * (FENCE_HEIGHT - 0.1) / 1.2);
    quad.rotateY(-Math.atan2(dz, dx));
    quad.translate((x0 + x1) / 2, (FENCE_HEIGHT - 0.1) / 2 + 0.05, (z0 + z1) / 2);
    panels.push(quad);
    // Top rail
    const rail = new THREE.CylinderGeometry(0.03, 0.03, len, 6).rotateZ(Math.PI / 2).rotateY(-Math.atan2(dz, dx));
    rail.translate((x0 + x1) / 2, FENCE_HEIGHT, (z0 + z1) / 2);
    rails.push(rail);
  }
  const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.045, 0.05, FENCE_HEIGHT + 0.1, 8).translate(0, (FENCE_HEIGHT + 0.1) / 2, 0), metal, posts.length);
  const m = new THREE.Matrix4();
  posts.forEach(([x, z], i) => postMesh.setMatrixAt(i, m.makeTranslation(x, 0, z)));
  postMesh.castShadow = true;
  scene.add(postMesh);
  const railMesh = new THREE.Mesh(mergeGeometries(rails), metal);
  railMesh.castShadow = true;
  scene.add(railMesh);
  const meshMat = new THREE.MeshStandardMaterial({
    map: chainLinkTexture(), alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5,
  });
  const panelMesh = new THREE.Mesh(mergeGeometries(panels), meshMat);
  panelMesh.castShadow = true;
  scene.add(panelMesh);

  // ---- Trees: a band all around outside the fence ----
  const spruces = [];
  const birches = [];
  const reach = FOREST_TO;
  for (let x = -reach; x <= reach; x += TREE_SPACING) {
    for (let z = -reach; z <= reach; z += TREE_SPACING) {
      const tx = x + rand(-1.8, 1.8);
      const tz = z + rand(-1.8, 1.8);
      const out = Math.max(Math.abs(tx), Math.abs(tz)); // distance out from the middle (square)
      if (out < FOREST_FROM || out > reach) continue;
      // Thinner right at the fence, denser further in; a few clearings
      const depth = (out - FOREST_FROM) / (reach - FOREST_FROM);
      if (random() < 0.35 - depth * 0.25) continue;
      if (Math.sin(tx * 0.031) * Math.sin(tz * 0.027) > 0.82) continue; // clearing
      const tree = { x: tx, z: tz, scale: rand(0.8, 1.45), rot: rand(0, Math.PI * 2) };
      (random() < 0.16 ? birches : spruces).push(tree);
    }
  }

  // Spruce / pine: a dark stacked cone crown on a short trunk
  const spruceCrown = mergeGeometries([
    new THREE.ConeGeometry(2.4, 4.2, 8).translate(0, 3.6, 0),
    new THREE.ConeGeometry(1.9, 3.6, 8).translate(0, 5.6, 0),
    new THREE.ConeGeometry(1.3, 3.0, 8).translate(0, 7.5, 0),
  ]);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6).translate(0, 1.2, 0);
  const spruceMat = new THREE.MeshStandardMaterial({ color: 0x24402a, roughness: 0.95, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 });
  // Birch: a white trunk with dark marks and a light, round crown
  const birchTrunkGeo = new THREE.CylinderGeometry(0.13, 0.18, 6, 6).translate(0, 3, 0);
  const birchTrunkMat = new THREE.MeshStandardMaterial({ map: birchBarkTexture(), roughness: 0.8 });
  const birchCrownGeo = new THREE.IcosahedronGeometry(2.2, 0).scale(1, 1.3, 1).translate(0, 6.4, 0);
  const birchCrownMat = new THREE.MeshStandardMaterial({ color: 0x5d8a3a, roughness: 0.9, flatShading: true });

  const instanced = (geometry, material, list, colors) => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    list.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, 0, t.z), q.setFromAxisAngle(up, t.rot), new THREE.Vector3(t.scale, t.scale * (0.9 + 0.2 * ((i * 7919) % 13) / 13), t.scale));
      mesh.setMatrixAt(i, m);
      if (colors) mesh.setColorAt(i, c.setHSL(...colors(i)));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  instanced(trunkGeo, trunkMat, spruces);
  instanced(spruceCrown, spruceMat, spruces, () => [0.36 + rand(-0.03, 0.03), 0.35 + rand(-0.1, 0.1), 0.85 + rand(-0.15, 0.2)]);
  instanced(birchTrunkGeo, birchTrunkMat, birches);
  instanced(birchCrownGeo, birchCrownMat, birches, () => [0.26 + rand(-0.03, 0.04), 0.5, 0.9 + rand(-0.15, 0.2)]);

  // The fence is solid (thin walls just inside the world's edge)
  const colliders = sides.map(([x0, z0, x1, z1]) => ({
    x: (x0 + x1) / 2, z: (z0 + z1) / 2,
    hw: x0 === x1 ? 0.1 : Math.abs(x1 - x0) / 2, hd: z0 === z1 ? 0.1 : Math.abs(z1 - z0) / 2, rot: 0,
  }));
  return { colliders };
}

// Chain-link: diagonal wires in a diamond pattern on a transparent background
function chainLinkTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = '#c9ced3';
  ctx.lineWidth = 3;
  const cells = 4; // diamonds per tile (one tile = 1.2 m)
  const step = size / cells;
  for (let i = -cells; i <= cells * 2; i++) {
    ctx.beginPath();
    ctx.moveTo(i * step, 0);
    ctx.lineTo(i * step + size, size);
    ctx.moveTo(i * step, size);
    ctx.lineTo(i * step + size, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Moss, needles and dirt for the forest floor
function forestFloorTexture(size) {
  const px = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#3b4a2a';
  ctx.fillRect(0, 0, px, px);
  for (let i = 0; i < 6000; i++) {
    const r = Math.random();
    ctx.fillStyle = r < 0.4 ? 'rgba(80,60,35,0.5)' : r < 0.8 ? 'rgba(70,95,45,0.45)' : 'rgba(30,40,22,0.5)';
    ctx.fillRect(Math.random() * px, Math.random() * px, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(size / 6, size / 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// White birch bark with dark horizontal marks
function birchBarkTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e9e6dc';
  ctx.fillRect(0, 0, 32, 128);
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(30,28,25,${0.5 + Math.random() * 0.4})`;
    ctx.fillRect(Math.random() * 32, Math.random() * 128, 3 + Math.random() * 10, 1 + Math.random() * 2.5);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Small deterministic random number generator (mulberry32), so the forest is the same every time
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
