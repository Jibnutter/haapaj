// Simple 2D collision against solid boxes (buildings), seen from above.
// A collider is { x, z, hw, hd, rot }: center, half width (local x), half depth (local z)
// and rotation around y (same as Object3D.rotation.y). Optional y0..y1: it only blocks
// things at that height (e.g. furniture on a skyscraper floor, not the street below).

// Pushes a circle at pos (x/z) with the given radius out of every collider.
// Changes pos in place and returns true if it touched anything.
export function pushOut(pos, radius, colliders) {
  let hit = false;
  for (const c of colliders) {
    if (c.y0 !== undefined && (pos.y < c.y0 || pos.y > c.y1)) continue;
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    // Quick reject: too far away to touch even the box's corners
    const reach = c.hw + c.hd + radius;
    if (dx * dx + dz * dz > reach * reach) continue;
    const cos = Math.cos(c.rot);
    const sin = Math.sin(c.rot);
    // World -> box local
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    const ox = lx - Math.max(-c.hw, Math.min(c.hw, lx));
    const oz = lz - Math.max(-c.hd, Math.min(c.hd, lz));
    const d2 = ox * ox + oz * oz;
    if (d2 >= radius * radius) continue;

    hit = true;
    let nx, nz, push;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      nx = ox / d;
      nz = oz / d;
      push = radius - d;
    } else {
      // Center is inside the box: leave by the nearest side
      const px = c.hw - Math.abs(lx);
      const pz = c.hd - Math.abs(lz);
      if (px < pz) {
        nx = Math.sign(lx) || 1; nz = 0; push = px + radius;
      } else {
        nx = 0; nz = Math.sign(lz) || 1; push = pz + radius;
      }
    }
    // Box local -> world
    pos.x += (nx * cos + nz * sin) * push;
    pos.z += (-nx * sin + nz * cos) * push;
  }
  return hit;
}
