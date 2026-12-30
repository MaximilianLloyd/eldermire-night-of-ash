/**
 * Procedural Dark-Gothic Soundtrack Themes for ELDERMIRE: NIGHT OF ASH.
 * Inspired by PS1/PS2 dark fantasy RPGs (King's Field, Castlevania, Dark Souls).
 * All four themes share a D-minor tonal center so ~1.8s crossfades stay harmonious.
 */

export type MusicThemeId = 'hearth' | 'explore' | 'combat' | 'boss';

export const MUSIC_THEME_IDS: readonly MusicThemeId[] = [
  'hearth',
  'explore',
  'combat',
  'boss',
] as const;

export interface MusicGameState {
  inSafeZone: boolean;
  inCombat: boolean;
  bossActive: boolean;
  bloodMoon: boolean;
  paused: boolean;
}

export type DrumHitType = 'kick' | 'timpani' | 'tom' | 'rim';

export interface DrumStep {
  hit: DrumHitType;
  vel: number;
  pitchMidi?: number;
}

export interface ChordBar {
  name: string;
  bass: number;
  voicing: readonly number[];
  arp: readonly (number | null)[];
  ostinato?: readonly (number | null)[];
  bell?: readonly (number | null)[];
}

export interface ThemeMixProfile {
  padGain: number;
  droneGain: number;
  pluckGain: number;
  ostinatoGain: number;
  bellGain: number;
  drumGain: number;
  reverbSend: number;
  filterCutoffHz: number;
  choirFormant: 'oo' | 'ah' | 'ominous';
  pluckStyle: 'harp' | 'lute' | 'harpsichord';
  padStyle: 'choir' | 'organ' | 'hybrid';
}

export interface MusicThemeDef {
  id: MusicThemeId;
  title: string;
  mood: string;
  bpm: number;
  /** Sequencer steps per beat (3 = 6/8 medieval lilt, 4 = 16th-note 4/4). */
  stepsPerBeat: number;
  stepsPerBar: number;
  rootMidi: number;
  scale: readonly number[];
  bars: readonly ChordBar[];
  drumPattern: readonly (DrumStep | null)[];
  drumFillPattern?: readonly (DrumStep | null)[];
  mix: ThemeMixProfile;
}

/** Dark medieval & gothic pitch-class interval scales relative to root. */
export const DARK_SCALES = {
  naturalMinor: [0, 2, 3, 5, 7, 8, 10] as readonly number[],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11] as readonly number[],
  phrygian: [0, 1, 3, 5, 7, 8, 10] as readonly number[],
  dorian: [0, 2, 3, 5, 7, 9, 10] as readonly number[],
} as const;

/** Dual formant bandpass frequencies & Q factors [f1, q1, f2, q2] for gothic choir synthesis. */
export const CHOIR_FORMANTS = {
  oo: [320, 4.2, 820, 5.0],
  ah: [640, 3.8, 1180, 4.5],
  ominous: [430, 4.0, 960, 4.8],
} as const;

/** Converts a MIDI note number (A4 = 69 -> 440 Hz) to frequency in Hz. */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** Maps a signed scale degree (supports multi-octave & negative degrees) to MIDI. */
export function scaleDegreeToMidi(
  rootMidi: number,
  scale: readonly number[],
  degree: number
): number {
  const len = scale.length;
  const oct = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return rootMidi + oct * 12 + scale[idx];
}

/** Resolves the active dark-gothic soundtrack theme from live game state. */
export function resolveThemeFromState(state: MusicGameState): MusicThemeId {
  if (state.bossActive) return 'boss';
  if (state.bloodMoon && !state.inSafeZone) return 'boss';
  if (state.inCombat) return 'combat';
  if (state.inSafeZone) return 'hearth';
  return 'explore';
}

const _ = null;
const d = (hit: DrumHitType, vel: number, pitchMidi?: number): DrumStep =>
  pitchMidi !== undefined ? { hit, vel, pitchMidi } : { hit, vel };

