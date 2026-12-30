import * as THREE from 'three';
import type {
  BiomeId,
  EnemyArchetypeId,
  EnemyHudInfo,
  RelicDef,
  WeaponDef,
  WeaponElement,
} from './types';
import {
  BIOMES,
  LANDMARKS,
  PLAYER_CONSTANTS,
  SHRINES,
  WORLD_HALF,
} from './config';
import { SeededRNG, clamp, lerp } from './rng';
import type { TerrainSystem } from './terrain';
import type { TextureLibrary } from './textures';
import { applyPS1Material } from './postprocess';
import { getPreloadedModel } from './modelLoader';
import {
  getWeaponById,
  rollEnemyWeaponDrop,
  buildWeaponMesh,
} from './weapons';
import { getRelicById, rollEnemyRelicDrop } from './items';
import type { AttackSwingInfo } from './player';

// ============================================================================
// Public Exported Interfaces
// ============================================================================

export interface EnemyAttackHit {
  enemyId: string;
  enemyName: string;
  damage: number;
  attackerPos: THREE.Vector3;
  unblockable: boolean;
  isBoss: boolean;
}

export interface EnemyProjectileSpawn {
  origin: THREE.Vector3;
  velocity: THREE.Vector3;
  damage: number;
  color: number;
  radius: number;
  enemyId: string;
  enemyName: string;
}

export interface EnemyShockwaveSpawn {
  position: THREE.Vector3;
  maxRadius: number;
  damage: number;
  color: number;
  enemyId: string;
  enemyName: string;
}

export interface EnemyDeathEvent {
  enemyId: string;
  archetype: EnemyArchetypeId;
  name: string;
  isBoss: boolean;
  position: THREE.Vector3;
  xpReward: number;
  droppedWeapon?: WeaponDef;
  droppedRelic?: RelicDef;
  droppedConsumable?: { id: string; count: number };
}

export interface EnemyUpdateCallbacks {
  onEnemyAttackHit: (hit: EnemyAttackHit) => void;
  onProjectileSpawn: (proj: EnemyProjectileSpawn) => void;
  onShockwaveSpawn: (wave: EnemyShockwaveSpawn) => void;
  onEnemyGrowl?: (isBoss: boolean) => void;
  onBossEngage?: (bossName: string) => void;
  onEnemyDeath: (ev: EnemyDeathEvent) => void;
}

export interface PlayerAttackHitResult {
  enemyId: string;
  enemyName: string;
  hitPos: THREE.Vector3;
  damage: number;
  isCrit: boolean;
  killed: boolean;
  staggered: boolean;
  isBoss: boolean;
  isUndead: boolean;
}

// ============================================================================
// Internal AI, Move & Archetype Definitions
// ============================================================================

type EnemyAIState =
  | 'idle'
  | 'patrol'
  | 'alert'
  | 'chase'
  | 'strafe'
  | 'windup'
  | 'swing'
  | 'recover'
  | 'stagger'
  | 'return'
  | 'dying'
  | 'dead';

type MoveAnimStyle =
  | 'chop'
  | 'sweep'
  | 'thrust'
  | 'lunge'
  | 'cast'
  | 'slam'
  | 'bite';

interface EnemyMoveDef {
  id: string;
  kind: 'melee' | 'projectile' | 'slam_shockwave';
  minRange: number;
  maxRange: number;
  damage: number;
  telegraphSec: number;
  activeSec: number;
  recoverySec: number;
  hitRange: number;
  hitArc: number; // full cone radians
  unblockable: boolean;
  lungeSpeed?: number;
  animStyle: MoveAnimStyle;
  projectileCount?: number;
  projectileSpread?: number;
  projectileSpeed?: number;
  projectileColor?: number;
  projectileRadius?: number;
  shockwaveRadius?: number;
  shockwaveDamage?: number;
  shockwaveColor?: number;
  phase2Only?: boolean;
  weight: number;
}

interface ArchetypeConfig {
  id: EnemyArchetypeId;
  name: string;
  subtitle?: string;
  isBoss: boolean;
  isUndead: boolean;
  isFloating: boolean;
  isQuadruped: boolean;
  dangerTier: number;
  maxHp: number;
  maxPoise: number;
  walkSpeed: number;
  chaseSpeed: number;
  strafeSpeed: number;
  preferredRange: number;
  radius: number;
  heightOffset: number;
  scale: number;
  aggroRange: number;
  leashRange: number;
  xpReward: number;
  knockbackResist: number;
  elementWeakness?: WeaponElement;
  elementResist?: WeaponElement;
  guaranteedWeaponId?: string;
  guaranteedRelicId?: string;
  weaponMeshId?: string;
  moves: EnemyMoveDef[];
}

const ARCHETYPES: Record<EnemyArchetypeId, ArchetypeConfig> = {
  // --------------------------------------------------------------------------
  // 8 Regular Enemy Archetypes
  // --------------------------------------------------------------------------
  hollow_woodsman: {
    id: 'hollow_woodsman',
    name: 'Hollow Woodsman',
    isBoss: false,
    isUndead: true,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 1,
    maxHp: 68,
    maxPoise: 28,
    walkSpeed: 2.3,
    chaseSpeed: 4.8,
    strafeSpeed: 2.4,
    preferredRange: 2.0,
    radius: 0.62,
    heightOffset: 1.5,
    scale: 1.0,
    aggroRange: 17,
    leashRange: 34,
    xpReward: 40,
    knockbackResist: 0.15,
    elementWeakness: 'silver',
    moves: [
      {
        id: 'axe_chop',
        kind: 'melee',
        minRange: 0,
        maxRange: 2.6,
        damage: 16,
        telegraphSec: 0.58,
        activeSec: 0.24,
        recoverySec: 0.68,
        hitRange: 2.5,
        hitArc: 1.25,
        unblockable: false,
        animStyle: 'chop',
        weight: 1.4,
      },
      {
        id: 'ragged_hack',
        kind: 'melee',
        minRange: 0,
        maxRange: 2.4,
        damage: 13,
        telegraphSec: 0.48,
        activeSec: 0.22,
        recoverySec: 0.58,
        hitRange: 2.3,
        hitArc: 1.55,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.0,
      },
    ],
  },

  blighted_hound: {
    id: 'blighted_hound',
    name: 'Blighted Hound',
    isBoss: false,
    isUndead: false,
    isFloating: false,
    isQuadruped: true,
    dangerTier: 1,
    maxHp: 54,
    maxPoise: 20,
    walkSpeed: 3.4,
    chaseSpeed: 8.2,
    strafeSpeed: 5.8,
    preferredRange: 3.2,
    radius: 0.65,
    heightOffset: 0.92,
    scale: 1.0,
    aggroRange: 20,
    leashRange: 38,
    xpReward: 46,
    knockbackResist: 0.05,
    elementWeakness: 'ember',
    moves: [
      {
        id: 'leap_bite',
        kind: 'melee',
        minRange: 1.6,
        maxRange: 5.2,
        damage: 15,
        telegraphSec: 0.46,
        activeSec: 0.28,
        recoverySec: 0.56,
        hitRange: 2.6,
        hitArc: 1.1,
        unblockable: false,
        lungeSpeed: 12.0,
        animStyle: 'bite',
        weight: 1.6,
      },
      {
        id: 'feral_snap',
        kind: 'melee',
        minRange: 0,
        maxRange: 2.2,
        damage: 12,
        telegraphSec: 0.36,
        activeSec: 0.18,
        recoverySec: 0.46,
        hitRange: 2.1,
        hitArc: 1.2,
        unblockable: false,
        animStyle: 'bite',
        weight: 1.0,
      },
    ],
  },

  skeleton_swordsman: {
    id: 'skeleton_swordsman',
    name: 'Skeleton Swordsman',
    isBoss: false,
    isUndead: true,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 2,
    maxHp: 88,
    maxPoise: 36,
    walkSpeed: 2.6,
    chaseSpeed: 5.5,
    strafeSpeed: 3.4,
    preferredRange: 2.3,
    radius: 0.58,
    heightOffset: 1.55,
    scale: 1.0,
    aggroRange: 19,
    leashRange: 36,
    xpReward: 65,
    knockbackResist: 0.2,
    elementWeakness: 'silver',
    elementResist: 'venom',
    moves: [
      {
        id: 'clean_slash',
        kind: 'melee',
        minRange: 0,
        maxRange: 2.7,
        damage: 19,
        telegraphSec: 0.54,
        activeSec: 0.22,
        recoverySec: 0.56,
        hitRange: 2.6,
        hitArc: 1.45,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.5,
      },
      {
        id: 'overhead_strike',
        kind: 'melee',
        minRange: 0,
        maxRange: 2.6,
        damage: 23,
        telegraphSec: 0.62,
        activeSec: 0.22,
        recoverySec: 0.64,
        hitRange: 2.5,
        hitArc: 1.15,
        unblockable: false,
        animStyle: 'chop',
        weight: 1.0,
      },
    ],
  },

  skeleton_halberdier: {
    id: 'skeleton_halberdier',
    name: 'Skeleton Halberdier',
    isBoss: false,
    isUndead: true,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 3,
    maxHp: 132,
    maxPoise: 54,
    walkSpeed: 2.4,
    chaseSpeed: 5.0,
    strafeSpeed: 2.8,
    preferredRange: 3.4,
    radius: 0.66,
    heightOffset: 1.85,
    scale: 1.16,
    aggroRange: 20,
    leashRange: 38,
    xpReward: 92,
    knockbackResist: 0.4,
    elementWeakness: 'silver',
    elementResist: 'venom',
    moves: [
      {
        id: 'polearm_sweep',
        kind: 'melee',
        minRange: 0,
        maxRange: 4.1,
        damage: 26,
        telegraphSec: 0.68,
        activeSec: 0.28,
        recoverySec: 0.78,
        hitRange: 4.0,
        hitArc: 1.85,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.5,
      },
      {
        id: 'halberd_cleave',
        kind: 'melee',
        minRange: 0,
        maxRange: 3.9,
        damage: 32,
        telegraphSec: 0.76,
        activeSec: 0.25,
        recoverySec: 0.86,
        hitRange: 3.8,
        hitArc: 1.05,
        unblockable: false,
        animStyle: 'chop',
        weight: 1.1,
      },
      {
        id: 'halberd_thrust',
        kind: 'melee',
        minRange: 1.8,
        maxRange: 4.6,
        damage: 25,
        telegraphSec: 0.60,
        activeSec: 0.24,
        recoverySec: 0.72,
        hitRange: 4.3,
        hitArc: 0.85,
        unblockable: false,
        lungeSpeed: 6.5,
        animStyle: 'thrust',
        weight: 0.9,
      },
    ],
  },

  restless_wraith: {
    id: 'restless_wraith',
    name: 'Restless Wraith',
    isBoss: false,
    isUndead: true,
    isFloating: true,
    isQuadruped: false,
    dangerTier: 3,
    maxHp: 98,
    maxPoise: 26,
    walkSpeed: 3.1,
    chaseSpeed: 5.8,
    strafeSpeed: 4.2,
    preferredRange: 9.5,
    radius: 0.62,
    heightOffset: 1.75,
    scale: 1.06,
    aggroRange: 24,
    leashRange: 42,
    xpReward: 102,
    knockbackResist: 0.2,
    elementWeakness: 'silver',
    moves: [
      {
        id: 'dark_soul_bolt',
        kind: 'projectile',
        minRange: 4.2,
        maxRange: 21.0,
        damage: 22,
        telegraphSec: 0.64,
        activeSec: 0.22,
        recoverySec: 1.05,
        hitRange: 20,
        hitArc: 1.0,
        unblockable: false,
        animStyle: 'cast',
        projectileCount: 1,
        projectileSpread: 0,
        projectileSpeed: 17.5,
        projectileColor: 0x3ef2ff,
        projectileRadius: 0.4,
        weight: 1.8,
      },
      {
        id: 'spectral_lunge',
        kind: 'melee',
        minRange: 0,
        maxRange: 5.0,
        damage: 24,
        telegraphSec: 0.52,
        activeSec: 0.28,
        recoverySec: 0.66,
        hitRange: 3.1,
        hitArc: 1.25,
        unblockable: false,
        lungeSpeed: 11.5,
        animStyle: 'lunge',
        weight: 1.3,
      },
    ],
  },

  mire_lurker: {
    id: 'mire_lurker',
    name: 'Mire Lurker',
    isBoss: false,
    isUndead: false,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 3,
    maxHp: 140,
    maxPoise: 50,
    walkSpeed: 2.3,
    chaseSpeed: 4.7,
    strafeSpeed: 2.8,
    preferredRange: 7.5,
    radius: 0.78,
    heightOffset: 1.35,
    scale: 1.1,
    aggroRange: 22,
    leashRange: 38,
    xpReward: 105,
    knockbackResist: 0.35,
    elementWeakness: 'ember',
    elementResist: 'venom',
    moves: [
      {
        id: 'acid_glob',
        kind: 'projectile',
        minRange: 4.5,
        maxRange: 18.0,
        damage: 23,
        telegraphSec: 0.64,
        activeSec: 0.22,
        recoverySec: 1.05,
        hitRange: 17,
        hitArc: 1.0,
        unblockable: false,
        animStyle: 'cast',
        projectileCount: 1,
        projectileSpread: 0,
        projectileSpeed: 15.0,
        projectileColor: 0x68ff38,
        projectileRadius: 0.44,
        weight: 1.6,
      },
      {
        id: 'toxic_claw',
        kind: 'melee',
        minRange: 0,
        maxRange: 3.0,
        damage: 25,
        telegraphSec: 0.50,
        activeSec: 0.24,
        recoverySec: 0.64,
        hitRange: 2.8,
        hitArc: 1.5,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.5,
      },
    ],
  },

  drowned_knight: {
    id: 'drowned_knight',
    name: 'Drowned Knight',
    isBoss: false,
    isUndead: true,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 4,
    maxHp: 220,
    maxPoise: 88,
    walkSpeed: 2.1,
    chaseSpeed: 4.4,
    strafeSpeed: 2.2,
    preferredRange: 3.1,
    radius: 0.82,
    heightOffset: 2.0,
    scale: 1.28,
    aggroRange: 20,
    leashRange: 40,
    xpReward: 155,
    knockbackResist: 0.7,
    elementWeakness: 'silver',
    moves: [
      {
        id: 'greatsword_sweep',
        kind: 'melee',
        minRange: 0,
        maxRange: 3.8,
        damage: 34,
        telegraphSec: 0.78,
        activeSec: 0.30,
        recoverySec: 0.90,
        hitRange: 3.8,
        hitArc: 1.75,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.5,
      },
      {
        id: 'abyssal_overhead',
        kind: 'melee',
        minRange: 0,
        maxRange: 3.6,
        damage: 44,
        telegraphSec: 0.94,
        activeSec: 0.28,
        recoverySec: 1.08,
        hitRange: 3.6,
        hitArc: 1.0,
        unblockable: true,
        animStyle: 'chop',
        weight: 1.0,
      },
    ],
  },

  thorn_golem: {
    id: 'thorn_golem',
    name: 'Thorn Golem',
    isBoss: false,
    isUndead: false,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 4,
    maxHp: 295,
    maxPoise: 120,
    walkSpeed: 1.9,
    chaseSpeed: 3.8,
    strafeSpeed: 1.8,
    preferredRange: 3.2,
    radius: 1.05,
    heightOffset: 2.35,
    scale: 1.45,
    aggroRange: 21,
    leashRange: 40,
    xpReward: 195,
    knockbackResist: 0.85,
    elementWeakness: 'ember',
    moves: [
      {
        id: 'root_earthshaker',
        kind: 'slam_shockwave',
        minRange: 0,
        maxRange: 5.5,
        damage: 40,
        telegraphSec: 1.05,
        activeSec: 0.30,
        recoverySec: 1.32,
        hitRange: 3.4,
        hitArc: 1.5,
        unblockable: true,
        animStyle: 'slam',
        shockwaveRadius: 7.8,
        shockwaveDamage: 32,
        shockwaveColor: 0xa652ff,
        weight: 1.4,
      },
      {
        id: 'stone_fist_sweep',
        kind: 'melee',
        minRange: 0,
        maxRange: 3.7,
        damage: 33,
        telegraphSec: 0.80,
        activeSec: 0.30,
        recoverySec: 0.96,
        hitRange: 3.6,
        hitArc: 1.65,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.2,
      },
    ],
  },

  // --------------------------------------------------------------------------
  // 5 Boss Archetypes
  // --------------------------------------------------------------------------
  boss_gallows_butcher: {
    id: 'boss_gallows_butcher',
    name: 'Vaelor, the Gallows Butcher',
    subtitle: 'Executioner of the Hanged Chapel',
    isBoss: true,
    isUndead: true,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 2,
    maxHp: 540,
    maxPoise: 135,
    walkSpeed: 2.6,
    chaseSpeed: 5.3,
    strafeSpeed: 3.0,
    preferredRange: 3.5,
    radius: 1.05,
    heightOffset: 2.45,
    scale: 1.55,
    aggroRange: 27,
    leashRange: 44,
    xpReward: 500,
    knockbackResist: 0.82,
    elementWeakness: 'silver',
    guaranteedWeaponId: 'gallows_greataxe',
    guaranteedRelicId: 'wolf_tooth_talisman',
    weaponMeshId: 'gallows_greataxe',
    moves: [
      {
        id: 'butcher_cleave',
        kind: 'melee',
        minRange: 0,
        maxRange: 4.5,
        damage: 34,
        telegraphSec: 0.72,
        activeSec: 0.30,
        recoverySec: 0.78,
        hitRange: 4.4,
        hitArc: 1.9,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.5,
      },
      {
        id: 'gallows_execution',
        kind: 'slam_shockwave',
        minRange: 0,
        maxRange: 4.8,
        damage: 46,
        telegraphSec: 0.96,
        activeSec: 0.28,
        recoverySec: 1.15,
        hitRange: 4.0,
        hitArc: 1.1,
        unblockable: true,
        animStyle: 'slam',
        shockwaveRadius: 7.0,
        shockwaveDamage: 26,
        shockwaveColor: 0xd94422,
        weight: 1.1,
      },
      {
        id: 'chains_lunge',
        kind: 'melee',
        minRange: 3.2,
        maxRange: 9.0,
        damage: 32,
        telegraphSec: 0.64,
        activeSec: 0.32,
        recoverySec: 0.82,
        hitRange: 3.9,
        hitArc: 1.35,
        unblockable: false,
        lungeSpeed: 13.0,
        animStyle: 'lunge',
        weight: 1.2,
      },
    ],
  },

  boss_mire_lord: {
    id: 'boss_mire_lord',
    name: 'Mire-Lord Gorgath',
    subtitle: 'Sovereign of the Sunken Fen',
    isBoss: true,
    isUndead: false,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 3,
    maxHp: 700,
    maxPoise: 155,
    walkSpeed: 2.5,
    chaseSpeed: 5.0,
    strafeSpeed: 3.1,
    preferredRange: 4.2,
    radius: 1.15,
    heightOffset: 2.65,
    scale: 1.65,
    aggroRange: 28,
    leashRange: 46,
    xpReward: 700,
    knockbackResist: 0.86,
    elementWeakness: 'ember',
    elementResist: 'venom',
    guaranteedWeaponId: 'mire_lord_glaive',
    guaranteedRelicId: 'drowned_knights_crest',
    weaponMeshId: 'mire_lord_glaive',
    moves: [
      {
        id: 'glaive_whirl',
        kind: 'melee',
        minRange: 0,
        maxRange: 5.0,
        damage: 38,
        telegraphSec: 0.72,
        activeSec: 0.30,
        recoverySec: 0.82,
        hitRange: 4.9,
        hitArc: 2.15,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.5,
      },
      {
        id: 'venom_barrage',
        kind: 'projectile',
        minRange: 4.8,
        maxRange: 22.0,
        damage: 25,
        telegraphSec: 0.76,
        activeSec: 0.25,
        recoverySec: 1.05,
        hitRange: 20,
        hitArc: 1.2,
        unblockable: false,
        animStyle: 'cast',
        projectileCount: 3,
        projectileSpread: 0.42,
        projectileSpeed: 15.5,
        projectileColor: 0x55ff44,
        projectileRadius: 0.46,
        weight: 1.3,
      },
      {
        id: 'bog_eruption',
        kind: 'slam_shockwave',
        minRange: 0,
        maxRange: 6.5,
        damage: 44,
        telegraphSec: 1.0,
        activeSec: 0.30,
        recoverySec: 1.22,
        hitRange: 4.2,
        hitArc: 1.4,
        unblockable: true,
        animStyle: 'slam',
        shockwaveRadius: 9.2,
        shockwaveDamage: 34,
        shockwaveColor: 0x44ee55,
        weight: 1.1,
      },
    ],
  },

  boss_barrow_king: {
    id: 'boss_barrow_king',
    name: 'Ser Aldric, the Barrow King',
    subtitle: 'Oathbound Monarch of the Moonlit Tombs',
    isBoss: true,
    isUndead: true,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 3,
    maxHp: 800,
    maxPoise: 165,
    walkSpeed: 2.9,
    chaseSpeed: 6.0,
    strafeSpeed: 4.0,
    preferredRange: 3.6,
    radius: 1.05,
    heightOffset: 2.55,
    scale: 1.58,
    aggroRange: 29,
    leashRange: 48,
    xpReward: 850,
    knockbackResist: 0.84,
    elementWeakness: 'silver',
    guaranteedWeaponId: 'barrow_king_broadsword',
    guaranteedRelicId: 'ashen_band',
    weaponMeshId: 'barrow_king_broadsword',
    moves: [
      {
        id: 'royal_slash',
        kind: 'melee',
        minRange: 0,
        maxRange: 4.4,
        damage: 36,
        telegraphSec: 0.58,
        activeSec: 0.24,
        recoverySec: 0.66,
        hitRange: 4.3,
        hitArc: 1.65,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.6,
      },
      {
        id: 'moonlit_thrust',
        kind: 'melee',
        minRange: 3.0,
        maxRange: 9.5,
        damage: 41,
        telegraphSec: 0.66,
        activeSec: 0.28,
        recoverySec: 0.78,
        hitRange: 4.5,
        hitArc: 0.95,
        unblockable: false,
        lungeSpeed: 14.5,
        animStyle: 'thrust',
        weight: 1.3,
      },
      {
        id: 'lunar_crescents',
        kind: 'projectile',
        minRange: 5.5,
        maxRange: 24.0,
        damage: 30,
        telegraphSec: 0.78,
        activeSec: 0.25,
        recoverySec: 0.95,
        hitRange: 22,
        hitArc: 1.0,
        unblockable: false,
        animStyle: 'cast',
        projectileCount: 2,
        projectileSpread: 0.26,
        projectileSpeed: 19.5,
        projectileColor: 0x77ccff,
        projectileRadius: 0.48,
        weight: 1.2,
      },
      {
        id: 'kings_judgment',
        kind: 'slam_shockwave',
        minRange: 0,
        maxRange: 6.0,
        damage: 48,
        telegraphSec: 0.96,
        activeSec: 0.28,
        recoverySec: 1.15,
        hitRange: 4.2,
        hitArc: 1.25,
        unblockable: true,
        animStyle: 'slam',
        shockwaveRadius: 8.8,
        shockwaveDamage: 36,
        shockwaveColor: 0x80d4ff,
        weight: 1.0,
      },
    ],
  },

  boss_briar_ancient: {
    id: 'boss_briar_ancient',
    name: 'Briar-Heart Ancient',
    subtitle: 'Warden of the Dreaming Root',
    isBoss: true,
    isUndead: false,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 4,
    maxHp: 940,
    maxPoise: 205,
    walkSpeed: 2.2,
    chaseSpeed: 4.4,
    strafeSpeed: 2.2,
    preferredRange: 4.4,
    radius: 1.35,
    heightOffset: 3.0,
    scale: 1.85,
    aggroRange: 29,
    leashRange: 48,
    xpReward: 1000,
    knockbackResist: 0.92,
    elementWeakness: 'ember',
    guaranteedWeaponId: 'briar_root_greatclub',
    guaranteedRelicId: 'briar_heart_brooch',
    weaponMeshId: 'briar_root_greatclub',
    moves: [
      {
        id: 'greatclub_sweep',
        kind: 'melee',
        minRange: 0,
        maxRange: 5.2,
        damage: 44,
        telegraphSec: 0.80,
        activeSec: 0.32,
        recoverySec: 0.92,
        hitRange: 5.0,
        hitArc: 1.95,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.4,
      },
      {
        id: 'world_root_quake',
        kind: 'slam_shockwave',
        minRange: 0,
        maxRange: 8.0,
        damage: 54,
        telegraphSec: 1.08,
        activeSec: 0.32,
        recoverySec: 1.30,
        hitRange: 4.6,
        hitArc: 1.5,
        unblockable: true,
        animStyle: 'slam',
        shockwaveRadius: 11.2,
        shockwaveDamage: 42,
        shockwaveColor: 0xb655ff,
        weight: 1.3,
      },
      {
        id: 'fungal_spore_volley',
        kind: 'projectile',
        minRange: 5.0,
        maxRange: 24.0,
        damage: 28,
        telegraphSec: 0.82,
        activeSec: 0.28,
        recoverySec: 1.12,
        hitRange: 22,
        hitArc: 1.4,
        unblockable: false,
        animStyle: 'cast',
        projectileCount: 4,
        projectileSpread: 0.65,
        projectileSpeed: 13.8,
        projectileColor: 0xcc66ff,
        projectileRadius: 0.46,
        weight: 1.2,
      },
    ],
  },

  boss_ashen_sovereign: {
    id: 'boss_ashen_sovereign',
    name: 'The Ashen Sovereign',
    subtitle: 'Last Lord of the Dying Cinder',
    isBoss: true,
    isUndead: true,
    isFloating: false,
    isQuadruped: false,
    dangerTier: 5,
    maxHp: 1360,
    maxPoise: 225,
    walkSpeed: 2.9,
    chaseSpeed: 6.2,
    strafeSpeed: 4.1,
    preferredRange: 4.1,
    radius: 1.22,
    heightOffset: 2.95,
    scale: 1.8,
    aggroRange: 34,
    leashRange: 54,
    xpReward: 2000,
    knockbackResist: 0.9,
    elementWeakness: 'frost',
    guaranteedWeaponId: 'ashen_sovereign_greatsword',
    guaranteedRelicId: 'sovereigns_crown_shard',
    weaponMeshId: 'ashen_sovereign_greatsword',
    moves: [
      {
        id: 'ashen_arc',
        kind: 'melee',
        minRange: 0,
        maxRange: 5.0,
        damage: 42,
        telegraphSec: 0.70,
        activeSec: 0.28,
        recoverySec: 0.76,
        hitRange: 4.9,
        hitArc: 1.9,
        unblockable: false,
        animStyle: 'sweep',
        weight: 1.5,
      },
      {
        id: 'cinder_lunge',
        kind: 'melee',
        minRange: 3.5,
        maxRange: 10.5,
        damage: 46,
        telegraphSec: 0.64,
        activeSec: 0.30,
        recoverySec: 0.80,
        hitRange: 4.7,
        hitArc: 1.15,
        unblockable: false,
        lungeSpeed: 15.5,
        animStyle: 'thrust',
        weight: 1.3,
      },
      {
        id: 'dark_crescent',
        kind: 'projectile',
        minRange: 5.5,
        maxRange: 26.0,
        damage: 34,
        telegraphSec: 0.74,
        activeSec: 0.24,
        recoverySec: 0.92,
        hitRange: 25,
        hitArc: 1.0,
        unblockable: false,
        animStyle: 'cast',
        projectileCount: 1,
        projectileSpread: 0,
        projectileSpeed: 20.5,
        projectileColor: 0xff4418,
        projectileRadius: 0.56,
        weight: 1.1,
      },
      {
        id: 'sovereign_cinder_slam',
        kind: 'slam_shockwave',
        minRange: 0,
        maxRange: 6.5,
        damage: 54,
        telegraphSec: 0.96,
        activeSec: 0.30,
        recoverySec: 1.12,
        hitRange: 4.4,
        hitArc: 1.3,
        unblockable: true,
        animStyle: 'slam',
        shockwaveRadius: 9.8,
        shockwaveDamage: 38,
        shockwaveColor: 0xff5518,
        weight: 1.1,
      },
      {
        id: 'phase2_crescent_tempest',
        kind: 'projectile',
        minRange: 4.8,
        maxRange: 28.0,
        damage: 36,
        telegraphSec: 0.68,
        activeSec: 0.26,
        recoverySec: 0.88,
        hitRange: 26,
        hitArc: 1.4,
        unblockable: false,
        animStyle: 'cast',
        projectileCount: 3,
        projectileSpread: 0.48,
        projectileSpeed: 22.0,
        projectileColor: 0xff2c00,
        projectileRadius: 0.58,
        phase2Only: true,
        weight: 1.7,
      },
      {
        id: 'phase2_cataclysm_slam',
        kind: 'slam_shockwave',
        minRange: 0,
        maxRange: 8.5,
        damage: 60,
        telegraphSec: 0.86,
        activeSec: 0.30,
        recoverySec: 1.02,
        hitRange: 4.8,
        hitArc: 1.5,
        unblockable: true,
        animStyle: 'slam',
        shockwaveRadius: 13.0,
        shockwaveDamage: 46,
        shockwaveColor: 0xff6a14,
        phase2Only: true,
        weight: 1.6,
      },
    ],
  },
};

