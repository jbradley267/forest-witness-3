import * as THREE from 'three/webgpu';
import { texture, positionWorld, normalWorld, vec3, float, mix, smoothstep, mx_noise_float, uv, vec2, normalMap, mx_fractal_noise_float, uniform } from 'three/tsl';
import { mulberry32, heightAt, streamX, streamDistance, fbm, STREAM } from './terrain.js';
import { firSilhouetteTexture } from './foliageTextures.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

/** How much moss grows on rocks and logs: 0 = bare (like ForestWitness2), 1 = heavy. Inspector slider. */
export const mossAmount = uniform(0.4);

/**
 * Moss creeps over upward-facing surfaces, but patchily: broad noise leaves some rocks and whole
 * sides bare, and shaded parts get darker moss, so it reads as growth rather than an effect.
 */
function mossOver(baseColor, tex, amount = 1) {
  const edge = mx_noise_float(positionWorld.mul(1.3)).mul(0.25);
  const patches = smoothstep(-0.15, 0.45, mx_noise_float(positionWorld.mul(0.32).add(vec3(13, 5, 2))));
  const reach = mix(float(1.05), float(0.25), mossAmount);              // more moss -> reaches further down the sides
  const mask = smoothstep(reach, reach.add(0.3), normalWorld.y.add(edge)).mul(patches).mul(mossAmount.mul(2).min(1)).mul(amount);
  const shade = mix(0.55, 1.0, normalWorld.y.max(0));
  const moss = texture(tex.moss.diff, positionWorld.xz.mul(0.8)).rgb.mul(vec3(0.72, 0.88, 0.58)).mul(shade);
  return { color: mix(baseColor, moss, mask), mask };
}

function boulderGeometry(rand, size) {
  // Weld the icosphere's vertices first so the displaced rock gets smooth normals, not facets.
  const ico = new THREE.IcosahedronGeometry(1, 5);
  ico.deleteAttribute('uv'); ico.deleteAttribute('normal');
  const g = mergeVertices(ico);
  const p = g.attributes.position;
  const o = rand() * 100;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const d = 0.75 + fbm(v.x * 1.6 + o, v.z * 1.6 + v.y * 1.3, 4) * 0.55;
    v.multiplyScalar(d);
    v.y *= 0.62;
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.2;          // flat underside
    p.setXYZ(i, v.x * size, v.y * size, v.z * size);
  }
  g.computeVertexNormals();
  return g;
}