const bar = (
  name: string,
  bass: number,
  voicing: readonly number[],
  arp: readonly (number | null)[],
  ostinato?: readonly (number | null)[],
  bell?: readonly (number | null)[]
): ChordBar => ({ name, bass, voicing, arp, ostinato, bell });

// MIDI reference (D minor / Harmonic minor / Phrygian):
// G1=31 A1=33 Bb1=34 C2=36 C#2=37 D2=38 Eb2=39 E2=40 F2=41 G2=43 A2=45 Bb2=46
// C3=48 C#3=49 D3=50 Eb3=51 E3=52 F3=53 G3=55 A3=57 Bb3=58 B3=59
// C4=60 C#4=61 D4=62 Eb4=63 E4=64 F4=65 G4=67 A4=69 Bb4=70 B4=71
// C5=72 C#5=73 D5=74 Eb5=75 E5=76 F5=77 G5=79 A5=81 Bb5=82

/** 1. HEARTH — "Ashen Vigil" (Lantern Clearing & Sanctuary Shrines) */
const HEARTH_THEME: MusicThemeDef = {
  id: 'hearth',
  title: 'Ashen Vigil',
  mood: 'Warm mournful D-minor medieval harp/lute arpeggios and soft sanctuary choir pad',
  bpm: 64,
  stepsPerBeat: 3,
  stepsPerBar: 12,
  rootMidi: 50,
  scale: DARK_SCALES.naturalMinor,
  mix: {
    padGain: 0.36, droneGain: 0.24, pluckGain: 0.42, ostinatoGain: 0,
    bellGain: 0.14, drumGain: 0, reverbSend: 0.62, filterCutoffHz: 3300,
    choirFormant: 'oo', pluckStyle: 'harp', padStyle: 'choir',
  },
  drumPattern: [_, _, _, _, _, _, _, _, _, _, _, _],
  bars: [
    bar('Dm9', 38, [50, 57, 64, 65], [62, 69, 65, 64, 62, 57, 65, 69, 74, 72, 69, 65], undefined, [74, _, _, _, _, _, _, _, _, _, _, _]),
    bar('BbMaj7', 34, [46, 53, 57, 62], [58, 65, 62, 57, 53, 62, 70, 69, 65, 62, 57, 53]),
    bar('Cadd9', 36, [48, 55, 62, 64], [60, 67, 64, 62, 60, 55, 64, 67, 72, 71, 67, 64]),
    bar('Asus4-A', 33, [45, 52, 57, 61], [57, 64, 62, 61, 57, 52, 57, 61, 64, 69, 67, 64], undefined, [_, _, _, _, _, _, 69, _, _, _, _, _]),
    bar('Dm', 38, [50, 53, 57, 62], [62, 65, 69, 74, 69, 65, 64, 67, 69, 72, 69, 67]),
    bar('Gm7', 43, [43, 50, 53, 58], [55, 62, 70, 69, 67, 62, 65, 69, 67, 65, 62, 58]),
    bar('Bb-C', 34, [46, 53, 58, 62], [58, 62, 65, 69, 65, 62, 60, 64, 67, 72, 67, 64]),
    bar('Dm(add9)', 38, [50, 57, 62, 64], [62, 69, 65, 64, 62, 57, 62, _, 57, _, 50, _], undefined, [74, _, _, _, _, _, _, _, _, _, _, _]),
  ],
};

