import type { BiomeId, BiomeMeta, GameSettings, LandmarkInfo, ShrineInfo, ElderSealInfo } from './types';

export const WORLD_SIZE = 520;
export const WORLD_HALF = WORLD_SIZE / 2; // -260 .. +260
export const WATER_LEVEL = -1.6;
export const FOG_GRID_SIZE = 64; // 64x64 fog-of-war cells (~8.1 units each)

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsPreset: 'ps2',
  vertexJitter: true,
  dithering: true,
  scanlines: true,
  masterVolume: 0.65,
  mouseSensitivity: 1.0,
  invertY: false,
};

export const BIOMES: Record<BiomeId, BiomeMeta> = {
  lantern_clearing: {
    id: 'lantern_clearing',
    name: 'The Lantern Clearing',
    subtitle: 'Sanctuary of the Cursed Vigil',
    centerX: 0,
    centerZ: 110,
    radius: 58,
    fogColor: 0x111a28,
    fogDensity: 0.0125,
    ambientColor: 0x455878,
    groundTint: 0x2f3b31,
    dangerTier: 1,
    mapColor: '#37443a',
  },
  whispering_pines: {
    id: 'whispering_pines',
    name: 'Whispering Pines & Gallows Road',
    subtitle: 'Where the Oathbreakers Hang',
    centerX: -105,
    centerZ: 135,
    radius: 95,
    fogColor: 0x0e1720,
    fogDensity: 0.0145,
    ambientColor: 0x3b4d63,
    groundTint: 0x27332b,
    dangerTier: 1,
    mapColor: '#28362c',
  },
  moss_ruins: {
    id: 'moss_ruins',
    name: 'The Moss-Drowned Ruins',
    subtitle: 'Shattered Nave of the First Order',
    centerX: -145,
    centerZ: -10,
    radius: 95,
    fogColor: 0x111c22,
    fogDensity: 0.0155,
    ambientColor: 0x415962,
    groundTint: 0x313c37,
    dangerTier: 2,
    mapColor: '#3c4542',
  },
  blackwater_marsh: {
    id: 'blackwater_marsh',
    name: 'Blackwater Marsh',
    subtitle: 'Fen of the Drowned Legion',
    centerX: -105,
    centerZ: -145,
    radius: 95,
    fogColor: 0x0c1d1a,
    fogDensity: 0.0185,
    ambientColor: 0x33584f,
    groundTint: 0x22332c,
    dangerTier: 3,
    mapColor: '#223b34',
  },
  moonlit_barrows: {
    id: 'moonlit_barrows',
    name: 'The Moonlit Barrows',
    subtitle: 'Tombs of the Forgotten Kings',
    centerX: 135,
    centerZ: 50,
    radius: 100,
    fogColor: 0x151e31,
    fogDensity: 0.013,
    ambientColor: 0x52648b,
    groundTint: 0x313845,
    dangerTier: 3,
    mapColor: '#3b4152',
  },
  briar_hollow: {
    id: 'briar_hollow',
    name: 'Briar Hollow & Fungal Deep',
    subtitle: 'Roots of the Dreaming Rot',
    centerX: 130,
    centerZ: -115,
    radius: 98,
    fogColor: 0x191229,
    fogDensity: 0.0165,
    ambientColor: 0x514475,
    groundTint: 0x2a2439,
    dangerTier: 4,
    mapColor: '#332847',
  },
  obsidian_citadel: {
    id: 'obsidian_citadel',
    name: 'The Obsidian Citadel',
    subtitle: 'Throne of the Ashen Sovereign',
    centerX: 0,
    centerZ: -195,
    radius: 75,
    fogColor: 0x201016,
    fogDensity: 0.014,
    ambientColor: 0x624049,
    groundTint: 0x2d2428,
    dangerTier: 5,
    mapColor: '#452b30',
  },
};

export const BIOME_LIST: BiomeMeta[] = Object.values(BIOMES);

export const SHRINES: ShrineInfo[] = [
  { id: 'shrine_clearing', name: 'Lantern Hearth', biome: 'lantern_clearing', x: 0, z: 112, kindled: true },
  { id: 'shrine_chapel', name: 'Hanged Chapel Brazier', biome: 'whispering_pines', x: -118, z: 145, kindled: false },
  { id: 'shrine_ruins', name: 'Moss Nave Sanctum', biome: 'moss_ruins', x: -130, z: 5, kindled: false },
  { id: 'shrine_marsh', name: 'Bog-Watch Lantern', biome: 'blackwater_marsh', x: -88, z: -125, kindled: false },
  { id: 'shrine_barrows', name: 'Barrow Ridge Cairn', biome: 'moonlit_barrows', x: 118, z: 62, kindled: false },
  { id: 'shrine_briar', name: 'Fungal Hollow Shrine', biome: 'briar_hollow', x: 112, z: -98, kindled: false },
  { id: 'shrine_citadel', name: 'Citadel Bridge Brazier', biome: 'obsidian_citadel', x: 0, z: -136, kindled: false },
];

