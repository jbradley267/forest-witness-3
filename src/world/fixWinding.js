/**
 * Two-sided cards (fronds, needle sprays, grass blades) are lit from the side their normal points to.
 * The renderer decides which side you are looking at from each triangle's corner order, so the order
 * must agree with the normals - otherwise a frond seen from above is treated as its underside, its
 * normal is flipped into the ground, and it renders nearly black. This swaps any triangle whose
 * corner order disagrees with its vertex normals.
 */
export function fixWinding(geometry) {
  const idx = geometry.index.array, p = geometry.attributes.position.array, n = geometry.attributes.normal.array;
  let swapped = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;     // face normal
    const nx = n[a] + n[b] + n[c], ny = n[a + 1] + n[b + 1] + n[c + 1], nz = n[a + 2] + n[b + 2] + n[c + 2];
    if (fx * nx + fy * ny + fz * nz < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; swapped++; }
  }
  geometry.index.needsUpdate = true;
  return swapped;
}
