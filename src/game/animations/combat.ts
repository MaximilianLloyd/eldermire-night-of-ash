import type { WeaponClass } from '../types';
import { bellPulse, clamp, easeOutBack, lerp, sampleSwing3 } from './math';
import {
  ATTACK_SCRATCH,
  PARRY_FLASH_DURATION,
  REST_WEAPON_TILT_X,
  resetAttackScratch,
  type AttackPoseBuffer,
  type KnightAnimInput,
  type KnightPoseBuffer,
} from './types';

// =============================================================================
// WEAPON-CLASS 3-HIT LIGHT COMBOS & HEAVY WEAPON ARTS (DATA-DRIVEN, ZERO-ALLOC)
// =============================================================================

type Swing3 = readonly [windup: number, strike: number, overshoot: number];
type Timing = readonly [
  a0: number,
  a1: number,
  p1Start: number,
  p1End: number,
  p2Start: number,
  p2End: number,
];
type Squash = readonly [
  scaleY1: number,
  scaleY2: number,
  scaleXZ1: number,
  scaleXZ2: number,
  knee1?: number,
  knee2?: number,
  hop1?: number,
  hop2?: number,
];

interface AttackSpec {
  readonly timing: Timing;
  readonly tYaw?: Swing3;
  readonly tPitch?: Swing3;
  readonly tRoll?: Swing3;
  readonly pYaw?: Swing3;
  readonly pYawR?: number; // pelvisYaw = -torsoYaw * pYawR
  readonly pRollR?: number; // pelvisRoll = torsoRoll * pRollR
  readonly rShX: Swing3;
  readonly rShY?: Swing3;
  readonly rShZ: Swing3;
  readonly rElbX: Swing3;
  readonly wRotX: Swing3;
  readonly wRotZ?: Swing3;
  readonly lShX?: Swing3;
  readonly lShXP2?: number; // leftShXOffset = -p2 * lShXP2
  readonly lShZ?: Swing3;
  readonly squash: Squash;
}

const HALF_PI_NEG = -Math.PI * 0.5;

const T_HEAVY_THRUST: Timing = [0.38, 0.66, 0.04, 0.38 + 0.04, 0.38, 0.66 + 0.08];
const T_HEAVY_AXE: Timing = [0.42, 0.68, 0.06, 0.42 + 0.06, 0.42 + 0.08, 0.68 + 0.14];
const T_HEAVY_GS: Timing = [0.42, 0.68, 0.05, 0.42 + 0.06, 0.42 + 0.08, 0.68 + 0.16];
const T_HEAVY_SCYTHE: Timing = [0.4, 0.68, 0.04, 0.4 + 0.04, 0.4, 0.68 + 0.12];
const T_HEAVY_SWORD: Timing = [0.4, 0.68, 0.04, 0.4 + 0.05, 0.4, 0.68 + 0.1];

const T_COMBO_1: Timing = [0.27, 0.59, 0.02, 0.27 + 0.04, 0.27, 0.59 + 0.08];
const T_COMBO_1_AXE: Timing = [0.27, 0.59, 0.02, 0.27 + 0.04, 0.27 + 0.1, 0.59 + 0.12];
const T_COMBO_2: Timing = [0.25, 0.57, 0.02, 0.25 + 0.04, 0.25, 0.57 + 0.08];
const T_COMBO_3: Timing = [0.31, 0.63, 0.03, 0.31 + 0.05, 0.31 + 0.08, 0.63 + 0.14];

