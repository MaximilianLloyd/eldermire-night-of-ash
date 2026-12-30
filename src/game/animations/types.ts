import type * as THREE from 'three';
import type { WeaponClass } from '../types';

// =============================================================================
// MEGABONK ANCIENT CURSED KNIGHT — ANIMATION TYPES, CONSTANTS & SCRATCH BUFFERS
// =============================================================================
// All bones operate around a dedicated `rollPivot` placed at the knight's
// center of mass (ROLL_PIVOT_Y = 0.68), with `rigOffsetGroup.position.y = -0.68`
// so rest pose rests cleanly at y = 0 while 4-way 360° rolls, jumps, squashes,
// heavy slams, and death collapses NEVER clip underground.

export const ROLL_PIVOT_Y = 0.68;

export type RollDirection = 'forward' | 'back' | 'left' | 'right';
export type KnightActionKind = 'none' | 'drink' | 'coat' | 'interact' | 'levelup' | 'swap';

export interface KnightRigHandles {
  rollPivot: THREE.Group;
  rigOffsetGroup: THREE.Group;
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
  weaponMount: THREE.Group;
  shieldGroup: THREE.Group;
  lanternPivot: THREE.Group;
  capeSegments: THREE.Group[];
}

export interface FirstPersonRigHandles {
  fpRightArm: THREE.Group;
  fpWeaponHolder: THREE.Group;
  fpLeftArm: THREE.Group;
}

export interface KnightAnimInput {
  dt: number;
  elapsedTime: number;
  speed: number;
  walkSpeed: number;
  isSprinting: boolean;
  isDodging: boolean;
  rollProgress: number; // 0..1
  rollDirection: RollDirection;
  isJumping: boolean;
  airVelocityY: number;
  landSquashTimer: number; // 0..0.22
  stridePhase: number;
  angularTurnVel: number;
  blockBlend: number;
  parryFlashTimer: number;
  isAttacking: boolean;
  attackProgress: number; // 0..1
  attackIsHeavy: boolean;
  attackComboIndex: number;
  weaponClass: WeaponClass;
  staggerTimer: number;
  isDead: boolean;
  deathAnimTimer: number;
  actionKind: KnightActionKind;
  actionProgress: number; // 0..1
  inWater: boolean;
}

export interface FirstPersonPose {
  rightPosX: number;
  rightPosY: number;
  rightPosZ: number;
  rightRotX: number;
  rightRotY: number;
  rightRotZ: number;
  weaponRotX: number;
  weaponRotY: number;
  weaponRotZ: number;
  leftPosX: number;
  leftPosY: number;
  leftPosZ: number;
  leftRotX: number;
  leftRotY: number;
  leftRotZ: number;
}

// =============================================================================
// REST CONSTANTS & TIMING DURATIONS
// =============================================================================

export const TWO_PI = Math.PI * 2;

export const REST_PELVIS_Y = 0.88;
export const REST_HIP_X = 0.14;
export const REST_HIP_Y = 0.84;
export const REST_TORSO_Y = 0.92;
export const REST_WEAPON_TILT_X = -Math.PI * 0.42;

export const REST_SHIELD_ROT_X = 0.1;
export const REST_SHIELD_ROT_Y = -Math.PI * 0.42;
export const REST_SHIELD_ROT_Z = 0.08;

export const FP_RIGHT_REST_X = 0.36;
export const FP_RIGHT_REST_Y = -0.34;
export const FP_RIGHT_REST_Z = -0.56;

export const FP_WEAPON_REST_X = -0.24;
export const FP_WEAPON_REST_Y = 0.08;
export const FP_WEAPON_REST_Z = 0.12;

export const FP_LEFT_REST_X = -0.42;
export const FP_LEFT_REST_Y = -0.4;
export const FP_LEFT_REST_Z = -0.5;

export const LAND_SQUASH_DURATION = 0.22;
export const STAGGER_DURATION = 0.28;
export const PARRY_FLASH_DURATION = 0.42;

// =============================================================================
// ZERO-ALLOCATION SCRATCH STATE BUFFERS
// =============================================================================

export interface AttackPoseBuffer {
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  pelvisYaw: number;
  pelvisRoll: number;
  rightShX: number;
  rightShY: number;
  rightShZ: number;
  rightElbX: number;
  weaponRotX: number;
  weaponRotY: number;
  weaponRotZ: number;
  leftShXOffset: number;
  leftShZOffset: number;
  leftElbXOffset: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  kneeBend: number;
  hopLift: number;
}

