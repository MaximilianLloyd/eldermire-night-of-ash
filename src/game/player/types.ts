import * as THREE from 'three';
import type {
  SurfaceType,
  WeaponClass,
  WeaponDef,
  WeaponElement,
} from '../types';
import type { KnightActionKind, RollDirection } from '../playerAnimations';

// =============================================================================
// PUBLIC INTERFACES & TYPES (RE-EXPORTED BY src/game/player.ts)
// =============================================================================

export interface AttackSwingInfo {
  active: boolean;
  hitId: number;
  isHeavy: boolean;
  comboIndex: number;
  weapon: WeaponDef;
  origin: THREE.Vector3;
  forward: THREE.Vector3;
  reach: number;
  arcCos: number;
  damage: number;
  poiseDamage: number;
  isCrit: boolean;
  critChance?: number;
  critMult?: number;
  element: WeaponElement;
  elementDamage?: number;
  color: number;
}

export interface PlayerInputState {
  forward: number; // -1..1
  right: number; // -1..1
  sprint: boolean;
  block: boolean;
  mouseDeltaX: number;
  mouseDeltaY: number;
  sensitivity: number;
  invertY: boolean;
}

export interface PlayerCallbacks {
  onFootstep?: (surface: SurfaceType, sprinting: boolean) => void;
  onSwing?: (weaponClass: WeaponClass, heavy: boolean, swing: AttackSwingInfo) => void;
  onDodge?: () => void;
  onRollPhase?: (phase: 'launch' | 'mid' | 'land', dir: THREE.Vector3, surface: SurfaceType) => void;
  onJump?: (surface: SurfaceType) => void;
  onLand?: (surface: SurfaceType, impactVel: number) => void;
  onPlungeLand?: (pos: THREE.Vector3, damage: number, poise: number) => void;
  onLevelUp?: (newLevel: number) => void;
  onHomeward?: () => void;
  isCameraObstructed?: (x: number, y: number, z: number) => boolean;
}

export interface PlayerBoonModifiers {
  damageMult?: number;
  attackSpeedMult?: number;
  moveSpeedMult?: number;
  critChanceBonus?: number;
  critMultBonus?: number;
  lifesteal?: number;
  maxHpBonus?: number;
  maxStaminaBonus?: number;
  staminaRegenMult?: number;
  cleaveMult?: number;
  rollDistanceMult?: number;
  jumpHeightMult?: number;
  thornsRatio?: number;
  defenseBonus?: number;
  xpMultBonus?: number;
  // Direct compatibility aliases for progression/boonDefs.ts BoonModifiers
  maxHpMult?: number;
  cleaveArcMult?: number;
  meleeReachMult?: number;
  lifestealPct?: number;
  hpOnKill?: number;
  thornsReflectPct?: number;
  xpMult?: number;
  poiseMult?: number;
  damageReduction?: number;
  critDamageBonus?: number;
}

export interface ComputedPlayerStats {
  maxHp: number;
  maxStamina: number;
  staminaRegen: number;
  attackPower: number;
  damageMult: number;
  critChance: number;
  critMult: number;
  damageReduction: number;
  hpOnKill: number;
  xpMult: number;
  lanternRadiusMult: number;
  poise: number;
  attackSpeedMult: number;
  moveSpeedMult: number;
  cleaveMult: number;
  reachMult: number;
  rollDistanceMult: number;
  jumpHeightMult: number;
  thornsRatio: number;
  lifesteal: number;
  lifestealPct: number;
  activeElement: WeaponElement;
  elementDamage: number;
  healPotencyMult: number;
}

export type DamageOutcome = 'hit' | 'block' | 'guard_break' | 'parry' | 'dodged' | 'dead';

export interface LockedTargetInfo {
  id: string;
  position: THREE.Vector3;
  heightOffset?: number;
}

// =============================================================================
// INTERNAL PLAYER SUBMODULE TYPES & CONSTANTS
// =============================================================================

export type BufferedActionKind = 'light' | 'heavy' | 'dodge' | 'parry';

export interface AttackAnimProfile {
  baseDuration: number;
  activeStart: number;
  activeEnd: number;
  damageMult: number;
  poiseMult: number;
  reachBonus: number;
  arcCos: number;
  lungeSpeed: number;
  slashTiltZ: number;
  slashSweepSign: number;
  critMult?: number;
}

export interface KnightRigBundle {
  root: THREE.Group;
  rollPivot: THREE.Group;
  rigOffsetGroup: THREE.Group;
  modelRoot: THREE.Group;
  pelvisGroup: THREE.Group;
  torsoPivot: THREE.Group;
  headPivot: THREE.Group;
  leftHipPivot: THREE.Group;
  rightHipPivot: THREE.Group;
  leftKneePivot: THREE.Group;
  rightKneePivot: THREE.Group;
  leftShoulderPivot: THREE.Group;
  leftElbowPivot: THREE.Group;
  rightShoulderPivot: THREE.Group;
  rightElbowPivot: THREE.Group;
  shieldGroup: THREE.Group;
  weaponMount: THREE.Group;
  weaponVisualHolder: THREE.Group;
  weaponAuraMesh: THREE.Mesh;
  weaponAuraMat: THREE.MeshBasicMaterial;
  lanternPivot: THREE.Group;
  lanternFlameMesh: THREE.Mesh;
  lanternFlameMat: THREE.MeshBasicMaterial;
  lanternLight: THREE.PointLight;
  capeSegments: THREE.Group[];
  eyeLeftMat: THREE.MeshBasicMaterial;
  eyeRightMat: THREE.MeshBasicMaterial;
  sigilMat: THREE.MeshBasicMaterial;
  parryRingMesh: THREE.Mesh;
  parryRingMat: THREE.MeshBasicMaterial;
  plateMat: THREE.MeshLambertMaterial;
  trimMat: THREE.MeshLambertMaterial;
}

