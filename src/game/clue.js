import * as THREE from 'three/webgpu';
import { mx_noise_float, positionLocal, vec3, mix, smoothstep, float } from 'three/tsl';
import { heightAt, streamDistance, mulberry32 } from '../world/terrain.js';
import { assetUrl } from '../config.js';

/**
 * Clue 1: a small cluster of pale forest mushrooms, tucked low among the ferns. Easy to walk past -
 * Oscar's nose finds it. When found, the caps lift and a soft glow marks the spot.
 */
export function createMushroomClue(scene, spot, seed = 5) {
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'clue-mushrooms';
  const y = heightAt(spot.x, spot.z);
  group.position.set(spot.x, y, spot.z);
  scene.add(group);

  const capMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  capMat.colorNode = mix(vec3(0.62, 0.42, 0.24), vec3(0.85, 0.72, 0.55), smoothstep(-0.2, 0.6, mx_noise_float(positionLocal.mul(40))));
  const stemMat = new THREE.MeshStandardNodeMaterial({ color: 0xe8e0cc, roughness: 0.8 });
  const caps = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, r = rand() * 0.22, h = 0.04 + rand() * 0.06, s = 0.025 + rand() * 0.03;
    const m = new THREE.Group();
    m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.25, s * 0.32, h, 8), stemMat);
    stem.position.y = h / 2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(s, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    cap.scale.y = 0.6; cap.position.y = h;
    m.add(stem, cap);
    m.rotation.set((rand() - 0.5) * 0.3, rand() * 6, (rand() - 0.5) * 0.3);
    m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    group.add(m);
    caps.push(m);
  }
  // soft glow disc, shown once found
  const glowMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const glowOpacity = { value: 0 };
  glowMat.colorNode = vec3(1.0, 0.82, 0.45);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 32).rotateX(-Math.PI / 2), glowMat);
  glow.position.y = 0.02; glow.visible = false;
  group.add(glow);

  let found = false, t = 0;
  return {
    position: new THREE.Vector3(spot.x, y, spot.z),
    get found() { return found; },
    reveal(instant = false) {
      found = true; glow.visible = true;
      if (instant) t = 10;
    },
    update(dt) {
      if (!found) return;
      t += dt;
      const pop = Math.min(1, t / 0.6);
      caps.forEach((c, i) => c.scale.setScalar(1 + 0.35 * Math.sin(Math.min(1, pop + i * 0.05) * Math.PI) * (1 - pop) + 0.15 * pop));
      glowMat.opacity = 0.18 + 0.08 * Math.sin(t * 2);
      glowOpacity.value = glowMat.opacity;
    },
  };
}

/** Pick a natural spot near `want` that is clear of trunks and the stream. */
export function findClueSpot(want, treeSpots) {
  for (let r = 0; r < 20; r += 0.5) {
    for (let a = 0; a < Math.PI * 2; a += 0.4) {
      const x = want.x + Math.cos(a) * r, z = want.z + Math.sin(a) * r;
      if (streamDistance(x, z) < 4) continue;
      if (treeSpots.some((t) => Math.hypot(t.x - x, t.z - z) < 2.2)) continue;
      return { x, z };
    }
  }
  return want;
}