const HEAVY_ATTACKS: Record<WeaponClass, AttackSpec> = {
  // HEARTSEEKER LUNGE: Low coiled assassin crouch -> blistering piercing lunge
  dagger: {
    timing: T_HEAVY_THRUST,
    tYaw: [-0.86, 0.76, 1.55], tPitch: [0.14, -0.38, 1.35], tRoll: [-0.18, 0.16, 1.2], pYawR: 0.35,
    rShX: [-0.78, 1.68, 1.75], rShY: [-0.22, 0.32, 1.2], rShZ: [0.48, -0.24, 1.4],
    rElbX: [1.48, 0.04, 1.4], wRotX: [-1.1, HALF_PI_NEG, 1.2], wRotZ: [-0.25, 0.35, 1.3],
    lShX: [0.55, -0.58, 1.3], lShZ: [0.38, -0.32, 1.2],
    squash: [-0.15, 0.1, 0.11, -0.05, 0.72, 0.25, 0, 0.06],
  },
  // SKEWER CHARGE THRUST: Deep braced lancer coil -> full-extension impale
  polearm: {
    timing: T_HEAVY_THRUST,
    tYaw: [-0.88, 0.68, 1.5], tPitch: [0.16, -0.36, 1.35], pYaw: [0.32, -0.26, 1.2],
    rShX: [-0.74, 1.62, 1.65], rShZ: [0.38, -0.18, 1.3], rElbX: [1.44, 0.04, 1.4],
    wRotX: [-1.25, HALF_PI_NEG, 1.2], lShX: [0.85, 0.25, 1.2], lShZ: [0.45, -0.15, 1.2],
    squash: [-0.14, 0.09, 0.1, -0.05, 0.65, 0.32, 0, 0.04],
  },
  // GUILLOTINE EXECUTION SLAM: Skyward rise -> bone-crushing vertical chop + impact squash
  axe: {
    timing: T_HEAVY_AXE,
    tPitch: [0.32, -0.26, 1.4], tYaw: [-0.34, 0.3, 1.4], tRoll: [-0.14, 0.16, 1.3], pYawR: 0.3,
    rShX: [2.76, 0.68, 1.45], rShZ: [-0.26, -0.18, 1.2], rElbX: [0.38, 0.22, 1.3],
    wRotX: [-0.95, -1.36, 1.3], lShX: [1.25, -0.32, 1.3], lShZ: [0.52, -0.28, 1.2],
    squash: [0.11, -0.16, -0.06, 0.14, 0, 0.65, 0.07, 0],
  },
  // SOVEREIGN'S CATACLYSM SLAM: Towering overhead heave -> crater-making smash
  greatsword: {
    timing: T_HEAVY_GS,
    tPitch: [0.36, -0.24, 1.4], tYaw: [-0.42, 0.34, 1.45], tRoll: [-0.16, 0.18, 1.3], pYawR: 0.35,
    rShX: [2.86, 0.78, 1.45], rShY: [-0.25, 0.24, 1.2], rShZ: [-0.32, -0.2, 1.25],
    rElbX: [0.28, 0.2, 1.3], wRotX: [-0.82, -1.32, 1.3],
    lShX: [1.55, -0.28, 1.3], lShZ: [0.68, -0.22, 1.2],
    squash: [0.12, -0.18, -0.07, 0.15, 0, 0.7, 0.08, 0],
  },
  // SOUL-HARVEST REAPING CLEAVE: Low crouched draw -> 200° sinister whirlwind reap
  scythe: {
    timing: T_HEAVY_SCYTHE,
    tYaw: [-1.04, 1.12, 1.65], tPitch: [0.08, -0.32, 1.35], tRoll: [-0.26, 0.28, 1.4],
    pYawR: 0.36, pRollR: 0.45,
    rShX: [1.05, 1.18, 1.4], rShY: [-0.95, 1.32, 1.65], rShZ: [1.22, -0.92, 1.6],
    rElbX: [0.34, 0.22, 1.2], wRotX: [-1.35, -1.75, 1.3], wRotZ: [-0.85, 0.95, 1.5],
    lShX: [0.65, -0.52, 1.3], lShZ: [0.45, -0.42, 1.2],
    squash: [-0.15, 0.08, 0.12, -0.04, 0.72, 0.22, 0, 0.05],
  },
  // SWORD — CURSED KNIGHT'S WIDE CLEAVE: Deep rooted windup -> devastating horizontal arc
  sword: {
    timing: T_HEAVY_SWORD,
    tYaw: [-0.94, 0.98, 1.6], tPitch: [0.1, -0.28, 1.35], tRoll: [-0.2, 0.22, 1.35], pYawR: 0.34,
    rShX: [1.22, 0.92, 1.45], rShY: [-0.82, 1.24, 1.6], rShZ: [1.12, -0.78, 1.55],
    rElbX: [0.32, 0.14, 1.3], wRotX: [-1.42, -1.82, 1.35], wRotZ: [-0.68, 0.76, 1.45],
    lShX: [0.68, -0.45, 1.25], lShZ: [0.42, -0.35, 1.2],
    squash: [-0.12, 0.07, 0.09, -0.03, 0.55, 0.25, 0, 0.04],
  },
};

