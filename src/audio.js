import { assetUrl } from './config.js';

/**
 * Looping ambience (ForestWitness2's birdsong for now). Browsers only allow sound after the
 * player interacts, so it starts on the first click or key press. Missing files fail quietly.
 */
// The birdsong recording is loud, so the slider's full range only reaches a quarter of full volume,
// on a curve (ears hear loudness that way), giving fine control at the quiet end.
const MAX = 0.25;
const KEY = 'forestwitness3:birdsong';

export class Ambience {
  constructor(path, level = 0.5) {
    this.el = new Audio(assetUrl(path));
    this.el.loop = true;
    const saved = parseFloat(localStorage.getItem(KEY));
    this.volume = Number.isFinite(saved) ? saved : level;
    const start = () => {
      this.el.play().catch(() => console.warn(`[audio] could not play ${path}`));
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('keydown', start);
    };
    window.addEventListener('pointerdown', start);
    window.addEventListener('keydown', start);
  }
  /** slider level 0..1 (remembered between visits) */
  get volume() { return this.level; }
  set volume(v) {
    this.level = Math.min(1, Math.max(0, v));
    this.el.volume = MAX * this.level * this.level;
    localStorage.setItem(KEY, String(this.level));
  }
}
