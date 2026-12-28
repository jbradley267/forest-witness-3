// Dev tool: designs puzzles by picking a winding solution path, placing elements that agree with it,
// then keeping only boards the solver says have very few solutions (hard to guess, still fair).
// Usage: node scripts/gen-puzzles.mjs [stand] [index ...] > out.json   (seeded, so results repeat)
import { prepare, regions, edgeKey, nodeKey, solveFast as solve, neighbours, mirrorPath } from '../src/puzzles/engine.js';

let seed = Number(process.env.SEED || 7);
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rand() * a.length)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const COLORS = ['blue', 'yellow', 'green', 'white'];

function randomPath(w, h, minFrac, sym = false) {
  const p = prepare({ w, h, broken: [], dots: [], cells: [], start: [0, h], exit: [w, 0, 'up'] });
  // symmetry: your line stays in the left half (the twin has the right) and exits top-left
  const ex = sym ? 0 : w, allowed = (n) => !sym || n[0] < w / 2;
  const total = (w + 1) * (h + 1);
  for (let attempt = 0; attempt < 4000; attempt++) {
    const path = [[0, h]], seen = new Set([nodeKey([0, h])]);
    let ok = false;
    const dfs = (depth) => {
      if (depth > 20000) return false;
      const head = path[path.length - 1];
      if (head[0] === ex && head[1] === 0) return path.length >= total * minFrac;
      for (const n of shuffle(neighbours(p, head))) {
        if (seen.has(nodeKey(n)) || !allowed(n)) continue;
        seen.add(nodeKey(n)); path.push(n);
        if (dfs(depth + 1)) return true;
        path.pop(); seen.delete(nodeKey(n));
      }
      return false;
    };
    ok = dfs(0);
    if (ok) return path;
  }
  return null;
}

/** Cut a region (list of [x,y]) into connected pieces of 2..maxPiece cells (1-cell pieces only if unavoidable). */
function carve(region, maxPiece) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const left = new Set(region.map(([x, y]) => `${x},${y}`)), pieces = [];
    let bad = false;
    while (left.size) {
      const startKey = [...left].sort((a, b) => { const [ax, ay] = a.split(',').map(Number), [bx, by] = b.split(',').map(Number); return ay - by || ax - bx; })[0];
      const size = Math.min(left.size, 2 + Math.floor(rand() * (maxPiece - 1)));
      const piece = [startKey]; left.delete(startKey);
      while (piece.length < size) {
        const grow = shuffle(piece.flatMap((k) => { const [x, y] = k.split(',').map(Number); return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]; })
          .map(([x, y]) => `${x},${y}`).filter((k) => left.has(k)));
        if (!grow.length) break;
        piece.push(grow[0]); left.delete(grow[0]);
      }
      if (piece.length === 1 && region.length > 1) bad = true;
      pieces.push(piece.map((k) => k.split(',').map(Number)));
    }
    if (!bad && pieces.length <= 3) return pieces;
  }
  return null;
}

