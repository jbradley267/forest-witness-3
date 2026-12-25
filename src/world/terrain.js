import * as THREE from 'three/webgpu';
import { texture, positionWorld, attribute, vec2, vec3, float, mix, smoothstep, normalMap, mx_noise_float, max } from 'three/tsl';
import { WORLD } from '../config.js';
import { G } from './groves.js';

// ---------------------------------------------------------------------------
// Shared helpers: seeded noise, the stream's path, and the ground height.
// ---------------------------------------------------------------------------
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 5) {
  let s = 0, a = 1, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, z * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
export function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The stream winds north-south through the grove; each grove sets its own course and size. */
const S = G.stream;
export const streamX = (z) => S.x0 + S.a1 * Math.sin(z * S.f1 + S.p1) + S.a2 * Math.sin(z * S.f2 + S.p2);
export const STREAM = { halfWidth: S.halfWidth, bank: S.bank, depth: S.depth, none: !!S.none };
/** The plunge pool, if this grove has one (Cascade Falls). It sits on the creek's course. */
export const POOL = G.ground.pool ? { x: streamX(G.ground.pool.z), ...G.ground.pool } : null;
if (POOL) {
  // an irregular, natural outline: the radius wanders with the direction (a few gentle lobes and bays)
  const r = POOL.r, t = POOL.turn || 0;                    // turn: rotates the whole outline (radians)
  POOL.R = (a) => { a -= t; return r * (1 + 0.17 * Math.sin(2 * a + 0.6) + 0.1 * Math.sin(3 * a + 2.1) + 0.05 * Math.sin(5 * a + 0.4)); };
  POOL.radiusAt = (x, z) => POOL.R(Math.atan2(z - POOL.z, x - POOL.x));
  POOL.edgeDist = (x, z) => Math.hypot(x - POOL.x, z - POOL.z) - POOL.radiusAt(x, z);   // < 0 = in the water
  POOL.point = (a, extra = 0) => ({ x: POOL.x + Math.cos(a) * (POOL.R(a) + extra), z: POOL.z + Math.sin(a) * (POOL.R(a) + extra) });
}
/** How far from water: the creek (only below its source, if it has one) or the pool's edge. */
export const streamDistance = (x, z) => {
  let d = S.none || (S.zMin !== undefined && z < S.zMin) ? 999 : Math.abs(x - streamX(z));
  if (POOL) d = Math.min(d, Math.max(0, POOL.edgeDist(x, z) + S.halfWidth));
  return d;
};

/** Gentle forest floor, a flat-ish clearing at the centre, a carved stream channel, hills at the edge. */
export function heightAt(x, z) {
  const r = Math.hypot(x, z);
  const o = G.seed * 17.3;                                           // each grove gets its own ground
  let h = (fbm(x * 0.025 + o, z * 0.025) - 0.5) * G.ground.relief + (fbm(x * 0.11 + 7 + o, z * 0.11) - 0.5) * 0.6;
  h += smooth(50, 90, r) * fbm(x * 0.012 + 3 + o, z * 0.012) * G.ground.hills;   // rising hills beyond the play area
  h *= 0.35 + 0.65 * smooth(6, 16, r);                                // calmer clearing
  const cl = G.ground.cliff;
  if (cl) h += cl.height * smooth(cl.z + cl.width / 2, cl.z - cl.width / 2, z) * (0.85 + 0.3 * fbm(x * 0.08 + 5, z * 0.08));   // rock cliff
  const d = streamDistance(x, z);
  const channel = 1 - smooth(STREAM.halfWidth * 0.6, STREAM.bank, d);
  return h - channel * STREAM.depth + (fbm(x * 0.6, z * 0.6, 2) - 0.5) * 0.08;
}

/** Height of the water surface along the stream (follows the bed, sitting a little above it). */
export const waterLevelAt = (z) => (POOL && S.none ? heightAt(POOL.x, POOL.z) : heightAt(streamX(z), z)) + STREAM.depth * 0.55;

// ---------------------------------------------------------------------------
// Terrain mesh with a blended PBR material (moss litter / needles / mud).
// Blend weights are baked per vertex; textures are sampled at two scales to hide tiling.
// ---------------------------------------------------------------------------
export function buildTerrain(tex, { treeSpots = [] } = {}) {
  const size = WORLD.size, seg = 260;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();

  const nrm = geo.attributes.normal;
  const mixw = new Float32Array(pos.count * 3);
  const shade = new Float32Array(pos.count);           // soft canopy shade under the firs, baked once
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const slope = 1 - nrm.getY(i);
    const wet = 1 - smooth(STREAM.halfWidth * 0.8, STREAM.bank + 1.5, streamDistance(x, z));
    const patchy = fbm(x * 0.05 + 11, z * 0.05);
    // Needles collect close around the firs (within ~4 m of a trunk), plus a few patches in the open.
    let underTree = 0, canopy = 0;
    for (const t of treeSpots) {
      const dx = x - t.x, dz = z - t.z;
      if (dx > 7 || dx < -7 || dz > 7 || dz < -7) continue;
      canopy += 1 - smooth(0.5, 6.5, Math.hypot(dx, dz));
      // ragged, uneven reach per tree so the litter never forms neat circles
      const reach = 2.2 + 3.2 * fbm(x * 0.7 + t.x * 3.1, z * 0.7 + t.z * 1.7, 3);
      underTree = Math.max(underTree, 1 - smooth(0.8, reach, Math.hypot(dx, dz)));
    }
    const ragged = fbm(x * 0.55 + 3, z * 0.55);
    let needles = G.ground.needles * Math.max(smooth(0.6, 0.72, patchy) * 0.8, smooth(0.3, 0.85, underTree * (0.35 + ragged * 0.95)) * 0.85);
    let mud = Math.min(1, wet * 1.2 + smooth(0.12, 0.3, slope) * 0.6);
    let moss = 1;
    needles *= 1 - mud; moss *= (1 - needles) * (1 - mud);
    const sum = moss + needles + mud;
    mixw[i * 3] = moss / sum; mixw[i * 3 + 1] = needles / sum; mixw[i * 3 + 2] = mud / sum;
    shade[i] = 1 - 0.38 * Math.min(1, canopy);
  }
  geo.setAttribute('aMix', new THREE.BufferAttribute(mixw, 3));
  geo.setAttribute('aShade', new THREE.BufferAttribute(shade, 1));

  const w = attribute('aMix', 'vec3');
  const uvA = positionWorld.xz.mul(0.33);
  const uvB = positionWorld.xz.mul(0.09).add(vec2(0.37, 0.71));
  const macro = mx_noise_float(positionWorld.xz.mul(0.035)).mul(0.5).add(0.5);   // large-scale variation
  const sampleSet = (set) => {
    const a = uvA.mul(set.scale ?? 1), b = uvB.mul(set.scale ?? 1);
    return {
      diff: mix(texture(set.diff, a).rgb, texture(set.diff, b).rgb, 0.35),
      nor: texture(set.nor, a).rgb,
      arm: texture(set.arm, a).rgb,
    };
  };
  const A = sampleSet(tex.moss), B = sampleSet(tex.needles), C = sampleSet(tex.mud);
  // a grove can tint its litter layer (Maple Hollow: fallen gold and russet leaves instead of needles)
  if (G.ground.litterTint) B.diff = B.diff.mul(vec3(...G.ground.litterTint));

  // Height-aware blend: brighter texels win at boundaries so transitions look natural, not smeared.
  const lum = (c) => c.dot(vec3(0.3, 0.59, 0.11));
  const wa = w.x.mul(lum(A.diff).add(0.5)), wb = w.y.mul(lum(B.diff).add(0.5)), wc = w.z.mul(lum(C.diff).add(0.5));
  const k = 4.0;   // lower = softer transitions between layers
  const pa = wa.pow(k), pb = wb.pow(k), pc = wc.pow(k);
  const total = max(pa.add(pb).add(pc), float(1e-5));
  const blend = (a, b, c) => a.mul(pa).add(b.mul(pb)).add(c.mul(pc)).div(total);

  const mat = new THREE.MeshStandardNodeMaterial();
  const baseColor = blend(A.diff, B.diff, C.diff);
  // Forest floors are darker and less saturated than raw scans under open sky.
  const grey = lum(baseColor);
  // Large, soft colour drift (damper/darker vs drier/yellower) so the moss never reads as a lawn.
  const drift = mx_noise_float(positionWorld.xz.mul(0.09).add(vec2(40, 7))).mul(0.5).add(0.5);
  const tint = mix(vec3(0.8, 0.86, 0.74), vec3(1.05, 1.0, 0.86), drift);
  mat.colorNode = mix(vec3(grey), baseColor, 0.85).mul(tint).mul(mix(0.78, 1.0, macro)).mul(0.9).mul(attribute('aShade', 'float'));
  mat.normalNode = normalMap(blend(A.nor, B.nor, C.nor));
  const arm = blend(A.arm, B.arm, C.arm);
  mat.aoNode = arm.r;
  // Wet mud is glossier.
  mat.roughnessNode = arm.g.mul(mix(1.0, 0.55, w.z.mul(smoothstep(0.4, 1.0, w.z))));
  mat.metalnessNode = float(0);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
