import { assetUrl, AUDIO } from '../config.js';

/** Sound effects: ForestWitness2's sniff and bark recordings, plus small synthesized cues. */
export class Sfx {
  constructor() {
    this.files = {};
    for (const k of ['sniff', 'bark', 'barks']) {
      const a = new Audio(assetUrl(AUDIO[k]));
      a.preload = 'auto'; a.volume = k === 'sniff' ? 0.3 : 0.55;           // the sniff recording is loud
      // missing file (e.g. the new barks not copied in yet): fall back to ForestWitness2's bark
      if (k !== 'sniff') a.addEventListener('error', () => { a.src = assetUrl(AUDIO.fallbackBark); }, { once: true });
      this.files[k] = a;
    }
    this.ctx = null;
    const unlock = () => { this.ctx ??= new (window.AudioContext || window.webkitAudioContext)(); this.ctx.resume?.(); };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  play(name) {
    const a = this.files[name];
    if (!a || this.muted) return;
    try { a.currentTime = 0; a.play().catch(() => {}); } catch { /* ignore */ }
  }

  tone(freqs, { type = 'triangle', gap = 0.11, length = 1.2, volume = 0.1 } = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    freqs.forEach((f, i) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, now + i * gap);
      g.gain.linearRampToValueAtTime(volume, now + i * gap + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * gap + length);
      o.connect(g).connect(this.ctx.destination);
      o.start(now + i * gap); o.stop(now + i * gap + length + 0.1);
    });
  }

  solved() { this.tone([523.25, 659.25, 783.99, 1046.5]); }
  standComplete() { this.tone([392, 523.25, 659.25, 783.99, 1046.5, 1318.5], { gap: 0.14, length: 2.2 }); }
  fail() { this.tone([196, 185], { type: 'sawtooth', gap: 0.12, length: 0.3, volume: 0.05 }); }

  rumble(seconds = 3.5) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * (i / len));
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 140;
    const g = ctx.createGain(); g.gain.value = 0.6;
    src.connect(f).connect(g).connect(ctx.destination);
    src.start();
  }

  /** Rising air rush as something bursts out of the ground. */
  whoosh(seconds = 1.6) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * seconds), t0 = ctx.currentTime;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.4;
    f.frequency.setValueAtTime(220, t0);
    f.frequency.exponentialRampToValueAtTime(2400, t0 + seconds * 0.55);
    f.frequency.exponentialRampToValueAtTime(600, t0 + seconds);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.5, t0 + seconds * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t0); src.stop(t0 + seconds);
  }
}
