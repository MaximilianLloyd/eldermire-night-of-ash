import * as THREE from 'three';
import { PLAYER_CONSTANTS } from '../config';
import type { PlayerCombatState, WeaponClass, WeaponDef } from '../types';
import {
  ELEMENT_COLORS,
  HYPER_ARMOR_HEAVY_POISE,
  HYPER_ARMOR_LIGHT_POISE,
  PLUNGE_DAMAGE_MULT,
  PLUNGE_POISE_MULT,
  clamp,
  type AttackAnimProfile,
  type AttackSwingInfo,
  type ComputedPlayerStats,
  type DamageOutcome,
} from './types';

export { getAttackProfile } from './attackProfiles';

// =============================================================================
// HYPER-ARMOR POISE, SWING CONSTRUCTION, PLUNGE SLAM & DAMAGE RESOLUTION
// =============================================================================

/**
 * Grants +45 poise during greatsword/axe light active swings and +65 during
 * heavy swings so committing to heavy weapons isn't constantly interrupted.
 */
export function getHyperArmorPoiseBonus(
  weaponClass: WeaponClass,
  isAttacking: boolean,
  isHeavy: boolean,
  attackProgress: number,
  profile: AttackAnimProfile | null
): number {
  if (!isAttacking || !profile) return 0;
  if (weaponClass !== 'greatsword' && weaponClass !== 'axe') return 0;
  if (attackProgress >= profile.activeStart - 0.1 && attackProgress <= profile.activeEnd + 0.05) {
    return isHeavy ? HYPER_ARMOR_HEAVY_POISE : HYPER_ARMOR_LIGHT_POISE;
  }
  return 0;
}

/** Widens an arc cosine smoothly when cleave boon modifiers exceed 1.0. */
export function applyCleaveArcCos(baseArcCos: number, cleaveMult: number): number {
  if (cleaveMult <= 1.001) return baseArcCos;
  const halfAngle = Math.acos(clamp(baseArcCos, -1, 1));
  const widened = Math.min(Math.PI, halfAngle * cleaveMult);
  return Math.cos(widened);
}

export function buildActiveSwingInfo(params: {
  hitId: number;
  isHeavy: boolean;
  comboIndex: number;
  weapon: WeaponDef;
  profile: AttackAnimProfile;
  state: PlayerCombatState;
  stats: ComputedPlayerStats;
  origin: THREE.Vector3;
  forward: THREE.Vector3;
}): AttackSwingInfo {
  const { hitId, isHeavy, comboIndex, weapon, profile, state, stats, origin, forward } = params;

  const isCrit = Math.random() < stats.critChance;
  const profileCritBase = profile.critMult ?? 1.5;
  const critMult = profileCritBase + (stats.critMult - 1.5);

  const hasFrostBuff = state.buffs.some((b) => b.type === 'weapon_frost');
  const frostPoiseMult = hasFrostBuff ? 1.28 : 1.0;
  const strPoiseMult = 1 + state.attributes.str * 0.025;

  const rawSwingDamage = stats.attackPower * profile.damageMult * (isCrit ? critMult : 1.0);
  const finalDamage = Math.max(1, Math.round(rawSwingDamage));
  const finalPoise = Math.max(
    1,
    Math.round(weapon.stats.poiseDamage * profile.poiseMult * frostPoiseMult * strPoiseMult)
  );
  const swingColor =
    stats.activeElement !== 'none'
      ? ELEMENT_COLORS[stats.activeElement]
      : weapon.accentColor || ELEMENT_COLORS.none;

  const reach = (weapon.stats.reach + profile.reachBonus) * stats.reachMult;
  const arcCos = applyCleaveArcCos(profile.arcCos, stats.cleaveMult);

  return {
    active: true,
    hitId,
    isHeavy,
    comboIndex,
    weapon,
    origin: origin.clone(),
    forward: forward.clone(),
    reach,
    arcCos,
    damage: finalDamage,
    poiseDamage: finalPoise,
    isCrit,
    critChance: stats.critChance,
    critMult,
    element: stats.activeElement,
    elementDamage: Math.round(stats.elementDamage * profile.damageMult),
    color: swingColor,
  };
}

export function buildPlungeSwingInfo(params: {
  hitId: number;
  weapon: WeaponDef;
  state: PlayerCombatState;
  stats: ComputedPlayerStats;
  origin: THREE.Vector3;
  forward: THREE.Vector3;
}): AttackSwingInfo {
  const { hitId, weapon, state, stats, origin, forward } = params;
  const isCrit = Math.random() < stats.critChance;
  const critMult = stats.critMult;
  const hasFrostBuff = state.buffs.some((b) => b.type === 'weapon_frost');
  const frostPoiseMult = hasFrostBuff ? 1.28 : 1.0;
  const strPoiseMult = 1 + state.attributes.str * 0.025;

  const damage = Math.max(
    1,
    Math.round(stats.attackPower * PLUNGE_DAMAGE_MULT * (isCrit ? critMult : 1.0))
  );
  const poiseDamage = Math.max(
    1,
    Math.round(weapon.stats.poiseDamage * PLUNGE_POISE_MULT * frostPoiseMult * strPoiseMult)
  );
  const color =
    stats.activeElement !== 'none'
      ? ELEMENT_COLORS[stats.activeElement]
      : weapon.accentColor || ELEMENT_COLORS.none;

  return {
    active: true,
    hitId,
    isHeavy: true,
    comboIndex: 0,
    weapon,
    origin: origin.clone(),
    forward: forward.clone(),
    reach: Math.max(2.9, (weapon.stats.reach + 0.95) * stats.reachMult),
    arcCos: -1.0,
    damage,
    poiseDamage,
    isCrit,
    critChance: stats.critChance,
    critMult,
    element: stats.activeElement,
    elementDamage: Math.round(stats.elementDamage * PLUNGE_DAMAGE_MULT),
    color,
  };
}