/** Soft-edged patch of freshly dug earth, drawn on a canvas so it blends into the grass. */
function dugEarthTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), rand = mulberry32(31);
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 120);
  grd.addColorStop(0, 'rgba(52,38,26,1)'); grd.addColorStop(0.55, 'rgba(66,49,32,0.95)'); grd.addColorStop(1, 'rgba(70,55,36,0)');
  g.fillStyle = grd; g.beginPath();
  for (let a = 0; a <= 64; a++) {                       // ragged outline
    const t = (a / 64) * Math.PI * 2, r = 92 + (rand() - 0.5) * 34;
    g[a ? 'lineTo' : 'moveTo'](128 + Math.cos(t) * r, 128 + Math.sin(t) * r);
  }
  g.fill();
  for (let k = 0; k < 160; k++) {                       // crumbs and clods of soil
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * 105, sz = 1.5 + rand() * 5;
    g.fillStyle = `rgba(${30 + rand() * 50},${22 + rand() * 35},${14 + rand() * 20},${0.5 + rand() * 0.5})`;
    g.beginPath(); g.ellipse(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, sz, sz * 0.7, rand() * 3, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Clue 2's find: an old bone buried at the end of the scent trail. Nothing shows until Oscar digs -
 * then the hole opens up in the ground: bone.png (a bone lying in a freshly dug hole) laid flat on the
 * earth, turned so it reads the right way up as you walk in along the trail. If the picture is
 * missing, a drawn patch of dug earth with a simple 3D bone stands in.
 */
export function createBoneClue(scene, spot, approach = null) {
  const group = new THREE.Group();
  group.name = 'clue-bone';
  const y = heightAt(spot.x, spot.z);
  group.position.set(spot.x, y, spot.z);
  group.visible = false;
  scene.add(group);

  // the top of the picture points away from where you arrive (so it isn't upside down)
  const turn = approach ? Math.atan2(-(spot.x - approach.x), -(spot.z - approach.z)) : 0;
  // a small grid that follows the ground's shape
  const groundPatch = (w, d) => {
    const geo = new THREE.PlaneGeometry(w, d, 10, 10).rotateX(-Math.PI / 2).rotateY(turn);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(spot.x + pos.getX(i), spot.z + pos.getZ(i)) - y + 0.03);
    geo.computeVertexNormals();
    return geo;
  };
  const holeMat = new THREE.MeshStandardNodeMaterial({ map: dugEarthTexture(), transparent: true, alphaTest: 0.02, roughness: 1, depthWrite: false });
  const hole = new THREE.Mesh(groundPatch(1.1, 1.1), holeMat);
  hole.receiveShadow = true; hole.renderOrder = 1;
  group.add(hole);
  const bone = new THREE.Group();                         // only used without bone.png
  group.add(bone);

  const loader = new THREE.TextureLoader();
  const usePicture = (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    holeMat.map = tex; holeMat.needsUpdate = true;
    // keep the picture's shape; it is drawn from an angle, so stretch it a little front-to-back
    const a = tex.image.width / tex.image.height, w = 0.95;
    hole.geometry.dispose();
    hole.geometry = groundPatch(w, Math.min(w, (w / a) * 1.35));
  };
  const use3dBone = () => {
    const m = new THREE.MeshStandardNodeMaterial({ color: 0xe9e1cc, roughness: 0.55 });
    bone.add(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 10).rotateZ(Math.PI / 2), m));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 8), m);
      knob.position.set(sx * 0.14, 0, sz * 0.03); bone.add(knob);
    }
    bone.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    bone.position.y = 0.06; bone.rotation.set(0.15, turn + 0.6, 0);
  };
  // bone.png lives in public/assets/textures (ForestWitness2's folder is tried as a backup)
  loader.load(assetUrl('textures/bone.png'), usePicture, undefined,
    () => loader.load(assetUrl('fw2/textures/bone.png'), usePicture, undefined, use3dBone));

  let found = false, t = 0;
  return {
    position: new THREE.Vector3(spot.x, y, spot.z),
    get found() { return found; },
    reveal(instant = false) { found = true; group.visible = true; if (instant) t = 10; },
    update(dt) {
      if (!found) return;
      t += dt;
      // the hole opens up as Oscar digs (a quick overshoot, then settles)
      const k = Math.min(1, t / 0.7), e = 1 + 0.12 * Math.sin(k * Math.PI) - (1 - k) * (1 - k);
      hole.scale.set(e, 1, e);
      bone.scale.setScalar(Math.max(0.001, e));
    },
  };
}

/**
 * Clue 2's find (Cedar Creek): a clump of decaying leaves heaped against the foot of a cedar, at the end
 * of the scent trail. It sits there from the start like any other leaf litter; when Oscar sniffs it,
 * leaves fly up and the clump brightens. The pile is a low mound wearing decaying_leaves.png (public/
 * assets/textures), seen from above; without the picture a drawn pile of leaves stands in.
 */
