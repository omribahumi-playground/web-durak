import { SoundEvent } from '../net/protocol';

export type ExtendedSoundEvent =
  | SoundEvent
  | 'select'
  | 'deal'
  | 'trump'
  | 'shuffle'
  | 'hover'
  | 'clash'
  | 'endgame';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastHoverAt = 0;
  public enabled = true;

  private getCtx(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.ctx && !this.noiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public haptic(pattern: number | number[]): void {
    if (!this.enabled || typeof navigator === 'undefined') return;
    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore unsupported environments
    }
  }

  private noiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterFreq: number,
    q: number,
    gainPeak: number,
    filterType: BiquadFilterType = 'bandpass',
    endFreq?: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, startTime);
    if (endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq), startTime + duration);
    }
    filter.Q.setValueAtTime(q, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.008, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  private feltThump(
    ctx: AudioContext,
    startTime: number,
    startHz: number,
    endHz: number,
    duration: number,
    gainPeak: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endHz), startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  private chime(
    ctx: AudioContext,
    startTime: number,
    freq: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'triangle',
    endFreq?: number,
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainPeak, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  public play(event?: ExtendedSoundEvent): void {
    if (!event) return;
    const ctx = this.getCtx();
    if (!ctx) return;

    const now = ctx.currentTime;

    switch (event) {
      case 'hover': {
        const ms = performance.now();
        if (ms - this.lastHoverAt < 75) return;
        this.lastHoverAt = ms;
        this.noiseBurst(ctx, now, 0.018, 3400, 2.2, 0.018, 'bandpass');
        break;
      }
      case 'select': {
        this.noiseBurst(ctx, now, 0.024, 2800, 1.8, 0.035, 'bandpass');
        break;
      }
      case 'deal': {
        this.noiseBurst(ctx, now, 0.032, 3000, 1.1, 0.05, 'highpass');
        break;
      }
      case 'shuffle': {
        for (let i = 0; i < 7; i++) {
          const t = now + i * 0.034;
          this.noiseBurst(ctx, t, 0.024, 2100 + i * 160, 1.6, 0.055, 'bandpass');
        }
        this.feltThump(ctx, now + 0.25, 145, 62, 0.07, 0.09);
        break;
      }
      case 'play': {
        this.noiseBurst(ctx, now, 0.045, 2200, 1.4, 0.14, 'bandpass');
        this.feltThump(ctx, now, 155, 58, 0.085, 0.13);
        break;
      }
      case 'trump': {
        this.feltThump(ctx, now, 130, 48, 0.12, 0.16);
        this.noiseBurst(ctx, now, 0.05, 2100, 1.3, 0.14, 'bandpass');
        this.chime(ctx, now + 0.012, 587.33, 0.26, 0.055, 'sine');
        this.chime(ctx, now + 0.028, 880, 0.26, 0.04, 'sine');
        break;
      }
      case 'clash': {
        this.noiseBurst(ctx, now, 0.035, 3200, 1.8, 0.09, 'bandpass');
        this.chime(ctx, now + 0.01, 783.99, 0.16, 0.045, 'sine', 1046.5);
        break;
      }
      case 'defend': {
        this.noiseBurst(ctx, now, 0.034, 2400, 1.5, 0.12, 'bandpass');
        this.noiseBurst(ctx, now + 0.022, 0.038, 2900, 1.6, 0.11, 'bandpass');
        this.feltThump(ctx, now + 0.018, 170, 72, 0.075, 0.11);
        this.chime(ctx, now + 0.02, 440, 0.11, 0.07, 'triangle', 659.25);
        break;
      }
      case 'discard': {
        this.noiseBurst(ctx, now, 0.18, 900, 1.1, 0.11, 'bandpass', 2400);
        this.chime(ctx, now + 0.04, 440, 0.28, 0.055, 'triangle');
        this.chime(ctx, now + 0.07, 554.37, 0.28, 0.05, 'sine');
        this.chime(ctx, now + 0.1, 659.25, 0.28, 0.045, 'sine');
        break;
      }
      case 'take': {
        this.noiseBurst(ctx, now, 0.04, 1800, 1.3, 0.1, 'bandpass');
        this.noiseBurst(ctx, now + 0.048, 0.04, 1600, 1.3, 0.1, 'bandpass');
        this.noiseBurst(ctx, now + 0.096, 0.045, 1400, 1.2, 0.11, 'bandpass');
        this.feltThump(ctx, now + 0.02, 190, 98, 0.22, 0.12);
        break;
      }
      case 'pass': {
        this.feltThump(ctx, now, 175, 82, 0.045, 0.12);
        this.feltThump(ctx, now + 0.075, 155, 76, 0.045, 0.11);
        break;
      }
      case 'endgame': {
        this.chime(ctx, now, 196.0, 0.55, 0.06, 'triangle');
        this.chime(ctx, now + 0.06, 293.66, 0.55, 0.055, 'sine');
        this.chime(ctx, now + 0.12, 392.0, 0.6, 0.045, 'sine');
        break;
      }
      case 'win': {
        const notes = [523.25, 659.25, 783.99, 987.77, 1046.5];
        notes.forEach((freq, i) => {
          const t = now + i * 0.085;
          this.chime(ctx, t, freq, 0.36, 0.085, 'triangle');
          this.chime(ctx, t + 0.01, freq * 2, 0.32, 0.03, 'sine');
        });
        break;
      }
    }
  }
}

export const soundEngine = new SoundEngine();