/** 2. EXPLORE — "Hollow Canopy" (Dark Forest, Ruins, Barrows, Marsh) */
const EXPLORE_THEME: MusicThemeDef = {
  id: 'explore',
  title: 'Hollow Canopy',
  mood: 'Haunting low cello pedal, sparse minor pipe organ chords, and distant cathedral bells',
  bpm: 56,
  stepsPerBeat: 4,
  stepsPerBar: 16,
  rootMidi: 50,
  scale: DARK_SCALES.phrygian,
  mix: {
    padGain: 0.36, droneGain: 0.44, pluckGain: 0.18, ostinatoGain: 0,
    bellGain: 0.36, drumGain: 0.16, reverbSend: 0.72, filterCutoffHz: 2800,
    choirFormant: 'oo', pluckStyle: 'lute', padStyle: 'organ',
  },
  drumPattern: [d('kick', 0.42), _, _, _, _, _, _, _, _, _, _, _, _, _, _, _],
  drumFillPattern: [d('kick', 0.45), _, _, _, _, _, _, _, d('timpani', 0.35, 38), _, _, _, _, _, _, _],
  bars: [
    bar('Dm(open)', 38, [50, 57, 62, 65], [_, _, _, _, 65, _, _, 64, _, _, _, _, 62, _, _, _], undefined, [69, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _]),
    bar('Dm/C', 36, [48, 55, 62, 65], [_, _, 57, _, _, _, _, _, 60, _, _, _, _, _, 57, _], undefined, [_, _, _, _, _, _, _, _, 74, _, _, _, _, _, _, _]),
    bar('BbMaj7', 34, [46, 53, 57, 62], [_, _, _, _, 62, _, _, _, _, _, 58, _, _, _, _, _], undefined, [_, _, _, _, _, _, _, _, _, _, _, _, 65, _, _, _]),
    bar('Eb(Phryg)', 39, [51, 58, 62, 67], [_, _, 67, _, _, _, 65, _, _, _, 63, _, _, _, _, _], undefined, [_, _, _, _, 75, _, _, _, _, _, _, _, _, _, _, _]),
    bar('Dm', 38, [50, 57, 65], [_, _, _, _, _, _, 62, _, _, _, _, _, 64, _, 62, _], undefined, [74, _, _, _, _, _, _, _, _, _, 69, _, _, _, _, _]),
    bar('Gm6', 31, [43, 50, 55, 58], [_, _, _, _, 58, _, _, 57, _, _, 55, _, _, _, _, _], undefined, [_, _, _, _, _, _, _, _, 67, _, _, _, _, _, _, _]),
    bar('A7b9', 33, [45, 52, 58, 61], [_, _, 61, _, _, _, _, _, 58, _, _, _, 57, _, _, _], undefined, [_, _, _, _, 73, _, _, _, _, _, _, _, 69, _, _, _]),
    bar('Dm(void)', 38, [50, 57, 62], [_, _, _, _, 57, _, _, _, _, _, _, _, _, _, _, _], undefined, [62, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _]),
  ],
};

