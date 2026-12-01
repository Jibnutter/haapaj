import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD_SIZE, ROAD_WIDTH, SIDEWALK_WIDTH, STREETS_X, STREETS_Z, AVENUES, PAVED_HALF_WIDTH, avenueDistance } from './config.js';
import { flatRectGeometry } from './surfaces.js';

// The rest of the town around the hand-made center: blocks of generated buildings, houses
// and parks, and streetlights along every street and avenue.
//
// What gets built depends on how far from the center it is:
//   downtown  – taller blocks, some stepped towers narrowing toward the top, a few landmarks
//   mid-town  – apartment blocks, some L-shaped, many with shop awnings along the street
//   outskirts – rows of small detached houses with pitched roofs and a tree in the yard
// Blocks have three wall styles (plastered with framed windows, modern ribbon windows,
// brick), and flat roofs get a parapet and things on top: AC units, water tanks, antennas.
//
// Everything is merged or instanced so a big town stays cheap to draw: one mesh per wall
// style, one for flat roofs and rooftop things, one for house roofs, one for awnings,
// trees = 2 instanced meshes, streetlights = 3 (+ a few real lights near the player at night).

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
  [6, -56, 24, -34], // pizzeria
  [116, 158, 136, 176], // broker office
  [136, 184, 154, 201], // the house for sale
  [104, -52, 132, -24], // the skyscraper
  [-24, -56, -6, -36], // drugstore
];

const WALL_COLORS = {
  classic: ['#d9c9a3', '#c9b8a6', '#b9c6cf', '#e3d5c1', '#a8b5a0', '#d6a98e', '#c4c4c4', '#e8e0d0', '#9fb3c8', '#cf9f8a', '#b5a58f', '#dcd0b8'],
  modern: ['#d8dde2', '#b7bec6', '#8f99a3', '#e8e6e1', '#6f7b85', '#c9c2b6'],
  brick: ['#b5654a', '#9c5a45', '#c47b5b', '#8a4b3a', '#a8735a', '#7d5040'],
};
const HOUSE_COLORS = ['#c94c3c', '#e8d8a8', '#5b7fa6', '#f0eee6', '#7a9a6a', '#d9a441', '#9a6a8a', '#e0b090'];
const HOUSE_ROOF_COLORS = ['#7a3328', '#5a2e24', '#3f3f44', '#6b4a2e', '#8a3c2c', '#4a5560'];
const AWNING_COLORS = ['#c62a20', '#1f6fbf', '#2b8a3e', '#e8a020', '#7a2a7a', '#205050', '#d85a8a'];