function design(spec) {
  const { w, h } = spec;
  let best = Infinity;
  for (let tries = 0; tries < 400; tries++) {
    const sym = !!spec.symmetry;
    const path = randomPath(w, h, spec.minFrac ?? (sym ? 0.24 : 0.55), sym);
    if (!path) continue;
    const pathEdges = new Set();
    // with symmetry, both lines count for every rule
    const lines = sym ? [path, mirrorPath({ w }, path)] : [path];
    for (const l of lines) for (let i = 1; i < l.length; i++) pathEdges.add(edgeKey(l[i - 1], l[i]));
    const pathNodes = lines.flatMap((l) => l.slice(1, -1));
    const { id, list } = regions(prepare({ w, h }), pathEdges);
    if (list.length < (spec.minRegions ?? 3)) continue;

    // Every element below agrees with `path`, so the puzzle always stays solvable.
    const regionColor = list.map(() => null);      // colour reserved for squares in each region
    const puzzle = { w, h, start: [0, h], exit: sym ? [0, 0, 'up'] : [w, 0, 'up'], ...(sym ? { symmetry: true } : {}), broken: [], dots: [], cells: [] };
    const used = new Set();
    const counts = { square: 0, star: 0, dot: 0, broken: 0, shape: 0, triangle: 0, eraser: 0 };
    const shapedRegion = list.map(() => false), lockedRegion = list.map(() => false);   // locked: holds an eraser and its mistake
    const sidesOn = (x, y, es) => [`h:${x},${y}`, `h:${x},${y + 1}`, `v:${x},${y}`, `v:${x + 1},${y}`].filter((k) => es.has(k)).length;
    const allEdges = [];
    for (let y = 0; y <= h; y++) for (let x = 0; x <= w; x++) { if (x < w) allEdges.push(`h:${x},${y}`); if (y < h) allEdges.push(`v:${x},${y}`); }
    const freeCells = (r) => r.filter(([x, y]) => !used.has(`${x},${y}`));

    const adders = {
      square: () => {
        const ri = Math.floor(rand() * list.length), spots = freeCells(list[ri]);
        if (!spots.length || lockedRegion[ri]) return false;
        if (!regionColor[ri]) {
          // neighbouring regions may share a colour; only one colour per region is required
          regionColor[ri] = pick(COLORS.slice(0, spec.colors || 2));
        }
        // a region's stars must still count exactly two of their colour
        if (puzzle.cells.some((c) => c.type === 'star' && id[c.y * w + c.x] === ri && c.color === regionColor[ri])) return false;
        const [x, y] = pick(spots);
        puzzle.cells.push({ x, y, type: 'square', color: regionColor[ri] }); used.add(`${x},${y}`);
        return true;
      },
      star: () => {
        const ri = Math.floor(rand() * list.length), spots = shuffle(freeCells(list[ri]));
        if (shapedRegion[ri] || lockedRegion[ri]) return false;
        const inR = puzzle.cells.filter((c) => id[c.y * w + c.x] === ri);
        const sqColor = regionColor[ri];
        // star + one existing square of the region colour, or two new stars of an unused colour
        if (sqColor && inR.filter((c) => c.color === sqColor).length === 1 && spots.length >= 1 && rand() < 0.5) {
          const [x, y] = spots[0]; puzzle.cells.push({ x, y, type: 'star', color: sqColor }); used.add(`${x},${y}`); return true;
        }
        const color = pick(COLORS.slice(0, (spec.colors || 2) + 1).filter((c) => !inR.some((q) => q.color === c) && c !== sqColor));
        if (!color || spots.length < 2) return false;
        spots.slice(0, 2).forEach(([x, y]) => { puzzle.cells.push({ x, y, type: 'star', color }); used.add(`${x},${y}`); });
        return true;
      },
      // Shape blocks: cut a whole region into pieces and put each piece's symbol inside the region.
      shape: () => {
        const cand = list.map((r, i) => i).filter((i) => !shapedRegion[i] && !lockedRegion[i] && list[i].length >= 2 && list[i].length <= (spec.maxRegionArea || 8)
          && !puzzle.cells.some((c) => c.type === 'star' && id[c.y * w + c.x] === i));
        if (!cand.length) return false;
        const ri = pick(cand), region = list[ri];
        const pieces = carve(region, spec.maxPiece || 4);
        if (!pieces) return false;
        const spots = shuffle(freeCells(region));
        if (spots.length < pieces.length) return false;
        const forceRot = spec.rotatable && !puzzle.cells.some((c) => c.rotatable);   // a 'turning' puzzle needs one that turns
        pieces.forEach((piece, k) => {
          const [x, y] = spots[k];
          const minX = Math.min(...piece.map((q) => q[0])), minY = Math.min(...piece.map((q) => q[1]));
          puzzle.cells.push({ x, y, type: 'shape', blocks: piece.map(([px, py]) => [px - minX, py - minY]), ...((k === 0 && forceRot) || rand() < (spec.rotatable || 0) ? { rotatable: true } : {}), color: 'yellow' });
          used.add(`${x},${y}`);
        });
        shapedRegion[ri] = true;
        counts.shape += pieces.length - 1;            // the loop below adds the last one
        return true;
      },
      // Triangles: a cell beside the line, showing how many of its sides the line runs along (1-3).
      triangle: () => {
        const spots = shuffle([...Array(w * h).keys()].map((i) => [i % w, (i / w) | 0]).filter(([x, y]) => !used.has(`${x},${y}`)));
        for (const [x, y] of spots) {
          const n = [`h:${x},${y}`, `h:${x},${y + 1}`, `v:${x},${y}`, `v:${x + 1},${y}`].filter((k) => pathEdges.has(k)).length;
          if (n < 1) continue;
          if (n === 1 && rand() < (spec.fewerOnes ?? 0.4)) continue;      // 2s and 3s say more
          puzzle.cells.push({ x, y, type: 'triangle', count: n }); used.add(`${x},${y}`);
          return true;
        }
        return false;
      },
      // Eraser: a Y plus one element in the same region that is deliberately wrong - the Y cancels it.
      eraser: () => {
        for (const ri of shuffle(list.map((r, i) => i))) {
          if (lockedRegion[ri]) continue;
          const spots = shuffle(freeCells(list[ri]));
          if (spots.length < 2) continue;
          const [[ex, ey], [dx, dy]] = spots;
          const inR = puzzle.cells.filter((c) => id[c.y * w + c.x] === ri);
          const opts = [];
          const sqC = inR.find((c) => c.type === 'square')?.color;
          if (spec.max.square && sqC) opts.push(() => ({ x: dx, y: dy, type: 'square', color: pick(COLORS.slice(0, spec.colors || 2).filter((c) => c !== sqC)) }));
          const starC = COLORS.slice(0, (spec.colors || 2) + 1).filter((c) => !inR.some((q) => q.color === c));
          if (spec.max.star && starC.length && !shapedRegion[ri]) opts.push(() => ({ x: dx, y: dy, type: 'star', color: pick(starC) }));
          if (spec.max.triangle) { const n = sidesOn(dx, dy, pathEdges); opts.push(() => ({ x: dx, y: dy, type: 'triangle', count: pick([1, 2, 3].filter((k) => k !== n)) })); }
          if (spec.max.shape && shapedRegion[ri]) opts.push(() => ({ x: dx, y: dy, type: 'shape', blocks: [[0, 0]], color: 'yellow' }));
          if (!opts.length) continue;
          puzzle.cells.push({ x: ex, y: ey, type: 'eraser' }, pick(opts)());
          used.add(`${ex},${ey}`); used.add(`${dx},${dy}`); lockedRegion[ri] = true;
          return true;
        }
        return false;
      },
      dot: () => { const d = rand() < 0.5 ? pick([...pathEdges]) : nodeKey(pick(pathNodes)); if (puzzle.dots.includes(d)) return false; puzzle.dots.push(d); return true; },
      broken: () => { const e = pick(allEdges.filter((e) => !pathEdges.has(e) && !puzzle.broken.includes(e))); if (!e) return false; puzzle.broken.push(e); return true; },
    };
    const kinds = Object.keys(spec.max).filter((k) => spec.max[k] > 0);
    const targetAgainst = (alt) => {
      const altEdges = new Set();
      for (const l of sym ? [alt, mirrorPath({ w }, alt)] : [alt]) for (let i = 1; i < l.length; i++) altEdges.add(edgeKey(l[i - 1], l[i]));
      const sides = (x, y, es) => [`h:${x},${y}`, `h:${x},${y + 1}`, `v:${x},${y}`, `v:${x + 1},${y}`].filter((k) => es.has(k)).length;
      const options = [];
      if (counts.triangle < (spec.max.triangle || 0)) {
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const n = sides(x, y, pathEdges);
          if (n >= 1 && n !== sides(x, y, altEdges) && !used.has(`${x},${y}`)) options.push(() => { puzzle.cells.push({ x, y, type: 'triangle', count: n }); used.add(`${x},${y}`); counts.triangle++; });
        }
      }
      if (counts.dot < (spec.max.dot || 0)) {
        for (const e of pathEdges) if (!altEdges.has(e) && !puzzle.dots.includes(e)) options.push(() => { puzzle.dots.push(e); counts.dot++; });
      }
      if (counts.broken < (spec.max.broken || 0)) {
        for (const e of altEdges) if (!pathEdges.has(e) && !puzzle.broken.includes(e)) options.push(() => { puzzle.broken.push(e); counts.broken++; });
      }
      if (options.length) pick(options)();
    };
    for (let guard = 0; guard < 200; guard++) {
      const open = kinds.filter((k) => counts[k] < spec.max[k]);
      if (!open.length) break;
      const k = pick(open);
      if (adders[k]()) counts[k]++;
      if (Object.values(counts).reduce((a, b) => a + b, 0) < (spec.minElements || 6)) continue;
      const { count, solutions } = solve(structuredClone(puzzle), spec.maxSolutions + 1);
      best = Math.min(best, count);
      // Too many answers: look at one that isn't ours and add something that rules it out
      // (much faster than adding things at random - this is what makes 6x6 boards practical).
      if (count > spec.maxSolutions && spec.targeted !== false) {
        const key = (q) => q.map((n) => n.join(',')).join(' ');
        const alt = solutions.find((q) => key(q) !== key(path));
        if (alt) targetAgainst(alt);
      }
      if (count <= spec.maxSolutions) {
        if (kinds.some((k2) => counts[k2] < (spec.min?.[k2] || 0))) continue;   // keep the planned variety
        return { ...puzzle, solutions: count, solution: path };
      }
    }
  }
  throw new Error(`could not design ${spec.name} (closest: ${best} solutions)`);
}

