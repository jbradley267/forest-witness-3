// ForestWitness3 puzzle engine - pure logic, no graphics, so it also runs in Node for the checker.
//
// Grid of w x h cells; nodes are (x, y) with x 0..w, y 0..h, y = 0 at the TOP.
// A puzzle:
//   { id, w, h, start: [x, y], exit: [x, y, 'up'|'right'|'down'|'left'],
//     broken: ['h:x,y' | 'v:x,y'],   // h:x,y = edge (x,y)-(x+1,y); v:x,y = edge (x,y)-(x,y+1)
//     dots:   ['n:x,y' | 'h:x,y' | 'v:x,y'],   // on a node or on an edge
//     cells:  [{ x, y, type: 'square' | 'star', color }
//              | { x, y, type: 'shape', blocks: [[dx, dy], ...], rotatable?: true, color }
//              | { x, y, type: 'triangle', count: 1 | 2 | 3 }
//              | { x, y, type: 'eraser' }] }
// Rules (as in ForestWitness2):
//   - the line runs from start to exit along edges, never reusing a node or crossing a broken edge
//   - it must pass every dot
//   - squares of different colours must end up in different regions
//   - each star's region must hold exactly two elements of its colour (stars, squares and shapes)
//   - symmetry (p.symmetry = true): a twin line mirrors yours left-to-right, from the mirrored start
//     to the mirrored exit. The two lines may not meet. Every rule counts both lines.
//   - triangles: the line must run along exactly `count` of that cell's four sides
//   - shape blocks (The Witness's tetris pieces): the region holding them must be exactly the size of
//     all its shapes together and be tileable by them - same orientation as drawn, unless rotatable
//   - erasers (The Witness's Y): each one cancels exactly one element in its region that would
//     otherwise break a rule. An eraser with nothing wrong to cancel is itself a mistake.

export const edgeKey = (a, b) => {
  const [x1, y1] = a, [x2, y2] = b;
  if (y1 === y2) return `h:${Math.min(x1, x2)},${y1}`;
  return `v:${x1},${Math.min(y1, y2)}`;
};
export const nodeKey = ([x, y]) => `n:${x},${y}`;
/** Symmetry: where the twin line is when yours is at [x, y]. */
export const mirrorNode = (p, [x, y]) => [p.w - x, y];
export const mirrorPath = (p, path) => path.map((n) => mirrorNode(p, n));

// ---- shape blocks ---------------------------------------------------------------------------
/** Offsets moved so the first block (top row, leftmost) is at (0,0); sorted so equal shapes compare equal. */
function normalise(blocks) {
  const b = blocks.map(([x, y]) => [x, y]).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  const [ax, ay] = b[0];
  return b.map(([x, y]) => [x - ax, y - ay]);
}
/** All distinct orientations of a shape (1 if fixed, up to 4 if rotatable). */
export function orientations(shape) {
  const out = [], seen = new Set();
  let b = shape.blocks;
  for (let r = 0; r < (shape.rotatable ? 4 : 1); r++) {
    const n = normalise(b), k = JSON.stringify(n);
    if (!seen.has(k)) { seen.add(k); out.push(n); }
    b = b.map(([x, y]) => [-y, x]);
  }
  return out;
}
/**
 * Can these shapes exactly cover the region? region = array of cell indices (w wide).
 * Exact cover by backtracking: always fill the first empty cell (top row, leftmost).
 */
