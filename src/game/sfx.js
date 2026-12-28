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
    // FW2's long, excited barking: loaded whole, so any stretch of it can be played (see barkRun)
    const fetchSound = (path) => fetch(assetUrl(path)).then((r) => (r.ok && !/text\/html/.test(r.headers.get('content-type') || '') ? r.arrayBuffer() : null)).catch(() => null);
    this.longData = fetchSound(AUDIO.barkLong).then((d) => d || fetchSound(AUDIO.barkLong.replace(/\.mp3$/, '.wav')));   // the small MP3, or the original WAV
    this.longBuf = null; this.longRun = null;
    // a recorded sneeze, if public/assets/audio/dog_sneeze.wav is there; otherwise a made-up one
    this.sneezeFile = new Audio(assetUrl('audio/dog_sneeze.wav'));
    this.sneezeFile.preload = 'auto'; this.sneezeFile.volume = 0.6; this.haveSneeze = true;
    this.sneezeFile.addEventListener('error', () => { this.haveSneeze = false; }, { once: true });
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

  /**
   * A run of excited barking, about `seconds` long: a random stretch of the long recording that
   * fades in quickly and fades out at the end, so it never sounds like the same clip twice.
   * Without the recording, the five barks play instead.
   */
  barkRun(seconds = 7, volume = 0.6) {
    if (this.muted) return;
    if (!this.ctx) { this.play('barks'); return; }
    const ctx = this.ctx;
    const go = (buf) => {
      if (!buf || !(buf.duration > seconds)) { this.play('barks'); return; }
      try { this.longRun?.stop(); } catch { /* already stopped */ }
      const src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime;
      const fadeOut = Math.min(2, seconds * 0.3);
      src.buffer = buf;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(volume, t + 0.15);
      g.gain.setValueAtTime(volume, t + seconds - fadeOut);
      g.gain.linearRampToValueAtTime(0, t + seconds);
      src.connect(g).connect(ctx.destination);
      src.start(t, Math.random() * (buf.duration - seconds), seconds);
      this.longRun = src;
    };
    if (this.longBuf) { go(this.longBuf); return; }
    this.longData.then((data) => (data ? ctx.decodeAudioData(data.slice(0)) : null))
      .then((buf) => { this.longBuf = buf; go(buf); }).catch(() => this.play('barks'));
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

  /** A dog's sneeze: a short breathy 'ah-' then a sharp 'choo' (Oscar, after a wrong sniff). */
  sneeze() {
    if (this.muted) return;
    if (this.haveSneeze && this.sneezeFile.readyState >= 2) { try { this.sneezeFile.currentTime = 0; this.sneezeFile.play().catch(() => {}); return; } catch { /* fall through */ } }
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime;
    const burst = (start, len, f0, f1, q, peak, attack) => {
      const n = Math.floor(ctx.sampleRate * len), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(f0, t0 + start); f.frequency.exponentialRampToValueAtTime(f1, t0 + start + len);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0 + start);
      g.gain.exponentialRampToValueAtTime(peak, t0 + start + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + len);
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(t0 + start); src.stop(t0 + start + len);
    };
    burst(0, 0.32, 700, 1500, 1.2, 0.18, 0.26);       // 'ah-': a quick breath in, rising
    burst(0.36, 0.2, 3200, 1400, 0.9, 0.9, 0.008);    // 'choo!': a sharp burst out
    burst(0.37, 0.14, 900, 500, 1.5, 0.35, 0.01);     // body to the burst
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
