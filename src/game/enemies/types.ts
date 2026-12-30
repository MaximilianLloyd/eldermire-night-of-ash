import type * as THREE from 'three';
import type {
  BiomeId,
  EnemyArchetypeId,
  RelicDef,
  WeaponDef,
  WeaponElement,
} from '../types';
import type { SeededRNG } from '../rng';
import type { TerrainSystem } from '../terrain';
import type { TextureLibrary } from '../textures';
import type { AttackSwingInfo } from '../player';

// ============================================================================
// Public Exported Interfaces & Type Aliases
// ============================================================================

export type DamageElement = WeaponElement;

export type ExtendedAttackSwing = AttackSwingInfo & {
  critMult?: number;
};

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
  onEnemyGrowl?: (
    isBoss: boolean,
    archetype?: EnemyArchetypeId,
    pos?: THREE.Vector3,
  ) => void;
  onBossEngage?: (bossName: string, pos?: THREE.Vector3) => void;
  onBossPhase2?: (bossName: string, pos?: THREE.Vector3) => void;
  onEnemyTelegraph?: (
    pos: THREE.Vector3,
    unblockable: boolean,
    isBoss: boolean,
  ) => void;
  onEnemySwing?: (pos: THREE.Vector3, isBoss: boolean, heavy: boolean) => void;
  onEnemyFootstep?: (pos: THREE.Vector3, isBoss: boolean) => void;
  onEnemyDeath: (ev: EnemyDeathEvent) => void;
}

export interface PlayerAttackHitResult {
  enemyId: string;
  enemyName: string;
  hitPos: THREE.Vector3;
  damage: number;
  isCrit: boolean;
  isRiposte?: boolean;
  killed: boolean;
  staggered: boolean;
  isBoss: boolean;
  isUndead: boolean;
}

export type EnemyHitResult = PlayerAttackHitResult;

// ============================================================================
// Internal AI, Move, Rig & Runtime Instance Types
// ============================================================================

export type EnemyAIState =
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

export type MoveAnimStyle =
  | 'chop'
  | 'sweep'
  | 'thrust'
  | 'lunge'
  | 'cast'
  | 'slam'
  | 'bite';

export interface EnemyMoveDef {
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

export interface ArchetypeConfig {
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

export interface EnemyRig {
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

export interface EnemyInstance {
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
  isAmbush?: boolean;

  state: EnemyAIState;
  stateTimer: number;
  stateDuration: number;
  attackCooldown: number;
  growlCooldown: number;
  footstepTimer: number;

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

export interface PendingTelegraph {
  pos: THREE.Vector3;
  unblockable: boolean;
  isBoss: boolean;
}

export interface EnemyRuntimeContext {
  readonly scene: THREE.Scene;
  readonly terrain: TerrainSystem;
  readonly textures: TextureLibrary;
  enemies: EnemyInstance[];
  enemyById: Map<string, EnemyInstance>;
  defeatedBossIds: Set<string>;
  brokenSealsCount: number;
  pendingDeaths: EnemyDeathEvent[];
  pendingShockwaves: EnemyShockwaveSpawn[];
  pendingTelegraphs: PendingTelegraph[];
  pendingBossRoar: boolean;
  combatRng: SeededRNG;
  spawnSeedCounter: number;
  readonly tmpVecA: THREE.Vector3;
  readonly tmpVecB: THREE.Vector3;
}

// ============================================================================
// Shared Constants & Angle Helpers
// ============================================================================

export const ACTIVE_AI_DIST_SQ = 75 * 75;
export const VISIBLE_CULL_DIST_SQ = 95 * 95;
export const SEPARATION_DIST_SQ = 3.2 * 3.2;

/** Keep non-boss enemies cleanly outside Lantern Clearing plaza & walls (r=16.5) while letting the intro enemy at (4,72) fight freely. */
export const SANCTUARY_KEEP_OUT_RADIUS = 26;

export const CONSUMABLE_DROPS_BY_TIER: Record<number, string[]> = {
  1: ['crimson_draught', 'moondew_tonic'],
  2: ['crimson_draught', 'moondew_tonic', 'ember_resin'],
  3: [
    'crimson_draught',
    'ember_resin',
    'soul_frost_oil',
    'cracked_soul_vessel',
  ],
  4: [
    'crimson_draught',
    'ember_resin',
    'soul_frost_oil',
    'cracked_soul_vessel',
    'homeward_ash',
  ],
  5: [
    'crimson_draught',
    'cracked_soul_vessel',
    'ember_resin',
    'soul_frost_oil',
  ],
};

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function turnToward(
  current: number,
  target: number,
  maxDelta: number,
): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return current + Math.sign(diff) * maxDelta;
}