// COMBO HIT 1 (active 0.27 -> 0.59)
const LIGHT_COMBO_1: Record<WeaponClass, AttackSpec> = {
  dagger: {
    timing: T_COMBO_1,
    tYaw: [-0.56, 0.64, 1.7], tPitch: [0.06, -0.22, 1.4], pYawR: 0.3,
    rShX: [1.72, 0.28, 1.75], rShZ: [0.72, -0.92, 1.7], rElbX: [0.85, 0.18, 1.5],
    wRotX: [-1.2, -2.05, 1.6], wRotZ: [-0.35, 0.55, 1.5], lShXP2: 0.35,
    squash: [-0.08, 0.06, 0.06, -0.03, 0.35],
  },
  polearm: {
    timing: T_COMBO_1,
    tYaw: [-0.62, 0.52, 1.6], tPitch: [0.08, -0.26, 1.4], pYawR: 0.32,
    rShX: [-0.48, 1.52, 1.7], rShZ: [0.32, -0.14, 1.3], rElbX: [1.3, 0.06, 1.5],
    wRotX: [-1.38, HALF_PI_NEG, 1.2], lShX: [0.55, 0.12, 1.2],
    squash: [-0.08, 0.07, 0.06, -0.04, 0.35],
  },
  axe: {
    timing: T_COMBO_1_AXE,
    tYaw: [-0.64, 0.68, 1.55], tPitch: [0.18, -0.24, 1.4], tRoll: [-0.14, 0.18, 1.35], pYawR: 0.32,
    rShX: [2.34, 0.56, 1.45], rShZ: [0.52, -0.78, 1.55], rElbX: [0.55, 0.22, 1.4],
    wRotX: [-1.05, -1.52, 1.35], lShX: [0.48, -0.38, 1.25],
    squash: [0.05, -0.12, -0.03, 0.1, 0, 0.45],
  },
  greatsword: {
    timing: T_COMBO_1,
    tYaw: [-0.84, 0.88, 1.5], tPitch: [0.14, -0.26, 1.4], tRoll: [-0.2, 0.22, 1.35], pYawR: 0.36,
    rShX: [2.12, 0.12, 1.5], rShY: [-0.58, 0.88, 1.45], rShZ: [0.92, -0.96, 1.5],
    rElbX: [0.32, 0.16, 1.3], wRotX: [-1.18, -1.96, 1.4], wRotZ: [-0.45, 0.62, 1.4],
    lShX: [0.72, -0.42, 1.3],
    squash: [-0.11, 0.05, 0.09, -0.03, 0.52],
  },
  scythe: {
    timing: T_COMBO_1,
    tYaw: [-0.78, 0.86, 1.6], tPitch: [0.06, -0.24, 1.4], tRoll: [-0.22, 0.24, 1.4], pYawR: 0.34,
    rShX: [1.32, 0.78, 1.5], rShY: [-0.72, 1.15, 1.6], rShZ: [1.08, -0.88, 1.55],
    rElbX: [0.4, 0.42, 1.3], wRotX: [-1.4, -1.92, 1.45], wRotZ: [-0.7, 0.82, 1.5],
    squash: [-0.09, 0.06, 0.07, -0.03, 0.42],
  },
  sword: {
    timing: T_COMBO_1,
    tYaw: [-0.58, 0.68, 1.6], tPitch: [0.1, -0.22, 1.4], tRoll: [-0.12, 0.14, 1.3], pYawR: 0.32,
    rShX: [2.04, 0.12, 1.6], rShZ: [0.72, -0.86, 1.6], rElbX: [0.48, 0.18, 1.4],
    wRotX: [-1.25, -2.02, 1.5], wRotZ: [-0.32, 0.48, 1.4], lShX: [0.35, -0.3, 1.25],
    squash: [-0.07, 0.06, 0.06, -0.03, 0.34],
  },
};

