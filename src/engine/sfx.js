const PENTATONIC = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

/**
 * $0 procedural Web Audio SFX engine (zero audio asset files).
 */
export class SoundEffects {
  constructor() {
    this.ctx = null;
    this.enabled = localStorage.getItem('kas_sound_enabled') !== 'false';
    this.noteIdx = 0;
  }

  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(val) {
    this.enabled = Boolean(val);
    localStorage.setItem('kas_sound_enabled', String(this.enabled));
    if (this.enabled) this.unlock();
  }

  playTone({ freqStart, freqEnd = freqStart, duration = 0.09, type = 'sine', gainPeak = 0.08, delay = 0 }) {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  swatchTap() {
    const freq = PENTATONIC[this.noteIdx % PENTATONIC.length];
    this.noteIdx++;
    this.playTone({ freqStart: freq, duration: 0.11, type: 'sine', gainPeak: 0.08 });
  }

  bucketFill() {
    this.playTone({ freqStart: 240, freqEnd: 620, duration: 0.1, type: 'sine', gainPeak: 0.09 });
  }

  sparkle() {
    [659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playTone({ freqStart: f, duration: 0.09, type: 'triangle', gainPeak: 0.06, delay: idx * 0.045 });
    });
  }

  undoBoing() {
    this.playTone({ freqStart: 440, freqEnd: 220, duration: 0.12, type: 'sine', gainPeak: 0.08 });
  }

  celebrateSave() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playTone({ freqStart: f, duration: 0.18, type: 'triangle', gainPeak: 0.08, delay: idx * 0.08 });
    });
  }
}
