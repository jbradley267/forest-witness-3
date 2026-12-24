import * as THREE from 'three/webgpu';
import { texture, attribute, float, vec3, mix, frontFacing, select, normalViewGeometry } from 'three/tsl';
import { mulberry32, heightAt, streamDistance, fbm } from './terrain.js';
import { fernFrondTexture } from './foliageTextures.js';
import { windSway, nearFade } from './wind.js';
import { fixWinding } from './fixWinding.js';

const UP = new THREE.Vector3(0, 1, 0);

/** One sword fern: 12-22 arching fronds in a rosette, merged into a single geometry. */
function fernGeometry(rand) {
  const pos = [], nor = [], uvs = [], col = [], idx = [];
  const fronds = 12 + Math.floor(rand() * 10);
  for (let f = 0; f < fronds; f++) {
    const az = (f / fronds) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const L = 0.75 + rand() * 0.6, W = 0.32 + rand() * 0.08;
    const a0 = THREE.MathUtils.degToRad(58 + rand() * 20), a1 = THREE.MathUtils.degToRad(-8 - rand() * 20);
    const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const across = new THREE.Vector3().crossVectors(out, UP).normalize();
    const twist = (rand() - 0.5) * 0.6;
    const segs = 6, start = pos.length / 3;
    const p = new THREE.Vector3(out.x * 0.03, 0.02, out.z * 0.03);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      if (s > 0) {
        const a = THREE.MathUtils.lerp(a0, a1, Math.pow(t, 0.8));
        p.addScaledVector(out, Math.cos(a) * L / segs).addScaledVector(UP, Math.sin(a) * L / segs);
      }
      const w = W * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)), 0.6) * (1 - 0.25 * t);
      const ax = across.clone().applyAxisAngle(out, twist * t);
      for (const e of [-1, 1]) {
        const q = p.clone().addScaledVector(ax, (w / 2) * e);
        pos.push(q.x, q.y, q.z);
        const n = UP.clone().multiplyScalar(0.8).addScaledVector(out, 0.35).normalize();
        nor.push(n.x, n.y, n.z);
        uvs.push(e < 0 ? 0 : 1, t);
        const shade = THREE.MathUtils.lerp(0.6, 1.0, Math.min(1, t * 1.4)) * (0.85 + rand() * 0.2);
        col.push(shade, shade, shade);
      }
      if (s > 0) { const a = start + (s - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  fixWinding(g);
  return g;
}

/** A tuft of grass blades with a dark base and lighter, yellowing tips. */
function tuftGeometry(rand) {
  const pos = [], nor = [], col = [], idx = [];
  const blades = 11;
  for (let b = 0; b < blades; b++) {
    const az = rand() * Math.PI * 2, h = 0.12 + rand() * 0.26, lean = 0.2 + rand() * 0.4, w = 0.01 + rand() * 0.008;
    const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
    const across = new THREE.Vector3(-out.z, 0, out.x);
    const segs = 3, start = pos.length / 3;
    const base = out.clone().multiplyScalar(rand() * 0.06);
    const tip = 0.6 + rand() * 0.4;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const p = base.clone().addScaledVector(out, lean * h * t * t).addScaledVector(UP, h * t);
      const ww = w * (1 - t * 0.92);
      for (const e of [-1, 1]) {
        const q = p.clone().addScaledVector(across, ww * e);
        pos.push(q.x, q.y, q.z);
        nor.push(out.x * 0.3, 0.95, out.z * 0.3);
        const c = new THREE.Color().setRGB(0.12, 0.2, 0.07).lerp(new THREE.Color(0.42 * tip, 0.5 * tip, 0.2), t);
        col.push(c.r, c.g, c.b);
      }
      if (s > 0) { const a = start + (s - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  fixWinding(g);
  return g;
}

function scatter(rand, count, accept, maxR = 70) {
  const out = [];
  for (let tries = 0; out.length < count && tries < count * 30; tries++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * maxR;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (accept(x, z, rand)) out.push({ x, z, y: heightAt(x, z) });
  }
  return out;
}

function instance(geo, mat, spots, rand, scaleMin, scaleMax, flex) {
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const wind = new Float32Array(spots.length * 3);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  spots.forEach((t, i) => {
    m.compose(p.set(t.x, t.y - 0.03, t.z), q.setFromAxisAngle(UP, rand() * Math.PI * 2), s.setScalar(scaleMin + rand() * (scaleMax - scaleMin)));
    mesh.setMatrixAt(i, m);
    wind.set([t.y, rand() * 10, flex * (0.7 + rand() * 0.6)], i * 3);
  });
  geo.setAttribute('aWind', new THREE.InstancedBufferAttribute(wind, 3));
  mesh.computeBoundingSphere();
  return mesh;
}

export function buildUnderstory({ ferns = 1, grass = 1, seed = 31, treeSpots = [] } = {}) {
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'understory';

  // Ferns crowd the shade: near trunks and along (not in) the stream; few in the clearing.
  const frond = fernFrondTexture(seed);
  const fernMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.5, vertexColors: true });
  // Thin leaves: both sides use the frond's own (upward) normal, so the underside is lit like the top
  // instead of facing the dark ground; it is just a little duller.
  fernMat.normalNode = normalViewGeometry;
  const underside = select(frontFacing, float(1), float(0.85));
  fernMat.colorNode = texture(frond).rgb.mul(attribute('color', 'vec3')).mul(1.35).mul(underside);
  fernMat.opacityNode = texture(frond).a.mul(nearFade());
  fernMat.roughnessNode = select(frontFacing, float(0.65), float(0.95));
  fernMat.positionNode = windSway(0.9, 1.3);
  fernMat.alphaToCoverage = true;
  const nearTree = (x, z) => treeSpots.some((t) => Math.hypot(t.x - x, t.z - z) < 4.5);
  const fernSpots = scatter(rand, Math.round(1500 * ferns), (x, z, r) => {
    const d = streamDistance(x, z), rc = Math.hypot(x, z);
    if (d < 2.6 || rc < 5) return false;
    let p = 0.35 + (fbm(x * 0.08 + 20, z * 0.08) - 0.4) * 1.8;
    if (d < 7) p += 0.35;
    if (nearTree(x, z)) p += 0.3;
    if (rc < 11) p -= 0.35;
    return r() < p;
  });
  for (let v = 0; v < 3; v++) {
    const mine = fernSpots.filter((_, i) => i % 3 === v);
    const mesh = instance(fernGeometry(rand), fernMat, mine, rand, 1.0, 1.7, 1.0);
    mesh.name = 'ferns';
    mesh.castShadow = false; mesh.receiveShadow = true;   // AO grounds them; skipping shadow casting saves a lot
    group.add(mesh);
  }

  // Grass: tufts in the clearing's light and on the stream banks.
  const grassMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, vertexColors: true, alphaTest: 0.5 });
  grassMat.opacityNode = nearFade();
  grassMat.colorNode = attribute('color', 'vec3');
  grassMat.normalNode = normalViewGeometry;
  grassMat.roughnessNode = float(0.8);
  grassMat.positionNode = windSway(0.4, 1.8);
  const grassSpots = scatter(rand, Math.round(4000 * grass), (x, z, r) => {
    const d = streamDistance(x, z), rc = Math.hypot(x, z);
    if (d < 1.9) return false;
    let p = 0.0;
    if (rc < 13) p += 0.7 * (1 - rc / 13);
    if (d < 4) p += 0.6;
    p *= 0.5 + fbm(x * 0.15, z * 0.15 + 9);
    return r() < p;
  }, 45);
  const grassMesh = instance(tuftGeometry(rand), grassMat, grassSpots, rand, 0.7, 1.4, 1.0);
  grassMesh.name = 'grass';
  grassMesh.receiveShadow = true;
  group.add(grassMesh);

  return group;
}
