import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec3, mix, smoothstep, positionLocal, positionWorld, normalMap, mx_noise_float, float, attribute, normalViewGeometry } from 'three/tsl';
import { mulberry32, heightAt, streamDistance, fbm } from './terrain.js';
import { firSprayTexture, cedarSprayTexture, mapleLeafTexture } from './foliageTextures.js';
import { windSway, nearFade } from './wind.js';
import { fixWinding } from './fixWinding.js';

/**
 * Procedural Douglas firs. A few variants are generated, then instanced across the grove.
 * Trunks taper with a root flare and pick up moss near the ground; foliage is whorls of
 * drooping needle sprays laid in shallow V's, with soft "volume" normals so crowns shade
 * like masses instead of flat cards.
 */
function trunkGeometry(rand, H, r0) {
  const radial = 14, rings = [];
  for (let y = 0; y < 2; y += 0.25) rings.push(y);
  for (let y = 2; y <= H; y += 0.9) rings.push(y);
  const pos = [], uvs = [], idx = [];
  const lean = (rand() - 0.5) * 0.02, bendPh = rand() * 6;
  rings.forEach((y, ri) => {
    const f = y / H;
    let r = r0 * Math.pow(1 - f, 0.85) + 0.035;
    r *= 1 + 0.75 * Math.exp(-y * 2.2);                            // root flare
    const ox = lean * y + Math.sin(y * 0.35 + bendPh) * 0.06, oz = Math.cos(y * 0.3 + bendPh) * 0.05;
    for (let a = 0; a <= radial; a++) {
      const t = (a / radial) * Math.PI * 2;
      const buttress = y < 1.2 ? (1 + 0.25 * Math.pow(Math.max(0, Math.cos(t * 5 + bendPh)), 4) * (1.2 - y)) : 1;
      const rr = r * buttress * (1 + (fbm(Math.cos(t) * 3 + y * 0.8, Math.sin(t) * 3, 2) - 0.5) * 0.12);
      pos.push(ox + Math.cos(t) * rr, y - 0.15, oz + Math.sin(t) * rr);
      uvs.push((a / radial) * 2, y / 1.4);
    }
    if (ri > 0) {
      const b0 = (ri - 1) * (radial + 1), b1 = ri * (radial + 1);
      for (let a = 0; a < radial; a++) idx.push(b0 + a, b1 + a, b0 + a + 1, b0 + a + 1, b1 + a, b1 + a + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * lod 0: full crown for nearby trees. lod 1: same silhouette from far fewer, larger cards
 * (about 1/12 of the triangles) for trees beyond ~40 m, where the mist hides the difference.
 */
// Tree species. Fir: the first grove's Douglas firs. Cedar: old-growth western red cedar - taller,
// much thicker reddish trunks, crowns starting higher, long branches that sweep out and droop.
export const SPECIES = {
  fir: { H: [21, 9], r0: [0.38, 0.16], y0: [0.22, 0.08], maxL: [3.2, 1.3], droop: [0.22, 0.25], lift: 0.12, upturn: 0,
    leafTint: [1, 1, 1], leafMul: 0.82, barkTint: [1, 1, 1], moss: 0.75, gap: 4.8 },
  // subalpine fir: short, very narrow spires with short stiff branches (high meadows)
  alpinefir: { H: [13, 5], r0: [0.26, 0.1], y0: [0.12, 0.05], maxL: [1.5, 0.5], droop: [0.1, 0.12], lift: 0.22, upturn: 0.05,
    leafTint: [0.92, 1.02, 0.98], leafMul: 0.78, barkTint: [0.9, 0.9, 0.95], moss: 0.3, gap: 5.5 },
  // bigleaf maple: shorter, stout, mossy trunk; a broad rounded crown of leafy clumps
  maple: { broadleaf: true, H: [15, 6], r0: [0.45, 0.25], y0: [0.34, 0.08], crownR: [5.6, 1.8], clumps: 48,
    leafTint: [1, 1, 1], leafMul: 0.95, barkTint: [0.85, 0.9, 0.85], moss: 1.0, gap: 6.5 },
  // western hemlock: like the fir but softer, darker, with branch tips and leader that droop
  hemlock: { H: [24, 8], r0: [0.4, 0.15], y0: [0.18, 0.06], maxL: [3.4, 1.2], droop: [0.36, 0.3], lift: 0.04, upturn: 0.08,
    leafTint: [0.86, 1, 0.94], leafMul: 0.74, barkTint: [1.1, 0.92, 0.82], moss: 0.85, gap: 4.6 },
  // vine maple: a small, many-stemmed understory tree; red and orange in autumn
  vinemaple: { broadleaf: true, H: [3.5, 1.5], r0: [0.16, 0.05], y0: [0.08, 0.05], crownR: [2.2, 0.8], clumps: 26,
    leafTint: [1.05, 0.78, 0.6], leafMul: 0.8, barkTint: [0.8, 0.85, 0.75], moss: 0.6, gap: 4 },
  cedar: { H: [30, 10], r0: [0.72, 0.3], y0: [0.18, 0.06], maxL: [5, 1.4], droop: [0.6, 0.35], lift: 0.05, upturn: 0.45,
    leafTint: [1, 1, 0.88], leafMul: 0.84, barkTint: [1.3, 0.86, 0.68], moss: 0.9, gap: 6.4 },
};

/** Broadleaf crown: leafy clumps (crossed square cards) scattered through a squat, rounded dome. */
function broadleafCrown(seed, H, lod, sp) {
  const rand = mulberry32(seed);
  const pos = [], nor = [], uvs = [], col = [], idx = [];
  const y0 = H * (sp.y0[0] + rand() * sp.y0[1]), R = sp.crownR[0] + rand() * sp.crownR[1];
  const cy = y0 + (H - y0) * 0.55, ry = (H - y0) * 0.55;
  const n = lod ? Math.round(sp.clumps * 0.45) : sp.clumps;
  const quad = (c, size, normal, shade, a1, a2) => {
    const st = pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const p = c.clone().addScaledVector(a1, (u - 0.5) * size).addScaledVector(a2, (v - 0.5) * size);
      pos.push(p.x, p.y, p.z); nor.push(normal.x, normal.y, normal.z); uvs.push(u, v); col.push(shade, shade, shade);
    }
    idx.push(st, st + 1, st + 2, st + 1, st + 3, st + 2);
  };
  for (let i = 0; i < n; i++) {
    // points biased toward the outside of the dome, where the light is
    const az = rand() * Math.PI * 2, el = Math.acos(1 - rand() * 1.25), out = 0.55 + 0.45 * Math.sqrt(rand());
    const dir = new THREE.Vector3(Math.sin(el) * Math.cos(az), Math.cos(el), Math.sin(el) * Math.sin(az));
    const c = new THREE.Vector3(dir.x * R * out, cy + dir.y * ry * out, dir.z * R * out);
    const normal = dir.clone().multiplyScalar(0.8).add(new THREE.Vector3(0, 0.45, 0)).normalize();
    const size = (lod ? 3.6 : 2.6) + rand() * 1.4, shade = 0.55 + 0.45 * out * (0.8 + rand() * 0.2);
    const a1 = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0.01)).normalize();
    const a2 = new THREE.Vector3().crossVectors(dir, a1).normalize();
    quad(c, size, normal, shade, a1, a2);
    if (!lod) quad(c, size * 0.85, normal, shade * 0.9, a1.clone().add(a2).normalize(), a2.clone().sub(a1).normalize());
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

function crownGeometry(seed, H, lod = 0, sp = SPECIES.fir) {
  if (sp.broadleaf) return broadleafCrown(seed, H, lod, sp);
  const rand = mulberry32(seed);
  const pos = [], nor = [], uvs = [], col = [], idx = [];
  const y0 = H * (sp.y0[0] + rand() * sp.y0[1]), maxL = sp.maxL[0] + rand() * sp.maxL[1];
  const up = new THREE.Vector3(0, 1, 0);
  const addCard = (base, dir, side, len, width, droop, tilt, darkIn) => {
    // a card bent in 3 segments, twisted by `tilt` around its own axis (for the V shape)
    const segs = lod ? 1 : 3, start = pos.length / 3;
    const across = new THREE.Vector3().crossVectors(dir, up).normalize().applyAxisAngle(dir, tilt);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const p = base.clone().addScaledVector(dir, len * t).add(new THREE.Vector3(0, (-droop * t * t + sp.upturn * t * t * t * t) * len, 0));
      const w = width * (0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.15)));
      for (const e of [-1, 1]) {
        const q = p.clone().addScaledVector(across, (w / 2) * e);
        pos.push(q.x, q.y, q.z);
        // volume normal: outward from the trunk axis, lifted upward
        // (only gently lifted, so crown tops don't take on the grey of the overcast sky)
        const n = new THREE.Vector3(q.x, 0, q.z).normalize().multiplyScalar(0.85).add(new THREE.Vector3(0, 0.38, 0)).normalize();
        nor.push(n.x, n.y, n.z);
        uvs.push(t, e < 0 ? 0 : 1);
        const shade = THREE.MathUtils.lerp(darkIn, 1.0, t) * (0.85 + rand() * 0.15);
        col.push(shade, shade, shade);
      }
      if (s > 0) { const a = start + (s - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
  };
  for (let y = y0; y < H - 0.6; y += (lod ? 0.95 : 0.42) + rand() * 0.12) {
    const f = (y - y0) / (H - y0);
    const L = maxL * Math.pow(1 - f, 0.9) + 0.35;
    const n = 5 + Math.floor(rand() * 3), rot = rand() * Math.PI * 2;
    const darkIn = 0.35 + 0.4 * f;                                   // inner crown is darker
    for (let i = 0; i < n; i++) {
      const az = rot + (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.4;
      const dir = new THREE.Vector3(Math.cos(az), sp.lift - f * 0.05, Math.sin(az)).normalize();
      const base = new THREE.Vector3(Math.cos(az) * 0.15, y, Math.sin(az) * 0.15);
      const droop = sp.droop[0] + (1 - f) * sp.droop[1];
      if (lod) {
        addCard(base, dir, 1, L, L * 1.15, droop, 0.0, darkIn);
        continue;
      }
      addCard(base, dir, 1, L, L * 0.85, droop, 0.45, darkIn);
      addCard(base, dir, -1, L * 0.94, L * 0.8, droop, -0.45, darkIn);
      addCard(base.clone().add(new THREE.Vector3(0, 0.12, 0)), dir, 1, L * 0.75, L * 0.7, droop * 0.8, 0.0, darkIn);
    }
  }
  // leader at the very top
  for (let i = 0; i < 3; i++) {
    const az = (i / 3) * Math.PI * 2;
    addCard(new THREE.Vector3(0, H - 1.3, 0), new THREE.Vector3(Math.cos(az) * 0.25, 1, Math.sin(az) * 0.25).normalize(), 1, 1.5, 0.45, 0.02, az, 0.9);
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

export function buildTrees(tex, { density = 1, seed = 21, lodNear = 38, species = 'fir', count = 170, avoid = [] } = {}) {
  // one species, or a mix given as a list (each of the 4 tree shapes takes the next one in turn)
  const mixList = (Array.isArray(species) ? species : [species]).map((n) => (SPECIES[n] ? n : 'fir'));
  const sp = SPECIES[mixList[0]];
  const rand = mulberry32(seed);

  // --- placement: spaced out, clear of the stream and central clearing ---------------
  const spots = [];
  const target = Math.round(count * density);
  for (let tries = 0; spots.length < target && tries < target * 40; tries++) {
    const a = rand() * Math.PI * 2, r = 9 + Math.sqrt(rand()) * 80;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (streamDistance(x, z) < 4.2) continue;
    if (Math.hypot(x, z) < 12) continue;
    if (avoid.some((a) => Math.hypot(a.x - x, a.z - z) < (a.r || 5))) continue;     // keep gates clear
    if (fbm(x * 0.04 + 50, z * 0.04) < 0.33) continue;                // natural gaps
    const minGap = sp.gap + rand() * 2;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < minGap)) continue;
    spots.push({ x, z, y: heightAt(x, z), s: 0.8 + rand() * 0.45, rot: rand() * Math.PI * 2, v: 0 });
  }

  // --- materials (one bark + one foliage material per species) --------------------------
  const materials = {};
  const materialsFor = (name) => {
    if (materials[name]) return materials[name];
    const sp = SPECIES[name];
    const spray = name === 'cedar' ? cedarSprayTexture(seed + 1) : SPECIES[name].broadleaf ? mapleLeafTexture(seed + 1) : firSprayTexture(seed + 1);
    const bark = new THREE.MeshStandardNodeMaterial();
    const buv = uv().mul(vec2(1, 1));
    const barkCol = texture(tex.bark.diff, buv).rgb;
    const mossMask = smoothstep(0.1, 0.6, mx_noise_float(positionWorld.mul(0.9)).add(0.3))
      .mul(float(1).sub(smoothstep(0.3, sp.broadleaf ? 9 : 3.5, positionLocal.y.sub(attribute('aWind', 'vec3').x))));   // maples: moss high up the trunk
    bark.colorNode = mix(barkCol.mul(vec3(...sp.barkTint)).mul(0.8), vec3(0.16, 0.22, 0.08), mossMask.mul(sp.moss));
    bark.normalNode = normalMap(texture(tex.bark.nor, buv).rgb);
    bark.roughnessNode = texture(tex.bark.arm, buv).g;
    bark.aoNode = texture(tex.bark.arm, buv).r;
    bark.positionNode = windSway(14, 0.6);

    const leaves = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.45, vertexColors: true });
    const sprayRgb = texture(spray).rgb.mul(attribute('color', 'vec3'));
    const sprayLum = sprayRgb.dot(vec3(0.3, 0.59, 0.11));
    leaves.colorNode = mix(vec3(sprayLum), sprayRgb, 1.3).max(0).mul(vec3(...sp.leafTint)).mul(sp.leafMul);
    leaves.opacityNode = texture(spray).a.mul(nearFade());
    leaves.roughnessNode = float(1.0);                                         // matte: no silvery sky sheen
    leaves.metalnessNode = float(0);
    leaves.normalNode = normalViewGeometry;   // both sides of a spray share its volume normal (no dark backs)
    leaves.positionNode = windSway(sp.broadleaf ? 10 : 14, sp.broadleaf ? 0.8 : 0.6);
    leaves.alphaToCoverage = true;
    return (materials[name] = { bark, leaves, spray });
  };

  // --- variants, instanced ---------------------------------------------------------
  const variants = 4, group = new THREE.Group();
  group.name = 'trees';
  const colliders = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const lodSets = [];
  for (let v = 0; v < variants; v++) {
    const name = mixList[v % mixList.length], sp = SPECIES[name], { bark, leaves } = materialsFor(name);
    const H = sp.H[0] + rand() * sp.H[1], r0 = sp.r0[0] + rand() * sp.r0[1], crownSeed = seed * 100 + v;
    const mine = spots.filter((_, i) => i % variants === v);
    if (!mine.length) continue;
    const trunk = new THREE.InstancedMesh(trunkGeometry(rand, H, r0), bark, mine.length);
    const near = new THREE.InstancedMesh(crownGeometry(crownSeed, H, 0, sp), leaves, mine.length);
    const far = new THREE.InstancedMesh(crownGeometry(crownSeed, H, 1, sp), leaves, mine.length);
    const wind = new Float32Array(mine.length * 3);
    mine.forEach((t, i) => {
      m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot), s.setScalar(t.s));
      t.matrix = m.clone();
      t.wind = [t.y, rand() * 10, 0.12 + rand() * 0.08];
      t.near = false;
      trunk.setMatrixAt(i, m);
      wind.set(t.wind, i * 3);
      colliders.push({ x: t.x, z: t.z, r: (r0 * 1.4 + 0.25) * t.s });
    });
    trunk.geometry.setAttribute('aWind', new THREE.InstancedBufferAttribute(wind, 3));
    for (const mesh of [near, far]) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(mine.length * 3), 3);
      a.setUsage(THREE.DynamicDrawUsage);
      mesh.geometry.setAttribute('aWind', a);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    for (const mesh of [trunk, near, far]) {
      mesh.castShadow = true; mesh.receiveShadow = true;
      group.add(mesh);
    }
    trunk.computeBoundingSphere();
    lodSets.push({ trees: mine, near, far });
  }

  /** Re-sort trees into detailed / simple crowns by distance (with a little hysteresis). */
  const NEAR_IN = lodNear, NEAR_OUT = lodNear + 6;
  const updateLod = (camPos) => {
    for (const set of lodSets) {
      let n = 0, f = 0;
      const wn = set.near.geometry.attributes.aWind, wf = set.far.geometry.attributes.aWind;
      for (const t of set.trees) {
        const d = Math.hypot(t.x - camPos.x, t.z - camPos.z);
        t.near = t.near ? d < NEAR_OUT : d < NEAR_IN;
        if (t.near) { set.near.setMatrixAt(n, t.matrix); wn.array.set(t.wind, n * 3); n++; }
        else { set.far.setMatrixAt(f, t.matrix); wf.array.set(t.wind, f * 3); f++; }
      }
      set.near.count = n; set.far.count = f;
      for (const mesh of [set.near, set.far]) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.geometry.attributes.aWind.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  };

  return { group, colliders, spots, sprayTexture: materialsFor(mixList[0]).spray, updateLod };
}