export function buildProps(tex, { seed = 41, rocks: rockCount = 26, logs: logCount = 6, logSize = 1, avoid = [] } = {}) {
  const blocked = (x, z, pad = 0) => avoid.some((a) => Math.hypot(a.x - x, a.z - z) < a.r + pad);   // gates and clue views stay clear
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'props';
  const colliders = [];

  // --- Rocks: big boulders in the woods, rounded river rocks in and beside the stream ---------
  const rockMat = new THREE.MeshStandardNodeMaterial();
  const variation = mix(0.8, 1.05, mx_noise_float(positionWorld.mul(0.4)).add(0.5));
  let rockBase;
  if (tex.rock) {
    // Rock texture projected from three sides (triplanar), so it wraps any boulder shape without UVs.
    const w = normalWorld.abs().pow(vec3(4));
    const wn = w.div(w.x.add(w.y).add(w.z));
    const sample = (p) => texture(tex.rock.diff, p.mul(0.55)).rgb;
    rockBase = sample(positionWorld.zy).mul(wn.x).add(sample(positionWorld.xz).mul(wn.y)).add(sample(positionWorld.xy).mul(wn.z)).mul(variation).mul(0.8);
  } else {
    const grain = mx_fractal_noise_float(positionWorld.mul(2.2), 4).mul(0.5).add(0.5);
    rockBase = mix(vec3(0.11, 0.11, 0.1), vec3(0.27, 0.26, 0.24), grain).mul(variation);
  }
  const rm = mossOver(rockBase, tex, 1);
  rockMat.colorNode = rm.color;
  rockMat.roughnessNode = mix(float(0.85), float(0.95), rm.mask);
  const rocks = [];
  for (let i = 0; i < rockCount; i++) {
    const a = rand() * Math.PI * 2, r = 8 + rand() * 55;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (streamDistance(x, z) < 3 || blocked(x, z)) continue;
    rocks.push({ x, z, size: 0.6 + Math.pow(rand(), 2) * 1.8 });
  }
  for (let z = -60; z < 60 && !STREAM.none; z += 2.5 + rand() * 4) {                // river rocks along the banks / in the water
    const side = rand() < 0.5 ? -1 : 1, off = rand() < 0.35 ? (rand() - 0.5) * 1.6 : side * (1.6 + rand() * 1.4);
    rocks.push({ x: streamX(z) + off, z, size: 0.25 + rand() * 0.45 });
  }
  const rockGeos = [0, 1, 2, 3].map(() => boulderGeometry(rand, 1));
  rocks.forEach((rk) => {
    const m = new THREE.Mesh(rockGeos[(rand() * 4) | 0], rockMat);
    const sx = rk.size * (0.8 + rand() * 0.4), sz = rk.size * (0.8 + rand() * 0.4);
    m.scale.set(sx, rk.size, sz);
    m.rotation.y = rand() * Math.PI * 2;
    m.position.set(rk.x, heightAt(rk.x, rk.z) - rk.size * 0.1, rk.z);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
    if (rk.size > 0.6) colliders.push({ x: rk.x, z: rk.z, r: Math.max(sx, sz) * 1.05 + 0.2 });   // (Oscar stays outside the widest side)
  });

  // --- Fallen logs: bark, mossy tops, sunk slightly into the litter --------------------------
  const logMat = new THREE.MeshStandardNodeMaterial();
  const luv = uv().mul(vec2(3, 4));
  const lm = mossOver(texture(tex.bark.diff, luv).rgb.mul(0.75), tex, 1.2);
  logMat.colorNode = lm.color;
  logMat.normalNode = normalMap(texture(tex.bark.nor, luv).rgb);
  logMat.roughnessNode = float(0.9);
  for (let i = 0; i < logCount; i++) {
    const a = rand() * Math.PI * 2, r = 14 + rand() * 40;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (streamDistance(x, z) < 4 || blocked(x, z, 4)) { i--; continue; }
    const len = (5 + rand() * 6) * Math.sqrt(logSize), rad = (0.28 + rand() * 0.2) * logSize, ang = rand() * Math.PI;
    const dx = Math.cos(ang) * len / 2, dz = Math.sin(ang) * len / 2;
    const ya = heightAt(x - dx, z - dz), yb = heightAt(x + dx, z + dz);
    const geo = new THREE.CylinderGeometry(rad * 0.85, rad, len, 18, 6, false);
    geo.rotateZ(Math.PI / 2);
    const log = new THREE.Mesh(geo, logMat);
    log.position.set(x, (ya + yb) / 2 + rad * 0.55, z);
    log.rotation.y = -ang;
    log.rotation.z = Math.atan2(yb - ya, len);
    log.castShadow = log.receiveShadow = true;
    group.add(log);
    for (let k = -2; k <= 2; k++) colliders.push({ x: x + (dx * k) / 2, z: z + (dz * k) / 2, r: rad + 0.35 });
  }

  // --- Misty backdrop: rings of fir silhouettes beyond the play area, swallowed by fog --------
  const sil = firSilhouetteTexture(seed);
  const silMat = new THREE.MeshStandardNodeMaterial({ alphaTest: 0.5, side: THREE.DoubleSide });
  silMat.colorNode = texture(sil).rgb.mul(0.8);
  silMat.opacityNode = texture(sil).a;
  silMat.roughnessNode = float(1);
  const count = 520;
  const bb = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), silMat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2, r = 84 + rand() * 50;
    const x = Math.cos(a) * r, z = Math.sin(a) * r, h = 18 + rand() * 16;
    m.compose(p.set(x, heightAt(x, z) - 1, z), q.setFromAxisAngle(UP, Math.atan2(x, z)), s.set(h * 0.42, h, 1));
    bb.setMatrixAt(i, m);
  }
  bb.computeBoundingSphere();
  group.add(bb);

  /** a standing stone using the same rock look (for grove gates) */
  const makeRock = (w, h) => {
    const m = new THREE.Mesh(rockGeos[(rand() * 4) | 0], rockMat);
    m.scale.set(w, h, w * 0.8);
    m.castShadow = m.receiveShadow = true;
    return m;
  };
  return { group, colliders, makeRock };
}
