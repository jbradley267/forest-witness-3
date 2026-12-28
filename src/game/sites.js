import * as THREE from 'three/webgpu';
import { createMushroomClue, createLeafClue, findClueSpot } from './clue.js';
import { createPedestal } from './pedestal.js';
import { createScentTrail, trailPoints } from './trail.js';
import { STAND1 } from '../puzzles/stand1.js';
import { STAND2 } from '../puzzles/stand2.js';
import { STAND3 } from '../puzzles/stand3.js';
import { createViewClue } from './viewClue.js';
import { createReflectClue } from './reflectClue.js';
import { STAND4 } from '../puzzles/stand4.js';
import { STAND5 } from '../puzzles/stand5.js';
import { createStonesClue } from './stonesClue.js';
import { GENTLE1 } from '../puzzles/gentle1.js';
import { GENTLE2 } from '../puzzles/gentle2.js';
import { GENTLE3 } from '../puzzles/gentle3.js';
import { GENTLE4 } from '../puzzles/gentle4.js';
import { GENTLE5 } from '../puzzles/gentle5.js';
import { GENTLE } from './mode.js';
import { createMushroomLine } from './mushroomLine.js';
import { GAME_KEY } from '../config.js';
import { G } from '../world/groves.js';
import { streamDistance } from '../world/terrain.js';

// ---- saved progress: one entry per stand -------------------------------------------------------
export const SAVE_KEY = GENTLE ? `${GAME_KEY}:progress:gentle` : `${GAME_KEY}:progress:v2`;   // Gentle keeps its own save
const OLD_KEY = `${GAME_KEY}:progress:v1`;
export function loadProgress() {
  const blank = () => ({ s1: { clueFound: false, solved: [] }, s2: { clueFound: false, solved: [] }, s3: { clueFound: false, solved: [] }, s4: { clueFound: false, solved: [] }, s5: { clueFound: false, solved: [] } });
  try {
    const v2 = localStorage.getItem(SAVE_KEY);
    if (v2) { const p = JSON.parse(v2); const b = blank(); for (const k in b) b[k] = { ...b[k], ...(p[k] || {}) }; return b; }
    const v1 = GENTLE ? null : JSON.parse(localStorage.getItem(OLD_KEY) || 'null');   // patch 09-20 saves: stand 1 only
    const b = blank(); if (v1) b.s1 = { ...b.s1, ...v1 };
    return b;
  } catch { return blank(); }
}

/** The six puzzles of each stand, and which stand must be finished before it wakes. */
export const STANDS = GENTLE
  ? { s1: GENTLE1, s2: GENTLE2, s3: GENTLE3, s4: GENTLE4, s5: GENTLE5 }       // Gentle: small introductory boards
  : { s1: STAND1, s2: STAND2, s3: STAND3, s4: STAND4, s5: STAND5 };
export const REQUIRES = { s2: 's1', s3: 's2', s4: 's3', s5: 's4' };

/**
 * A "site" = one hidden clue + the pedestal it raises + that pedestal's six puzzles.
 * Each grove holds its own stand: Mossy Clearing has stand 1, Cedar Creek has stand 2.
 */
