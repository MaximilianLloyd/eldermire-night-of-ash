import type { SpatialAudioEngine, Vec3Like } from '../../spatialAudio';
import type { BiomeId } from '../../types';
import { playProceduralBiomeCue, triggerBossPulseStep } from './ambientCues';
import { BIOME_PROFILES } from './biomeProfiles';
import {
  EPS,
  clamp,
  randRange,
  type AmbientCueType,
  type AudioBusGraph,
  type NoiseAndCurveBank,
  type SynthRuntime,
} from './types';

/**
 * Continuous nocturnal wind, deep canopy rumble, ancient minor drone bed
 * (with 45 Hz sub-cleanup highpass and boss mix headroom), boss war-drum
 * sequencer, and distant biome atmospheric cues.
 */
export class AmbientSoundBed {
  private ctx: AudioContext | null = null;
  private ambientReverbSend: GainNode | null = null;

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
  private droneHighpass: BiquadFilterNode | null = null;
  private droneGain: GainNode | null = null;
  private droneLfo: OscillatorNode | null = null;
  private droneLfoGain: GainNode | null = null;
  private windLfo: OscillatorNode | null = null;
  private windLfoGain: GainNode | null = null;

  private currentBiome: BiomeId = 'lantern_clearing';
  private bossIntensity = 0;
  private bossStepAccum = 0;
  private bossStepIndex = 0;
  private nextCueTimer = 5.5;
  private windGustTimer = 8.0;
  private gustActiveRemaining = 0;

  public start(ctx: AudioContext, buses: AudioBusGraph, buffers: NoiseAndCurveBank): void {
    if (!buffers.pinkNoiseBuffer || !buffers.brownNoiseBuffer) return;
    this.ctx = ctx;

    const now = ctx.currentTime;

    this.ambientReverbSend = ctx.createGain();
    this.ambientReverbSend.gain.value = 0.45;
    this.ambientReverbSend.connect(buses.ambientReverbDuckBus);

    // 1. Nocturnal forest wind (filtered pink noise + slow breathing LFO)
    this.windSource = ctx.createBufferSource();
    this.windSource.buffer = buffers.pinkNoiseBuffer;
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
    this.windGain.connect(buses.ambientDuckBus);
    this.windGain.connect(this.ambientReverbSend);

    // 2. Deep canopy/cavern rumble wind (lowpassed brown noise)
    this.deepWindSource = ctx.createBufferSource();
    this.deepWindSource.buffer = buffers.brownNoiseBuffer;
    this.deepWindSource.loop = true;

    this.deepWindFilter = ctx.createBiquadFilter();
    this.deepWindFilter.type = 'lowpass';
    this.deepWindFilter.frequency.value = 220;

    this.deepWindGain = ctx.createGain();
    this.deepWindGain.gain.setValueAtTime(EPS, now);

    this.deepWindSource.connect(this.deepWindFilter);
    this.deepWindFilter.connect(this.deepWindGain);
    this.deepWindGain.connect(buses.ambientDuckBus);

    // 3. Ancient minor drone pad (sub-octave + detuned dark saw pair + interval)
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 220;
    this.droneFilter.Q.value = 1.6;

    // Playtester 3 Boss Mix Headroom: 45 Hz highpass keeps sub-mud off the compressor
    // so boss_shockwave and parry_clang punch through cleanly
    this.droneHighpass = ctx.createBiquadFilter();
    this.droneHighpass.type = 'highpass';
    this.droneHighpass.frequency.value = 45;
    this.droneHighpass.Q.value = 0.707;

    this.droneLfo = ctx.createOscillator();
    this.droneLfo.type = 'sine';
    this.droneLfo.frequency.value = 0.062;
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

    this.droneFilter.connect(this.droneHighpass);
    this.droneHighpass.connect(this.droneGain);
    this.droneGain.connect(buses.ambientDuckBus);
    this.droneGain.connect(this.ambientReverbSend);

    this.windSource.start(now);
    this.deepWindSource.start(now);
    this.windLfo.start(now);
    this.droneSubOsc.start(now);
    this.droneRootOscA.start(now);
    this.droneRootOscB.start(now);
    this.droneIntervalOsc.start(now);
    this.droneLfo.start(now);

    this.applyBiomeTargets(this.currentBiome, 0, true);
  }

  public update(
    biome: BiomeId,
    inBossFight: boolean,
    dt: number,
    isRunning: boolean,
    spatial: SpatialAudioEngine,
    rt: SynthRuntime
  ): void {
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

    if (!isRunning) return;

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

    // Boss war-drum rhythmic pulse (16-step dark ritual pulse at ~108 BPM)
    if (this.bossIntensity > 0.06) {
      const stepDuration = 0.278;
      this.bossStepAccum += safeDt;
      if (this.bossStepAccum >= stepDuration) {
        this.bossStepAccum %= stepDuration;
        triggerBossPulseStep(rt, this.currentBiome, this.bossStepIndex, this.bossIntensity);
        this.bossStepIndex = (this.bossStepIndex + 1) % 16;
      }
    } else {
      this.bossStepAccum = 0;
      this.bossStepIndex = 0;
    }

    // Distant atmospheric cues (suppressed during intense boss battle)
    if (!inBossFight) {
      this.nextCueTimer -= safeDt;
      if (this.nextCueTimer <= 0) {
        this.triggerBiomeCue(biome, spatial, rt);
        this.nextCueTimer = randRange(8.5, 17.5);
      }
    } else {
      this.nextCueTimer = Math.max(this.nextCueTimer, 4.0);
    }
  }

  private applyBiomeTargets(biome: BiomeId, bossAmount: number, immediate: boolean): void {
    if (!this.ctx) return;
    const profile = BIOME_PROFILES[biome] ?? BIOME_PROFILES.lantern_clearing;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0.35 : 1.6;

    const rootHz = profile.rootHz;
    const bossIntervalHz = rootHz * 1.4142;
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
      // Playtester 3 Boss Mix Headroom: +0.02 boost (down from +0.045) preserves compressor headroom
      this.droneGain.gain.setTargetAtTime(profile.droneGain + bossAmount * 0.02, now, tau);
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

  private triggerBiomeCue(biome: BiomeId, spatial: SpatialAudioEngine, rt: SynthRuntime): void {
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

    const lPos = spatial.getListenerState().position;
    const angle = Math.random() * Math.PI * 2;
    const dist = randRange(22, 42);
    const cuePos: Vec3Like = {
      x: lPos.x + Math.cos(angle) * dist,
      y: lPos.y + (chosen === 'owl' ? randRange(7, 14) : randRange(0, 4)),
      z: lPos.z + Math.sin(angle) * dist,
    };
    const spatialCueMap: Partial<Record<AmbientCueType, string>> = {
      owl: Math.random() < 0.72 ? 'ambient_owl' : 'ambient_crow',
      wolf: 'ambient_wolf',
      bell: 'ambient_bell',
    };
    const spatialId = spatialCueMap[chosen];
    if (
      spatialId &&
      spatial.playSpatial(spatialId, cuePos, {
        volume: chosen === 'bell' ? 0.75 : 0.68,
        pitchJitter: 0.07,
        refDistance: 10,
        maxDistance: 78,
        rolloffFactor: 1.05,
        reverbSend: 0.52,
      })
    ) {
      return;
    }

    const pan = randRange(-0.78, 0.78);
    playProceduralBiomeCue(rt, chosen, pan);
  }
}
