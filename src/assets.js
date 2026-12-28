import * as THREE from 'three/webgpu';
import { G } from './world/groves.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { assetUrl, TEXTURE_SETS, HDRI } from './config.js';

const loader = new THREE.TextureLoader();

function prep(tex, srgb) {
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

/** Plain stand-in texture so the game still runs if a file is missing. */
function fallback(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 400; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`;
    g.fillRect(Math.random() * 64, Math.random() * 64, 2, 2);
  }
  return new THREE.CanvasTexture(c);
}

async function load(path, srgb, fallbackColor) {
  try {
    return prep(await loader.loadAsync(assetUrl(path)), srgb);
  } catch {
    console.warn(`[assets] missing ${path} - using a stand-in.`);
    return prep(fallback(fallbackColor), srgb);
  }
}

/**
 * Make normal + ARM (AO, roughness, metal) maps from a single colour image, so older
 * colour-only textures (ForestWitness2) still pick up the new lighting: brightness is read
 * as height, its slopes become the normal map, crevices get AO and extra roughness.
 */
function deriveMaps(image, strength = 2.2) {
  const W = Math.min(1024, image.width), H = Math.min(1024, image.height);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(image, 0, 0, W, H);
  const src = g.getImageData(0, 0, W, H).data;
  const h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) h[i] = (src[i * 4] * 0.3 + src[i * 4 + 1] * 0.59 + src[i * 4 + 2] * 0.11) / 255;
  const at = (x, y) => h[((y + H) % H) * W + ((x + W) % W)];          // wraps, so the maps tile
  const nor = g.createImageData(W, H), arm = g.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
      let nx = -dx * strength, ny = dy * strength, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (y * W + x) * 4, v = at(x, y);
      nor.data[i] = (nx * 0.5 + 0.5) * 255; nor.data[i + 1] = (ny * 0.5 + 0.5) * 255; nor.data[i + 2] = (nz * 0.5 + 0.5) * 255; nor.data[i + 3] = 255;
      arm.data[i] = (0.55 + 0.45 * Math.min(1, v * 1.6)) * 255;        // AO: dark crevices
      arm.data[i + 1] = (0.97 - 0.25 * v) * 255;                        // roughness
      arm.data[i + 2] = 0; arm.data[i + 3] = 255;
    }
  }
  const toTex = (img) => { const cc = document.createElement('canvas'); cc.width = W; cc.height = H; cc.getContext('2d').putImageData(img, 0, 0); return prep(new THREE.CanvasTexture(cc), false); };
  return { nor: toTex(nor), arm: toTex(arm) };
}

/** Load url, or if it is missing, the fallback url (e.g. a 1k file falling back to the 2k one). */
async function loadEither(url, alt, srgb, color) {
  try { return prep(await loader.loadAsync(assetUrl(url)), srgb); } catch { return load(alt, srgb, color); }
}

async function loadLayer(entry, color, texRes) {
  if (!entry) return null;
  if (entry.dir) {
    // 1k copies live in <set>/1k/ - a quarter of the graphics memory, for integrated graphics.
    const pick = (f) => (texRes === '1k' ? [`${entry.dir}/1k/${f}`, `${entry.dir}/${f}`] : [`${entry.dir}/${f}`, `${entry.dir}/1k/${f}`]);
    const [diff, nor, arm] = await Promise.all([
      loadEither(...pick('diff.jpg'), true, color),
      loadEither(...pick('nor.jpg'), false, '#8080ff'),
      loadEither(...pick('arm.jpg'), false, '#ffd000'),
    ]);
    return { diff, nor, arm, scale: entry.scale ?? 1 };
  }
  // a .png picture loads its small .webp copy first, if there is one
  const diff = entry.file.endsWith('.png') ? await loadEither(entry.file.replace(/\.png$/, '.webp'), entry.file, true, color) : await load(entry.file, true, color);
  return { diff, ...deriveMaps(diff.image), scale: entry.scale ?? 1 };
}

export async function loadAssets(setName, texRes = '2k', onProgress = () => {}) {
  const set = TEXTURE_SETS[setName] || TEXTURE_SETS.mixed;
  const colors = { moss: '#4d5a2c', needles: '#6b4f33', mud: '#4a3a2a', bark: '#4b3a2c', rock: '#55534e' };
  const keys = ['moss', 'needles', 'mud', 'bark', 'rock'];
  const tex = {};
  let done = 0;
  await Promise.all(keys.map(async (k) => {
    tex[k] = await loadLayer(set[k], colors[k], texRes);
    onProgress(++done / (keys.length + 1));
  }));

  // a grove with a cliff (Cascade Falls) also needs its rock: your rock_wall.png (or Poly Haven's cliff_side)
  if (G.ground.cliff) tex.cliff = await loadLayer(G.ground.cliff.texture ? { file: G.ground.cliff.texture } : { dir: 'textures/cliff_side' }, '#5d5a55', texRes);

  // ForestWitness2 pedestal wood for the puzzle stands (falls back to plain wood colour).
  let pedestalWood = null;
  try { pedestalWood = prep(await loader.loadAsync(assetUrl('fw2/textures/pedestal_wood.jpg')), true); }
  catch { console.warn('[assets] fw2 pedestal_wood.jpg missing - plain wood used.'); }

  let env = null, background = null;
  try {
    const [first, second] = texRes === '1k' ? [HDRI['1k'], HDRI['2k']] : [HDRI['2k'], HDRI['1k']];
    const hdr = await new HDRLoader().loadAsync(assetUrl(first)).catch(() => new HDRLoader().loadAsync(assetUrl(second)));
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    background = hdr;
    env = hdr;
  } catch {
    console.warn('[assets] HDRI missing - using flat sky light.');
  }
  onProgress(1);
  return { tex, env, background, pedestalWood };
}