export function createSites(scene, treeSpots, assets, obstacles = treeSpots, platforms = []) {
  const pedestalAt = (want, clear = 2.6) => {
    for (let r = 0; r < 14; r += 0.5) for (let a = 0; a < Math.PI * 2; a += 0.35) {
      const x = want.x + Math.cos(a) * r, z = want.z + Math.sin(a) * r;
      if (treeSpots.every((t) => Math.hypot(t.x - x, t.z - z) > clear)) return { x, z };
    }
    return want;
  };
  const sites = [];

  if (G.id === 1) {
    // Stand 1: a line of mushrooms through the ferns east of the stream, from a fairy ring to a stubby
    // end - walk it from the ring; pedestal in the clearing.
    sites.push({
      key: 's1', label: 'Stand 1', grove: G.name, puzzles: STANDS.s1, kind: 'near',
      clue: createMushroomLine(scene, findClueSpot({ x: 15, z: -9 }, treeSpots), { obstacles: [...obstacles, ...treeSpots] }),
      pedestal: createPedestal(scene, { x: 0, z: 1, facing: 0, woodTex: assets.pedestalWood, lamps: STANDS.s1.length }),
      foundText: 'Oscar follows the mushrooms all the way to the end of the line!',
      riseText: 'Something bursts up out of the clearing...',
    });
  }

  if (G.id === 2) {
    // Stand 2: paw prints from the gate Oscar arrives through, winding west between the cedars to a clump of old leaves.
    // the leaves heap against the foot of the cedar nearest the trail's end, on the side the trail comes from
    const want = { x: -10, z: 5 };
    const tree = treeSpots.reduce((b, t) => (Math.hypot(t.x - want.x, t.z - want.z) < Math.hypot(b.x - want.x, b.z - want.z) ? t : b), treeSpots[0]);
    const last = G.clueTrail[G.clueTrail.length - 1];
    const tl = Math.hypot(last.x - tree.x, last.z - tree.z) || 1;
    const boneSpot = tree && Math.hypot(tree.x - want.x, tree.z - want.z) < 7
      ? { x: tree.x + (last.x - tree.x) / tl * (1.3 + 0.4 * (tree.s || 1)), z: tree.z + (last.z - tree.z) / tl * (1.3 + 0.4 * (tree.s || 1)) }
      : findClueSpot(want, treeSpots);
    // the prints stop at the edge of the heap, so Oscar stands beside it rather than sinking into it
    const ed = Math.hypot(last.x - boneSpot.x, last.z - boneSpot.z) || 1;
    const edge = { x: boneSpot.x + (last.x - boneSpot.x) / ed * 1.2, z: boneSpot.z + (last.z - boneSpot.z) / ed * 1.2 };   // the last print right at the heap's edge
    const pts = trailPoints([...G.clueTrail, edge], obstacles);
    const p2 = pedestalAt({ x: boneSpot.x + 3.5, z: boneSpot.z - 3 });
    const approach = pts[Math.max(0, pts.length - 8)];
    const arrive = pts[Math.max(0, pts.length - 4)];       // where you walk in from, to turn the picture
    sites.push({
      key: 's2', label: 'Stand 2', grove: G.name, puzzles: STANDS.s2, kind: 'trail',
      clue: createLeafClue(scene, boneSpot, tree, edge, (x, z) => streamDistance(x, z) > 2 && Math.hypot(x, z) < 44 && Math.hypot(x - p2.x, z - p2.z) > 3.4 && !obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r || 0.5) + 1.0)),
      trail: createScentTrail(scene, pts),
      pedestal: createPedestal(scene, { x: p2.x, z: p2.z, facing: Math.atan2(approach.x - p2.x, approach.z - p2.z), woodTex: assets.pedestalWood, lamps: STANDS.s2.length }),
      foundText: 'The heap shaped just like the mark in the soil - something was hiding underneath!',
      riseText: 'The ground shakes beside the dig...',
    });
    obstacles.push(...sites[sites.length - 1].clue.colliders);   // the heap is solid until scattered
  }

  if (G.id === 3) {
    // Stand 3: three old stumps among the bamboo - sniff them smallest to biggest, then hop up on the biggest.
    const clue = createViewClue(scene, { x: 4, z: 9 }, Math.PI - 0.35, 13, assets.tex);
    platforms.push(...clue.platforms);
    // the pedestal rises just beside the bamboo (not in the middle of it), facing the stump
    const side = new THREE.Vector3(clue.fwd.z, 0, -clue.fwd.x);
    const p3 = pedestalAt({ x: clue.picture.x + side.x * 3.4 - clue.fwd.x * 1.5, z: clue.picture.z + side.z * 3.4 - clue.fwd.z * 1.5 }, 1.5);
    sites.push({
      key: 's3', label: 'Stand 3', grove: G.name, puzzles: STANDS.s3, kind: 'view',
      clue,
      pedestal: createPedestal(scene, { x: p3.x, z: p3.z, facing: Math.atan2(4 - p3.x, 9 - p3.z), woodTex: assets.pedestalWood, lamps: STANDS.s3.length }),
      foundText: "Oscar stands tall on the old stump, nose high... he's found it!",
      riseText: 'The bamboo rustles, and the ground beside it heaves...',
    });
  }

  if (G.id === 4) {
    // Stand 4: walk Oscar to the edge of the still pool and he sees his own reflection.
    const clue = createReflectClue(scene, assets.tex);
    obstacles.push(...clue.colliders);                    // the boulder and the log's dry end are solid
    const b = clue.position, p4 = pedestalAt({ x: b.x - 2.5, z: b.z + 4.5 }, 1.8);
    sites.push({
      key: 's4', label: 'Stand 4', grove: G.name, puzzles: STANDS.s4, kind: 'reflect',
      clue,
      pedestal: createPedestal(scene, { x: p4.x, z: p4.z, facing: Math.atan2(b.x - p4.x, b.z - p4.z), woodTex: assets.pedestalWood, lamps: STANDS.s4.length }),
      foundText: 'Oscar leans over the still water... and another Oscar looks back at him!',
      riseText: 'The pool shivers, and the bank beside Oscar heaves...',
    });
  }

  if (G.id === 5) {
    // Stand 5 (the finale): a ring of four carved standing stones; sniff them in journey order.
    const clue = createStonesClue(scene, G.stones, assets.tex);
    obstacles.push(...clue.colliders);
    const c = clue.position;
    sites.push({
      key: 's5', label: 'Stand 5', grove: G.name, puzzles: STANDS.s5, kind: 'stones',
      clue,
      pedestal: createPedestal(scene, { x: c.x, z: c.z, facing: 0, woodTex: assets.pedestalWood, lamps: STANDS.s5.length }),   // faces the way you came in
      foundText: 'All four stones blaze gold - mushrooms, leaves, bamboo and reflection: the whole journey!',
      riseText: 'The ground in the middle of the ring rumbles...',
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
