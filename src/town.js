import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_SIZE, ROAD_WIDTH, SIDEWALK_WIDTH, STREETS, PAVED_HALF_WIDTH } from './config.js';
import { flatRectGeometry } from './surfaces.js';

// The rest of the town around the hand-made center: blocks of generated buildings,
// a few parks with trees, and streetlights along every street.
//
// Everything is merged or instanced so a big town stays cheap to draw:
//   all generated walls = 1 mesh, all roofs = 1 mesh, trees = 2 instanced meshes,
//   streetlights = 3 instanced meshes (+ a few real lights near the player at night).

const WINDOW_SIZE = 3.5; // m per window column and per floor
const TILE_WINDOWS = 8; // window texture covers 8 x 8 windows before repeating
const SETBACK = 2; // m from the sidewalk to the buildings
const LAMP_SPACING = 30; // m between streetlights along a street
const NEAR_LIGHTS = 6; // real lights placed at the streetlights closest to the player

// Areas the generator must leave alone (the original center of the map), as x0, z0, x1, z1
const RESERVED = [
  [6, 6, 96, 96], // dirt jumps (the whole south-east center block)
  [-36, -36, -10, -10], // square building
  [-38, 11, -9, 38], // crooked building
  [11, -27, 63, -6], // bike shop, its garage and the forecourt
];

const WALL_COLORS = ['#d9c9a3', '#c9b8a6', '#b9c6cf', '#e3d5c1', '#a8b5a0', '#d6a98e',
  '#c4c4c4', '#e8e0d0', '#9fb3c8', '#cf9f8a', '#b5a58f', '#dcd0b8'];