// COMBO HIT 2 (active 0.25 -> 0.57): Reverse / Backhand Counter-Arc
const LIGHT_COMBO_2: Record<WeaponClass, AttackSpec> = {
  dagger: {
    timing: T_COMBO_2,
    tYaw: [0.68, -0.68, 1.75], tPitch: [-0.18, 0.08, 1.4], pYawR: 0.3,
    rShX: [0.28, 1.65, 1.75], rShY: [0.85, -0.88, 1.6], rShZ: [-0.92, 0.96, 1.7],
    rElbX: [0.72, 0.16, 1.5], wRotX: [-1.95, -1.05, 1.5], wRotZ: [0.6, -0.68, 1.5],
    squash: [-0.08, 0.08, 0.06, -0.04, 0, 0, 0, 0.04],
  },
  polearm: {
    timing: T_COMBO_2,
    tYaw: [0.76, -0.82, 1.55], tPitch: [-0.12, -0.22, 1.3], tRoll: [0.16, -0.18, 1.3], pYawR: 0.34,
    rShX: [0.88, 1.24, 1.45], rShY: [0.95, -1.12, 1.6], rShZ: [-0.92, 1.05, 1.55],
    rElbX: [0.34, 0.14, 1.3], wRotX: [-1.52, -1.58, 1.2], wRotZ: [0.72, -0.78, 1.45],
    squash: [-0.09, 0.06, 0.07, -0.03],
  },
  axe: {
    timing: T_COMBO_2,
    tYaw: [0.74, -0.72, 1.55], tPitch: [-0.24, 0.14, 1.45], tRoll: [0.2, -0.18, 1.35], pYawR: 0.32,
    rShX: [0.18, 1.88, 1.65], rShY: [0.82, -0.92, 1.5], rShZ: [-0.88, 0.94, 1.6],
    rElbX: [0.48, 0.18, 1.35], wRotX: [-2.05, -0.95, 1.45],
    squash: [-0.11, 0.09, 0.08, -0.05, 0.44, 0, 0, 0.05],
  },
  greatsword: {
    timing: T_COMBO_2,
    tYaw: [0.86, -0.8, 1.5], tPitch: [-0.26, 0.16, 1.4], tRoll: [0.22, -0.2, 1.35], pYawR: 0.36,
    rShX: [0.22, 1.96, 1.55], rShY: [0.98, -1.04, 1.5], rShZ: [-0.98, 1.06, 1.55],
    rElbX: [0.28, 0.14, 1.3], wRotX: [-2.08, -1.02, 1.4], wRotZ: [0.65, -0.68, 1.4],
    squash: [-0.12, 0.09, 0.1, -0.05, 0.5, 0, 0, 0.05],
  },
  scythe: {
    timing: T_COMBO_2,
    tYaw: [0.82, -0.84, 1.6], tPitch: [-0.16, 0.06, 1.35], tRoll: [0.22, -0.24, 1.4], pYawR: 0.34,
    rShX: [0.52, 1.62, 1.55], rShY: [1.02, -1.16, 1.6], rShZ: [-0.96, 1.12, 1.6],
    rElbX: [0.36, 0.2, 1.3], wRotX: [-1.85, -1.25, 1.4], wRotZ: [0.78, -0.84, 1.5],
    squash: [-0.09, 0.07, 0.07, -0.04],
  },
  sword: {
    timing: T_COMBO_2,
    tYaw: [0.72, -0.72, 1.6], tPitch: [-0.12, -0.16, 1.3], tRoll: [0.14, -0.16, 1.3], pYawR: 0.32,
    rShX: [0.48, 1.42, 1.6], rShY: [0.9, -1.02, 1.55], rShZ: [-0.92, 0.98, 1.6],
    rElbX: [0.36, 0.16, 1.35], wRotX: [-1.78, -1.36, 1.4], wRotZ: [0.55, -0.6, 1.45],
    lShX: [-0.25, 0.42, 1.25],
    squash: [-0.08, 0.06, 0.06, -0.03],
  },
};