export const ELDER_SEALS: ElderSealInfo[] = [
  { id: 'seal_ruins', name: 'First Elder Seal — Seal of Stone', biome: 'moss_ruins', x: -172, z: -38, broken: false },
  { id: 'seal_barrows', name: 'Second Elder Seal — Seal of Bone', biome: 'moonlit_barrows', x: 174, z: 24, broken: false },
  { id: 'seal_briar', name: 'Third Elder Seal — Seal of Root', biome: 'briar_hollow', x: 162, z: -148, broken: false },
];

export const LANDMARKS: LandmarkInfo[] = [
  { id: 'lm_lantern_clearing', name: 'The Lantern Clearing', biome: 'lantern_clearing', x: 0, z: 110, radius: 30 },
  { id: 'lm_hanged_chapel', name: 'The Hanged Chapel', biome: 'whispering_pines', x: -148, z: 158, radius: 28, isBossArena: true, bossId: 'boss_gallows_butcher' },
  { id: 'lm_sunken_nave', name: 'Sunken Colonnade & Crypt', biome: 'moss_ruins', x: -162, z: -24, radius: 36 },
  { id: 'lm_witches_circle', name: "Witches' Stone Circle", biome: 'blackwater_marsh', x: -132, z: -162, radius: 32, isBossArena: true, bossId: 'boss_mire_lord' },
  { id: 'lm_forgotten_king_barrow', name: 'Barrow of the Forgotten King', biome: 'moonlit_barrows', x: 168, z: 32, radius: 34, isBossArena: true, bossId: 'boss_barrow_king' },
  { id: 'lm_world_root', name: 'The World-Root Shrine', biome: 'briar_hollow', x: 154, z: -142, radius: 34, isBossArena: true, bossId: 'boss_briar_ancient' },
  { id: 'lm_ravine_bridge', name: 'Bridge of Cinders', biome: 'obsidian_citadel', x: 0, z: -158, radius: 20 },
  { id: 'lm_ashen_coliseum', name: 'Throne of the Ashen Sovereign', biome: 'obsidian_citadel', x: 0, z: -206, radius: 38, isBossArena: true, bossId: 'boss_ashen_sovereign' },
];

export const RARITY_COLORS: Record<string, string> = {
  common: '#b8b2a6',
  uncommon: '#6fd18b',
  rare: '#6aa9ff',
  epic: '#c07bff',
  legendary: '#ffb84d',
};

export const RARITY_HEX: Record<string, number> = {
  common: 0xb8b2a6,
  uncommon: 0x6fd18b,
  rare: 0x6aa9ff,
  epic: 0xc07bff,
  legendary: 0xffb84d,
};

export const ROAD_SEGMENTS: Array<Array<[number, number]>> = [
  // Central Spine: Lantern Clearing north through forest to Citadel Bridge
  [[0, 110], [4, 72], [-8, 30], [6, -15], [-4, -65], [0, -115], [0, -158], [0, -195]],
  // West Fork: Lantern Clearing to Whispering Pines & Hanged Chapel
  [[0, 110], [-36, 120], [-76, 134], [-116, 144], [-148, 158]],
  // Northwest Fork: Center-Mid to Moss-Drowned Ruins & Sunken Colonnade
  [[-8, 30], [-52, 22], [-96, 10], [-132, 2], [-162, -24]],
  // Marsh Path: Ruins North-East to Blackwater Marsh & Witches' Circle
  [[-132, 2], [-122, -48], [-102, -98], [-92, -126], [-132, -162]],
  // East Fork: Lantern Clearing to Moonlit Barrows
  [[0, 110], [44, 96], [88, 78], [122, 60], [168, 32]],
  // Northeast Fork: Barrows North to Briar Hollow & World-Root
  [[122, 60], [134, 8], [126, -46], [116, -96], [154, -142]],
  // High North Crossroad linking Marsh -> Citadel Approach -> Briar Hollow
  [[-92, -126], [-46, -128], [0, -134], [58, -118], [116, -96]],
];

export const PLAYER_CONSTANTS = {
  baseHp: 110,
  hpPerVit: 18,
  baseStamina: 95,
  staminaPerEnd: 12,
  baseStaminaRegen: 26, // per sec
  staminaRegenPerEnd: 1.8,
  walkSpeed: 7.4,
  sprintSpeed: 12.2,
  dodgeSpeed: 13.8,
  dodgeDuration: 0.46,
  dodgeIframes: 0.30,
  dodgeStamina: 22,
  sprintStaminaPerSec: 15,
  parryWindowSec: 0.24,
  blockStaminaDrainPerDamage: 0.7,
  playerRadius: 0.65,
  interactRange: 3.8,
  lockOnRange: 26,
  xpBase: 100,
  xpGrowth: 1.28,
};

export function xpForLevel(level: number): number {
  return Math.floor(PLAYER_CONSTANTS.xpBase * Math.pow(PLAYER_CONSTANTS.xpGrowth, Math.max(0, level - 1)));
}