export interface KnightPoseBuffer {
  speedRatio: number;
  moveBlend: number;
  sprintBlend: number;
  idleFactor: number;
  breathe: number;
  airVelNorm: number;
  cosP: number;
  sinP: number;
  turnBankZ: number;
  groundLift: number;
  actionCapeBoost: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  leftHipX: number;
  rightHipX: number;
  leftKneeX: number;
  rightKneeX: number;
  pelvisX: number;
  pelvisY: number;
  pelvisPitch: number;
  pelvisYaw: number;
  pelvisRoll: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  rightShX: number;
  rightShY: number;
  rightShZ: number;
  rightElbX: number;
  weaponRotX: number;
  weaponRotY: number;
  weaponRotZ: number;
  leftShX: number;
  leftShZ: number;
  leftElbX: number;
  shieldRotX: number;
  shieldRotY: number;
  shieldRotZ: number;
}

export const ATTACK_SCRATCH: AttackPoseBuffer = {
  torsoPitch: 0,
  torsoYaw: 0,
  torsoRoll: 0,
  pelvisYaw: 0,
  pelvisRoll: 0,
  rightShX: 0.14,
  rightShY: 0,
  rightShZ: 0.14,
  rightElbX: 0.52,
  weaponRotX: REST_WEAPON_TILT_X,
  weaponRotY: 0,
  weaponRotZ: 0,
  leftShXOffset: 0,
  leftShZOffset: 0,
  leftElbXOffset: 0,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  kneeBend: 0,
  hopLift: 0,
};

export const KNIGHT_POSE_SCRATCH: KnightPoseBuffer = {
  speedRatio: 0,
  moveBlend: 0,
  sprintBlend: 0,
  idleFactor: 1,
  breathe: 0,
  airVelNorm: 0,
  cosP: 1,
  sinP: 0,
  turnBankZ: 0,
  groundLift: 0,
  actionCapeBoost: 0,
  scaleX: 1,
  scaleY: 1,
  scaleZ: 1,
  leftHipX: 0,
  rightHipX: 0,
  leftKneeX: 0,
  rightKneeX: 0,
  pelvisX: 0,
  pelvisY: REST_PELVIS_Y,
  pelvisPitch: 0,
  pelvisYaw: 0,
  pelvisRoll: 0,
  torsoPitch: 0,
  torsoYaw: 0,
  torsoRoll: 0,
  headPitch: 0,
  headYaw: 0,
  headRoll: 0,
  rightShX: 0.16,
  rightShY: 0,
  rightShZ: 0.15,
  rightElbX: 0.54,
  weaponRotX: REST_WEAPON_TILT_X,
  weaponRotY: 0,
  weaponRotZ: 0,
  leftShX: 0.2,
  leftShZ: -0.15,
  leftElbX: 0.46,
  shieldRotX: REST_SHIELD_ROT_X,
  shieldRotY: REST_SHIELD_ROT_Y,
  shieldRotZ: REST_SHIELD_ROT_Z,
};

export const FP_POSE_SCRATCH: FirstPersonPose = {
  rightPosX: FP_RIGHT_REST_X,
  rightPosY: FP_RIGHT_REST_Y,
  rightPosZ: FP_RIGHT_REST_Z,
  rightRotX: 0,
  rightRotY: 0,
  rightRotZ: 0,
  weaponRotX: FP_WEAPON_REST_X,
  weaponRotY: FP_WEAPON_REST_Y,
  weaponRotZ: FP_WEAPON_REST_Z,
  leftPosX: FP_LEFT_REST_X,
  leftPosY: FP_LEFT_REST_Y,
  leftPosZ: FP_LEFT_REST_Z,
  leftRotX: 0,
  leftRotY: 0,
  leftRotZ: 0,
};

export function resetAttackScratch(): void {
  ATTACK_SCRATCH.torsoPitch = 0;
  ATTACK_SCRATCH.torsoYaw = 0;
  ATTACK_SCRATCH.torsoRoll = 0;
  ATTACK_SCRATCH.pelvisYaw = 0;
  ATTACK_SCRATCH.pelvisRoll = 0;
  ATTACK_SCRATCH.rightShX = 0.14;
  ATTACK_SCRATCH.rightShY = 0;
  ATTACK_SCRATCH.rightShZ = 0.14;
  ATTACK_SCRATCH.rightElbX = 0.52;
  ATTACK_SCRATCH.weaponRotX = REST_WEAPON_TILT_X;
  ATTACK_SCRATCH.weaponRotY = 0;
  ATTACK_SCRATCH.weaponRotZ = 0;
  ATTACK_SCRATCH.leftShXOffset = 0;
  ATTACK_SCRATCH.leftShZOffset = 0;
  ATTACK_SCRATCH.leftElbXOffset = 0;
  ATTACK_SCRATCH.scaleX = 1;
  ATTACK_SCRATCH.scaleY = 1;
  ATTACK_SCRATCH.scaleZ = 1;
  ATTACK_SCRATCH.kneeBend = 0;
  ATTACK_SCRATCH.hopLift = 0;
}
