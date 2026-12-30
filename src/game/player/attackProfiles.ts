import type { WeaponClass } from '../types';
import type { AttackAnimProfile } from './types';

// =============================================================================
// WEAPON-CLASS DIFFERENTIATED ATTACK PROFILES (3-HIT LIGHT & HEAVY ARTS)
// =============================================================================

export function getAttackProfile(
  weaponClass: WeaponClass,
  isHeavy: boolean,
  comboIndex: number
): AttackAnimProfile {
  if (isHeavy) {
    switch (weaponClass) {
      case 'dagger':
        return {
          baseDuration: 0.64,
          activeStart: 0.34,
          activeEnd: 0.62,
          damageMult: 1.85,
          poiseMult: 1.9,
          reachBonus: 0.55,
          arcCos: 0.58,
          lungeSpeed: 8.6,
          slashTiltZ: 0.05,
          slashSweepSign: 1,
          critMult: 2.1,
        };
      case 'polearm':
        return {
          baseDuration: 0.78,
          activeStart: 0.38,
          activeEnd: 0.66,
          damageMult: 1.9,
          poiseMult: 2.25,
          reachBonus: 0.65,
          arcCos: 0.58,
          lungeSpeed: 7.8,
          slashTiltZ: 0.05,
          slashSweepSign: 1,
        };
      case 'greatsword':
        // Widened heavy cleave (arcCos 0.0, damageMult 2.1, poiseMult 2.6)
        return {
          baseDuration: 0.88,
          activeStart: 0.42,
          activeEnd: 0.68,
          damageMult: 2.1,
          poiseMult: 2.6,
          reachBonus: 0.45,
          arcCos: 0.0,
          lungeSpeed: 6.0,
          slashTiltZ: 1.38,
          slashSweepSign: 1,
        };
      case 'axe':
        return {
          baseDuration: 0.84,
          activeStart: 0.42,
          activeEnd: 0.68,
          damageMult: 1.95,
          poiseMult: 2.4,
          reachBonus: 0.35,
          arcCos: 0.16,
          lungeSpeed: 5.8,
          slashTiltZ: 1.35,
          slashSweepSign: 1,
        };
      case 'scythe':
        // Wide 190° reaping whirlwind cleave
        return {
          baseDuration: 0.82,
          activeStart: 0.4,
          activeEnd: 0.68,
          damageMult: 1.9,
          poiseMult: 2.15,
          reachBonus: 0.4,
          arcCos: -0.05,
          lungeSpeed: 6.4,
          slashTiltZ: -0.18,
          slashSweepSign: 1,
        };
      case 'sword':
      default:
        return {
          baseDuration: 0.8,
          activeStart: 0.4,
          activeEnd: 0.68,
          damageMult: 1.85,
          poiseMult: 2.2,
          reachBonus: 0.32,
          arcCos: 0.05,
          lungeSpeed: 6.2,
          slashTiltZ: -0.15,
          slashSweepSign: 1,
        };
    }
  }

  switch (weaponClass) {
    case 'dagger':
      // Faster cadence (0.36 / 0.34 / 0.44), stronger lunge (4.8 / 5.2 / 6.8), high critMult
      if (comboIndex === 0) {
        return {
          baseDuration: 0.36,
          activeStart: 0.25,
          activeEnd: 0.56,
          damageMult: 1.0,
          poiseMult: 0.9,
          reachBonus: 0.08,
          arcCos: 0.46,
          lungeSpeed: 4.8,
          slashTiltZ: -0.42,
          slashSweepSign: 1,
          critMult: 1.85,
        };
      }
      if (comboIndex === 1) {
        return {
          baseDuration: 0.34,
          activeStart: 0.24,
          activeEnd: 0.55,
          damageMult: 1.1,
          poiseMult: 1.0,
          reachBonus: 0.14,
          arcCos: 0.42,
          lungeSpeed: 5.2,
          slashTiltZ: 0.38,
          slashSweepSign: -1,
          critMult: 1.85,
        };
      }
      return {
        baseDuration: 0.44,
        activeStart: 0.28,
        activeEnd: 0.6,
        damageMult: 1.38,
        poiseMult: 1.35,
        reachBonus: 0.32,
        arcCos: 0.52,
        lungeSpeed: 6.8,
        slashTiltZ: -0.78,
        slashSweepSign: 1,
        critMult: 2.0,
      };

    case 'polearm':
      // Hit 1: narrow thrust (+0.45 reach, arcCos 0.62) | Hit 2: wide sweep (arcCos 0.05) | Hit 3: overhead chop
      if (comboIndex === 0) {
        return {
          baseDuration: 0.48,
          activeStart: 0.27,
          activeEnd: 0.59,
          damageMult: 1.02,
          poiseMult: 1.05,
          reachBonus: 0.45,
          arcCos: 0.62,
          lungeSpeed: 4.4,
          slashTiltZ: 0.08,
          slashSweepSign: 1,
        };
      }
      if (comboIndex === 1) {
        return {
          baseDuration: 0.5,
          activeStart: 0.26,
          activeEnd: 0.58,
          damageMult: 1.14,
          poiseMult: 1.2,
          reachBonus: 0.35,
          arcCos: 0.05,
          lungeSpeed: 3.8,
          slashTiltZ: 0.25,
          slashSweepSign: -1,
        };
      }
      return {
        baseDuration: 0.58,
        activeStart: 0.31,
        activeEnd: 0.63,
        damageMult: 1.38,
        poiseMult: 1.55,
        reachBonus: 0.42,
        arcCos: 0.48,
        lungeSpeed: 5.2,
        slashTiltZ: -1.2,
        slashSweepSign: 1,
      };

    case 'scythe':
      // Wide 190° reaping cleave across all hits (arcCos -0.05)
      if (comboIndex === 0) {
        return {
          baseDuration: 0.5,
          activeStart: 0.27,
          activeEnd: 0.59,
          damageMult: 1.02,
          poiseMult: 1.0,
          reachBonus: 0.2,
          arcCos: -0.05,
          lungeSpeed: 3.8,
          slashTiltZ: -0.35,
          slashSweepSign: 1,
        };
      }
      if (comboIndex === 1) {
        return {
          baseDuration: 0.48,
          activeStart: 0.25,
          activeEnd: 0.57,
          damageMult: 1.15,
          poiseMult: 1.12,
          reachBonus: 0.25,
          arcCos: -0.05,
          lungeSpeed: 4.2,
          slashTiltZ: 0.32,
          slashSweepSign: -1,
        };
      }
      return {
        baseDuration: 0.6,
        activeStart: 0.31,
        activeEnd: 0.63,
        damageMult: 1.38,
        poiseMult: 1.4,
        reachBonus: 0.34,
        arcCos: -0.05,
        lungeSpeed: 5.4,
        slashTiltZ: -0.75,
        slashSweepSign: 1,
      };

    case 'greatsword':
      if (comboIndex === 0) {
        return {
          baseDuration: 0.54,
          activeStart: 0.28,
          activeEnd: 0.6,
          damageMult: 1.05,
          poiseMult: 1.15,
          reachBonus: 0.12,
          arcCos: 0.12,
          lungeSpeed: 3.6,
          slashTiltZ: -0.4,
          slashSweepSign: 1,
        };
      }
      if (comboIndex === 1) {
        return {
          baseDuration: 0.52,
          activeStart: 0.26,
          activeEnd: 0.58,
          damageMult: 1.18,
          poiseMult: 1.28,
          reachBonus: 0.18,
          arcCos: 0.06,
          lungeSpeed: 4.0,
          slashTiltZ: 0.32,
          slashSweepSign: -1,
        };
      }
      return {
        baseDuration: 0.64,
        activeStart: 0.32,
        activeEnd: 0.64,
        damageMult: 1.45,
        poiseMult: 1.65,
        reachBonus: 0.32,
        arcCos: 0.2,
        lungeSpeed: 5.4,
        slashTiltZ: -0.95,
        slashSweepSign: 1,
      };

    case 'axe':
      if (comboIndex === 0) {
        return {
          baseDuration: 0.5,
          activeStart: 0.27,
          activeEnd: 0.59,
          damageMult: 1.04,
          poiseMult: 1.15,
          reachBonus: 0.04,
          arcCos: 0.22,
          lungeSpeed: 3.8,
          slashTiltZ: -0.5,
          slashSweepSign: 1,
        };
      }
      if (comboIndex === 1) {
        return {
          baseDuration: 0.48,
          activeStart: 0.25,
          activeEnd: 0.57,
          damageMult: 1.15,
          poiseMult: 1.25,
          reachBonus: 0.12,
          arcCos: 0.14,
          lungeSpeed: 4.2,
          slashTiltZ: 0.36,
          slashSweepSign: -1,
        };
      }
      return {
        baseDuration: 0.6,
        activeStart: 0.31,
        activeEnd: 0.63,
        damageMult: 1.42,
        poiseMult: 1.6,
        reachBonus: 0.26,
        arcCos: 0.28,
        lungeSpeed: 5.4,
        slashTiltZ: -0.92,
        slashSweepSign: 1,
      };

    case 'sword':
    default:
      if (comboIndex === 0) {
        return {
          baseDuration: 0.46,
          activeStart: 0.27,
          activeEnd: 0.59,
          damageMult: 1.0,
          poiseMult: 1.0,
          reachBonus: 0,
          arcCos: 0.22,
          lungeSpeed: 3.7,
          slashTiltZ: -0.45,
          slashSweepSign: 1,
        };
      }
      if (comboIndex === 1) {
        return {
          baseDuration: 0.44,
          activeStart: 0.25,
          activeEnd: 0.57,
          damageMult: 1.12,
          poiseMult: 1.12,
          reachBonus: 0.1,
          arcCos: 0.12,
          lungeSpeed: 4.2,
          slashTiltZ: 0.35,
          slashSweepSign: -1,
        };
      }
      return {
        baseDuration: 0.56,
        activeStart: 0.31,
        activeEnd: 0.63,
        damageMult: 1.35,
        poiseMult: 1.45,
        reachBonus: 0.28,
        arcCos: 0.32,
        lungeSpeed: 5.4,
        slashTiltZ: -0.85,
        slashSweepSign: 1,
      };
  }
}
