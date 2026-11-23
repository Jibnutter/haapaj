import * as THREE from 'three';

// A small air-cooled 50cc ("fiddy") moped engine built from simple shapes: an aluminum
// crankcase with round side covers, a finned cylinder leaning forward, its head with a
// spark plug, and a carburetor with a little air filter behind the cylinder.
// Origin: middle of the crankcase. +z is forward, +y up. About 0.4 m long and 0.4 m tall.
export function createFiddyEngine() {
  const engine = new THREE.Group();
  engine.name = 'fiddyEngine';

  const alu = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, metalness: 0.7, roughness: 0.38 });
  const castAlu = new THREE.MeshStandardMaterial({ color: 0x9da2a8, metalness: 0.6, roughness: 0.55 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1d1e20, metalness: 0.3, roughness: 0.6 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 0.4 });

  const add = (geometry, material, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Crankcase: a rounded block (a capsule lying front to back, squashed sideways)
  const caseBody = add(new THREE.CapsuleGeometry(0.085, 0.16, 6, 16).rotateX(Math.PI / 2), castAlu, engine);
  caseBody.scale.set(0.95, 1, 1);
  // Round covers on both sides: magneto on the left, clutch on the right
  const cover = new THREE.CylinderGeometry(0.075, 0.08, 0.03, 24).rotateZ(Math.PI / 2);
  for (const side of [-1, 1]) {
    add(cover, alu, engine, side * 0.085, 0.005, -0.03);
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 12).rotateZ(Math.PI / 2), black, engine, side * 0.103, 0.005, -0.03); // center bolt
  }
  // Output shaft and front sprocket on the left
  add(new THREE.CylinderGeometry(0.038, 0.038, 0.012, 14).rotateZ(Math.PI / 2), black, engine, 0.1, -0.03, -0.14);

  // Cylinder, leaning forward about 50° (along the frame's down tube), from the front of the crankcase
  const cylinder = new THREE.Group();
  cylinder.position.set(0, 0.07, 0.07);
  cylinder.rotation.x = 0.85;
  engine.add(cylinder);
  add(new THREE.CylinderGeometry(0.045, 0.05, 0.17, 16), black, cylinder, 0, 0.085, 0);
  // Cooling fins: thin square plates up the barrel, a little smaller toward the top
  for (let i = 0; i < 7; i++) {
    const s = 0.15 - i * 0.004;
    add(new THREE.BoxGeometry(s, 0.008, s * 0.92), black, cylinder, 0, 0.03 + i * 0.019, 0);
  }
  // Head: bigger fins in bare aluminum, then the spark plug with its rubber cap
  const head = new THREE.Group();
  head.position.y = 0.17;
  cylinder.add(head);
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.16, 0.009, 0.15), alu, head, 0, 0.008 + i * 0.016, 0);
  add(new THREE.CylinderGeometry(0.05, 0.055, 0.05, 16), alu, head, 0, 0.025, 0);
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 8), alu, head, 0, 0.065, 0);
  add(new THREE.CylinderGeometry(0.011, 0.011, 0.025, 8), ceramic, head, 0, 0.09, 0);
  add(new THREE.CylinderGeometry(0.016, 0.013, 0.04, 10), rubber, head, 0, 0.12, -0.005);

  // Carburetor behind the cylinder, pointing back, with a round air filter
  const carb = new THREE.Group();
  carb.position.set(0.0, 0.13, -0.035);
  carb.rotation.x = -0.25;
  engine.add(carb);
  add(new THREE.CylinderGeometry(0.02, 0.022, 0.05, 12).rotateX(Math.PI / 2), rubber, carb, 0, 0, 0.005); // intake rubber
  add(new THREE.BoxGeometry(0.045, 0.055, 0.06), alu, carb, 0, 0, -0.045); // carb body
  add(new THREE.CylinderGeometry(0.014, 0.014, 0.04, 10), alu, carb, 0, 0.045, -0.045); // slide top
  add(new THREE.CylinderGeometry(0.022, 0.03, 0.06, 14).rotateX(Math.PI / 2), black, carb, 0, -0.005, -0.105); // air filter

  return engine;
}