export function createTown(scene) {
  const random = seededRandom(20261122); // same town every time
  const rand = (a, b) => a + random() * (b - a);
  const colliders = [];
  const walls = [];
  const roofs = [];
  const trees = [];

  const edge = WORLD_SIZE / 2;
  const lines = [-edge, ...STREETS, edge];
  const inset = (v) => (STREETS.includes(v) ? PAVED_HALF_WIDTH + SETBACK : 4);
  const overlapsReserved = (x0, z0, x1, z1) =>
    RESERVED.some(([a, b, c, d]) => x0 < c && x1 > a && z0 < d && z1 > b);

  for (let i = 0; i < lines.length - 1; i++) {
    for (let j = 0; j < lines.length - 1; j++) {
      const x0 = lines[i] + inset(lines[i]);
      const x1 = lines[i + 1] - inset(lines[i + 1]);
      const z0 = lines[j] + inset(lines[j]);
      const z1 = lines[j + 1] - inset(lines[j + 1]);
      const central = Math.abs((x0 + x1) / 2) < 100 && Math.abs((z0 + z1) / 2) < 100;

      if (!central && random() < 0.2) {
        addPark(x0, z0, x1, z1);
        continue;
      }

      // Buildings along all four sides of the block, facing the streets
      const place = (bx0, bz0, bx1, bz1) => {
        if (overlapsReserved(bx0 - 1, bz0 - 1, bx1 + 1, bz1 + 1)) return;
        const cx = (bx0 + bx1) / 2;
        const cz = (bz0 + bz1) / 2;
        // Taller downtown, lower toward the edge of town
        const base = 6 + 30 * Math.exp(-Math.hypot(cx, cz) / 170);
        const floors = Math.max(2, Math.round((base * rand(0.6, 1.4)) / WINDOW_SIZE));
        addBuilding(cx, cz, bx1 - bx0, bz1 - bz0, floors * WINDOW_SIZE);
      };
      const run = (from, to, make) => {
        let p = from;
        while (p < to - 8) {
          const w = Math.min(rand(10, 26), to - p);
          if (w < 8) break;
          make(p, p + w, rand(12, 20));
          p += w + rand(0, 4);
        }
      };
      run(x0, x1, (a, b, d) => place(a, z0, b, z0 + d)); // north side
      run(x0, x1, (a, b, d) => place(a, z1 - d, b, z1)); // south side
      run(z0 + 21, z1 - 21, (a, b, d) => place(x0, a, x0 + d, b)); // west side
      run(z0 + 21, z1 - 21, (a, b, d) => place(x1 - d, a, x1, b)); // east side
    }
  }

  function addBuilding(x, z, width, depth, height) {
    const color = new THREE.Color(WALL_COLORS[Math.floor(random() * WALL_COLORS.length)]);
    walls.push(wallGeometry(x, z, width, depth, height, color));
    roofs.push(flatRectGeometry(x - width / 2, z - depth / 2, x + width / 2, z + depth / 2, height, 4));
    colliders.push({ x, z, hw: width / 2, hd: depth / 2, rot: 0 });
  }

  function addPark(x0, z0, x1, z1) {
    for (let x = x0 + 4; x < x1 - 2; x += 9) {
      for (let z = z0 + 4; z < z1 - 2; z += 9) {
        if (random() < 0.35) continue;
        const tx = x + rand(-3, 3);
        const tz = z + rand(-3, 3);
        trees.push({ x: tx, z: tz, scale: rand(0.8, 1.4), rot: rand(0, Math.PI * 2) });
        colliders.push({ x: tx, z: tz, hw: 0.35, hd: 0.35, rot: 0 });
      }
    }
  }

  // ---- Buildings: one mesh for all walls, one for all roofs ---------------------------
  const windowMaps = createWindowTextures(random);
  const wallMaterial = new THREE.MeshStandardMaterial({
    map: windowMaps.map,
    emissiveMap: windowMaps.lit,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    roughnessMap: windowMaps.rough,
    vertexColors: true,
    roughness: 1,
  });
  const wallMesh = new THREE.Mesh(mergeGeometries(walls), wallMaterial);
  wallMesh.castShadow = true;
  wallMesh.receiveShadow = true;
  scene.add(wallMesh);
  const roofMesh = new THREE.Mesh(mergeGeometries(roofs),
    new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: 0.95 }));
  roofMesh.receiveShadow = true;
  scene.add(roofMesh);

  // ---- Trees ------------------------------------------------------------------------
  const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 2.6, 6).translate(0, 1.3, 0),
    new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 }), trees.length);
  const leafMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.9, 0).translate(0, 3.8, 0),
    new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 0.9, flatShading: true }), trees.length);
  const m = new THREE.Matrix4();
  const leafColor = new THREE.Color();
  trees.forEach((t, i) => {
    m.compose(new THREE.Vector3(t.x, 0, t.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, t.rot, 0)),
      new THREE.Vector3(t.scale, t.scale, t.scale));
    trunkMesh.setMatrixAt(i, m);
    leafMesh.setMatrixAt(i, m);
    leafMesh.setColorAt(i, leafColor.setHSL(0.27 + rand(-0.03, 0.04), 0.45, rand(0.25, 0.36)));
  });
  for (const mesh of [trunkMesh, leafMesh]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  // ---- Streetlights -----------------------------------------------------------------
  const lamps = createStreetlights(scene);

  // night: 0 (day) .. 1 (full night)
  function setNight(night) {
    wallMaterial.emissiveIntensity = night * 1.1;
    lamps.setNight(night);
  }

  return { colliders, setNight, updateLights: lamps.updateNearLights };
}

// Four walls of a box building (no top or bottom), with UVs in meters so the window
// texture lines up on every building, and the building's wall color as a vertex color.
function wallGeometry(x, z, width, depth, height, color) {
  const box = new THREE.BoxGeometry(width, height, depth);
  box.translate(x, height / 2, z);
  // Keep only the side faces: BoxGeometry groups are +x, -x, +y, -y, +z, -z
  const index = box.index.array;
  const keep = [];
  for (const g of [0, 1, 4, 5]) {
    const { start, count } = box.groups[g];
    for (let i = start; i < start + count; i++) keep.push(index[i]);
  }
  box.setIndex(keep);
  box.clearGroups();

  const pos = box.attributes.position;
  const normal = box.attributes.normal;
  const uv = box.attributes.uv;
  const colors = [];
  const tile = WINDOW_SIZE * TILE_WINDOWS;
  for (let i = 0; i < pos.count; i++) {
    const along = Math.abs(normal.getX(i)) > 0.5 ? pos.getZ(i) : pos.getX(i);
    uv.setXY(i, along / tile, pos.getY(i) / tile);
    colors.push(color.r, color.g, color.b);
  }
  box.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return box;
}

