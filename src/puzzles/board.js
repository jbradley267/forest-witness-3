import { prepare, validate, edgeKey, nodeKey, mirrorNode } from './engine.js';
import { assetUrl } from '../config.js';

// Colours match the ForestWitness2 pedestal panels.
// 'yellow' is drawn a warm orange: it stands out much better on the pale green board
const PALETTE = { blue: '#4a7fb5', yellow: '#e67e22', green: '#1f4d2a', white: '#f4f2ea' };
const INK = '#16200f', PANEL = '#b8cdb0', FRAME = '#6b4a1f', PATH = '#fbf1cf', FAIL = '#d6503c', DOT = '#ecc95a';
const TWIN = '#8fd3e8';   // symmetry: the mirrored twin line (pale blue, like The Witness)

const oscarFace = new Image();
oscarFace.src = assetUrl('fw2/textures/oscar_face.png');
// The icon has margins around his head; find the head once (by transparency) so it fills the circle.
let faceCrop = null;
oscarFace.onload = () => {
  const w = oscarFace.naturalWidth, h = oscarFace.naturalHeight;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(oscarFace, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i + 3] > 40) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return;
  // fully opaque icon (no transparent margin): just zoom in on the middle instead
  if (x1 - x0 > w * 0.97 && y1 - y0 > h * 0.97) { const side = Math.min(w, h) * 0.6; faceCrop = { x: (w - side) / 2, y: (h - side) / 2, side }; return; }
  const side = Math.max(x1 - x0, y1 - y0) * 0.92;              // trim a little so the head fills the circle
  faceCrop = { x: (x0 + x1) / 2 - side / 2, y: (y0 + y1) / 2 - side / 2, side };
};

/** Board geometry in pixels for a canvas of `size`. */
function layout(p, size) {
  const margin = size * 0.17;
  const cell = (size - margin * 2) / Math.max(p.w, p.h);
  const ox = (size - cell * p.w) / 2, oy = (size - cell * p.h) / 2;
  return { cell, line: cell * 0.16, X: (x) => ox + x * cell, Y: (y) => oy + y * cell };
}

function star(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.55 : r;
    g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.closePath();
}

