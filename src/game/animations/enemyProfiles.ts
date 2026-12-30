import type * as THREE from 'three';
import type { EnemyArchetypeId } from '../types';

// ============================================================================
// Public Interfaces
// ============================================================================

export interface EnemyJuiceInput {
  archetype: EnemyArchetypeId;
  isBoss: boolean;
  isQuadruped: boolean;
  isFloating: boolean;
  state:
    | 'idle'
    | 'patrol'
    | 'chase'
    | 'windup'
    | 'attack'
    | 'recover'
    | 'stagger'
    | 'dying'
    | 'dead';
  stateProgress: number; // 0..1
  speedNorm: number; // 0..1.5
  animTime: number;
  hitFlashTimer: number;
  phase: number; // 1 or 2 for Ashen Sovereign
  baseScale: number;
}

export interface EnemyJuiceRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  leftLegPivot: THREE.Group;
}

// ============================================================================
// Archetype Profiles (Static, Zero-Allocation Lookups)
// ============================================================================

export type LocomotionClass =
  | 'agile_biped'
  | 'lurker'
  | 'heavy_biped'
  | 'colossal'
  | 'quadruped'
  | 'floating';

export interface ArchetypeJuiceProfile {
  locoClass: LocomotionClass;
  /** Constant stride/hover cadence in rad/s (never scaled by live speed to prevent phase jumps). */
  cadence: number;
  /** Maximum airborne bounce hop on root.position.y during full-speed chase. */
  hopAmp: number;
  /** Squash compression on foot plant / stomp impact. */
  plantSquash: number;
  /** Vertical stretch on push-off / stride peak. */
  pushStretch: number;
  /** Aggressive shoulder swagger roll amplitude on bodyPivot.rotation.z. */
  swaggerRoll: number;
  /** Lateral hip shift amplitude on bodyPivot.position.x. */
  swaggerX: number;
  /** Safe minimum floor for bodyPivot.position.y so torsos never sink underground. */
  minBodyYFloor: number;
}

export const ARCHETYPE_PROFILES: Record<EnemyArchetypeId, ArchetypeJuiceProfile> = {
  hollow_woodsman: {
    locoClass: 'agile_biped',
    cadence: 8.4,
    hopAmp: 0.11,
    plantSquash: 0.085,
    pushStretch: 0.085,
    swaggerRoll: 0.155,
    swaggerX: 0.048,
    minBodyYFloor: 0.62,
  },
  blighted_hound: {
    locoClass: 'quadruped',
    cadence: 11.2,
    hopAmp: 0.145,
    plantSquash: 0.1,
    pushStretch: 0.085,
    swaggerRoll: 0.095,
    swaggerX: 0.032,
    minBodyYFloor: 0.4,
  },
  skeleton_swordsman: {
    locoClass: 'agile_biped',
    cadence: 8.8,
    hopAmp: 0.12,
    plantSquash: 0.09,
    pushStretch: 0.09,
    swaggerRoll: 0.15,
    swaggerX: 0.045,
    minBodyYFloor: 0.64,
  },
  skeleton_halberdier: {
    locoClass: 'agile_biped',
    cadence: 7.4,
    hopAmp: 0.095,
    plantSquash: 0.085,
    pushStretch: 0.08,
    swaggerRoll: 0.135,
    swaggerX: 0.042,
    minBodyYFloor: 0.68,
  },
  restless_wraith: {
    locoClass: 'floating',
    cadence: 2.35,
    hopAmp: 0.13,
    plantSquash: 0.0,
    pushStretch: 0.09,
    swaggerRoll: 0.19,
    swaggerX: 0.23,
    minBodyYFloor: 0.62,
  },
  mire_lurker: {
    locoClass: 'lurker',
    cadence: 7.2,
    hopAmp: 0.095,
    plantSquash: 0.105,
    pushStretch: 0.08,
    swaggerRoll: 0.185,
    swaggerX: 0.058,
    minBodyYFloor: 0.5,
  },
  drowned_knight: {
    locoClass: 'heavy_biped',
    cadence: 6.2,
    hopAmp: 0.075,
    plantSquash: 0.105,
    pushStretch: 0.075,
    swaggerRoll: 0.13,
    swaggerX: 0.044,
    minBodyYFloor: 0.68,
  },
  thorn_golem: {
    locoClass: 'colossal',
    cadence: 4.3,
    hopAmp: 0.045,
    plantSquash: 0.135,
    pushStretch: 0.045,
    swaggerRoll: 0.145,
    swaggerX: 0.055,
    minBodyYFloor: 0.66,
  },
  boss_gallows_butcher: {
    locoClass: 'heavy_biped',
    cadence: 6.4,
    hopAmp: 0.085,
    plantSquash: 0.115,
    pushStretch: 0.08,
    swaggerRoll: 0.155,
    swaggerX: 0.052,
    minBodyYFloor: 0.7,
  },
  boss_mire_lord: {
    locoClass: 'heavy_biped',
    cadence: 6.1,
    hopAmp: 0.08,
    plantSquash: 0.115,
    pushStretch: 0.08,
    swaggerRoll: 0.145,
    swaggerX: 0.05,
    minBodyYFloor: 0.7,
  },
  boss_barrow_king: {
    locoClass: 'heavy_biped',
    cadence: 7.5,
    hopAmp: 0.095,
    plantSquash: 0.095,
    pushStretch: 0.085,
    swaggerRoll: 0.13,
    swaggerX: 0.045,
    minBodyYFloor: 0.72,
  },
  boss_briar_ancient: {
    locoClass: 'colossal',
    cadence: 4.0,
    hopAmp: 0.04,
    plantSquash: 0.145,
    pushStretch: 0.045,
    swaggerRoll: 0.15,
    swaggerX: 0.06,
    minBodyYFloor: 0.72,
  },
  boss_ashen_sovereign: {
    locoClass: 'colossal',
    cadence: 5.4,
    hopAmp: 0.065,
    plantSquash: 0.135,
    pushStretch: 0.065,
    swaggerRoll: 0.125,
    swaggerX: 0.05,
    minBodyYFloor: 0.76,
  },
};

