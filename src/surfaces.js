import * as THREE from 'three';

// Canvas texture helper: draw(ctx, size) paints a square tile that repeats.
export function canvasTexture(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

// Sprinkle small random specks over a texture for a bit of grain
export function speckle(ctx, size, count, color) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = color();
    ctx.fillRect(Math.random() * size, Math.random() * size, 1.5, 1.5);
  }
}

// Material for flat things lying on the ground; layer pushes it above whatever is under it
export function groundMaterial(map, layer = 1, extra = {}) {
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.95,
    polygonOffset: true,
    polygonOffsetFactor: -layer,
    polygonOffsetUnits: -layer,
    ...extra,
  });
}

// Geometry for a flat rectangle on the ground from (x0, z0) to (x1, z1), already in place.
// UVs are in world meters divided by tileSize, so textures line up and never stretch.
// Lots of these can be merged into one mesh (see BufferGeometryUtils.mergeGeometries).
export function flatRectGeometry(x0, z0, x1, z1, y, tileSize = 2) {
  const w = Math.abs(x1 - x0);
  const d = Math.abs(z1 - z0);
  const geometry = new THREE.PlaneGeometry(w, d);
  geometry.rotateX(-Math.PI / 2);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  geometry.translate(cx, y, cz);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / tileSize, -pos.getZ(i) / tileSize);
  return geometry;
}

// A flat rectangle on the ground as its own mesh
export function flatRect(x0, z0, x1, z1, y, material, tileSize = 2) {
  const mesh = new THREE.Mesh(flatRectGeometry(x0, z0, x1, z1, y, tileSize), material);
  mesh.receiveShadow = true;
  return mesh;
}