export function tiles(regionCells, shapes, w, h) {
  let area = 0;
  for (const s of shapes) area += s.blocks.length;
  if (area !== regionCells.length) return false;
  const free = new Uint8Array(w * h);
  for (const c of regionCells) free[c] = 1;
  const orients = shapes.map((s) => s._orients ??= orientations(s));
  const used = new Uint8Array(shapes.length);
  const order = [...regionCells].sort((a, b) => a - b);
  const place = (filled) => {
    if (filled === order.length) return true;
    let cell = -1;
    for (const c of order) if (free[c]) { cell = c; break; }
    const cx = cell % w, cy = (cell / w) | 0;
    const tried = new Set();
    for (let i = 0; i < shapes.length; i++) {
      if (used[i]) continue;
      for (const o of orients[i]) {
        const key = (orients[i].key ??= JSON.stringify(orients[i])) + '|' + JSON.stringify(o);
        if (tried.has(key)) continue;           // an identical piece (same turns allowed) already tried here
        tried.add(key);
        let ok = true;
        for (const [dx, dy] of o) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= w || y >= h || !free[y * w + x]) { ok = false; break; } }
        if (!ok) continue;
        for (const [dx, dy] of o) free[(cy + dy) * w + cx + dx] = 0;
        used[i] = 1;
        if (place(filled + o.length)) return true;
        used[i] = 0;
        for (const [dx, dy] of o) free[(cy + dy) * w + cx + dx] = 1;
      }
    }
    return false;
  };
  return place(0);
}

export function neighbours(p, [x, y]) {
  const out = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx > p.w || ny > p.h) continue;
    if (p._broken.has(edgeKey([x, y], [nx, ny]))) continue;
    out.push([nx, ny]);
  }
  return out;
}

/** Cache sets for speed (safe to call more than once). */
export function prepare(p) {
  if (p._ready) return p;
  p._broken = new Set(p.broken || []);
  p._dots = new Set(p.dots || []);
  p.cells = p.cells || [];
  p._ready = true;
  return p;
}

/** Split the cells into regions bounded by the path (and the grid edge). */
export function regions(p, pathEdges) {
  const id = new Array(p.w * p.h).fill(-1), list = [];
  for (let cy = 0; cy < p.h; cy++) {
    for (let cx = 0; cx < p.w; cx++) {
      if (id[cy * p.w + cx] !== -1) continue;
      const r = [], stack = [[cx, cy]];
      id[cy * p.w + cx] = list.length;
      while (stack.length) {
        const [x, y] = stack.pop();
        r.push([x, y]);
        const tryCell = (nx, ny, wall) => {
          if (nx < 0 || ny < 0 || nx >= p.w || ny >= p.h || id[ny * p.w + nx] !== -1 || pathEdges.has(wall)) return;
          id[ny * p.w + nx] = list.length; stack.push([nx, ny]);
        };
        tryCell(x + 1, y, `v:${x + 1},${y}`);
        tryCell(x - 1, y, `v:${x},${y}`);
        tryCell(x, y + 1, `h:${x},${y + 1}`);
        tryCell(x, y - 1, `h:${x},${y}`);
      }
      list.push(r);
    }
  }
  return { id, list };
}

/** Which of these elements break a rule in this region (erasers aside). sidesOf(triangle) = sides used. */
export function regionErrors(items, regionCells, w, h, sidesOf) {
  const errs = [];
  const sq = items.filter((c) => c.type === 'square');
  if (new Set(sq.map((c) => c.color)).size > 1) errs.push(...sq);
  for (const st of items) if (st.type === 'star' && items.filter((c) => c.type !== 'triangle' && c.color === st.color).length !== 2) errs.push(st);
  for (const t of items) if (t.type === 'triangle' && sidesOf(t) !== t.count) errs.push(t);
  const shapes = items.filter((c) => c.type === 'shape');
  if (shapes.length && !tiles(regionCells, shapes, w, h)) errs.push(...shapes);
  return errs;
}