// ============================================================================
// Drift-Free Per-Rig Tracking (Allocated Once Per Rig Lifetime, Zero Per-Frame)
// ============================================================================

export interface RigJuiceMemory {
  initialBodyY: number;
  lastRootY: number;
  lastRootHopY: number;
}

const RIG_MEMORY = new WeakMap<THREE.Group, RigJuiceMemory>();

export function getRigMemory(rig: EnemyJuiceRig): RigJuiceMemory {
  let mem = RIG_MEMORY.get(rig.root);
  if (mem === undefined) {
    mem = {
      initialBodyY: rig.bodyPivot.position.y,
      lastRootY: Number.NaN,
      lastRootHopY: 0,
    };
    RIG_MEMORY.set(rig.root, mem);
  }
  return mem;
}

// ============================================================================
// Inline Numeric & Rig Channel Helpers (Zero Allocations)
// ============================================================================

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Evaluates the attack strike overshoot envelope (0..1):
 * Snaps explosively out of coiled wind-up to peak 1.0 around p = 0.22,
 * then tapers smoothly to 0.20 at p = 1.0 for C0 continuity into `recover`.
 */
export function evalAttackOvershoot(p: number): number {
  if (p < 0.22) {
    const u = p / 0.22;
    const inv = 1 - u;
    return 0.35 + 0.65 * (1 - inv * inv * inv);
  }
  const u = (p - 0.22) / 0.78;
  // Smooth ease-out taper from 1.0 down to 0.20
  const smooth = u * u * (3 - 2 * u);
  return 1.0 - 0.8 * smooth;
}

/**
 * Applies a drift-safe vertical bounce offset onto `rig.root.position.y`.
 * - In `enemies.ts`, `rig.root.position` is freshly copied from `enemy.position`
 *   each frame before animation, so the hop adds cleanly without drift.
 * - If a caller invokes `applyEnemyJuiceAnimation` repeatedly without resetting
 *   `rig.root.position.y`, the previous hop is cleanly backed out first.
 */
export function applyRootHopY(rig: EnemyJuiceRig, mem: RigJuiceMemory, hopY: number): void {
  if (
    mem.lastRootHopY !== 0 &&
    Math.abs(rig.root.position.y - mem.lastRootY) < 1e-5
  ) {
    rig.root.position.y -= mem.lastRootHopY;
  }
  rig.root.position.y += hopY;
  mem.lastRootHopY = hopY;
  mem.lastRootY = rig.root.position.y;
}

export function clearRootHopY(rig: EnemyJuiceRig, mem: RigJuiceMemory): void {
  if (
    mem.lastRootHopY !== 0 &&
    Math.abs(rig.root.position.y - mem.lastRootY) < 1e-5
  ) {
    rig.root.position.y -= mem.lastRootHopY;
  }
  mem.lastRootHopY = 0;
  mem.lastRootY = Number.NaN;
}

/**
 * Dead State: Cleanly restore base scale and neutral juice channels.
 */
export function applyDeadEnemyJuice(
  rig: EnemyJuiceRig,
  mem: RigJuiceMemory,
  baseScale: number,
): void {
  clearRootHopY(rig, mem);
  rig.root.scale.set(baseScale, baseScale, baseScale);
  rig.bodyPivot.position.x = 0;
  rig.bodyPivot.position.z = 0;
  rig.bodyPivot.rotation.z = 0;
  rig.headPivot.rotation.z = 0;
  rig.rightLegPivot.rotation.z = 0;
  rig.leftLegPivot.rotation.z = 0;
  rig.rightArmPivot.scale.set(1, 1, 1);
  rig.leftArmPivot.scale.set(1, 1, 1);
}

/**
 * Dying State: Preserve death fall/sink, decay any final killing-blow jiggle.
 */
export function applyDyingEnemyJuice(
  rig: EnemyJuiceRig,
  mem: RigJuiceMemory,
  baseScale: number,
  p: number,
  hitTimer: number,
): void {
  clearRootHopY(rig, mem);
  const fade = 1 - p;
  let dieSx = 1;
  let dieSy = 1;
  let dieSz = 1;
  let dieRoll = 0;

  if (hitTimer > 0) {
    const hitEnv = clamp(hitTimer / 0.18, 0, 1);
    const hitDamp = hitEnv * Math.sqrt(hitEnv) * fade;
    const wobble = Math.sin(hitTimer * 65) * hitDamp;
    dieSy *= 1 + wobble * 0.14;
    dieSx *= 1 - wobble * 0.12;
    dieSz *= 1 - wobble * 0.1;
    dieRoll = wobble * 0.12;
  }

  rig.root.scale.set(
    baseScale * clamp(dieSx, 0.78, 1.25),
    baseScale * clamp(dieSy, 0.78, 1.25),
    baseScale * clamp(dieSz, 0.78, 1.25),
  );
  rig.bodyPivot.position.x = 0;
  rig.bodyPivot.position.z = 0;
  rig.bodyPivot.rotation.z = dieRoll;
  rig.headPivot.rotation.z = -dieRoll * 0.5;
  rig.rightLegPivot.rotation.z = 0;
  rig.leftLegPivot.rotation.z = 0;
  rig.rightArmPivot.scale.set(1, 1, 1);
  rig.leftArmPivot.scale.set(1, 1, 1);
}