export interface FirstPersonRigBundle {
  fpRig: THREE.Group;
  fpRightArm: THREE.Group;
  fpWeaponHolder: THREE.Group;
  fpWeaponAuraMesh: THREE.Mesh;
  fpWeaponAuraMat: THREE.MeshBasicMaterial;
  fpLeftArm: THREE.Group;
  fpParryRingMesh: THREE.Mesh;
  fpParryRingMat: THREE.MeshBasicMaterial;
}

export interface LocomotionState {
  stridePhase: number;
  footstepDistAcc: number;
  smoothSpeed: number;
  lastFacingYaw: number;
  angularTurnVel: number;
  lastMoveInputX: number;
  lastMoveInputZ: number;
  isSprinting: boolean;
  sprintExhausted: boolean;
  staminaRegenDelay: number;
  dodgeTimer: number;
  dodgeIframeTimer: number;
  dodgeDir: THREE.Vector3;
  rollDirection: RollDirection;
  rollMidEmitted: boolean;
  rollLandEmitted: boolean;
  airOffsetY: number;
  airVelocityY: number;
  isJumping: boolean;
  isPlungeAttack: boolean;
  landSquashTimer: number;
  actionKind: KnightActionKind;
  actionTimer: number;
  actionDuration: number;
}

export interface CameraState {
  smoothCamPos: THREE.Vector3;
  smoothLookAt: THREE.Vector3;
  tmpCamTarget: THREE.Vector3;
  tmpLookTarget: THREE.Vector3;
  currentCamDist: number;
  cameraInitialized: boolean;
  cameraShake: number;
  lockFlickAccum: number;
}

export interface CombatRuntime {
  blockInputHeld: boolean;
  parryTimer: number;
  parryCooldown: number;
  parryFlashTimer: number;
  blockBlend: number;
  attackTimer: number;
  attackDuration: number;
  attackComboIndex: number;
  attackIsHeavy: boolean;
  attackProfile: AttackAnimProfile | null;
  attackSwingEmitted: boolean;
  attackLungeApplied: boolean;
  comboWindowTimer: number;
  plungeSwingTimer: number;
  bufferedAction: BufferedActionKind | null;
  bufferTimer: number;
  bufferedDodgeDir?: { forward: number; right: number };
  swingHitCounter: number;
  hitFlashTimer: number;
  staggerTimer: number;
  levelUpGlowTimer: number;
  deathAnimTimer: number;
}

export const ELEMENT_COLORS: Record<WeaponElement, number> = {
  none: 0xd8e2ec,
  silver: 0xdff4ff,
  venom: 0x6ce37c,
  frost: 0x72d4ff,
  ember: 0xff7b2f,
  abyssal: 0xb67bff,
};

export const BASE_ARMOR_DR = 0.08;
export const BASE_POISE = 24;
export const BASE_CRIT_MULT = 1.5;

// Brightened knight silhouette & upgraded lantern visibility constants
export const PLATE_BASE_COLOR = 0xc4cddb;
export const PLATE_EMISSIVE_COLOR = 0x101620;
export const TRIM_BASE_COLOR = 0x8f7454;
export const CAPE_CLOTH_COLOR = 0xa8323e;
export const BASE_LANTERN_INTENSITY = 9.5;
export const BASE_LANTERN_DISTANCE = 26;
export const LANTERN_DECAY = 1.25;
export const LANTERN_OFFSET_3P_X = -0.34;
export const LANTERN_OFFSET_3P_Y = 1.32;
export const LANTERN_OFFSET_3P_Z = -0.25;

// Combat feel constants: input buffering, stamina debt, plunge attack, hyper-armor
export const INPUT_BUFFER_WINDOW = 0.22;
export const ATTACK_CANCEL_PROGRESS = 0.56;
export const DODGE_BUFFER_TRIGGER_PROGRESS = 0.88;
export const STAMINA_ACTION_THRESHOLD = 4;
export const STAMINA_DEBT_FLOOR = -18;
export const STAMINA_DEBT_REGEN_DELAY = 0.85;
export const PLUNGE_MIN_AIR_Y = 0.35;
export const PLUNGE_VELOCITY_Y = -18;
export const PLUNGE_DAMAGE_MULT = 1.45;
export const PLUNGE_POISE_MULT = 1.6;
export const HYPER_ARMOR_LIGHT_POISE = 45;
export const HYPER_ARMOR_HEAVY_POISE = 65;

export const WORLD_EDGE_MARGIN = 6;
export const EYE_HEIGHT = 1.62;

// =============================================================================
// SHARED MATH & THREE.JS DISPOSAL UTILITIES
// =============================================================================

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(current: number, target: number, t: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * clamp(t, 0, 1);
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(0.0001, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function disposeObjectTree(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        for (const m of mat) m.dispose();
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}

export function clearGroupChildren(group: THREE.Group, disposeMeshes = false): void {
  while (group.children.length > 0) {
    const child = group.children[group.children.length - 1]!;
    group.remove(child);
    if (disposeMeshes) {
      disposeObjectTree(child);
    }
  }
}