// ============================================================================
// Shared Geometry Cache for High Performance Across ~87 Articulated Enemies
// ============================================================================

class GeometryCache {
  private map = new Map<string, THREE.BufferGeometry>();

  box(w: number, h: number, d: number): THREE.BoxGeometry {
    const key = `b:${w.toFixed(3)},${h.toFixed(3)},${d.toFixed(3)}`;
    let g = this.map.get(key) as THREE.BoxGeometry | undefined;
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      this.map.set(key, g);
    }
    return g;
  }

  cyl(rt: number, rb: number, h: number, seg = 6): THREE.CylinderGeometry {
    const key = `c:${rt.toFixed(3)},${rb.toFixed(3)},${h.toFixed(3)},${seg}`;
    let g = this.map.get(key) as THREE.CylinderGeometry | undefined;
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg);
      this.map.set(key, g);
    }
    return g;
  }

  cone(r: number, h: number, seg = 5): THREE.ConeGeometry {
    const key = `k:${r.toFixed(3)},${h.toFixed(3)},${seg}`;
    let g = this.map.get(key) as THREE.ConeGeometry | undefined;
    if (!g) {
      g = new THREE.ConeGeometry(r, h, seg);
      this.map.set(key, g);
    }
    return g;
  }

  dodec(r: number): THREE.DodecahedronGeometry {
    const key = `d:${r.toFixed(3)}`;
    let g = this.map.get(key) as THREE.DodecahedronGeometry | undefined;
    if (!g) {
      g = new THREE.DodecahedronGeometry(r, 0);
      this.map.set(key, g);
    }
    return g;
  }

  octa(r: number): THREE.OctahedronGeometry {
    const key = `o:${r.toFixed(3)}`;
    let g = this.map.get(key) as THREE.OctahedronGeometry | undefined;
    if (!g) {
      g = new THREE.OctahedronGeometry(r, 0);
      this.map.set(key, g);
    }
    return g;
  }

  torus(r: number, tube: number, radialSeg = 5, tubSeg = 12): THREE.TorusGeometry {
    const key = `t:${r.toFixed(3)},${tube.toFixed(3)},${radialSeg},${tubSeg}`;
    let g = this.map.get(key) as THREE.TorusGeometry | undefined;
    if (!g) {
      g = new THREE.TorusGeometry(r, tube, radialSeg, tubSeg);
      this.map.set(key, g);
    }
    return g;
  }
}

const GEO = new GeometryCache();

// ============================================================================
// Articulated Rig Structure & Runtime Enemy Instance
// ============================================================================

interface EnemyRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftLegPivot: THREE.Group;
  tailPivot?: THREE.Group;
  weaponPivot?: THREE.Group;
  coreMesh?: THREE.Mesh;
  bossLight?: THREE.PointLight;
  baseLightIntensity: number;
  wardRingGroup?: THREE.Group;
  wardShards?: THREE.Mesh[];
  phase2AuraGroup?: THREE.Group;
  unblockableHalo: THREE.Mesh;
  unblockableHaloMat: THREE.MeshBasicMaterial;
  bodyMaterials: THREE.MeshLambertMaterial[];
  baseBodyEmissives: THREE.Color[];
  telegraphMaterials: THREE.MeshLambertMaterial[];
  baseTelegraphEmissives: THREE.Color[];
}

interface EnemyInstance {
  id: string;
  archetype: EnemyArchetypeId;
  config: ArchetypeConfig;
  biome: BiomeId;
  rig: EnemyRig;

  homePos: THREE.Vector3;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  knockbackVel: THREE.Vector3;
  yaw: number;
  baseBodyY: number;

  hp: number;
  maxHp: number;
  poise: number;
  maxPoise: number;
  alive: boolean;
  phase: 1 | 2;
  bossEngaged: boolean;

  state: EnemyAIState;
  stateTimer: number;
  stateDuration: number;
  attackCooldown: number;
  growlCooldown: number;

  patrolTarget: THREE.Vector3;
  strafeDir: number;
  activeMove: EnemyMoveDef | null;
  moveTriggered: boolean;
  parryStaggered: boolean;
  frostSlowTimer: number;
  hitFlashTimer: number;
  walkPhase: number;
  animSeed: number;
  deathDir: number;
}

// ============================================================================
// Helper Math & Material Builders
// ============================================================================

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function turnToward(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}

const TEMP_COLOR = new THREE.Color();
const HIT_FLASH_COLOR = new THREE.Color(0xd9261c);
const STAGGER_TINT_COLOR = new THREE.Color(0x6e5316);
const TELEGRAPH_PARRY_COLOR = new THREE.Color(0xff521a);
const TELEGRAPH_UNBLOCKABLE_COLOR = new THREE.Color(0xff1400);

const ACTIVE_AI_DIST_SQ = 75 * 75;
const VISIBLE_CULL_DIST_SQ = 95 * 95;
const SEPARATION_DIST_SQ = 3.2 * 3.2;

const CONSUMABLE_DROPS_BY_TIER: Record<number, string[]> = {
  1: ['crimson_draught', 'moondew_tonic'],
  2: ['crimson_draught', 'moondew_tonic', 'ember_resin'],
  3: ['crimson_draught', 'ember_resin', 'soul_frost_oil', 'cracked_soul_vessel'],
  4: ['crimson_draught', 'ember_resin', 'soul_frost_oil', 'cracked_soul_vessel', 'homeward_ash'],
  5: ['crimson_draught', 'cracked_soul_vessel', 'ember_resin', 'soul_frost_oil'],
};

// ============================================================================
// EnemyManager Class
// ============================================================================

export class EnemyManager {
  private readonly scene: THREE.Scene;
  private readonly terrain: TerrainSystem;
  private readonly textures: TextureLibrary;

  private enemies: EnemyInstance[] = [];
  private enemyById = new Map<string, EnemyInstance>();
  private defeatedBossIds = new Set<string>();
  private brokenSealsCount = 0;

  private pendingDeaths: EnemyDeathEvent[] = [];
  private pendingShockwaves: EnemyShockwaveSpawn[] = [];
  private pendingBossRoar = false;
  private combatRng = new SeededRNG(918273);
  private spawnSeedCounter = 0;

  // Reusable scratch vectors to avoid per-frame allocations
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();

  constructor(
    scene: THREE.Scene,
    terrain: TerrainSystem,
    textures: TextureLibrary,
  ) {
    this.scene = scene;
    this.terrain = terrain;
    this.textures = textures;
  }

  // --------------------------------------------------------------------------
  // World Spawning & Respawning
  // --------------------------------------------------------------------------

  public spawnWorldEnemies(defeatedBosses: Set<string>): void {
    this.clearAllEnemies();
    this.defeatedBossIds = new Set(defeatedBosses);
    this.pendingDeaths = [];
    this.pendingShockwaves = [];
    this.pendingBossRoar = false;
    this.spawnSeedCounter = 0;

    const rng = new SeededRNG(42069);

    // 1. Spawn the 5 Bosses at their exact LANDMARKS arenas
    for (const lm of LANDMARKS) {
      if (!lm.isBossArena || !lm.bossId) continue;
      const bossId = lm.bossId;
      if (this.defeatedBossIds.has(bossId)) {
        continue;
      }
      const cfg = ARCHETYPES[bossId];
      if (!cfg) continue;
      const y = this.terrain.getHeight(lm.x, lm.z);
      const pos = new THREE.Vector3(lm.x, y, lm.z);
      // Face roughly toward the center / clearing approach
      const faceYaw = Math.atan2(-lm.x, 110 - lm.z);
      this.createEnemy(bossId, bossId, pos, lm.biome, faceYaw, rng);
    }

    // Apply current Elder Seal ward state to the Sovereign if alive
    this.syncSovereignWardVisuals();

    // 2. Populate ~82 regular enemies smartly across all dangerous biomes
    //    keeping Lantern Clearing sanctuary safe!
    const occupied: Array<{ x: number; z: number }> = [];
    for (const e of this.enemies) {
      occupied.push({ x: e.homePos.x, z: e.homePos.z });
    }

    const biomeSpawnPlans: Array<{
      biome: BiomeId;
      roster: Array<{ archetype: EnemyArchetypeId; count: number }>;
      preferRoad?: boolean;
    }> = [
      {
        biome: 'whispering_pines',
        roster: [
          { archetype: 'hollow_woodsman', count: 10 },
          { archetype: 'blighted_hound', count: 6 },
        ],
        preferRoad: true,
      },
      {
        biome: 'moss_ruins',
        roster: [
          { archetype: 'skeleton_swordsman', count: 6 },
          { archetype: 'skeleton_halberdier', count: 4 },
          { archetype: 'restless_wraith', count: 3 },
          { archetype: 'blighted_hound', count: 2 },
        ],
      },
      {
        biome: 'blackwater_marsh',
        roster: [
          { archetype: 'mire_lurker', count: 6 },
          { archetype: 'drowned_knight', count: 4 },
          { archetype: 'blighted_hound', count: 3 },
          { archetype: 'restless_wraith', count: 2 },
        ],
      },
      {
        biome: 'moonlit_barrows',
        roster: [
          { archetype: 'skeleton_swordsman', count: 5 },
          { archetype: 'skeleton_halberdier', count: 5 },
          { archetype: 'restless_wraith', count: 5 },
        ],
      },
      {
        biome: 'briar_hollow',
        roster: [
          { archetype: 'thorn_golem', count: 5 },
          { archetype: 'restless_wraith', count: 4 },
          { archetype: 'mire_lurker', count: 2 },
          { archetype: 'blighted_hound', count: 2 },
        ],
      },
      {
        biome: 'obsidian_citadel',
        roster: [
          { archetype: 'drowned_knight', count: 4 },
          { archetype: 'skeleton_halberdier', count: 3 },
          { archetype: 'restless_wraith', count: 1 },
        ],
      },
    ];

    // Also add 4 roadside ambushers along the central spine between Clearing and Citadel
    const roadsideAnchors: Array<{ x: number; z: number; archetype: EnemyArchetypeId; biome: BiomeId }> = [
      { x: -10, z: 36, archetype: 'hollow_woodsman', biome: 'whispering_pines' },
      { x: 14, z: 18, archetype: 'blighted_hound', biome: 'whispering_pines' },
      { x: -12, z: -34, archetype: 'skeleton_swordsman', biome: 'moss_ruins' },
      { x: 10, z: -84, archetype: 'skeleton_halberdier', biome: 'obsidian_citadel' },
    ];

    for (const anchor of roadsideAnchors) {
      if (this.isValidRegularSpawn(anchor.x, anchor.z, occupied, false)) {
        const y = this.terrain.getHeight(anchor.x, anchor.z);
        const id = `enemy_${++this.spawnSeedCounter}_${anchor.archetype}`;
        this.createEnemy(
          id,
          anchor.archetype,
          new THREE.Vector3(anchor.x, y, anchor.z),
          anchor.biome,
          rng.range(-Math.PI, Math.PI),
          rng,
        );
        occupied.push({ x: anchor.x, z: anchor.z });
      }
    }

    for (const plan of biomeSpawnPlans) {
      const meta = BIOMES[plan.biome];
      for (const entry of plan.roster) {
        const cfg = ARCHETYPES[entry.archetype];
        for (let i = 0; i < entry.count; i++) {
          const spot = this.findSpawnPointInBiome(
            plan.biome,
            meta.centerX,
            meta.centerZ,
            meta.radius,
            occupied,
            cfg.isFloating,
            Boolean(plan.preferRoad && entry.archetype === 'hollow_woodsman'),
            rng,
          );
          if (!spot) continue;
          const y = this.terrain.getHeight(spot.x, spot.z);
          const id = `enemy_${++this.spawnSeedCounter}_${entry.archetype}`;
          this.createEnemy(
            id,
            entry.archetype,
            new THREE.Vector3(spot.x, y, spot.z),
            plan.biome,
            rng.range(-Math.PI, Math.PI),
            rng,
          );
          occupied.push(spot);
        }
      }
    }
  }

