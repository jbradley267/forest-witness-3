// Sunset Ridge extras: wildflowers in the meadow, a sunset sky, and the mountain on the skyline.
// Everything is drawn here (canvas textures, simple meshes) - no image files needed.
import * as THREE from 'three/webgpu';
import { texture, attribute, float, frontFacing, select, normalViewGeometry } from 'three/tsl';
import { mulberry32, heightAt, streamDistance, fbm } from './terrain.js';
import { windSway, nearFade } from './wind.js';
import { assetUrl } from '../config.js';

// ---- wildflowers ---------------------------------------------------------------------------------
/** A small canvas of one flower: lupine (purple spike), paintbrush (red tufts) or arnica (yellow daisies). */
function flowerTexture(kind, seed) {
  const W = 128, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), r = mulberry32(seed);
  const stem = (x, top) => { g.strokeStyle = '#4f7a35'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, H); g.quadraticCurveTo(x + (r() - 0.5) * 16, (H + top) / 2, x, top); g.stroke(); };
  // a few leaves at the foot
  g.fillStyle = '#58853c';
  for (let i = 0; i < 5; i++) { g.save(); g.translate(W / 2, H - 8); g.rotate(-1.2 + i * 0.6 + (r() - 0.5) * 0.3); g.beginPath(); g.ellipse(0, -26, 7, 26, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  if (kind === 'lupine') {
    for (const [x, top] of [[64, 30], [40, 80], [90, 70]]) {
      stem(x, top + 10);
      for (let y = top; y < top + 110; y += 9) {                     // little pea-flowers up the spike
        const w = 6 + (y - top) * 0.07;
        g.fillStyle = y < top + 30 ? '#8f86d8' : r() < 0.3 ? '#e8e4f6' : '#6c5fc7';
        g.beginPath(); g.ellipse(x - w * 0.6, y, w * 0.6, 4.5, -0.4, 0, Math.PI * 2); g.ellipse(x + w * 0.6, y, w * 0.6, 4.5, 0.4, 0, Math.PI * 2); g.fill();
      }
    }
  } else if (kind === 'paintbrush') {
    for (const [x, top] of [[60, 60], [82, 95], [38, 110]]) {
      stem(x, top + 20);
      for (let k = 0; k < 16; k++) {                                 // ragged scarlet bracts
        const a = r() * Math.PI * 2, d = r() * 16;
        g.fillStyle = r() < 0.5 ? '#d9362b' : '#f05a32';
        g.beginPath(); g.ellipse(x + Math.cos(a) * d * 0.7, top + 14 + Math.sin(a) * d, 5, 10, a, 0, Math.PI * 2); g.fill();
      }
    }
  } else {
    for (const [x, top] of [[64, 70], [36, 120], [94, 105]]) {
      stem(x, top);
      g.fillStyle = '#f2c230';
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; g.beginPath(); g.ellipse(x + Math.cos(a) * 11, top + Math.sin(a) * 7, 7, 3.5, a, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#c4801a'; g.beginPath(); g.arc(x, top, 5.5, 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Two crossed upright cards, base on the ground. */
function crossedCards(w, h) {
  const a = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
  const b = a.clone().rotateY(Math.PI / 2);
  const geo = new THREE.BufferGeometry();
  const merge = (name) => { const A = a.attributes[name].array, B = b.attributes[name].array; const out = new Float32Array(A.length + B.length); out.set(A); out.set(B, A.length); return new THREE.BufferAttribute(out, a.attributes[name].itemSize); };
  geo.setAttribute('position', merge('position')); geo.setAttribute('normal', merge('normal')); geo.setAttribute('uv', merge('uv'));
  const n = a.attributes.position.count;
  geo.setIndex([...a.index.array, ...Array.from(b.index.array, (i) => i + n)]);
  return geo;
}

/**
 * Your flower pictures (public/assets/textures/flowers/<name>.png, upright clumps on transparent
 * backgrounds) loaded into a texture. A picture saved without transparency gets its plain dark or
 * light background keyed out. Calls back with null if the file isn't there.
 */
function loadFlower(name, done) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
    if (px[3] <= 250) {
      // Firm up soft edges: these pictures carry a faint haze round each plant (shown as a grey ghost
      // card in the game), and the edge pixels are tinted by it. Clear the haze, make the rest solid.
      for (let i = 0; i < px.length; i += 4) {
        const a = px[i + 3];
        px[i + 3] = a < 70 ? 0 : a > 150 ? 255 : Math.round((a - 70) / 80 * 255);
      }
      g.putImageData(d, 0, 0);
    } else {                                                           // corner opaque: no transparency - key out its background
      const br = px[0], bg = px[1], bb = px[2];
      for (let i = 0; i < px.length; i += 4) {
        const diff = Math.abs(px[i] - br) + Math.abs(px[i + 1] - bg) + Math.abs(px[i + 2] - bb);
        px[i + 3] = diff < 40 ? 0 : diff < 80 ? (diff - 40) * 6 : 255;
      }
      g.putImageData(d, 0, 0);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    t.premultiplyAlpha = false;
    done(t, c.width / c.height);
  };
  img.onerror = () => done(null);
  img.src = assetUrl(`textures/flowers/${name}.png`);
}

/**
 * Drifts of six Cascade meadow flowers. Each kind likes its own patches, and they thin out under the
 * trees. The first three have drawn stand-ins until their pictures load; the others appear only once
 * their picture is there.
 */
export function buildFlowers({ count = 1, seed = 87, treeSpots = [], avoid = [] } = {}) {
  const rand = mulberry32(seed), group = new THREE.Group();
  group.name = 'flowers';
  //            file name            drawn stand-in   share  height (m)   brightness (pale flowers a little more)
  const kinds = [['lupine',            'lupine',      0.26, 0.7, 1.15, 1.0],
                 ['indian_paintbrush', 'paintbrush',  0.18, 0.55, 0.85, 1.0],
                 ['arnica',            'arnica',      0.15, 0.45, 0.7, 1.0],
                 ['aster',             null,          0.15, 0.5, 0.8, 1.15],
                 ['phlox',             null,          0.14, 0.4, 0.7, 1.0],
                 ['beargrass',         null,          0.12, 0.95, 1.5, 1.18]];
  const total = Math.round(6000 * count);
  kinds.forEach(([file, drawn, share, hMin, hMax, bright], k) => {
    const tnode = texture(drawn ? flowerTexture(drawn, seed + k) : new THREE.Texture());
    const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, alphaTest: 0.4, roughness: 0.8 });
    mat.normalNode = normalViewGeometry;                             // lit like the meadow, both sides
    mat.colorNode = tnode.rgb.mul(select(frontFacing, float(bright), float(bright * 0.88)));
    mat.opacityNode = tnode.a.mul(nearFade());
    mat.positionNode = windSway(0.6, 1.6);
    mat.alphaToCoverage = true;
    const spots = [];
    for (let tries = 0; spots.length < total * share && tries < total * 12; tries++) {
      const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 58, x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      if (streamDistance(x, z) < 1.2 || avoid.some((q) => Math.hypot(q.x - x, q.z - z) < q.r)) continue;
      const patch = fbm(x * 0.06 + k * 37, z * 0.06 - k * 11);
      if (rand() > (patch - 0.25) * 2.6) continue;
      if (treeSpots.some((t) => Math.hypot(t.x - x, t.z - z) < 2.2)) continue;
      // a little group of two or three clumps together, as wildflowers grow
      const n = 1 + (rand() < 0.75 ? 1 : 0) + (rand() < 0.4 ? 1 : 0);
      for (let j = 0; j < n; j++) {
        const ja = rand() * Math.PI * 2, jr = j ? 0.25 + rand() * 0.35 : 0;
        spots.push([x + Math.cos(ja) * jr, z + Math.sin(ja) * jr]);
      }
    }
    // one upright picture per clump, turned to face the camera (like the bamboo), so there is no
    // second card to show edge-on; drawn stand-ins keep their crossed cards until a picture loads
    const mesh = new THREE.InstancedMesh(crossedCards(0.5, 1), mat, spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
    const inst = new Float32Array(spots.length * 4);                 // x, y, z, height
    spots.forEach(([x, z], i) => {
      const h = hMin + rand() * (hMax - hMin), y = heightAt(x, z) - 0.03;
      inst.set([x, y, z, h], i * 4);
      e.set(0, rand() * Math.PI, 0); q.setFromEuler(e);
      m.compose(p.set(x, y, z), q, sc.set(h, h, h));
      mesh.setMatrixAt(i, m);
    });
    mesh.userData.inst = inst;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = !!drawn;
    group.add(mesh);
    loadFlower(file, (tex, aspect) => {
      if (!tex) return;                                              // keep the stand-in (or stay hidden)
      tnode.value = tex;
      mesh.geometry.dispose();
      // as wide as the picture, and sunk so its bottom tenth (where the picture is cut off flat, with
      // dark soil) is under the ground - seen from above, that straight dark edge looked like a box
      mesh.geometry = new THREE.PlaneGeometry(Math.min(1.2, aspect), 1).translate(0, 0.5 - 0.11, 0);
      mesh.userData.facing = true;
      mesh.visible = true;
    });
  });
  // turn the picture flowers toward the camera (every other frame, and only when the camera has moved)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let frame = 0, lx = Infinity, lz = Infinity;
  group.userData.update = (camera) => {
    if ((frame++ & 1) || Math.hypot(camera.position.x - lx, camera.position.z - lz) < 0.05) return;
    lx = camera.position.x; lz = camera.position.z;
    for (const mesh of group.children) {
      if (!mesh.userData.facing || !mesh.visible) continue;
      const a = mesh.userData.inst;
      for (let i = 0; i < mesh.count; i++) {
        const x = a[i * 4], y = a[i * 4 + 1], z = a[i * 4 + 2], h = a[i * 4 + 3];
        q.setFromAxisAngle(up, Math.atan2(lx - x, lz - z));
        mesh.setMatrixAt(i, m.compose(p.set(x, y, z), q, sc.set(h, h, h)));
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  return group;
}

// ---- sky -------------------------------------------------------------------------------------------
/** A sunset sky as the background: deep blue overhead, warm peach toward the horizon, a glow in the west. */
export function sunsetSky({ top, mid, horizon }, sunDir) {
  const W = 1024, H = 512, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, top); grad.addColorStop(0.32, top); grad.addColorStop(0.44, mid); grad.addColorStop(0.5, horizon); grad.addColorStop(0.56, '#b79c84'); grad.addColorStop(1, '#6f6a5c');
  g.fillStyle = grad; g.fillRect(0, 0, W, H);
  // the glow round the low sun (equirectangular: u from the sun's compass direction)
  const az = Math.atan2(sunDir.x, -sunDir.z);                       // 0 = north (-z)
  const u = ((Math.PI - az) / (Math.PI * 2)) * W;
  for (const du of [-W, 0, W]) {
    const r = g.createRadialGradient(u + du, H * 0.47, 4, u + du, H * 0.47, H * 0.42);
    r.addColorStop(0, 'rgba(255,236,190,0.95)'); r.addColorStop(0.15, 'rgba(255,196,120,0.6)'); r.addColorStop(1, 'rgba(255,170,110,0)');
    g.fillStyle = r; g.fillRect(0, 0, W, H);
  }
  // a few long thin clouds lit pink from below
  const rr = mulberry32(5);
  for (let i = 0; i < 14; i++) {
    const x = rr() * W, y = H * (0.37 + rr() * 0.09), w = 50 + rr() * 110;           // low, thin streaks near the horizon
    g.fillStyle = `rgba(${235 + rr() * 20},${160 + rr() * 40},${150 + rr() * 30},${0.25 + rr() * 0.3})`;
    g.beginPath(); g.ellipse(x, y, w, 2 + rr() * 3, 0, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---- mountains -------------------------------------------------------------------------------------
/**
 * The skyline: one big snowy volcano to the north-east and a ring of lower blue ridges. It follows the
 * camera (like the sky), so it always looks far away and never needs a long draw distance.
 */
export function buildMountains(fogColor, sunDir) {
  const group = new THREE.Group();
  group.name = 'mountains';
  const R = 150;                                                     // just inside Lite's 160 m view distance
  const fog = new THREE.Color(fogColor);
  const sun = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize();
  // lower ridges: a jagged band all the way round, hazy blue
  {
    const N = 220, pos = [], col = [], idx = [], rnd = mulberry32(17);
    const near = new THREE.Color('#61708a').lerp(fog, 0.35), far = new THREE.Color('#8d93a6').lerp(fog, 0.45);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const h = 9 + 8 * fbm(Math.cos(a) * 3 + 10, Math.sin(a) * 3) + rnd() * 1.2;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      pos.push(x, -6, z, x, h, z);
      const lit = Math.max(0, Math.cos(a) * sun.x + Math.sin(a) * sun.z);       // the side toward the sun is warmer
      const cTop = near.clone().lerp(new THREE.Color('#d39a7a'), lit * 0.35);
      col.push(...far.toArray(), ...cTop.toArray());
      if (i < N) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    group.add(new THREE.Mesh(geo, new THREE.MeshBasicNodeMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide })));
  }
  // the volcano: a broad cone with ravines, snow above the tree line, pink alpenglow on the sunny side
  {
    const rings = 26, segs = 96, pos = [], col = [], idx = [], rnd = mulberry32(23);
    const az = -Math.PI * 0.3, dist = R - 4;                         // north-east, just in front of the ridges
    const cx = Math.cos(az) * dist, cz = Math.sin(az) * dist, H = 88, base = 78;
    const ux = Math.cos(az), uz = Math.sin(az);                       // away from the viewer, and across
    const rock = new THREE.Color('#465068').lerp(fog, 0.18), forest = new THREE.Color('#34433f').lerp(fog, 0.3), snow = new THREE.Color('#e9edf5'), glow = new THREE.Color('#ffc9b4');
    for (let j = 0; j <= rings; j++) {
      const t = j / rings;                                           // 0 = foot, 1 = summit
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const ravine = 1 + 0.08 * Math.sin(a * 9 + rnd() * 0.3) * (1 - t) + 0.05 * fbm(a * 4, t * 6);
        const r = base * Math.pow(1 - t, 1.35) * ravine + 2.5;
        // flattened toward the viewer (we only ever see its face), so no slope comes in front of the forest
        const across = Math.cos(a) * r, depth = Math.sin(a) * r * 0.25;
        const x = cx - uz * across + ux * depth, z = cz + ux * across + uz * depth;
        const y = -6 + H * (1 - Math.pow(1 - t, 1.1));
        pos.push(x, y, z);
        // snow streaks down the ravines; bare rock between them lower down
        const streak = 0.5 + 0.5 * Math.sin(a * 9 + 0.6);
        const snowLine = 0.5 + 0.14 * (1 - streak) + 0.05 * fbm(a * 5, 3);
        const lit = Math.max(0, Math.cos(a) * sun.x + Math.sin(a) * sun.z);
        const shade = 0.62 + 0.5 * lit + 0.1 * Math.sin(a * 9);            // the sunlit flank bright, the far side in shadow
        let c = t > snowLine ? snow.clone().lerp(glow, 0.12 + lit * 0.35) : (t < 0.22 ? forest.clone() : rock.clone()).lerp(snow, Math.max(0, (t - snowLine + 0.06) / 0.06) * 0.7);
        c.multiplyScalar(shade);
        c = c.lerp(fog, 0.28 * (1 - t));
        col.push(c.r, c.g, c.b);
        if (j < rings && i < segs) { const k = j * (segs + 1) + i; idx.push(k, k + 1, k + segs + 1, k + 1, k + segs + 2, k + segs + 1); }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const peak = new THREE.Mesh(geo, new THREE.MeshBasicNodeMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    group.add(peak);
  }
  group.renderOrder = -1;
  return { group, update(camera) { group.position.set(camera.position.x, camera.position.y * 0.5, camera.position.z); } };
}