export interface TakeDamageContext {
  state: PlayerCombatState;
  stats: ComputedPlayerStats;
  activeWeapon: WeaponDef;
  playerPos: THREE.Vector3;
  facingYaw: number;
  dodgeIframeTimer: number;
  isAttacking: boolean;
  attackIsHeavy: boolean;
  attackProgress: number;
  attackProfile: AttackAnimProfile | null;
  rawDamage: number;
  attackerPos?: THREE.Vector3;
  poiseHit: number;
}

export interface TakeDamageResult {
  outcome: DamageOutcome;
  damageTaken: number;
  parried: boolean;
  guardBroken: boolean;
  staggered: boolean;
  staggerSec: number;
  staminaRegenDelay?: number;
  cameraShake: number;
  hitFlash: boolean;
  died: boolean;
}

export function resolveTakeDamage(ctx: TakeDamageContext): TakeDamageResult {
  const { state, stats, rawDamage, attackerPos, poiseHit } = ctx;

  if (state.isDead) {
    return {
      outcome: 'dead',
      damageTaken: 0,
      parried: false,
      guardBroken: false,
      staggered: false,
      staggerSec: 0,
      cameraShake: 0,
      hitFlash: false,
      died: false,
    };
  }

  if (ctx.dodgeIframeTimer > 0) {
    return {
      outcome: 'dodged',
      damageTaken: 0,
      parried: false,
      guardBroken: false,
      staggered: false,
      staggerSec: 0,
      cameraShake: 0,
      hitFlash: false,
      died: false,
    };
  }

  let isFrontal = true;
  if (attackerPos) {
    const toAttackerX = attackerPos.x - ctx.playerPos.x;
    const toAttackerZ = attackerPos.z - ctx.playerPos.z;
    const lenSq = toAttackerX * toAttackerX + toAttackerZ * toAttackerZ;
    if (lenSq > 0.0001) {
      const inv = 1 / Math.sqrt(lenSq);
      const fwdX = -Math.sin(ctx.facingYaw);
      const fwdZ = -Math.cos(ctx.facingYaw);
      const dot = fwdX * toAttackerX * inv + fwdZ * toAttackerZ * inv;
      isFrontal = dot >= -0.25;
    }
  }

  if (state.isParryWindow && isFrontal) {
    state.isParryWindow = false;
    state.stamina = Math.min(stats.maxStamina, Math.max(0, state.stamina) + 16);
    return {
      outcome: 'parry',
      damageTaken: 0,
      parried: true,
      guardBroken: false,
      staggered: false,
      staggerSec: 0,
      cameraShake: 0.18,
      hitFlash: false,
      died: false,
    };
  }

  if (state.isBlocking && isFrontal && state.stamina > 0 && poiseHit < 500) {
    const staminaDrain = rawDamage * PLAYER_CONSTANTS.blockStaminaDrainPerDamage;
    const guardBroken = state.stamina < staminaDrain;
    state.stamina = Math.max(0, state.stamina - staminaDrain);

    const blockedDmg = Math.max(1, Math.round(rawDamage * 0.25 * (1 - stats.damageReduction)));
    state.hp = Math.max(0, state.hp - blockedDmg);

    if (state.hp <= 0) {
      return {
        outcome: 'dead',
        damageTaken: blockedDmg,
        parried: false,
        guardBroken,
        staggered: false,
        staggerSec: 0,
        staminaRegenDelay: guardBroken ? 1.15 : 0.72,
        cameraShake: guardBroken ? 0.28 : 0.12,
        hitFlash: false,
        died: true,
      };
    }

    if (guardBroken) {
      state.isBlocking = false;
      return {
        outcome: 'guard_break',
        damageTaken: blockedDmg,
        parried: false,
        guardBroken: true,
        staggered: true,
        staggerSec: 0.42,
        staminaRegenDelay: 1.15,
        cameraShake: 0.28,
        hitFlash: false,
        died: false,
      };
    }

    return {
      outcome: 'block',
      damageTaken: blockedDmg,
      parried: false,
      guardBroken: false,
      staggered: false,
      staggerSec: 0,
      staminaRegenDelay: 0.72,
      cameraShake: 0.12,
      hitFlash: false,
      died: false,
    };
  }

  const finalDamage = Math.max(1, Math.round(rawDamage * (1 - stats.damageReduction)));
  state.hp = Math.max(0, state.hp - finalDamage);
  const shake = clamp(0.14 + finalDamage / 110, 0.14, 0.45);

  if (state.hp <= 0) {
    return {
      outcome: 'dead',
      damageTaken: finalDamage,
      parried: false,
      guardBroken: false,
      staggered: false,
      staggerSec: 0,
      cameraShake: shake,
      hitFlash: true,
      died: true,
    };
  }

  const hyperArmor = getHyperArmorPoiseBonus(
    ctx.activeWeapon.weaponClass,
    ctx.isAttacking,
    ctx.attackIsHeavy,
    ctx.attackProgress,
    ctx.attackProfile
  );
  const effectivePoise = stats.poise + hyperArmor;
  const staggered = poiseHit > effectivePoise;

  return {
    outcome: 'hit',
    damageTaken: finalDamage,
    parried: false,
    guardBroken: false,
    staggered,
    staggerSec: staggered ? 0.28 : 0,
    cameraShake: shake,
    hitFlash: true,
    died: false,
  };
}