/** A shape block: little squares in the piece's pattern, centred in the cell; rotatable pieces are drawn tilted. */
function drawShape(g, cx, cy, cell, c) {
  const xs = c.blocks.map((b) => b[0]), ys = c.blocks.map((b) => b[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX + 1, maxY - minY + 1);
  const u = Math.min(cell * 0.2, (cell * 0.7) / span), gap = u * 0.14;
  g.save();
  g.translate(cx, cy);
  if (c.rotatable) g.rotate(-0.26);
  g.fillStyle = PALETTE[c.color] || c.color || PALETTE.yellow;
  for (const [bx, by] of c.blocks) {
    const x = (bx - (minX + maxX) / 2) * u, y = (by - (minY + maxY) / 2) * u;
    g.fillRect(x - u / 2 + gap / 2, y - u / 2 + gap / 2, u - gap, u - gap);
    g.strokeStyle = 'rgba(60, 30, 5, 0.45)'; g.lineWidth = Math.max(1, u * 0.06);   // a crisp darker edge
    g.strokeRect(x - u / 2 + gap / 2, y - u / 2 + gap / 2, u - gap, u - gap);
  }
  g.restore();
}

/**
 * Draw the whole board. state: { path: [[x,y]...], status: 'idle'|'drawing'|'fail'|'solved', errors, blink }
 */
export function drawBoard(g, size, p, state = {}) {
  prepare(p);
  const L = layout(p, size), { X, Y, cell, line } = L;
  g.clearRect(0, 0, size, size);
  g.fillStyle = FRAME; g.fillRect(0, 0, size, size);
  g.fillStyle = PANEL; g.fillRect(size * 0.04, size * 0.04, size * 0.92, size * 0.92);
  g.strokeStyle = '#7f9a76'; g.lineWidth = size * 0.006; g.strokeRect(size * 0.07, size * 0.07, size * 0.86, size * 0.86);

  // grid edges (broken edges drawn with a gap)
  g.lineCap = 'round'; g.strokeStyle = INK; g.lineWidth = line;
  for (let y = 0; y <= p.h; y++) for (let x = 0; x <= p.w; x++) {
    for (const [dx, dy, key] of [[1, 0, `h:${x},${y}`], [0, 1, `v:${x},${y}`]]) {
      if (x + dx > p.w || y + dy > p.h) continue;
      const x1 = X(x), y1 = Y(y), x2 = X(x + dx), y2 = Y(y + dy);
      g.beginPath();
      if (p._broken.has(key)) {
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, gap = cell * 0.18;
        g.moveTo(x1, y1); g.lineTo(mx - dx * gap, my - dy * gap);
        g.moveTo(mx + dx * gap, my + dy * gap); g.lineTo(x2, y2);
      } else { g.moveTo(x1, y1); g.lineTo(x2, y2); }
      g.stroke();
    }
  }
  // exit stub
  const [ex, ey, dir] = p.exit, d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dir];
  g.beginPath(); g.moveTo(X(ex), Y(ey)); g.lineTo(X(ex) + d[0] * cell * 0.32, Y(ey) + d[1] * cell * 0.32); g.stroke();
  if (p.symmetry) {   // the twin's exit stub, mirrored
    const [mx, my] = mirrorNode(p, [ex, ey]);
    g.beginPath(); g.moveTo(X(mx), Y(my)); g.lineTo(X(mx) + d[0] * cell * 0.32, Y(my) + d[1] * cell * 0.32); g.stroke();
  }

  const errorSet = new Set((state.errors || []).map((e) => (e.at && typeof e.at === 'object' ? `${e.at.x},${e.at.y}` : e.at)));
  const blinkOff = state.status === 'fail' && state.blink;

  // cell elements
  const erasedSet = new Set(state.status === 'solved' ? (state.erased || []).map((c) => `${c.x},${c.y}`) : []);
  for (const c of p.cells) {
    const cx = X(c.x + 0.5), cy = Y(c.y + 0.5);
    if (blinkOff && errorSet.has(`${c.x},${c.y}`)) continue;
    g.globalAlpha = erasedSet.has(`${c.x},${c.y}`) ? 0.25 : 1;     // once solved, cancelled pairs fade out
    g.fillStyle = PALETTE[c.color] || c.color;
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = cell * 0.025;
    if (c.type === 'square') {
      const s = cell * 0.26, r = s * 0.28;
      g.beginPath(); g.roundRect(cx - s / 2, cy - s / 2, s, s, r); g.fill(); g.stroke();
    } else if (c.type === 'shape') {
      drawShape(g, cx, cy, cell, c);
    } else if (c.type === 'triangle') {
      // 1-3 small orange triangles in a row: the number of this cell's sides the line must run along
      const tw = cell * 0.17, th = tw * 0.9, gap = tw * 0.35, n = c.count;
      g.fillStyle = '#e8862a';
      for (let k = 0; k < n; k++) {
        const tx = cx + (k - (n - 1) / 2) * (tw + gap);
        g.beginPath(); g.moveTo(tx, cy - th / 2); g.lineTo(tx + tw / 2, cy + th / 2); g.lineTo(tx - tw / 2, cy + th / 2); g.closePath(); g.fill();
      }
    } else if (c.type === 'eraser') {
      // The Witness's eraser: a white Y with three equal arms
      const r = cell * 0.17;
      g.strokeStyle = '#f4f1e6'; g.lineWidth = cell * 0.07; g.lineCap = 'round';
      g.beginPath();
      for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) { g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      g.stroke(); g.lineCap = 'butt';
    } else { star(g, cx, cy, cell * 0.19); g.fill(); g.stroke(); }
  }
  g.globalAlpha = 1;

  // the traced path
  const path = state.path || [];
  if (path.length) {
    g.strokeStyle = state.status === 'fail' ? FAIL : PATH;
    g.lineWidth = line * 0.82; g.lineJoin = 'round';
    if (state.status === 'solved') { g.shadowColor = '#ffd36a'; g.shadowBlur = cell * 0.25; }
    g.beginPath();
    path.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    if (state.status === 'solved') g.lineTo(X(ex) + d[0] * cell * 0.32, Y(ey) + d[1] * cell * 0.32);
    g.stroke();
    if (p.symmetry) {   // the twin line follows yours in the mirror
      const keep = g.strokeStyle;
      g.strokeStyle = state.status === 'fail' ? FAIL : TWIN;
      g.beginPath();
      path.forEach((q, i) => { const [x, y] = mirrorNode(p, q); if (i) g.lineTo(X(x), Y(y)); else g.moveTo(X(x), Y(y)); });
      if (state.status === 'solved') { const [mx, my] = mirrorNode(p, [ex, ey]); g.lineTo(X(mx) + d[0] * cell * 0.32, Y(my) + d[1] * cell * 0.32); }
      g.stroke();
      g.strokeStyle = keep;
    }
    g.shadowBlur = 0;
  }

  // dots (drawn over the path so you can see you passed them)
  for (const key of p._dots) {
    if (blinkOff && errorSet.has(key)) continue;
    let px, py;
    const [kind, rest] = key.split(':'), [x, y] = rest.split(',').map(Number);
    if (kind === 'n') { px = X(x); py = Y(y); }
    else if (kind === 'h') { px = X(x + 0.5); py = Y(y); }
    else { px = X(x); py = Y(y + 0.5); }
    // a bright gold hexagon with a dark outline, and a thin pale rim outside it so it stands out on the black line
    const hex = (r) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r); } g.closePath(); };
    const r = line * 0.66;
    hex(r); g.strokeStyle = 'rgba(244, 238, 214, 0.9)'; g.lineWidth = cell * 0.05; g.stroke();
    hex(r); g.fillStyle = '#ffcf3f'; g.fill(); g.strokeStyle = '#1b1306'; g.lineWidth = cell * 0.03; g.stroke();
  }

  // symmetry: the twin's start, a plain pale-blue circle (you always start from Oscar)
  if (p.symmetry) {
    const [tx, ty] = mirrorNode(p, p.start);
    g.fillStyle = path.length ? TWIN : '#d8eef4';
    g.beginPath(); g.arc(X(tx), Y(ty), line * 1.15, 0, Math.PI * 2); g.fill();
  }
  // start: Oscar's face (ForestWitness2 icon) in a ring
  const sx = X(p.start[0]), sy = Y(p.start[1]), sr = line * 1.15;
  g.fillStyle = path.length ? PATH : '#e9e1c8';
  g.beginPath(); g.arc(sx, sy, sr, 0, Math.PI * 2); g.fill();
  if (oscarFace.complete && oscarFace.naturalWidth) {
    const fr = sr;
    g.save(); g.beginPath(); g.arc(sx, sy, fr, 0, Math.PI * 2); g.clip();
    if (faceCrop) g.drawImage(oscarFace, faceCrop.x, faceCrop.y, faceCrop.side, faceCrop.side, sx - fr, sy - fr, fr * 2, fr * 2);
    else g.drawImage(oscarFace, sx - fr, sy - fr, fr * 2, fr * 2);
    g.restore();
    if (path.length) { g.strokeStyle = PATH; g.lineWidth = line * 0.22; g.beginPath(); g.arc(sx, sy, sr - line * 0.11, 0, Math.PI * 2); g.stroke(); }
  }
  return L;
}

