import type { BiomeId, ItemRarity, SurfaceType, WeaponClass } from './types';

interface BiomeAudioProfile {
  /** Base drone pitch in Hz (low octave) */
  rootHz: number;
  /** Atmospheric harmonic interval pitch in Hz (minor 3rd, 5th, flat-2nd, tritone, etc.) */
  intervalHz: number;
  /** Base lowpass cutoff for the dark minor drone */
  droneCutoff: number;
  /** Drone gain level */
  droneGain: number;
  /** Wind bandpass center frequency */
  windFreq: number;
  /** Wind bandpass Q */
  windQ: number;
  /** Wind gain level */
  windGain: number;
  /** Deep canopy/rumble gain */
  deepWindGain: number;
  /** Reverb send multiplier for ambient mood */
  reverbSend: number;
  /** Weighted distant atmospheric cues for this biome */
  cues: Array<{ cue: AmbientCueType; weight: number }>;
}

type AmbientCueType =
  | 'owl'
  | 'wolf'
  | 'bell'
  | 'marsh_bubble'
  | 'marsh_croak'
  | 'wood_creak'
  | 'deep_rumble'
  | 'spore_whisper';

const BIOME_PROFILES: Record<BiomeId, BiomeAudioProfile> = {
  lantern_clearing: {
    rootHz: 73.42, // D2 - solemn protective vigil
    intervalHz: 110.0, // A2 - open fifth
    droneCutoff: 230,
    droneGain: 0.085,
    windFreq: 420,
    windQ: 2.3,
    windGain: 0.09,
    deepWindGain: 0.055,
    reverbSend: 0.42,
    cues: [
      { cue: 'owl', weight: 4 },
      { cue: 'wood_creak', weight: 2 },
      { cue: 'wolf', weight: 2 },
      { cue: 'bell', weight: 1 },
    ],
  },
  whispering_pines: {
    rootHz: 69.3, // C#2 - melancholy pine forest
    intervalHz: 82.41, // E2 - minor third
    droneCutoff: 215,
    droneGain: 0.095,
    windFreq: 575,
    windQ: 3.6,
    windGain: 0.12,
    deepWindGain: 0.065,
    reverbSend: 0.46,
    cues: [
      { cue: 'owl', weight: 3 },
      { cue: 'wolf', weight: 4 },
      { cue: 'wood_creak', weight: 3 },
      { cue: 'bell', weight: 1 },
    ],
  },
  moss_ruins: {
    rootHz: 65.41, // C2 - ancient ruined nave
    intervalHz: 98.0, // G2 - hollow stone fifth
    droneCutoff: 205,
    droneGain: 0.1,
    windFreq: 315,
    windQ: 2.9,
    windGain: 0.095,
    deepWindGain: 0.07,
    reverbSend: 0.58,
    cues: [
      { cue: 'bell', weight: 5 },
      { cue: 'deep_rumble', weight: 2 },
      { cue: 'owl', weight: 2 },
      { cue: 'wood_creak', weight: 1 },
    ],
  },
  blackwater_marsh: {
    rootHz: 61.74, // B1 - murky bog dread
    intervalHz: 65.41, // C2 - dark Phrygian flat-second
    droneCutoff: 175,
    droneGain: 0.105,
    windFreq: 245,
    windQ: 1.9,
    windGain: 0.085,
    deepWindGain: 0.08,
    reverbSend: 0.44,
    cues: [
      { cue: 'marsh_bubble', weight: 5 },
      { cue: 'marsh_croak', weight: 5 },
      { cue: 'owl', weight: 1 },
      { cue: 'wood_creak', weight: 1 },
    ],
  },
  moonlit_barrows: {
    rootHz: 82.41, // E2 - spectral tombs under moonlight
    intervalHz: 123.47, // B2 - icy fifth
    droneCutoff: 265,
    droneGain: 0.095,
    windFreq: 515,
    windQ: 3.1,
    windGain: 0.115,
    deepWindGain: 0.06,
    reverbSend: 0.62,
    cues: [
      { cue: 'bell', weight: 4 },
      { cue: 'wolf', weight: 3 },
      { cue: 'spore_whisper', weight: 2 },
      { cue: 'owl', weight: 2 },
    ],
  },
  briar_hollow: {
    rootHz: 58.27, // Bb1 - alien dreaming rot
    intervalHz: 92.5, // F#2 - eerie augmented fifth
    droneCutoff: 225,
    droneGain: 0.11,
    windFreq: 355,
    windQ: 3.2,
    windGain: 0.1,
    deepWindGain: 0.085,
    reverbSend: 0.56,
    cues: [
      { cue: 'spore_whisper', weight: 4 },
      { cue: 'marsh_bubble', weight: 2 },
      { cue: 'wood_creak', weight: 3 },
      { cue: 'marsh_croak', weight: 2 },
    ],
  },
  obsidian_citadel: {
    rootHz: 55.0, // A1 - throne of ash
    intervalHz: 77.78, // Eb2 - ominous tritone
    droneCutoff: 250,
    droneGain: 0.125,
    windFreq: 455,
    windQ: 2.8,
    windGain: 0.13,
    deepWindGain: 0.11,
    reverbSend: 0.66,
    cues: [
      { cue: 'deep_rumble', weight: 5 },
      { cue: 'bell', weight: 4 },
      { cue: 'spore_whisper', weight: 2 },
    ],
  },
};

