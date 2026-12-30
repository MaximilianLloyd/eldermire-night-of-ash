import type * as THREE from 'three';

/**
 * Physical debris material categories matching Eldermire's Gothic dark-fantasy props,
 * armor, bone piles, funerary urns, soul embers, and obsidian Elder Seals.
 */
export type DebrisMaterialKind =
  | 'wood'
  | 'iron'
  | 'stone'
  | 'bone'
  | 'ceramic'
  | 'ember'
  | 'obsidian';

/**
 * Tactile interactive prop archetypes placed around Eldermire's sanctuaries and roads.
 */
export type InteractivePropKind =
  | 'skull'
  | 'cobblestone'
  | 'keg'
  | 'helmet'
  | 'bucket';

/**
 * Options for spawning a burst of dynamic Rapier debris rigid bodies.
 */
export interface DebrisBurstOptions {
  /** World-space origin of the debris burst. */
  position: THREE.Vector3;
  /** Physical & visual material archetype. */
  kind: DebrisMaterialKind;
  /** Number of rigid-body fragments to spawn. */
  count: number;
  /** Optional directional impulse bias (e.g., weapon swing or blast vector). */
  impulseDir?: THREE.Vector3;
  /** Base launch speed in world units per second. */
  speed?: number;
  /** Radial spawn offset jitter in world units. */
  spread?: number;
  /** Additional vertical velocity loft bias. */
  upwardBias?: number;
  /** Uniform visual & collider scale multiplier. */
  scaleMultiplier?: number;
  /** Optional hex tint override (used for enemy soul-ember/armor shatter). */
  tintHex?: number;
}

/**
 * Solved movement result returned by `RapierPhysicsWorld.movePlayer`.
 */
export interface PhysicsCharacterMoveResult {
  /** Collision-resolved translation delta along X. */
  dx: number;
  /** Collision-resolved translation delta along Y. */
  dy: number;
  /** Collision-resolved translation delta along Z. */
  dz: number;
  /** True if the kinematic character controller detected walkable ground below. */
  grounded: boolean;
  /** Number of obstacle collisions resolved during this step. */
  collisionCount: number;
  /** True if the character pushed against at least one dynamic rigid body. */
  hitDynamic: boolean;
}

/**
 * Telemetry snapshot for HUD/debug overlays and automated verification.
 */
export interface PhysicsDebugStats {
  initialized: boolean;
  rapierVersion: string;
  worldSize: number;
  heightfieldCells: number;
  rigidBodyCount: number;
  activeRigidBodyCount: number;
  colliderCount: number;
  staticColliderCount: number;
  dynamicBodyCount: number;
  sleepingDynamicCount: number;
  hasPlayerController: boolean;
  lastSubsteps: number;
  totalSteps: number;
  fixedDt: number;
}

/**
 * Descriptor record for a registered static world collider (tree trunk, pillar, wall, arch).
 */
export interface StaticColliderEntry {
  kind: 'cylinder' | 'box';
  x: number;
  y: number;
  z: number;
  /** Cylinder half-height or box half-extent Y. */
  hy: number;
  /** Cylinder radius or box half-extent X. */
  hxOrRadius: number;
  /** Box half-extent Z (present when kind === 'box'). */
  hz?: number;
  /** Yaw rotation in radians around +Y (present when kind === 'box'). */
  yawRad?: number;
  /** Rapier collider handle. */
  handle: number;
  /** Optional debug tag or source identifier. */
  tag?: string;
}

/**
 * Rapier 16-bit membership / 16-bit filter collision group masks.
 *
 * Debris collides with terrain, static architecture, props, and other debris,
 * while deliberately excluding the player capsule so tiny splinters never snag footwork.
 */
export const PHYSICS_BIT_STATIC = 0x0001;
export const PHYSICS_BIT_PLAYER = 0x0002;
export const PHYSICS_BIT_PROP = 0x0004;
export const PHYSICS_BIT_DEBRIS = 0x0008;

export function packCollisionGroups(membership: number, filter: number): number {
  return (((membership & 0xffff) << 16) | (filter & 0xffff)) >>> 0;
}

export const COLLISION_GROUP_STATIC = packCollisionGroups(
  PHYSICS_BIT_STATIC,
  0xffff,
);

export const COLLISION_GROUP_PLAYER = packCollisionGroups(
  PHYSICS_BIT_PLAYER,
  PHYSICS_BIT_STATIC | PHYSICS_BIT_PROP,
);

export const COLLISION_GROUP_PROP = packCollisionGroups(
  PHYSICS_BIT_PROP,
  PHYSICS_BIT_STATIC | PHYSICS_BIT_PLAYER | PHYSICS_BIT_PROP | PHYSICS_BIT_DEBRIS,
);

export const COLLISION_GROUP_DEBRIS = packCollisionGroups(
  PHYSICS_BIT_DEBRIS,
  PHYSICS_BIT_STATIC | PHYSICS_BIT_PROP | PHYSICS_BIT_DEBRIS,
);
