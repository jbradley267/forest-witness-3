import * as THREE from 'three/webgpu';
import { createMushroomClue, createBoneClue, findClueSpot } from './clue.js';
import { createPedestal } from './pedestal.js';
import { createScentTrail, trailPoints } from './trail.js';
import { STAND1 } from '../puzzles/stand1.js';
import { STAND2 } from '../puzzles/stand2.js';
import { STAND3 } from '../puzzles/stand3.js';
import { createViewClue } from './viewClue.js';
import { GAME_KEY } from '../config.js';
import { G } from '../world/groves.js';

// ---- saved progress: one entry per stand -------------------------------------------------------
export const SAVE_KEY = `${GAME_KEY}:progress:v2`;
const OLD_KEY = `${GAME_KEY}:progress:v1`;
export function loadProgress() {
  const blank = () => ({ s1: { clueFound: false, solved: [] }, s2: { clueFound: false, solved: [] }, s3: { clueFound: false, solved: [] } });
  try {
    const v2 = localStorage.getItem(SAVE_KEY);
    if (v2) { const p = JSON.parse(v2); const b = blank(); for (const k in b) b[k] = { ...b[k], ...(p[k] || {}) }; return b; }
    const v1 = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');   // patch 09-20 saves: stand 1 only
    const b = blank(); if (v1) b.s1 = { ...b.s1, ...v1 };
    return b;
  } catch { return blank(); }
}

/** The six puzzles of each stand, and which stand must be finished before it wakes. */
export const STANDS = { s1: STAND1, s2: STAND2, s3: STAND3 };
export const REQUIRES = { s2: 's1', s3: 's2' };

/**
 * A "site" = one hidden clue + the pedestal it raises + that pedestal's six puzzles.
 * Each grove holds its own stand: Mossy Clearing has stand 1, Cedar Creek has stand 2.
 */
export function createSites(scene, treeSpots, assets, obstacles = treeSpots) {
  const pedestalAt = (want, clear = 2.6) => {
    for (let r = 0; r < 14; r += 0.5) for (let a = 0; a < Math.PI * 2; a += 0.35) {
      const x = want.x + Math.cos(a) * r, z = want.z + Math.sin(a) * r;
      if (treeSpots.every((t) => Math.hypot(t.x - x, t.z - z) > clear)) return { x, z };
    }
    return want;
  };
  const sites = [];

  if (G.id === 1) {
    // Stand 1: mushrooms in the ferns, east of the stream; pedestal in the clearing.
    sites.push({
      key: 's1', label: 'Stand 1', grove: G.name, puzzles: STAND1, kind: 'near',
      clue: createMushroomClue(scene, findClueSpot({ x: 15, z: -9 }, treeSpots)),
      pedestal: createPedestal(scene, { x: 0, z: 1, facing: 0, woodTex: assets.pedestalWood, lamps: STAND1.length }),
      foundText: 'Oscar found a cluster of mushrooms hidden in the ferns!',
      riseText: 'Something bursts up out of the clearing...',
    });
  }

  if (G.id === 2) {
    // Stand 2: paw prints from the gate Oscar arrives through, winding west between the cedars to a buried bone.
    const boneSpot = findClueSpot({ x: -10, z: 5 }, treeSpots);
    const pts = trailPoints([...G.clueTrail, boneSpot], obstacles);
    const p2 = pedestalAt({ x: boneSpot.x + 3.5, z: boneSpot.z - 3 });
    const approach = pts[Math.max(0, pts.length - 8)];
    const arrive = pts[Math.max(0, pts.length - 4)];       // where you walk in from, to turn the picture
    sites.push({
      key: 's2', label: 'Stand 2', grove: G.name, puzzles: STAND2, kind: 'trail',
      clue: createBoneClue(scene, boneSpot, arrive),
      trail: createScentTrail(scene, pts),
      pedestal: createPedestal(scene, { x: p2.x, z: p2.z, facing: Math.atan2(approach.x - p2.x, approach.z - p2.z), woodTex: assets.pedestalWood, lamps: STAND2.length }),
      foundText: 'Oscar digs furiously... and unearths an old bone!',
      riseText: 'The ground shakes beside the dig...',
    });
  }

  if (G.id === 3) {
    // Stand 3: from a flat sitting stone, the fungi on scattered dead snags line up into a paw print.
    const clue = createViewClue(scene, { x: 4, z: 9 }, Math.PI - 0.35);
    const p3 = pedestalAt(clue.picture, 1.5);
    sites.push({
      key: 's3', label: 'Stand 3', grove: G.name, puzzles: STAND3, kind: 'view',
      clue,
      pedestal: createPedestal(scene, { x: p3.x, z: p3.z, facing: Math.atan2(4 - p3.x, 9 - p3.z), woodTex: assets.pedestalWood, lamps: STAND3.length }),
      foundText: "Oscar sits very still... the fungi line up into a paw print - his own!",
      riseText: 'The paw print glows, and the ground beneath it heaves...',
    });
  }

  for (const s of sites) {
    s.buriedY = s.pedestal.group.position.y;
    s.collider = null;
    s.center = () => s.pedestal.group.position;
    s.facing = () => s.pedestal.front(1).sub(s.center()).setY(0).normalize();
  }
  return sites;
}

/** In front of a pedestal's panel (not behind or beside the cabinet). */
export const inFrontOf = (site, pos, min = 0.45) => pos.clone().sub(site.center()).setY(0).dot(site.facing()) > min;
export { THREE };