export function createTown(scene) {
  const random = seededRandom(20261122); // same town every time
  const rand = (a, b) => a + random() * (b - a);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const colliders = [];
  const doorSpots = []; // { x, z, nx, nz }: the middle of each building's street side (addDoorSpot)
  const walls = { classic: [], modern: [], brick: [] };
  const roofs = []; // flat roofs, parapets and rooftop things (one grey material)
  const houseRoofs = []; // pitched roofs (vertex colored)
  const awnings = []; // shop awnings (vertex colored)
  const trees = [];

  const edge = WORLD_SIZE / 2;
  const linesX = [-edge, ...STREETS_X, edge];
  const linesZ = [-edge, ...STREETS_Z, edge];
  const insetX = (v) => (STREETS_X.includes(v) ? PAVED_HALF_WIDTH + SETBACK : 4);
  const insetZ = (v) => (STREETS_Z.includes(v) ? PAVED_HALF_WIDTH + SETBACK : 4);
  const overlapsReserved = (x0, z0, x1, z1) =>
    RESERVED.some(([a, b, c, d]) => x0 < c && x1 > a && z0 < d && z1 > b);
  // Keeps buildings off the diagonal avenues: any point of the footprint too close?
  const nearAvenue = (x0, z0, x1, z1) => {
    const clear = PAVED_HALF_WIDTH + SETBACK;
    return AVENUES.some((a) => {
      for (let x = x0; x <= x1 + 0.01; x += Math.max(1, (x1 - x0) / 6)) {
        for (let z = z0; z <= z1 + 0.01; z += Math.max(1, (z1 - z0) / 6)) {
          if (avenueDistance(x, z, a) < clear) return true;
        }
      }
      return false;
    });
  };

  for (let i = 0; i < linesX.length - 1; i++) {
    for (let j = 0; j < linesZ.length - 1; j++) {
      const x0 = linesX[i] + insetX(linesX[i]);
      const x1 = linesX[i + 1] - insetX(linesX[i + 1]);
      const z0 = linesZ[j] + insetZ(linesZ[j]);
      const z1 = linesZ[j + 1] - insetZ(linesZ[j + 1]);
      if (x1 - x0 < 10 || z1 - z0 < 10) continue;
      const mid = Math.hypot((x0 + x1) / 2, (z0 + z1) / 2);
      const central = mid < 130;

      if (!central && random() < 0.16) {
        addPark(x0, z0, x1, z1);
        continue;
      }
      const suburb = mid > 210 && random() < 0.75;

      // Buildings along all four sides of the block, facing the streets.
      // facing: the direction of the street side, as [dx, dz]
      const place = (bx0, bz0, bx1, bz1, facing) => {
        if (overlapsReserved(bx0 - 1, bz0 - 1, bx1 + 1, bz1 + 1)) return;
        if (nearAvenue(bx0, bz0, bx1, bz1)) return;
        if (suburb) addHouseLot(bx0, bz0, bx1, bz1, facing);
        else addBlock(bx0, bz0, bx1, bz1, facing);
      };
      const run = (from, to, make, small) => {
        let p = from;
        while (p < to - 8) {
          const w = Math.min(small ? rand(11, 16) : rand(10, 28), to - p);
          if (w < 8) break;
          make(p, p + w, small ? rand(14, 18) : rand(11, 22));
          p += w + (small ? rand(1, 3) : rand(0, 5));
        }
      };
      const cornerLeave = suburb ? 18 : 23; // the north and south rows take the corners
      run(x0, x1, (a, b, d) => place(a, z0, b, z0 + d, [0, -1]), suburb); // north side
      run(x0, x1, (a, b, d) => place(a, z1 - d, b, z1, [0, 1]), suburb); // south side
      run(z0 + cornerLeave, z1 - cornerLeave, (a, b, d) => place(x0, a, x0 + d, b, [-1, 0]), suburb); // west side
      run(z0 + cornerLeave, z1 - cornerLeave, (a, b, d) => place(x1 - d, a, x1, b, [1, 0]), suburb); // east side
    }
  }

  // Where a door could go: the middle of a building's street side, and which way it faces
  // (bomb jobs put a door there, jobs.js)
  function addDoorSpot(x0, z0, x1, z1, facing) {
    const [nx, nz] = facing;
    doorSpots.push({
      x: nx === 0 ? (x0 + x1) / 2 : nx > 0 ? x1 : x0,
      z: nz === 0 ? (z0 + z1) / 2 : nz > 0 ? z1 : z0,
      nx, nz,
    });
  }

  // ---- A block of flats or offices on the lot x0..x1, z0..z1 ----
  function addBlock(x0, z0, x1, z1, facing) {
    addDoorSpot(x0, z0, x1, z1, facing); // (the street side is flush with the lot in every shape below)
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const r = Math.hypot(cx, cz);
    // Taller downtown, lower toward the edge of town, and now and then a landmark
    const base = 6 + 34 * Math.exp(-r / 160);
    let floors = Math.max(2, Math.round((base * rand(0.55, 1.5)) / WINDOW_SIZE));
    if (r < 170 && random() < 0.05) floors = Math.round(floors * rand(1.7, 2.3));
    const height = floors * WINDOW_SIZE;
    const style = r < 120 ? pick(['modern', 'modern', 'classic', 'brick']) : pick(['classic', 'classic', 'brick', 'modern']);
    const color = new THREE.Color(pick(WALL_COLORS[style]));
    const uOffset = Math.floor(random() * TILE_WINDOWS) / TILE_WINDOWS; // a different window pattern
    const w = x1 - x0;
    const d = z1 - z0;

    // L-shaped now and then: the street side, plus a wing going back at one end
    if (w > 17 && d > 15 && random() < 0.22) {
      const frontD = d * 0.5;
      const fz0 = facing[1] > 0 ? z1 - frontD : z0;
      const wingW = w * rand(0.35, 0.5);
      const wx0 = random() < 0.5 ? x0 : x1 - wingW;
      box(x0, fz0, x1, fz0 + frontD, 0, height, style, color, uOffset, true);
      const wz0 = facing[1] > 0 ? z0 : z0 + frontD;
      box(wx0, wz0, wx0 + wingW, wz0 + d - frontD, 0, height - WINDOW_SIZE * Math.floor(rand(0, 2)), style, color, uOffset, true);
    } else if (floors >= 11 && random() < 0.6) {
      // Stepped tower: the lower part on the whole lot, then narrower toward the top
      const lower = Math.round(floors * rand(0.45, 0.65)) * WINDOW_SIZE;
      box(x0, z0, x1, z1, 0, lower, style, color, uOffset, true);
      const inW = w * rand(0.12, 0.2);
      const inD = d * rand(0.12, 0.2);
      box(x0 + inW, z0 + inD, x1 - inW, z1 - inD, lower, height, style, color, uOffset, false);
      if (random() < 0.5) antenna((x0 + x1) / 2, (z0 + z1) / 2, height, rand(5, 12));
    } else {
      box(x0, z0, x1, z1, 0, height, style, color, uOffset, true);
    }

    // Shop awning along the street side at ground level
    if (style !== 'modern' && r < 190 && random() < 0.45) {
      const ac = new THREE.Color(pick(AWNING_COLORS));
      const len = (facing[0] === 0 ? w : d) - 1.5;
      const g = new THREE.BoxGeometry(len, 0.08, 1.4);
      g.rotateX(0.28);
      if (facing[0] !== 0) g.rotateY(Math.PI / 2);
      const ax = facing[0] === 0 ? cx : facing[0] > 0 ? x1 + 0.6 : x0 - 0.6;
      const az = facing[0] === 0 ? (facing[1] > 0 ? z1 + 0.6 : z0 - 0.6) : cz;
      if (facing[1] < 0) g.rotateY(Math.PI);
      if (facing[0] < 0) g.rotateY(Math.PI);
      g.translate(ax, 3.1, az);
      awnings.push(colorize(g, ac));
    }
  }

  // A box building from y0 to y1 with walls in `style`, a flat roof with a parapet and
  // maybe some things on top. solid: add a collider (only the ground-level part needs one).
  function box(x0, z0, x1, z1, y0, y1, style, color, uOffset, solid) {
    const w = x1 - x0;
    const d = z1 - z0;
    const x = (x0 + x1) / 2;
    const z = (z0 + z1) / 2;
    walls[style].push(wallGeometry(x, z, w, d, y1 - y0, color, y0, uOffset));
    roofs.push(flatRectGeometry(x0, z0, x1, z1, y1, 4));
    // Parapet
    const p = 0.25;
    roofs.push(new THREE.BoxGeometry(w, 0.5, p).translate(x, y1 + 0.25, z0 + p / 2));
    roofs.push(new THREE.BoxGeometry(w, 0.5, p).translate(x, y1 + 0.25, z1 - p / 2));
    roofs.push(new THREE.BoxGeometry(p, 0.5, d - 2 * p).translate(x0 + p / 2, y1 + 0.25, z));
    roofs.push(new THREE.BoxGeometry(p, 0.5, d - 2 * p).translate(x1 - p / 2, y1 + 0.25, z));
    // Rooftop things
    const units = Math.floor(rand(0, 3.5));
    for (let i = 0; i < units; i++) {
      roofs.push(new THREE.BoxGeometry(rand(1, 2), rand(0.8, 1.3), rand(0.8, 1.4))
        .translate(rand(x0 + 2, x1 - 2), y1 + 0.5, rand(z0 + 2, z1 - 2)));
    }
    if (style !== 'modern' && w > 10 && d > 10 && random() < 0.18) {
      const tx = rand(x0 + 3, x1 - 3);
      const tz = rand(z0 + 3, z1 - 3);
      roofs.push(new THREE.CylinderGeometry(1.1, 1.1, 2.2, 12).translate(tx, y1 + 2.6, tz)); // water tank
      roofs.push(new THREE.ConeGeometry(1.2, 0.7, 12).translate(tx, y1 + 4.05, tz));
      for (const [lx, lz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) {
        roofs.push(new THREE.BoxGeometry(0.12, 1.5, 0.12).translate(tx + lx, y1 + 0.75, tz + lz));
      }
    }
    if (random() < 0.08) antenna(rand(x0 + 2, x1 - 2), rand(z0 + 2, z1 - 2), y1, rand(3, 6));
    if (solid) colliders.push({ x, z, hw: w / 2, hd: d / 2, rot: 0 });
  }

  function antenna(x, z, y, h) {
    roofs.push(new THREE.CylinderGeometry(0.06, 0.1, h, 6).translate(x, y + h / 2, z));
    roofs.push(new THREE.BoxGeometry(1.4, 0.05, 0.05).translate(x, y + h * 0.75, z));
  }

  // ---- A detached house with a pitched roof on its own lot, set back with a front yard ----
  function addHouseLot(x0, z0, x1, z1, facing) {
    const lotW = facing[0] === 0 ? x1 - x0 : z1 - z0;
    const lotD = facing[0] === 0 ? z1 - z0 : x1 - x0;
    const hw = Math.min(lotW - 2, rand(8, 12)); // along the street
    const hd = Math.min(lotD - 6, rand(7, 10)); // back from the street
    if (hw < 6 || hd < 5) return;
    const yard = rand(3, 5);
    // Place it in lot coordinates (along = across the lot, back = away from the street)
    const along = rand(1, lotW - 1 - hw);
    let hx0;
    let hz0;
    let w;
    let d;
    if (facing[0] === 0) {
      w = hw;
      d = hd;
      hx0 = x0 + along;
      hz0 = facing[1] > 0 ? z1 - yard - hd : z0 + yard;
    } else {
      w = hd;
      d = hw;
      hz0 = z0 + along;
      hx0 = facing[0] > 0 ? x1 - yard - hd : x0 + yard;
    }
    const floors = random() < 0.35 ? 1 : 2;
    const height = floors * WINDOW_SIZE * 0.9;
    const color = new THREE.Color(pick(HOUSE_COLORS));
    walls.classic.push(wallGeometry(hx0 + w / 2, hz0 + d / 2, w, d, height, color, 0, Math.floor(random() * TILE_WINDOWS) / TILE_WINDOWS));
    houseRoofs.push(gableRoof(hx0, hz0, hx0 + w, hz0 + d, height, new THREE.Color(pick(HOUSE_ROOF_COLORS))));
    colliders.push({ x: hx0 + w / 2, z: hz0 + d / 2, hw: w / 2, hd: d / 2, rot: 0 });
    addDoorSpot(hx0, hz0, hx0 + w, hz0 + d, facing);
    // A tree in the back yard, sometimes one in front
    const back = facing[0] === 0 ? [hx0 + rand(0, w), facing[1] > 0 ? hz0 - rand(3, 5) : hz0 + d + rand(3, 5)]
      : [facing[0] > 0 ? hx0 - rand(3, 5) : hx0 + w + rand(3, 5), hz0 + rand(0, d)];
    if (random() < 0.8 && back[0] > x0 && back[0] < x1 && back[1] > z0 && back[1] < z1) addTree(back[0], back[1], rand(0.8, 1.3));
  }

  // A pitched roof over x0..x1, z0..z1 starting at height y, ridge along the long side
  function gableRoof(x0, z0, x1, z1, y, color) {
    const o = 0.5; // overhang
    x0 -= o; z0 -= o; x1 += o; z1 += o;
    const alongX = x1 - x0 >= z1 - z0;
    const span = alongX ? z1 - z0 : x1 - x0;
    const rise = span * rand(0.32, 0.5);
    const top = y + rise;
    const mx = (x0 + x1) / 2;
    const mz = (z0 + z1) / 2;
    // Ridge end points and the four eave corners
    const r0 = alongX ? [x0, top, mz] : [mx, top, z0];
    const r1 = alongX ? [x1, top, mz] : [mx, top, z1];
    const c = [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
    const tris = alongX
      ? [[c[0], r0, r1], [c[0], r1, c[1]], [c[2], r1, r0], [c[2], r0, c[3]], [c[3], r0, c[0]], [c[1], r1, c[2]]]
      : [[c[1], r0, r1], [c[1], r1, c[2]], [c[3], r1, r0], [c[3], r0, c[0]], [c[0], r0, c[1]], [c[2], r1, c[3]]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(2), 3));
    g.computeVertexNormals();
    g.computeVertexNormals();
    return colorize(g, color);
  }

  function addTree(x, z, scale) {
    trees.push({ x, z, scale, rot: rand(0, Math.PI * 2) });
    colliders.push({ x, z, hw: 0.35, hd: 0.35, rot: 0 });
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

  // ---- Buildings: one mesh per wall style, one for flat roofs, house roofs, awnings ----
  const textures = {
    classic: createWindowTextures(random),
    modern: createModernTextures(random),
    brick: createBrickTextures(random),
  };
  const wallMaterials = [];
  for (const style of Object.keys(walls)) {
    if (!walls[style].length) continue;
    const t = textures[style];
    const material = new THREE.MeshStandardMaterial({
      map: t.map, emissiveMap: t.lit, emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: t.rough,
      vertexColors: true, roughness: 1,
    });
    wallMaterials.push(material);
    const mesh = new THREE.Mesh(mergeGeometries(walls[style]), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const roofMesh = new THREE.Mesh(mergeGeometries(roofs.map((g) => (g.index ? g.toNonIndexed() : g)).map(stripTo(['position', 'normal']))),
    new THREE.MeshStandardMaterial({ color: 0x5a5c61, roughness: 0.9 }));
  roofMesh.castShadow = true;
  roofMesh.receiveShadow = true;
  scene.add(roofMesh);
  for (const [list, extra] of [[houseRoofs, { roughness: 0.8, side: THREE.DoubleSide }], [awnings, { roughness: 0.75 }]]) {
    if (!list.length) continue;
    const mesh = new THREE.Mesh(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)).map(stripTo(['position', 'normal', 'color']))),
      new THREE.MeshStandardMaterial({ vertexColors: true, ...extra }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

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
    for (const m of wallMaterials) m.emissiveIntensity = night * 1.1;
    lamps.setNight(night);
  }

  return { colliders, doorSpots, setNight, updateLights: lamps.updateNearLights };
}

// Four walls of a box building (no top or bottom), with UVs in meters so the window
// texture lines up on every building, and the building's wall color as a vertex color.
// y0: where the walls start (upper parts of stepped towers); uOffset shifts the window
// pattern sideways so neighbours don't look the same.
function wallGeometry(x, z, width, depth, height, color, y0 = 0, uOffset = 0) {
  const box = new THREE.BoxGeometry(width, height, depth);
  box.translate(x, y0 + height / 2, z);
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
    uv.setXY(i, along / tile + uOffset, pos.getY(i) / tile);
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

// Gives every vertex of a geometry the same color (for vertex-colored meshes)
function colorize(geometry, color) {
  const n = geometry.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([color.r, color.g, color.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// Keeps only the named attributes, so different kinds of geometry can be merged
function stripTo(names) {
  return (g) => {
    for (const name of Object.keys(g.attributes)) if (!names.includes(name)) g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  };
}

// Texture helpers shared by the wall styles: an 8 x 8 window tile, its roughness and lit
// versions. draw(ctx, cell, i, j, look) paints one window cell.
function styleTextures(random, size, drawWall, drawWindow, drawRough, glassRect) {
  const cell = size / TILE_WINDOWS;
  const make = (draw, color = true) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    draw(canvas.getContext('2d'));
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = 8;
    return tex;
  };
  const map = make((ctx) => {
    drawWall(ctx, size);
    for (let i = 0; i < TILE_WINDOWS; i++) for (let j = 0; j < TILE_WINDOWS; j++) drawWindow(ctx, cell, i, j);
  });
  const rough = make((ctx) => {
    ctx.fillStyle = '#e6e6e6';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < TILE_WINDOWS; i++) for (let j = 0; j < TILE_WINDOWS; j++) drawRough(ctx, cell, i, j);
  }, false);
  const lit = make((ctx) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < TILE_WINDOWS; i++) {
      for (let j = 0; j < TILE_WINDOWS; j++) {
        const r = random();
        if (r > 0.42) continue;
        ctx.fillStyle = r < 0.08 ? '#bcd4ff' : r < 0.3 ? '#ffd394' : '#ffb565';
        const [x, y, w, h] = glassRect(cell, i, j);
        ctx.fillRect(x, y, w, h);
      }
    }
  });
  return { map, rough, lit };
}

// Modern: continuous ribbon windows of dark glass on every floor, with thin mullions
function createModernTextures(random) {
  const glass = (cell, i, j) => [i * cell, j * cell + cell * 0.22, cell, cell * 0.56];
  return styleTextures(random, 512, (ctx, size) => {
    ctx.fillStyle = '#f2f2f2';
    ctx.fillRect(0, 0, size, size);
    for (let n = 0; n < 4000; n++) {
      ctx.fillStyle = 'rgba(0,0,0,0.04)';
      ctx.fillRect(random() * size, random() * size, 1.5, 1.5);
    }
  }, (ctx, cell, i, j) => {
    const [x, y, w, h] = glass(cell, i, j);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#5f7488');
    g.addColorStop(1, '#1d2731');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#2a2e33'; // mullions
    ctx.fillRect(x, y, 2, h);
    ctx.fillRect(x + w / 2 - 1, y, 2, h);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; // slab edge shadow
    ctx.fillRect(x, y + h, w, 3);
  }, (ctx, cell, i, j) => {
    const [x, y, w, h] = glass(cell, i, j);
    ctx.fillStyle = '#101010';
    ctx.fillRect(x, y, w, h);
  }, glass);
}

// Brick: running-bond bricks (tinted by the wall color) with lighter mortar, smaller
// windows with a stone lintel and sill
function createBrickTextures(random) {
  const size = 1024;
  const glass = (cell, i, j) => [i * cell + cell * 0.3, j * cell + cell * 0.3, cell * 0.4, cell * 0.44];
  return styleTextures(random, size, (ctx) => {
    ctx.fillStyle = '#e6e2dc'; // mortar
    ctx.fillRect(0, 0, size, size);
    const bw = 18;
    const bh = 7;
    for (let y = 0, row = 0; y < size; y += bh, row++) {
      for (let x = row % 2 ? -bw / 2 : 0; x < size; x += bw) {
        const v = 150 + random() * 60;
        ctx.fillStyle = `rgb(${v},${v * 0.97},${v * 0.95})`;
        ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      }
    }
  }, (ctx, cell, i, j) => {
    const [x, y, w, h] = glass(cell, i, j);
    ctx.fillStyle = '#efeae0'; // lintel and sill (pale stone)
    ctx.fillRect(x - 6, y - 10, w + 12, 9);
    ctx.fillRect(x - 6, y + h + 2, w + 12, 7);
    ctx.fillStyle = '#e8e4dc'; // frame
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#71859a');
    g.addColorStop(1, '#222c36');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#e8e4dc'; // glazing bars
    ctx.fillRect(x + w / 2 - 2, y, 4, h);
    ctx.fillRect(x, y + h / 2 - 2, w, 4);
  }, (ctx, cell, i, j) => {
    const [x, y, w, h] = glass(cell, i, j);
    ctx.fillStyle = '#121212';
    ctx.fillRect(x, y, w, h);
  }, glass);
}

// Streetlights along both sides of every street, skipping the crossings
function createStreetlights(scene) {
  const half = ROAD_WIDTH / 2;
  const edge = WORLD_SIZE / 2;
  const sideOffset = half + SIDEWALK_WIDTH - 0.4;
  const lamps = []; // { x, z, facing } facing: direction toward the road, as yaw
  const nearCrossing = (x, z) => STREETS_X.some((c) => Math.abs(x - c) < 9) && STREETS_Z.some((c) => Math.abs(z - c) < 9);
  const nearAnyStreet = (x, z, m) => STREETS_X.some((c) => Math.abs(x - c) < m) || STREETS_Z.some((c) => Math.abs(z - c) < m);
  for (const c of STREETS_X) { // north-south streets
    for (let t = -edge + LAMP_SPACING / 2; t < edge; t += LAMP_SPACING) {
      if (STREETS_Z.some((s) => Math.abs(t - s) < 9)) continue; // too close to a crossing
      const s = Math.round((t + edge) / LAMP_SPACING) % 2 === 0 ? 1 : -1; // alternate sides
      lamps.push({ x: c + s * sideOffset, z: t, facing: s > 0 ? -Math.PI / 2 : Math.PI / 2 });
    }
  }
  for (const c of STREETS_Z) { // east-west streets
    for (let t = -edge + LAMP_SPACING / 2; t < edge; t += LAMP_SPACING) {
      if (STREETS_X.some((s) => Math.abs(t - s) < 9)) continue;
      const s = Math.round((t + edge) / LAMP_SPACING) % 2 === 0 ? 1 : -1;
      lamps.push({ x: t, z: c + s * sideOffset, facing: s > 0 ? Math.PI : 0 });
    }
  }
  for (const a of AVENUES) { // avenues
    const len = Math.hypot(a.x1 - a.x0, a.z1 - a.z0);
    const dx = (a.x1 - a.x0) / len;
    const dz = (a.z1 - a.z0) / len;
    let k = 0;
    for (let t = LAMP_SPACING / 2; t < len; t += LAMP_SPACING, k++) {
      const s = k % 2 ? 1 : -1;
      const x = a.x0 + dx * t + -dz * s * sideOffset;
      const z = a.z0 + dz * t + dx * s * sideOffset;
      if (nearAnyStreet(x, z, PAVED_HALF_WIDTH + 3) || nearCrossing(x, z)) continue;
      lamps.push({ x, z, facing: Math.atan2(dz * s, -dx * s) }); // arm points back over the road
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