  public respawnRegularEnemies(): void {
    for (const enemy of this.enemies) {
      if (enemy.config.isBoss) {
        // Defeated bosses remain slain permanently; undefeated bosses reset cleanly on shrine rest
        if (this.defeatedBossIds.has(enemy.archetype) || !enemy.alive) {
          continue;
        }
        this.resetEnemyToHome(enemy);
        continue;
      }
      this.resetEnemyToHome(enemy);
    }
    this.syncSovereignWardVisuals();
  }

  public setBrokenSealsCount(count: number): void {
    this.brokenSealsCount = clamp(Math.floor(count), 0, 3);
    this.syncSovereignWardVisuals();
  }

  public getDefeatedBossIds(): string[] {
    return Array.from(this.defeatedBossIds);
  }

  // --------------------------------------------------------------------------
  // Main Frame Update Loop (with 75u Active / 95u Culling Optimization)
  // --------------------------------------------------------------------------

  public update(
    dt: number,
    timeSec: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    callbacks: EnemyUpdateCallbacks,
  ): void {
    const safeDt = Math.min(dt, 0.08);

    // Flush any queued death / phase-transition events from checkPlayerAttackHits
    if (this.pendingDeaths.length > 0) {
      const toEmit = this.pendingDeaths.splice(0, this.pendingDeaths.length);
      for (const ev of toEmit) {
        callbacks.onEnemyDeath(ev);
      }
    }
    if (this.pendingShockwaves.length > 0) {
      const waves = this.pendingShockwaves.splice(0, this.pendingShockwaves.length);
      for (const wave of waves) {
        callbacks.onShockwaveSpawn(wave);
      }
    }
    if (this.pendingBossRoar) {
      this.pendingBossRoar = false;
      callbacks.onEnemyGrowl?.(true);
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i]!;

      if (enemy.state === 'dead') {
        enemy.rig.root.visible = false;
        if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
        continue;
      }

      const dx = playerPos.x - enemy.position.x;
      const dz = playerPos.z - enemy.position.z;
      const distSq = dx * dx + dz * dz;

      // Dying animation should always finish cleanly if visible
      if (enemy.state === 'dying') {
        this.updateDyingState(enemy, safeDt);
        continue;
      }

      // Hide & freeze far-away enemies beyond 95 units
      if (distSq > VISIBLE_CULL_DIST_SQ) {
        enemy.rig.root.visible = false;
        if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
        continue;
      }

      enemy.rig.root.visible = true;

      // Between 75 and 95 units: visible silhouette in the fog, AI & animation frozen
      if (distSq > ACTIVE_AI_DIST_SQ) {
        if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
        continue;
      }

      if (enemy.rig.bossLight) {
        enemy.rig.bossLight.visible = true;
      }

      const dist = Math.sqrt(distSq);
      this.updateActiveEnemy(
        enemy,
        i,
        safeDt,
        timeSec,
        playerPos,
        dist,
        playerDead,
        callbacks,
      );
    }
  }

  // --------------------------------------------------------------------------
  // Player Attack Hit Detection & Parry Stagger
  // --------------------------------------------------------------------------

  public checkPlayerAttackHits(
    swing: AttackSwingInfo,
    alreadyHitIds: Set<string>,
  ): PlayerAttackHitResult[] {
    if (!swing.active) return [];

    const hits: PlayerAttackHitResult[] = [];
    const swingOrigin = swing.origin;
    const swingFwd = swing.forward;
    const fwdLen = Math.hypot(swingFwd.x, swingFwd.z);
    const fx = fwdLen > 1e-4 ? swingFwd.x / fwdLen : 0;
    const fz = fwdLen > 1e-4 ? swingFwd.z / fwdLen : -1;

    const arcCos = swing.arcCos;
    const reach = swing.reach;
    const baseDamage = swing.damage;
    const poiseDamage = swing.poiseDamage;
    const element: WeaponElement = swing.element;

    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.state === 'dying' || enemy.state === 'dead') {
        continue;
      }
      if (alreadyHitIds.has(enemy.id)) continue;

      const dx = enemy.position.x - swingOrigin.x;
      const dz = enemy.position.z - swingOrigin.z;
      const horizDist = Math.hypot(dx, dz);
      const maxHitDist = reach + enemy.config.radius + 0.25;
      if (horizDist > maxHitDist) continue;

      const enemyCenterY = enemy.position.y + enemy.config.heightOffset * 0.55;
      if (Math.abs(enemyCenterY - swingOrigin.y) > 3.2) continue;

      if (horizDist > 1.05) {
        const dot = (dx * fx + dz * fz) / horizDist;
        if (dot < arcCos) continue;
      }

      alreadyHitIds.add(enemy.id);

      // swing.damage already includes player stats, weapon element damage & player crit roll
      let totalDamage = baseDamage;
      let isCrit = swing.isCrit;

      // Element effectiveness multipliers
      if (element === 'silver' && enemy.config.isUndead) {
        totalDamage *= 1.3; // +30% vs undead & wraiths!
      } else if (
        element !== 'none' &&
        enemy.config.elementWeakness === element
      ) {
        totalDamage *= 1.25;
      } else if (
        element !== 'none' &&
        enemy.config.elementResist === element
      ) {
        totalDamage *= 0.72;
      } else if (element === 'abyssal' && enemy.config.isBoss) {
        totalDamage *= 1.15;
      } else if (element === 'ember' && enemy.config.isUndead) {
        totalDamage *= 1.1;
      }

      if (element === 'frost') {
        enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, 3.0);
      }

      // Parry Riposte bonus: 1.65x damage while stunned from a parry!
      if (enemy.state === 'stagger' && enemy.parryStaggered) {
        totalDamage *= 1.65;
        isCrit = true;
      }

      // The Ashen Sovereign Elder Seal Ward damage reduction
      if (enemy.archetype === 'boss_ashen_sovereign') {
        totalDamage *= 1 - this.getSovereignDamageResist();
      }

      const finalDamage = Math.max(1, Math.round(totalDamage));
      enemy.hp = Math.max(0, enemy.hp - finalDamage);
      enemy.hitFlashTimer = 0.16;

      // Immediate aggro if ambushed from idle/patrol/return
      if (
        enemy.state === 'idle' ||
        enemy.state === 'patrol' ||
        enemy.state === 'return'
      ) {
        enemy.state = 'chase';
        enemy.stateTimer = 0;
        enemy.attackCooldown = Math.min(enemy.attackCooldown, 0.35);
      }

      // Knockback impulse away from player
      const kbScale =
        (1 - enemy.config.knockbackResist) * (swing.isHeavy ? 8.5 : 5.2);
      if (horizDist > 0.01 && kbScale > 0.2) {
        enemy.knockbackVel.x += (dx / horizDist) * kbScale;
        enemy.knockbackVel.z += (dz / horizDist) * kbScale;
      }

      // Check Ashen Sovereign Phase 2 transition (< 50% HP)
      if (
        enemy.archetype === 'boss_ashen_sovereign' &&
        enemy.phase === 1 &&
        enemy.hp > 0 &&
        enemy.hp <= enemy.maxHp * 0.5
      ) {
        this.enterSovereignPhase2(enemy);
      }

      // Poise damage & stagger check
      let staggeredNow = false;
      if (enemy.hp > 0) {
        enemy.poise -= poiseDamage;
        if (enemy.poise <= 0 && enemy.state !== 'stagger') {
          enemy.poise = enemy.maxPoise;
          enemy.state = 'stagger';
          enemy.stateTimer = 0;
          enemy.stateDuration = enemy.config.isBoss ? 1.0 : 1.15;
          enemy.parryStaggered = false;
          enemy.activeMove = null;
          enemy.moveTriggered = false;
          staggeredNow = true;
        }
      }

      // Handle Death
      const killed = enemy.hp <= 0;
      if (killed) {
        this.triggerEnemyDeath(enemy);
      }

      const hitPos = new THREE.Vector3(
        enemy.position.x,
        enemy.position.y + enemy.config.heightOffset * 0.62,
        enemy.position.z,
      );

      hits.push({
        enemyId: enemy.id,
        enemyName: enemy.config.name,
        hitPos,
        damage: finalDamage,
        isCrit,
        killed,
        staggered: staggeredNow,
        isBoss: enemy.config.isBoss,
        isUndead: enemy.config.isUndead,
      });
    }

    return hits;
  }

  public staggerEnemyFromParry(enemyId: string): void {
    const enemy = this.enemyById.get(enemyId);
    if (!enemy || !enemy.alive || enemy.state === 'dying' || enemy.state === 'dead') {
      return;
    }
    enemy.state = 'stagger';
    enemy.stateTimer = 0;
    enemy.stateDuration = 1.8; // 1.8-second stunned stagger window for 1.65x riposte!
    enemy.parryStaggered = true;
    enemy.poise = enemy.maxPoise;
    enemy.activeMove = null;
    enemy.moveTriggered = false;
    enemy.hitFlashTimer = 0.22;
    enemy.attackCooldown = 0.9;
  }

  // --------------------------------------------------------------------------
  // Lock-On, Position Queries, Boss HUD & Enemy Bars
  // --------------------------------------------------------------------------

  public findLockOnTarget(
    playerPos: THREE.Vector3,
    forward: THREE.Vector3,
    maxRange: number,
  ): {
    id: string;
    position: THREE.Vector3;
    heightOffset: number;
    name: string;
  } | null {
    const fLen = Math.hypot(forward.x, forward.z);
    const fx = fLen > 1e-4 ? forward.x / fLen : 0;
    const fz = fLen > 1e-4 ? forward.z / fLen : -1;

    let best: EnemyInstance | null = null;
    let bestScore = -Infinity;

    for (const enemy of this.enemies) {
      if (!enemy.alive || enemy.state === 'dying' || enemy.state === 'dead') {
        continue;
      }
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxRange || dist < 0.01) continue;

      const dot = (dx * fx + dz * fz) / dist;
      if (dot < 0.2 && dist > 4.5) continue;

      const distFactor = 1 - dist / maxRange;
      const bossBonus = enemy.config.isBoss ? 0.25 : 0;
      const score = dot * 1.4 + distFactor * 0.9 + bossBonus;

      if (score > bestScore) {
        bestScore = score;
        best = enemy;
      }
    }

    if (!best) return null;
    return {
      id: best.id,
      position: best.position.clone(),
      heightOffset: best.config.heightOffset,
      name: best.config.name,
    };
  }

  public getEnemyPosition(
    id: string,
  ): { position: THREE.Vector3; heightOffset: number; alive: boolean } | null {
    const enemy = this.enemyById.get(id);
    if (!enemy) return null;
    return {
      position: enemy.position.clone(),
      heightOffset: enemy.config.heightOffset,
      alive: enemy.alive && enemy.state !== 'dying' && enemy.state !== 'dead',
    };
  }

  public getActiveBossHud(playerPos: THREE.Vector3): EnemyHudInfo | null {
    let bestBoss: EnemyInstance | null = null;
    let bestDistSq = Infinity;

    for (const enemy of this.enemies) {
      if (
        !enemy.config.isBoss ||
        !enemy.alive ||
        enemy.state === 'dying' ||
        enemy.state === 'dead'
      ) {
        continue;
      }
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      const engageRange = enemy.bossEngaged ? 48 : 34;
      if (dSq <= engageRange * engageRange && dSq < bestDistSq) {
        bestDistSq = dSq;
        bestBoss = enemy;
      }
    }

    if (!bestBoss) return null;

    let subtitle = bestBoss.config.subtitle;
    if (bestBoss.archetype === 'boss_ashen_sovereign') {
      if (bestBoss.phase === 2) {
        subtitle = 'Lord of the Blazing Cinder — Phase II';
      } else if (this.brokenSealsCount < 3) {
        const pct = Math.round(this.getSovereignDamageResist() * 100);
        subtitle = `${bestBoss.config.subtitle ?? ''} (${3 - this.brokenSealsCount} Elder Seal Ward: -${pct}% Dmg)`;
      }
    }

    return {
      id: bestBoss.id,
      name: bestBoss.config.name,
      subtitle,
      hp: bestBoss.hp,
      maxHp: bestBoss.maxHp,
      isBoss: true,
      position: new THREE.Vector3(
        bestBoss.position.x,
        bestBoss.position.y + bestBoss.config.heightOffset + 0.6,
        bestBoss.position.z,
      ),
      staggered: bestBoss.state === 'stagger',
    };
  }

  public getNearbyEnemyBars(
    playerPos: THREE.Vector3,
    maxDist = 24,
  ): EnemyHudInfo[] {
    const maxDistSq = maxDist * maxDist;
    const list: Array<{ distSq: number; info: EnemyHudInfo }> = [];

    for (const enemy of this.enemies) {
      if (
        enemy.config.isBoss ||
        !enemy.alive ||
        enemy.state === 'dying' ||
        enemy.state === 'dead'
      ) {
        continue;
      }
      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > maxDistSq) continue;

      const isInCombat =
        enemy.state === 'alert' ||
        enemy.state === 'chase' ||
        enemy.state === 'strafe' ||
        enemy.state === 'windup' ||
        enemy.state === 'swing' ||
        enemy.state === 'recover' ||
        enemy.state === 'stagger';
      const isDamaged = enemy.hp < enemy.maxHp;

      if (!isInCombat && !isDamaged && dSq > 14 * 14) continue;

      list.push({
        distSq: dSq,
        info: {
          id: enemy.id,
          name: enemy.config.name,
          hp: enemy.hp,
          maxHp: enemy.maxHp,
          isBoss: false,
          position: new THREE.Vector3(
            enemy.position.x,
            enemy.position.y + enemy.config.heightOffset + 0.45,
            enemy.position.z,
          ),
          staggered: enemy.state === 'stagger',
        },
      });
    }

    list.sort((a, b) => a.distSq - b.distSq);
    return list.slice(0, 6).map((item) => item.info);
  }

  // --------------------------------------------------------------------------
  // Sovereign Ward & Phase 2 Transition
  // --------------------------------------------------------------------------

  private getSovereignDamageResist(): number {
    if (this.brokenSealsCount <= 0) return 0.4;
    if (this.brokenSealsCount === 1) return 0.25;
    if (this.brokenSealsCount === 2) return 0.1;
    return 0.0;
  }

  private syncSovereignWardVisuals(): void {
    const sov = this.enemyById.get('boss_ashen_sovereign');
    if (!sov || !sov.rig.wardShards || !sov.rig.wardRingGroup) return;
    const activeSeals = Math.max(0, 3 - this.brokenSealsCount);
    sov.rig.wardRingGroup.visible = activeSeals > 0;
    for (let i = 0; i < sov.rig.wardShards.length; i++) {
      sov.rig.wardShards[i]!.visible = i < activeSeals;
    }
  }

  private enterSovereignPhase2(enemy: EnemyInstance): void {
    enemy.phase = 2;
    if (enemy.rig.phase2AuraGroup) {
      enemy.rig.phase2AuraGroup.visible = true;
    }
    if (enemy.rig.bossLight) {
      enemy.rig.baseLightIntensity = 4.2;
      enemy.rig.bossLight.intensity = 4.2;
      enemy.rig.bossLight.distance = 22;
      enemy.rig.bossLight.color.setHex(0xff5a14);
    }
    // Brighten molten fissures and weapon permanently in Phase 2
    for (let i = 0; i < enemy.rig.baseTelegraphEmissives.length; i++) {
      enemy.rig.baseTelegraphEmissives[i]!.setHex(0xff5514);
    }

    // Trigger dramatic Phase 2 ignition cinder nova + boss roar
    this.pendingBossRoar = true;
    this.pendingShockwaves.push({
      position: new THREE.Vector3(
        enemy.position.x,
        enemy.position.y + 0.15,
        enemy.position.z,
      ),
      maxRadius: 11.5,
      damage: 30,
      color: 0xff5a14,
      enemyId: enemy.id,
      enemyName: enemy.config.name,
    });

    // Queue an immediate Phase 2 eruption telegraph if not staggered
    if (enemy.state !== 'stagger') {
      const cataclysm = enemy.config.moves.find(
        (m) => m.id === 'phase2_cataclysm_slam',
      );
      if (cataclysm) {
        this.startMove(enemy, cataclysm);
      }
    }
  }

  // --------------------------------------------------------------------------
  // Enemy Death & Loot Resolution
  // --------------------------------------------------------------------------

  private triggerEnemyDeath(enemy: EnemyInstance): void {
    enemy.alive = false;
    enemy.state = 'dying';
    enemy.stateTimer = 0;
    enemy.stateDuration = enemy.config.isBoss ? 1.85 : 1.15;
    enemy.activeMove = null;
    enemy.moveTriggered = false;
    enemy.rig.unblockableHalo.visible = false;

    if (enemy.config.isBoss) {
      this.defeatedBossIds.add(enemy.archetype);
    }

    let droppedWeapon: WeaponDef | undefined;
    let droppedRelic: RelicDef | undefined;
    let droppedConsumable: { id: string; count: number } | undefined;

    if (enemy.config.isBoss) {
      // GUARANTEED unique Boss Weapon + Boss Relic drops!
      if (enemy.config.guaranteedWeaponId) {
        droppedWeapon = getWeaponById(enemy.config.guaranteedWeaponId);
      }
      if (enemy.config.guaranteedRelicId) {
        droppedRelic = getRelicById(enemy.config.guaranteedRelicId);
      }
      droppedConsumable = {
        id: 'cracked_soul_vessel',
        count: enemy.archetype === 'boss_ashen_sovereign' ? 3 : 1,
      };
    } else {
      // Regular enemy probabilistic weapon / relic / consumable loot
      const weaponChance = 0.20 + enemy.config.dangerTier * 0.03;
      if (this.combatRng.chance(weaponChance)) {
        droppedWeapon = rollEnemyWeaponDrop(
          enemy.config.dangerTier,
          this.combatRng,
        );
      }

      const relicChance = 0.10 + enemy.config.dangerTier * 0.025;
      if (this.combatRng.chance(relicChance)) {
        droppedRelic = rollEnemyRelicDrop(
          enemy.config.dangerTier,
          this.combatRng,
        );
      }

      if (this.combatRng.chance(0.30)) {
        const pool =
          CONSUMABLE_DROPS_BY_TIER[enemy.config.dangerTier] ??
          CONSUMABLE_DROPS_BY_TIER[1]!;
        droppedConsumable = {
          id: this.combatRng.pick(pool),
          count: 1,
        };
      }
    }

    this.pendingDeaths.push({
      enemyId: enemy.id,
      archetype: enemy.archetype,
      name: enemy.config.name,
      isBoss: enemy.config.isBoss,
      position: enemy.position.clone(),
      xpReward: enemy.config.xpReward,
      droppedWeapon,
      droppedRelic,
      droppedConsumable,
    });
  }

  // --------------------------------------------------------------------------
  // Per-Enemy Active AI & Physics Tick
  // --------------------------------------------------------------------------

  private updateActiveEnemy(
    enemy: EnemyInstance,
    index: number,
    dt: number,
    timeSec: number,
    playerPos: THREE.Vector3,
    distToPlayer: number,
    playerDead: boolean,
    callbacks: EnemyUpdateCallbacks,
  ): void {
    const cfg = enemy.config;
    const speedScale =
      (enemy.frostSlowTimer > 0 ? 0.72 : 1.0) *
      (enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2
        ? 1.18
        : 1.0);

    enemy.stateTimer += dt;
    enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
    enemy.growlCooldown = Math.max(0, enemy.growlCooldown - dt);
    enemy.frostSlowTimer = Math.max(0, enemy.frostSlowTimer - dt);
    enemy.hitFlashTimer = Math.max(0, enemy.hitFlashTimer - dt);

    // Passive poise regen outside stagger
    if (enemy.state !== 'stagger' && enemy.poise < enemy.maxPoise) {
      enemy.poise = Math.min(enemy.maxPoise, enemy.poise + dt * (cfg.isBoss ? 14 : 9));
    }

    const dxP = playerPos.x - enemy.position.x;
    const dzP = playerPos.z - enemy.position.z;
    const angleToPlayer = Math.atan2(dxP, dzP);

    const dxHome = enemy.homePos.x - enemy.position.x;
    const dzHome = enemy.homePos.z - enemy.position.z;
    const distFromHome = Math.hypot(dxHome, dzHome);

    enemy.velocity.set(0, 0, 0);

    // Disengage if player is dead or beyond leash
    const inCombatState =
      enemy.state === 'alert' ||
      enemy.state === 'chase' ||
      enemy.state === 'strafe' ||
      enemy.state === 'windup' ||
      enemy.state === 'swing' ||
      enemy.state === 'recover';

    if (
      inCombatState &&
      (playerDead ||
        (distFromHome > cfg.leashRange &&
          enemy.state !== 'windup' &&
          enemy.state !== 'swing'))
    ) {
      enemy.state = 'return';
      enemy.stateTimer = 0;
      enemy.activeMove = null;
      enemy.moveTriggered = false;
      enemy.rig.unblockableHalo.visible = false;
    }

    switch (enemy.state) {
      case 'idle': {
        if (!playerDead && distToPlayer <= cfg.aggroRange) {
          this.enterAlert(enemy, callbacks);
          break;
        }
        if (enemy.stateTimer >= enemy.stateDuration) {
          if (cfg.isBoss) {
            // Bosses hold stately vigil around their arena center
            const r = this.combatRng.range(1.5, 5.5);
            const a = this.combatRng.range(0, Math.PI * 2);
            enemy.patrolTarget.set(
              enemy.homePos.x + Math.cos(a) * r,
              enemy.homePos.y,
              enemy.homePos.z + Math.sin(a) * r,
            );
          } else {
            const r = this.combatRng.range(2.5, 7.5);
            const a = this.combatRng.range(0, Math.PI * 2);
            enemy.patrolTarget.set(
              enemy.homePos.x + Math.cos(a) * r,
              enemy.homePos.y,
              enemy.homePos.z + Math.sin(a) * r,
            );
          }
          enemy.state = 'patrol';
          enemy.stateTimer = 0;
          enemy.stateDuration = this.combatRng.range(2.5, 5.5);
        }
        break;
      }

      case 'patrol': {
        if (!playerDead && distToPlayer <= cfg.aggroRange) {
          this.enterAlert(enemy, callbacks);
          break;
        }
        const pdx = enemy.patrolTarget.x - enemy.position.x;
        const pdz = enemy.patrolTarget.z - enemy.position.z;
        const pDist = Math.hypot(pdx, pdz);
        if (pDist < 0.8 || enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'idle';
          enemy.stateTimer = 0;
          enemy.stateDuration = this.combatRng.range(2.0, 4.8);
        } else {
          const desiredYaw = Math.atan2(pdx, pdz);
          enemy.yaw = turnToward(enemy.yaw, desiredYaw, dt * 4.0);
          enemy.velocity.x = (pdx / pDist) * cfg.walkSpeed;
          enemy.velocity.z = (pdz / pDist) * cfg.walkSpeed;
        }
        break;
      }

      case 'alert': {
        enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 8.0);
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'chase';
          enemy.stateTimer = 0;
        }
        break;
      }

      case 'chase': {
        enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 6.5);

        // Try to pick an available attack move
        if (enemy.attackCooldown <= 0) {
          const move = this.chooseAttackMove(enemy, distToPlayer);
          if (move) {
            this.startMove(enemy, move);
            break;
          }
        }

        // Blighted hounds, swordsmen, ranged units, and duel bosses occasionally strafe/circle!
        const wantsStrafe =
          (cfg.isQuadruped && distToPlayer < 6.8 && distToPlayer > 2.4 && enemy.attackCooldown > 0.15) ||
          (cfg.preferredRange > 5.0 && distToPlayer < cfg.preferredRange * 1.15 && distToPlayer > 4.2) ||
          ((enemy.archetype === 'skeleton_swordsman' ||
            enemy.archetype === 'boss_barrow_king' ||
            enemy.archetype === 'boss_ashen_sovereign') &&
            distToPlayer < 5.5 &&
            enemy.attackCooldown > 0.25);

        if (wantsStrafe) {
          enemy.state = 'strafe';
          enemy.stateTimer = 0;
          enemy.stateDuration = this.combatRng.range(0.55, 1.35);
          enemy.strafeDir = this.combatRng.chance(0.5) ? 1 : -1;
          break;
        }

        // Move toward preferred range (or back off slightly if ranged unit is crowded)
        const invDist = distToPlayer > 0.01 ? 1 / distToPlayer : 0;
        if (cfg.preferredRange > 5.0 && distToPlayer < 4.0 && enemy.attackCooldown > 0.2) {
          enemy.velocity.x = -dxP * invDist * cfg.walkSpeed * speedScale;
          enemy.velocity.z = -dzP * invDist * cfg.walkSpeed * speedScale;
        } else if (distToPlayer > Math.max(1.4, cfg.radius + PLAYER_CONSTANTS.playerRadius + 0.5)) {
          enemy.velocity.x = dxP * invDist * cfg.chaseSpeed * speedScale;
          enemy.velocity.z = dzP * invDist * cfg.chaseSpeed * speedScale;
        }

        // Occasional atmospheric growl while closing in
        if (enemy.growlCooldown <= 0 && distToPlayer < 14 && this.combatRng.chance(dt * 0.15)) {
          enemy.growlCooldown = this.combatRng.range(7, 13);
          callbacks.onEnemyGrowl?.(cfg.isBoss);
        }
        break;
      }

      case 'strafe': {
        enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 7.5);
        if (enemy.attackCooldown <= 0) {
          const move = this.chooseAttackMove(enemy, distToPlayer);
          if (move) {
            this.startMove(enemy, move);
            break;
          }
        }
        if (enemy.stateTimer >= enemy.stateDuration || distToPlayer > cfg.preferredRange + 5.0) {
          enemy.state = 'chase';
          enemy.stateTimer = 0;
          break;
        }

        const invDist = distToPlayer > 0.01 ? 1 / distToPlayer : 0;
        const dirX = dxP * invDist;
        const dirZ = dzP * invDist;
        // Tangent circle direction + gentle radial pull toward preferredRange
        const tanX = -dirZ * enemy.strafeDir;
        const tanZ = dirX * enemy.strafeDir;
        const radialAdjust = clamp((distToPlayer - cfg.preferredRange) * 0.35, -0.5, 0.5);
        enemy.velocity.x = (tanX + dirX * radialAdjust) * cfg.strafeSpeed * speedScale;
        enemy.velocity.z = (tanZ + dirZ * radialAdjust) * cfg.strafeSpeed * speedScale;
        break;
      }

      case 'windup': {
        const move = enemy.activeMove;
        if (!move) {
          enemy.state = 'chase';
          break;
        }
        const progress = clamp(enemy.stateTimer / Math.max(0.05, enemy.stateDuration), 0, 1);
        // Track player smoothly during the first 65% of wind-up, then lock direction for fair dodging!
        if (progress < 0.65) {
          enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 6.5);
        }

        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'swing';
          enemy.stateTimer = 0;
          enemy.stateDuration = move.activeSec;
          enemy.moveTriggered = false;
        }
        break;
      }

      case 'swing': {
        const move = enemy.activeMove;
        if (!move) {
          enemy.state = 'recover';
          break;
        }
        const progress = clamp(enemy.stateTimer / Math.max(0.05, enemy.stateDuration), 0, 1);

        // Apply forward lunge burst if this move lunges
        if (move.lungeSpeed && progress < 0.72) {
          const lungeFalloff = 1 - progress * 0.7;
          enemy.velocity.x = Math.sin(enemy.yaw) * move.lungeSpeed * lungeFalloff;
          enemy.velocity.z = Math.cos(enemy.yaw) * move.lungeSpeed * lungeFalloff;
        }

        // Fire attack impact once at strike apex
        if (!enemy.moveTriggered && progress >= 0.34) {
          enemy.moveTriggered = true;
          this.executeMoveImpact(enemy, move, playerPos, callbacks);
        }

        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.state = 'recover';
          enemy.stateTimer = 0;
          const phaseRecoveryMult =
            enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2
              ? 0.76
              : 1.0;
          enemy.stateDuration =
            move.recoverySec *
            phaseRecoveryMult *
            (enemy.frostSlowTimer > 0 ? 1.25 : 1.0);
          enemy.rig.unblockableHalo.visible = false;
        }
        break;
      }

      case 'recover': {
        enemy.yaw = turnToward(enemy.yaw, angleToPlayer, dt * 2.2);
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.activeMove = null;
          enemy.state = 'chase';
          enemy.stateTimer = 0;
          enemy.attackCooldown =
            enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2
              ? this.combatRng.range(0.22, 0.55)
              : cfg.isBoss
                ? this.combatRng.range(0.38, 0.85)
                : this.combatRng.range(0.45, 1.05);
        }
        break;
      }

      case 'stagger': {
        enemy.rig.unblockableHalo.visible = false;
        if (enemy.stateTimer >= enemy.stateDuration) {
          enemy.parryStaggered = false;
          enemy.state = 'chase';
          enemy.stateTimer = 0;
          enemy.attackCooldown = 0.45;
        }
        break;
      }

      case 'return': {
        if (!playerDead && distToPlayer <= cfg.aggroRange * 0.65 && distFromHome < cfg.leashRange * 0.65) {
          enemy.state = 'chase';
          enemy.stateTimer = 0;
          break;
        }
        if (distFromHome < 1.2) {
          enemy.hp = enemy.maxHp;
          enemy.poise = enemy.maxPoise;
          enemy.bossEngaged = false;
          enemy.state = 'idle';
          enemy.stateTimer = 0;
          enemy.stateDuration = 2.5;
        } else {
          const homeYaw = Math.atan2(dxHome, dzHome);
          enemy.yaw = turnToward(enemy.yaw, homeYaw, dt * 5.0);
          enemy.velocity.x = (dxHome / distFromHome) * cfg.chaseSpeed * 0.85;
          enemy.velocity.z = (dzHome / distFromHome) * cfg.chaseSpeed * 0.85;
          enemy.hp = Math.min(enemy.maxHp, enemy.hp + enemy.maxHp * 0.12 * dt);
        }
        break;
      }

      default:
        break;
    }

    // Soft crowd separation so multiple enemies fan out instead of stacking
    this.applySiblingSeparation(enemy, index, dt);

    // Apply knockback decay + integrate horizontal motion
    enemy.position.x += (enemy.velocity.x + enemy.knockbackVel.x) * dt;
    enemy.position.z += (enemy.velocity.z + enemy.knockbackVel.z) * dt;

    const kbDecay = Math.exp(-9.5 * dt);
    enemy.knockbackVel.x *= kbDecay;
    enemy.knockbackVel.z *= kbDecay;

    // Keep inside world bounds
    const maxBound = WORLD_HALF - 16;
    enemy.position.x = clamp(enemy.position.x, -maxBound, maxBound);
    enemy.position.z = clamp(enemy.position.z, -maxBound, maxBound);

    // Prevent non-boss regular enemies from wandering into the Lantern Clearing sanctuary
    if (!cfg.isBoss) {
      const sdx = enemy.position.x - BIOMES.lantern_clearing.centerX;
      const sdz = enemy.position.z - BIOMES.lantern_clearing.centerZ;
      const sDist = Math.hypot(sdx, sdz);
      const sanctuaryRadius = 46;
      if (sDist < sanctuaryRadius && sDist > 0.01) {
        enemy.position.x =
          BIOMES.lantern_clearing.centerX + (sdx / sDist) * sanctuaryRadius;
        enemy.position.z =
          BIOMES.lantern_clearing.centerZ + (sdz / sDist) * sanctuaryRadius;
      }
    }

    // Resolve world/terrain collisions
    this.resolveTerrainCollision(enemy.position, cfg.radius);

    // Sample ground height (wraith floats smoothly over terrain)
    const groundY = this.terrain.getHeight(enemy.position.x, enemy.position.z);
    if (cfg.isFloating) {
      const hover = 0.88 + Math.sin(timeSec * 2.5 + enemy.animSeed) * 0.2;
      enemy.position.y = lerp(enemy.position.y, groundY + hover, Math.min(1, dt * 8));
    } else {
      enemy.position.y = groundY;
    }

    // Sync Three.js root transform
    enemy.rig.root.position.copy(enemy.position);
    enemy.rig.root.rotation.set(0, enemy.yaw, 0);

    // Update articulated limb animations, telegraph glows & hit flashes
    this.animateEnemy(enemy, dt, timeSec);
  }

  private enterAlert(enemy: EnemyInstance, callbacks: EnemyUpdateCallbacks): void {
    enemy.state = 'alert';
    enemy.stateTimer = 0;
    enemy.stateDuration = enemy.config.isBoss ? 0.5 : 0.32;
    callbacks.onEnemyGrowl?.(enemy.config.isBoss);
    if (enemy.config.isBoss && !enemy.bossEngaged) {
      enemy.bossEngaged = true;
      callbacks.onBossEngage?.(enemy.config.name);
    }
  }

  private chooseAttackMove(
    enemy: EnemyInstance,
    distToPlayer: number,
  ): EnemyMoveDef | null {
    const candidates: EnemyMoveDef[] = [];
    let totalWeight = 0;

    for (const move of enemy.config.moves) {
      if (move.phase2Only && enemy.phase < 2) continue;
      if (distToPlayer >= move.minRange && distToPlayer <= move.maxRange) {
        candidates.push(move);
        totalWeight += move.weight;
      }
    }

    if (candidates.length === 0 || totalWeight <= 0) return null;

    let roll = this.combatRng.range(0, totalWeight);
    for (const move of candidates) {
      roll -= move.weight;
      if (roll <= 0) return move;
    }
    return candidates[candidates.length - 1] ?? null;
  }

  private startMove(enemy: EnemyInstance, move: EnemyMoveDef): void {
    enemy.activeMove = move;
    enemy.moveTriggered = false;
    enemy.state = 'windup';
    enemy.stateTimer = 0;
    const phaseTelegraphMult =
      enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2
        ? 0.80
        : 1.0;
    enemy.stateDuration =
      move.telegraphSec *
      phaseTelegraphMult *
      (enemy.frostSlowTimer > 0 ? 1.2 : 1.0);
  }

  private executeMoveImpact(
    enemy: EnemyInstance,
    move: EnemyMoveDef,
    playerPos: THREE.Vector3,
    callbacks: EnemyUpdateCallbacks,
  ): void {
    const fwdX = Math.sin(enemy.yaw);
    const fwdZ = Math.cos(enemy.yaw);

    if (move.kind === 'projectile') {
      const count = move.projectileCount ?? 1;
      const spread = move.projectileSpread ?? 0;
      const speed = move.projectileSpeed ?? 16;
      const color = move.projectileColor ?? 0x44f0ff;
      const radius = move.projectileRadius ?? 0.4;

      const origin = new THREE.Vector3(
        enemy.position.x + fwdX * (enemy.config.radius + 0.5),
        enemy.position.y + enemy.config.heightOffset * 0.72,
        enemy.position.z + fwdZ * (enemy.config.radius + 0.5),
      );

      const target = this.tmpVecA.set(
        playerPos.x,
        playerPos.y + 1.15,
        playerPos.z,
      );
      const baseDir = this.tmpVecB.subVectors(target, origin);
      if (baseDir.lengthSq() < 0.001) {
        baseDir.set(fwdX, 0, fwdZ);
      } else {
        baseDir.normalize();
      }

      for (let i = 0; i < count; i++) {
        const offsetAngle =
          count === 1 ? 0 : lerp(-spread * 0.5, spread * 0.5, i / (count - 1));
        const cosA = Math.cos(offsetAngle);
        const sinA = Math.sin(offsetAngle);
        const vx = (baseDir.x * cosA - baseDir.z * sinA) * speed;
        const vz = (baseDir.x * sinA + baseDir.z * cosA) * speed;
        const vy = baseDir.y * speed;

        callbacks.onProjectileSpawn({
          origin: origin.clone(),
          velocity: new THREE.Vector3(vx, vy, vz),
          damage: move.damage,
          color,
          radius,
          enemyId: enemy.id,
          enemyName: enemy.config.name,
        });
      }
      return;
    }

    if (move.kind === 'slam_shockwave') {
      const impactX = enemy.position.x + fwdX * (enemy.config.radius + 1.2);
      const impactZ = enemy.position.z + fwdZ * (enemy.config.radius + 1.2);
      const impactY = this.terrain.getHeight(impactX, impactZ);

      callbacks.onShockwaveSpawn({
        position: new THREE.Vector3(impactX, impactY + 0.12, impactZ),
        maxRadius: move.shockwaveRadius ?? 8.0,
        damage: move.shockwaveDamage ?? Math.round(move.damage * 0.78),
        color: move.shockwaveColor ?? 0xff5522,
        enemyId: enemy.id,
        enemyName: enemy.config.name,
      });
    }

    // Check melee impact cone against player (for 'melee' and direct hit of 'slam_shockwave')
    const dx = playerPos.x - enemy.position.x;
    const dz = playerPos.z - enemy.position.z;
    const dist = Math.hypot(dx, dz);
    const hitLimit = move.hitRange + PLAYER_CONSTANTS.playerRadius;

    if (dist <= hitLimit) {
      let inArc = dist <= 1.2;
      if (!inArc && dist > 0.001) {
        const dot = (dx * fwdX + dz * fwdZ) / dist;
        inArc = dot >= Math.cos(move.hitArc * 0.5);
      }
      if (inArc && Math.abs(playerPos.y - enemy.position.y) < 3.4) {
        callbacks.onEnemyAttackHit({
          enemyId: enemy.id,
          enemyName: enemy.config.name,
          damage: move.damage,
          attackerPos: enemy.position.clone(),
          unblockable: move.unblockable,
          isBoss: enemy.config.isBoss,
        });
      }
    }
  }

  private applySiblingSeparation(
    enemy: EnemyInstance,
    selfIdx: number,
    dt: number,
  ): void {
    let pushX = 0;
    let pushZ = 0;
    for (let j = 0; j < this.enemies.length; j++) {
      if (j === selfIdx) continue;
      const other = this.enemies[j]!;
      if (!other.alive || !other.rig.root.visible) continue;
      const dx = enemy.position.x - other.position.x;
      const dz = enemy.position.z - other.position.z;
      const dSq = dx * dx + dz * dz;
      const minSep = enemy.config.radius + other.config.radius + 0.55;
      if (dSq > 0.0001 && dSq < Math.max(SEPARATION_DIST_SQ, minSep * minSep)) {
        const d = Math.sqrt(dSq);
        if (d < minSep) {
          const factor = (minSep - d) / minSep;
          pushX += (dx / d) * factor * 4.5;
          pushZ += (dz / d) * factor * 4.5;
        }
      }
    }
    if (pushX !== 0 || pushZ !== 0) {
      enemy.position.x += pushX * dt;
      enemy.position.z += pushZ * dt;
    }
  }

  private updateDyingState(enemy: EnemyInstance, dt: number): void {
    enemy.stateTimer += dt;
    const p = clamp(enemy.stateTimer / Math.max(0.1, enemy.stateDuration), 0, 1);
    const fallEase = 1 - Math.pow(1 - Math.min(1, p * 1.45), 3);

    enemy.rig.root.rotation.x = fallEase * (Math.PI * 0.46) * enemy.deathDir;
    enemy.rig.root.rotation.z = fallEase * 0.35;
    if (p > 0.55) {
      const sink = (p - 0.55) / 0.45;
      enemy.rig.root.position.y = enemy.position.y - sink * (0.9 * enemy.config.scale);
    }

    if (enemy.rig.bossLight) {
      enemy.rig.bossLight.intensity = enemy.rig.baseLightIntensity * (1 - p);
    }

    // Dim emissives as monster perishes
    for (const mat of enemy.rig.telegraphMaterials) {
      mat.emissiveIntensity = Math.max(0, 1 - p * 1.3);
    }

    if (p >= 1) {
      enemy.state = 'dead';
      enemy.rig.root.visible = false;
      if (enemy.rig.bossLight) enemy.rig.bossLight.visible = false;
    }
  }

  // --------------------------------------------------------------------------
  // Articulated PS1/PS2 Limb Animation + Telegraph & Hit Flash Polish
  // --------------------------------------------------------------------------

  private animateEnemy(enemy: EnemyInstance, dt: number, timeSec: number): void {
    const rig = enemy.rig;
    const cfg = enemy.config;
    const speed = Math.hypot(enemy.velocity.x, enemy.velocity.z);
    const isMoving = speed > 0.35;

    if (isMoving) {
      const strideFreq = cfg.isQuadruped ? 2.4 : cfg.scale > 1.4 ? 1.15 : 1.75;
      enemy.walkPhase += dt * speed * strideFreq;
    }

    // Smoothly reset limb rotations toward neutral before applying pose
    const relax = Math.min(1, dt * 11);
    const idleBreath = Math.sin(timeSec * 2.4 + enemy.animSeed) * 0.04;

    let targetBodyY = enemy.baseBodyY + idleBreath;
    let targetBodyRotX = 0;
    let targetBodyRotY = 0;
    let targetHeadRotX = 0;
    let targetHeadRotY = Math.sin(timeSec * 0.9 + enemy.animSeed) * 0.12;
    let targetRArmX = -0.15;
    let targetRArmY = 0;
    let targetRArmZ = -0.12;
    let targetLArmX = -0.12;
    let targetLArmY = 0;
    let targetLArmZ = 0.14;
    let targetRLegX = 0;
    let targetLLegX = 0;

    if (isMoving && enemy.state !== 'stagger') {
      const sw = Math.sin(enemy.walkPhase);
      if (cfg.isQuadruped) {
        // Galloping four-legged dark hound
        const gall = Math.sin(enemy.walkPhase * 1.15);
        targetBodyY = enemy.baseBodyY + Math.abs(gall) * 0.12;
        targetBodyRotX = gall * 0.14;
        targetRArmX = gall * 0.85;
        targetLArmX = Math.sin(enemy.walkPhase * 1.15 + 0.5) * 0.85;
        targetRLegX = -gall * 0.85;
        targetLLegX = -Math.sin(enemy.walkPhase * 1.15 + 0.5) * 0.85;
      } else if (cfg.isFloating) {
        // Gliding wraith leans forward hauntingly
        targetBodyRotX = 0.24;
        targetRArmX = -0.65 + sw * 0.18;
        targetLArmX = -0.65 - sw * 0.18;
      } else {
        // Bipedal march / lumber
        const amp = cfg.scale > 1.35 ? 0.52 : 0.72;
        targetBodyY = enemy.baseBodyY + Math.abs(sw) * 0.08;
        targetBodyRotX = 0.1;
        targetRLegX = sw * amp;
        targetLLegX = -sw * amp;
        targetRArmX = -0.22 - sw * (amp * 0.45);
        targetLArmX = -0.18 + sw * (amp * 0.55);
      }
    }

    // Combat pose overrides
    let telegraphIntensity = 0;
    let isUnblockableWindup = false;

    if (enemy.state === 'windup' && enemy.activeMove) {
      const p = clamp(enemy.stateTimer / Math.max(0.05, enemy.stateDuration), 0, 1);
      const ease = 1 - Math.pow(1 - p, 2);
      telegraphIntensity = 0.4 + ease * 1.8;
      isUnblockableWindup = enemy.activeMove.unblockable;

      switch (enemy.activeMove.animStyle) {
        case 'chop':
          targetRArmX = lerp(-0.2, -2.65, ease);
          targetRArmZ = lerp(-0.1, -0.35, ease);
          targetBodyRotX = lerp(0, -0.26, ease);
          targetHeadRotX = -0.2 * ease;
          break;
        case 'slam':
          targetRArmX = lerp(-0.2, -2.75, ease);
          targetLArmX = lerp(-0.2, -2.55, ease);
          targetBodyRotX = lerp(0, -0.34, ease);
          targetBodyY = enemy.baseBodyY + 0.14 * ease;
          break;
        case 'sweep':
          targetRArmX = lerp(-0.2, -0.85, ease);
          targetRArmY = lerp(0, -1.25, ease);
          targetRArmZ = lerp(-0.1, -0.95, ease);
          targetBodyRotY = lerp(0, -0.68, ease);
          break;
        case 'thrust':
        case 'lunge':
          targetRArmX = lerp(-0.2, 0.55, ease);
          targetLArmX = lerp(-0.2, -0.7, ease);
          targetBodyRotX = lerp(0, 0.3, ease);
          targetBodyY = enemy.baseBodyY - 0.16 * ease;
          break;
        case 'bite':
          targetBodyY = enemy.baseBodyY - 0.22 * ease;
          targetBodyRotX = -0.22 * ease;
          targetHeadRotX = -0.3 * ease;
          targetRArmX = 0.55 * ease;
          targetLArmX = 0.55 * ease;
          break;
        case 'cast':
          targetRArmX = lerp(-0.2, -1.85, ease);
          targetLArmX = lerp(-0.2, -1.85, ease);
          targetRArmZ = -0.45 * ease;
          targetLArmZ = 0.45 * ease;
          targetBodyRotX = -0.22 * ease;
          break;
      }
    } else if (enemy.state === 'swing' && enemy.activeMove) {
      const p = clamp(enemy.stateTimer / Math.max(0.05, enemy.stateDuration), 0, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      telegraphIntensity = (1 - p) * 1.4;
      isUnblockableWindup = enemy.activeMove.unblockable;

      switch (enemy.activeMove.animStyle) {
        case 'chop':
          targetRArmX = lerp(-2.65, 0.85, ease);
          targetBodyRotX = lerp(-0.26, 0.36, ease);
          break;
        case 'slam':
          targetRArmX = lerp(-2.75, 0.95, ease);
          targetLArmX = lerp(-2.55, 0.9, ease);
          targetBodyRotX = lerp(-0.34, 0.48, ease);
          targetBodyY = enemy.baseBodyY - 0.18 * ease;
          break;
        case 'sweep':
          targetRArmX = -0.75;
          targetRArmY = lerp(-1.25, 1.35, ease);
          targetRArmZ = lerp(-0.95, 0.55, ease);
          targetBodyRotY = lerp(-0.68, 0.78, ease);
          break;
        case 'thrust':
        case 'lunge':
          targetRArmX = lerp(0.55, -1.55, ease);
          targetBodyRotX = lerp(0.3, 0.42, ease);
          break;
        case 'bite':
          targetBodyY = enemy.baseBodyY + 0.25 * Math.sin(p * Math.PI);
          targetBodyRotX = lerp(-0.22, 0.35, ease);
          targetHeadRotX = 0.35 * ease;
          break;
        case 'cast':
          targetRArmX = lerp(-1.85, -1.1, ease);
          targetLArmX = lerp(-1.85, -1.1, ease);
          targetBodyRotX = lerp(-0.22, 0.2, ease);
          break;
      }
    } else if (enemy.state === 'stagger') {
      // Dramatic stunned stagger pose — wide open for riposte!
      const wobble = Math.sin(timeSec * 16) * 0.08;
      targetBodyRotX = -0.34 + wobble;
      targetHeadRotX = 0.42;
      targetHeadRotY = wobble * 2.0;
      targetRArmX = 0.25;
      targetRArmZ = -0.72;
      targetLArmX = 0.2;
      targetLArmZ = 0.68;
      targetBodyY = enemy.baseBodyY - 0.1;
    } else if (enemy.state === 'alert') {
      targetBodyRotX = -0.18;
      targetHeadRotX = -0.25;
      targetRArmX = -1.15;
      targetLArmX = -0.6;
    }

    // Apply smoothed limb transforms
    rig.bodyPivot.position.y = lerp(rig.bodyPivot.position.y, targetBodyY, relax);
    rig.bodyPivot.rotation.x = lerp(rig.bodyPivot.rotation.x, targetBodyRotX, relax);
    rig.bodyPivot.rotation.y = lerp(rig.bodyPivot.rotation.y, targetBodyRotY, relax);
    rig.headPivot.rotation.x = lerp(rig.headPivot.rotation.x, targetHeadRotX, relax);
    rig.headPivot.rotation.y = lerp(rig.headPivot.rotation.y, targetHeadRotY, relax);
    rig.rightArmPivot.rotation.x = lerp(rig.rightArmPivot.rotation.x, targetRArmX, relax);
    rig.rightArmPivot.rotation.y = lerp(rig.rightArmPivot.rotation.y, targetRArmY, relax);
    rig.rightArmPivot.rotation.z = lerp(rig.rightArmPivot.rotation.z, targetRArmZ, relax);
    rig.leftArmPivot.rotation.x = lerp(rig.leftArmPivot.rotation.x, targetLArmX, relax);
    rig.leftArmPivot.rotation.y = lerp(rig.leftArmPivot.rotation.y, targetLArmY, relax);
    rig.leftArmPivot.rotation.z = lerp(rig.leftArmPivot.rotation.z, targetLArmZ, relax);
    rig.rightLegPivot.rotation.x = lerp(rig.rightLegPivot.rotation.x, targetRLegX, relax);
    rig.leftLegPivot.rotation.x = lerp(rig.leftLegPivot.rotation.x, targetLLegX, relax);

    // Tail / floating shroud trail animation
    if (rig.tailPivot) {
      if (cfg.isQuadruped) {
        rig.tailPivot.rotation.y = Math.sin(timeSec * 8 + enemy.animSeed) * 0.45;
      } else {
        rig.tailPivot.rotation.x = 0.2 + Math.sin(timeSec * 3.8 + enemy.animSeed) * 0.22;
      }
    }

    // Rotating core / Briar Heart / Wraith Orb
    if (rig.coreMesh) {
      rig.coreMesh.rotation.y += dt * (telegraphIntensity > 0.1 ? 5.5 : 1.6);
      rig.coreMesh.rotation.x += dt * 0.9;
      const pulse = 1 + Math.sin(timeSec * 4.5 + enemy.animSeed) * 0.12 + telegraphIntensity * 0.18;
      rig.coreMesh.scale.setScalar(pulse);
    }

    // Sovereign Elder Seal ward & Phase 2 ember aura rotation
    if (rig.wardRingGroup && rig.wardRingGroup.visible) {
      rig.wardRingGroup.rotation.y += dt * 1.15;
    }
    if (rig.phase2AuraGroup && rig.phase2AuraGroup.visible) {
      rig.phase2AuraGroup.rotation.y -= dt * 2.6;
      rig.phase2AuraGroup.position.y = 1.45 + Math.sin(timeSec * 4.2) * 0.14;
    }

    // Boss ambient light pulse
    if (rig.bossLight) {
      const flare = telegraphIntensity * 0.9;
      rig.bossLight.intensity =
        rig.baseLightIntensity + Math.sin(timeSec * 5.0 + enemy.animSeed) * 0.35 + flare;
    }

    // Unblockable attack warning halo around weapon/head
    if (isUnblockableWindup && enemy.state === 'windup') {
      const p = clamp(enemy.stateTimer / Math.max(0.05, enemy.stateDuration), 0, 1);
      rig.unblockableHalo.visible = true;
      rig.unblockableHalo.rotation.z = timeSec * 7.0;
      const s = 0.65 + Math.sin(p * Math.PI) * 0.75;
      rig.unblockableHalo.scale.setScalar(s);
      rig.unblockableHaloMat.opacity = 0.35 + p * 0.6;
    } else {
      rig.unblockableHalo.visible = false;
    }

    // Body hit-flash red tint & stagger golden shimmer
    for (let i = 0; i < rig.bodyMaterials.length; i++) {
      const mat = rig.bodyMaterials[i]!;
      const base = rig.baseBodyEmissives[i]!;
      if (enemy.hitFlashTimer > 0) {
        const f = clamp(enemy.hitFlashTimer / 0.16, 0, 1);
        TEMP_COLOR.copy(base).lerp(HIT_FLASH_COLOR, f);
        mat.emissive.copy(TEMP_COLOR);
        mat.emissiveIntensity = 1.0 + f * 0.9;
      } else if (enemy.state === 'stagger') {
        const pulse = 0.55 + Math.sin(timeSec * 14) * 0.35;
        TEMP_COLOR.copy(base).lerp(STAGGER_TINT_COLOR, pulse);
        mat.emissive.copy(TEMP_COLOR);
        mat.emissiveIntensity = enemy.parryStaggered ? 1.4 : 1.0;
      } else {
        mat.emissive.copy(base);
        mat.emissiveIntensity = 1.0;
      }
    }

    // Telegraph warning glint on eyes & weapon during wind-up!
    const teleColor = isUnblockableWindup
      ? TELEGRAPH_UNBLOCKABLE_COLOR
      : TELEGRAPH_PARRY_COLOR;
    for (let i = 0; i < rig.telegraphMaterials.length; i++) {
      const mat = rig.telegraphMaterials[i]!;
      const base = rig.baseTelegraphEmissives[i]!;
      if (telegraphIntensity > 0.05) {
        const blend = clamp(telegraphIntensity * 0.55, 0, 1);
        TEMP_COLOR.copy(base).lerp(teleColor, blend);
        mat.emissive.copy(TEMP_COLOR);
        mat.emissiveIntensity = 1.0 + telegraphIntensity * (isUnblockableWindup ? 1.2 : 0.85);
      } else {
        mat.emissive.copy(base);
        mat.emissiveIntensity = 1.0;
      }
    }
  }

  // --------------------------------------------------------------------------
  // Spawning & Terrain Helpers
  // --------------------------------------------------------------------------

  private findSpawnPointInBiome(
    biome: BiomeId,
    cx: number,
    cz: number,
    radius: number,
    occupied: Array<{ x: number; z: number }>,
    allowWater: boolean,
    preferRoad: boolean,
    rng: SeededRNG,
  ): { x: number; z: number } | null {
    const maxBound = WORLD_HALF - 22;
    let fallback: { x: number; z: number } | null = null;

    for (let attempt = 0; attempt < 48; attempt++) {
      const angle = rng.range(0, Math.PI * 2);
      const r = Math.sqrt(rng.next()) * radius * 0.92;
      const x = clamp(cx + Math.cos(angle) * r, -maxBound, maxBound);
      const z = clamp(cz + Math.sin(angle) * r, -maxBound, maxBound);

      if (this.terrain.getBiome(x, z) !== biome && attempt < 30) {
        continue;
      }
      if (!this.isValidRegularSpawn(x, z, occupied, allowWater)) {
        continue;
      }
      if (preferRoad && attempt < 22) {
        const road = this.terrain.getRoadFactor(x, z);
        if (road < 0.08) {
          if (!fallback) fallback = { x, z };
          continue;
        }
      }
      return { x, z };
    }

    return fallback;
  }

  private isValidRegularSpawn(
    x: number,
    z: number,
    occupied: Array<{ x: number; z: number }>,
    allowWater: boolean,
  ): boolean {
    if (!allowWater && this.terrain.isWater(x, z)) {
      return false;
    }

    // Keep The Lantern Clearing sanctuary completely safe!
    const lc = BIOMES.lantern_clearing;
    const dClearingSq = (x - lc.centerX) ** 2 + (z - lc.centerZ) ** 2;
    if (dClearingSq < 54 * 54) return false;

    // Keep all Shrines clear so resting/spawning is fair
    for (const shrine of SHRINES) {
      const dSq = (x - shrine.x) ** 2 + (z - shrine.z) ** 2;
      if (dSq < 15 * 15) return false;
    }

    // Keep inner Boss Arenas clear for clean boss fights
    for (const lm of LANDMARKS) {
      if (!lm.isBossArena) continue;
      const dSq = (x - lm.x) ** 2 + (z - lm.z) ** 2;
      if (dSq < 22 * 22) return false;
    }

    // Keep minimum distance from other enemies
    for (const pt of occupied) {
      const dSq = (x - pt.x) ** 2 + (z - pt.z) ** 2;
      if (dSq < 6.5 * 6.5) return false;
    }

    return true;
  }

  private resolveTerrainCollision(pos: THREE.Vector3, radius: number): void {
    const res = this.terrain.resolveCollision(pos.x, pos.z, radius);
    pos.x = res.x;
    pos.z = res.z;
  }

  private resetEnemyToHome(enemy: EnemyInstance): void {
    enemy.hp = enemy.maxHp;
    enemy.poise = enemy.maxPoise;
    enemy.alive = true;
    enemy.phase = 1;
    enemy.bossEngaged = false;
    enemy.state = 'idle';
    enemy.stateTimer = 0;
    enemy.stateDuration = this.combatRng.range(1.2, 3.5);
    enemy.attackCooldown = 0;
    enemy.activeMove = null;
    enemy.moveTriggered = false;
    enemy.parryStaggered = false;
    enemy.frostSlowTimer = 0;
    enemy.hitFlashTimer = 0;
    enemy.velocity.set(0, 0, 0);
    enemy.knockbackVel.set(0, 0, 0);

    enemy.position.copy(enemy.homePos);
    enemy.rig.root.position.copy(enemy.homePos);
    enemy.rig.root.rotation.set(0, enemy.yaw, 0);
    enemy.rig.root.visible = true;
    enemy.rig.unblockableHalo.visible = false;

    if (enemy.rig.phase2AuraGroup) {
      enemy.rig.phase2AuraGroup.visible = false;
    }
    if (enemy.archetype === 'boss_ashen_sovereign') {
      enemy.rig.baseLightIntensity = 3.2;
      if (enemy.rig.bossLight) {
        enemy.rig.bossLight.color.setHex(0xff5522);
        enemy.rig.bossLight.distance = 20;
      }
      for (let i = 0; i < enemy.rig.baseTelegraphEmissives.length; i++) {
        enemy.rig.baseTelegraphEmissives[i]!.setHex(0xff4c12);
      }
    }
    if (enemy.rig.bossLight) {
      enemy.rig.bossLight.intensity = enemy.rig.baseLightIntensity;
    }
    for (let i = 0; i < enemy.rig.telegraphMaterials.length; i++) {
      enemy.rig.telegraphMaterials[i]!.emissive.copy(
        enemy.rig.baseTelegraphEmissives[i]!,
      );
      enemy.rig.telegraphMaterials[i]!.emissiveIntensity = 1.0;
    }
  }

  private clearAllEnemies(): void {
    for (const enemy of this.enemies) {
      this.scene.remove(enemy.rig.root);
      for (const m of enemy.rig.bodyMaterials) m.dispose();
      for (const m of enemy.rig.telegraphMaterials) m.dispose();
      enemy.rig.unblockableHaloMat.dispose();
    }
    this.enemies = [];
    this.enemyById.clear();
  }

  private createEnemy(
    id: string,
    archetype: EnemyArchetypeId,
    pos: THREE.Vector3,
    biome: BiomeId,
    yaw: number,
    rng: SeededRNG,
  ): EnemyInstance {
    const config = ARCHETYPES[archetype];
    const rig = this.buildEnemyRig(config);

    rig.root.scale.setScalar(config.scale);
    rig.root.position.copy(pos);
    rig.root.rotation.set(0, yaw, 0);
    this.scene.add(rig.root);

    const instance: EnemyInstance = {
      id,
      archetype,
      config,
      biome,
      rig,
      homePos: pos.clone(),
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      knockbackVel: new THREE.Vector3(),
      yaw,
      baseBodyY: rig.bodyPivot.position.y,
      hp: config.maxHp,
      maxHp: config.maxHp,
      poise: config.maxPoise,
      maxPoise: config.maxPoise,
      alive: true,
      phase: 1,
      bossEngaged: false,
      state: 'idle',
      stateTimer: 0,
      stateDuration: rng.range(1.2, 4.0),
      attackCooldown: 0,
      growlCooldown: rng.range(2.0, 6.0),
      patrolTarget: pos.clone(),
      strafeDir: rng.chance(0.5) ? 1 : -1,
      activeMove: null,
      moveTriggered: false,
      parryStaggered: false,
      frostSlowTimer: 0,
      hitFlashTimer: 0,
      walkPhase: rng.range(0, Math.PI * 2),
      animSeed: rng.range(0, 100),
      deathDir: rng.chance(0.5) ? 1 : -1,
    };

    this.enemies.push(instance);
    this.enemyById.set(id, instance);
    return instance;
  }

  // ==========================================================================
  // PS1 / PS2 Low-Poly Articulated 3D Monster Model Builders (13 Archetypes!)
  // ==========================================================================

  private makeBodyMat(
    color: number,
    rig: EnemyRig,
    emissive = 0x000000,
    map?: THREE.Texture | null,
  ): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({
      color,
      emissive,
      flatShading: true,
      map: map ?? null,
    });
    applyPS1Material(mat);
    rig.bodyMaterials.push(mat);
    rig.baseBodyEmissives.push(new THREE.Color(emissive));
    return mat;
  }

  private makeTelegraphMat(
    color: number,
    emissive: number,
    rig: EnemyRig,
  ): THREE.MeshLambertMaterial {
    const mat = new THREE.MeshLambertMaterial({
      color,
      emissive,
      flatShading: true,
    });
    applyPS1Material(mat);
    rig.telegraphMaterials.push(mat);
    rig.baseTelegraphEmissives.push(new THREE.Color(emissive));
    return mat;
  }

  private tryAttachWeaponMesh(
    weaponId: string | undefined,
    parent: THREE.Group,
    rig: EnemyRig,
    scale = 1.0,
  ): boolean {
    if (!weaponId) return false;
    const def = getWeaponById(weaponId);
    const mesh = buildWeaponMesh(def);
    mesh.scale.setScalar(scale);
    // Register weapon Lambert materials so boss weapons glint visibly during attack wind-ups!
    mesh.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshLambertMaterial) {
        rig.telegraphMaterials.push(child.material);
        rig.baseTelegraphEmissives.push(child.material.emissive.clone());
      }
    });
    parent.add(mesh);
    return true;
  }

  private buildEnemyRig(config: ArchetypeConfig): EnemyRig {
    const root = new THREE.Group();
    const bodyPivot = new THREE.Group();
    const headPivot = new THREE.Group();
    const rightArmPivot = new THREE.Group();
    const leftArmPivot = new THREE.Group();
    const rightLegPivot = new THREE.Group();
    const leftLegPivot = new THREE.Group();

    root.add(bodyPivot);

    // Unblockable attack warning halo ring (hidden unless telegraphing unblockable attack)
    const unblockableHaloMat = new THREE.MeshBasicMaterial({
      color: 0xff2200,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    });
    const unblockableHalo = new THREE.Mesh(
      GEO.torus(0.55, 0.055, 5, 12),
      unblockableHaloMat,
    );
    unblockableHalo.visible = false;
    unblockableHalo.position.set(0, 1.9, 0.2);
    root.add(unblockableHalo);

    const rig: EnemyRig = {
      root,
      bodyPivot,
      headPivot,
      rightArmPivot,
      leftArmPivot,
      rightLegPivot,
      leftLegPivot,
      baseLightIntensity: 0,
      unblockableHalo,
      unblockableHaloMat,
      bodyMaterials: [],
      baseBodyEmissives: [],
      telegraphMaterials: [],
      baseTelegraphEmissives: [],
    };

    switch (config.id) {
      case 'hollow_woodsman':
        this.buildHollowWoodsman(rig);
        break;
      case 'blighted_hound':
        this.buildBlightedHound(rig);
        break;
      case 'skeleton_swordsman':
        this.buildSkeletonSwordsman(rig);
        break;
      case 'skeleton_halberdier':
        this.buildSkeletonHalberdier(rig);
        break;
      case 'restless_wraith':
        this.buildRestlessWraith(rig);
        break;
      case 'mire_lurker':
        this.buildMireLurker(rig);
        break;
      case 'drowned_knight':
        this.buildDrownedKnight(rig);
        break;
      case 'thorn_golem':
        this.buildThornGolem(rig);
        break;
      case 'boss_gallows_butcher':
        this.buildBossGallowsButcher(rig, config);
        break;
      case 'boss_mire_lord':
        this.buildBossMireLord(rig, config);
        break;
      case 'boss_barrow_king':
        this.buildBossBarrowKing(rig, config);
        break;
      case 'boss_briar_ancient':
        this.buildBossBriarAncient(rig, config);
        break;
      case 'boss_ashen_sovereign':
        this.buildBossAshenSovereign(rig, config);
        break;
    }

    return rig;
  }

  // 1. Hollow Woodsman — shambling tattered axe-wielder
  private buildHollowWoodsman(rig: EnemyRig): void {
    const ragMat = this.makeBodyMat(0x52493f, rig, 0x050403, this.textures.pineBark);
    const cloakMat = this.makeBodyMat(0x2d2824, rig, 0x000000, this.textures.bannerCloth);
    const skinMat = this.makeBodyMat(0x706c62, rig);
    const woodMat = this.makeBodyMat(0x593d27, rig, 0x000000, this.textures.woodPlank);
    const eyeMat = this.makeTelegraphMat(0xffd066, 0xc88822, rig);
    const bladeMat = this.makeTelegraphMat(0x88817a, 0x241410, rig);

    rig.bodyPivot.position.set(0, 0.92, 0);

    // Hunched torso & tattered shawl
    const torso = new THREE.Mesh(GEO.box(0.56, 0.68, 0.34), ragMat);
    torso.position.set(0, 0.25, 0.04);
    torso.rotation.x = 0.16;
    rig.bodyPivot.add(torso);

    const cloak = new THREE.Mesh(GEO.cone(0.42, 0.56, 6), cloakMat);
    cloak.position.set(0, 0.38, -0.02);
    rig.bodyPivot.add(cloak);

    // Head + pointed burlap hood + dim amber eyes
    rig.headPivot.position.set(0, 0.66, 0.1);
    rig.bodyPivot.add(rig.headPivot);

    const face = new THREE.Mesh(GEO.box(0.26, 0.28, 0.24), skinMat);
    rig.headPivot.add(face);
    const hood = new THREE.Mesh(GEO.cone(0.26, 0.38, 5), cloakMat);
    hood.position.set(0, 0.14, -0.05);
    hood.rotation.x = -0.25;
    rig.headPivot.add(hood);

    for (const sx of [-0.06, 0.06]) {
      const eye = new THREE.Mesh(GEO.box(0.045, 0.025, 0.03), eyeMat);
      eye.position.set(sx, 0.02, 0.125);
      rig.headPivot.add(eye);
    }

    // Arms
    rig.rightArmPivot.position.set(-0.34, 0.5, 0.05);
    rig.bodyPivot.add(rig.rightArmPivot);
    const rArm = new THREE.Mesh(GEO.box(0.14, 0.62, 0.14), ragMat);
    rArm.position.set(0, -0.26, 0);
    rig.rightArmPivot.add(rArm);

    // Woodcutter's rusted axe
    const axe = new THREE.Group();
    axe.position.set(0, -0.54, 0.12);
    axe.rotation.x = Math.PI * 0.45;
    const haft = new THREE.Mesh(GEO.cyl(0.035, 0.04, 1.15, 5), woodMat);
    haft.position.set(0, 0.35, 0);
    axe.add(haft);
    const axeHead = new THREE.Mesh(GEO.box(0.06, 0.34, 0.38), bladeMat);
    axeHead.position.set(0, 0.82, 0.15);
    axe.add(axeHead);
    rig.rightArmPivot.add(axe);

    rig.leftArmPivot.position.set(0.34, 0.5, 0.05);
    rig.bodyPivot.add(rig.leftArmPivot);
    const lArm = new THREE.Mesh(GEO.box(0.14, 0.58, 0.14), ragMat);
    lArm.position.set(0, -0.24, 0);
    rig.leftArmPivot.add(lArm);

    // Legs
    rig.rightLegPivot.position.set(-0.16, 0.88, 0);
    rig.leftLegPivot.position.set(0.16, 0.88, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    const legGeo = GEO.box(0.16, 0.86, 0.16);
    const rLeg = new THREE.Mesh(legGeo, cloakMat);
    rLeg.position.set(0, -0.43, 0);
    rig.rightLegPivot.add(rLeg);
    const lLeg = new THREE.Mesh(legGeo, cloakMat);
    lLeg.position.set(0, -0.43, 0);
    rig.leftLegPivot.add(lLeg);
  }

  // 2. Blighted Hound — four-legged dark hound with glowing yellow eyes
  private buildBlightedHound(rig: EnemyRig): void {
    const furMat = this.makeBodyMat(0x241f1e, rig);
    const ridgeMat = this.makeBodyMat(0x52483e, rig);
    const eyeMat = this.makeTelegraphMat(0xffee44, 0xffd010, rig);
    const fangMat = this.makeTelegraphMat(0xd6ccb8, 0x332010, rig);

    rig.bodyPivot.position.set(0, 0.64, 0);
    rig.unblockableHalo.position.set(0, 1.15, 0.55);

    // Gaunt arched quadruped trunk
    const chest = new THREE.Mesh(GEO.box(0.42, 0.38, 0.64), furMat);
    chest.position.set(0, 0.04, 0.22);
    rig.bodyPivot.add(chest);

    const flank = new THREE.Mesh(GEO.box(0.32, 0.30, 0.58), furMat);
    flank.position.set(0, 0.0, -0.26);
    rig.bodyPivot.add(flank);

    // Jagged dorsal bone ridges
    for (let i = 0; i < 4; i++) {
      const spike = new THREE.Mesh(GEO.cone(0.06, 0.18, 4), ridgeMat);
      spike.position.set(0, 0.26, 0.38 - i * 0.24);
      spike.rotation.x = -0.35;
      rig.bodyPivot.add(spike);
    }

    // Snarling head, muzzle, ears, fangs, yellow eyes
    rig.headPivot.position.set(0, 0.18, 0.62);
    rig.bodyPivot.add(rig.headPivot);

    const cranium = new THREE.Mesh(GEO.box(0.28, 0.24, 0.3), furMat);
    rig.headPivot.add(cranium);
    const muzzle = new THREE.Mesh(GEO.box(0.18, 0.15, 0.34), furMat);
    muzzle.position.set(0, -0.04, 0.25);
    rig.headPivot.add(muzzle);

    for (const sx of [-0.09, 0.09]) {
      const ear = new THREE.Mesh(GEO.cone(0.05, 0.22, 4), furMat);
      ear.position.set(sx, 0.19, -0.02);
      ear.rotation.x = -0.35;
      rig.headPivot.add(ear);

      const eye = new THREE.Mesh(GEO.box(0.055, 0.04, 0.04), eyeMat);
      eye.position.set(sx * 0.85, 0.05, 0.15);
      rig.headPivot.add(eye);

      const fang = new THREE.Mesh(GEO.cone(0.025, 0.1, 4), fangMat);
      fang.position.set(sx * 0.6, -0.14, 0.34);
      fang.rotation.x = Math.PI;
      rig.headPivot.add(fang);
    }

    // Whip tail
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.1, -0.55);
    const tail = new THREE.Mesh(GEO.cyl(0.02, 0.045, 0.56, 5), furMat);
    tail.rotation.x = -1.1;
    tail.position.set(0, 0.12, -0.22);
    tailPivot.add(tail);
    rig.bodyPivot.add(tailPivot);
    rig.tailPivot = tailPivot;

    // 4 Articulated Legs (front = arms, back = legs)
    const legGeo = GEO.box(0.11, 0.62, 0.12);
    rig.rightArmPivot.position.set(-0.2, 0.0, 0.42);
    rig.leftArmPivot.position.set(0.2, 0.0, 0.42);
    rig.rightLegPivot.position.set(-0.18, 0.0, -0.42);
    rig.leftLegPivot.position.set(0.18, 0.0, -0.42);
    rig.bodyPivot.add(
      rig.rightArmPivot,
      rig.leftArmPivot,
      rig.rightLegPivot,
      rig.leftLegPivot,
    );

    for (const p of [
      rig.rightArmPivot,
      rig.leftArmPivot,
      rig.rightLegPivot,
      rig.leftLegPivot,
    ]) {
      const m = new THREE.Mesh(legGeo, furMat);
      m.position.set(0, -0.31, 0);
      p.add(m);
    }
  }

  // 3. Skeleton Swordsman — bone warrior with rusted blade & iron shield
  private buildSkeletonSwordsman(rig: EnemyRig): void {
    const boneMat = this.makeBodyMat(0xd4cab4, rig, 0x000000, this.textures.bone);
    const rustMat = this.makeBodyMat(0x635550, rig, 0x000000, this.textures.rustedIron);
    const clothMat = this.makeBodyMat(0x2c2b30, rig, 0x000000, this.textures.bannerCloth);
    const eyeMat = this.makeTelegraphMat(0xbbeeff, 0x55bbff, rig);
    const bladeMat = this.makeTelegraphMat(0x888480, 0x221818, rig);

    rig.bodyPivot.position.set(0, 0.94, 0);

    // Spine + segmented ribcage + pelvis
    const spine = new THREE.Mesh(GEO.cyl(0.055, 0.055, 0.68, 5), boneMat);
    spine.position.set(0, 0.28, -0.02);
    rig.bodyPivot.add(spine);

    for (let i = 0; i < 3; i++) {
      const rib = new THREE.Mesh(GEO.box(0.42 - i * 0.04, 0.07, 0.24), boneMat);
      rib.position.set(0, 0.5 - i * 0.13, 0.02);
      rig.bodyPivot.add(rib);
    }
    const pelvis = new THREE.Mesh(GEO.box(0.36, 0.14, 0.2), boneMat);
    pelvis.position.set(0, 0.02, 0);
    rig.bodyPivot.add(pelvis);

    const loincloth = new THREE.Mesh(GEO.box(0.28, 0.36, 0.22), clothMat);
    loincloth.position.set(0, -0.14, 0.02);
    rig.bodyPivot.add(loincloth);

    // Skull + ice eyes
    rig.headPivot.position.set(0, 0.72, 0.02);
    rig.bodyPivot.add(rig.headPivot);
    const skull = new THREE.Mesh(GEO.dodec(0.18), boneMat);
    rig.headPivot.add(skull);
    const jaw = new THREE.Mesh(GEO.box(0.16, 0.1, 0.16), boneMat);
    jaw.position.set(0, -0.13, 0.04);
    rig.headPivot.add(jaw);

    for (const sx of [-0.06, 0.06]) {
      const eye = new THREE.Mesh(GEO.box(0.045, 0.035, 0.03), eyeMat);
      eye.position.set(sx, 0.01, 0.155);
      rig.headPivot.add(eye);
    }

    // Right arm + rusted iron broadsword
    rig.rightArmPivot.position.set(-0.3, 0.56, 0);
    rig.bodyPivot.add(rig.rightArmPivot);
    const rPauldron = new THREE.Mesh(GEO.box(0.19, 0.16, 0.2), rustMat);
    rig.rightArmPivot.add(rPauldron);
    const rBone = new THREE.Mesh(GEO.cyl(0.045, 0.04, 0.58, 5), boneMat);
    rBone.position.set(0, -0.3, 0);
    rig.rightArmPivot.add(rBone);

    const sword = new THREE.Group();
    sword.position.set(0, -0.58, 0.08);
    sword.rotation.x = Math.PI * 0.48;
    const hilt = new THREE.Mesh(GEO.cyl(0.03, 0.03, 0.26, 5), rustMat);
    sword.add(hilt);
    const guard = new THREE.Mesh(GEO.box(0.28, 0.05, 0.07), rustMat);
    guard.position.set(0, 0.14, 0);
    sword.add(guard);
    const blade = new THREE.Mesh(GEO.box(0.08, 1.05, 0.025), bladeMat);
    blade.position.set(0, 0.68, 0);
    sword.add(blade);
    rig.rightArmPivot.add(sword);

    // Left arm + battered iron shield
    rig.leftArmPivot.position.set(0.3, 0.56, 0);
    rig.bodyPivot.add(rig.leftArmPivot);
    const lBone = new THREE.Mesh(GEO.cyl(0.045, 0.04, 0.56, 5), boneMat);
    lBone.position.set(0, -0.28, 0);
    rig.leftArmPivot.add(lBone);
    const shield = new THREE.Mesh(GEO.cyl(0.36, 0.32, 0.07, 7), rustMat);
    shield.rotation.z = Math.PI * 0.5;
    shield.position.set(0.14, -0.38, 0.14);
    rig.leftArmPivot.add(shield);

    // Skeletal legs
    rig.rightLegPivot.position.set(-0.14, 0.92, 0);
    rig.leftLegPivot.position.set(0.14, 0.92, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    const legBone = GEO.cyl(0.05, 0.042, 0.9, 5);
    const rl = new THREE.Mesh(legBone, boneMat);
    rl.position.set(0, -0.45, 0);
    rig.rightLegPivot.add(rl);
    const ll = new THREE.Mesh(legBone, boneMat);
    ll.position.set(0, -0.45, 0);
    rig.leftLegPivot.add(ll);
  }

  // 4. Skeleton Halberdier — tall armored bone sentinel with long sweeping polearm
  private buildSkeletonHalberdier(rig: EnemyRig): void {
    const boneMat = this.makeBodyMat(0xcbc0a8, rig, 0x000000, this.textures.bone);
    const armorMat = this.makeBodyMat(0x4c525c, rig, 0x000000, this.textures.cursedPlate);
    const tabardMat = this.makeBodyMat(0x6b282c, rig, 0x000000, this.textures.crimsonCloth);
    const shaftMat = this.makeBodyMat(0x4c3626, rig, 0x000000, this.textures.woodPlank);
    const eyeMat = this.makeTelegraphMat(0xffc066, 0xe87b22, rig);
    const bladeMat = this.makeTelegraphMat(0x969aa0, 0x261a14, rig);

    rig.bodyPivot.position.set(0, 1.02, 0);

    // Armored cuirass + burgundy surcoat
    const cuirass = new THREE.Mesh(GEO.box(0.56, 0.72, 0.36), armorMat);
    cuirass.position.set(0, 0.3, 0);
    rig.bodyPivot.add(cuirass);
    const tabard = new THREE.Mesh(GEO.box(0.34, 0.76, 0.39), tabardMat);
    tabard.position.set(0, 0.04, 0);
    rig.bodyPivot.add(tabard);

    // Horned helm over skull
    rig.headPivot.position.set(0, 0.78, 0.02);
    rig.bodyPivot.add(rig.headPivot);
    const skull = new THREE.Mesh(GEO.box(0.24, 0.28, 0.24), boneMat);
    rig.headPivot.add(skull);
    const helm = new THREE.Mesh(GEO.cyl(0.16, 0.2, 0.22, 6), armorMat);
    helm.position.set(0, 0.12, 0);
    rig.headPivot.add(helm);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(GEO.cone(0.045, 0.26, 4), armorMat);
      horn.position.set(sx * 0.18, 0.24, 0);
      horn.rotation.z = -sx * 0.55;
      rig.headPivot.add(horn);

      const eye = new THREE.Mesh(GEO.box(0.05, 0.032, 0.03), eyeMat);
      eye.position.set(sx * 0.06, 0.0, 0.125);
      rig.headPivot.add(eye);
    }

    // Arms + towering halberd
    rig.rightArmPivot.position.set(-0.37, 0.58, 0);
    rig.bodyPivot.add(rig.rightArmPivot);
    const rPauldron = new THREE.Mesh(GEO.dodec(0.17), armorMat);
    rig.rightArmPivot.add(rPauldron);
    const rArm = new THREE.Mesh(GEO.cyl(0.06, 0.05, 0.64, 5), boneMat);
    rArm.position.set(0, -0.32, 0);
    rig.rightArmPivot.add(rArm);

    const halberd = new THREE.Group();
    halberd.position.set(0, -0.6, 0.12);
    halberd.rotation.x = Math.PI * 0.44;
    const shaft = new THREE.Mesh(GEO.cyl(0.035, 0.038, 2.55, 5), shaftMat);
    shaft.position.set(0, 0.85, 0);
    halberd.add(shaft);
    const axeBlade = new THREE.Mesh(GEO.box(0.05, 0.48, 0.42), bladeMat);
    axeBlade.position.set(0, 1.88, 0.18);
    halberd.add(axeBlade);
    const spearTip = new THREE.Mesh(GEO.cone(0.075, 0.42, 4), bladeMat);
    spearTip.position.set(0, 2.28, 0);
    halberd.add(spearTip);
    rig.rightArmPivot.add(halberd);

    rig.leftArmPivot.position.set(0.37, 0.58, 0);
    rig.bodyPivot.add(rig.leftArmPivot);
    const lPauldron = new THREE.Mesh(GEO.dodec(0.17), armorMat);
    rig.leftArmPivot.add(lPauldron);
    const lArm = new THREE.Mesh(GEO.cyl(0.06, 0.05, 0.64, 5), boneMat);
    lArm.position.set(0, -0.32, 0);
    rig.leftArmPivot.add(lArm);

    // Armored greave legs
    rig.rightLegPivot.position.set(-0.16, 1.0, 0);
    rig.leftLegPivot.position.set(0.16, 1.0, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const upper = new THREE.Mesh(GEO.cyl(0.06, 0.05, 0.5, 5), boneMat);
      upper.position.set(0, -0.25, 0);
      lp.add(upper);
      const greave = new THREE.Mesh(GEO.cyl(0.085, 0.07, 0.52, 5), armorMat);
      greave.position.set(0, -0.72, 0);
      lp.add(greave);
    }
  }

  // 5. Restless Wraith — floating hooded cyan-eyed specter
  private buildRestlessWraith(rig: EnemyRig): void {
    const shroudMat = this.makeBodyMat(0x212844, rig, 0x050a18, this.textures.bannerCloth);
    const voidMat = this.makeBodyMat(0x05060c, rig);
    const clawMat = this.makeTelegraphMat(0x7beeff, 0x26a8cc, rig);
    const eyeMat = this.makeTelegraphMat(0x99ffff, 0x22eeff, rig);

    rig.bodyPivot.position.set(0, 0.9, 0);

    // Sweeping ghostly cloak torso
    const upperRobe = new THREE.Mesh(GEO.cone(0.44, 1.05, 6), shroudMat);
    upperRobe.position.set(0, 0.25, 0);
    rig.bodyPivot.add(upperRobe);

    // Trailing jagged robe tail (replaces legs)
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, -0.2, 0);
    for (let i = -1; i <= 1; i++) {
      const wisp = new THREE.Mesh(GEO.cone(0.16, 0.85, 4), shroudMat);
      wisp.rotation.x = Math.PI;
      wisp.position.set(i * 0.16, -0.42, -Math.abs(i) * 0.06);
      tailPivot.add(wisp);
    }
    rig.bodyPivot.add(tailPivot);
    rig.tailPivot = tailPivot;

    // Floating soul orb in front of chest (flares on cast!)
    const core = new THREE.Mesh(GEO.octa(0.16), eyeMat);
    core.position.set(0, 0.34, 0.38);
    rig.bodyPivot.add(core);
    rig.coreMesh = core;

    // Hollow dark hood + twin piercing cyan eyes
    rig.headPivot.position.set(0, 0.78, 0.05);
    rig.bodyPivot.add(rig.headPivot);
    const cowl = new THREE.Mesh(GEO.cone(0.32, 0.56, 6), shroudMat);
    cowl.position.set(0, 0.16, -0.04);
    cowl.rotation.x = -0.22;
    rig.headPivot.add(cowl);
    const faceVoid = new THREE.Mesh(GEO.box(0.22, 0.26, 0.2), voidMat);
    rig.headPivot.add(faceVoid);

    for (const sx of [-0.065, 0.065]) {
      const eye = new THREE.Mesh(GEO.box(0.05, 0.035, 0.03), eyeMat);
      eye.position.set(sx, 0.02, 0.11);
      rig.headPivot.add(eye);
    }

    // Draped spectral sleeves + glowing claws
    rig.rightArmPivot.position.set(-0.34, 0.55, 0.04);
    rig.leftArmPivot.position.set(0.34, 0.55, 0.04);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
    for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
      const sleeve = new THREE.Mesh(GEO.cone(0.15, 0.62, 5), shroudMat);
      sleeve.position.set(0, -0.26, 0.06);
      sleeve.rotation.x = 0.25;
      arm.add(sleeve);
      const claw = new THREE.Mesh(GEO.cone(0.08, 0.34, 4), clawMat);
      claw.rotation.x = Math.PI * 0.68;
      claw.position.set(0, -0.52, 0.24);
      arm.add(claw);
    }
  }

  // 6. Mire Lurker — hunched green-glowing swamp beast
  private buildMireLurker(rig: EnemyRig): void {
    const hideMat = this.makeBodyMat(0x37523a, rig, 0x040b05, this.textures.marshMud);
    const bellyMat = this.makeBodyMat(0x475a3f, rig);
    const sporeMat = this.makeTelegraphMat(0x84ff4d, 0x3ecc18, rig);
    const clawMat = this.makeTelegraphMat(0x9ea882, 0x264414, rig);

    rig.bodyPivot.position.set(0, 0.72, 0);

    // Hunched bulbous amphibious torso
    const back = new THREE.Mesh(GEO.dodec(0.52), hideMat);
    back.scale.set(1.05, 0.95, 1.25);
    back.position.set(0, 0.32, 0);
    rig.bodyPivot.add(back);

    const belly = new THREE.Mesh(GEO.box(0.54, 0.44, 0.48), bellyMat);
    belly.position.set(0, 0.2, 0.12);
    rig.bodyPivot.add(belly);

    // Glowing toxic spore sacs along hunched back
    const sacCoords: Array<[number, number, number, number]> = [
      [-0.22, 0.68, -0.14, 0.13],
      [0.24, 0.64, -0.18, 0.14],
      [0.0, 0.76, -0.02, 0.15],
      [-0.14, 0.56, -0.38, 0.11],
      [0.18, 0.52, -0.36, 0.1],
    ];
    for (const [x, y, z, r] of sacCoords) {
      const sac = new THREE.Mesh(GEO.dodec(r), sporeMat);
      sac.position.set(x, y, z);
      rig.bodyPivot.add(sac);
    }

    // Wide jawed swamp head with 3 glowing green eyes
    rig.headPivot.position.set(0, 0.44, 0.48);
    rig.bodyPivot.add(rig.headPivot);
    const head = new THREE.Mesh(GEO.box(0.46, 0.28, 0.36), hideMat);
    rig.headPivot.add(head);
    const jaw = new THREE.Mesh(GEO.box(0.42, 0.12, 0.32), bellyMat);
    jaw.position.set(0, -0.16, 0.04);
    rig.headPivot.add(jaw);

    const eyeOffsets: Array<[number, number, number]> = [
      [-0.12, 0.05, 0.19],
      [0.12, 0.05, 0.19],
      [0.0, 0.11, 0.18],
    ];
    for (const [ex, ey, ez] of eyeOffsets) {
      const eye = new THREE.Mesh(GEO.box(0.06, 0.045, 0.04), sporeMat);
      eye.position.set(ex, ey, ez);
      rig.headPivot.add(eye);
    }

    // Overly long muscular claw arms
    rig.rightArmPivot.position.set(-0.48, 0.44, 0.16);
    rig.leftArmPivot.position.set(0.48, 0.44, 0.16);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
    for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
      const limb = new THREE.Mesh(GEO.box(0.18, 0.78, 0.18), hideMat);
      limb.position.set(0, -0.36, 0.06);
      arm.add(limb);
      for (const cx of [-0.06, 0, 0.06]) {
        const claw = new THREE.Mesh(GEO.cone(0.032, 0.24, 4), clawMat);
        claw.rotation.x = Math.PI * 0.78;
        claw.position.set(cx, -0.78, 0.18);
        arm.add(claw);
      }
    }

    // Crouched hind legs
    rig.rightLegPivot.position.set(-0.24, 0.7, -0.06);
    rig.leftLegPivot.position.set(0.24, 0.7, -0.06);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.box(0.2, 0.7, 0.22), hideMat);
      leg.position.set(0, -0.35, 0);
      lp.add(leg);
    }
  }

  // 7. Drowned Knight — towering rusted plate knight with heavy greatsword
  private buildDrownedKnight(rig: EnemyRig): void {
    const plateMat = this.makeBodyMat(0x3c4a4c, rig, 0x000000, this.textures.cursedPlate);
    const rustMat = this.makeBodyMat(0x5e4a40, rig, 0x000000, this.textures.rustedIron);
    const kelpMat = this.makeBodyMat(0x22382b, rig);
    const eyeMat = this.makeTelegraphMat(0x66ffbe, 0x22cc88, rig);
    const swordMat = this.makeTelegraphMat(0x768082, 0x1c2826, rig);

    rig.bodyPivot.position.set(0, 1.0, 0);

    // Massive corroded breastplate + hanging waterlogged kelp cloak
    const chest = new THREE.Mesh(GEO.box(0.68, 0.78, 0.44), plateMat);
    chest.position.set(0, 0.34, 0);
    rig.bodyPivot.add(chest);
    const kelpCape = new THREE.Mesh(GEO.box(0.56, 0.92, 0.12), kelpMat);
    kelpCape.position.set(0, 0.12, -0.26);
    kelpCape.rotation.x = 0.12;
    rig.bodyPivot.add(kelpCape);

    // Greathelm with glowing sea-green slit visor
    rig.headPivot.position.set(0, 0.84, 0.02);
    rig.bodyPivot.add(rig.headPivot);
    const helm = new THREE.Mesh(GEO.cyl(0.2, 0.22, 0.34, 6), plateMat);
    rig.headPivot.add(helm);
    const visor = new THREE.Mesh(GEO.box(0.22, 0.045, 0.06), eyeMat);
    visor.position.set(0, 0.02, 0.19);
    rig.headPivot.add(visor);

    // Huge spiked pauldrons & gauntleted arms
    rig.rightArmPivot.position.set(-0.46, 0.62, 0);
    rig.leftArmPivot.position.set(0.46, 0.62, 0);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);

    for (const [arm, sign] of [
      [rig.rightArmPivot, -1],
      [rig.leftArmPivot, 1],
    ] as const) {
      const pauldron = new THREE.Mesh(GEO.dodec(0.23), rustMat);
      arm.add(pauldron);
      const spike = new THREE.Mesh(GEO.cone(0.05, 0.22, 4), rustMat);
      spike.position.set(sign * 0.16, 0.18, 0);
      spike.rotation.z = -sign * 0.6;
      arm.add(spike);
      const limb = new THREE.Mesh(GEO.box(0.2, 0.68, 0.2), plateMat);
      limb.position.set(0, -0.36, 0);
      arm.add(limb);
    }

    // Heavy rusted greatsword
    const gs = new THREE.Group();
    gs.position.set(0, -0.66, 0.1);
    gs.rotation.x = Math.PI * 0.46;
    const hilt = new THREE.Mesh(GEO.cyl(0.04, 0.04, 0.42, 5), rustMat);
    gs.add(hilt);
    const cross = new THREE.Mesh(GEO.box(0.48, 0.07, 0.09), rustMat);
    cross.position.set(0, 0.22, 0);
    gs.add(cross);
    const blade = new THREE.Mesh(GEO.box(0.16, 1.55, 0.04), swordMat);
    blade.position.set(0, 1.02, 0);
    gs.add(blade);
    rig.rightArmPivot.add(gs);

    // Armored pillar legs
    rig.rightLegPivot.position.set(-0.2, 0.98, 0);
    rig.leftLegPivot.position.set(0.2, 0.98, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.box(0.24, 0.96, 0.24), plateMat);
      leg.position.set(0, -0.48, 0);
      lp.add(leg);
    }
  }

  // 8. Thorn Golem — colossal mossy root-and-stone giant
  private buildThornGolem(rig: EnemyRig): void {
    const stoneMat = this.makeBodyMat(0x5a6266, rig, 0x050508, this.textures.mossStone);
    const mossMat = this.makeBodyMat(0x324f35, rig, 0x000000, this.textures.mossStone);
    const rootMat = this.makeBodyMat(0x3c2845, rig, 0x000000, this.textures.deadBark);
    const coreMat = this.makeTelegraphMat(0xd488ff, 0x9938ff, rig);

    rig.bodyPivot.position.set(0, 0.96, 0);
    rig.unblockableHalo.position.set(0, 2.35, 0.2);

    // Hulking fractured stone monolith torso
    const torso = new THREE.Mesh(GEO.dodec(0.68), stoneMat);
    torso.scale.set(1.15, 1.15, 0.9);
    torso.position.set(0, 0.45, 0);
    rig.bodyPivot.add(torso);

    const mossCap = new THREE.Mesh(GEO.box(0.84, 0.26, 0.62), mossMat);
    mossCap.position.set(0, 0.95, -0.05);
    rig.bodyPivot.add(mossCap);

    // Glowing violet runic heart core recessed in chest
    const core = new THREE.Mesh(GEO.octa(0.22), coreMat);
    core.position.set(0, 0.48, 0.48);
    rig.bodyPivot.add(core);
    rig.coreMesh = core;

    // Small craggy stone head with twin glowing violet eyes & briar horns
    rig.headPivot.position.set(0, 1.06, 0.14);
    rig.bodyPivot.add(rig.headPivot);
    const head = new THREE.Mesh(GEO.dodec(0.26), stoneMat);
    rig.headPivot.add(head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(GEO.box(0.06, 0.04, 0.04), coreMat);
      eye.position.set(sx * 0.09, 0.02, 0.22);
      rig.headPivot.add(eye);

      const branch = new THREE.Mesh(GEO.cone(0.07, 0.52, 4), rootMat);
      branch.position.set(sx * 0.56, -0.06, -0.14);
      branch.rotation.z = -sx * 0.55;
      rig.headPivot.add(branch);
    }

    // Colossal boulder fists bound in thorny roots
    rig.rightArmPivot.position.set(-0.74, 0.7, 0.04);
    rig.leftArmPivot.position.set(0.74, 0.7, 0.04);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
    for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
      const upper = new THREE.Mesh(GEO.cyl(0.18, 0.2, 0.55, 5), rootMat);
      upper.position.set(0, -0.26, 0);
      arm.add(upper);
      const fist = new THREE.Mesh(GEO.dodec(0.32), stoneMat);
      fist.position.set(0, -0.74, 0.06);
      arm.add(fist);
      const glow = new THREE.Mesh(GEO.octa(0.11), coreMat);
      glow.position.set(0, -0.76, 0.3);
      arm.add(glow);
    }

    // Heavy stone pillar legs
    rig.rightLegPivot.position.set(-0.34, 0.94, 0);
    rig.leftLegPivot.position.set(0.34, 0.94, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.box(0.34, 0.94, 0.36), stoneMat);
      leg.position.set(0, -0.47, 0);
      lp.add(leg);
    }
  }

  // --------------------------------------------------------------------------
  // 5 Boss Model Builders
  // --------------------------------------------------------------------------

  // Boss 1: Vaelor, the Gallows Butcher
  private buildBossGallowsButcher(rig: EnemyRig, config: ArchetypeConfig): void {
    const hoodMat = this.makeBodyMat(0x1d191d, rig, 0x000000, this.textures.bannerCloth);
    const apronMat = this.makeBodyMat(0x552224, rig, 0x0a0202, this.textures.crimsonCloth);
    const fleshMat = this.makeBodyMat(0x61564f, rig);
    const ironMat = this.makeBodyMat(0x504c50, rig, 0x000000, this.textures.rustedIron);
    const eyeMat = this.makeTelegraphMat(0xff6633, 0xff2808, rig);
    const bladeMat = this.makeTelegraphMat(0x9a8c88, 0x42140c, rig);

    rig.bodyPivot.position.set(0, 1.0, 0);
    rig.unblockableHalo.position.set(0, 2.3, 0.15);

    // Broad executioner torso + blood-stained butcher apron + iron chain harness
    const chest = new THREE.Mesh(GEO.box(0.76, 0.84, 0.46), fleshMat);
    chest.position.set(0, 0.36, 0);
    rig.bodyPivot.add(chest);
    const apron = new THREE.Mesh(GEO.box(0.58, 1.15, 0.49), apronMat);
    apron.position.set(0, 0.04, 0.02);
    rig.bodyPivot.add(apron);

    // Iron gallows cage collar
    const collar = new THREE.Mesh(GEO.torus(0.34, 0.055, 5, 8), ironMat);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(0, 0.8, 0);
    rig.bodyPivot.add(collar);

    // Pointed executioner's cowl + furious crimson eyes
    rig.headPivot.position.set(0, 0.9, 0.04);
    rig.bodyPivot.add(rig.headPivot);
    const head = new THREE.Mesh(GEO.box(0.3, 0.34, 0.3), hoodMat);
    rig.headPivot.add(head);
    const peak = new THREE.Mesh(GEO.cone(0.24, 0.52, 5), hoodMat);
    peak.position.set(0, 0.32, -0.06);
    peak.rotation.x = -0.28;
    rig.headPivot.add(peak);

    for (const sx of [-0.08, 0.08]) {
      const eye = new THREE.Mesh(GEO.box(0.065, 0.036, 0.04), eyeMat);
      eye.position.set(sx, 0.02, 0.155);
      rig.headPivot.add(eye);
    }

    // Massive arms + Gallows Greataxe
    rig.rightArmPivot.position.set(-0.5, 0.66, 0);
    rig.leftArmPivot.position.set(0.5, 0.66, 0);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);

    const rArm = new THREE.Mesh(GEO.box(0.24, 0.74, 0.24), fleshMat);
    rArm.position.set(0, -0.34, 0);
    rig.rightArmPivot.add(rArm);

    const wepPivot = new THREE.Group();
    wepPivot.position.set(0, -0.68, 0.14);
    wepPivot.rotation.x = Math.PI * 0.45;
    rig.rightArmPivot.add(wepPivot);
    rig.weaponPivot = wepPivot;

    if (!this.tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.3)) {
      const haft = new THREE.Mesh(GEO.cyl(0.045, 0.055, 2.05, 5), ironMat);
      haft.position.set(0, 0.7, 0);
      wepPivot.add(haft);
      const axe = new THREE.Mesh(GEO.box(0.08, 0.62, 0.64), bladeMat);
      axe.position.set(0, 1.48, 0.22);
      wepPivot.add(axe);
    }

    // Left arm with heavy iron meat-hook
    const lArm = new THREE.Mesh(GEO.box(0.24, 0.72, 0.24), fleshMat);
    lArm.position.set(0, -0.34, 0);
    rig.leftArmPivot.add(lArm);
    const hook = new THREE.Mesh(GEO.torus(0.16, 0.035, 4, 8), bladeMat);
    hook.position.set(0, -0.78, 0.12);
    rig.leftArmPivot.add(hook);

    // Legs
    rig.rightLegPivot.position.set(-0.22, 0.98, 0);
    rig.leftLegPivot.position.set(0.22, 0.98, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.box(0.26, 0.98, 0.26), hoodMat);
      leg.position.set(0, -0.49, 0);
      lp.add(leg);
    }

    const light = new THREE.PointLight(0xff4422, 2.4, 15, 1.6);
    light.position.set(0, 1.7, 0.3);
    rig.root.add(light);
    rig.bossLight = light;
    rig.baseLightIntensity = 2.4;
  }

  // Boss 2: Mire-Lord Gorgath
  private buildBossMireLord(rig: EnemyRig, config: ArchetypeConfig): void {
    const scaleMat = this.makeBodyMat(0x334938, rig, 0x040a05, this.textures.marshMud);
    const cloakMat = this.makeBodyMat(0x1e3024, rig, 0x000000, this.textures.bannerCloth);
    const boneMat = this.makeBodyMat(0xcac2a8, rig, 0x000000, this.textures.bone);
    const venomMat = this.makeTelegraphMat(0x70ff44, 0x33dd18, rig);

    rig.bodyPivot.position.set(0, 1.02, 0);
    rig.unblockableHalo.position.set(0, 2.45, 0.2);

    // Towering fen-king trunk + glowing toxic rib-core
    const chest = new THREE.Mesh(GEO.box(0.76, 0.88, 0.48), scaleMat);
    chest.position.set(0, 0.38, 0);
    rig.bodyPivot.add(chest);
    const cloak = new THREE.Mesh(GEO.box(0.68, 1.25, 0.14), cloakMat);
    cloak.position.set(0, 0.15, -0.3);
    cloak.rotation.x = 0.14;
    rig.bodyPivot.add(cloak);

    const core = new THREE.Mesh(GEO.octa(0.2), venomMat);
    core.position.set(0, 0.42, 0.28);
    rig.bodyPivot.add(core);
    rig.coreMesh = core;

    // Antlered skull-stag crown + blazing toxic eyes
    rig.headPivot.position.set(0, 0.94, 0.06);
    rig.bodyPivot.add(rig.headPivot);
    const skull = new THREE.Mesh(GEO.box(0.32, 0.36, 0.34), boneMat);
    rig.headPivot.add(skull);

    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(GEO.box(0.065, 0.04, 0.04), venomMat);
      eye.position.set(sx * 0.09, 0.04, 0.18);
      rig.headPivot.add(eye);

      // Sweeping jagged swamp antlers
      const antler1 = new THREE.Mesh(GEO.cyl(0.035, 0.055, 0.65, 5), boneMat);
      antler1.position.set(sx * 0.26, 0.38, -0.02);
      antler1.rotation.z = -sx * 0.62;
      rig.headPivot.add(antler1);

      const antler2 = new THREE.Mesh(GEO.cyl(0.025, 0.04, 0.46, 4), boneMat);
      antler2.position.set(sx * 0.52, 0.66, 0.02);
      antler2.rotation.z = -sx * 0.22;
      rig.headPivot.add(antler2);
    }

    // Arms + Mire-Lord Glaive
    rig.rightArmPivot.position.set(-0.5, 0.68, 0);
    rig.leftArmPivot.position.set(0.5, 0.68, 0);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
    for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
      const pauldron = new THREE.Mesh(GEO.dodec(0.24), scaleMat);
      arm.add(pauldron);
      const limb = new THREE.Mesh(GEO.box(0.22, 0.76, 0.22), scaleMat);
      limb.position.set(0, -0.36, 0);
      arm.add(limb);
    }

    const wepPivot = new THREE.Group();
    wepPivot.position.set(0, -0.7, 0.14);
    wepPivot.rotation.x = Math.PI * 0.45;
    rig.rightArmPivot.add(wepPivot);
    rig.weaponPivot = wepPivot;

    if (!this.tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.35)) {
      const pole = new THREE.Mesh(GEO.cyl(0.04, 0.048, 2.65, 5), cloakMat);
      pole.position.set(0, 0.9, 0);
      wepPivot.add(pole);
      const glaive = new THREE.Mesh(GEO.box(0.06, 0.85, 0.34), venomMat);
      glaive.position.set(0, 2.1, 0.1);
      wepPivot.add(glaive);
    }

    // Legs
    rig.rightLegPivot.position.set(-0.22, 1.0, 0);
    rig.leftLegPivot.position.set(0.22, 1.0, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.box(0.25, 1.0, 0.26), scaleMat);
      leg.position.set(0, -0.5, 0);
      lp.add(leg);
    }

    const light = new THREE.PointLight(0x44ff44, 2.6, 16, 1.6);
    light.position.set(0, 1.8, 0.3);
    rig.root.add(light);
    rig.bossLight = light;
    rig.baseLightIntensity = 2.6;
  }

  // Boss 3: Ser Aldric, the Barrow King
  private buildBossBarrowKing(rig: EnemyRig, config: ArchetypeConfig): void {
    const plateMat = this.makeBodyMat(0x4c5870, rig, 0x050812, this.textures.cursedPlate);
    const goldMat = this.makeBodyMat(0xa18d58, rig, 0x000000, this.textures.rustedIron);
    const capeMat = this.makeBodyMat(0x242e52, rig, 0x000000, this.textures.bannerCloth);
    const boneMat = this.makeBodyMat(0xd6cebc, rig, 0x000000, this.textures.bone);
    const frostMat = this.makeTelegraphMat(0x99e6ff, 0x3eb8ff, rig);

    rig.bodyPivot.position.set(0, 1.04, 0);
    rig.unblockableHalo.position.set(0, 2.4, 0.15);

    // Regal fluted royal plate + golden chest trim + billowing midnight cape
    const cuirass = new THREE.Mesh(GEO.box(0.66, 0.84, 0.42), plateMat);
    cuirass.position.set(0, 0.38, 0);
    rig.bodyPivot.add(cuirass);
    const sash = new THREE.Mesh(GEO.box(0.68, 0.16, 0.45), goldMat);
    sash.position.set(0, 0.12, 0);
    rig.bodyPivot.add(sash);
    const cape = new THREE.Mesh(GEO.box(0.68, 1.38, 0.1), capeMat);
    cape.position.set(0, 0.12, -0.27);
    cape.rotation.x = 0.14;
    rig.bodyPivot.add(cape);

    // Royal skeletal head + 5-spired ancient crown + spectral blue eyes
    rig.headPivot.position.set(0, 0.92, 0.02);
    rig.bodyPivot.add(rig.headPivot);
    const skull = new THREE.Mesh(GEO.box(0.26, 0.32, 0.26), boneMat);
    rig.headPivot.add(skull);

    const crownBand = new THREE.Mesh(GEO.cyl(0.18, 0.17, 0.1, 6), goldMat);
    crownBand.position.set(0, 0.17, 0);
    rig.headPivot.add(crownBand);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spire = new THREE.Mesh(GEO.cone(0.035, 0.24, 4), goldMat);
      spire.position.set(Math.sin(a) * 0.15, 0.32, Math.cos(a) * 0.15);
      rig.headPivot.add(spire);
    }
    for (const sx of [-0.07, 0.07]) {
      const eye = new THREE.Mesh(GEO.box(0.055, 0.035, 0.04), frostMat);
      eye.position.set(sx, 0.02, 0.14);
      rig.headPivot.add(eye);
    }

    // Arms + Barrow King Broadsword
    rig.rightArmPivot.position.set(-0.44, 0.68, 0);
    rig.leftArmPivot.position.set(0.44, 0.68, 0);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
    for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
      const pauldron = new THREE.Mesh(GEO.dodec(0.2), goldMat);
      arm.add(pauldron);
      const limb = new THREE.Mesh(GEO.box(0.18, 0.72, 0.18), plateMat);
      limb.position.set(0, -0.36, 0);
      arm.add(limb);
    }

    const wepPivot = new THREE.Group();
    wepPivot.position.set(0, -0.68, 0.12);
    wepPivot.rotation.x = Math.PI * 0.48;
    rig.rightArmPivot.add(wepPivot);
    rig.weaponPivot = wepPivot;

    if (!this.tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.32)) {
      const hilt = new THREE.Mesh(GEO.cyl(0.038, 0.038, 0.42, 5), goldMat);
      wepPivot.add(hilt);
      const guard = new THREE.Mesh(GEO.box(0.46, 0.06, 0.08), goldMat);
      guard.position.set(0, 0.22, 0);
      wepPivot.add(guard);
      const blade = new THREE.Mesh(GEO.box(0.14, 1.65, 0.04), frostMat);
      blade.position.set(0, 1.08, 0);
      wepPivot.add(blade);
    }

    // Legs
    rig.rightLegPivot.position.set(-0.18, 1.02, 0);
    rig.leftLegPivot.position.set(0.18, 1.02, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.box(0.22, 1.02, 0.22), plateMat);
      leg.position.set(0, -0.51, 0);
      lp.add(leg);
    }

    const light = new THREE.PointLight(0x66ccff, 2.8, 17, 1.6);
    light.position.set(0, 1.9, 0.35);
    rig.root.add(light);
    rig.bossLight = light;
    rig.baseLightIntensity = 2.8;
  }

  // Boss 4: Briar-Heart Ancient
  private buildBossBriarAncient(rig: EnemyRig, config: ArchetypeConfig): void {
    const barkMat = this.makeBodyMat(0x3c2c3c, rig, 0x06030a, this.textures.deadBark);
    const mossMat = this.makeBodyMat(0x324b3a, rig, 0x000000, this.textures.mossStone);
    const heartMat = this.makeTelegraphMat(0xea88ff, 0xc03eff, rig);

    rig.bodyPivot.position.set(0, 1.02, 0);
    rig.unblockableHalo.position.set(0, 2.65, 0.2);

    // Split gnarled trunk enclosing a luminous rotating Briar Heart crystal
    const leftTrunk = new THREE.Mesh(GEO.cyl(0.26, 0.34, 1.15, 6), barkMat);
    leftTrunk.position.set(-0.28, 0.45, 0);
    leftTrunk.rotation.z = 0.14;
    rig.bodyPivot.add(leftTrunk);

    const rightTrunk = new THREE.Mesh(GEO.cyl(0.26, 0.34, 1.15, 6), barkMat);
    rightTrunk.position.set(0.28, 0.45, 0);
    rightTrunk.rotation.z = -0.14;
    rig.bodyPivot.add(rightTrunk);

    const shoulders = new THREE.Mesh(GEO.box(1.1, 0.36, 0.56), barkMat);
    shoulders.position.set(0, 0.96, 0);
    rig.bodyPivot.add(shoulders);

    const heart = new THREE.Mesh(GEO.octa(0.28), heartMat);
    heart.position.set(0, 0.5, 0.18);
    rig.bodyPivot.add(heart);
    rig.coreMesh = heart;

    // Towering bough-antler crown with glowing violet fungal caps
    rig.headPivot.position.set(0, 1.16, 0.08);
    rig.bodyPivot.add(rig.headPivot);
    const mask = new THREE.Mesh(GEO.dodec(0.28), barkMat);
    rig.headPivot.add(mask);

    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(GEO.box(0.065, 0.045, 0.04), heartMat);
      eye.position.set(sx * 0.09, 0.04, 0.24);
      rig.headPivot.add(eye);

      const bough = new THREE.Mesh(GEO.cyl(0.04, 0.09, 0.85, 5), barkMat);
      bough.position.set(sx * 0.36, 0.42, -0.05);
      bough.rotation.z = -sx * 0.52;
      rig.headPivot.add(bough);

      const cap = new THREE.Mesh(GEO.cone(0.16, 0.12, 6), heartMat);
      cap.position.set(sx * 0.58, 0.78, -0.05);
      rig.headPivot.add(cap);
    }

    // Arms + colossal Briar-Root Greatclub
    rig.rightArmPivot.position.set(-0.68, 0.84, 0);
    rig.leftArmPivot.position.set(0.68, 0.84, 0);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
    for (const arm of [rig.rightArmPivot, rig.leftArmPivot]) {
      const shoulderMoss = new THREE.Mesh(GEO.dodec(0.26), mossMat);
      arm.add(shoulderMoss);
      const limb = new THREE.Mesh(GEO.cyl(0.15, 0.19, 0.86, 5), barkMat);
      limb.position.set(0, -0.44, 0);
      arm.add(limb);
    }

    const wepPivot = new THREE.Group();
    wepPivot.position.set(0, -0.82, 0.14);
    wepPivot.rotation.x = Math.PI * 0.45;
    rig.rightArmPivot.add(wepPivot);
    rig.weaponPivot = wepPivot;

    if (!this.tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.35)) {
      const club = new THREE.Mesh(GEO.cyl(0.22, 0.08, 2.05, 6), barkMat);
      club.position.set(0, 0.85, 0);
      wepPivot.add(club);
      const knot = new THREE.Mesh(GEO.dodec(0.28), heartMat);
      knot.position.set(0, 1.72, 0);
      wepPivot.add(knot);
    }

    // Root-pillar legs
    rig.rightLegPivot.position.set(-0.3, 1.0, 0);
    rig.leftLegPivot.position.set(0.3, 1.0, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.cyl(0.18, 0.26, 1.0, 6), barkMat);
      leg.position.set(0, -0.5, 0);
      lp.add(leg);
    }

    const light = new THREE.PointLight(0xc055ff, 2.9, 18, 1.6);
    light.position.set(0, 2.0, 0.35);
    rig.root.add(light);
    rig.bossLight = light;
    rig.baseLightIntensity = 2.9;
  }

  // Boss 5: The Ashen Sovereign (Multi-Phase + Elder Seal Ward Ring!)
  private buildBossAshenSovereign(rig: EnemyRig, config: ArchetypeConfig): void {
    const obsidianMat = this.makeBodyMat(0x2b242b, rig, 0x0a0405, this.textures.obsidianRune);
    const ashCapeMat = this.makeBodyMat(0x441a1e, rig, 0x090202, this.textures.crimsonCloth);
    const emberMat = this.makeTelegraphMat(0xff9944, 0xff4c12, rig);
    const wardLambert = this.makeBodyMat(0xff3822, rig, 0xbb1808);

    rig.bodyPivot.position.set(0, 1.08, 0);
    rig.unblockableHalo.position.set(0, 2.6, 0.2);

    // Towering obsidian plate torso veined with glowing ember cracks
    const chest = new THREE.Mesh(GEO.box(0.76, 0.9, 0.48), obsidianMat);
    chest.position.set(0, 0.42, 0);
    rig.bodyPivot.add(chest);

    const fissure = new THREE.Mesh(GEO.box(0.14, 0.68, 0.5), emberMat);
    fissure.position.set(0, 0.44, 0);
    rig.bodyPivot.add(fissure);
    const crossFissure = new THREE.Mesh(GEO.box(0.56, 0.1, 0.5), emberMat);
    crossFissure.position.set(0, 0.54, 0);
    rig.bodyPivot.add(crossFissure);

    // Scorched imperial ash cape
    const cape = new THREE.Mesh(GEO.box(0.78, 1.5, 0.12), ashCapeMat);
    cape.position.set(0, 0.14, -0.3);
    cape.rotation.x = 0.15;
    rig.bodyPivot.add(cape);

    // Faceless obsidian sovereign helm + towering molten crown + furnace eyes
    rig.headPivot.position.set(0, 1.0, 0.02);
    rig.bodyPivot.add(rig.headPivot);
    const scultaCrownHelm = getPreloadedModel('boss_sovereign_helm', 0.8);
    if (scultaCrownHelm) {
      // Sculta helm ember_eyes face +Z, matching enemy rig forward (+Z)
      scultaCrownHelm.position.set(0, -0.16, 0);
      rig.headPivot.add(scultaCrownHelm);
    } else {
      const helm = new THREE.Mesh(GEO.cyl(0.2, 0.22, 0.36, 6), obsidianMat);
      rig.headPivot.add(helm);

      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = new THREE.Mesh(GEO.cone(0.045, 0.36, 4), obsidianMat);
        spike.position.set(Math.sin(a) * 0.17, 0.32, Math.cos(a) * 0.17);
        rig.headPivot.add(spike);
      }
      const crownEmber = new THREE.Mesh(GEO.torus(0.19, 0.032, 5, 10), emberMat);
      crownEmber.rotation.x = Math.PI * 0.5;
      crownEmber.position.set(0, 0.18, 0);
      rig.headPivot.add(crownEmber);

      for (const sx of [-0.075, 0.075]) {
        const eye = new THREE.Mesh(GEO.box(0.065, 0.038, 0.04), emberMat);
        eye.position.set(sx, 0.03, 0.2);
        rig.headPivot.add(eye);
      }
    }

    // Spiked imperial pauldrons + Ashen Sovereign Greatsword
    rig.rightArmPivot.position.set(-0.52, 0.74, 0);
    rig.leftArmPivot.position.set(0.52, 0.74, 0);
    rig.bodyPivot.add(rig.rightArmPivot, rig.leftArmPivot);
    for (const [arm, sign] of [
      [rig.rightArmPivot, -1],
      [rig.leftArmPivot, 1],
    ] as const) {
      const pauldron = new THREE.Mesh(GEO.dodec(0.26), obsidianMat);
      arm.add(pauldron);
      const ridge = new THREE.Mesh(GEO.cone(0.06, 0.34, 4), emberMat);
      ridge.position.set(sign * 0.16, 0.24, 0);
      ridge.rotation.z = -sign * 0.5;
      arm.add(ridge);
      const limb = new THREE.Mesh(GEO.box(0.22, 0.78, 0.22), obsidianMat);
      limb.position.set(0, -0.38, 0);
      arm.add(limb);
    }

    const wepPivot = new THREE.Group();
    wepPivot.position.set(0, -0.74, 0.14);
    wepPivot.rotation.x = Math.PI * 0.46;
    rig.rightArmPivot.add(wepPivot);
    rig.weaponPivot = wepPivot;

    if (!this.tryAttachWeaponMesh(config.weaponMeshId, wepPivot, rig, 1.4)) {
      const hilt = new THREE.Mesh(GEO.cyl(0.045, 0.045, 0.48, 5), obsidianMat);
      wepPivot.add(hilt);
      const guard = new THREE.Mesh(GEO.box(0.62, 0.09, 0.1), obsidianMat);
      guard.position.set(0, 0.25, 0);
      wepPivot.add(guard);
      const blade = new THREE.Mesh(GEO.box(0.18, 1.9, 0.05), obsidianMat);
      blade.position.set(0, 1.24, 0);
      wepPivot.add(blade);
      const runeCore = new THREE.Mesh(GEO.box(0.06, 1.72, 0.065), emberMat);
      runeCore.position.set(0, 1.22, 0);
      wepPivot.add(runeCore);
    }

    // Armored sovereign legs
    rig.rightLegPivot.position.set(-0.22, 1.06, 0);
    rig.leftLegPivot.position.set(0.22, 1.06, 0);
    rig.root.add(rig.rightLegPivot, rig.leftLegPivot);
    for (const lp of [rig.rightLegPivot, rig.leftLegPivot]) {
      const leg = new THREE.Mesh(GEO.box(0.25, 1.06, 0.26), obsidianMat);
      leg.position.set(0, -0.53, 0);
      lp.add(leg);
    }

    // Elder Seal Ward Visual: 3 orbiting crimson ward shards representing unbroken seals
    const wardRingGroup = new THREE.Group();
    wardRingGroup.position.set(0, 1.35, 0);
    const wardShards: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const shard = new THREE.Mesh(GEO.octa(0.16), wardLambert);
      shard.position.set(Math.cos(a) * 0.95, 0, Math.sin(a) * 0.95);
      wardRingGroup.add(shard);
      wardShards.push(shard);
    }
    rig.root.add(wardRingGroup);
    rig.wardRingGroup = wardRingGroup;
    rig.wardShards = wardShards;

    // Phase 2 Blazing Ember Aura (hidden until < 50% HP!)
    const phase2AuraGroup = new THREE.Group();
    phase2AuraGroup.position.set(0, 1.45, 0);
    phase2AuraGroup.visible = false;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const cinder = new THREE.Mesh(GEO.octa(0.13), emberMat);
      cinder.position.set(
        Math.cos(a) * 1.08,
        (i % 2 === 0 ? 0.28 : -0.22),
        Math.sin(a) * 1.08,
      );
      phase2AuraGroup.add(cinder);
    }
    rig.root.add(phase2AuraGroup);
    rig.phase2AuraGroup = phase2AuraGroup;

    const light = new THREE.PointLight(0xff5522, 3.2, 20, 1.5);
    light.position.set(0, 2.0, 0.4);
    rig.root.add(light);
    rig.bossLight = light;
    rig.baseLightIntensity = 3.2;
  }
}
