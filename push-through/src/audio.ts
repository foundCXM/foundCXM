/**
 * Self-contained Web Audio API ambient loop for Push Through.
 * Warm, slow, quiet, no drums — starts on first user gesture and fades in over 3 seconds.
 */
export class AmbientAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noteTimer: number | null = null;
  private started = false;
  private muted = false;
  private destroyed = false;

  // Target quiet master volume for calm, unobtrusive listening
  private readonly targetGain = 0.22;
  private readonly fadeInSeconds = 3.0;

  // Warm D major9 / pentatonic frequencies for slow generative shimmer notes
  private readonly shimmerNotes = [
    293.66, // D4
    329.63, // E4
    369.99, // F#4
    440.0,  // A4
    493.88, // B4
    587.33, // D5
    659.25, // E5
  ];
  private noteIndex = 0;

  constructor(initialMuted = false) {
    this.muted = initialMuted;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  isStarted(): boolean {
    return this.started;
  }

  /**
   * Call inside the first user pointer/key gesture to unlock AudioContext
   * and fade the warm ambient loop in smoothly over 3 seconds.
   */
  startOnGesture(): void {
    if (this.destroyed) return;
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended' && !this.muted) {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      typeof window !== 'undefined'
        ? (window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
        : undefined;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      this.started = true;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;

      // Master gain controls mute and the 3-second initial fade-in
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.connect(ctx.destination);
      this.masterGain = master;

      // Warm low-pass filter on the whole ambient bus to keep everything velvety
      const busFilter = ctx.createBiquadFilter();
      busFilter.type = 'lowpass';
      busFilter.frequency.setValueAtTime(420, now);
      busFilter.Q.setValueAtTime(0.6, now);
      busFilter.connect(master);

      // Slow breathing LFO modulating the bus filter cutoff (16-second cycle)
      const filterLfo = ctx.createOscillator();
      const filterLfoGain = ctx.createGain();
      filterLfo.type = 'sine';
      filterLfo.frequency.setValueAtTime(0.062, now);
      filterLfoGain.gain.setValueAtTime(140, now);
      filterLfo.connect(filterLfoGain);
      filterLfoGain.connect(busFilter.frequency);
      filterLfo.start(now);

      const musicGain = ctx.createGain();
      musicGain.gain.setValueAtTime(1.0, now);
      musicGain.connect(busFilter);
      this.musicGain = musicGain;

      // Subtle warm feedback delay for spacious ambient tail
      const delay = ctx.createDelay(2.0);
      delay.delayTime.setValueAtTime(0.68, now);
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.setValueAtTime(0.36, now);
      const delayFilter = ctx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.setValueAtTime(650, now);
      const delayWet = ctx.createGain();
      delayWet.gain.setValueAtTime(0.28, now);

      musicGain.connect(delay);
      delay.connect(delayFilter);
      delayFilter.connect(delayFeedback);
      delayFeedback.connect(delay);
      delayFilter.connect(delayWet);
      delayWet.connect(master);

      // Warm sustained drone pad: D2, A2, E3, F#3 with ultra-gentle detuning & breathing volume
      const padVoices: Array<{ freq: number; detune: number; type: OscillatorType; gain: number; lfoRate: number }> = [
        { freq: 73.42, detune: -3, type: 'sine', gain: 0.30, lfoRate: 0.05 },     // D2 root
        { freq: 73.42, detune: 3.5, type: 'triangle', gain: 0.09, lfoRate: 0.07 }, // D2 warmth
        { freq: 110.0, detune: -2, type: 'sine', gain: 0.22, lfoRate: 0.043 },     // A2 fifth
        { freq: 164.81, detune: 2.5, type: 'sine', gain: 0.14, lfoRate: 0.058 },   // E3 ninth
        { freq: 185.0, detune: -2.5, type: 'sine', gain: 0.12, lfoRate: 0.037 },   // F#3 third
        { freq: 220.0, detune: 1.5, type: 'sine', gain: 0.08, lfoRate: 0.049 },    // A3 airy upper fifth
      ];

      for (const v of padVoices) {
        const osc = ctx.createOscillator();
        osc.type = v.type;
        osc.frequency.setValueAtTime(v.freq, now);
        osc.detune.setValueAtTime(v.detune, now);

        const voiceGain = ctx.createGain();
        voiceGain.gain.setValueAtTime(v.gain, now);

        // Gentle per-voice amplitude swell so harmonics drift organically
        const ampLfo = ctx.createOscillator();
        const ampLfoGain = ctx.createGain();
        ampLfo.type = 'sine';
        ampLfo.frequency.setValueAtTime(v.lfoRate, now);
        ampLfoGain.gain.setValueAtTime(v.gain * 0.28, now);
        ampLfo.connect(ampLfoGain);
        ampLfoGain.connect(voiceGain.gain);
        ampLfo.start(now);

        osc.connect(voiceGain);
        voiceGain.connect(musicGain);
        osc.start(now);
      }

      // Fade in smoothly over 3 seconds unless already muted
      if (!this.muted) {
        master.gain.setValueAtTime(0.0001, now);
        master.gain.linearRampToValueAtTime(this.targetGain, now + this.fadeInSeconds);
      } else {
        master.gain.setValueAtTime(0.0001, now);
      }

      // Schedule gentle, slow, drifting harmonic bell/pad notes
      this.scheduleNextShimmer(2200);
    } catch {
      // Web Audio blocked or unavailable — fail silently
      this.started = false;
    }
  }

  private scheduleNextShimmer(delayMs: number): void {
    if (this.destroyed) return;
    if (this.noteTimer !== null) {
      window.clearTimeout(this.noteTimer);
    }
    this.noteTimer = window.setTimeout(() => {
      this.noteTimer = null;
      this.playShimmerNote();
      // Slow, meditative interval between 4.5s and 7.5s
      const nextDelay = 4500 + ((this.noteIndex * 1373) % 3000);
      this.scheduleNextShimmer(nextDelay);
    }, delayMs);
  }

  private playShimmerNote(): void {
    if (this.destroyed || !this.ctx || !this.musicGain || this.muted) return;
    if (this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    // Gentle deterministic-feeling pattern through warm pentatonic notes
    const pattern = [0, 3, 2, 4, 1, 5, 3, 2, 6, 4];
    const freq = this.shimmerNotes[pattern[this.noteIndex % pattern.length]];
    this.noteIndex += 1;

    try {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      // Very slow attack (1.4s) and long velvet release (3.8s)
      env.gain.linearRampToValueAtTime(0.065, now + 1.4);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 5.2);

      osc.connect(env);
      env.connect(this.musicGain);

      osc.start(now);
      osc.stop(now + 5.4);
    } catch {
      // Ignore audio scheduling errors
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    try {
      this.masterGain.gain.cancelScheduledValues(now);
      const current = Math.max(0.0001, this.masterGain.gain.value);
      this.masterGain.gain.setValueAtTime(current, now);

      if (muted) {
        this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.25);
      } else {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume().catch(() => {});
        }
        this.masterGain.gain.linearRampToValueAtTime(this.targetGain, now + 0.55);
      }
    } catch {
      // Ignore gain ramp errors
    }
  }

  private handleVisibilityChange = (): void => {
    if (!this.ctx) return;
    try {
      if (document.hidden) {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        }
      } else if (this.started && !this.muted && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore visibility resume/suspend errors
    }
  };

  destroy(): void {
    this.destroyed = true;
    if (this.noteTimer !== null) {
      window.clearTimeout(this.noteTimer);
      this.noteTimer = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