// Window grid texture (white walls get tinted by each building's color) and a matching
// "lit windows" texture with a random mix of lights on, used for the glow at night.
function createWindowTextures(random) {
  const size = 512;
  const cell = size / TILE_WINDOWS;
  const make = (draw) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas.getContext('2d'));
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };
  const windowRect = (i, j) => [i * cell + cell * 0.25, j * cell + cell * 0.28, cell * 0.5, cell * 0.46];

  // Each window: glass with a different tint and maybe curtains, a frame, a sill
  const glassTints = ['#6f8496', '#7a8c9c', '#647a8c', '#8496a5', '#5d7183'];
  const looks = [];
  for (let i = 0; i < TILE_WINDOWS * TILE_WINDOWS; i++) {
    looks.push({ tint: glassTints[Math.floor(random() * glassTints.length)], curtain: random() < 0.35, blind: random() < 0.2 });
  }
  const map = make((ctx) => {
    // Plaster: white (tinted per building by vertex colors) with fine grain and faint streaks
    ctx.fillStyle = '#f4f4f2';
    ctx.fillRect(0, 0, size, size);
    for (let n = 0; n < 9000; n++) {
      const v = 200 + Math.floor(random() * 55);
      ctx.fillStyle = `rgba(${v},${v},${v - 6},0.35)`;
      ctx.fillRect(random() * size, random() * size, 1.5, 1.5);
    }
    for (let n = 0; n < 40; n++) {
      ctx.fillStyle = `rgba(90,85,80,${0.02 + random() * 0.03})`;
      ctx.fillRect(random() * size, random() * size, 1 + random() * 3, 20 + random() * 60);
    }
    for (let i = 0; i < TILE_WINDOWS; i++) {
      for (let j = 0; j < TILE_WINDOWS; j++) {
        const [x, y, w, h] = windowRect(i, j);
        const look = looks[i * TILE_WINDOWS + j];
        ctx.fillStyle = 'rgba(0,0,0,0.18)'; // reveal shadow around the opening
        ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
        ctx.fillStyle = '#e9e7e2'; // frame
        ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
        const g = ctx.createLinearGradient(0, y, 0, y + h);
        g.addColorStop(0, look.tint);
        g.addColorStop(0.55, '#3b4a58');
        g.addColorStop(1, '#222c36');
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        if (look.curtain) {
          ctx.fillStyle = 'rgba(214,200,170,0.75)';
          ctx.fillRect(x, y, w * 0.22, h);
          ctx.fillRect(x + w * 0.78, y, w * 0.22, h);
        }
        if (look.blind) {
          ctx.fillStyle = 'rgba(225,222,212,0.85)';
          ctx.fillRect(x, y, w, h * (0.3 + random() * 0.4));
        }
        ctx.fillStyle = '#e9e7e2'; // mullion
        ctx.fillRect(x + w / 2 - 1.5, y, 3, h);
        ctx.fillStyle = '#9a9894'; // sill with a shadow under it
        ctx.fillRect(x - 5, y + h + 2, w + 10, 4);
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(x - 5, y + h + 6, w + 10, 3);
      }
    }
  });
  // Roughness (green channel): glossy glass, matte plaster
  const rough = make((ctx) => {
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < TILE_WINDOWS; i++) {
      for (let j = 0; j < TILE_WINDOWS; j++) {
        const [x, y, w, h] = windowRect(i, j);
        ctx.fillStyle = '#7a7a7a'; // painted frame
        ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
        ctx.fillStyle = looks[i * TILE_WINDOWS + j].blind ? '#2a2a2a' : '#141414';
        ctx.fillRect(x, y, w, h);
      }
    }
  });
  rough.colorSpace = THREE.NoColorSpace;
  const lit = make((ctx) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < TILE_WINDOWS; i++) {
      for (let j = 0; j < TILE_WINDOWS; j++) {
        const r = random();
        if (r > 0.42) continue;
        const [x, y, w, h] = windowRect(i, j);
        ctx.fillStyle = r < 0.08 ? '#bcd4ff' : r < 0.3 ? '#ffd394' : '#ffb565';
        ctx.fillRect(x, y, w, h);
      }
    }
  });
  return { map, lit, rough };
}

