import * as THREE from 'three/webgpu';
import { uv, time, vec2, vec3, vec4, float, mix, smoothstep, mx_noise_float, normalize, positionWorld, cameraPosition, cameraViewMatrix, dot, pow, attribute } from 'three/tsl';
import { streamX, waterLevelAt, STREAM, POOL } from './terrain.js';
import { G } from './groves.js';

/**
 * Flowing stream: a ribbon along the channel. Two layers of scrolling noise make ripples
 * that move downstream; the HDRI supplies sky reflections; edges get a little foam.
 */
export function buildStream({ zMin = -95, zMax = 95, step = 0.75 } = {}) {
  if (G.stream.zMin !== undefined) zMin = Math.max(zMin, G.stream.zMin);   // a creek that starts at a pool
  if (G.stream.none) { const g = new THREE.Group(); g.name = 'stream'; if (POOL) g.add(buildPool()); return g; }   // only a pool
  const pts = [];
  for (let z = zMin; z <= zMax; z += step) pts.push(z);
  const half = STREAM.halfWidth + 0.9;
  const pos = [], uvs = [], idx = [];
  let along = 0;
  pts.forEach((z, i) => {
    const x = streamX(z), y = waterLevelAt(z);
    const dx = streamX(z + 0.5) - streamX(z - 0.5);
    const len = Math.hypot(dx, 1);
    const nx = 1 / len, nz = -dx / len;                 // perpendicular to the flow, in xz
    if (i > 0) along += Math.hypot(x - streamX(pts[i - 1]), step);
    pos.push(x - nx * half, y, z - nz * half, x + nx * half, y, z + nz * half);
    uvs.push(0, along, 1, along);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const flow = time.mul(0.9);
  const p1 = vec2(uv().x.mul(6), uv().y.mul(2.6).sub(flow.mul(2.2)));
  const p2 = vec2(uv().x.mul(15).add(3.1), uv().y.mul(6.5).sub(flow.mul(3.4)));
  const n = (p) => vec2(mx_noise_float(p), mx_noise_float(p.add(vec2(17.3, 4.1))));
  const ripple = n(p1).mul(0.5).add(n(p2).mul(0.3));
  const normal = normalize(vec3(ripple.x.mul(0.22), 1, ripple.y.mul(0.22)));

  const edge = uv().x.sub(0.5).abs().mul(2);                                   // 0 centre, 1 bank
  const foam = smoothstep(0.86, 1.0, edge).mul(0.5).mul(smoothstep(0.1, 0.6, mx_noise_float(vec2(uv().x.mul(9), uv().y.mul(1.5).sub(flow.mul(1.2)))).add(0.4)));

  const mat = new THREE.MeshPhysicalNodeMaterial({ transparent: true });
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(float(1).sub(dot(viewDir, vec3(0, 1, 0)).abs()), 3);
  const deep = vec3(0.02, 0.035, 0.03), shallow = vec3(0.09, 0.1, 0.07);
  mat.colorNode = mix(mix(deep, shallow, edge), vec3(0.85, 0.88, 0.85), foam.mul(0.8));
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(normal, 0)).xyz);   // world-space ripples -> view space
  mat.roughnessNode = mix(float(0.1), float(0.6), foam);
  mat.metalnessNode = float(0);
  mat.opacityNode = mix(float(0.78), float(0.97), fresnel).max(foam);
  mat.envMapIntensity = 0.35;   // forest water mostly mirrors dark trees, not open sky

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'stream';
  mesh.renderOrder = 2;
  if (POOL) mesh.add(buildPool());
  return mesh;
}

/**
 * The still plunge pool under the falls: very calm, dark and glassy (it mirrors the sky and the cliff),
 * with slow rings spreading from where the waterfall lands.
 */
export function buildPool() {
  const level = waterLevelAt(POOL.z) - 0.05;
  // a fan following the pool's own outline; aEdge fades the water out right at the rim
  const pos = [0, 0, 0], edgeA = [1], idx = [], N = 96;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, R = POOL.R(a);
    pos.push(Math.cos(a) * (R - 0.4), 0, Math.sin(a) * (R - 0.4), Math.cos(a) * (R + 0.45), 0, Math.sin(a) * (R + 0.45));
    edgeA.push(1, 0);
  }
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N, ai = 1 + i * 2, aj = 1 + j * 2;
    idx.push(0, aj, ai, ai, aj, aj + 1, ai, aj + 1, ai + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aEdge', new THREE.Float32BufferAttribute(edgeA, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshPhysicalNodeMaterial({ transparent: true });
  const fall = vec2(POOL.x, POOL.z - POOL.R(-Math.PI / 2) + 0.8);
  const d = positionWorld.xz.sub(fall).length();
  const rings = d.mul(5).sub(time.mul(2.2)).sin().mul(0.5).add(0.5).mul(smoothstep(6, 0.5, d)).mul(0.012);
  const n = mx_noise_float(positionWorld.xz.mul(0.8).add(time.mul(0.05))).mul(0.03);
  const dir = positionWorld.xz.sub(fall).normalize();
  const normal = normalize(vec3(dir.x.mul(rings).add(n), 1, dir.y.mul(rings).add(n)));
  const viewDir = normalize(cameraPosition.sub(positionWorld));
  const fresnel = pow(float(1).sub(dot(viewDir, vec3(0, 1, 0)).abs()), 3);
  mat.colorNode = vec3(0.01, 0.02, 0.022);
  mat.normalNode = normalize(cameraViewMatrix.mul(vec4(normal, 0)).xyz);
  mat.roughnessNode = float(0.05);
  mat.metalnessNode = float(0);
  const edge = attribute('aEdge', 'float');
  mat.opacityNode = mix(float(0.96), float(1.0), fresnel).mul(edge);   // dark and nearly opaque: what is under the surface stays hidden
  mat.envMapIntensity = 0.22;   // a dark, still mirror
  const pool = new THREE.Mesh(geo, mat);
  pool.position.set(POOL.x, level, POOL.z);
  pool.name = 'pool';
  pool.renderOrder = 2;
  return pool;
}
