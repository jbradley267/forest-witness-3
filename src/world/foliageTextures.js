import * as THREE from 'three/webgpu';
import { mulberry32 } from './terrain.js';

// Vegetation textures painted on canvases at startup: no image files, crisp at any size.
// Swap any of these for Blender bakes or scans later - the meshes only need an alpha texture.

function finish(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}
const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

/** Douglas-fir style spray: a twig with side twigs, dense flat needles. Twig runs left -> right. */
export function firSprayTexture(seed = 3) {
  const rand = mulberry32(seed);
  const W = 512, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.lineCap = 'round';
  const needle = (x, y, ang, len, shade) => {
    const t = shade;
    g.strokeStyle = rgb(28 + 40 * t + rand() * 10, 52 + 55 * t + rand() * 14, 26 + 26 * t, 0.95);
    g.lineWidth = 3.2 + rand() * 1.6;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
  };
  const twig = (x0, y0, ang, len, width, depth) => {
    const steps = Math.max(6, len / 7);
    let x = x0, y = y0, a = ang;
    g.strokeStyle = rgb(70, 52, 34); g.lineWidth = width;
    const path = [[x, y]];
    for (let i = 0; i < steps; i++) {
      a += (rand() - 0.5) * 0.05;
      x += Math.cos(a) * len / steps; y += Math.sin(a) * len / steps;
      path.push([x, y]);
    }
    g.beginPath(); path.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))); g.stroke();
    path.forEach(([px, py], i) => {
      const f = i / path.length;
      const nl = (15 + rand() * 9) * (1 - f * 0.4) * (depth ? 0.85 : 1);
      const shade = 0.25 + f * 0.6 + rand() * 0.15; // younger, lighter growth toward the tips
      for (const side of [-1, 1]) for (let k = 0; k < 2; k++) needle(px, py, a + side * (0.8 + rand() * 0.6) - 0.2, nl * (0.8 + k * 0.25), shade);
      if (!depth && i > 2 && i < path.length - 3 && rand() < 0.5) {
        twig(px, py, a + (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.4), len * (0.3 + rand() * 0.22) * (1 - f * 0.5), width * 0.55, 1);
      }
    });
  };
  twig(8, H / 2, -0.02, W - 30, 4, 0);
  return finish(c);
}

/** Sword-fern frond: central stem with alternating, slightly toothed leaflets. Base at bottom. */
/**
 * Western red cedar spray: flat, lacy, fan-like fronds of tiny overlapping scales, branching again
 * and again - yellow-green and much softer-edged than the fir's needles. Same layout as the fir
 * spray (stem along the length, 512 x 256) so the same crown cards can carry it.
 */
export function cedarSprayTexture(seed = 3) {
  const rand = mulberry32(seed);
  const W = 512, H = 256, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.lineCap = 'round';
  const scales = (x0, y0, ang, len, width, shade) => {
    // a frond: a chain of small overlapping scale-leaves, tapering to the tip
    const steps = Math.max(5, Math.floor(len / 5));
    for (let i = 0; i < steps; i++) {
      const f = i / steps, x = x0 + Math.cos(ang) * len * f, y = y0 + Math.sin(ang) * len * f;
      const w = width * (1 - f * 0.65);
      const t = shade + f * 0.3 + rand() * 0.1;
      g.fillStyle = rgb(62 + 70 * t, 86 + 70 * t, 26 + 30 * t, 0.97);
      g.beginPath(); g.ellipse(x, y, w * 1.25, w, ang, 0, Math.PI * 2); g.fill();
    }
  };
  const branch = (x0, y0, ang, len, width, depth) => {
    const steps = 9;
    let x = x0, y = y0, a = ang;
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      a += (rand() - 0.5) * 0.08;
      const nx = x + Math.cos(a) * len / steps, ny = y + Math.sin(a) * len / steps;
      scales(x, y, a, len / steps + 2, width * (1 - f * 0.5), 0.25 + f * 0.4);
      // side fronds alternate left and right, fanning out flat
      if (i > 0 && i < steps - 1) {
        const side = i % 2 ? 1 : -1, sl = len * (0.42 - f * 0.25) * (depth ? 0.7 : 1);
        if (depth < 2) branch(x, y, a + side * (0.75 + rand() * 0.25), sl, width * 0.75, depth + 1);
        else scales(x, y, a + side * 0.8, sl, width * 0.7, 0.35 + f * 0.4);
      }
      x = nx; y = ny;
    }
  };
  for (let k = 0; k < 2; k++) branch(10, H / 2 + (k ? 18 : -18) * rand(), (rand() - 0.5) * 0.12, W * 0.95, 7, 0);
  return finish(c);
}

