import { QUALITY } from './config.js';

/** Graphics chip name as the browser reports it (e.g. "Intel(R) UHD Graphics 620"). */
export function detectGpu() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch {
    return '';
  }
}

/** Integrated / software graphics get Lite. Intel Arc is a real graphics card, so it doesn't count. */
export const isIntegrated = (gpu) =>
  /intel|uhd|iris|hd graphics|swiftshader|llvmpipe|basic render|mali|adreno|powervr/i.test(gpu) && !/\barc\b/i.test(gpu);

const LEVELS = ['lite', 'medium', 'high'];
const K = { level: 'fw3:autoLevel', from: 'fw3:autoRaisedFrom', ceiling: 'fw3:autoCeiling', steps: 'fw3:autoSteps' };
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Forget everything Auto has learned (used when the player picks Auto again in the Inspector). */
export function resetAutoLearning() { for (const k of Object.values(K)) set(k, null); }

/**
 * ?q= or a saved choice wins; otherwise 'auto'. Auto starts from the level it learned on this computer
 * last time, or - first visit - a guess from the graphics chip's name (which browsers often blur for
 * privacy, so the guess can be too cautious; Auto corrects it by measuring).
 */
export function chooseQuality(params) {
  const gpu = detectGpu();
  const forced = params.get('q') || get('fw3:quality');
  if (forced && forced !== 'auto' && QUALITY[forced]) return { name: forced, auto: false, gpu };
  const guess = isIntegrated(gpu) ? 'lite' : 'medium';
  const learned = get(K.level);
  return { name: QUALITY[learned] ? learned : guess, auto: true, gpu, guess };
}

/**
 * Auto mode only: watches frame times after the grove has settled.
 * - Too slow (frames over ~30 ms, below ~33 fps): applies the next saving step, waits, measures again.
 * - Room to spare (frames under ~18 ms, above ~55 fps, for about 12 s with nothing turned down): it
 *   raises the preset one level (Lite -> Medium -> High). Presets are built as a grove loads, so the
 *   new level starts at the next grove or the next visit.
 * - If a raised level is slow, Auto first uses two of the usual savings (e.g. ambient occlusion,
 *   shadows). Only if it's still slow after those does it go back down - and then it never tries that
 *   level again on this computer. Once a raised level has run smoothly for a minute, it is kept.
 * What it learns is remembered, so each visit starts where things worked.
 */
export class AutoQuality {
  constructor(steps, { level = 'lite', onStep, onRaise, onRevert } = {}) {
    this.steps = steps;
    this.level = level;
    this.onStep = onStep; this.onRaise = onRaise; this.onRevert = onRevert;
    this.done = 0;
    this.t = 0; this.samples = []; this.fast = 0; this.smooth = 0;
    this.settleUntil = 5;          // seconds to ignore while shaders compile and textures upload
    this.pending = null;           // a level change waiting for the next grove
    const saved = parseInt(get(K.steps) || '0', 10);
    for (let i = 0; i < Math.min(saved, steps.length); i++) this.apply(false);
  }

  apply(announce = true) {
    const step = this.steps[this.done++];
    step.run();
    if (!this.pending) set(K.steps, String(this.done));
    if (announce) this.onStep?.(step.label);
  }

  get canRaise() {
    const i = LEVELS.indexOf(this.level), next = LEVELS[i + 1];
    if (!next || this.done || this.pending || get(K.from)) return false;     // trying a raise already, or turned down
    const ceiling = get(K.ceiling);
    return !(ceiling && LEVELS.indexOf(next) > LEVELS.indexOf(ceiling));
  }

  raise() {
    const next = LEVELS[LEVELS.indexOf(this.level) + 1];
    set(K.level, next); set(K.from, this.level); set(K.steps, null);
    this.pending = next;
    this.onRaise?.(next);
  }

  revert() {
    const back = get(K.from);
    set(K.level, back); set(K.ceiling, back); set(K.from, null); set(K.steps, null);
    this.pending = back;
    this.onRevert?.(back);
  }

  update(dt) {
    if (this.finished) return;
    this.t += dt;
    if (this.t < this.settleUntil) return;
    this.samples.push(dt * 1000);
    if (this.samples.length < 120) return;                       // ~4 s of frames
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples = [];
    if (avg > 30) {
      // a raised level gets two of the usual savings first; only if it's still slow after those does it go back down
      if (get(K.from) && !this.pending && this.done >= 2) this.revert();
      this.fast = 0;
      if (this.done < this.steps.length) { this.apply(); this.settleUntil = this.t + 2; }
      else this.finished = true;
      return;
    }
    // smooth: a raised level that has held up for about a minute is kept
    if (get(K.from) && !this.pending && ++this.smooth >= 15) set(K.from, null);
    if (avg < 18 && this.canRaise) { if (++this.fast >= 3) { this.raise(); } return; }
    this.fast = 0;
    if (avg < 22 && !get(K.from)) this.finished = true;          // smooth enough - stop checking
  }
}