export function createLeafClue(scene, spot, tree = null) {
  const group = new THREE.Group();
  group.name = 'clue-leaves';
  const y = heightAt(spot.x, spot.z);
  group.position.set(spot.x, y, spot.z);
  scene.add(group);
  // longer along the trunk than away from it, as leaves drift against a tree
  const along = tree ? Math.atan2(spot.x - tree.x, spot.z - tree.z) : 0;
  const R = 1.1, H = 0.42;                                         // a proper heap, standing out from the trunk
  const geo = new THREE.CircleGeometry(1, 40, 0, Math.PI * 2);
  {
    // circle -> a soft dome that follows the ground; uv = top-down picture
    const g2 = new THREE.PlaneGeometry(2, 2, 24, 24);
    const p = g2.attributes.position, uv = g2.attributes.uv;
    const ca = Math.cos(along), sa = Math.sin(along);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i), v = p.getY(i), d = Math.hypot(u, v);
      const k = Math.min(1, d), lump = 1 + 0.12 * Math.sin(u * 7 + 1) * Math.cos(v * 6);
      const lx = u * R * 1.25, lz = v * R * 0.85;                   // local: x along the trunk, z away from it
      const wx = lx * ca + lz * sa, wz = -lx * sa + lz * ca;
      const h = d >= 1 ? -0.04 : H * Math.pow(1 - k * k, 0.8) * lump;
      p.setXYZ(i, wx, heightAt(spot.x + wx, spot.z + wz) - y + h + 0.01, wz);
      uv.setXY(i, (u + 1) / 2, (v + 1) / 2);
    }
    g2.computeVertexNormals();
    geo.copy(g2);
  }
  const mat = new THREE.MeshStandardNodeMaterial({ map: drawnLeaves(), alphaTest: 0.35, roughness: 0.95, side: THREE.DoubleSide });
  mat.emissive = new THREE.Color(0xffb347); mat.emissiveIntensity = 0;
  const pile = new THREE.Mesh(geo, mat);
  pile.receiveShadow = true; pile.castShadow = true;
  group.add(pile);
  new THREE.TextureLoader().load(assetUrl('textures/decaying_leaves.png'), (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    mat.map = tex; mat.needsUpdate = true;
  }, undefined, () => {});

  // loose leaves: a few lift off now and then when Oscar is close (something stirs underneath),
  // and a whole flurry flies up when he noses in
  const leafMat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
  const N = 30;
  const flyers = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.065), leafMat, N);
  flyers.frustumCulled = false; group.add(flyers);
  const bits = Array.from({ length: N }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), life: 0 }));
  const tint = new THREE.Color();
  bits.forEach((b, i) => flyers.setColorAt(i, tint.setHSL(0.06 + Math.random() * 0.06, 0.6, 0.22 + Math.random() * 0.15)));
  const launch = (b, up, out) => {
    const a = Math.random() * Math.PI * 2, d = Math.random() * R * 0.6;
    b.p.set(Math.cos(a) * d, H * 0.8, Math.sin(a) * d);
    b.v.set(Math.cos(a) * out * (0.5 + Math.random()), up * (0.7 + Math.random() * 0.6), Math.sin(a) * out * (0.5 + Math.random()));
    b.w.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    b.life = 5;
  };

  let found = false, t = 0, stir = 1.5;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(0, 0, 0);
  return {
    position: new THREE.Vector3(spot.x, y, spot.z),
    get found() { return found; },
    reveal(instant = false) {
      found = true;
      if (!instant) bits.forEach((b) => launch(b, 2.4, 1));
      else t = 10;
    },
    update(dt, camera) {
      t += dt;
      if (found) mat.emissiveIntensity = 0.12 + 0.06 * Math.sin(t * 2);   // a faint warm glow: found
      else if (camera) {
        // the camera trails a few metres behind Oscar, so this means "Oscar is close"
        const near = Math.hypot(camera.position.x - spot.x, camera.position.z - spot.z) < 7.5;
        if (near && (stir -= dt) <= 0) {
          stir = 1.6 + Math.random() * 1.8;
          for (let k = Math.random() < 0.4 ? 2 : 1; k > 0; k--) { const b = bits.find((q2) => q2.life <= 0); if (b) launch(b, 1.0, 0.25); }
        }
      }
      let any = false;
      bits.forEach((b, i) => {
        if (b.life > 0) {
          any = true;
          b.life -= dt;
          b.v.y -= 2.4 * dt; b.v.multiplyScalar(1 - dt * 1.3);        // they flutter down slowly
          b.p.addScaledVector(b.v, dt);
          if (b.p.y < 0.03) { b.p.y = 0.03; b.v.set(0, 0, 0); b.life = Math.min(b.life, 1.2); }   // settle, then vanish
          else { b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt; }
          flyers.setMatrixAt(i, m4.compose(b.p, q.setFromEuler(b.r), b.life > 0 ? one : none));
        } else flyers.setMatrixAt(i, m4.compose(b.p, q, none));
      });
      flyers.instanceMatrix.needsUpdate = true;
      flyers.visible = any;
    },
  };
}

/** Stand-in picture: a heap of brown and ochre leaves on a transparent canvas. */
function drawnLeaves() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 112;
    g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(Math.random() * 6.3);
    g.fillStyle = `hsl(${20 + Math.random() * 25},${45 + Math.random() * 25}%,${16 + Math.random() * 22}%)`;
    g.beginPath(); g.ellipse(0, 0, 11, 6, 0, 0, Math.PI * 2); g.fill(); g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
