import * as THREE from 'three';

const ROAD_WIDTH = 7; // m (two lanes)
const TEXTURE_LENGTH = 8; // m of road covered by one repeat of the texture
const ROAD_Y = 0.02; // just above the ground to avoid flickering

// Road layout: a ring road around the map and two straight roads crossing in the middle.
const RING = [
  [0, 60], [48, 48], [62, 0], [44, -46], [0, -58], [-50, -44], [-60, 0], [-46, 50],
];

export function createRoads(scene) {
  const roads = new THREE.Group();
  roads.name = 'roads';
  scene.add(roads);

  const roadMat = roadMaterial(createRoadTexture(true));
  const plainMat = roadMaterial(createRoadTexture(false));

  const ring = new THREE.CatmullRomCurve3(RING.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  const northSouth = new THREE.LineCurve3(new THREE.Vector3(0, 0, -58), new THREE.Vector3(0, 0, 60));
  const eastWest = new THREE.LineCurve3(new THREE.Vector3(-60, 0, 0), new THREE.Vector3(62, 0, 0));

  for (const curve of [ring, northSouth, eastWest]) {
    roads.add(roadMesh(curve, roadMat));
  }

  // Plain asphalt over every crossing so the lane markings don't overlap
  const crossings = [[0, 0], [0, -58], [0, 60], [-60, 0], [62, 0]];
  for (const [x, z] of crossings) {
    const patch = new THREE.Mesh(new THREE.CircleGeometry(ROAD_WIDTH * 0.75, 32), plainMat);
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(x, ROAD_Y + 0.005, z);
    patch.receiveShadow = true;
    roads.add(patch);
  }

  return roads;
}

function roadMaterial(map) {
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}

// A flat strip following the curve. u runs across the road, v along it (in texture repeats).
function roadMesh(curve, material) {
  const length = curve.getLength();
  const segments = Math.max(2, Math.ceil(length / 1.5));
  const positions = [];
  const uvs = [];
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    side.crossVectors(up, tangent).normalize().multiplyScalar(ROAD_WIDTH / 2);
    positions.push(point.x - side.x, ROAD_Y, point.z - side.z);
    positions.push(point.x + side.x, ROAD_Y, point.z + side.z);
    const v = (t * length) / TEXTURE_LENGTH;
    uvs.push(0, v, 1, v);
    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Make sure the strip faces up whichever way the curve runs
  if (geometry.attributes.normal.getY(0) < 0) {
    for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]];
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
  }

  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

// Asphalt texture, optionally with white edge lines and a dashed center line.
function createRoadTexture(markings) {
  const w = 256;
  const h = 256 * (TEXTURE_LENGTH / ROAD_WIDTH);
  const pxPerM = w / ROAD_WIDTH;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#4a4a4f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 6000; i++) {
    const shade = 55 + Math.random() * 40;
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade + 4}, 0.5)`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
  }

  if (markings) {
    const lineW = 0.15 * pxPerM;
    const inset = 0.3 * pxPerM;
    ctx.fillStyle = '#e8e8e0';
    ctx.fillRect(inset, 0, lineW, h);
    ctx.fillRect(w - inset - lineW, 0, lineW, h);
    // Dashes: 3 m line, 5 m gap
    ctx.fillRect(w / 2 - lineW / 2, 0, lineW, 3 * pxPerM);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (!markings) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(1.5, 1.5);
  }
  return tex;
}
