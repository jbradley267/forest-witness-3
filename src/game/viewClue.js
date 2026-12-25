import * as THREE from 'three/webgpu';
import { uniform, vec3, float, mix } from 'three/tsl';
import { heightAt, mulberry32 } from '../world/terrain.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { assetUrl } from '../config.js';

/**
 * Clue 3: a picture that only appears from one spot (a nod to The Witness's environmental puzzles).
 * Bamboo shoots of different heights stand scattered at different distances, each tipped with a pale,
 * rounded new bud. From almost everywhere they are just a stand of bamboo - but from one spot, looking
 * one way, the buds line up into a paw print. An old tree stump marks where Oscar should sit.
 *
 * spot:   where Oscar sits;  facing: the way to look (radians, like Oscar's heading)
 * The eye the picture is built for is the follow camera's usual place: ~2.9 m behind Oscar on the stump, ~1.9 m up.
 */
/** A bamboo culm of height h (from the ground), with joints and a few leaves near the top. */
function bambooGeometry(h, scale, rand) {
  const parts = [], r = 0.045 * scale;
  const green = new THREE.Color().setHSL(0.2 + rand() * 0.04, 0.45, 0.32 + rand() * 0.08), joint = green.clone().multiplyScalar(0.6);
  const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (g.attributes.uv) g.deleteAttribute('uv'); return g; };   // same attributes on every part, so they merge
  parts.push(paint(new THREE.CylinderGeometry(r * 0.85, r, h + 0.3, 8).translate(0, (h + 0.3) / 2 - 0.3, 0), green));
  for (let y = 0.35 * scale; y < h - 0.1; y += (0.42 + rand() * 0.1) * scale) {
    parts.push(paint(new THREE.TorusGeometry(r * 0.95, r * 0.22, 4, 10).rotateX(Math.PI / 2).translate(0, y, 0), joint));
  }
  for (let k = 0; k < 3; k++) {                                   // narrow leaves on little twigs
    const y = h - (0.25 + k * 0.3) * scale, a = rand() * Math.PI * 2, L = (0.35 + rand() * 0.15) * scale;
    const leaf = new THREE.BufferGeometry();
    leaf.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, L * 0.5, 0.04 * scale, 0.06 * scale, L, -0.06 * scale, 0, L * 0.5, 0.04 * scale, -0.06 * scale], 3));
    leaf.setIndex([0, 1, 2, 0, 2, 3]);
    leaf.computeVertexNormals();
    parts.push(paint(leaf.rotateY(a).translate(Math.cos(a) * r, y, -Math.sin(a) * r), green.clone().offsetHSL(0.02, 0.05, 0.08)));
  }
  return mergeGeometries(parts);
}

/** A lobed, root-flared stump (top 0.45 m above the ground, sunk 0.35 m below), with a cut top. */
function buildStump(rand, tex) {
  const N = 56, rows = 6, top = 0.45, bottom = -0.35;
  const R = (a) => 0.6 * (1 + 0.1 * Math.sin(3 * a + 0.4) + 0.05 * Math.sin(5 * a + 1.3));   // clover-like outline
  const pos = [], uvs = [], idx = [];
  for (let j = 0; j <= rows; j++) {                                 // the side wall, flaring out at the foot
    const t = j / rows, y = bottom + (top - bottom) * t, flare = 1 + 0.35 * Math.pow(1 - t, 2);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, r = R(a) * flare;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
      uvs.push((i / N) * 2, 0.04 + t * 0.92);                       // the bark strip goes round twice (mirrored: no seam)
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const sideCount = idx.length, c0 = pos.length / 3;
  pos.push(0, top, 0); uvs.push(0.5, 0.5);                          // the cut top: a fan
  for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, r = R(a); pos.push(Math.cos(a) * r, top, Math.sin(a) * r); uvs.push(0.5 + Math.cos(a) * 0.47, 0.5 - Math.sin(a) * 0.47); }
  for (let i = 0; i < N; i++) idx.push(c0, c0 + 2 + i, c0 + 1 + i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.addGroup(0, sideCount, 0); geo.addGroup(sideCount, idx.length - sideCount, 1);
  geo.computeVertexNormals();

  const sideMat = new THREE.MeshStandardNodeMaterial({ color: 0x5a4636, roughness: 0.95 });
  if (tex?.bark) { sideMat.map = tex.bark.diff; sideMat.normalMap = tex.bark.nor; sideMat.color.set(0xa89884); }
  const topMat = new THREE.MeshStandardNodeMaterial({ map: ringsTexture(rand), roughness: 0.85 });
  const mesh = new THREE.Mesh(geo, [sideMat, topMat]);
  mesh.castShadow = mesh.receiveShadow = true;

  // your photo: crop its cut face for the top and its bark band for the sides
  const img = new Image();
  img.onload = () => {
    const W = img.width, H = img.height;
    const crop = (x0, y0, x1, y1, w, h) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.fillStyle = '#4a3a2c'; g.fillRect(0, 0, w, h);             // fills any see-through bits
      g.drawImage(img, x0 * W, y0 * H, (x1 - x0) * W, (y1 - y0) * H, 0, 0, w, h);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return t;
    };
    topMat.map = crop(0.07, 0.08, 0.83, 0.64, 512, 512); topMat.needsUpdate = true;
    const bark = crop(0.08, 0.67, 0.9, 0.92, 1024, 256);
    bark.wrapS = THREE.MirroredRepeatWrapping;
    sideMat.map = bark; sideMat.normalMap = null; sideMat.color.set(0xffffff); sideMat.needsUpdate = true;
  };
  img.src = assetUrl('textures/stump_top.png');
  return mesh;
}