// COMBO HIT 3 (active 0.31 -> 0.63): Explosive Finisher!
const LIGHT_COMBO_3: Record<WeaponClass, AttackSpec> = {
  dagger: {
    timing: T_COMBO_3,
    tYaw: [-0.74, 0.68, 1.7], tPitch: [0.14, -0.36, 1.5], pYawR: 0.35,
    rShX: [-0.58, 1.66, 1.75], rShZ: [0.38, -0.22, 1.4], rElbX: [1.38, 0.04, 1.5],
    wRotX: [-1.2, HALF_PI_NEG, 1.3], lShX: [0.5, -0.52, 1.3],
    squash: [-0.12, 0.1, 0.09, -0.05, 0, 0, 0, 0.07],
  },
  polearm: {
    timing: T_COMBO_3,
    tPitch: [0.22, -0.22, 1.4], tYaw: [-0.44, 0.4, 1.4],
    rShX: [2.42, 0.86, 1.4], rShZ: [0.16, -0.28, 1.35], rElbX: [0.44, 0.2, 1.35],
    wRotX: [-1.02, -1.24, 1.3],
    squash: [0.08, -0.12, -0.04, 0.1, 0, 0.48, 0.05],
  },
  axe: {
    timing: T_COMBO_3,
    tYaw: [-0.92, 0.92, 1.65], tPitch: [0.12, -0.26, 1.4], tRoll: [-0.22, 0.24, 1.45], pYawR: 0.36,
    rShX: [1.48, 0.82, 1.5], rShY: [-0.82, 1.18, 1.6], rShZ: [1.18, -0.94, 1.6],
    rElbX: [0.42, 0.18, 1.35], wRotX: [-1.32, -1.62, 1.35], wRotZ: [-0.65, 0.75, 1.45],
    squash: [-0.11, -0.08, 0.08, 0.08, 0.42, 0.42],
  },
  greatsword: {
    timing: T_COMBO_3,
    tPitch: [0.28, -0.24, 1.4], tYaw: [-0.48, 0.44, 1.45],
    rShX: [2.68, 0.8, 1.45], rShZ: [0.12, -0.34, 1.35], rElbX: [0.34, 0.2, 1.3],
    wRotX: [-0.88, -1.32, 1.3], lShX: [1.25, -0.28, 1.3],
    squash: [0.1, -0.15, -0.05, 0.12, 0, 0.62, 0.06],
  },
  scythe: {
    timing: T_COMBO_3,
    tPitch: [0.24, -0.24, 1.4], tYaw: [-0.52, 0.56, 1.5],
    rShX: [2.52, 0.78, 1.45], rShZ: [0.28, -0.52, 1.45], rElbX: [0.32, 0.68, 1.4],
    wRotX: [-0.95, -1.48, 1.35],
    squash: [0.08, -0.12, -0.04, 0.1, 0, 0.5, 0.05],
  },
  sword: {
    timing: T_COMBO_3,
    tPitch: [0.22, -0.22, 1.4], tYaw: [-0.5, 0.48, 1.5], pYawR: 0.32,
    rShX: [2.38, 0.68, 1.45], rShZ: [0.24, -0.44, 1.45], rElbX: [0.48, 0.2, 1.35],
    wRotX: [-1.04, -1.42, 1.35], lShX: [0.55, -0.35, 1.3],
    squash: [0.07, -0.12, -0.04, 0.1, 0, 0.48, 0.045],
  },
};