// Streetlights along both sides of every street, skipping the crossings
function createStreetlights(scene) {
  const half = ROAD_WIDTH / 2;
  const edge = WORLD_SIZE / 2;
  const sideOffset = half + SIDEWALK_WIDTH - 0.4;
  const lamps = []; // { x, z, facing } facing: direction toward the road, as yaw
  for (const c of STREETS) {
    for (let t = -edge + LAMP_SPACING / 2; t < edge; t += LAMP_SPACING) {
      if (STREETS.some((s) => Math.abs(t - s) < 9)) continue; // too close to a crossing
      // Alternate sides so the light is spread evenly
      const s = Math.round((t + edge) / LAMP_SPACING) % 2 === 0 ? 1 : -1;
      lamps.push({ x: c + s * sideOffset, z: t, facing: s > 0 ? -Math.PI / 2 : Math.PI / 2 }); // north-south street
      lamps.push({ x: t, z: c + s * sideOffset, facing: s > 0 ? Math.PI : 0 }); // east-west street
    }
  }

  const metal = new THREE.MeshStandardMaterial({ color: 0x3b3f45, roughness: 0.6, metalness: 0.4 });
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.08, 0.11, 6, 6).translate(0, 3, 0),
    new THREE.BoxGeometry(0.08, 0.08, 1.4).translate(0, 5.95, 0.65), // arm out over the road
  ]);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xfff4dc, emissive: 0xffd9a0, emissiveIntensity: 0 });
  const bulbGeo = new THREE.BoxGeometry(0.45, 0.12, 0.7).translate(0, 5.85, 1.3);
  const poolTex = radialGlowTexture();
  const poolMat = new THREE.MeshBasicMaterial({
    map: poolTex, color: 0xffcf8a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const poolGeo = new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2).translate(0, 0.06, 1.8);

  const poles = new THREE.InstancedMesh(poleGeo, metal, lamps.length);
  const bulbs = new THREE.InstancedMesh(bulbGeo, bulbMat, lamps.length);
  const pools = new THREE.InstancedMesh(poolGeo, poolMat, lamps.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const one = new THREE.Vector3(1, 1, 1);
  lamps.forEach((l, i) => {
    m.compose(new THREE.Vector3(l.x, 0, l.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.facing), one);
    poles.setMatrixAt(i, m);
    bulbs.setMatrixAt(i, m);
    pools.setMatrixAt(i, m);
    // Where the light actually comes from: under the lamp head, out over the road
    l.lightPos = new THREE.Vector3(0, 5.6, 1.3).applyAxisAngle(new THREE.Vector3(0, 1, 0), l.facing)
      .add(new THREE.Vector3(l.x, 0, l.z));
  });
  poles.castShadow = true;
  pools.renderOrder = 1;
  scene.add(poles, bulbs, pools);

  // A few real lights, moved to the streetlights nearest the player, so the bike, the
  // rider and nearby walls get lit too (dozens of real lights would be too slow)
  const nearLights = [];
  for (let i = 0; i < NEAR_LIGHTS; i++) {
    const light = new THREE.PointLight(0xffcf8a, 0, 22, 1.6);
    light.visible = false;
    scene.add(light);
    nearLights.push(light);
  }
  let nightLevel = 0;
  let sinceUpdate = Infinity;

  function setNight(night) {
    nightLevel = night;
    bulbMat.emissiveIntensity = night * 3;
    poolMat.opacity = night * 0.55;
    // Switched off completely by day: even at zero brightness a light costs shading time
    // on every pixel. (Switching causes a one-off shader rebuild at dusk and dawn.)
    for (const light of nearLights) {
      light.intensity = night * 45;
      light.visible = night > 0.02;
    }
  }

  function updateNearLights(dt, focus) {
    sinceUpdate += dt;
    if (nightLevel <= 0 || sinceUpdate < 0.3) return;
    sinceUpdate = 0;
    const nearest = lamps
      .map((l) => ({ l, d: (l.x - focus.x) ** 2 + (l.z - focus.z) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, NEAR_LIGHTS);
    nearest.forEach(({ l }, i) => nearLights[i].position.copy(l.lightPos));
  }

  return { setNight, updateNearLights };
}

function radialGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Small deterministic random number generator (mulberry32)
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