/** Growth rings for the stump top, drawn on a canvas. */
function ringsTexture(rand) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#b8945f'; g.fillRect(0, 0, 256, 256);
  for (let r = 6; r < 128; r += 3 + rand() * 4) {
    g.strokeStyle = `rgba(${90 + rand() * 30},${60 + rand() * 20},${30 + rand() * 15},${0.35 + rand() * 0.35})`;
    g.lineWidth = 1 + rand() * 1.5;
    g.beginPath();
    for (let i = 0; i <= 64; i++) { const a = (i / 64) * Math.PI * 2, w = r * (1 + 0.04 * Math.sin(a * 3 + r * 0.1)); g[i ? 'lineTo' : 'moveTo'](128 + Math.cos(a) * w, 128 + Math.sin(a) * w); }
    g.stroke();
  }
  g.strokeStyle = 'rgba(70,45,25,0.6)'; g.lineWidth = 2;               // a couple of drying cracks
  for (let k = 0; k < 3; k++) { const a = rand() * Math.PI * 2; g.beginPath(); g.moveTo(128 + Math.cos(a) * 20, 128 + Math.sin(a) * 20); g.lineTo(128 + Math.cos(a) * 118, 128 + Math.sin(a) * 118); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createViewClue(scene, spot, facing, seed = 13, tex = null) {
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'clue-view';
  scene.add(group);

  const fwd = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
  const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const sy = heightAt(spot.x, spot.z);
  const eye = new THREE.Vector3(spot.x, sy + 1.45 + 0.45, spot.z).addScaledVector(fwd, -2.9);

  // the paw print as it should look, on a picture plane 8 m ahead of the eye (x right, y up, metres)
  const S = 1.5, pic = [];
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; pic.push([Math.cos(a) * 0.58 * S, (-0.3 + Math.sin(a) * 0.42) * S]); }   // pad (a ring)
  for (const [x, y] of [[-0.82, 0.5], [-0.3, 0.84], [0.3, 0.84], [0.82, 0.5]]) {                                                    // four toes, 3 caps each
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.5; pic.push([(x + Math.cos(a) * 0.13) * S, (y + Math.sin(a) * 0.13) * S]); }
  }
  const centre = eye.clone().addScaledVector(fwd, 8).add(new THREE.Vector3(0, -0.2, 0));   // middle of the picture: where the follow camera looks, just above Oscar

  // bamboo: green-gold segmented culms with darker joints and a few narrow leaves (colours per vertex)
  const snagMat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  const glow = uniform(0);
  const capMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  capMat.colorNode = vec3(1.0, 0.92, 0.6);                         // warm firefly light
  capMat.emissiveNode = mix(vec3(0, 0, 0), vec3(1.0, 0.8, 0.45), glow);
  const capGeo = new THREE.SphereGeometry(0.1, 12, 8);              // a firefly glow at each stalk's top

  const stalks = [], caps = [];
  pic.forEach(([px, py]) => {
    // the ray from the eye through this point of the picture; put a fungus somewhere along it
    const target = centre.clone().addScaledVector(right, px).add(new THREE.Vector3(0, py, 0));
    const dir = target.clone().sub(eye).normalize();
    for (let tries = 0; tries < 20; tries++) {
      const t = 5 + rand() * 8;                                         // 5 to 13 m from the eye
      const p = eye.clone().addScaledVector(dir, t);
      const ground = heightAt(p.x, p.z), h = p.y - ground;
      if (h < 0.3 || h > 4.6) continue;                                 // needs a snag of sensible height
      const scale = t / 8;                                              // further = bigger, so all look alike
      const snag = new THREE.Mesh(bambooGeometry(h, scale, rand), snagMat);
      snag.position.set(p.x, ground, p.z);
      snag.rotation.y = rand() * Math.PI * 2;
      snag.castShadow = true;
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.visible = false;                                        // never shown: just the bamboo
      caps.push(cap);
      cap.scale.setScalar(scale);
      cap.position.set(p.x, p.y, p.z);
      cap.rotation.y = rand() * Math.PI;
      snag.userData.h = h; snag.userData.scale = scale;
      stalks.push(snag);
      group.add(snag, cap);
      break;
    }
  });

  // the stump: an old sawn-off tree just where Oscar should sit, sunk into the ground. If your photo
  // public/assets/textures/stump_top.png is there, its cut face becomes the top and its bark the sides;
  // otherwise rings are drawn here and the grove's bark is used.
  const stump = buildStump(rand, tex);
  stump.position.set(spot.x, sy, spot.z);
  stump.rotation.y = rand() * Math.PI * 2;
  group.add(stump);

  // your bamboo_stock.png (public/assets/textures): each stalk becomes the picture, standing up and
  // always turned toward you, like a real stalk seen from any side. Without it, the drawn bamboo stays.
  let billboards = false;
  new THREE.TextureLoader().load(assetUrl('textures/bamboo_stock.png'), (img) => {
    img.colorSpace = THREE.SRGBColorSpace; img.anisotropy = 8;
    const aspect = img.image.width / img.image.height;
    const mat = new THREE.MeshStandardNodeMaterial({ map: img, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 });
    for (const st of stalks) {
      const H = st.userData.h + 0.35;                               // from just below the ground up to the bud
      const w = Math.min(Math.max(H * aspect, 0.25 * st.userData.scale), 0.9 * st.userData.scale);   // keep stalks slender
      st.geometry.dispose();
      st.geometry = new THREE.PlaneGeometry(w, H).translate(0, H / 2 - 0.3, 0);
      st.material = mat;
    }
    billboards = true;
  }, undefined, () => {});

  let found = false, t = 0;
  return {
    position: new THREE.Vector3(spot.x, sy, spot.z),
    facing, fwd, eye,
    platform: { x: spot.x, z: spot.z, r: 0.75, y: sy + 0.45 },   // Oscar hops up onto the stump (the whole top)
    stump,                                                        // clicking it sends Oscar up onto it
    /** where the picture's middle sits on the ground (the pedestal rises there) */
    picture: new THREE.Vector3(centre.x, heightAt(centre.x, centre.z), centre.z),
    get found() { return found; },
    reveal(instant = false) { found = true; if (instant) t = 10; },
    /** is the camera looking at it from (nearly) the right place? */
    aligned(camera) {
      const dxz = Math.hypot(camera.position.x - eye.x, camera.position.z - eye.z);
      const look = new THREE.Vector3(); camera.getWorldDirection(look); look.y = 0; look.normalize();
      return dxz < 1.3 && look.dot(fwd) > Math.cos(THREE.MathUtils.degToRad(13));
    },
    update(dt, camera) {
      if (billboards && camera) for (const st of stalks) st.rotation.y = Math.atan2(camera.position.x - st.position.x, camera.position.z - st.position.z);
      if (!found) return;
      t += dt;
      glow.value = Math.min(1, t / 1.2) * (0.75 + 0.25 * Math.sin(t * 2));
    },
  };
}