/** 3. COMBAT — "Iron & Ash" (Active Skirmishes) */
const COMBAT_THEME: MusicThemeDef = {
  id: 'combat',
  title: 'Iron & Ash',
  mood: 'Driving war-drum pulse, tense brass/string ostinato, and sharp harpsichord stabs',
  bpm: 118,
  stepsPerBeat: 4,
  stepsPerBar: 16,
  rootMidi: 50,
  scale: DARK_SCALES.harmonicMinor,
  mix: {
    padGain: 0.24, droneGain: 0.32, pluckGain: 0.36, ostinatoGain: 0.44,
    bellGain: 0.14, drumGain: 0.62, reverbSend: 0.38, filterCutoffHz: 3900,
    choirFormant: 'ah', pluckStyle: 'harpsichord', padStyle: 'organ',
  },
  drumPattern: [
    d('kick', 0.96), _, _, d('tom', 0.52, 45),
    d('rim', 0.54), _, d('kick', 0.78), _,
    d('timpani', 0.88, 38), _, d('tom', 0.62, 43), _,
    d('rim', 0.72), _, d('kick', 0.74), d('tom', 0.48, 45),
  ],
  drumFillPattern: [
    d('kick', 0.95), _, _, d('tom', 0.55, 45),
    d('rim', 0.6), _, d('kick', 0.8), _,
    d('timpani', 0.88, 45), _, d('tom', 0.68, 43), d('tom', 0.62, 41),
    d('timpani', 0.92, 38), d('tom', 0.72, 45), d('timpani', 0.82, 36), d('timpani', 0.9, 33),
  ],
  bars: [
    bar('Dm', 38, [50, 57, 62, 65], [_, _, 69, _, _, _, 65, _, _, _, 74, _, 72, _, 69, _], [50, _, 50, 53, 50, _, 57, _, 50, _, 55, 53, 50, _, 52, 53]),
    bar('Dm/C', 36, [48, 57, 62, 65], [_, _, 69, _, _, _, 67, _, _, _, 65, _, 64, _, 62, _], [48, _, 48, 53, 48, _, 57, _, 48, _, 55, 53, 48, _, 52, 50]),
    bar('Bb', 34, [46, 53, 58, 62], [_, _, 70, _, _, _, 69, _, _, _, 65, _, 62, _, 65, _], [46, _, 46, 50, 46, _, 53, _, 46, _, 52, 50, 46, _, 48, 50]),
    bar('A7', 33, [45, 52, 55, 61], [_, _, 73, _, 70, _, 69, _, _, _, 67, _, 64, _, 61, _], [45, _, 45, 49, 52, _, 55, _, 52, _, 49, 45, 49, _, 52, 55], [69, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _]),
    bar('Gm', 31, [43, 50, 55, 58], [_, _, 74, _, _, _, 70, _, _, _, 67, _, 69, _, 70, _], [43, _, 43, 46, 43, _, 50, _, 43, _, 48, 46, 43, _, 45, 46]),
    bar('Dm/F', 41, [53, 57, 62, 65], [_, _, 77, _, _, _, 74, _, _, _, 69, _, 72, _, 74, _], [41, _, 41, 45, 41, _, 50, _, 41, _, 48, 45, 41, _, 43, 45]),
    bar('Eb-Edim', 39, [51, 55, 58, 63], [_, _, 75, _, 74, _, 70, _, _, _, 73, _, 70, _, 67, _], [39, _, 39, 43, 46, _, 43, _, 40, _, 40, 43, 46, _, 49, 46]),
    bar('A7-Turn', 33, [45, 52, 57, 61], [69, _, 73, _, 76, _, 79, _, 77, _, 76, _, 73, _, 69, _], [45, _, 45, 52, 45, _, 55, 53, 52, _, 49, _, 52, 55, 57, 49], [_, _, _, _, _, _, _, _, 73, _, _, _, _, _, _, _]),
  ],
};

