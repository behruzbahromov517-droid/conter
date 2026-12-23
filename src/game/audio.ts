import { GameSettings, WeaponCategory } from './types';

export class GameAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private ambientNodes: Array<AudioNode> = [];
  private ambientRunning = false;
  private settings: Pick<GameSettings, 'masterVolume' | 'musicVolume' | 'sfxVolume'> = {
    masterVolume: 0.75,
    musicVolume: 0.35,
    sfxVolume: 0.85,
  };

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();

      this.sfxGain.connect(this.masterGain);
      this.musicGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      // Pre-generate white noise buffer for gunfire, explosions, footsteps, wind
      const sampleRate = this.ctx.sampleRate;
      const len = sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, len, sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => undefined);
    }
  }

  public updateSettings(s: Pick<GameSettings, 'masterVolume' | 'musicVolume' | 'sfxVolume'>): void {
    this.settings = { ...s };
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.settings.masterVolume)), now, 0.04);
    this.sfxGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.settings.sfxVolume)), now, 0.04);
    this.musicGain.gain.setTargetAtTime(Math.max(0, Math.min(1, this.settings.musicVolume)), now, 0.08);
  }

  public startAmbience(kind: 'menu' | 'desert' | 'industrial' | 'snow' | 'city' | 'night' | 'skyline'): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    this.stopAmbience();

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = kind === 'menu' ? 'lowpass' : 'bandpass';
    filter.frequency.value =
      kind === 'snow' ? 680 :
      kind === 'desert' ? 420 :
      kind === 'industrial' ? 160 :
      kind === 'night' ? 280 :
      kind === 'skyline' ? 540 :
      kind === 'city' ? 240 : 120;
    filter.Q.value = kind === 'menu' ? 1.2 : 1.5;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(kind === 'menu' ? 0.14 : 0.11, now + 0.6);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start();
    this.ambientNodes.push(src, filter, gain);

    if (kind === 'menu') {
      // Subtle low tactical bass drone chord
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const droneFilter = this.ctx.createBiquadFilter();
      const droneGain = this.ctx.createGain();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.value = 55;
      osc2.frequency.value = 82.41;
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 180;
      droneGain.gain.setValueAtTime(0.001, now);
      droneGain.gain.linearRampToValueAtTime(0.06, now + 1.0);
      osc1.connect(droneFilter);
      osc2.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(this.musicGain);
      osc1.start();
      osc2.start();
      this.ambientNodes.push(osc1, osc2, droneFilter, droneGain);
    }

    this.ambientRunning = true;
  }

  public stopAmbience(): void {
    if (!this.ambientRunning) return;
    for (const node of this.ambientNodes) {
      try {
        if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
          (node as AudioScheduledSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.ambientNodes = [];
    this.ambientRunning = false;
  }

  public playUiClick(): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.045);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playUiHover(): void {
    if (!this.ctx || !this.sfxGain || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  public playShot(category: WeaponCategory, distanceFactor = 1): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const vol = Math.max(0.05, Math.min(1, distanceFactor));
    const now = this.ctx.currentTime;

    // Noise burst for propellant crack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const gain = this.ctx.createGain();

    const duration =
      category === 'sniper' ? 0.55 :
      category === 'shotgun' ? 0.34 :
      category === 'ar' ? 0.16 :
      category === 'smg' ? 0.1 : 0.13;

    filter.frequency.setValueAtTime(
      category === 'sniper' ? 900 :
      category === 'shotgun' ? 700 :
      category === 'smg' ? 1800 : 1350,
      now,
    );
    filter.frequency.exponentialRampToValueAtTime(220, now + duration);
    filter.Q.value = category === 'sniper' ? 0.6 : 0.9;

    gain.gain.setValueAtTime(
      (category === 'sniper' ? 0.72 : category === 'shotgun' ? 0.68 : category === 'ar' ? 0.44 : 0.3) * vol,
      now,
    );
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + duration + 0.02);

    // Sub punch transient
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = category === 'sniper' ? 190 : category === 'shotgun' ? 150 : 210;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + Math.min(duration, 0.18));
    oscGain.gain.setValueAtTime((category === 'sniper' ? 0.65 : category === 'shotgun' ? 0.55 : 0.32) * vol, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + Math.min(duration, 0.2));
    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + Math.min(duration, 0.22));
  }

  public playReload(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const clicks = [0, 0.38, 0.75];
    clicks.forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + offset;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(idx === 2 ? 640 : 420 + idx * 80, t);
      osc.frequency.exponentialRampToValueAtTime(190, t + 0.06);
      g.gain.setValueAtTime(0.065, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.08);
    });
  }

  public playInspect(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.16);
    g.gain.setValueAtTime(0.04, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  public playHitmarker(headshot: boolean, kill: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = headshot ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(headshot ? 1950 : 1200, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1320 : 600, now + 0.06);
    g.gain.setValueAtTime(headshot ? 0.28 : 0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (headshot ? 0.12 : 0.065));
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.13);

    if (kill) {
      const kOsc = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kOsc.type = 'triangle';
      kOsc.frequency.setValueAtTime(520, now + 0.03);
      kOsc.frequency.setValueAtTime(780, now + 0.08);
      kGain.gain.setValueAtTime(0.2, now + 0.03);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      kOsc.connect(kGain);
      kGain.connect(this.sfxGain);
      kOsc.start(now + 0.03);
      kOsc.stop(now + 0.25);
    }
  }

  public playFootstep(sprinting = false): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprinting ? 480 : 320;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.09 : 0.045, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.08);
  }

  public playDamageTaken(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.14);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playBombBeep(urgent = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = urgent ? 2450 : 1850;
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playExplosion(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(580, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 1.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.8, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 1.2);
  }

  public playRoundEnd(won: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = won ? [392, 523.25, 659.25] : [311.13, 277.18, 220];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.12;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  public dispose(): void {
    this.stopAmbience();
    if (this.ctx) {
      this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}
