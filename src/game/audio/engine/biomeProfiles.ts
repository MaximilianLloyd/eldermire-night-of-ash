import type { BiomeId, SurfaceType, WeaponClass } from '../../types';
import type { BiomeAudioProfile } from './types';

export const BIOME_PROFILES: Record<BiomeId, BiomeAudioProfile> = {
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

/**
 * Playtester 3 surface calibration: iron boots on stone crunch prominently
 * over softer grass steps, while dirt/water/wood hold a balanced midrange.
 */
export const FOOTSTEP_SURFACE_VOLUMES: Record<SurfaceType, { walk: number; sprint: number }> = {
  stone: { walk: 0.62, sprint: 0.78 },
  grass: { walk: 0.36, sprint: 0.52 },
  dirt: { walk: 0.46, sprint: 0.66 },
  water: { walk: 0.46, sprint: 0.66 },
  wood: { walk: 0.46, sprint: 0.66 },
};

export const HEAVY_WEAPON_CLASSES: ReadonlySet<WeaponClass> = new Set<WeaponClass>([
  'axe',
  'greatsword',
  'polearm',
  'scythe',
]);