/** One region, erasers included: { ok, errors, erased }. Each eraser cancels one element that is wrong. */
export function checkRegion(items, regionCells, w, h, sidesOf) {
  const erasers = items.filter((c) => c.type === 'eraser'), rest = items.filter((c) => c.type !== 'eraser');
  const errs = regionErrors(rest, regionCells, w, h, sidesOf);
  if (!erasers.length) return { ok: !errs.length, errors: errs, erased: [] };
  if (!errs.length) return { ok: false, errors: erasers, erased: [] };          // nothing for them to cancel
  const k = erasers.length, cand = [...new Set(errs)];
  let found = null;
  const choose = (from, chosen) => {
    if (found) return;
    if (chosen.length === k) {
      if (!regionErrors(rest.filter((c) => !chosen.includes(c)), regionCells, w, h, sidesOf).length) found = chosen.slice();
      return;
    }
    for (let i = from; i < cand.length; i++) { chosen.push(cand[i]); choose(i + 1, chosen); chosen.pop(); }
  };
  choose(0, []);
  return found ? { ok: true, errors: [], erased: [...found, ...erasers] } : { ok: false, errors: [...new Set([...errs, ...erasers])], erased: [] };
}

/**
 * Check a finished path (array of [x, y] nodes from start to exit).
 * Returns { ok, errors: [{ kind, at }] } - errors point at the elements that are wrong.
 */
export function validate(p, path) {
  prepare(p);
  const errors = [];
  const s = path[0], e = path[path.length - 1];
  if (s[0] !== p.start[0] || s[1] !== p.start[1] || e[0] !== p.exit[0] || e[1] !== p.exit[1]) return { ok: false, errors: [{ kind: 'ends' }] };
  const seen = new Set(), pathEdges = new Set();
  for (let i = 0; i < path.length; i++) {
    const k = nodeKey(path[i]);
    if (seen.has(k)) return { ok: false, errors: [{ kind: 'loop' }] };
    seen.add(k);
    if (i > 0) {
      const ek = edgeKey(path[i - 1], path[i]);
      if (Math.abs(path[i - 1][0] - path[i][0]) + Math.abs(path[i - 1][1] - path[i][1]) !== 1 || p._broken.has(ek)) return { ok: false, errors: [{ kind: 'edge' }] };
      pathEdges.add(ek);
    }
  }
  if (p.symmetry) {
    // the twin line: mirrored; it must not touch yours or cross a broken edge
    const twin = mirrorPath(p, path);
    for (let i = 0; i < twin.length; i++) {
      const k = nodeKey(twin[i]);
      if (seen.has(k)) return { ok: false, errors: [{ kind: 'collide' }] };
      if (i > 0) { const ek = edgeKey(twin[i - 1], twin[i]); if (p._broken.has(ek)) return { ok: false, errors: [{ kind: 'edge' }] }; }
    }
    for (let i = 0; i < twin.length; i++) { seen.add(nodeKey(twin[i])); if (i > 0) pathEdges.add(edgeKey(twin[i - 1], twin[i])); }
  }
  for (const d of p._dots) if (!(seen.has(d) || pathEdges.has(d))) errors.push({ kind: 'dot', at: d });
  const sidesOf = (c) => [`h:${c.x},${c.y}`, `h:${c.x},${c.y + 1}`, `v:${c.x},${c.y}`, `v:${c.x + 1},${c.y}`].filter((k) => pathEdges.has(k)).length;
  const { id, list } = regions(p, pathEdges);
  const inRegion = list.map(() => []);
  for (const c of p.cells) inRegion[id[c.y * p.w + c.x]].push(c);
  if (p.cells.some((c) => c.type === 'eraser')) {
    // with erasers, every rule is judged region by region
    const erased = [];
    inRegion.forEach((cells, r) => {
      const res = checkRegion(cells, list[r].map(([x, y]) => y * p.w + x), p.w, p.h, sidesOf);
      res.errors.forEach((c) => errors.push({ kind: c.type, at: c }));
      erased.push(...res.erased);
    });
    return { ok: errors.length === 0, errors, erased, regions: list, pathEdges };
  }
  for (const c of p.cells) if (c.type === 'triangle' && sidesOf(c) !== c.count) errors.push({ kind: 'triangle', at: c });
  inRegion.forEach((cells, r) => {
    const shapes = cells.filter((c) => c.type === 'shape');
    if (shapes.length && !tiles(list[r].map(([x, y]) => y * p.w + x), shapes, p.w, p.h)) shapes.forEach((c) => errors.push({ kind: 'shape', at: c }));
  });
  for (const cells of inRegion) {
    const squareColours = new Set(cells.filter((c) => c.type === 'square').map((c) => c.color));
    if (squareColours.size > 1) cells.filter((c) => c.type === 'square').forEach((c) => errors.push({ kind: 'square', at: c }));
    for (const star of cells.filter((c) => c.type === 'star')) {
      const same = cells.filter((c) => c.color === star.color).length;
      if (same !== 2) errors.push({ kind: 'star', at: star });
    }
  }
  return { ok: errors.length === 0, errors, regions: list, pathEdges };
}