// Stand 1: picks up where ForestWitness2 ended (4x4 with squares, stars, dots, broken edges) and climbs.
// max = most of each element; min = at least this many (variety); maxSolutions = how few ways to win.
const STAND1_SPECS = [
  { name: 'Mossy Start', w: 4, h: 4, colors: 2, max: { square: 8, dot: 4, broken: 3 }, min: { square: 3, dot: 1 }, maxSolutions: 3 },
  { name: 'Twin Stars', w: 4, h: 4, colors: 2, max: { square: 5, star: 6, dot: 3, broken: 3 }, min: { star: 2 }, maxSolutions: 3 },
  { name: 'Three Colours', w: 4, h: 4, colors: 3, max: { square: 9, dot: 3, broken: 3 }, min: { square: 5 }, maxSolutions: 2 },
  { name: 'Wider Ground', w: 5, h: 5, colors: 2, max: { square: 9, star: 4, dot: 4, broken: 4 }, min: { square: 3, star: 2 }, maxSolutions: 2, minRegions: 4, minElements: 8 },
  { name: 'Starfall', w: 5, h: 5, colors: 3, max: { square: 5, star: 8, dot: 4, broken: 5 }, min: { star: 4 }, maxSolutions: 2, minRegions: 4, minElements: 8 },
  { name: 'Grove Keeper', w: 5, h: 5, colors: 3, max: { square: 10, star: 6, dot: 5, broken: 5 }, min: { square: 4, star: 2, dot: 2 }, maxSolutions: 1, minRegions: 5, minElements: 10 },
];
// Stand 2: shape blocks (The Witness's tetris pieces). Start small and fixed, then add colours,
// dots and finally pieces that may be turned.
const STAND2_SPECS = [
  { name: 'Fallen Log', w: 4, h: 4, max: { shape: 4, broken: 2 }, min: { shape: 2 }, maxSolutions: 2, minRegions: 3, minElements: 3, maxRegionArea: 6 },
  { name: 'Root Cellar', w: 4, h: 4, max: { shape: 5, dot: 2, broken: 2 }, min: { shape: 3 }, maxSolutions: 2, minRegions: 3, minElements: 5, maxRegionArea: 7 },
  { name: 'Burrow', w: 4, h: 4, colors: 2, max: { shape: 5, square: 4, broken: 2 }, min: { shape: 2, square: 2 }, maxSolutions: 1, minRegions: 3, minElements: 6, maxRegionArea: 7 },
  { name: 'Turning Leaves', w: 4, h: 4, max: { shape: 5, dot: 2, broken: 2 }, min: { shape: 3 }, maxSolutions: 2, minRegions: 3, minElements: 5, rotatable: 0.6, maxRegionArea: 7 },
  { name: 'Woodpile', w: 5, h: 5, colors: 2, max: { shape: 6, square: 4, dot: 3, broken: 3 }, min: { shape: 3, square: 2 }, maxSolutions: 1, minRegions: 4, minElements: 8, rotatable: 0.3, maxRegionArea: 8 },
  { name: 'Den Keeper', w: 5, h: 5, colors: 2, max: { shape: 7, square: 5, star: 4, dot: 3, broken: 2 }, min: { shape: 5, star: 2, dot: 1 }, maxSolutions: 1, minRegions: 5, minElements: 12, rotatable: 0.4, maxRegionArea: 8 },
];
// Stand 3: triangles. The line must run along exactly that many sides of the cell. Puzzles 1-2 teach
// the rule alone, 3-4 mix in a known rule, 5-6 are 6x6 with one answer each.
const STAND3_SPECS = [
  { name: 'Three Sides', w: 4, h: 4, max: { triangle: 6, broken: 2 }, min: { triangle: 4 }, maxSolutions: 2, minRegions: 2, minElements: 4 },
  { name: 'Counting Steps', w: 5, h: 5, max: { triangle: 9, broken: 3 }, min: { triangle: 6 }, maxSolutions: 1, minRegions: 2, minElements: 6 },
  { name: 'Twigs and Squares', w: 5, h: 5, colors: 2, max: { triangle: 8, square: 8, broken: 3 }, min: { triangle: 3, square: 3 }, maxSolutions: 1, minRegions: 3, minElements: 8 },
  { name: 'Lantern Stars', w: 5, h: 5, colors: 2, max: { triangle: 6, star: 6, dot: 2, broken: 2 }, min: { triangle: 3, star: 2 }, maxSolutions: 1, minRegions: 3, minElements: 8 },
  { name: 'Ferncount', w: 6, h: 6, colors: 2, max: { triangle: 8, square: 6, dot: 3, broken: 3 }, min: { triangle: 5, square: 3 }, maxSolutions: 1, minRegions: 4, minElements: 12 },
  { name: 'Hollow Keeper', w: 6, h: 6, colors: 2, max: { triangle: 8, square: 5, star: 4, shape: 4, dot: 2, broken: 2 }, min: { triangle: 5, star: 2, shape: 2 }, maxSolutions: 1, minRegions: 5, minElements: 14, maxRegionArea: 6 },
];
// Stand 4: symmetry. A twin line mirrors yours left-to-right; both must obey every rule and never meet.
const STAND4_SPECS = [
  { name: 'Mirror Pool', w: 4, h: 4, symmetry: true, max: { dot: 4, broken: 3 }, min: { dot: 2 }, maxSolutions: 2, minRegions: 2, minElements: 3 },
  { name: 'Twin Falls', w: 5, h: 4, symmetry: true, colors: 2, max: { square: 6, dot: 3, broken: 3 }, min: { square: 3 }, maxSolutions: 1, minRegions: 3, minElements: 5 },
  { name: 'Ledges', w: 6, h: 5, symmetry: true, max: { triangle: 6, dot: 2, broken: 3 }, min: { triangle: 3 }, maxSolutions: 1, minRegions: 3, minElements: 5 },
  { name: 'Spray and Stone', w: 6, h: 5, symmetry: true, colors: 2, max: { star: 6, square: 4, dot: 2, broken: 3 }, min: { star: 2 }, maxSolutions: 1, minRegions: 3, minElements: 6 },
  { name: 'Stone Steps', w: 6, h: 6, symmetry: true, colors: 2, max: { triangle: 6, square: 6, dot: 3, broken: 3 }, min: { triangle: 3, square: 2 }, maxSolutions: 1, minRegions: 4, minElements: 9 },
  { name: 'Falls Keeper', w: 6, h: 6, symmetry: true, colors: 2, max: { triangle: 5, square: 4, star: 4, shape: 3, dot: 2, broken: 2 }, min: { triangle: 2, star: 2, shape: 1 }, maxSolutions: 1, minRegions: 4, minElements: 10, maxRegionArea: 6 },
];
// Stand 5 (the finale): erasers. A Y cancels one mistake in its region. 1-2 teach it with squares and
// stars, 3-4 mix in triangles and shapes, 5-6 are 6x6 boards that bring the whole forest together.
const STAND5_SPECS = [
  { name: 'First Light', w: 4, h: 4, colors: 2, max: { eraser: 1, square: 6, broken: 4, dot: 1 }, min: { eraser: 1, square: 3 }, maxSolutions: 3, minRegions: 2, minElements: 5 },
  { name: 'Lupine Path', w: 4, h: 4, colors: 2, max: { eraser: 1, star: 4, square: 3, broken: 2 }, min: { eraser: 1, star: 2 }, maxSolutions: 1, minRegions: 2, minElements: 5 },
  { name: 'Paintbrush', w: 5, h: 5, max: { eraser: 2, triangle: 7, broken: 4, dot: 2 }, min: { eraser: 1, triangle: 4 }, maxSolutions: 2, minRegions: 3, minElements: 7 },
  { name: 'Ridge Stones', w: 5, h: 5, max: { eraser: 1, shape: 4, dot: 3, broken: 4 }, min: { eraser: 1, shape: 2 }, maxSolutions: 2, minRegions: 3, minElements: 7, maxRegionArea: 6 },
  { name: 'Snowfield', w: 6, h: 6, colors: 2, max: { eraser: 2, triangle: 10, square: 5, dot: 4, broken: 5 }, min: { eraser: 1, triangle: 4, square: 2 }, maxSolutions: 1, minRegions: 4, minElements: 12 },
  { name: 'Summit Keeper', w: 6, h: 6, symmetry: true, colors: 2, max: { eraser: 2, triangle: 6, square: 4, star: 2, dot: 2, broken: 3 }, min: { eraser: 2, triangle: 3, square: 2 }, maxSolutions: 1, minRegions: 4, minElements: 11 },
];
// ---- Gentle mode: the same five rules on small, introductory boards (3x3 and 4x4), one idea at a
// time, with a few more ways to win - a warm-up for the full game.
const G1 = { minRegions: 1, minElements: 2 };
const GENTLE1_SPECS = [
  { name: 'First Steps', w: 3, h: 3, max: { dot: 3 }, min: { dot: 2 }, maxSolutions: 4, ...G1 },
  { name: 'Two Colours', w: 3, h: 3, colors: 2, max: { square: 4 }, min: { square: 2 }, maxSolutions: 4, ...G1, minRegions: 2 },
  { name: 'Mind the Gap', w: 3, h: 3, max: { broken: 3, dot: 1 }, min: { broken: 2, dot: 1 }, maxSolutions: 3, ...G1, minElements: 3 },
  { name: 'Star Pair', w: 3, h: 3, colors: 2, max: { star: 4 }, min: { star: 2 }, maxSolutions: 4, ...G1, minRegions: 2 },
  { name: 'Soft Moss', w: 4, h: 4, colors: 2, max: { square: 4, dot: 2, broken: 1 }, min: { square: 2, dot: 1 }, maxSolutions: 3, minRegions: 2, minElements: 4 },
  { name: 'Moss Warden', w: 4, h: 4, colors: 2, max: { square: 3, star: 4, broken: 2 }, min: { square: 1, star: 2 }, maxSolutions: 3, minRegions: 2, minElements: 5 },
];
const GENTLE2_SPECS = [
  { name: 'One Block', w: 3, h: 3, max: { shape: 1 }, min: { shape: 1 }, maxSolutions: 4, minRegions: 2, minElements: 1, maxRegionArea: 4 },
  { name: 'Two Blocks', w: 3, h: 3, max: { shape: 2 }, min: { shape: 2 }, maxSolutions: 4, minRegions: 2, minElements: 2, maxRegionArea: 4 },
  { name: 'Log Pile', w: 4, h: 4, max: { shape: 2, broken: 2 }, min: { shape: 2 }, maxSolutions: 3, minRegions: 2, minElements: 3, maxRegionArea: 5 },
  { name: 'Mossy Blocks', w: 4, h: 4, colors: 2, max: { shape: 2, square: 2 }, min: { shape: 1, square: 2 }, maxSolutions: 3, minRegions: 2, minElements: 3, maxRegionArea: 5 },
  { name: 'A Turn', w: 4, h: 4, max: { shape: 2, broken: 1 }, min: { shape: 2 }, maxSolutions: 3, minRegions: 2, minElements: 2, rotatable: 1, maxRegionArea: 5 },
  { name: 'Den Door', w: 4, h: 4, max: { shape: 3, dot: 1 }, min: { shape: 2, dot: 1 }, maxSolutions: 3, minRegions: 2, minElements: 4, rotatable: 0.4, maxRegionArea: 6 },
];
const GENTLE3_SPECS = [
  { name: 'One Two Three', w: 3, h: 3, max: { triangle: 3 }, min: { triangle: 2 }, maxSolutions: 4, minRegions: 1, minElements: 2 },
  { name: 'Small Steps', w: 3, h: 3, max: { triangle: 4 }, min: { triangle: 3 }, maxSolutions: 3, minRegions: 1, minElements: 3 },
  { name: 'Twig Count', w: 4, h: 4, max: { triangle: 4, broken: 1 }, min: { triangle: 3 }, maxSolutions: 3, minRegions: 1, minElements: 4 },
  { name: 'Maple Squares', w: 4, h: 4, colors: 2, max: { triangle: 3, square: 2 }, min: { triangle: 2, square: 2 }, maxSolutions: 3, minRegions: 2, minElements: 4 },
  { name: 'Lantern Path', w: 4, h: 4, max: { triangle: 3, dot: 2 }, min: { triangle: 2, dot: 1 }, maxSolutions: 3, minRegions: 1, minElements: 4 },
  { name: 'Hollow Warden', w: 4, h: 4, colors: 2, max: { triangle: 4, star: 2 }, min: { triangle: 2, star: 2 }, maxSolutions: 3, minRegions: 2, minElements: 5 },
];
const GENTLE4_SPECS = [
  { name: 'Reflection', w: 4, h: 3, symmetry: true, max: { dot: 2 }, min: { dot: 1 }, maxSolutions: 4, minRegions: 1, minElements: 1 },
  { name: 'Mirror Dots', w: 4, h: 4, symmetry: true, max: { dot: 3 }, min: { dot: 2 }, maxSolutions: 3, minRegions: 1, minElements: 2 },
  { name: 'Still Water', w: 4, h: 4, symmetry: true, max: { broken: 3, dot: 1 }, min: { broken: 2 }, maxSolutions: 3, minRegions: 1, minElements: 3 },
  { name: 'Two Shores', w: 4, h: 4, symmetry: true, colors: 2, max: { square: 3 }, min: { square: 2 }, maxSolutions: 3, minRegions: 2, minElements: 2 },
  { name: 'Falling Steps', w: 5, h: 4, symmetry: true, max: { triangle: 3 }, min: { triangle: 2 }, maxSolutions: 3, minRegions: 1, minElements: 2 },
  { name: 'Pool Warden', w: 5, h: 4, symmetry: true, colors: 2, max: { square: 3, dot: 1 }, min: { square: 2, dot: 1 }, maxSolutions: 2, minRegions: 2, minElements: 3 },
];
const GENTLE5_SPECS = [
  { name: 'Clean Slate', w: 3, h: 3, colors: 2, max: { eraser: 1, square: 3 }, min: { eraser: 1, square: 3 }, maxSolutions: 4, minRegions: 1, minElements: 4 },
  { name: 'Lonely Star', w: 3, h: 3, colors: 2, max: { eraser: 1, star: 3 }, min: { eraser: 1, star: 1 }, maxSolutions: 4, minRegions: 1, minElements: 3 },
  { name: 'Ridge Squares', w: 4, h: 4, colors: 2, max: { eraser: 1, square: 6, broken: 2, dot: 1 }, min: { eraser: 1, square: 3 }, maxSolutions: 3, minRegions: 2, minElements: 5 },
  { name: 'Wrong Count', w: 4, h: 4, max: { eraser: 1, triangle: 3 }, min: { eraser: 1, triangle: 2 }, maxSolutions: 3, minRegions: 2, minElements: 3 },
  { name: 'Spare Block', w: 4, h: 4, max: { eraser: 1, shape: 2 }, min: { eraser: 1, shape: 1 }, maxSolutions: 3, minRegions: 2, minElements: 3, maxRegionArea: 5 },
  { name: 'Summit Warden', w: 4, h: 4, colors: 2, max: { eraser: 1, square: 3, star: 2 }, min: { eraser: 1, square: 2, star: 2 }, maxSolutions: 3, minRegions: 2, minElements: 5 },
];