export function computeWeaponAttackPose(
  weaponClass: WeaponClass,
  isHeavy: boolean,
  comboIndex: number,
  progress: number
): AttackPoseBuffer {
  resetAttackScratch();
  const p = clamp(progress, 0, 1);
  const out = ATTACK_SCRATCH;
  const hitIdx = comboIndex % 3;

  const table = isHeavy
    ? HEAVY_ATTACKS
    : hitIdx === 0
      ? LIGHT_COMBO_1
      : hitIdx === 1
        ? LIGHT_COMBO_2
        : LIGHT_COMBO_3;
  const spec = table[weaponClass] ?? table.sword;

  const tm = spec.timing;
  const a0 = tm[0];
  const a1 = tm[1];
  const p1 = bellPulse(p, tm[2], tm[3]);
  const p2 = bellPulse(p, tm[4], tm[5]);

  if (spec.tYaw) out.torsoYaw = sampleSwing3(p, a0, a1, 0, spec.tYaw[0], spec.tYaw[1], spec.tYaw[2]);
  if (spec.tPitch) out.torsoPitch = sampleSwing3(p, a0, a1, 0, spec.tPitch[0], spec.tPitch[1], spec.tPitch[2]);
  if (spec.tRoll) out.torsoRoll = sampleSwing3(p, a0, a1, 0, spec.tRoll[0], spec.tRoll[1], spec.tRoll[2]);
  if (spec.pYaw) {
    out.pelvisYaw = sampleSwing3(p, a0, a1, 0, spec.pYaw[0], spec.pYaw[1], spec.pYaw[2]);
  } else if (spec.pYawR) {
    out.pelvisYaw = -out.torsoYaw * spec.pYawR;
  }
  if (spec.pRollR) out.pelvisRoll = out.torsoRoll * spec.pRollR;

  out.rightShX = sampleSwing3(p, a0, a1, 0.14, spec.rShX[0], spec.rShX[1], spec.rShX[2]);
  if (spec.rShY) out.rightShY = sampleSwing3(p, a0, a1, 0, spec.rShY[0], spec.rShY[1], spec.rShY[2]);
  out.rightShZ = sampleSwing3(p, a0, a1, 0.14, spec.rShZ[0], spec.rShZ[1], spec.rShZ[2]);
  out.rightElbX = sampleSwing3(p, a0, a1, 0.52, spec.rElbX[0], spec.rElbX[1], spec.rElbX[2]);
  out.weaponRotX = sampleSwing3(
    p, a0, a1, REST_WEAPON_TILT_X, spec.wRotX[0], spec.wRotX[1], spec.wRotX[2]
  );
  if (spec.wRotZ) out.weaponRotZ = sampleSwing3(p, a0, a1, 0, spec.wRotZ[0], spec.wRotZ[1], spec.wRotZ[2]);
  if (spec.lShX) {
    out.leftShXOffset = sampleSwing3(p, a0, a1, 0, spec.lShX[0], spec.lShX[1], spec.lShX[2]);
  } else if (spec.lShXP2) {
    out.leftShXOffset = -p2 * spec.lShXP2;
  }
  if (spec.lShZ) out.leftShZOffset = sampleSwing3(p, a0, a1, 0, spec.lShZ[0], spec.lShZ[1], spec.lShZ[2]);

  const sq = spec.squash;
  out.scaleY = 1 + p1 * sq[0] + p2 * sq[1];
  const scaleXZ = 1 + p1 * sq[2] + p2 * sq[3];
  out.scaleX = scaleXZ;
  out.scaleZ = scaleXZ;
  out.kneeBend = (sq[4] ? p1 * sq[4] : 0) + (sq[5] ? p2 * sq[5] : 0);
  out.hopLift = (sq[6] ? p1 * sq[6] : 0) + (sq[7] ? p2 * sq[7] : 0);

  return out;
}

// =============================================================================
// BLOCK STANCE, TIMED PARRY DEFLECT & MELEE ATTACK POSE OVERLAYS
// =============================================================================