/** 4. BOSS — "Blood Moon Cataclysm" (Boss Encounters & Blood Moon) */
const BOSS_THEME: MusicThemeDef = {
  id: 'boss',
  title: 'Blood Moon Cataclysm',
  mood: 'Pounding timpani, gothic choir fifths, frantic harmonic-minor arpeggios, ominous bells',
  bpm: 136,
  stepsPerBeat: 4,
  stepsPerBar: 16,
  rootMidi: 50,
  scale: DARK_SCALES.harmonicMinor,
  mix: {
    padGain: 0.5, droneGain: 0.4, pluckGain: 0.42, ostinatoGain: 0.36,
    bellGain: 0.48, drumGain: 0.78, reverbSend: 0.56, filterCutoffHz: 4100,
    choirFormant: 'ominous', pluckStyle: 'harpsichord', padStyle: 'hybrid',
  },
  drumPattern: [
    d('timpani', 1.0), _, d('kick', 0.78), _,
    d('timpani', 0.86), _, d('tom', 0.68, 45), d('kick', 0.62),
    d('timpani', 0.96), _, d('kick', 0.82), _,
    d('timpani', 0.92), d('rim', 0.66), d('tom', 0.76, 43), d('tom', 0.7, 41),
  ],
  drumFillPattern: [
    d('timpani', 1.0), _, d('kick', 0.82), _,
    d('timpani', 0.88), _, d('kick', 0.76), d('tom', 0.68, 45),
    d('timpani', 0.95), d('tom', 0.72, 43), d('timpani', 0.92), d('tom', 0.76, 41),
    d('timpani', 0.98), d('timpani', 0.84, 36), d('timpani', 0.9, 34), d('timpani', 1.0, 33),
  ],
  bars: [
    bar('Dm5', 38, [50, 57, 62, 69], [74, 69, 65, 62, 64, 65, 69, 74, 77, 74, 69, 65, 76, 74, 73, 69], [38, _, 38, 38, 45, _, 38, _, 38, _, 41, 40, 38, _, 45, _], [62, _, _, _, _, _, _, _, 69, _, _, _, _, _, _, _]),
    bar('Eb5', 39, [51, 58, 63, 70], [75, 70, 67, 63, 65, 67, 70, 75, 79, 75, 70, 67, 77, 75, 74, 70], [39, _, 39, 39, 46, _, 39, _, 39, _, 43, 41, 39, _, 46, _], [63, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _]),
    bar('Gm5', 31, [43, 50, 55, 62], [79, 74, 70, 67, 69, 70, 74, 79, 82, 79, 74, 70, 81, 79, 77, 74], [43, _, 43, 43, 50, _, 43, _, 43, _, 46, 45, 43, _, 50, _], [67, _, _, _, _, _, _, _, 74, _, _, _, _, _, _, _]),
    bar('A5-A7b9', 33, [45, 52, 57, 61], [69, 73, 76, 79, 82, 79, 76, 73, 69, 70, 73, 76, 79, 77, 76, 73], [45, _, 45, 45, 52, _, 45, _, 46, _, 45, 43, 41, _, 40, 37], [69, _, _, _, _, _, _, _, _, _, _, _, 73, _, _, _]),
    bar('Bb5', 34, [46, 53, 58, 65], [82, 77, 74, 70, 72, 74, 77, 82, 81, 77, 74, 70, 72, 74, 77, 81], [34, _, 34, 34, 41, _, 34, _, 34, _, 38, 36, 34, _, 41, _], [70, _, _, _, _, _, _, _, _, _, _, _, _, _, _, _]),
    bar('C#dim7', 37, [49, 55, 58, 64], [73, 76, 79, 82, 79, 76, 73, 70, 76, 79, 82, 79, 76, 73, 70, 67], [37, _, 37, 40, 43, _, 40, _, 37, _, 43, 46, 43, _, 40, 37], [76, _, _, _, _, _, _, _, 70, _, _, _, _, _, _, _]),
    bar('Dm-Eb', 38, [50, 57, 65, 69], [74, 69, 65, 69, 74, 77, 81, 77, 75, 70, 67, 70, 75, 79, 82, 79], [38, _, 38, 45, 38, _, 41, _, 39, _, 39, 46, 39, _, 43, _], [74, _, _, _, _, _, _, _, 75, _, _, _, _, _, _, _]),
    bar('A5(Doom)', 33, [45, 52, 57, 64], [81, 79, 77, 76, 74, 73, 70, 69, 67, 69, 70, 73, 76, 79, 81, 73], [45, _, 45, 45, 52, _, 45, 45, 40, _, 41, 43, 45, 46, 49, 45], [57, _, _, _, _, _, _, _, 64, _, _, _, _, _, _, _]),
  ],
};

export const MUSIC_THEMES: Record<MusicThemeId, MusicThemeDef> = {
  hearth: HEARTH_THEME,
  explore: EXPLORE_THEME,
  combat: COMBAT_THEME,
  boss: BOSS_THEME,
};

export function getMusicTheme(id: MusicThemeId): MusicThemeDef {
  return MUSIC_THEMES[id];
}