/**
 * Bigleaf maple foliage in autumn: a loose clump of broad five-lobed leaves in gold, amber, russet and
 * a few late greens, with gaps between them (square, 256 x 256).
 */
export function mapleLeafTexture(seed = 3) {
  const rand = mulberry32(seed);
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const palette = [[214, 158, 46], [226, 180, 64], [196, 120, 40], [168, 82, 34], [150, 150, 52], [118, 128, 46]];
  const leaf = (x, y, r, ang, col) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = rgb(...col.map((v) => v * (0.85 + rand() * 0.25)), 1);
    g.beginPath();
    for (let i = 0; i <= 40; i++) {                       // five rounded lobes
      const t = (i / 40) * Math.PI * 2, lobe = 0.62 + 0.38 * Math.pow(Math.abs(Math.cos(t * 2.5)), 0.6);
      const rr = r * lobe * (t > Math.PI * 0.8 && t < Math.PI * 1.2 ? 0.75 : 1);
      g[i ? 'lineTo' : 'moveTo'](Math.cos(t - Math.PI / 2) * rr, Math.sin(t - Math.PI / 2) * rr);
    }
    g.fill();
    g.strokeStyle = 'rgba(90,60,20,0.5)'; g.lineWidth = 1.2;      // veins
    for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.62; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); g.stroke(); }
    g.restore();
  };
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * S * 0.36;
    leaf(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 16 + rand() * 14, rand() * Math.PI * 2, palette[(rand() * palette.length) | 0]);
  }
  return finish(c);
}

export function fernFrondTexture(seed = 5) {
  const rand = mulberry32(seed);
  const W = 160, H = 512, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const cx = W / 2;
  g.strokeStyle = rgb(70, 92, 40); g.lineWidth = 3;
  g.beginPath(); g.moveTo(cx, H - 4); g.lineTo(cx, 6); g.stroke();
  const n = 30;
  for (let i = 0; i < n; i++) {
    const f = i / n, y = H - 18 - f * (H - 30);
    const len = (W * 0.46) * Math.sin(Math.PI * Math.min(1, 0.15 + f * 0.95)) * (1 - f * 0.35);
    const wid = 11 + 5 * (1 - f);
    for (const side of [-1, 1]) {
      const yy = y + (side > 0 ? 6 : 0);
      const shade = 0.35 + rand() * 0.25 + f * 0.25;
      const grad = g.createLinearGradient(cx, yy, cx + side * len, yy);
      grad.addColorStop(0, rgb(40 + 30 * shade, 82 + 55 * shade, 30 + 18 * shade));
      grad.addColorStop(1, rgb(62 + 40 * shade, 112 + 52 * shade, 40 + 20 * shade));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(cx, yy);
      const tipX = cx + side * len, tipY = yy - len * 0.32;
      g.quadraticCurveTo(cx + side * len * 0.5, yy - wid * 1.2, tipX, tipY);
      // toothed lower edge back to the stem
      for (let k = 1; k <= 6; k++) {
        const t = k / 6;
        g.lineTo(tipX - side * len * t + side * (k % 2) * 1.5, tipY + (yy + wid * 0.6 - tipY) * t + (k % 2 ? 1.5 : 0));
      }
      g.closePath(); g.fill();
    }
  }
  return finish(c);
}

/** Distant fir silhouette for the misty backdrop rings. */
export function firSilhouetteTexture(seed = 9) {
  const rand = mulberry32(seed);
  const W = 256, H = 512, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = rgb(30, 42, 32);
  g.fillRect(W / 2 - 5, H * 0.55, 10, H * 0.45);
  for (let y = 14; y < H * 0.92; y += 9) {
    const f = y / H, half = (W * 0.46) * Math.pow(f, 0.85) * (0.75 + rand() * 0.35);
    g.beginPath();
    g.moveTo(W / 2, y - 6);
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, x = W / 2 - half + 2 * half * t;
      g.lineTo(x, y + 10 + Math.sin(t * Math.PI) * 4 + (rand() - 0.5) * 8 + (k % 2 ? 5 : 0));
    }
    g.closePath(); g.fill();
  }
  return finish(c);
}