/** Count solutions (stops at `limit`). Returns { count, first }. */
export function solve(p, limit = 50) {
  prepare(p);
  let count = 0, first = null;
  const path = [p.start];
  const visited = new Set([nodeKey(p.start)]);
  const step = () => {
    if (count >= limit) return;
    const head = path[path.length - 1];
    if (head[0] === p.exit[0] && head[1] === p.exit[1]) {
      if (validate(p, path).ok) { count++; if (!first) first = path.map((q) => [...q]); }
      return;
    }
    for (const n of neighbours(p, head)) {
      const k = nodeKey(n);
      if (visited.has(k)) continue;
      visited.add(k); path.push(n);
      step();
      path.pop(); visited.delete(k);
    }
  };
  step();
  return { count, first };
}

// ---------------------------------------------------------------------------------------------
// Fast solver: the same rules, but on plain number arrays so a 5x5 board (about 1.3 million
// possible routes) is checked in about a second. Used by the puzzle checker and the designer.
// ---------------------------------------------------------------------------------------------
const COLOR_IDS = {};
const colorId = (c) => (COLOR_IDS[c] ??= Object.keys(COLOR_IDS).length);

export function compile(p) {
  prepare(p);
  const W = p.w + 1, H = p.h + 1, N = W * H;
  const nid = (x, y) => y * W + x;
  const edgeIdOf = new Map();                  // 'h:x,y' / 'v:x,y' -> index
  let E = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x < p.w) edgeIdOf.set(`h:${x},${y}`, E++);
    if (y < p.h) edgeIdOf.set(`v:${x},${y}`, E++);
  }
  const adj = [];                              // per node: [neighbourNode, edgeId, ...]
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const list = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const k = edgeKey([x, y], [nx, ny]);
      if (p._broken.has(k)) continue;
      list.push(nid(nx, ny), edgeIdOf.get(k));
    }
    adj.push(Int32Array.from(list));
  }
  const nodeDot = new Uint8Array(N), edgeDot = new Uint8Array(E);
  let totalDots = 0;
  for (const d of p._dots) {
    totalDots++;
    if (d.startsWith('n:')) { const [x, y] = d.slice(2).split(',').map(Number); nodeDot[nid(x, y)] = 1; }
    else edgeDot[edgeIdOf.get(d)] = 1;
  }
  const C = p.w * p.h;
  const cellNb = [];                           // per cell: [neighbourCell, wallEdgeId, ...]
  for (let cy = 0; cy < p.h; cy++) for (let cx = 0; cx < p.w; cx++) {
    const l = [];
    if (cx + 1 < p.w) l.push(cy * p.w + cx + 1, edgeIdOf.get(`v:${cx + 1},${cy}`));
    if (cx > 0) l.push(cy * p.w + cx - 1, edgeIdOf.get(`v:${cx},${cy}`));
    if (cy + 1 < p.h) l.push((cy + 1) * p.w + cx, edgeIdOf.get(`h:${cx},${cy + 1}`));
    if (cy > 0) l.push((cy - 1) * p.w + cx, edgeIdOf.get(`h:${cx},${cy}`));
    cellNb.push(Int32Array.from(l));
  }
  const cellType = new Int8Array(C).fill(-1), cellColor = new Int8Array(C).fill(-1);   // 0 square, 1 star, 2 shape, 3 triangle
  const triCount = new Int8Array(C).fill(-1);
  const edgeCells = Array.from({ length: E }, () => []);   // the (1 or 2) cells each edge borders
  const cellCorners = [];                                  // the 4 corner nodes of each cell
  for (let cy = 0; cy < p.h; cy++) for (let cx = 0; cx < p.w; cx++) {
    const c = cy * p.w + cx;
    for (const k of [`h:${cx},${cy}`, `h:${cx},${cy + 1}`, `v:${cx},${cy}`, `v:${cx + 1},${cy}`]) edgeCells[edgeIdOf.get(k)].push(c);
    cellCorners.push(Int32Array.of(nid(cx, cy), nid(cx + 1, cy), nid(cx, cy + 1), nid(cx + 1, cy + 1)));
  }
  const border = new Uint8Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x === 0 || y === 0 || x === W - 1 || y === H - 1) border[nid(x, y)] = 1;
  const nodeOf = new Int32Array(E * 2);                    // each edge's two end nodes
  for (const [k, e] of edgeIdOf) {
    const [t, xy] = k.split(':'); const [x, y] = xy.split(',').map(Number);
    nodeOf[e * 2] = nid(x, y); nodeOf[e * 2 + 1] = t === 'h' ? nid(x + 1, y) : nid(x, y + 1);
  }
  const grid4 = [];                                        // every grid neighbour (broken or not)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const l = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H) l.push(nid(nx, ny)); }
    grid4.push(Int32Array.from(l));
  }
  const cellShape = new Array(C).fill(null), cellObj = new Array(C).fill(null);
  for (const c of p.cells) {
    const i = c.y * p.w + c.x;
    cellType[i] = c.type === 'square' ? 0 : c.type === 'star' ? 1 : c.type === 'shape' ? 2 : c.type === 'eraser' ? 4 : 3;
    cellColor[i] = c.type === 'triangle' || c.type === 'eraser' ? -1 : colorId(c.color || 'yellow');
    cellObj[i] = c;   // triangles have no colour (stars ignore them)
    if (c.type === 'shape') cellShape[i] = c;
    if (c.type === 'triangle') triCount[i] = c.count;
  }
  // symmetry: each node's and edge's mirror image (left <-> right)
  const mir = new Int32Array(N), mirE = new Int32Array(E), brokenE = new Uint8Array(E);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mir[nid(x, y)] = nid(p.w - x, y);
  for (const [k, e] of edgeIdOf) {
    const [t, xy] = k.split(':'); const [x, y] = xy.split(',').map(Number);
    mirE[e] = t === 'h' ? edgeIdOf.get(`h:${p.w - 1 - x},${y}`) : edgeIdOf.get(`v:${p.w - x},${y}`);
    if (p._broken.has(k)) brokenE[e] = 1;
  }
  const edgeDotList = [];
  for (let e = 0; e < E; e++) if (edgeDot[e]) edgeDotList.push(e);
  const nodeDotList = [];
  for (let n = 0; n < N; n++) if (nodeDot[n]) nodeDotList.push(n);
  return { sym: !!p.symmetry, mir, mirE, brokenE, w: p.w, h: p.h, W, N, E, C, adj, nodeDot, edgeDot, totalDots, cellNb, cellType, cellColor, cellShape, cellObj, hasEraser: p.cells.some((c) => c.type === 'eraser'), erasers: p.cells.filter((c) => c.type === 'eraser').length, triCount, edgeCells, cellCorners, border, nodeOf, grid4, edgeDotList, nodeDotList,
    hasTri: triCount.some((t) => t >= 0), start: nid(p.start[0], p.start[1]), exit: nid(p.exit[0], p.exit[1]), hasCells: p.cells.length > 0 };
}

