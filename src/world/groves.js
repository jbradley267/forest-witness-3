// The five groves of ForestWitness3. Each one is its own small world, built when you arrive and
// thrown away when you leave (only one grove is ever in memory - kind to older PCs).
// Everything that makes a grove look different lives here: ground shape, stream, trees, ferns,
// props, light and mist, where Oscar arrives, and the gates that lead on.

import { GROVE_KEY } from '../game/mode.js';
export const GROVES = {
  1: {
    id: 1, name: 'Mossy Clearing',
    blurb: 'Douglas firs around a quiet clearing',
    seed: 0,
    stream: { x0: -9, a1: 6, f1: 0.045, p1: 0, a2: 2.5, f2: 0.11, p2: 1.3, halfWidth: 1.7, bank: 3.2, depth: 0.75 },
    ground: { relief: 4.5, hills: 22, needles: 1 },
    trees: { species: 'fir', count: 170, seed: 21 },
    understory: { ferns: 1, grass: 1, seed: 31 },
    props: { rocks: 26, logs: 6, logSize: 1, seed: 41 },
    light: { fog: 0x9ba69c, fogDensity: 0.0085, sun: 0xfff2dc, sunIntensity: 1.8, sunPos: [40, 70, 25], exposure: 0.95 },
    spawn: { x: 0, z: 16, heading: Math.PI },
    // the way on to grove 2 (opens once this grove's stand is complete)
    gates: [{ to: 2, x: 8, z: -42, facing: 0, label: 'Cedar Creek' }],     // facing = into the grove
    // paw prints from the pedestal to the gate, shown once the stand is done
    lead: [{ x: 0.6, z: 3.4 }, { x: 6, z: -6 }, { x: 10, z: -19 }, { x: 5, z: -31 }, { x: 8, z: -39.5 }],
  },
  2: {
    id: 2, name: 'Cedar Creek',
    blurb: 'Old-growth red cedars beside a wider creek',
    seed: 7,
    stream: { x0: 15, a1: 5, f1: 0.05, p1: 0.7, a2: 3, f2: 0.13, p2: 2, halfWidth: 2.3, bank: 4.3, depth: 0.95 },
    ground: { relief: 6.5, hills: 28, needles: 0.55 },
    trees: { species: 'cedar', count: 115, seed: 57 },
    understory: { ferns: 1.5, grass: 0.45, seed: 77 },
    props: { rocks: 16, logs: 12, logSize: 1.6, seed: 91 },   // big mossy nurse logs
    light: { fog: 0x8d9f99, fogDensity: 0.0115, sun: 0xffe2bd, sunIntensity: 1.35, sunPos: [-35, 45, 40], exposure: 0.97 },
    spawn: { x: 0, z: 33, heading: Math.PI },
    gates: [{ to: 1, x: 0, z: 39, facing: Math.PI, label: 'Mossy Clearing' }, { to: 3, x: -14, z: -42, facing: 0, label: 'Maple Hollow' }],
    clueTrail: [{ x: 0, z: 34 }, { x: -5, z: 25 }, { x: -2, z: 16 }, { x: -8, z: 9 }],   // paw prints to the buried bone
    lead: [{ x: -6, z: 0 }, { x: -12, z: -10 }, { x: -8, z: -22 }, { x: -14, z: -31 }, { x: -14, z: -39.5 }],
  },
  3: {
    id: 3, name: 'Maple Hollow',
    blurb: 'Moss-draped bigleaf maples in autumn gold',
    seed: 13,
    stream: { x0: -22, a1: 4, f1: 0.06, p1: 2.1, a2: 2, f2: 0.15, p2: 0.4, halfWidth: 1.2, bank: 2.6, depth: 0.55 },
    ground: { relief: 5, hills: 25, needles: 1.25, litterTint: [1.4, 0.98, 0.58] },   // fallen gold and russet leaves
    trees: { species: ['maple', 'maple', 'maple', 'fir'], count: 135, seed: 33 },
    understory: { ferns: 1.15, grass: 0.7, seed: 55 },
    props: { rocks: 32, logs: 8, logSize: 1.2, seed: 63 },
    light: { fog: 0xa9a68f, fogDensity: 0.0075, sun: 0xffd9a4, sunIntensity: 2.0, sunPos: [30, 40, -35], exposure: 1.0 },
    spawn: { x: 0, z: 33, heading: Math.PI },
    gates: [{ to: 2, x: 0, z: 39, facing: Math.PI, label: 'Cedar Creek' }, { to: 4, x: -6, z: -42, facing: 0, label: 'Cascade Falls' }],
    lead: [{ x: 4, z: 1 }, { x: 0, z: -8 }, { x: -5, z: -18 }, { x: -2, z: -29 }, { x: -6, z: -39.5 }],
    keepClear: [{ x: 4, z: 9, r: 6.5 }, { x: 5.5, z: 3, r: 7 }],    // room to walk round the stump, and the view from it
  },
  4: {
    id: 4, name: 'Cascade Falls',
    blurb: 'A misty rock gorge, a waterfall and a still pool',
    seed: 21,
    // no creek here: the falls fill a still pool (the stream numbers only shape the pool's banks)
    stream: { none: true, x0: 8, a1: 0, f1: 0, p1: 0, a2: 0, f2: 0, p2: 0, halfWidth: 1.5, bank: 3, depth: 0.7 },
    ground: { relief: 4, hills: 30, needles: 0.9,
      cliff: { z: -32, height: 11, width: 3, texture: 'textures/rock_wall.png' },   // rock cliff across the north of the grove
      pool: { x: 8, z: -24, r: 5.5, turn: 2.44 } },            // the plunge pool under the falls (turn: which way its lobes face)
    trees: { species: ['hemlock', 'hemlock', 'vinemaple', 'hemlock'], count: 150, seed: 71 },
    understory: { ferns: 1.3, grass: 0.5, seed: 81 },
    props: { rocks: 40, logs: 7, logSize: 1.1, seed: 93 },
    light: { fog: 0x8e9a9e, fogDensity: 0.012, sun: 0xf2f0ff, sunIntensity: 1.4, sunPos: [20, 50, 30], exposure: 0.95 },
    spawn: { x: 0, z: 33, heading: Math.PI },
    gates: [{ to: 3, x: 0, z: 39, facing: Math.PI, label: 'Maple Hollow' }, { to: 5, x: -38, z: -4, facing: Math.PI / 2, label: 'Sunset Ridge' }],
    lead: [{ x: 4, z: -11 }, { x: -6, z: -8 }, { x: -17, z: -3 }, { x: -28, z: -6 }, { x: -35.4, z: -4 }],
    keepClear: [{ x: 4, z: -18.6, r: 4 }, { x: 1.5, z: -14, r: 3 }, { x: 12, z: -18.6, r: 4 }],   // the bank where the pool shows its secret, the pedestal, and the decoy bank (its own rock is placed by the clue)
  },
  5: {
    id: 5, name: 'Sunset Ridge',
    blurb: 'A high meadow of wildflowers at golden hour, under the mountain',
    seed: 29,
    // no creek: a small mountain tarn instead (the stream numbers only place it and shape its banks)
    stream: { none: true, x0: -15, a1: 0, f1: 0, p1: 0, a2: 0, f2: 0, p2: 0, halfWidth: 1.5, bank: 3, depth: 0.6 },
    ground: { relief: 7, hills: 34, needles: 0.35, litterTint: [1.15, 1.05, 0.62],
      pool: { x: -15, z: -20, r: 6, turn: 0.8 } },
    trees: { species: ['alpinefir', 'alpinefir', 'alpinefir', 'hemlock'], count: 70, seed: 47 },
    understory: { ferns: 0.2, grass: 1.5, flowers: 1, seed: 87 },
    props: { rocks: 34, logs: 3, logSize: 0.9, seed: 97 },
    // golden hour: a low, warm sun from the west, clear air, a sunset sky and the mountain on the skyline
    light: { fog: 0xd8b48e, fogDensity: 0.0048, sun: 0xffc488, sunIntensity: 2.2, sunPos: [-70, 22, -25], exposure: 1.0,
      sky: { top: '#5d7fb8', mid: '#e7b98a', horizon: '#f6c27a' }, mountains: true },
    spawn: { x: 0, z: 33, heading: Math.PI },
    gates: [{ to: 4, x: 0, z: 39, facing: Math.PI, label: 'Cascade Falls' }],
    lead: null,
    stones: { x: 4, z: -2, r: 5 },                                      // the ring of journey stones (the pedestal rises inside)
    keepClear: [{ x: 4, z: -2, r: 9 }],
  },
};

