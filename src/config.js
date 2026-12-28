// ForestWitness3 - shared settings.
export const GAME_KEY = 'forestwitness3';

// Big textures can move to a CDN later: VITE_ASSET_BASE=https://cdn.example.com/fw3/ in .env
export const ASSET_BASE = import.meta.env.VITE_ASSET_BASE || './assets/';
export const assetUrl = (p) => ASSET_BASE.replace(/\/?$/, '/') + p;
/** Load textures/<name>: the small .webp copy first, the original .png if the WebP isn't there. */
export const loadSmallTexture = (loader, name, onLoad) =>
  loader.load(assetUrl(`textures/${name}.webp`), onLoad, undefined,
    () => loader.load(assetUrl(`textures/${name}.png`), onLoad, undefined, () => {}));

// CC0 assets from Poly Haven (downloaded by the setup script into public/assets/).
export const HDRI = { '1k': 'hdri/misty_pines_1k.hdr', '2k': 'hdri/misty_pines_2k.hdr' };

// Texture layers. A Poly Haven entry is a full PBR set (diff/nor/arm). An FW2 entry is one colour
// image copied from ForestWitness2; its normal and roughness maps are generated in the browser.
const PH = (dir) => ({ dir: `textures/${dir}` });
const FW2 = (file, opts = {}) => ({ file: `fw2/textures/${file}`, ...opts }); // opts.scale: >1 = smaller detail
const POLYHAVEN = {
  moss: PH('forest_leaves_02'),      // mossy leaf litter
  needles: PH('forrest_ground_03'),  // fallen pine needles
  mud: PH('brown_mud_leaves_01'),    // wet mud near the stream
  bark: PH('pine_bark'),
};
export const TEXTURE_SETS = {
  // Default: your FW2 moss carpet, Poly Haven needle litter in patches under the trees,
  // FW2 pebbles along the stream, FW2 bark and rock.
  mixed: { label: 'Mixed', moss: FW2('ground.jpg'), needles: POLYHAVEN.needles, mud: FW2('pebbles.jpg', { scale: 2.4 }), bark: FW2('bark.jpg'), rock: FW2('rock.jpg') },
  polyhaven: { label: 'Poly Haven', ...POLYHAVEN, rock: null },
  fw2: { label: 'ForestWitness2', moss: FW2('ground.jpg'), needles: FW2('ground.jpg'), mud: FW2('pebbles.jpg', { scale: 2.4 }), bark: FW2('bark.jpg'), rock: FW2('rock.jpg') },
};

// Sounds carried over from ForestWitness2.
// ForestWitness3's own sounds live in public/assets/audio; ForestWitness2's bark is the fallback.
export const AUDIO = {
  birds: 'fw2/audio/birds.mp3', sniff: 'fw2/audio/sniff.mp3',
  bark: 'audio/one_bark.wav',            // B key, Bark button, finding a clue
  barks: 'audio/five_barks.wav',         // (fallback for the long, excited barking below)
  barkLong: 'audio/bark_long.mp3',       // excited runs of barking: a clue found, a stand finished (FW2's bark, 23 s; .wav is the fallback)
  fallbackBark: 'fw2/audio/bark.wav',
};

// Quality presets (Inspector, or ?q=). 'auto' picks Lite for integrated graphics (Intel etc.) and
// Medium otherwise, then steps down by itself if the game can't hold a smooth frame rate.
//   pixelRatio  multiplies the screen's own scaling (capped at 2x)
//   msaa        hardware edge smoothing (Lite uses cheaper FXAA instead)
//   lodNear     trees closer than this (m) get full crowns; the rest use simplified ones
//   texRes      '1k' textures use a quarter of the graphics memory of '2k'
export const QUALITY = {
  lite: { label: 'Lite', pixelRatio: 0.85, msaa: false, fxaa: true, ao: false, bloom: false, shadows: false, shadowMap: 0,
    trees: 0.75, ferns: 0.45, grass: 0.35, lodNear: 22, texRes: '1k', viewDistance: 160 },
  medium: { label: 'Medium', pixelRatio: 1, msaa: true, fxaa: false, ao: true, bloom: true, shadows: true, shadowMap: 1024,
    trees: 0.85, ferns: 0.75, grass: 0.6, lodNear: 32, texRes: '2k', viewDistance: 400 },
  high: { label: 'High', pixelRatio: 1.25, msaa: true, fxaa: false, ao: true, bloom: true, shadows: true, shadowMap: 2048,
    trees: 1, ferns: 1, grass: 1, lodNear: 40, texRes: '2k', viewDistance: 600 },
};

export const WORLD = {
  size: 180,          // terrain edge length (m)
  playRadius: 60,     // where you can walk
  eyeHeight: 1.6,
  fogColor: 0x9ba69c, // matched to the Misty Pines horizon
  fogDensity: 0.0085,
};
