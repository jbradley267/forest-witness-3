// Stand 5's clue: four old standing stones in a ring on Sunset Ridge, each carved with something Oscar
// found on his journey - mushrooms, a heap of leaves, a bamboo stalk, his reflection in the pool. Sniff them in the order
// he found those things and each one glows; a wrong stone and they all go dark. All four lit: the last
// pedestal rises in the middle of the ring.
import * as THREE from 'three/webgpu';
import { heightAt, mulberry32 } from '../world/terrain.js';
import { assetUrl } from '../config.js';

const ORDER = ['mushroom', 'leaves', 'bamboo', 'reflection'];               // the journey: groves 1, 2, 3, 4


/** White line carving of one icon on a transparent canvas. */
function carving(icon) {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.strokeStyle = g.fillStyle = '#fff'; g.lineWidth = 12; g.lineCap = g.lineJoin = 'round';
  g.translate(S / 2, S / 2);
  if (icon === 'mushroom') {
    g.beginPath(); g.moveTo(-78, 6); g.quadraticCurveTo(-70, -78, 0, -82); g.quadraticCurveTo(70, -78, 78, 6); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(-22, 6); g.lineTo(-26, 80); g.lineTo(26, 80); g.lineTo(22, 6); g.stroke();
    for (const [x, y] of [[-34, -40], [10, -56], [40, -26]]) { g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fill(); }
  } else if (icon === 'leaves') {
    // three overlapping leaves with their veins
    for (const [x, y, a] of [[-38, 20, -0.7], [36, 24, 0.7], [0, -26, 0]]) {
      g.save(); g.translate(x, y); g.rotate(a);
      g.beginPath(); g.moveTo(0, 62); g.quadraticCurveTo(-52, 10, 0, -62); g.quadraticCurveTo(52, 10, 0, 62); g.stroke();
      g.beginPath(); g.moveTo(0, 74); g.lineTo(0, -48); g.stroke();
      g.restore();
    }
  } else if (icon === 'bamboo') {
    for (const [x, h] of [[-34, 170], [26, 200]]) {
      g.beginPath(); g.moveTo(x, 100); g.lineTo(x, 100 - h); g.stroke();
      for (let y = 100 - 40; y > 100 - h; y -= 42) { g.beginPath(); g.moveTo(x - 16, y); g.lineTo(x + 16, y); g.stroke(); }
    }
    g.beginPath(); g.moveTo(26, -40); g.quadraticCurveTo(60, -60, 86, -44); g.moveTo(-34, -10); g.quadraticCurveTo(-70, -30, -92, -12); g.stroke();
  } else {
    // Oscar's reflection: his head above the waterline, and the same head upside down below it,
    // broken by ripples
    const head = (sy) => {
      g.save(); g.scale(1, sy);
      g.beginPath(); g.arc(0, -50, 34, 0, Math.PI * 2); g.stroke();                                  // head
      for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 36, -30, 12, 34, sx * 0.12, 0, Math.PI * 2); g.fill(); }   // long floppy ears
      g.beginPath(); g.arc(-12, -56, 5, 0, Math.PI * 2); g.arc(12, -56, 5, 0, Math.PI * 2); g.fill();   // eyes
      g.beginPath(); g.ellipse(0, -38, 8, 6, 0, 0, Math.PI * 2); g.fill();                            // nose
      g.restore();
    };
    head(1);
    g.beginPath(); g.moveTo(-96, 0); g.lineTo(96, 0); g.stroke();                                       // the waterline
    g.save(); g.globalAlpha = 0.55; head(-1); g.restore();                                            // reflection
    g.lineWidth = 7;
    for (const [x0, y] of [[-98, 22], [56, 40], [-90, 70]]) {          // a few ripples beside it, clear of the reflection
      g.beginPath(); g.moveTo(x0, y);
      for (let x = x0; x < x0 + 42; x += 28) g.quadraticCurveTo(x + 7, y - 7, x + 14, y), g.quadraticCurveTo(x + 21, y + 7, x + 28, y);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A tall, weathered standing stone (lumpy, a little tapered). */
function stoneGeometry(rand) {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = 1 + 0.07 * Math.sin(v.x * 5 + rand() * 0.2) * Math.cos(v.y * 4) + 0.04 * Math.sin(v.z * 9);
    const taper = 1 - 0.18 * Math.max(0, v.y);
    const y = v.y > 0.55 ? 0.55 + (v.y - 0.55) * 0.45 : v.y;          // a blunt, weathered top
    const flat = Math.sign(v.z) * Math.pow(Math.abs(v.z), 0.6);        // broad flat faces, like a slab
    p.setXYZ(i, v.x * 0.72 * n * taper, y * 1.45 + 1.05, flat * 0.26 * n);
  }
  geo.computeVertexNormals();
  // pale weathered granite, speckled, with patches of yellow-green lichen (no texture file needed)
  const col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const speck = 0.88 + 0.12 * Math.sin(v.x * 37 + v.y * 23) * Math.sin(v.z * 41 - v.y * 17);
    const lichen = Math.max(0, Math.sin(v.x * 4.1 + 1.3) * Math.sin(v.y * 3.3 - 0.4) * Math.sin(v.z * 5 + 2) * 3 - 0.6);
    c.setRGB(0.47 * speck, 0.46 * speck, 0.43 * speck).lerp(new THREE.Color(0.5, 0.52, 0.27), Math.min(1, lichen));
    if (v.y < 0.5) c.multiplyScalar(0.8 + v.y * 0.4);                // darker, damp near the ground
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // uv for monolith.png: projected straight onto the broad faces
  const uvs = [];
  for (let i = 0; i < p.count; i++) uvs.push(p.getX(i) / 1.5 + 0.5, (p.getY(i) + 0.1) / 2.6);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

export function createStonesClue(scene, { x, z, r }, tex = null, seed = 5) {
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'journey-stones';
  scene.add(group);
  const center = new THREE.Vector3(x, heightAt(x, z), z);
  // around the ring, but not in journey order - that is the puzzle
  const layout = [['leaves', 0.85], ['reflection', 2.35], ['mushroom', 3.9], ['bamboo', 5.45]];   // open to the south, where the pedestal faces
  const stones = layout.map(([icon, a]) => {
    const sx = x + Math.sin(a) * r, sz = z + Math.cos(a) * r, sy = heightAt(sx, sz);
    const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.92 });
    const mesh = new THREE.Mesh(stoneGeometry(rand), mat);
    mesh.position.set(sx, sy - 0.15, sz);
    mesh.rotation.y = Math.atan2(x - sx, z - sz);                     // face the middle of the ring
    mesh.castShadow = mesh.receiveShadow = true;
    // the carving on the inner face: dim grey grooves that light up gold
    const decalMat = new THREE.MeshStandardNodeMaterial({ map: carving(icon), transparent: true, depthWrite: false, color: 0x3a3833, roughness: 1, emissive: 0xffc25a, emissiveIntensity: 0 });
    decalMat.polygonOffset = true; decalMat.polygonOffsetFactor = -2;
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), decalMat);
    decal.position.set(0, 1.35, 0.3);
    mesh.add(decal);
    group.add(mesh);
    const front = new THREE.Vector3(sx + (x - sx) / r * 1.3, 0, sz + (z - sz) / r * 1.3);   // where Oscar stands to sniff it
    return { icon, mesh, decalMat, pos: new THREE.Vector3(sx, sy, sz), front, lit: false, glow: 0 };
  });
  // your monolith.png (public/assets/textures): Pacific Northwest stone for the faces. If the picture is
  // a stone cut out on a transparent background, only its solid middle is used. Without it, the drawn
  // granite stays.
  const stoneImg = new Image();
  stoneImg.onload = () => {
    const W = stoneImg.width, H = stoneImg.height, c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(stoneImg, 0, 0);
    const px = g.getImageData(0, 0, W, H).data;
    let x0 = W, x1 = 0, y0 = H, y1 = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (px[(y * W + x) * 4 + 3] > 200) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 <= x0) return;
    // the middle of the solid part (well clear of any transparent edge)
    const cw = (x1 - x0) * 0.62, ch = (y1 - y0) * 0.7, cx = (x0 + x1) / 2 - cw / 2, cy = (y0 + y1) / 2 - ch / 2;
    const out = document.createElement('canvas'); out.width = 512; out.height = Math.round(512 * ch / cw);
    out.getContext('2d').drawImage(c, cx, cy, cw, ch, 0, 0, out.width, out.height);
    const t = new THREE.CanvasTexture(out);
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
    for (const s of stones) { s.mesh.material.vertexColors = false; s.mesh.material.map = t; s.mesh.material.color.set(0xffffff); s.mesh.material.needsUpdate = true; }
  };
  stoneImg.src = assetUrl('textures/monolith.png');

  let next = 0, found = false, flash = 0;
  const light = (s, on) => { s.lit = on; };

  return {
    position: center,
    stones,
    order: ORDER,
    meshes: stones.map((s) => s.mesh),
    colliders: stones.map((s) => ({ x: s.pos.x, z: s.pos.z, r: 0.75 })),
    get found() { return found; },
    get litCount() { return next; },
    /** the stone Oscar is beside (within reach), or null */
    stoneNear(pos, reach = 2.3) {
      let best = null, bd = reach;
      for (const s of stones) { const d = Math.hypot(pos.x - s.pos.x, pos.z - s.pos.z); if (d < bd) { bd = d; best = s; } }
      return best;
    },
    /** Oscar sniffs a stone: 'right' (it glows), 'done' (all four), 'lit' (already glowing) or 'wrong' (all go dark). */
    touch(s) {
      if (found || s.lit) return found ? 'done' : 'lit';
      if (s.icon === ORDER[next]) { light(s, true); next++; return next === ORDER.length ? 'done' : 'right'; }
      for (const q of stones) light(q, false);
      next = 0; flash = 1;
      return 'wrong';
    },
    reveal(instant = false) { found = true; next = ORDER.length; for (const s of stones) { light(s, true); if (instant) s.glow = 1; } },
    update(dt) {
      const t = performance.now() / 1000;
      flash = Math.max(0, flash - dt * 1.5);
      for (const s of stones) {
        s.glow += ((s.lit ? 1 : 0) - s.glow) * Math.min(1, dt * 3);
        const pulse = found ? 0.85 + 0.15 * Math.sin(t * 2 + s.pos.x) : 1;
        s.decalMat.emissiveIntensity = s.glow * 2.2 * pulse + flash * 0.6 * Math.sin(flash * 20) ** 2;
        s.decalMat.color.setRGB(0.23 + s.glow * 0.5, 0.22 + s.glow * 0.4, 0.2 + s.glow * 0.2);
      }
    },
  };
}
