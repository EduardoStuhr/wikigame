const MUTE_KEY = 'wikirace_br_muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean;

  constructor() {
    let saved = false;
    try {
      saved = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      saved = false;
    }
    this.muted = saved;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(freq: number, durationSec: number, gainPeak = 0.06, type: OscillatorType = 'sine', delaySec = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playTick(): void {
    this.playTone(520, 0.08, 0.05, 'triangle');
  }

  public playGo(): void {
    this.playTone(660, 0.14, 0.07, 'triangle', 0);
    this.playTone(880, 0.22, 0.07, 'triangle', 0.08);
  }

  public playNavigate(): void {
    this.playTone(420, 0.05, 0.03, 'sine');
  }

  public playRivalAlert(): void {
    this.playTone(740, 0.12, 0.06, 'sine', 0);
    this.playTone(587, 0.16, 0.06, 'sine', 0.12);
  }

  public playVictory(): void {
    this.playTone(523.25, 0.16, 0.07, 'triangle', 0);
    this.playTone(659.25, 0.16, 0.07, 'triangle', 0.1);
    this.playTone(783.99, 0.24, 0.08, 'triangle', 0.2);
    this.playTone(1046.5, 0.38, 0.08, 'triangle', 0.32);
  }
}

export const soundEngine = new SoundEngine();