/**
 * Interactive board on an HTML canvas: click Oscar to start, trace along the grid to the exit
 * (past the end of the exit stub), click or right-click to cancel.
 */
export class PuzzleBoard {
  constructor(canvas, { onSolved, onFail, onChange } = {}) {
    this.canvas = canvas;
    this.g = canvas.getContext('2d');
    this.handlers = { onSolved, onFail, onChange };
    this.state = { path: [], status: 'idle', errors: [] };
    canvas.addEventListener('pointerdown', (e) => this.down(e));
    canvas.addEventListener('pointermove', (e) => this.move(e));
    canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); this.cancel(); });
    oscarFace.addEventListener('load', () => this.draw());
  }

  setPuzzle(p) { this.p = prepare(p); this.cancel(); }

  grid(e) {
    const r = this.canvas.getBoundingClientRect(), size = this.canvas.width;
    const px = ((e.clientX - r.left) / r.width) * size, py = ((e.clientY - r.top) / r.height) * size;
    const L = layout(this.p, size);
    return { gx: (px - L.X(0)) / L.cell, gy: (py - L.Y(0)) / L.cell };
  }

  down(e) {
    if (!this.p || this.state.status === 'solved') return;
    if (e.button === 2) return;
    const { gx, gy } = this.grid(e);
    if (this.state.status === 'drawing') { this.cancel(); return; }
    if (Math.hypot(gx - this.p.start[0], gy - this.p.start[1]) < 0.45) {
      this.state = { path: [[...this.p.start]], status: 'drawing', errors: [] };
      this.draw();
    }
  }

  move(e) {
    if (this.state.status !== 'drawing') return;
    const { gx, gy } = this.grid(e), path = this.state.path;
    for (let guard = 0; guard < 12; guard++) {
      const [hx, hy] = path[path.length - 1];
      const dx = gx - hx, dy = gy - hy;
      // past the end of the exit stub -> finish
      const [ex, ey, dir] = this.p.exit;
      if (hx === ex && hy === ey) {
        const out = { up: -dy, down: dy, left: -dx, right: dx }[dir];
        if (out > 0.3) { this.finish(); return; }
      }
      let step = null;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 0.55) step = [hx + Math.sign(dx), hy];
      else if (Math.abs(dy) > 0.55) step = [hx, hy + Math.sign(dy)];
      if (!step) break;
      const prev = path[path.length - 2];
      if (prev && prev[0] === step[0] && prev[1] === step[1]) { path.pop(); continue; }        // back up
      if (step[0] < 0 || step[1] < 0 || step[0] > this.p.w || step[1] > this.p.h) break;
      if (this.p._broken.has(edgeKey([hx, hy], step))) break;
      if (path.some((q) => q[0] === step[0] && q[1] === step[1])) break;
      if (this.p.symmetry) {
        // the twin moves too: it may not hit either line, cross the middle onto itself, or use a broken edge
        const [mx, my] = mirrorNode(this.p, step), [mhx, mhy] = mirrorNode(this.p, [hx, hy]);
        if (mx === step[0] && my === step[1]) break;
        if (path.some((q) => q[0] === mx && q[1] === my)) break;
        if (path.some((q) => { const [a, b] = mirrorNode(this.p, q); return a === step[0] && b === step[1]; })) break;
        if (this.p._broken.has(edgeKey([mhx, mhy], [mx, my]))) break;
      }
      path.push(step);
    }
    this.draw();
  }

  finish() {
    const res = validate(this.p, this.state.path);
    if (res.ok) {
      this.state.status = 'solved'; this.state.erased = res.erased || [];
      this.draw();
      this.handlers.onSolved?.();
    } else {
      this.state.status = 'fail'; this.state.errors = res.errors;
      this.handlers.onFail?.();
      let n = 0;
      const blink = () => {
        if (this.state.status !== 'fail') return;
        this.state.blink = !this.state.blink; this.draw();
        if (++n < 6) setTimeout(blink, 180); else setTimeout(() => { if (this.state.status === 'fail') this.cancel(); }, 500);
      };
      blink();
    }
  }

  cancel() { this.state = { path: [], status: 'idle', errors: [] }; this.draw(); }

  /** For testing: trace a whole path at once. */
  trace(path) { this.state = { path: path.map((q) => [...q]), status: 'drawing', errors: [] }; this.finish(); }

  draw() {
    if (!this.p) return;
    drawBoard(this.g, this.canvas.width, this.p, this.state);
    this.handlers.onChange?.(this.state);
  }
}
