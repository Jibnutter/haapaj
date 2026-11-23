import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A supermoto wheel: a big aluminum rim with a low, round road tyre, laced to the hub
// with crossed steel spokes, plus a brake disc (and a chain sprocket on the rear).
// The axle runs along x through the origin, so the wheel spins around x.
//   radius – m, outside of the tyre
//   width  – m, tyre width
//   disc   – m, brake disc radius, on the side given by discSide (-1 left, +1 right)
//   sprocket – m, chain sprocket radius on the left (rear wheel), or 0 for none
const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.9, roughness: 0.3 });
const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d7db, metalness: 0.85, roughness: 0.25 });
const hubMat = new THREE.MeshStandardMaterial({ color: 0x2b2c2f, metalness: 0.6, roughness: 0.4 });
const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.82 });
const discMat = new THREE.MeshStandardMaterial({ color: 0xaeb2b7, metalness: 0.85, roughness: 0.35 });

export function createSpokedWheel({ radius = 0.3, width = 0.1, disc = 0.12, discSide = -1, sprocket = 0 } = {}) {
  const wheel = new THREE.Group();
  wheel.name = 'supermotoWheel';
  const add = (geometry, material) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true;
    m.receiveShadow = true;
    wheel.add(m);
    return m;
  };
  // Lathe profiles are drawn as (distance from axle, position along axle) and spun
  // around y, then turned so the axle is x
  const lathe = (points, segments = 48) =>
    new THREE.LatheGeometry(points.map(([r, a]) => new THREE.Vector2(r, a)), segments).rotateZ(Math.PI / 2);

  // Tyre: low and round, about 1/4 of the radius tall
  const tyreHeight = radius * 0.24;
  const tyreR = radius - tyreHeight / 2;
  const tyre = new THREE.TorusGeometry(tyreR, tyreHeight / 2, 14, 64).rotateY(Math.PI / 2);
  tyre.scale(width / tyreHeight, 1, 1);
  add(tyre, tyreMat);

  // Rim: a U-channel with raised edges where the tyre sits
  const rimOut = radius - tyreHeight + 0.006;
  const w = width * 0.42;
  add(lathe([
    [rimOut - 0.026, -w], [rimOut + 0.004, -w], [rimOut + 0.004, -w + 0.006], [rimOut - 0.006, -w + 0.012],
    [rimOut - 0.006, w - 0.012], [rimOut + 0.004, w - 0.006], [rimOut + 0.004, w], [rimOut - 0.026, w],
    [rimOut - 0.03, 0], [rimOut - 0.026, -w],
  ]), rimMat);

  // Hub with a spoke flange on each side
  const flange = 0.045;
  const flangeX = width * 0.42;
  add(lathe([
    [0.012, -flangeX - 0.02], [0.03, -flangeX - 0.02], [0.03, -flangeX - 0.004], [flange + 0.006, -flangeX - 0.004],
    [flange + 0.006, -flangeX + 0.004], [0.034, -flangeX + 0.008], [0.034, flangeX - 0.008],
    [flange + 0.006, flangeX - 0.004], [flange + 0.006, flangeX + 0.004], [0.03, flangeX + 0.004],
    [0.03, flangeX + 0.02], [0.012, flangeX + 0.02],
  ], 24), hubMat);

  // Spokes: 16 per side, each leaving the flange and reaching the rim at a slant, half
  // leaning forward and half back, so they cross like real tangential lacing
  const spokes = [];
  const spoke = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 5);
  const up = new THREE.Vector3(0, 1, 0);
  const rimEnd = rimOut - 0.028;
  const count = 16;
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (side > 0 ? Math.PI / count : 0);
      const lean = (i % 2 ? 1 : -1) * 0.55;
      const from = new THREE.Vector3(side * flangeX, Math.cos(a) * flange, Math.sin(a) * flange);
      const to = new THREE.Vector3(side * 0.006, Math.cos(a + lean) * rimEnd, Math.sin(a + lean) * rimEnd);
      const dir = to.clone().sub(from);
      const g = spoke.clone();
      g.applyMatrix4(new THREE.Matrix4().compose(
        from.clone().add(to).multiplyScalar(0.5),
        new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()),
        new THREE.Vector3(1, dir.length(), 1),
      ));
      spokes.push(g);
    }
  }
  add(mergeGeometries(spokes), steel);

  // Brake disc: a steel ring on a carrier, bolted to the hub
  if (disc) {
    const x = discSide * (flangeX + 0.03);
    const ring = lathe([[disc * 0.62, -0.003], [disc, -0.003], [disc, 0.003], [disc * 0.62, 0.003], [disc * 0.62, -0.003]]);
    ring.translate(x, 0, 0);
    add(ring, discMat);
    const carrier = lathe([[0.03, -0.004], [disc * 0.64, -0.004], [disc * 0.64, 0.004], [0.03, 0.004], [0.03, -0.004]], 24);
    carrier.translate(x, 0, 0);
    add(carrier, hubMat);
  }
  // Chain sprocket: a dark toothed disc on the left
  if (sprocket) {
    const teeth = 40;
    const shape = new THREE.Shape();
    for (let i = 0; i <= teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const r = i % 2 ? sprocket : sprocket - 0.008;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.03, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.005, bevelEnabled: false }).rotateY(Math.PI / 2);
    g.translate(-(flangeX + 0.03), 0, 0);
    add(g, hubMat);
  }
  return wheel;
}