export function applyCombatOverlays(pose: KnightPoseBuffer, input: KnightAnimInput): void {
  const moveBlend = pose.moveBlend;

  // --- G. Block Stance & Timed Parry Explosive Deflect ---
  const block = clamp(input.blockBlend, 0, 1);
  if (block > 0.001) {
    pose.scaleY *= 1 - 0.065 * block;
    pose.scaleX *= 1 + 0.045 * block;
    pose.scaleZ *= 1 + 0.045 * block;
    pose.torsoPitch = lerp(pose.torsoPitch, pose.torsoPitch - 0.14, block);
    pose.torsoYaw = lerp(pose.torsoYaw, -0.26, block);
    pose.pelvisYaw = lerp(pose.pelvisYaw, 0.16, block);
    pose.leftHipX += 0.22 * block * (1 - moveBlend * 0.6);
    pose.rightHipX -= 0.14 * block * (1 - moveBlend * 0.6);
    pose.leftKneeX -= 0.36 * block * (1 - moveBlend * 0.6);
    pose.rightKneeX -= 0.28 * block * (1 - moveBlend * 0.6);

    pose.leftShX = lerp(pose.leftShX, 1.24, block);
    pose.leftShZ = lerp(pose.leftShZ, 0.62, block);
    pose.leftElbX = lerp(pose.leftElbX, 0.98, block);
    pose.shieldRotX = lerp(pose.shieldRotX, 0.02, block);
    pose.shieldRotY = lerp(pose.shieldRotY, -0.42, block);
    pose.shieldRotZ = lerp(pose.shieldRotZ, 0.04, block);

    if (!input.isAttacking) {
      pose.rightShX = lerp(pose.rightShX, -0.08, block * 0.65);
      pose.rightShZ = lerp(pose.rightShZ, 0.28, block * 0.65);
      pose.rightElbX = lerp(pose.rightElbX, 0.85, block * 0.65);
    }
  }

  if (input.parryFlashTimer > 0) {
    const pf = clamp(input.parryFlashTimer / PARRY_FLASH_DURATION, 0, 1);
    const pp = 1 - pf;
    const parrySnap = easeOutBack(clamp(pp / 0.26, 0, 1), 1.8) * Math.pow(pf, 0.62);
    const parryFlash = bellPulse(pp, 0.0, 0.42);

    pose.leftShX += 0.56 * parrySnap;
    pose.leftShZ -= 0.88 * parrySnap;
    pose.leftElbX -= 0.54 * parrySnap;
    pose.shieldRotY += 0.52 * parrySnap;
    pose.shieldRotZ -= 0.22 * parrySnap;

    pose.torsoYaw -= 0.38 * parrySnap;
    pose.torsoPitch += 0.16 * parrySnap;
    pose.scaleY *= 1 + 0.11 * parryFlash;
    pose.scaleX *= 1 - 0.05 * parryFlash;
    pose.scaleZ *= 1 - 0.05 * parryFlash;
  }

  // --- H. All 6 Weapon-Class Combos & Heavy Weapon Arts ---
  if (input.isAttacking) {
    const atk = computeWeaponAttackPose(
      input.weaponClass,
      input.attackIsHeavy,
      input.attackComboIndex,
      input.attackProgress
    );

    pose.torsoPitch += atk.torsoPitch;
    pose.torsoYaw = atk.torsoYaw + pose.torsoYaw * 0.22;
    pose.torsoRoll += atk.torsoRoll;
    pose.pelvisYaw += atk.pelvisYaw;
    pose.pelvisRoll += atk.pelvisRoll;

    pose.rightShX = atk.rightShX;
    pose.rightShY = atk.rightShY;
    pose.rightShZ = atk.rightShZ;
    pose.rightElbX = atk.rightElbX;
    pose.weaponRotX = atk.weaponRotX;
    pose.weaponRotY = atk.weaponRotY;
    pose.weaponRotZ = atk.weaponRotZ;

    const offhandWeight = 1 - block * 0.85;
    pose.leftShX += atk.leftShXOffset * offhandWeight;
    pose.leftShZ += atk.leftShZOffset * offhandWeight;
    pose.leftElbX += atk.leftElbXOffset * offhandWeight;

    pose.scaleX *= atk.scaleX;
    pose.scaleY *= atk.scaleY;
    pose.scaleZ *= atk.scaleZ;
    pose.groundLift += atk.hopLift;

    if (!input.isJumping && atk.kneeBend > 0.001) {
      const kb = atk.kneeBend * (1 - moveBlend * 0.45);
      pose.leftHipX += 0.48 * kb;
      pose.rightHipX += 0.28 * kb;
      pose.leftKneeX -= 0.88 * kb;
      pose.rightKneeX -= 0.68 * kb;
    }

    pose.headYaw = clamp(-atk.torsoYaw * 0.45, -0.42, 0.42);
  }
}