const EPS = 0.0001;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Pure Web Audio API procedural sound & dark-ambient music synthesizer
 * for ELDERMIRE: NIGHT OF ASH. Zero external audio assets.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private initialized = false;
  private masterVolume = 0.65;

  // Master & FX buses
  private dryBus: GainNode | null = null;
  private reverbSendBus: GainNode | null = null;
  private reverbReturnBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private ambientReverbSend: GainNode | null = null;

  // Pre-generated reusable buffers & waveshaper curves
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private softClipCurve: Float32Array<ArrayBuffer> | null = null;
  private gritClipCurve: Float32Array<ArrayBuffer> | null = null;

  // Continuous ambient nodes
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private deepWindSource: AudioBufferSourceNode | null = null;
  private deepWindFilter: BiquadFilterNode | null = null;
  private deepWindGain: GainNode | null = null;

  private droneSubOsc: OscillatorNode | null = null;
  private droneRootOscA: OscillatorNode | null = null;
  private droneRootOscB: OscillatorNode | null = null;
  private droneIntervalOsc: OscillatorNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;
  private droneLfo: OscillatorNode | null = null;
  private droneLfoGain: GainNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windLfoGain: GainNode | null = null;

  // Ambient & boss state
  private currentBiome: BiomeId = 'lantern_clearing';
  private bossIntensity = 0;
  private bossStepAccum = 0;
  private bossStepIndex = 0;
  private nextCueTimer = 5.5;
  private windGustTimer = 8.0;
  private gustActiveRemaining = 0;

  /**
   * Initializes (or resumes) the Web Audio API context, master chain,
   * dark forest reverb/delay bus, and continuous ambient wind + ancient minor drone bed.
   * Safe to call multiple times (e.g., on user interaction gestures).
   */
  public init(): void {
    if (typeof window === 'undefined') return;

    try {
      if (!this.ctx) {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtxCtor) return;
        this.ctx = new AudioCtxCtor();
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Will unlock on next user gesture
        });
      }

      if (this.initialized) return;
      this.initialized = true;

      this.buildMasterAndReverbBus(this.ctx);
      this.buildNoiseBuffers(this.ctx);
      this.buildDistortionCurves();
      this.startAmbientBed(this.ctx);
      this.applyBiomeTargets(this.currentBiome, 0, true);
    } catch {
      // Fail gracefully if Web Audio is blocked or unsupported
    }
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = clamp(Number.isFinite(vol) ? vol : 0.65, 0, 1);
    if (this.ctx && this.masterGain && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.masterVolume * 0.85, now, 0.04);
    }
  }

  /**
   * Updates ambient biome filter/drone pitch, boss war-drum pulse,
   * nocturnal wind gusts, and occasional distant atmospheric forest cues.
   */
  public updateAmbient(biome: BiomeId, inBossFight: boolean, dt: number): void {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25);
    const biomeChanged = biome !== this.currentBiome;
    this.currentBiome = biome;

    const targetBoss = inBossFight ? 1 : 0;
    const bossRate = inBossFight ? 0.85 : 0.45;
    const prevBoss = this.bossIntensity;
    this.bossIntensity += (targetBoss - this.bossIntensity) * Math.min(1, safeDt * bossRate);
    if (Math.abs(targetBoss - this.bossIntensity) < 0.002) {
      this.bossIntensity = targetBoss;
    }

    if (!this.isRunning()) return;

    // Wind gust modulation
    const prevGust = this.gustActiveRemaining;
    this.windGustTimer -= safeDt;
    if (this.gustActiveRemaining > 0) {
      this.gustActiveRemaining = Math.max(0, this.gustActiveRemaining - safeDt);
    } else if (this.windGustTimer <= 0) {
      this.triggerWindGust(biome);
      this.windGustTimer = randRange(10, 20);
      this.gustActiveRemaining = 4.5;
    }

    const gustJustEnded = prevGust > 0 && this.gustActiveRemaining <= 0;
    if (biomeChanged || gustJustEnded || Math.abs(this.bossIntensity - prevBoss) > 0.005) {
      this.applyBiomeTargets(biome, this.bossIntensity, false);
    }

    // Boss war-drum rhythmic pulse (16-step dark ritual pulse at ~108 BPM -> 8th-note step = 0.278s)
    if (this.bossIntensity > 0.06) {
      const stepDuration = 0.278;
      this.bossStepAccum += safeDt;
      if (this.bossStepAccum >= stepDuration) {
        this.bossStepAccum %= stepDuration;
        this.triggerBossPulseStep(this.bossStepIndex, this.bossIntensity);
        this.bossStepIndex = (this.bossStepIndex + 1) % 16;
      }
    } else {
      this.bossStepAccum = 0;
      this.bossStepIndex = 0;
    }

    // Distant atmospheric cues (suppressed during intense boss battle so combat stays clear)
    if (!inBossFight) {
      this.nextCueTimer -= safeDt;
      if (this.nextCueTimer <= 0) {
        this.triggerBiomeCue(biome);
        this.nextCueTimer = randRange(8.5, 17.5);
      }
    } else {
      this.nextCueTimer = Math.max(this.nextCueTimer, 4.0);
    }
  }

  // =========================================================================
  // COMBAT & MOVEMENT SFX
  // =========================================================================

  public playFootstep(surface: SurfaceType, sprinting: boolean): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer || !this.brownNoiseBuffer) return;

    const now = ctx.currentTime;
    const sprintMult = sprinting ? 1.32 : 1.0;
    const pitchVar = randRange(0.9, 1.12);

    // 1. Armored knight boot weight thump
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = 'sine';
    const baseThump = surface === 'wood' ? 115 : surface === 'stone' ? 105 : 88;
    thumpOsc.frequency.setValueAtTime(baseThump * pitchVar, now);
    thumpOsc.frequency.exponentialRampToValueAtTime(34, now + 0.065);
    thumpGain.gain.setValueAtTime(0.11 * sprintMult, now);
    thumpGain.gain.exponentialRampToValueAtTime(EPS, now + 0.075);
    thumpOsc.connect(thumpGain);
    const thumpRoute = this.routeToBus(thumpGain, 1.0, surface === 'stone' ? 0.16 : 0.06);
    thumpOsc.start(now);
    thumpOsc.stop(now + 0.08);
    this.bindCleanup(thumpOsc, [thumpGain, ...thumpRoute]);

    // 2. Subtle greave/chainmail armor clink
    const armorOsc = ctx.createOscillator();
    const armorFilter = ctx.createBiquadFilter();
    const armorGain = ctx.createGain();
    armorOsc.type = 'triangle';
    armorOsc.frequency.setValueAtTime(randRange(2350, 3250), now + 0.008);
    armorOsc.frequency.exponentialRampToValueAtTime(randRange(1400, 1850), now + 0.048);
    armorFilter.type = 'bandpass';
    armorFilter.frequency.setValueAtTime(2700, now);
    armorFilter.Q.setValueAtTime(3.2, now);
    const armorVol = (sprinting ? 0.036 : 0.019) * randRange(0.8, 1.15);
    armorGain.gain.setValueAtTime(EPS, now);
    armorGain.gain.linearRampToValueAtTime(armorVol, now + 0.012);
    armorGain.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
    armorOsc.connect(armorFilter);
    armorFilter.connect(armorGain);
    const armorRoute = this.routeToBus(armorGain, 1.0, 0.12);
    armorOsc.start(now);
    armorOsc.stop(now + 0.06);
    this.bindCleanup(armorOsc, [armorFilter, armorGain, ...armorRoute]);

    // 3. Surface-specific foley layer
    switch (surface) {
      case 'dirt': {
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(randRange(950, 1450) * (sprinting ? 1.15 : 1.0), now);
        bp.Q.setValueAtTime(1.4, now);
        g.gain.setValueAtTime(EPS, now);
        g.gain.linearRampToValueAtTime(0.15 * sprintMult, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.05 * sprintMult, now + 0.045);
        g.gain.linearRampToValueAtTime(0.08 * sprintMult, now + 0.062);
        g.gain.exponentialRampToValueAtTime(EPS, now + 0.12);
        const src = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.13);
        src.connect(bp);
        bp.connect(g);
        const route = this.routeToBus(g, 1.0, 0.07);
        this.bindCleanup(src, [bp, g, ...route]);
        break;
      }

      case 'grass': {
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(randRange(2000, 3100), now);
        bp.Q.setValueAtTime(0.95, now);
        g.gain.setValueAtTime(EPS, now);
        g.gain.linearRampToValueAtTime(0.1 * sprintMult, now + 0.018);
        g.gain.exponentialRampToValueAtTime(EPS, now + 0.13);
        const src = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.14);
        src.connect(bp);
        bp.connect(g);
        const route = this.routeToBus(g, 1.0, 0.05);
        this.bindCleanup(src, [bp, g, ...route]);
        break;
      }

      case 'stone': {
        // Crisp flagstone heel clack + faint iron ring
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(randRange(1600, 2350), now);
        bp.Q.setValueAtTime(3.6, now);
        g.gain.setValueAtTime(0.17 * sprintMult, now);
        g.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
        const src = this.startNoise(ctx, this.whiteNoiseBuffer ?? this.pinkNoiseBuffer, now, 0.065);
        src.connect(bp);
        bp.connect(g);
        const r1 = this.routeToBus(g, 1.0, 0.28);
        this.bindCleanup(src, [bp, g, ...r1]);

        const clack = ctx.createOscillator();
        const cg = ctx.createGain();
        clack.type = 'square';
        clack.frequency.setValueAtTime(randRange(760, 1080), now);
        clack.frequency.exponentialRampToValueAtTime(310, now + 0.032);
        cg.gain.setValueAtTime(0.055 * sprintMult, now);
        cg.gain.exponentialRampToValueAtTime(EPS, now + 0.036);
        clack.connect(cg);
        const r2 = this.routeToBus(cg, 0.9, 0.25);
        clack.start(now);
        clack.stop(now + 0.04);
        this.bindCleanup(clack, [cg, ...r2]);
        break;
      }

      case 'water': {
        // Splash surge
        const dur = sprinting ? 0.26 : 0.19;
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(randRange(550, 750), now);
        bp.frequency.exponentialRampToValueAtTime(randRange(1900, 2600), now + 0.045);
        bp.frequency.exponentialRampToValueAtTime(700, now + dur);
        bp.Q.setValueAtTime(1.5, now);
        g.gain.setValueAtTime(EPS, now);
        g.gain.linearRampToValueAtTime(0.18 * sprintMult, now + 0.025);
        g.gain.exponentialRampToValueAtTime(EPS, now + dur);
        const src = this.startNoise(ctx, this.pinkNoiseBuffer, now, dur + 0.02);
        src.connect(bp);
        bp.connect(g);
        const r1 = this.routeToBus(g, 1.0, 0.2);
        this.bindCleanup(src, [bp, g, ...r1]);

        // Wet droplet bloops
        const dropCount = sprinting ? 2 : 1;
        for (let i = 0; i < dropCount; i++) {
          const t0 = now + 0.04 + i * 0.055 + randRange(0, 0.02);
          const osc = ctx.createOscillator();
          const dg = ctx.createGain();
          osc.type = 'sine';
          const f0 = randRange(360, 620);
          osc.frequency.setValueAtTime(f0, t0);
          osc.frequency.exponentialRampToValueAtTime(f0 * 2.1, t0 + 0.055);
          dg.gain.setValueAtTime(EPS, t0);
          dg.gain.linearRampToValueAtTime(0.045 * sprintMult, t0 + 0.01);
          dg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.06);
          osc.connect(dg);
          const rd = this.routeToBus(dg, 0.9, 0.22);
          osc.start(t0);
          osc.stop(t0 + 0.065);
          this.bindCleanup(osc, [dg, ...rd]);
        }
        break;
      }

      case 'wood': {
        // Hollow board resonance
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(randRange(260, 390), now);
        bp.Q.setValueAtTime(4.2, now);
        g.gain.setValueAtTime(0.22 * sprintMult, now);
        g.gain.exponentialRampToValueAtTime(EPS, now + 0.09);
        const src = this.startNoise(ctx, this.brownNoiseBuffer, now, 0.1);
        src.connect(bp);
        bp.connect(g);
        const r1 = this.routeToBus(g, 1.0, 0.16);
        this.bindCleanup(src, [bp, g, ...r1]);

        // Subtle plank creak
        if (Math.random() < (sprinting ? 0.8 : 0.55)) {
          const creak = ctx.createOscillator();
          const cf = ctx.createBiquadFilter();
          const cg = ctx.createGain();
          creak.type = 'sawtooth';
          const cf0 = randRange(150, 230);
          creak.frequency.setValueAtTime(cf0, now + 0.015);
          creak.frequency.linearRampToValueAtTime(cf0 * randRange(0.75, 1.25), now + 0.11);
          cf.type = 'bandpass';
          cf.frequency.setValueAtTime(720, now);
          cf.Q.setValueAtTime(5.0, now);
          cg.gain.setValueAtTime(EPS, now + 0.015);
          cg.gain.linearRampToValueAtTime(0.038 * sprintMult, now + 0.045);
          cg.gain.exponentialRampToValueAtTime(EPS, now + 0.12);
          creak.connect(cf);
          cf.connect(cg);
          const r2 = this.routeToBus(cg, 0.9, 0.18);
          creak.start(now + 0.015);
          creak.stop(now + 0.13);
          this.bindCleanup(creak, [cf, cg, ...r2]);
        }
        break;
      }
    }
  }

  public playSwing(weaponClass: WeaponClass, heavy: boolean): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer || !this.brownNoiseBuffer) return;

    const now = ctx.currentTime;
    const pitchVar = randRange(0.92, 1.08);
    const heavyMult = heavy ? 1.25 : 1.0;

    let dur = 0.18;
    let startFreq = 1600;
    let endFreq = 420;
    let q = 1.6;
    let noiseVol = 0.22;
    let useBrown = false;

    switch (weaponClass) {
      case 'dagger':
        dur = heavy ? 0.15 : 0.11;
        startFreq = 3400;
        endFreq = 1150;
        q = 2.6;
        noiseVol = 0.19;
        break;
      case 'sword':
        dur = heavy ? 0.25 : 0.17;
        startFreq = 1950;
        endFreq = 460;
        q = 1.9;
        noiseVol = 0.23;
        break;
      case 'axe':
        dur = heavy ? 0.31 : 0.23;
        startFreq = 1050;
        endFreq = 200;
        q = 1.4;
        noiseVol = 0.28;
        useBrown = true;
        break;
      case 'polearm':
        dur = heavy ? 0.32 : 0.23;
        startFreq = 1550;
        endFreq = 380;
        q = 2.8;
        noiseVol = 0.24;
        break;
      case 'greatsword':
        dur = heavy ? 0.42 : 0.31;
        startFreq = 820;
        endFreq = 135;
        q = 1.3;
        noiseVol = 0.32;
        useBrown = true;
        break;
      case 'scythe':
        dur = heavy ? 0.35 : 0.26;
        startFreq = 1650;
        endFreq = 310;
        q = 2.4;
        noiseVol = 0.24;
        break;
    }

    // Air displacement whoosh
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(startFreq * pitchVar * (heavy ? 0.85 : 1.0), now);
    bp.frequency.exponentialRampToValueAtTime(Math.max(60, endFreq * pitchVar), now + dur);
    bp.Q.setValueAtTime(q, now);

    const peakTime = dur * (heavy ? 0.38 : 0.28);
    g.gain.setValueAtTime(EPS, now);
    g.gain.linearRampToValueAtTime(noiseVol * heavyMult, now + peakTime);
    g.gain.exponentialRampToValueAtTime(EPS, now + dur);

    const src = this.startNoise(ctx, useBrown ? this.brownNoiseBuffer : this.pinkNoiseBuffer, now, dur + 0.03);
    src.connect(bp);
    bp.connect(g);
    const route = this.routeToBus(g, 1.0, heavy ? 0.24 : 0.14);
    this.bindCleanup(src, [bp, g, ...route]);

    // Heavy body air sub-punch for axe / greatsword / heavy swings
    if (weaponClass === 'greatsword' || weaponClass === 'axe' || heavy) {
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = 'sine';
      const fStart = weaponClass === 'greatsword' ? 115 : 145;
      sub.frequency.setValueAtTime(fStart * pitchVar, now + 0.02);
      sub.frequency.exponentialRampToValueAtTime(38, now + dur * 0.95);
      sg.gain.setValueAtTime(EPS, now);
      sg.gain.linearRampToValueAtTime(
        weaponClass === 'greatsword' ? 0.17 * heavyMult : 0.11 * heavyMult,
        now + peakTime
      );
      sg.gain.exponentialRampToValueAtTime(EPS, now + dur);
      sub.connect(sg);
      const sr = this.routeToBus(sg, 1.0, 0.15);
      sub.start(now);
      sub.stop(now + dur + 0.02);
      this.bindCleanup(sub, [sg, ...sr]);
    }

    // Dagger / sword steel zip glint, or polearm sweeping haft whistle
    if (weaponClass === 'dagger' || weaponClass === 'sword' || weaponClass === 'polearm') {
      const glint = ctx.createOscillator();
      const gg = ctx.createGain();
      glint.type = 'sine';
      const f0 = weaponClass === 'dagger' ? 2700 : weaponClass === 'polearm' ? 1180 : 1850;
      glint.frequency.setValueAtTime(f0 * pitchVar, now + 0.01);
      glint.frequency.exponentialRampToValueAtTime(f0 * 0.54, now + dur * 0.9);
      gg.gain.setValueAtTime(EPS, now);
      gg.gain.linearRampToValueAtTime(
        weaponClass === 'dagger' ? 0.055 : weaponClass === 'polearm' ? 0.042 : 0.03,
        now + peakTime * 0.65
      );
      gg.gain.exponentialRampToValueAtTime(EPS, now + dur * 0.95);
      glint.connect(gg);
      const gr = this.routeToBus(gg, 0.9, 0.22);
      glint.start(now);
      glint.stop(now + dur);
      this.bindCleanup(glint, [gg, ...gr]);
    }

    // Eerie cursed hum for scythes
    if (weaponClass === 'scythe') {
      const humA = ctx.createOscillator();
      const humB = ctx.createOscillator();
      const humFilter = ctx.createBiquadFilter();
      const humGain = ctx.createGain();

      humA.type = 'triangle';
      humB.type = 'sine';
      const base = (heavy ? 245 : 310) * pitchVar;
      humA.frequency.setValueAtTime(base, now);
      humA.frequency.exponentialRampToValueAtTime(base * 0.56, now + dur * 1.15);
      humB.frequency.setValueAtTime(base * 1.035, now); // dissonant spectral beating
      humB.frequency.exponentialRampToValueAtTime(base * 0.53, now + dur * 1.15);

      humFilter.type = 'bandpass';
      humFilter.frequency.setValueAtTime(base * 1.6, now);
      humFilter.Q.setValueAtTime(3.0, now);

      humGain.gain.setValueAtTime(EPS, now);
      humGain.gain.linearRampToValueAtTime(0.11 * heavyMult, now + peakTime);
      humGain.gain.exponentialRampToValueAtTime(EPS, now + dur * 1.2);

      humA.connect(humFilter);
      humB.connect(humFilter);
      humFilter.connect(humGain);
      const hr = this.routeToBus(humGain, 0.85, 0.45);

      humA.start(now);
      humB.start(now);
      humA.stop(now + dur * 1.25);
      humB.stop(now + dur * 1.25);
      this.bindGroupCleanup([humA, humB], [humFilter, humGain, ...hr]);
    }
  }

  public playHit(heavy: boolean, isCrit: boolean): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    const pitchVar = randRange(0.92, 1.08);
    const weight = heavy ? 1.28 : 1.0;

    // 1. Meaty low impact thump through subtle saturation
    const thump = ctx.createOscillator();
    const shaper = ctx.createWaveShaper();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime((heavy ? 185 : 150) * pitchVar, now);
    thump.frequency.exponentialRampToValueAtTime(heavy ? 32 : 42, now + (heavy ? 0.16 : 0.11));
    shaper.curve = this.softClipCurve;
    thumpGain.gain.setValueAtTime(0.32 * weight, now);
    thumpGain.gain.exponentialRampToValueAtTime(EPS, now + (heavy ? 0.19 : 0.13));
    thump.connect(shaper);
    shaper.connect(thumpGain);
    const tr = this.routeToBus(thumpGain, 1.0, heavy ? 0.22 : 0.14);
    thump.start(now);
    thump.stop(now + 0.21);
    this.bindCleanup(thump, [shaper, thumpGain, ...tr]);

    // 2. Visceral cleave crunch
    const crunchFilter = ctx.createBiquadFilter();
    const crunchGain = ctx.createGain();
    crunchFilter.type = 'bandpass';
    crunchFilter.frequency.setValueAtTime((heavy ? 950 : 1250) * pitchVar, now);
    crunchFilter.frequency.exponentialRampToValueAtTime(360, now + 0.11);
    crunchFilter.Q.setValueAtTime(1.2, now);
    crunchGain.gain.setValueAtTime(0.28 * weight, now);
    crunchGain.gain.exponentialRampToValueAtTime(EPS, now + (heavy ? 0.14 : 0.095));
    const crunchSrc = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.16);
    crunchSrc.connect(crunchFilter);
    crunchFilter.connect(crunchGain);
    const cr = this.routeToBus(crunchGain, 1.0, 0.18);
    this.bindCleanup(crunchSrc, [crunchFilter, crunchGain, ...cr]);

    // 3. Metallic steel bite transient
    const biteA = ctx.createOscillator();
    const biteB = ctx.createOscillator();
    const biteGain = ctx.createGain();
    biteA.type = 'triangle';
    biteB.type = 'square';
    biteA.frequency.setValueAtTime(1180 * pitchVar, now);
    biteA.frequency.exponentialRampToValueAtTime(520, now + 0.07);
    biteB.frequency.setValueAtTime(2490 * pitchVar, now);
    biteB.frequency.exponentialRampToValueAtTime(1320, now + 0.055);
    biteGain.gain.setValueAtTime(0.11 * weight, now);
    biteGain.gain.exponentialRampToValueAtTime(EPS, now + 0.08);
    biteA.connect(biteGain);
    biteB.connect(biteGain);
    const br = this.routeToBus(biteGain, 0.9, 0.25);
    biteA.start(now);
    biteB.start(now);
    biteA.stop(now + 0.085);
    biteB.stop(now + 0.085);
    this.bindGroupCleanup([biteA, biteB], [biteGain, ...br]);

    // 4. Crisp critical hit harmonic ring + snap
    if (isCrit) {
      const snapHp = ctx.createBiquadFilter();
      const snapGain = ctx.createGain();
      snapHp.type = 'highpass';
      snapHp.frequency.setValueAtTime(2200, now);
      snapGain.gain.setValueAtTime(0.24, now);
      snapGain.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
      const snapSrc = this.startNoise(ctx, this.whiteNoiseBuffer, now, 0.06);
      snapSrc.connect(snapHp);
      snapHp.connect(snapGain);
      const sr = this.routeToBus(snapGain, 1.0, 0.35);
      this.bindCleanup(snapSrc, [snapHp, snapGain, ...sr]);

      const critPartials = [1318.5, 1975.5, 2637.0, 3520.0]; // E6 shimmering steel ring
      const critGain = ctx.createGain();
      critGain.gain.setValueAtTime(EPS, now);
      critGain.gain.linearRampToValueAtTime(0.15, now + 0.006);
      critGain.gain.exponentialRampToValueAtTime(EPS, now + 0.48);
      const critRoute = this.routeToBus(critGain, 0.85, 0.55);

      const oscs: OscillatorNode[] = [];
      for (let i = 0; i < critPartials.length; i++) {
        const osc = ctx.createOscillator();
        const og = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(critPartials[i] * randRange(0.992, 1.008), now);
        og.gain.setValueAtTime(1 / (i + 1.2), now);
        osc.connect(og);
        og.connect(critGain);
        osc.start(now);
        osc.stop(now + 0.5);
        oscs.push(osc);
        this.bindCleanup(osc, [og]);
      }
      this.bindGroupCleanup(oscs, [critGain, ...critRoute]);
    }
  }

  public playPlayerHit(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    const pitchVar = randRange(0.93, 1.07);

    // 1. Armored plate metallic clank (inharmonic iron cuirass impact)
    const platePartials = [385, 815, 1460, 2290];
    const plateGain = ctx.createGain();
    plateGain.gain.setValueAtTime(0.22, now);
    plateGain.gain.exponentialRampToValueAtTime(EPS, now + 0.24);
    const pr = this.routeToBus(plateGain, 1.0, 0.3);

    const plateOscs: OscillatorNode[] = [];
    for (let i = 0; i < platePartials.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i < 2 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(platePartials[i] * pitchVar, now);
      osc.frequency.exponentialRampToValueAtTime(platePartials[i] * 0.92 * pitchVar, now + 0.2);
      g.gain.setValueAtTime(0.45 / (i + 1), now);
      osc.connect(g);
      g.connect(plateGain);
      osc.start(now);
      osc.stop(now + 0.25);
      plateOscs.push(osc);
      this.bindCleanup(osc, [g]);
    }
    this.bindGroupCleanup(plateOscs, [plateGain, ...pr]);

    // 2. Visceral heavy chest thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(135, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.16);
    thudGain.gain.setValueAtTime(0.32, now);
    thudGain.gain.exponentialRampToValueAtTime(EPS, now + 0.19);
    thud.connect(thudGain);
    const tr = this.routeToBus(thudGain, 1.0, 0.15);
    thud.start(now);
    thud.stop(now + 0.2);
    this.bindCleanup(thud, [thudGain, ...tr]);

    // 3. Cursed knight hollow-helm grunt
    const gruntOsc = ctx.createOscillator();
    const formant = ctx.createBiquadFilter();
    const gruntGain = ctx.createGain();
    gruntOsc.type = 'sawtooth';
    gruntOsc.frequency.setValueAtTime(145 * pitchVar, now + 0.015);
    gruntOsc.frequency.exponentialRampToValueAtTime(84 * pitchVar, now + 0.2);
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(480, now);
    formant.Q.setValueAtTime(3.2, now);
    gruntGain.gain.setValueAtTime(EPS, now);
    gruntGain.gain.linearRampToValueAtTime(0.14, now + 0.035);
    gruntGain.gain.exponentialRampToValueAtTime(EPS, now + 0.22);
    gruntOsc.connect(formant);
    formant.connect(gruntGain);
    const gr = this.routeToBus(gruntGain, 0.9, 0.28);
    gruntOsc.start(now + 0.01);
    gruntOsc.stop(now + 0.24);
    this.bindCleanup(gruntOsc, [formant, gruntGain, ...gr]);

    // 4. Armor scrape noise slap
    const slapBp = ctx.createBiquadFilter();
    const slapGain = ctx.createGain();
    slapBp.type = 'bandpass';
    slapBp.frequency.setValueAtTime(1600, now);
    slapBp.Q.setValueAtTime(1.4, now);
    slapGain.gain.setValueAtTime(0.2, now);
    slapGain.gain.exponentialRampToValueAtTime(EPS, now + 0.09);
    const slap = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.1);
    slap.connect(slapBp);
    slapBp.connect(slapGain);
    const sr = this.routeToBus(slapGain, 1.0, 0.2);
    this.bindCleanup(slap, [slapBp, slapGain, ...sr]);
  }

  public playParry(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.whiteNoiseBuffer) return;

    const now = ctx.currentTime;
    const pitchVar = randRange(0.97, 1.03);

    // 1. Razor-sharp steel collision crack
    const hp = ctx.createBiquadFilter();
    const crackGain = ctx.createGain();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1400, now);
    crackGain.gain.setValueAtTime(0.34, now);
    crackGain.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
    const crack = this.startNoise(ctx, this.whiteNoiseBuffer, now, 0.065);
    crack.connect(hp);
    hp.connect(crackGain);
    const cr = this.routeToBus(crackGain, 1.0, 0.45);
    this.bindCleanup(crack, [hp, crackGain, ...cr]);

    // 2. Heroic sub-impact punch so the parry stops time
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(170, now);
    punch.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    punchGain.gain.setValueAtTime(0.28, now);
    punchGain.gain.exponentialRampToValueAtTime(EPS, now + 0.18);
    punch.connect(punchGain);
    const pr = this.routeToBus(punchGain, 1.0, 0.25);
    punch.start(now);
    punch.stop(now + 0.2);
    this.bindCleanup(punch, [punchGain, ...pr]);

    // 3. FM Metallic CLANG! core (carrier + inharmonic modulator decaying fast)
    const carrier = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const fmOut = ctx.createGain();

    carrier.type = 'triangle';
    mod.type = 'sine';
    carrier.frequency.setValueAtTime(840 * pitchVar, now);
    mod.frequency.setValueAtTime(2115 * pitchVar, now);
    modGain.gain.setValueAtTime(2400, now);
    modGain.gain.exponentialRampToValueAtTime(60, now + 0.26);

    fmOut.gain.setValueAtTime(0.3, now);
    fmOut.gain.exponentialRampToValueAtTime(EPS, now + 0.46);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(fmOut);
    const fmr = this.routeToBus(fmOut, 1.0, 0.65);

    carrier.start(now);
    mod.start(now);
    carrier.stop(now + 0.48);
    mod.stop(now + 0.48);
    this.bindGroupCleanup([carrier, mod], [modGain, fmOut, ...fmr]);

    // 4. Shimmering iconic PS1/PS2 steel harmonic ring-out
    const ringFreqs = [659.25, 1318.5, 1984.0, 2793.8, 3968.0];
    const ringDurs = [1.05, 0.95, 0.82, 0.68, 0.55];
    const ringBus = ctx.createGain();
    ringBus.gain.setValueAtTime(0.24, now);
    const rr = this.routeToBus(ringBus, 0.85, 0.78);

    const ringOscs: OscillatorNode[] = [];
    for (let i = 0; i < ringFreqs.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(ringFreqs[i] * pitchVar * randRange(0.996, 1.004), now);
      const amp = 0.5 / (i * 0.75 + 1);
      g.gain.setValueAtTime(EPS, now);
      g.gain.linearRampToValueAtTime(amp, now + 0.005);
      g.gain.exponentialRampToValueAtTime(EPS, now + ringDurs[i]);
      osc.connect(g);
      g.connect(ringBus);
      osc.start(now);
      osc.stop(now + ringDurs[i] + 0.02);
      ringOscs.push(osc);
      this.bindCleanup(osc, [g]);
    }
    this.bindGroupCleanup(ringOscs, [ringBus, ...rr]);
  }

  public playBlock(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    const pitchVar = randRange(0.92, 1.08);

    // Dull heavy iron shield clang
    const partials = [295, 560, 1020, 1680];
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.26, now);
    bus.gain.exponentialRampToValueAtTime(EPS, now + 0.22);
    const br = this.routeToBus(bus, 1.0, 0.28);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < partials.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(partials[i] * pitchVar, now);
      osc.frequency.exponentialRampToValueAtTime(partials[i] * 0.94 * pitchVar, now + 0.18);
      g.gain.setValueAtTime(0.5 / (i + 1), now);
      osc.connect(g);
      g.connect(bus);
      osc.start(now);
      osc.stop(now + 0.23);
      oscs.push(osc);
      this.bindCleanup(osc, [g]);
    }
    this.bindGroupCleanup(oscs, [bus, ...br]);

    // Muted low weight thump
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(125 * pitchVar, now);
    thump.frequency.exponentialRampToValueAtTime(45, now + 0.09);
    tg.gain.setValueAtTime(0.22, now);
    tg.gain.exponentialRampToValueAtTime(EPS, now + 0.11);
    thump.connect(tg);
    const tr = this.routeToBus(tg, 1.0, 0.14);
    thump.start(now);
    thump.stop(now + 0.12);
    this.bindCleanup(thump, [tg, ...tr]);

    // Short iron scrape burst
    const bp = ctx.createBiquadFilter();
    const sg = ctx.createGain();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1350 * pitchVar, now);
    bp.Q.setValueAtTime(2.0, now);
    sg.gain.setValueAtTime(0.16, now);
    sg.gain.exponentialRampToValueAtTime(EPS, now + 0.075);
    const scrape = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.085);
    scrape.connect(bp);
    bp.connect(sg);
    const sr = this.routeToBus(sg, 1.0, 0.18);
    this.bindCleanup(scrape, [bp, sg, ...sr]);
  }

  public playDodge(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Agile dash air whoosh
    const wf = ctx.createBiquadFilter();
    const wg = ctx.createGain();
    wf.type = 'bandpass';
    wf.frequency.setValueAtTime(480, now);
    wf.frequency.exponentialRampToValueAtTime(1450, now + 0.07);
    wf.frequency.exponentialRampToValueAtTime(320, now + 0.24);
    wf.Q.setValueAtTime(1.4, now);
    wg.gain.setValueAtTime(EPS, now);
    wg.gain.linearRampToValueAtTime(0.22, now + 0.055);
    wg.gain.exponentialRampToValueAtTime(EPS, now + 0.25);
    const whoosh = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.27);
    whoosh.connect(wf);
    wf.connect(wg);
    const wr = this.routeToBus(wg, 1.0, 0.16);
    this.bindCleanup(whoosh, [wf, wg, ...wr]);

    // 2. Heavy tattered cape snap
    const cf = ctx.createBiquadFilter();
    const cg = ctx.createGain();
    cf.type = 'highpass';
    cf.frequency.setValueAtTime(1900, now);
    cg.gain.setValueAtTime(EPS, now);
    cg.gain.linearRampToValueAtTime(0.08, now + 0.04);
    cg.gain.exponentialRampToValueAtTime(EPS, now + 0.16);
    const cape = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.18);
    cape.connect(cf);
    cf.connect(cg);
    const cr = this.routeToBus(cg, 0.9, 0.12);
    this.bindCleanup(cape, [cf, cg, ...cr]);

    // 3. Staggered chainmail / iron buckle rustle clinks
    for (let i = 0; i < 4; i++) {
      const t0 = now + 0.02 + i * 0.036 + randRange(0, 0.012);
      const clink = ctx.createOscillator();
      const clg = ctx.createGain();
      clink.type = 'triangle';
      const f = randRange(3400, 5600);
      clink.frequency.setValueAtTime(f, t0);
      clink.frequency.exponentialRampToValueAtTime(f * 0.72, t0 + 0.032);
      clg.gain.setValueAtTime(0.032 * (1 - i * 0.14), t0);
      clg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.035);
      clink.connect(clg);
      const r = this.routeToBus(clg, 0.85, 0.16);
      clink.start(t0);
      clink.stop(t0 + 0.04);
      this.bindCleanup(clink, [clg, ...r]);
    }
  }

  // =========================================================================
  // ENEMY & BOSS SFX
  // =========================================================================

  public playEnemyGrowl(isBoss = false): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    const dur = isBoss ? randRange(0.85, 1.05) : randRange(0.42, 0.58);
    const baseHz = isBoss ? randRange(52, 66) : randRange(82, 112);

    // Guttural vocal carrier + vocal-cord rattle FM
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const rattle = ctx.createOscillator();
    const rattleGain = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const formant = ctx.createBiquadFilter();
    const outGain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscB.type = 'sawtooth';
    rattle.type = 'sine';

    oscA.frequency.setValueAtTime(baseHz, now);
    oscA.frequency.linearRampToValueAtTime(baseHz * 1.14, now + dur * 0.3);
    oscA.frequency.exponentialRampToValueAtTime(baseHz * 0.68, now + dur);

    oscB.frequency.setValueAtTime(baseHz * (isBoss ? 0.505 : 1.03), now);
    oscB.frequency.exponentialRampToValueAtTime(baseHz * (isBoss ? 0.38 : 0.7), now + dur);

    rattle.frequency.setValueAtTime(isBoss ? 22 : 32, now);
    rattleGain.gain.setValueAtTime(isBoss ? 24 : 18, now);

    shaper.curve = this.gritClipCurve;

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(isBoss ? 320 : 520, now);
    formant.frequency.exponentialRampToValueAtTime(isBoss ? 190 : 310, now + dur);
    formant.Q.setValueAtTime(isBoss ? 2.8 : 2.2, now);

    outGain.gain.setValueAtTime(EPS, now);
    outGain.gain.linearRampToValueAtTime(isBoss ? 0.28 : 0.17, now + dur * 0.18);
    outGain.gain.exponentialRampToValueAtTime(EPS, now + dur);

    rattle.connect(rattleGain);
    rattleGain.connect(oscA.frequency);
    oscA.connect(shaper);
    oscB.connect(shaper);
    shaper.connect(formant);
    formant.connect(outGain);
    const vr = this.routeToBus(outGain, 0.9, isBoss ? 0.55 : 0.3);

    oscA.start(now);
    oscB.start(now);
    rattle.start(now);
    oscA.stop(now + dur + 0.03);
    oscB.stop(now + dur + 0.03);
    rattle.stop(now + dur + 0.03);
    this.bindGroupCleanup([oscA, oscB, rattle], [rattleGain, shaper, formant, outGain, ...vr]);

    // Breathy snarl hiss
    const hf = ctx.createBiquadFilter();
    const hg = ctx.createGain();
    hf.type = 'bandpass';
    hf.frequency.setValueAtTime(isBoss ? 680 : 1150, now);
    hf.Q.setValueAtTime(1.8, now);
    hg.gain.setValueAtTime(EPS, now);
    hg.gain.linearRampToValueAtTime(isBoss ? 0.14 : 0.08, now + dur * 0.2);
    hg.gain.exponentialRampToValueAtTime(EPS, now + dur);
    const hiss = this.startNoise(ctx, this.pinkNoiseBuffer, now, dur + 0.03);
    hiss.connect(hf);
    hf.connect(hg);
    const hr = this.routeToBus(hg, 0.9, isBoss ? 0.45 : 0.25);
    this.bindCleanup(hiss, [hf, hg, ...hr]);
  }

  public playEnemyDeath(isBoss = false): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer || !this.brownNoiseBuffer) return;

    const now = ctx.currentTime;

    if (!isBoss) {
      // 1. Hollow bone rattle / collapsing frame (5 staggered clacks)
      for (let i = 0; i < 5; i++) {
        const t0 = now + i * 0.055 + randRange(0, 0.025);
        const bone = ctx.createOscillator();
        const bp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        bone.type = 'triangle';
        const f = randRange(520, 1380);
        bone.frequency.setValueAtTime(f, t0);
        bone.frequency.exponentialRampToValueAtTime(f * 0.45, t0 + 0.05);
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(f * 1.15, t0);
        bp.Q.setValueAtTime(3.4, t0);
        g.gain.setValueAtTime(0.11 * (1 - i * 0.12), t0);
        g.gain.exponentialRampToValueAtTime(EPS, t0 + 0.065);
        bone.connect(bp);
        bp.connect(g);
        const r = this.routeToBus(g, 0.95, 0.32);
        bone.start(t0);
        bone.stop(t0 + 0.07);
        this.bindCleanup(bone, [bp, g, ...r]);
      }

      // 2. Spectral soul dissolve sigh
      const sighFilter = ctx.createBiquadFilter();
      const sighGain = ctx.createGain();
      sighFilter.type = 'bandpass';
      sighFilter.frequency.setValueAtTime(1100, now + 0.04);
      sighFilter.frequency.exponentialRampToValueAtTime(280, now + 0.82);
      sighFilter.Q.setValueAtTime(2.6, now);
      sighGain.gain.setValueAtTime(EPS, now);
      sighGain.gain.linearRampToValueAtTime(0.14, now + 0.14);
      sighGain.gain.exponentialRampToValueAtTime(EPS, now + 0.86);
      const sighSrc = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.9);
      sighSrc.connect(sighFilter);
      sighFilter.connect(sighGain);
      const sr = this.routeToBus(sighGain, 0.8, 0.55);
      this.bindCleanup(sighSrc, [sighFilter, sighGain, ...sr]);

      const soulOsc = ctx.createOscillator();
      const soulGain = ctx.createGain();
      soulOsc.type = 'sine';
      soulOsc.frequency.setValueAtTime(466.16, now + 0.05);
      soulOsc.frequency.exponentialRampToValueAtTime(220, now + 0.78);
      soulGain.gain.setValueAtTime(EPS, now + 0.05);
      soulGain.gain.linearRampToValueAtTime(0.08, now + 0.16);
      soulGain.gain.exponentialRampToValueAtTime(EPS, now + 0.82);
      soulOsc.connect(soulGain);
      const or = this.routeToBus(soulGain, 0.7, 0.65);
      soulOsc.start(now + 0.05);
      soulOsc.stop(now + 0.85);
      this.bindCleanup(soulOsc, [soulGain, ...or]);
      return;
    }

    // === BOSS DRAMATIC COLLAPSE & SOUL RELEASE ===
    // 1. Massive seismic impact collapse
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 1.35);
    subGain.gain.setValueAtTime(0.38, now);
    subGain.gain.exponentialRampToValueAtTime(EPS, now + 1.5);
    sub.connect(subGain);
    const subR = this.routeToBus(subGain, 1.0, 0.45);
    sub.start(now);
    sub.stop(now + 1.55);
    this.bindCleanup(sub, [subGain, ...subR]);

    // 2. Heavy iron & rubble collapse roar
    const rf = ctx.createBiquadFilter();
    const rg = ctx.createGain();
    rf.type = 'lowpass';
    rf.frequency.setValueAtTime(880, now);
    rf.frequency.exponentialRampToValueAtTime(140, now + 1.7);
    rg.gain.setValueAtTime(0.34, now);
    rg.gain.exponentialRampToValueAtTime(EPS, now + 1.85);
    const rumble = this.startNoise(ctx, this.brownNoiseBuffer, now, 1.9);
    rumble.connect(rf);
    rf.connect(rg);
    const rumR = this.routeToBus(rg, 1.0, 0.55);
    this.bindCleanup(rumble, [rf, rg, ...rumR]);

    // 3. Cascading metallic armor/bone shatters
    for (let i = 0; i < 6; i++) {
      const t0 = now + 0.06 + i * 0.12 + randRange(0, 0.05);
      const clang = ctx.createOscillator();
      const cg = ctx.createGain();
      clang.type = 'triangle';
      const f = randRange(320, 1180);
      clang.frequency.setValueAtTime(f, t0);
      clang.frequency.exponentialRampToValueAtTime(f * 0.7, t0 + 0.22);
      cg.gain.setValueAtTime(0.12 * (1 - i * 0.1), t0);
      cg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.24);
      clang.connect(cg);
      const cr = this.routeToBus(cg, 0.9, 0.55);
      clang.start(t0);
      clang.stop(t0 + 0.26);
      this.bindCleanup(clang, [cg, ...cr]);
    }

    // 4. Vast spectral soul-dissolution chord (haunting D-minor resolution fading into ash)
    const soulNotes = [293.66, 349.23, 440.0, 587.33]; // D4, F4, A4, D5
    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(EPS, now + 0.2);
    chordGain.gain.linearRampToValueAtTime(0.18, now + 0.75);
    chordGain.gain.exponentialRampToValueAtTime(EPS, now + 2.7);
    const chR = this.routeToBus(chordGain, 0.65, 0.85);

    const chordOscs: OscillatorNode[] = [];
    for (let i = 0; i < soulNotes.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(soulNotes[i], now + 0.2);
      osc.frequency.exponentialRampToValueAtTime(soulNotes[i] * 0.96, now + 2.7);
      osc.connect(chordGain);
      osc.start(now + 0.2);
      osc.stop(now + 2.75);
      chordOscs.push(osc);
    }
    this.bindGroupCleanup(chordOscs, [chordGain, ...chR]);
  }

  public playBossRoar(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer || !this.brownNoiseBuffer) return;

    const now = ctx.currentTime;
    const dur = 1.95;

    // 1. Subterranean quake foundation
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(76, now);
    sub.frequency.linearRampToValueAtTime(54, now + 0.5);
    sub.frequency.exponentialRampToValueAtTime(26, now + dur);
    subGain.gain.setValueAtTime(EPS, now);
    subGain.gain.linearRampToValueAtTime(0.36, now + 0.12);
    subGain.gain.exponentialRampToValueAtTime(EPS, now + dur);
    sub.connect(subGain);
    const sr = this.routeToBus(subGain, 1.0, 0.45);
    sub.start(now);
    sub.stop(now + dur + 0.05);
    this.bindCleanup(sub, [subGain, ...sr]);

    // 2. Dual distorted demonic roar voices with guttural FM modulation
    const v1 = ctx.createOscillator();
    const v2 = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    const formant = ctx.createBiquadFilter();
    const vGain = ctx.createGain();

    v1.type = 'sawtooth';
    v2.type = 'sawtooth';
    lfo.type = 'sine';

    v1.frequency.setValueAtTime(74, now);
    v1.frequency.linearRampToValueAtTime(118, now + 0.32);
    v1.frequency.exponentialRampToValueAtTime(46, now + dur);

    v2.frequency.setValueAtTime(79, now);
    v2.frequency.linearRampToValueAtTime(124, now + 0.34);
    v2.frequency.exponentialRampToValueAtTime(43, now + dur);

    lfo.frequency.setValueAtTime(34, now);
    lfo.frequency.linearRampToValueAtTime(19, now + dur);
    lfoGain.gain.setValueAtTime(38, now);

    shaper.curve = this.gritClipCurve;

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(340, now);
    formant.frequency.exponentialRampToValueAtTime(860, now + 0.35);
    formant.frequency.exponentialRampToValueAtTime(240, now + dur);
    formant.Q.setValueAtTime(2.4, now);

    vGain.gain.setValueAtTime(EPS, now);
    vGain.gain.linearRampToValueAtTime(0.32, now + 0.16);
    vGain.gain.setValueAtTime(0.28, now + 0.65);
    vGain.gain.exponentialRampToValueAtTime(EPS, now + dur);

    lfo.connect(lfoGain);
    lfoGain.connect(v1.frequency);
    lfoGain.connect(v2.frequency);
    v1.connect(shaper);
    v2.connect(shaper);
    shaper.connect(formant);
    formant.connect(vGain);
    const vr = this.routeToBus(vGain, 0.95, 0.72);

    v1.start(now);
    v2.start(now);
    lfo.start(now);
    v1.stop(now + dur + 0.05);
    v2.stop(now + dur + 0.05);
    lfo.stop(now + dur + 0.05);
    this.bindGroupCleanup([v1, v2, lfo], [lfoGain, shaper, formant, vGain, ...vr]);

    // 3. Roaring gust breath
    const bf = ctx.createBiquadFilter();
    const bg = ctx.createGain();
    bf.type = 'bandpass';
    bf.frequency.setValueAtTime(750, now);
    bf.frequency.exponentialRampToValueAtTime(1750, now + 0.35);
    bf.frequency.exponentialRampToValueAtTime(380, now + dur);
    bf.Q.setValueAtTime(1.5, now);
    bg.gain.setValueAtTime(EPS, now);
    bg.gain.linearRampToValueAtTime(0.22, now + 0.22);
    bg.gain.exponentialRampToValueAtTime(EPS, now + dur);
    const breath = this.startNoise(ctx, this.pinkNoiseBuffer, now, dur + 0.05);
    breath.connect(bf);
    bf.connect(bg);
    const br = this.routeToBus(bg, 0.9, 0.62);
    this.bindCleanup(breath, [bf, bg, ...br]);

    // 4. Ominous dread brass stab underneath
    const horn = ctx.createOscillator();
    const hornFilter = ctx.createBiquadFilter();
    const hornGain = ctx.createGain();
    horn.type = 'sawtooth';
    horn.frequency.setValueAtTime(55.0, now + 0.05); // A1 dread horn
    hornFilter.type = 'lowpass';
    hornFilter.frequency.setValueAtTime(280, now + 0.05);
    hornFilter.frequency.exponentialRampToValueAtTime(120, now + 1.85);
    hornGain.gain.setValueAtTime(EPS, now + 0.05);
    hornGain.gain.linearRampToValueAtTime(0.16, now + 0.25);
    hornGain.gain.exponentialRampToValueAtTime(EPS, now + 1.9);
    horn.connect(hornFilter);
    hornFilter.connect(hornGain);
    const hr = this.routeToBus(hornGain, 0.8, 0.7);
    horn.start(now + 0.05);
    horn.stop(now + 1.95);
    this.bindCleanup(horn, [hornFilter, hornGain, ...hr]);
  }

  // =========================================================================
  // LOOT, WORLD, PROGRESSION & UI SFX
  // =========================================================================

  public playPickup(rarity: ItemRarity): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;

    const patterns: Record<ItemRarity, { notes: number[]; step: number; decay: number; vol: number; pad?: number[] }> = {
      common: {
        notes: [587.33, 880.0], // D5 -> A5
        step: 0.075,
        decay: 0.34,
        vol: 0.14,
      },
      uncommon: {
        notes: [587.33, 698.46, 880.0], // D5 -> F5 -> A5
        step: 0.07,
        decay: 0.44,
        vol: 0.15,
      },
      rare: {
        notes: [587.33, 698.46, 880.0, 1174.66], // D5 F5 A5 D6
        step: 0.068,
        decay: 0.58,
        vol: 0.16,
      },
      epic: {
        notes: [587.33, 880.0, 1046.5, 1318.51, 1396.91], // D5 A5 C6 E6 F6
        step: 0.068,
        decay: 0.75,
        vol: 0.17,
        pad: [293.66, 440.0],
      },
      legendary: {
        notes: [587.33, 698.46, 880.0, 1046.5, 1318.51, 1760.0, 2349.32], // Sacred celesta sweep
        step: 0.065,
        decay: 1.05,
        vol: 0.19,
        pad: [146.83, 293.66, 440.0, 659.25],
      },
    };

    const cfg = patterns[rarity] ?? patterns.common;

    for (let i = 0; i < cfg.notes.length; i++) {
      const t0 = now + i * cfg.step;
      const freq = cfg.notes[i];
      this.triggerCrystalChime(
        ctx,
        freq,
        t0,
        cfg.decay,
        cfg.vol,
        rarity === 'legendary' || rarity === 'epic' ? 0.65 : 0.45
      );
    }

    // Lush warm relic chord underneath epic/legendary finds
    if (cfg.pad) {
      const padDur = rarity === 'legendary' ? 1.75 : 1.15;
      const padFilter = ctx.createBiquadFilter();
      const padGain = ctx.createGain();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(1400, now);
      padFilter.frequency.exponentialRampToValueAtTime(480, now + padDur);
      padGain.gain.setValueAtTime(EPS, now);
      padGain.gain.linearRampToValueAtTime(0.11, now + 0.18);
      padGain.gain.exponentialRampToValueAtTime(EPS, now + padDur);
      padFilter.connect(padGain);
      const pr = this.routeToBus(padGain, 0.75, 0.75);

      const oscs: OscillatorNode[] = [];
      for (let i = 0; i < cfg.pad.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(cfg.pad[i], now);
        osc.connect(padFilter);
        osc.start(now);
        osc.stop(now + padDur + 0.03);
        oscs.push(osc);
      }
      this.bindGroupCleanup(oscs, [padFilter, padGain, ...pr]);
    }
  }

  public playChestOpen(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Iron latch snap
    const latch = ctx.createOscillator();
    const lg = ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(1950, now);
    latch.frequency.exponentialRampToValueAtTime(620, now + 0.045);
    lg.gain.setValueAtTime(0.14, now);
    lg.gain.exponentialRampToValueAtTime(EPS, now + 0.055);
    latch.connect(lg);
    const lr = this.routeToBus(lg, 1.0, 0.25);
    latch.start(now);
    latch.stop(now + 0.06);
    this.bindCleanup(latch, [lg, ...lr]);

    // 2. Creaking ancient wooden lid
    const creak = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const woodFilter = ctx.createBiquadFilter();
    const creakGain = ctx.createGain();

    creak.type = 'sawtooth';
    mod.type = 'sine';
    creak.frequency.setValueAtTime(165, now + 0.06);
    creak.frequency.linearRampToValueAtTime(285, now + 0.24);
    creak.frequency.linearRampToValueAtTime(195, now + 0.44);
    mod.frequency.setValueAtTime(18, now + 0.06);
    modGain.gain.setValueAtTime(22, now + 0.06);

    woodFilter.type = 'bandpass';
    woodFilter.frequency.setValueAtTime(680, now + 0.06);
    woodFilter.Q.setValueAtTime(4.8, now + 0.06);

    creakGain.gain.setValueAtTime(EPS, now + 0.06);
    creakGain.gain.linearRampToValueAtTime(0.13, now + 0.14);
    creakGain.gain.linearRampToValueAtTime(0.09, now + 0.3);
    creakGain.gain.exponentialRampToValueAtTime(EPS, now + 0.46);

    mod.connect(modGain);
    modGain.connect(creak.frequency);
    creak.connect(woodFilter);
    woodFilter.connect(creakGain);
    const cr = this.routeToBus(creakGain, 0.95, 0.32);

    creak.start(now + 0.06);
    mod.start(now + 0.06);
    creak.stop(now + 0.48);
    mod.stop(now + 0.48);
    this.bindGroupCleanup([creak, mod], [modGain, woodFilter, creakGain, ...cr]);

    // 3. Classic PS1 treasure discovery chime motif
    const discovery = [440.0, 587.33, 698.46, 880.0]; // A4 -> D5 -> F5 -> A5
    for (let i = 0; i < discovery.length; i++) {
      this.triggerCrystalChime(ctx, discovery[i], now + 0.3 + i * 0.085, 0.65, 0.13, 0.55);
    }
  }

  public playShrineKindle(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Dark flame ignition whoosh
    const ff = ctx.createBiquadFilter();
    const fg = ctx.createGain();
    ff.type = 'lowpass';
    ff.frequency.setValueAtTime(220, now);
    ff.frequency.exponentialRampToValueAtTime(2600, now + 0.24);
    ff.frequency.exponentialRampToValueAtTime(480, now + 1.25);
    ff.Q.setValueAtTime(1.6, now);
    fg.gain.setValueAtTime(EPS, now);
    fg.gain.linearRampToValueAtTime(0.32, now + 0.18);
    fg.gain.exponentialRampToValueAtTime(EPS, now + 1.3);
    const flame = this.startNoise(ctx, this.pinkNoiseBuffer, now, 1.35);
    flame.connect(ff);
    ff.connect(fg);
    const fr = this.routeToBus(fg, 0.95, 0.55);
    this.bindCleanup(flame, [ff, fg, ...fr]);

    // Ignition sub thump
    const thump = ctx.createOscillator();
    const tg = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(110, now + 0.05);
    thump.frequency.exponentialRampToValueAtTime(36, now + 0.55);
    tg.gain.setValueAtTime(0.24, now + 0.05);
    tg.gain.exponentialRampToValueAtTime(EPS, now + 0.6);
    thump.connect(tg);
    const tr = this.routeToBus(tg, 1.0, 0.3);
    thump.start(now + 0.05);
    thump.stop(now + 0.62);
    this.bindCleanup(thump, [tg, ...tr]);

    // 2. Crackling embers
    for (let i = 0; i < 7; i++) {
      const t0 = now + 0.2 + i * 0.14 + randRange(0, 0.06);
      const hp = ctx.createBiquadFilter();
      const pg = ctx.createGain();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(randRange(2400, 4800), t0);
      pg.gain.setValueAtTime(randRange(0.05, 0.1), t0);
      pg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.032);
      const pop = this.startNoise(ctx, this.whiteNoiseBuffer ?? this.pinkNoiseBuffer, t0, 0.04);
      pop.connect(hp);
      hp.connect(pg);
      const pr = this.routeToBus(pg, 0.9, 0.3);
      this.bindCleanup(pop, [hp, pg, ...pr]);
    }

    // 3. Solemn gothic choir-like chord (D minor add9 through vocal formant filters)
    const choirNotes = [146.83, 220.0, 293.66, 329.63, 349.23]; // D3, A3, D4, E4, F4
    const choirDur = 2.6;
    const f1 = ctx.createBiquadFilter();
    const f2 = ctx.createBiquadFilter();
    const choirMix = ctx.createGain();

    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(460, now + 0.15); // "ooh" formant
    f1.Q.setValueAtTime(2.6, now + 0.15);

    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(1020, now + 0.15); // upper choir shimmer
    f2.Q.setValueAtTime(3.0, now + 0.15);

    choirMix.gain.setValueAtTime(EPS, now + 0.15);
    choirMix.gain.linearRampToValueAtTime(0.24, now + 0.85);
    choirMix.gain.exponentialRampToValueAtTime(EPS, now + choirDur);

    f1.connect(choirMix);
    f2.connect(choirMix);
    const chr = this.routeToBus(choirMix, 0.65, 0.88);

    const choirOscs: OscillatorNode[] = [];
    for (let i = 0; i < choirNotes.length; i++) {
      for (let d = -1; d <= 1; d += 2) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(choirNotes[i] * (1 + d * 0.0045), now + 0.15);
        osc.connect(f1);
        osc.connect(f2);
        osc.start(now + 0.15);
        osc.stop(now + choirDur + 0.05);
        choirOscs.push(osc);
      }
    }
    this.bindGroupCleanup(choirOscs, [f1, f2, choirMix, ...chr]);
  }

  public playLevelUp(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Deep gothic cathedral minor-to-fifth fanfare
    // Phrase 1: Solemn D minor organ chord (D2, D3, F3, A3)
    this.triggerCathedralChord(ctx, [73.42, 146.83, 174.61, 220.0], now, 0.62, 0.17, 720);
    this.triggerBellHit(ctx, 293.66, now, 1.1, 0.11, 0.65);

    // Phrase 2: Ascending dark C/G passing chord (C2, C3, G3, C4)
    this.triggerCathedralChord(ctx, [65.41, 130.81, 196.0, 261.63], now + 0.44, 0.48, 0.16, 860);
    this.triggerBellHit(ctx, 329.63, now + 0.44, 0.9, 0.1, 0.65);

    // Phrase 3: Monumental gothic open-fifth resolution (D2, A2, D3, A3, D4, A4)
    this.triggerCathedralChord(ctx, [73.42, 110.0, 146.83, 220.0, 293.66, 440.0], now + 0.86, 1.95, 0.22, 1250);
    this.triggerBellHit(ctx, 587.33, now + 0.86, 2.1, 0.16, 0.82);
    this.triggerBellHit(ctx, 880.0, now + 1.02, 1.8, 0.12, 0.85);
  }

  public playSealBreak(): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;

    // 1. Massive stone fracture crack
    const cbp = ctx.createBiquadFilter();
    const cg = ctx.createGain();
    cbp.type = 'bandpass';
    cbp.frequency.setValueAtTime(1450, now);
    cbp.Q.setValueAtTime(1.1, now);
    cg.gain.setValueAtTime(0.36, now);
    cg.gain.exponentialRampToValueAtTime(EPS, now + 0.14);
    const crack = this.startNoise(ctx, this.whiteNoiseBuffer ?? this.pinkNoiseBuffer, now, 0.16);
    crack.connect(cbp);
    cbp.connect(cg);
    const cr = this.routeToBus(cg, 1.0, 0.65);
    this.bindCleanup(crack, [cbp, cg, ...cr]);

    // 2. Cascading shattering stone debris (8 staggered clatters)
    for (let i = 0; i < 8; i++) {
      const t0 = now + 0.04 + i * 0.095 + randRange(0, 0.04);
      const sf = ctx.createBiquadFilter();
      const sg = ctx.createGain();
      sf.type = 'bandpass';
      sf.frequency.setValueAtTime(randRange(480, 1650), t0);
      sf.Q.setValueAtTime(randRange(2.2, 4.8), t0);
      sg.gain.setValueAtTime(0.18 * (1 - i * 0.09), t0);
      sg.gain.exponentialRampToValueAtTime(EPS, t0 + randRange(0.06, 0.13));
      const stone = this.startNoise(ctx, this.pinkNoiseBuffer, t0, 0.15);
      stone.connect(sf);
      sf.connect(sg);
      const sr = this.routeToBus(sg, 0.95, 0.5);
      this.bindCleanup(stone, [sf, sg, ...sr]);
    }

    // 3. Seismic ancient shockwave sub-drop
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 1.65);
    subGain.gain.setValueAtTime(0.38, now);
    subGain.gain.exponentialRampToValueAtTime(EPS, now + 1.85);
    sub.connect(subGain);
    const subR = this.routeToBus(subGain, 1.0, 0.55);
    sub.start(now);
    sub.stop(now + 1.9);
    this.bindCleanup(sub, [subGain, ...subR]);

    // 4. Deep ancient seal resonance bell + hollow cavern echo
    this.triggerBellHit(ctx, 146.83, now + 0.08, 2.6, 0.22, 0.9); // D3 deep bronze seal
    this.triggerBellHit(ctx, 220.0, now + 0.18, 2.3, 0.14, 0.9); // A3 overtone
    this.triggerBellHit(ctx, 311.13, now + 0.34, 2.1, 0.09, 0.92); // Eb4 eerie ancient release
  }

  public playUiClick(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(randRange(760, 860), now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.032);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(EPS, now + 0.038);
    osc.connect(g);
    const r = this.routeToBus(g, 1.0, 0.05);
    osc.start(now);
    osc.stop(now + 0.042);
    this.bindCleanup(osc, [g, ...r]);
  }

  public playConsumable(type: string): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    const key = (type || '').toLowerCase();

    if (key === 'heal' || key.includes('heal') || key.includes('flask') || key.includes('potion')) {
      // Flask gulps + warm restorative bloom
      for (let i = 0; i < 2; i++) {
        const t0 = now + i * 0.11;
        const gulp = ctx.createOscillator();
        const gg = ctx.createGain();
        gulp.type = 'sine';
        gulp.frequency.setValueAtTime(220, t0);
        gulp.frequency.exponentialRampToValueAtTime(490, t0 + 0.075);
        gg.gain.setValueAtTime(0.12, t0);
        gg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.09);
        gulp.connect(gg);
        const r = this.routeToBus(gg, 1.0, 0.18);
        gulp.start(t0);
        gulp.stop(t0 + 0.095);
        this.bindCleanup(gulp, [gg, ...r]);
      }
      const notes = [293.66, 369.99, 440.0, 587.33]; // D major warm glow
      for (let i = 0; i < notes.length; i++) {
        this.triggerCrystalChime(ctx, notes[i], now + 0.18 + i * 0.065, 0.55, 0.12, 0.5);
      }
      return;
    }

    if (key === 'stamina_regen' || key.includes('stamina') || key.includes('herb') || key.includes('moss')) {
      // Brisk herbal inhale + uplifting triad
      const sf = ctx.createBiquadFilter();
      const sg = ctx.createGain();
      sf.type = 'bandpass';
      sf.frequency.setValueAtTime(700, now);
      sf.frequency.exponentialRampToValueAtTime(2400, now + 0.22);
      sf.Q.setValueAtTime(1.8, now);
      sg.gain.setValueAtTime(EPS, now);
      sg.gain.linearRampToValueAtTime(0.14, now + 0.08);
      sg.gain.exponentialRampToValueAtTime(EPS, now + 0.26);
      const swish = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.28);
      swish.connect(sf);
      sf.connect(sg);
      const r = this.routeToBus(sg, 0.95, 0.3);
      this.bindCleanup(swish, [sf, sg, ...r]);

      const notes = [440.0, 554.37, 659.25, 880.0];
      for (let i = 0; i < notes.length; i++) {
        this.triggerCrystalChime(ctx, notes[i], now + 0.08 + i * 0.055, 0.42, 0.11, 0.42);
      }
      return;
    }

    if (key === 'weapon_ember' || key.includes('ember') || key.includes('fire')) {
      // Fiery pine-resin coat + flame burst along blade
      const ff = ctx.createBiquadFilter();
      const fg = ctx.createGain();
      ff.type = 'bandpass';
      ff.frequency.setValueAtTime(360, now);
      ff.frequency.exponentialRampToValueAtTime(2100, now + 0.16);
      ff.frequency.exponentialRampToValueAtTime(520, now + 0.65);
      ff.Q.setValueAtTime(1.2, now);
      fg.gain.setValueAtTime(EPS, now);
      fg.gain.linearRampToValueAtTime(0.26, now + 0.12);
      fg.gain.exponentialRampToValueAtTime(EPS, now + 0.7);
      const flame = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.72);
      flame.connect(ff);
      ff.connect(fg);
      const fr = this.routeToBus(fg, 1.0, 0.4);
      this.bindCleanup(flame, [ff, fg, ...fr]);

      for (let i = 0; i < 5; i++) {
        const t0 = now + 0.1 + i * 0.085;
        const hp = ctx.createBiquadFilter();
        const cg = ctx.createGain();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(randRange(2600, 4400), t0);
        cg.gain.setValueAtTime(0.08, t0);
        cg.gain.exponentialRampToValueAtTime(EPS, t0 + 0.03);
        const crackle = this.startNoise(ctx, this.whiteNoiseBuffer ?? this.pinkNoiseBuffer, t0, 0.04);
        crackle.connect(hp);
        hp.connect(cg);
        const cr = this.routeToBus(cg, 0.9, 0.25);
        this.bindCleanup(crackle, [hp, cg, ...cr]);
      }
      return;
    }

    if (key === 'weapon_frost' || key.includes('frost') || key.includes('ice')) {
      // Icy chill + crystalline frost shimmer
      const cf = ctx.createBiquadFilter();
      const cg = ctx.createGain();
      cf.type = 'highpass';
      cf.frequency.setValueAtTime(2400, now);
      cg.gain.setValueAtTime(EPS, now);
      cg.gain.linearRampToValueAtTime(0.14, now + 0.08);
      cg.gain.exponentialRampToValueAtTime(EPS, now + 0.55);
      const chill = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.58);
      chill.connect(cf);
      cf.connect(cg);
      const r = this.routeToBus(cg, 0.9, 0.48);
      this.bindCleanup(chill, [cf, cg, ...r]);

      const ice = [1567.98, 2093.0, 2637.02, 3135.96, 3951.07];
      for (let i = 0; i < ice.length; i++) {
        this.triggerCrystalChime(ctx, ice[i], now + i * 0.055, 0.52, 0.09, 0.65);
      }
      return;
    }

    if (key === 'soul_xp' || key.includes('soul') || key.includes('xp')) {
      // Soul vessel shatter + ascending spirit whisper
      const notes = [329.63, 493.88, 659.25, 783.99, 987.77];
      for (let i = 0; i < notes.length; i++) {
        this.triggerCrystalChime(ctx, notes[i], now + i * 0.07, 0.72, 0.13, 0.72);
      }
      return;
    }

    if (key === 'homeward' || key.includes('home') || key.includes('bone') || key.includes('warp')) {
      // Astral bone-bell toll + swirling wind warp
      this.triggerBellHit(ctx, 293.66, now, 1.6, 0.18, 0.85);
      const wf = ctx.createBiquadFilter();
      const wg = ctx.createGain();
      wf.type = 'bandpass';
      wf.frequency.setValueAtTime(280, now);
      wf.frequency.exponentialRampToValueAtTime(1600, now + 0.55);
      wf.frequency.exponentialRampToValueAtTime(220, now + 1.25);
      wf.Q.setValueAtTime(3.2, now);
      wg.gain.setValueAtTime(EPS, now);
      wg.gain.linearRampToValueAtTime(0.18, now + 0.45);
      wg.gain.exponentialRampToValueAtTime(EPS, now + 1.3);
      const warp = this.startNoise(ctx, this.pinkNoiseBuffer, now, 1.35);
      warp.connect(wf);
      wf.connect(wg);
      const r = this.routeToBus(wg, 0.85, 0.75);
      this.bindCleanup(warp, [wf, wg, ...r]);
      return;
    }

    // Generic fallback consumable chime
    this.triggerCrystalChime(ctx, 523.25, now, 0.4, 0.13, 0.45);
    this.triggerCrystalChime(ctx, 783.99, now + 0.09, 0.52, 0.13, 0.5);
  }

  public playDeath(): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Haunting funeral bronze bell knell (D3 -> ominous Ab2 tritone toll)
    this.triggerBellHit(ctx, 146.83, now, 3.2, 0.24, 0.92);
    this.triggerBellHit(ctx, 103.83, now + 0.95, 3.0, 0.22, 0.94);

    // 2. Descending dark PS1 brass / low strings dirge sagging a half-step into oblivion
    const brassStart = [146.83, 174.61, 220.0, 293.66]; // D3, F3, A3, D4
    const brassEnd = [138.59, 164.81, 207.65, 277.18]; // sagging into C#3, E3, G#3, C#4
    const dur = 3.4;

    const filter = ctx.createBiquadFilter();
    const out = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now + 0.08);
    filter.frequency.exponentialRampToValueAtTime(160, now + dur);
    filter.Q.setValueAtTime(1.4, now);

    out.gain.setValueAtTime(EPS, now);
    out.gain.linearRampToValueAtTime(0.24, now + 0.45);
    out.gain.setValueAtTime(0.2, now + 1.4);
    out.gain.exponentialRampToValueAtTime(EPS, now + dur);

    filter.connect(out);
    const dr = this.routeToBus(out, 0.78, 0.9);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < brassStart.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(brassStart[i], now + 0.08);
      osc.frequency.setValueAtTime(brassStart[i], now + 0.95);
      osc.frequency.exponentialRampToValueAtTime(brassEnd[i], now + 2.5);
      osc.connect(filter);
      osc.start(now + 0.08);
      osc.stop(now + dur + 0.05);
      oscs.push(osc);
    }
    this.bindGroupCleanup(oscs, [filter, out, ...dr]);

    // 3. Cold sub-octave fade into ash
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(73.42, now);
    sub.frequency.exponentialRampToValueAtTime(36.71, now + 3.2);
    sg.gain.setValueAtTime(0.22, now);
    sg.gain.exponentialRampToValueAtTime(EPS, now + 3.3);
    sub.connect(sg);
    const sr = this.routeToBus(sg, 1.0, 0.4);
    sub.start(now);
    sub.stop(now + 3.35);
    this.bindCleanup(sub, [sg, ...sr]);
  }

  // =========================================================================
  // INTERNAL INFRASTRUCTURE & MASTER BUS
  // =========================================================================

  private isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  private readyCtx(): AudioContext | null {
    if (!this.ctx || this.ctx.state === 'closed') return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Wait for user interaction
      });
      return null;
    }
    return this.ctx;
  }

  private buildMasterAndReverbBus(ctx: AudioContext): void {
    // Dry bus
    this.dryBus = ctx.createGain();
    this.dryBus.gain.value = 1.0;

    // Reverb + dark delay bus
    this.reverbSendBus = ctx.createGain();
    this.reverbSendBus.gain.value = 1.0;

    this.reverbReturnBus = ctx.createGain();
    this.reverbReturnBus.gain.value = 0.52;

    // 1. Procedural dark forest/cathedral impulse response ConvolverNode
    const convolver = ctx.createConvolver();
    convolver.buffer = this.createDarkImpulseResponse(ctx, 2.15);
    const convFilter = ctx.createBiquadFilter();
    convFilter.type = 'lowpass';
    convFilter.frequency.value = 2800;
    const convGain = ctx.createGain();
    convGain.gain.value = 0.72;

    this.reverbSendBus.connect(convolver);
    convolver.connect(convFilter);
    convFilter.connect(convGain);
    convGain.connect(this.reverbReturnBus);

    // 2. Subtle dark gothic feedback delay tap (classic PS1/PS2 tail)
    const delayL = ctx.createDelay(1.0);
    const delayR = ctx.createDelay(1.0);
    delayL.delayTime.value = 0.24;
    delayR.delayTime.value = 0.365;

    const fbFilter = ctx.createBiquadFilter();
    fbFilter.type = 'lowpass';
    fbFilter.frequency.value = 1250;

    const fbGain = ctx.createGain();
    fbGain.gain.value = 0.24;

    const delayOutGain = ctx.createGain();
    delayOutGain.gain.value = 0.24;

    this.reverbSendBus.connect(delayL);
    delayL.connect(delayR);
    delayR.connect(fbFilter);
    fbFilter.connect(fbGain);
    fbGain.connect(delayL);
    delayL.connect(delayOutGain);
    delayR.connect(delayOutGain);
    delayOutGain.connect(this.reverbReturnBus);

    // Master chain: masterGain -> warm PS1/PS2 rolloff filter -> DynamicsCompressor -> destination
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.masterVolume * 0.85;

    this.masterFilter = ctx.createBiquadFilter();
    this.masterFilter.type = 'lowpass';
    this.masterFilter.frequency.value = 13500; // Subtle analog/PS2 warmth without dulling steel

    this.compressor = ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.18;

    this.dryBus.connect(this.masterGain);
    this.reverbReturnBus.connect(this.masterGain);
    this.masterGain.connect(this.masterFilter);
    this.masterFilter.connect(this.compressor);
    this.compressor.connect(ctx.destination);
  }

  private createDarkImpulseResponse(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);

    // Early stone/tree reflections
    const earlyTaps = [0.017, 0.033, 0.054, 0.079, 0.112];

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lpState = 0;

      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Exponential decay with faster high-frequency damping over time
        const env = Math.pow(1 - t, 2.75);
        const raw = (Math.random() * 2 - 1) * env;
        const alpha = 0.32 * (1 - t * 0.72) + 0.04;
        lpState += alpha * (raw - lpState);
        data[i] = lpState * 0.75;
      }

      // Add subtle discrete early reflections for forest/ruin space
      for (let k = 0; k < earlyTaps.length; k++) {
        const idx = Math.floor((earlyTaps[k] + ch * 0.004) * sampleRate);
        if (idx < length) {
          data[idx] += (k % 2 === 0 ? 1 : -1) * (0.34 / (k + 1));
        }
      }
    }

    return buffer;
  }

  private buildNoiseBuffers(ctx: AudioContext): void {
    const sr = ctx.sampleRate;

    // White noise (2.5s)
    const whiteLen = Math.floor(sr * 2.5);
    const white = ctx.createBuffer(1, whiteLen, sr);
    const wData = white.getChannelData(0);
    for (let i = 0; i < whiteLen; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    this.whiteNoiseBuffer = white;

    // Pink noise (3.0s, Paul Kellet approximation)
    const pinkLen = Math.floor(sr * 3.0);
    const pink = ctx.createBuffer(1, pinkLen, sr);
    const pData = pink.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < pinkLen; i++) {
      const wn = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + wn * 0.0555179;
      b1 = 0.99332 * b1 + wn * 0.0750759;
      b2 = 0.969 * b2 + wn * 0.153852;
      b3 = 0.8665 * b3 + wn * 0.3104856;
      b4 = 0.55 * b4 + wn * 0.5329522;
      b5 = -0.7616 * b5 - wn * 0.016898;
      pData[i] = clamp((b0 + b1 + b2 + b3 + b4 + b5 + b6 + wn * 0.5362) * 0.11, -1, 1);
      b6 = wn * 0.115926;
    }
    this.pinkNoiseBuffer = pink;

    // Brown noise (3.0s)
    const brownLen = Math.floor(sr * 3.0);
    const brown = ctx.createBuffer(1, brownLen, sr);
    const brData = brown.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < brownLen; i++) {
      const wn = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * wn) / 1.02;
      brData[i] = clamp(lastOut * 3.2, -1, 1);
    }
    this.brownNoiseBuffer = brown;
  }

  private buildDistortionCurves(): void {
    const samples = 256;
    const soft = new Float32Array(new ArrayBuffer(samples * 4));
    const grit = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      soft[i] = Math.tanh(x * 2.2);
      grit[i] = Math.tanh(x * 5.2);
    }
    this.softClipCurve = soft;
    this.gritClipCurve = grit;
  }

  private startAmbientBed(ctx: AudioContext): void {
    if (!this.pinkNoiseBuffer || !this.brownNoiseBuffer || !this.dryBus || !this.reverbSendBus) return;

    const now = ctx.currentTime;

    this.ambientReverbSend = ctx.createGain();
    this.ambientReverbSend.gain.value = 0.45;
    this.ambientReverbSend.connect(this.reverbSendBus);

    // 1. Nocturnal forest wind (filtered pink noise + slow breathing LFO)
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = this.pinkNoiseBuffer;
    this.windSource.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 2.4;

    this.windLfo = ctx.createOscillator();
    this.windLfo.type = 'sine';
    this.windLfo.frequency.value = 0.085;
    this.windLfoGain = ctx.createGain();
    this.windLfoGain.gain.value = 95;
    this.windLfo.connect(this.windLfoGain);
    this.windLfoGain.connect(this.windFilter.frequency);

    this.windGain = ctx.createGain();
    this.windGain.gain.setValueAtTime(EPS, now);

    this.windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.dryBus);
    this.windGain.connect(this.ambientReverbSend);

    // 2. Deep canopy/cavern rumble wind (lowpassed brown noise)
    this.deepWindSource = ctx.createBufferSource();
    this.deepWindSource.buffer = this.brownNoiseBuffer;
    this.deepWindSource.loop = true;

    this.deepWindFilter = ctx.createBiquadFilter();
    this.deepWindFilter.type = 'lowpass';
    this.deepWindFilter.frequency.value = 220;

    this.deepWindGain = ctx.createGain();
    this.deepWindGain.gain.setValueAtTime(EPS, now);

    this.deepWindSource.connect(this.deepWindFilter);
    this.deepWindFilter.connect(this.deepWindGain);
    this.deepWindGain.connect(this.dryBus);

    // 3. Ancient minor drone pad (sub-octave + detuned dark saw pair + harmonic interval voice)
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 220;
    this.droneFilter.Q.value = 1.6;

    this.droneLfo = ctx.createOscillator();
    this.droneLfo.type = 'sine';
    this.droneLfo.frequency.value = 0.062; // Slow eerie breathing
    this.droneLfoGain = ctx.createGain();
    this.droneLfoGain.gain.value = 65;
    this.droneLfo.connect(this.droneLfoGain);
    this.droneLfoGain.connect(this.droneFilter.frequency);

    this.droneGain = ctx.createGain();
    this.droneGain.gain.setValueAtTime(EPS, now);

    this.droneSubOsc = ctx.createOscillator();
    this.droneSubOsc.type = 'sine';
    const subMix = ctx.createGain();
    subMix.gain.value = 0.58;
    this.droneSubOsc.connect(subMix);
    subMix.connect(this.droneFilter);

    this.droneRootOscA = ctx.createOscillator();
    this.droneRootOscA.type = 'sawtooth';
    this.droneRootOscA.detune.value = -8;
    const rootMixA = ctx.createGain();
    rootMixA.gain.value = 0.24;
    this.droneRootOscA.connect(rootMixA);
    rootMixA.connect(this.droneFilter);

    this.droneRootOscB = ctx.createOscillator();
    this.droneRootOscB.type = 'sawtooth';
    this.droneRootOscB.detune.value = 8;
    const rootMixB = ctx.createGain();
    rootMixB.gain.value = 0.24;
    this.droneRootOscB.connect(rootMixB);
    rootMixB.connect(this.droneFilter);

    this.droneIntervalOsc = ctx.createOscillator();
    this.droneIntervalOsc.type = 'triangle';
    const intervalMix = ctx.createGain();
    intervalMix.gain.value = 0.28;
    this.droneIntervalOsc.connect(intervalMix);
    intervalMix.connect(this.droneFilter);

    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.dryBus);
    this.droneGain.connect(this.ambientReverbSend);

    // Start all continuous ambient generators
    this.windSource.start(now);
    this.deepWindSource.start(now);
    this.windLfo.start(now);
    this.droneSubOsc.start(now);
    this.droneRootOscA.start(now);
    this.droneRootOscB.start(now);
    this.droneIntervalOsc.start(now);
    this.droneLfo.start(now);
  }

  private applyBiomeTargets(biome: BiomeId, bossAmount: number, immediate: boolean): void {
    if (!this.ctx) return;
    const profile = BIOME_PROFILES[biome] ?? BIOME_PROFILES.lantern_clearing;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0.35 : 1.6;

    // During boss fights, deepen tension: open drone filter slightly, raise drone presence,
    // and shift the interval subtly toward a dark tense tritone blend.
    const rootHz = profile.rootHz;
    const bossIntervalHz = rootHz * 1.4142; // tritone tension
    const intervalHz = profile.intervalHz + (bossIntervalHz - profile.intervalHz) * bossAmount * 0.65;

    if (this.droneSubOsc) {
      this.droneSubOsc.frequency.setTargetAtTime(rootHz * 0.5, now, tau);
    }
    if (this.droneRootOscA) {
      this.droneRootOscA.frequency.setTargetAtTime(rootHz, now, tau);
    }
    if (this.droneRootOscB) {
      this.droneRootOscB.frequency.setTargetAtTime(rootHz, now, tau);
    }
    if (this.droneIntervalOsc) {
      this.droneIntervalOsc.frequency.setTargetAtTime(intervalHz, now, tau);
    }
    if (this.droneFilter) {
      this.droneFilter.frequency.setTargetAtTime(profile.droneCutoff + bossAmount * 145, now, tau);
    }
    if (this.droneGain) {
      this.droneGain.gain.setTargetAtTime(profile.droneGain + bossAmount * 0.045, now, tau);
    }
    if (this.windFilter && this.gustActiveRemaining <= 0) {
      this.windFilter.frequency.setTargetAtTime(profile.windFreq, now, tau);
      this.windFilter.Q.setTargetAtTime(profile.windQ, now, tau);
    }
    if (this.windGain && this.gustActiveRemaining <= 0) {
      this.windGain.gain.setTargetAtTime(profile.windGain * (1 - bossAmount * 0.2), now, tau);
    }
    if (this.deepWindGain) {
      this.deepWindGain.gain.setTargetAtTime(profile.deepWindGain + bossAmount * 0.03, now, tau);
    }
    if (this.ambientReverbSend) {
      this.ambientReverbSend.gain.setTargetAtTime(profile.reverbSend, now, tau);
    }
  }

  // =========================================================================
  // AMBIENT CUES & BOSS WAR-DRUM SEQUENCER
  // =========================================================================

  private triggerBossPulseStep(step: number, intensity: number): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    const scale = clamp(intensity, 0, 1);

    // 16-step dark ritual war-drum pattern:
    // Heavy war drum on 0, 6, 8, 12; ghost low pulse on 3, 10, 14; iron accent on 15
    const isAccent = step === 0 || step === 8;
    const isMidHit = step === 6 || step === 12;
    const isGhost = step === 3 || step === 10 || step === 14;

    if (isAccent || isMidHit || isGhost) {
      const drum = ctx.createOscillator();
      const drumGain = ctx.createGain();
      drum.type = 'sine';
      const startF = isAccent ? 98 : isMidHit ? 86 : 74;
      const endF = isAccent ? 35 : 40;
      const dur = isAccent ? 0.34 : isMidHit ? 0.26 : 0.16;
      const vol = (isAccent ? 0.26 : isMidHit ? 0.18 : 0.1) * scale;

      drum.frequency.setValueAtTime(startF * randRange(0.97, 1.03), now);
      drum.frequency.exponentialRampToValueAtTime(endF, now + dur * 0.75);
      drumGain.gain.setValueAtTime(vol, now);
      drumGain.gain.exponentialRampToValueAtTime(EPS, now + dur);

      drum.connect(drumGain);
      const dr = this.routeToBus(drumGain, 1.0, isAccent ? 0.38 : 0.22);
      drum.start(now);
      drum.stop(now + dur + 0.02);
      this.bindCleanup(drum, [drumGain, ...dr]);

      // Leather drum skin slap transient
      if (isAccent || isMidHit) {
        const sf = ctx.createBiquadFilter();
        const sg = ctx.createGain();
        sf.type = 'bandpass';
        sf.frequency.setValueAtTime(isAccent ? 380 : 480, now);
        sf.Q.setValueAtTime(1.8, now);
        sg.gain.setValueAtTime((isAccent ? 0.12 : 0.08) * scale, now);
        sg.gain.exponentialRampToValueAtTime(EPS, now + 0.075);
        const skin = this.startNoise(ctx, this.pinkNoiseBuffer, now, 0.09);
        skin.connect(sf);
        sf.connect(sg);
        const sr = this.routeToBus(sg, 0.9, 0.3);
        this.bindCleanup(skin, [sf, sg, ...sr]);
      }
    }

    // Subtle ominous distant iron clink on step 15 leading back to the downbeat
    if (step === 15) {
      const iron = ctx.createOscillator();
      const ig = ctx.createGain();
      iron.type = 'triangle';
      iron.frequency.setValueAtTime(randRange(1180, 1340), now);
      ig.gain.setValueAtTime(0.045 * scale, now);
      ig.gain.exponentialRampToValueAtTime(EPS, now + 0.14);
      iron.connect(ig);
      const ir = this.routeToBus(ig, 0.8, 0.55);
      iron.start(now);
      iron.stop(now + 0.16);
      this.bindCleanup(iron, [ig, ...ir]);
    }

    // Deep bowed dark bass swell every bar on step 0
    if (step === 0) {
      const profile = BIOME_PROFILES[this.currentBiome] ?? BIOME_PROFILES.obsidian_citadel;
      const bow = ctx.createOscillator();
      const bf = ctx.createBiquadFilter();
      const bg = ctx.createGain();
      bow.type = 'sawtooth';
      bow.frequency.setValueAtTime(profile.rootHz, now);
      bf.type = 'lowpass';
      bf.frequency.setValueAtTime(190, now);
      bf.frequency.linearRampToValueAtTime(340, now + 0.55);
      bf.frequency.exponentialRampToValueAtTime(150, now + 1.4);
      bg.gain.setValueAtTime(EPS, now);
      bg.gain.linearRampToValueAtTime(0.08 * scale, now + 0.35);
      bg.gain.exponentialRampToValueAtTime(EPS, now + 1.45);
      bow.connect(bf);
      bf.connect(bg);
      const br = this.routeToBus(bg, 0.8, 0.55);
      bow.start(now);
      bow.stop(now + 1.5);
      this.bindCleanup(bow, [bf, bg, ...br]);
    }
  }

  private triggerWindGust(biome: BiomeId): void {
    if (!this.ctx || !this.windFilter || !this.windGain) return;
    const profile = BIOME_PROFILES[biome] ?? BIOME_PROFILES.lantern_clearing;
    const now = this.ctx.currentTime;
    const peakFreq = clamp(profile.windFreq * randRange(1.45, 1.9), 200, 1400);
    const peakGain = profile.windGain * randRange(1.55, 1.95);

    this.windFilter.frequency.cancelScheduledValues(now);
    this.windFilter.frequency.setTargetAtTime(peakFreq, now, 0.75);
    this.windFilter.frequency.setTargetAtTime(profile.windFreq, now + 1.8, 1.15);

    this.windGain.gain.cancelScheduledValues(now);
    this.windGain.gain.setTargetAtTime(peakGain, now, 0.65);
    this.windGain.gain.setTargetAtTime(profile.windGain, now + 1.7, 1.2);
  }

  private triggerBiomeCue(biome: BiomeId): void {
    const profile = BIOME_PROFILES[biome] ?? BIOME_PROFILES.lantern_clearing;
    let total = 0;
    for (let i = 0; i < profile.cues.length; i++) total += profile.cues[i].weight;
    let roll = Math.random() * total;
    let chosen: AmbientCueType = 'owl';
    for (let i = 0; i < profile.cues.length; i++) {
      roll -= profile.cues[i].weight;
      if (roll <= 0) {
        chosen = profile.cues[i].cue;
        break;
      }
    }

    const pan = randRange(-0.78, 0.78);
    switch (chosen) {
      case 'owl':
        this.playCueOwl(pan);
        break;
      case 'wolf':
        this.playCueWolf(pan);
        break;
      case 'bell':
        this.playCueRustedBell(pan);
        break;
      case 'marsh_bubble':
        this.playCueMarshBubbles(pan);
        break;
      case 'marsh_croak':
        this.playCueMarshCroak(pan);
        break;
      case 'wood_creak':
        this.playCueWoodCreak(pan);
        break;
      case 'deep_rumble':
        this.playCueDeepRumble(pan);
        break;
      case 'spore_whisper':
        this.playCueSporeWhisper(pan);
        break;
    }
  }

  private playCueOwl(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const base = randRange(360, 440);
    // Classic woodland owl cadence: "hoo ... hoo-hoooo"
    const syllables = [
      { delay: 0, dur: 0.28, f0: base * 1.03, f1: base * 0.96, vol: 0.048 },
      { delay: 0.42, dur: 0.16, f0: base * 1.05, f1: base, vol: 0.042 },
      { delay: 0.62, dur: 0.56, f0: base, f1: base * 0.88, vol: 0.055 },
    ];

    for (let i = 0; i < syllables.length; i++) {
      const s = syllables[i];
      const t0 = now + s.delay;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(s.f0, t0);
      osc.frequency.exponentialRampToValueAtTime(s.f1, t0 + s.dur);
      g.gain.setValueAtTime(EPS, t0);
      g.gain.linearRampToValueAtTime(s.vol, t0 + 0.05);
      g.gain.exponentialRampToValueAtTime(EPS, t0 + s.dur);
      osc.connect(g);
      const r = this.routePanned(ctx, g, pan, 0.45, 0.82);
      osc.start(t0);
      osc.stop(t0 + s.dur + 0.03);
      this.bindCleanup(osc, [g, ...r]);
    }
  }

  private playCueWolf(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = randRange(2.1, 2.8);
    const fStart = randRange(245, 290);
    const fPeak = fStart * randRange(1.42, 1.56);

    const osc = ctx.createOscillator();
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const formant = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fPeak, now + dur * 0.32);
    osc.frequency.setValueAtTime(fPeak * 0.98, now + dur * 0.62);
    osc.frequency.exponentialRampToValueAtTime(fStart * 0.82, now + dur);

    vib.type = 'sine';
    vib.frequency.setValueAtTime(5.2, now);
    vibGain.gain.setValueAtTime(4.5, now);

    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(fPeak * 1.4, now);
    formant.Q.setValueAtTime(2.8, now);

    g.gain.setValueAtTime(EPS, now);
    g.gain.linearRampToValueAtTime(0.058, now + dur * 0.28);
    g.gain.exponentialRampToValueAtTime(EPS, now + dur);

    vib.connect(vibGain);
    vibGain.connect(osc.frequency);
    osc.connect(formant);
    formant.connect(g);
    const r = this.routePanned(ctx, g, pan, 0.38, 0.9);

    osc.start(now);
    vib.start(now);
    osc.stop(now + dur + 0.04);
    vib.stop(now + dur + 0.04);
    this.bindGroupCleanup([osc, vib], [vibGain, formant, g, ...r]);
  }

  private playCueRustedBell(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const bellChoices = [146.83, 164.81, 196.0, 220.0];
    const base = bellChoices[Math.floor(Math.random() * bellChoices.length)];
    this.triggerBellHit(ctx, base, now, 3.1, 0.075, 0.92, pan);
  }

  private playCueMarshBubbles(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const t0 = now + i * randRange(0.09, 0.19);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const f0 = randRange(130, 240);
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f0 * randRange(2.3, 3.1), t0 + 0.07);
      g.gain.setValueAtTime(EPS, t0);
      g.gain.linearRampToValueAtTime(0.055, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(EPS, t0 + 0.085);
      osc.connect(g);
      const r = this.routePanned(ctx, g, pan, 0.65, 0.45);
      osc.start(t0);
      osc.stop(t0 + 0.09);
      this.bindCleanup(osc, [g, ...r]);
    }
  }

  private playCueMarshCroak(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const croaks = Math.random() < 0.65 ? 2 : 1;
    for (let i = 0; i < croaks; i++) {
      const t0 = now + i * 0.36;
      const osc = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modGain = ctx.createGain();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(randRange(72, 92), t0);
      osc.frequency.exponentialRampToValueAtTime(58, t0 + 0.22);

      mod.type = 'sine';
      mod.frequency.setValueAtTime(28, t0);
      modGain.gain.setValueAtTime(18, t0);

      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(randRange(380, 520), t0);
      bp.Q.setValueAtTime(4.0, t0);

      g.gain.setValueAtTime(EPS, t0);
      g.gain.linearRampToValueAtTime(0.06, t0 + 0.04);
      g.gain.exponentialRampToValueAtTime(EPS, t0 + 0.24);

      mod.connect(modGain);
      modGain.connect(osc.frequency);
      osc.connect(bp);
      bp.connect(g);
      const r = this.routePanned(ctx, g, pan, 0.5, 0.65);

      osc.start(t0);
      mod.start(t0);
      osc.stop(t0 + 0.26);
      mod.stop(t0 + 0.26);
      this.bindGroupCleanup([osc, mod], [modGain, bp, g, ...r]);
    }
  }

  private playCueWoodCreak(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = randRange(0.75, 1.2);
    const osc = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    osc.type = 'sawtooth';
    const f0 = randRange(95, 155);
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.linearRampToValueAtTime(f0 * randRange(0.68, 0.85), now + dur);

    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(randRange(420, 740), now);
    bp.Q.setValueAtTime(5.5, now);

    g.gain.setValueAtTime(EPS, now);
    g.gain.linearRampToValueAtTime(0.048, now + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(EPS, now + dur);

    osc.connect(bp);
    bp.connect(g);
    const r = this.routePanned(ctx, g, pan, 0.55, 0.65);
    osc.start(now);
    osc.stop(now + dur + 0.04);
    this.bindCleanup(osc, [bp, g, ...r]);
  }

  private playCueDeepRumble(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx || !this.brownNoiseBuffer) return;

    const now = ctx.currentTime;
    const dur = randRange(1.8, 2.5);
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(140, now);
    lp.frequency.exponentialRampToValueAtTime(55, now + dur);
    g.gain.setValueAtTime(EPS, now);
    g.gain.linearRampToValueAtTime(0.11, now + dur * 0.35);
    g.gain.exponentialRampToValueAtTime(EPS, now + dur);
    const src = this.startNoise(ctx, this.brownNoiseBuffer, now, dur + 0.05);
    src.connect(lp);
    lp.connect(g);
    const r = this.routePanned(ctx, g, pan, 0.6, 0.7);
    this.bindCleanup(src, [lp, g, ...r]);
  }

  private playCueSporeWhisper(pan: number): void {
    const ctx = this.readyCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = 1.9;
    const freqs = [randRange(680, 820), randRange(920, 1080)];
    const g = ctx.createGain();
    g.gain.setValueAtTime(EPS, now);
    g.gain.linearRampToValueAtTime(0.032, now + 0.7);
    g.gain.exponentialRampToValueAtTime(EPS, now + dur);
    const r = this.routePanned(ctx, g, pan, 0.35, 0.92);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], now);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.96, now + dur);
      osc.connect(g);
      osc.start(now);
      osc.stop(now + dur + 0.04);
      oscs.push(osc);
    }
    this.bindGroupCleanup(oscs, [g, ...r]);
  }

  // =========================================================================
  // SYNTHESIS PRIMITIVES & CLEANUP HELPERS
  // =========================================================================

  private triggerCrystalChime(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    decay: number,
    vol: number,
    reverbSend: number
  ): void {
    const fund = ctx.createOscillator();
    const over = ctx.createOscillator();
    const overGain = ctx.createGain();
    const out = ctx.createGain();

    fund.type = 'sine';
    over.type = 'triangle';
    fund.frequency.setValueAtTime(freq, startTime);
    over.frequency.setValueAtTime(freq * 2.0, startTime);
    overGain.gain.setValueAtTime(0.24, startTime);

    out.gain.setValueAtTime(EPS, startTime);
    out.gain.linearRampToValueAtTime(vol, startTime + 0.006);
    out.gain.exponentialRampToValueAtTime(EPS, startTime + decay);

    fund.connect(out);
    over.connect(overGain);
    overGain.connect(out);
    const r = this.routeToBus(out, 0.9, reverbSend);

    fund.start(startTime);
    over.start(startTime);
    fund.stop(startTime + decay + 0.02);
    over.stop(startTime + decay + 0.02);
    this.bindGroupCleanup([fund, over], [overGain, out, ...r]);
  }

  private triggerBellHit(
    ctx: AudioContext,
    baseHz: number,
    startTime: number,
    decay: number,
    vol: number,
    reverbSend: number,
    pan = 0
  ): void {
    // Authentic inharmonic ancient iron/bronze bell ratios
    const ratios = [1.0, 2.0, 2.756, 4.07, 5.404];
    const amps = [0.55, 0.34, 0.22, 0.12, 0.06];
    const decayMults = [1.0, 0.78, 0.56, 0.38, 0.25];

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(vol, startTime);

    const routeNodes =
      pan !== 0
        ? this.routePanned(ctx, bus, pan, 0.55, reverbSend)
        : this.routeToBus(bus, 0.8, reverbSend);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < ratios.length; i++) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(baseHz * ratios[i], startTime);
      const d = decay * decayMults[i];
      g.gain.setValueAtTime(EPS, startTime);
      g.gain.linearRampToValueAtTime(amps[i], startTime + 0.008);
      g.gain.exponentialRampToValueAtTime(EPS, startTime + d);
      osc.connect(g);
      g.connect(bus);
      osc.start(startTime);
      osc.stop(startTime + d + 0.03);
      oscs.push(osc);
      this.bindCleanup(osc, [g]);
    }
    this.bindGroupCleanup(oscs, [bus, ...routeNodes]);
  }

  private triggerCathedralChord(
    ctx: AudioContext,
    freqs: number[],
    startTime: number,
    dur: number,
    vol: number,
    cutoffHz: number
  ): void {
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(220, cutoffHz * 0.42), startTime + dur);

    g.gain.setValueAtTime(EPS, startTime);
    g.gain.linearRampToValueAtTime(vol, startTime + 0.08);
    g.gain.exponentialRampToValueAtTime(EPS, startTime + dur);

    filter.connect(g);
    const r = this.routeToBus(g, 0.82, 0.78);

    const oscs: OscillatorNode[] = [];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freqs[i], startTime);
      osc.detune.setValueAtTime(i % 2 === 0 ? -4 : 4, startTime);
      osc.connect(filter);
      osc.start(startTime);
      osc.stop(startTime + dur + 0.04);
      oscs.push(osc);
    }
    this.bindGroupCleanup(oscs, [filter, g, ...r]);
  }

  private startNoise(
    ctx: AudioContext,
    buffer: AudioBuffer,
    startTime: number,
    duration: number
  ): AudioBufferSourceNode {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const maxOffset = Math.max(0.01, buffer.duration - 0.1);
    src.start(startTime, randRange(0, maxOffset));
    src.stop(startTime + duration);
    return src;
  }

  /**
   * Connects an audio node to dry and/or reverb buses, returning any newly
   * allocated intermediate send GainNodes so callers can cleanly disconnect them onended.
   */
  private routeToBus(node: AudioNode, dryLevel: number, reverbLevel: number): AudioNode[] {
    const created: AudioNode[] = [];
    if (!this.ctx || !this.dryBus || !this.reverbSendBus) return created;

    if (dryLevel >= 0.99) {
      node.connect(this.dryBus);
    } else if (dryLevel > 0) {
      const dg = this.ctx.createGain();
      dg.gain.value = dryLevel;
      node.connect(dg);
      dg.connect(this.dryBus);
      created.push(dg);
    }

    if (reverbLevel > 0) {
      const rg = this.ctx.createGain();
      rg.gain.value = reverbLevel;
      node.connect(rg);
      rg.connect(this.reverbSendBus);
      created.push(rg);
    }

    return created;
  }

  private routePanned(
    ctx: AudioContext,
    node: AudioNode,
    pan: number,
    dryLevel: number,
    reverbLevel: number
  ): AudioNode[] {
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      node.connect(panner);
      const busNodes = this.routeToBus(panner, dryLevel, reverbLevel);
      return [panner, ...busNodes];
    }
    return this.routeToBus(node, dryLevel, reverbLevel);
  }

  private bindCleanup(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    source.onended = () => {
      try {
        source.disconnect();
      } catch {
        // Already disconnected
      }
      for (let i = 0; i < nodes.length; i++) {
        try {
          nodes[i].disconnect();
        } catch {
          // Already disconnected
        }
      }
    };
  }

  private bindGroupCleanup(sources: AudioScheduledSourceNode[], sharedNodes: AudioNode[]): void {
    let remaining = sources.length;
    if (remaining === 0) return;

    for (let i = 0; i < sources.length; i++) {
      const src = sources[i];
      const prevHandler = src.onended;
      src.onended = (ev: Event) => {
        if (prevHandler) {
          prevHandler.call(src, ev);
        }
        try {
          src.disconnect();
        } catch {
          // Already disconnected
        }
        remaining -= 1;
        if (remaining <= 0) {
          for (let j = 0; j < sharedNodes.length; j++) {
            try {
              sharedNodes[j].disconnect();
            } catch {
              // Already disconnected
            }
          }
        }
      };
    }
  }
}