// node scripts/gen-puzzles.mjs [stand] [index ...]  -> designs only those (handy for running in parallel)
// stand: 1-5 for the full game, g1-g5 for Gentle mode
const [standArg = '1', ...rest] = process.argv.slice(2);
const stand = String(standArg);
const SPECS = { 1: STAND1_SPECS, 2: STAND2_SPECS, 3: STAND3_SPECS, 4: STAND4_SPECS, 5: STAND5_SPECS,
  g1: GENTLE1_SPECS, g2: GENTLE2_SPECS, g3: GENTLE3_SPECS, g4: GENTLE4_SPECS, g5: GENTLE5_SPECS }[stand];
const only = rest.map(Number);
const out = SPECS.map((s, i) => [s, i]).filter(([, i]) => !only.length || only.includes(i))
  .map(([s, i]) => {
    const id = `${stand.startsWith('g') ? stand : 's' + stand}-${i + 1}`;
    if (!stand.startsWith('g')) return { id, name: s.name, ...design(s) };
    // Gentle boards have few symbols: when needed, allow a few more ways to win (never over 6) and
    // a broken edge or two, the gentlest way to close off extra routes
    for (let extra = 0; ; extra++) {
      const spec = { ...s, maxSolutions: Math.min(6, s.maxSolutions + extra), max: { ...s.max, broken: (s.max.broken || 0) + Math.floor(extra / 2) } };
      try { return { id, name: s.name, ...design(spec) }; }
      catch (e) { if (extra >= 7) throw e; }
    }
  });
console.log(JSON.stringify(out, null, 1));