/**
 * Count solutions (up to `limit`) by trying every path - with early cut-offs so 6x6 boards stay quick:
 *  - triangles: stop as soon as a cell has more sides used than its count
 *  - whenever the line touches the edge of the board or its own earlier path, it may have shut off part
 *    of the board. Then: can the exit (and every missed dot) still be reached? And every area that is
 *    now sealed for good is checked against the rules straight away, instead of at the very end.
 */
export function solveFast(p, limit = 50) {
  const g = compile(p);
  const visited = new Uint8Array(g.N), onPath = new Uint8Array(g.E);
  const region = new Int32Array(g.C), stack = new Int32Array(g.C), counts = new Int32Array(16);
  const triUsed = new Int8Array(g.C);
  let overN = 0;                                         // triangles currently over their count
  const reach = new Uint8Array(g.N), nstack = new Int32Array(g.N);
  const route = [g.start];
  let count = 0, first = null, dots = g.nodeDot[g.start];
  if (g.sym) dots += g.nodeDot[g.mir[g.start]];
  const found = [];                                     // the first few solutions (the designer uses them)

  /** check areas; with `finalOnly`, only those no remaining path can still change */
  const regionsOk = (finalOnly) => {
    if (!g.hasCells) return true;
    region.fill(-1);
    let rid = 0;
    for (let s = 0; s < g.C; s++) {
      if (region[s] !== -1) continue;
      let sp = 0, sqColor = -1, members = 0, shapeArea = 0, bad = false, open = false, hasE = false;
      stack[sp++] = s; region[s] = rid;
      counts.fill(0);
      const cellsInRegion = [], all = [];
      while (sp) {
        const c = stack[--sp];
        all.push(c);
        if (finalOnly && !open) { const k = g.cellCorners[c]; for (let j = 0; j < 4; j++) if (reach[k[j]]) { open = true; break; } }
        const t = g.cellType[c];
        if (t === 2) shapeArea += g.cellShape[c].blocks.length;
        if (t === 4) hasE = true;
        else if (t === 3) { if (triUsed[c] !== g.triCount[c]) bad = true; }
        else if (t >= 0) {
          cellsInRegion.push(c);
          counts[g.cellColor[c]]++;
          if (t === 0) {
            if (sqColor === -1) sqColor = g.cellColor[c];
            else if (sqColor !== g.cellColor[c]) bad = true;
          }
        }
        const nb = g.cellNb[c];
        for (let i = 0; i < nb.length; i += 2) {
          const n = nb[i];
          if (region[n] !== -1 || onPath[nb[i + 1]]) continue;
          region[n] = rid; stack[sp++] = n;
        }
        members++;
      }
      rid++;
      if (finalOnly && open) continue;               // still open: the path may yet split it
      if (hasE) {                                    // erasers: the slower, careful check for this region
        const items = all.map((c) => g.cellObj[c]).filter(Boolean);
        if (!checkRegion(items, all, g.w, g.h, (q) => triUsed[q.y * g.w + q.x]).ok) return false;
        continue;
      }
      if (bad) return false;
      for (const c of cellsInRegion) if (g.cellType[c] === 1 && counts[g.cellColor[c]] !== 2) return false;
      if (shapeArea) {
        if (shapeArea !== members) return false;
        if (!tiles(all, cellsInRegion.filter((c) => g.cellType[c] === 2).map((c) => g.cellShape[c]), g.w, g.h)) return false;
      }
    }
    return true;
  };

  /** after touching the board edge or the old path: is the rest still possible? */
  const stillPossible = (head) => {
    reach.fill(0);
    let sp = 0;
    const a0 = g.adj[head];
    const free = (n) => !visited[n] && !reach[n] && !(g.sym && (g.mir[n] === n || visited[g.mir[n]]));
    for (let i = 0; i < a0.length; i += 2) { const n = a0[i]; if (free(n)) { reach[n] = 1; nstack[sp++] = n; } }
    while (sp) {
      const n = nstack[--sp], a = g.adj[n];
      for (let i = 0; i < a.length; i += 2) { const m = a[i]; if (free(m)) { reach[m] = 1; nstack[sp++] = m; } }
    }
    if (!reach[g.exit]) return false;
    if (g.sym) {
      // the twin can go wherever yours can, mirrored
      for (let n = 0; n < g.N; n++) if (reach[n] === 1) reach[g.mir[n]] |= 2;
    }
    const isHead = (n) => n === head || (g.sym && n === g.mir[head]);
    for (const n of g.nodeDotList) if (!visited[n] && !reach[n]) return false;
    for (const e of g.edgeDotList) {
      if (onPath[e]) continue;
      const a = g.nodeOf[e * 2], b = g.nodeOf[e * 2 + 1];
      if (!((reach[a] || isHead(a)) && (reach[b] || isHead(b)))) return false;
    }
    return regionsOk(true);
  };

  const touches = (n, from) => {
    if (g.border[n]) return true;
    const k = g.grid4[n];
    for (let i = 0; i < k.length; i++) if (k[i] !== from && visited[k[i]]) return true;
    if (g.sym) { const mk = g.grid4[g.mir[n]]; for (let i = 0; i < mk.length; i++) if (visited[mk[i]] && mk[i] !== g.mir[n]) return true; }
    return false;
  };

  const step = (node, from) => {
    if (count >= limit) return;
    if (node === g.exit) {
      if (dots === g.totalDots && regionsOk(false)) { count++; if (!first) first = route.slice(); if (found.length < 4) found.push(route.slice()); }
      return;
    }
    if (from >= 0 && touches(node, from) && !stillPossible(node)) return;
    const a = g.adj[node];
    for (let i = 0; i < a.length; i += 2) {
      const n = a[i], e = a[i + 1];
      if (visited[n]) continue;
      // symmetry: the twin steps to the mirror node along the mirror edge, at the same time
      const m = g.sym ? g.mir[n] : -1, me = g.sym ? g.mirE[e] : -1;
      if (g.sym && (m === n || visited[m] || g.brokenE[me] || me === e)) continue;
      let over = false;
      // each eraser can cancel one triangle at most: stop once more triangles are over than there are erasers
      const bump = (edge, d) => {
        for (const c of g.edgeCells[edge]) {
          if (g.triCount[c] < 0) continue;
          const was = triUsed[c] > g.triCount[c];
          triUsed[c] += d;
          const now = triUsed[c] > g.triCount[c];
          if (now !== was) overN += now ? 1 : -1;
        }
        if (overN > g.erasers) over = true;
      };
      if (g.hasTri) { bump(e, 1); if (g.sym) bump(me, 1); }
      if (!over) {
        visited[n] = 1; onPath[e] = 1; route.push(n);
        let add = g.nodeDot[n] + g.edgeDot[e];
        if (g.sym) { visited[m] = 1; onPath[me] = 1; add += g.nodeDot[m] + g.edgeDot[me]; }
        dots += add;
        step(n, node);
        dots -= add;
        visited[n] = 0; onPath[e] = 0; route.pop();
        if (g.sym) { visited[m] = 0; onPath[me] = 0; }
      }
      if (g.hasTri) { over = false; bump(e, -1); if (g.sym) bump(me, -1); }
    }
  };
  visited[g.start] = 1;
  if (g.sym) { if (g.mir[g.start] === g.start) return { count: 0, first: null, solutions: [] }; visited[g.mir[g.start]] = 1; }
  step(g.start, -1);
  const toXY = (i) => [i % g.W, Math.floor(i / g.W)];
  return { count, first: first && first.map(toXY), solutions: found.map((r) => r.map(toXY)) };
}