const pick = () => {
  const p = new URLSearchParams(location.search).get('grove');
  const n = Number(p || localStorage.getItem(GROVE_KEY) || 1);
  return GROVES[n] ? n : 1;
};

/** The grove being played. Set once at start-up, before anything is built. */
export const G = GROVES[pick()];

/**
 * Walk through a gate: remember where to arrive, show the loading screen with the new grove's
 * name, and reload into it (a clean start frees the old grove's memory).
 */
export function travelTo(to, arriveAtGateFrom = G.id) {
  localStorage.setItem(GROVE_KEY, String(to));
  localStorage.setItem('forestwitness3:arrive', String(arriveAtGateFrom));
  const url = new URL(location.href);
  url.searchParams.delete('grove');
  const el = document.getElementById('loading');
  if (el) {
    el.querySelector('p').textContent = `Following the scent to ${GROVES[to].name}…`;
    el.classList.remove('done'); el.style.display = ''; el.style.opacity = '1';
  }
  setTimeout(() => location.replace(url.toString()), 250);
}

/** Points every few metres along a route, so rocks and logs are kept off it (trees step aside by themselves). */
export function corridor(points, r = 2.2) {
  const out = [];
  if (!points) return out;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 0; d <= len; d += 2.5) out.push({ x: a.x + ((b.x - a.x) * d) / len, z: a.z + ((b.z - a.z) * d) / len, r });
  }
  return out;
}

/** Where Oscar starts: at the gate he came through, or the grove's usual spot. */
export function arrival() {
  const from = Number(localStorage.getItem('forestwitness3:arrive'));
  localStorage.removeItem('forestwitness3:arrive');
  const gate = G.gates.find((g) => g.to === from);
  if (!gate) return G.spawn;
  // just inside the gate, facing into the grove
  const fx = Math.sin(gate.facing), fz = Math.cos(gate.facing);
  return { x: gate.x + fx * 3.2, z: gate.z + fz * 3.2, heading: gate.facing };
}
