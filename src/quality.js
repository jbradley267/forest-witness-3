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

/** ?q= or a saved choice wins; otherwise 'auto' picks from the graphics chip. */
export function chooseQuality(params) {
  const gpu = detectGpu();
  const forced = params.get('q') || localStorage.getItem('fw3:quality');
  if (forced && forced !== 'auto' && QUALITY[forced]) return { name: forced, auto: false, gpu };
  return { name: isIntegrated(gpu) ? 'lite' : 'medium', auto: true, gpu };
}

/**
 * Auto mode only: watches frame times after the grove has settled. If frames take longer than
 * ~30 ms (below ~33 fps), it applies the next saving step, waits, and measures again; it stops
 * once frames are comfortably fast or there is nothing left to turn down. The number of steps
 * taken is remembered, so the next visit starts at the settings that worked.
 */
export class AutoQuality {
  constructor(steps, { onStep } = {}) {
    this.steps = steps;
    this.onStep = onStep;
    this.done = 0;
    this.t = 0; this.samples = [];
    this.settleUntil = 5;          // seconds to ignore while shaders compile and textures upload
    const saved = parseInt(localStorage.getItem('fw3:autoSteps') || '0', 10);
    for (let i = 0; i < Math.min(saved, steps.length); i++) this.apply(false);
  }

  apply(announce = true) {
    const step = this.steps[this.done++];
    step.run();
    localStorage.setItem('fw3:autoSteps', String(this.done));
    if (announce) this.onStep?.(step.label);
  }

  update(dt) {
    if (this.done >= this.steps.length || this.finished) return;
    this.t += dt;
    if (this.t < this.settleUntil) return;
    this.samples.push(dt * 1000);
    if (this.samples.length < 120) return;                       // ~4 s of frames
    const avg = this.samples.reduce((a, b) => a + b, 0) / this.samples.length;
    this.samples = [];
    if (avg > 30) { this.apply(); this.settleUntil = this.t + 2; }
    else if (avg < 22) this.finished = true;                     // smooth enough - stop checking
  }
}
