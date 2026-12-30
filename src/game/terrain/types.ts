import type * as THREE from 'three';
import type { BiomeId, BiomeMeta, SurfaceType, WorldCollider } from '../types';

export type { BiomeId, BiomeMeta, SurfaceType, WorldCollider };

export const BIOME_IDS: readonly BiomeId[] = [
  'lantern_clearing',
  'whispering_pines',
  'moss_ruins',
  'blackwater_marsh',
  'moonlit_barrows',
  'briar_hollow',
  'obsidian_citadel',
];

export const BIOME_COUNT = BIOME_IDS.length;
export const CELL_SIZE = 16;
export const PLAYABLE_BOUND = 236;
export const CLIFF_START = 238;

// Bridge of Cinders & Obsidian Citadel geometry constants
export const BRIDGE_HALF_WIDTH = 5.5;
export const BRIDGE_Z_NORTH = -174;
export const BRIDGE_Z_SOUTH = -142;
export const BRIDGE_ELEVATION = 7.2;

export const COLISEUM_X = 0;
export const COLISEUM_Z = -206;
export const COLISEUM_RADIUS = 34;
export const COLISEUM_ELEVATION = 9.0;

export const RAVINE_CENTER_Z = -158;
export const RAVINE_FLOOR_Y = -9.0;
export const RAVINE_BLOCK_HALF_WIDTH = 14.5;

// Classic 4x4 Bayer matrix normalized to [-0.5, +0.5] for subtle PS1 Gouraud dither
export const BAYER_4X4: readonly number[] = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5,
].map((v) => v / 15 - 0.5);

export interface RoadSegmentFlat {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  abx: number;
  abz: number;
  abLenSq: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BoardwalkSegmentFlat {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  abx: number;
  abz: number;
  abLenSq: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface PlateauDef {
  x: number;
  z: number;
  flatRadius: number;
  blendRadius: number;
  targetY: number;
  strength: number;
}

export interface IndexedCollider {
  collider: WorldCollider;
  stamp: number;
}

export interface BiomeColorData {
  id: BiomeId;
  meta: BiomeMeta;
  fogColor: THREE.Color;
  ambientColor: THREE.Color;
  // Linear vertex-color multiplier derived from biome groundTint, calibrated for textures.forestDirt
  groundLinR: number;
  groundLinG: number;
  groundLinB: number;
  // Parsed minimap base sRGB [0..255]
  mapR: number;
  mapG: number;
  mapB: number;
}

export interface StoneZone {
  x: number;
  z: number;
  radiusSq: number;
}

export interface RavineFrame {
  perpDist: number;
  nx: number;
  nz: number;
  fadeX: number;
}

export interface NearestRoadResult {
  distSq: number;
  cx: number;
  cz: number;
}

export interface TerrainAtmosphere {
  fogColor: THREE.Color;
  fogDensity: number;
  ambientColor: THREE.Color;
}

export interface CollisionResult {
  x: number;
  z: number;
  collided: boolean;
}
