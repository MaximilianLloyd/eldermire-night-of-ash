import type { Vec3Like } from '../../spatialAudio';

export type AmbientCueType =
  | 'owl'
  | 'wolf'
  | 'bell'
  | 'marsh_bubble'
  | 'marsh_croak'
  | 'wood_creak'
  | 'deep_rumble'
  | 'spore_whisper';

export interface BiomeAudioProfile {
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

export type SpellSfxId = 'crescent' | 'flame_nova' | 'phantom_step' | 'moon_judgment';

export type SmashKind = 'crate' | 'barrel' | 'urn' | 'bones';

export interface AudioBusGraph {
  dryBus: GainNode;
  reverbSendBus: GainNode;
  reverbReturnBus: GainNode;
  ambientDuckBus: GainNode;
  ambientReverbDuckBus: GainNode;
  worldDuckBus: GainNode;
  worldReverbDuckBus: GainNode;
  masterGain: GainNode;
  masterFilter: BiquadFilterNode;
  compressor: DynamicsCompressorNode;
}

export interface NoiseAndCurveBank {
  whiteNoiseBuffer: AudioBuffer | null;
  pinkNoiseBuffer: AudioBuffer | null;
  brownNoiseBuffer: AudioBuffer | null;
  softClipCurve: Float32Array<ArrayBuffer> | null;
  gritClipCurve: Float32Array<ArrayBuffer> | null;
}

export interface SynthRuntime {
  readyCtx(): AudioContext | null;
  getBuffers(): NoiseAndCurveBank;
  routeToBus(node: AudioNode, dryLevel: number, reverbLevel: number): AudioNode[];
  routePanned(
    ctx: AudioContext,
    node: AudioNode,
    pan: number,
    dryLevel: number,
    reverbLevel: number
  ): AudioNode[];
  routeSpatialOrBus(
    ctx: AudioContext,
    node: AudioNode,
    pos: Vec3Like | undefined,
    dryLevel: number,
    reverbLevel: number,
    refDistance?: number,
    maxDistance?: number
  ): AudioNode[];
  startNoise(
    ctx: AudioContext,
    buffer: AudioBuffer,
    startTime: number,
    duration: number
  ): AudioBufferSourceNode;
  bindCleanup(source: AudioScheduledSourceNode, nodes: AudioNode[]): void;
  bindGroupCleanup(sources: AudioScheduledSourceNode[], sharedNodes: AudioNode[]): void;
}

export const EPS = 0.0001;
/** ~-8 dB attenuation for ambient and world-emitter buses when UI menus are open */
export const MENU_DUCK_GAIN = 0.398;
export const MASTER_FILTER_ACTIVE_HZ = 13500;
export const MASTER_FILTER_DUCKED_HZ = 1400;

/**
 * Verified expansion WAV files residing in `public/sfx/` that may sit outside
 * the base spatial manifest and are warmed lazily once base preload completes.
 */
export const EXPANSION_SFX_IDS: readonly string[] = [
  'spell_crescent',
  'spell_flame_nova',
  'spell_phantom_step',
  'spell_moon_judgment',
  'smash_crate',
  'smash_barrel',
  'smash_urn',
  'smash_bones',
  'forge_anvil',
  'npc_whisper',
  'riposte_boom',
  'weather_thunder_1',
  'weather_thunder_2',
  'weather_rain_loop',
] as const;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
