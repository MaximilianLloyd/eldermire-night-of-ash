import * as THREE from 'three';
import type { RelicDef, WeaponDef, WeaponElement } from '../types';
import { getWeaponById, rollEnemyWeaponDrop } from '../weapons';
import { getRelicById, rollEnemyRelicDrop } from '../items';
import {
  CONSUMABLE_DROPS_BY_TIER,
  type DamageElement,
  type EnemyHitResult,
  type EnemyInstance,
  type EnemyRuntimeContext,
  type EnemyUpdateCallbacks,
  type ExtendedAttackSwing,
  type PlayerAttackHitResult,
} from './types';
import { startMove } from './aiMoves';

// ============================================================================
// Elemental Multipliers, Sovereign Ward & Phase 2 Transition
// ============================================================================

export function getSovereignDamageResist(brokenSealsCount: number): number {
  if (brokenSealsCount <= 0) return 0.4;
  if (brokenSealsCount === 1) return 0.25;
  if (brokenSealsCount === 2) return 0.1;
  return 0.0;
}

function computeElementMultiplier(
  element: WeaponElement,
  enemy: EnemyInstance,
): number {
  if (element === 'silver' && enemy.config.isUndead) {
    return 1.3; // +30% vs undead & wraiths!
  }
  if (element !== 'none' && enemy.config.elementWeakness === element) {
    return 1.25;
  }
  if (element !== 'none' && enemy.config.elementResist === element) {
    return 0.72;
  }
  if (element === 'abyssal' && enemy.config.isBoss) {
    return 1.15;
  }
  if (element === 'ember' && enemy.config.isUndead) {
    return 1.1;
  }
  return 1.0;
}

export function enterSovereignPhase2(
  ctx: EnemyRuntimeContext,
  enemy: EnemyInstance,
): void {
  enemy.phase = 2;
  enemy.growlCooldown = Math.max(enemy.growlCooldown, 8.0);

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

  // Trigger dramatic Phase 2 ignition cinder nova (damage: 0 — visual/pulse only!)
  // so dropping the Sovereign below 50% HP never deals unavoidable instant damage.
  ctx.pendingBossRoar = true;
  ctx.pendingShockwaves.push({
    position: new THREE.Vector3(
      enemy.position.x,
      enemy.position.y + 0.15,
      enemy.position.z,
    ),
    maxRadius: 11.5,
    damage: 0,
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
      startMove(ctx, enemy, cataclysm);
    }
  }
}

export function triggerEnemyDeath(
  ctx: EnemyRuntimeContext,
  enemy: EnemyInstance,
): void {
  enemy.alive = false;
  enemy.state = 'dying';
  enemy.stateTimer = 0;
  enemy.stateDuration = enemy.config.isBoss ? 1.85 : 1.15;
  enemy.activeMove = null;
  enemy.moveTriggered = false;
  enemy.rig.unblockableHalo.visible = false;

  if (enemy.config.isBoss) {
    ctx.defeatedBossIds.add(enemy.archetype);
  }

  let droppedWeapon: WeaponDef | undefined;
  let droppedRelic: RelicDef | undefined;
  let droppedConsumable: { id: string; count: number } | undefined;

  if (enemy.config.isBoss) {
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
    const weaponChance = 0.2 + enemy.config.dangerTier * 0.03;
    if (ctx.combatRng.chance(weaponChance)) {
      droppedWeapon = rollEnemyWeaponDrop(
        enemy.config.dangerTier,
        ctx.combatRng,
      );
    }

    const relicChance = 0.1 + enemy.config.dangerTier * 0.025;
    if (ctx.combatRng.chance(relicChance)) {
      droppedRelic = rollEnemyRelicDrop(enemy.config.dangerTier, ctx.combatRng);
    }

    if (ctx.combatRng.chance(0.3)) {
      const pool =
        CONSUMABLE_DROPS_BY_TIER[enemy.config.dangerTier] ??
        CONSUMABLE_DROPS_BY_TIER[1]!;
      droppedConsumable = {
        id: ctx.combatRng.pick(pool),
        count: 1,
      };
    }
  }

  ctx.pendingDeaths.push({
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

export function flushPendingEvents(
  ctx: EnemyRuntimeContext,
  callbacks: EnemyUpdateCallbacks,
): void {
  if (ctx.pendingDeaths.length > 0) {
    const toEmit = ctx.pendingDeaths.splice(0, ctx.pendingDeaths.length);
    for (const ev of toEmit) {
      callbacks.onEnemyDeath(ev);
    }
  }
  if (ctx.pendingShockwaves.length > 0) {
    const waves = ctx.pendingShockwaves.splice(0, ctx.pendingShockwaves.length);
    for (const wave of waves) {
      callbacks.onShockwaveSpawn(wave);
    }
  }
  if (ctx.pendingTelegraphs.length > 0) {
    const telegraphs = ctx.pendingTelegraphs.splice(
      0,
      ctx.pendingTelegraphs.length,
    );
    for (const t of telegraphs) {
      callbacks.onEnemyTelegraph?.(t.pos, t.unblockable, t.isBoss);
    }
  }
  if (ctx.pendingBossRoar) {
    ctx.pendingBossRoar = false;
    const sov = ctx.enemyById.get('boss_ashen_sovereign');
    if (sov) {
      sov.growlCooldown = Math.max(sov.growlCooldown, 8.0);
    }
    // Suppress onEnemyGrowl when onBossPhase2 fires on the exact same frame!
    callbacks.onBossPhase2?.(
      sov ? sov.config.name : 'The Ashen Sovereign',
      sov ? sov.position.clone() : undefined,
    );
  }
}

// ============================================================================
// Shared Damage Application (HP, Knockback, Poise, Phase 2, Death)
// ============================================================================

function finalizeEnemyHit(
  ctx: EnemyRuntimeContext,
  enemy: EnemyInstance,
  totalDamage: number,
  poiseDamage: number,
  element: WeaponElement,
  dx: number,
  dz: number,
  horizDist: number,
  kbStrength: number,
  isCrit: boolean,
  isRiposte: boolean,
): PlayerAttackHitResult {
  if (element === 'frost') {
    enemy.frostSlowTimer = Math.max(enemy.frostSlowTimer, 3.0);
  }

  // The Ashen Sovereign Elder Seal Ward damage reduction
  let scaledDamage = totalDamage;
  if (enemy.archetype === 'boss_ashen_sovereign') {
    scaledDamage *= 1 - getSovereignDamageResist(ctx.brokenSealsCount);
  }

  const finalDamage = Math.max(1, Math.round(scaledDamage));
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

  // Knockback impulse away from source
  const kbScale = (1 - enemy.config.knockbackResist) * kbStrength;
  if (horizDist > 0.01 && kbScale > 0.2) {
    enemy.knockbackVel.x += (dx / horizDist) * kbScale;
    enemy.knockbackVel.z += (dz / horizDist) * kbScale;
  }

  // Check Ashen Sovereign Phase 2 transition (<= 50% HP)
  if (
    enemy.archetype === 'boss_ashen_sovereign' &&
    enemy.phase === 1 &&
    enemy.hp > 0 &&
    enemy.hp <= enemy.maxHp * 0.5
  ) {
    enterSovereignPhase2(ctx, enemy);
  }

  // Poise damage & stagger check
  let staggeredNow = false;
  if (enemy.hp > 0 && poiseDamage > 0) {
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

  const killed = enemy.hp <= 0;
  if (killed) {
    triggerEnemyDeath(ctx, enemy);
  }

  const hitPos = new THREE.Vector3(
    enemy.position.x,
    enemy.position.y + enemy.config.heightOffset * 0.62,
    enemy.position.z,
  );

  return {
    enemyId: enemy.id,
    enemyName: enemy.config.name,
    hitPos,
    damage: finalDamage,
    isCrit,
    isRiposte,
    killed,
    staggered: staggeredNow,
    isBoss: enemy.config.isBoss,
    isUndead: enemy.config.isUndead,
  };
}

// ============================================================================
// Player Melee Swing Hit Detection & Area-of-Effect Damage
// ============================================================================

export function checkPlayerAttackHits(
  ctx: EnemyRuntimeContext,
  swing: ExtendedAttackSwing,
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
  const elemDamage = swing.elementDamage ?? 0;
  const poiseDamage = swing.poiseDamage;
  const element: WeaponElement = swing.element;

  for (const enemy of ctx.enemies) {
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

    // Combine physical + innate/buff elemental damage, then apply elemental multiplier
    const elemMult = computeElementMultiplier(element, enemy);
    let totalDamage = (baseDamage + elemDamage) * elemMult;

    let isCrit = swing.isCrit;
    let isRiposte = false;

    // Real critical hit multiplier (dagger 1.75x, standard 1.50x, or explicit critMult override)
    if (swing.isCrit) {
      const defaultCritMult =
        swing.weapon.weaponClass === 'dagger' ? 1.75 : 1.5;
      const critMult =
        typeof swing.critMult === 'number' &&
        Number.isFinite(swing.critMult) &&
        swing.critMult > 1
          ? swing.critMult
          : defaultCritMult;
      totalDamage *= critMult;
    }

    // Riposte execution (2.25x, consumed on first strike) vs standard stagger bonus (1.2x)
    if (enemy.state === 'stagger') {
      if (enemy.parryStaggered) {
        totalDamage *= 2.25;
        isRiposte = true;
        isCrit = true;
        enemy.parryStaggered = false;
      } else {
        totalDamage *= 1.2;
      }
    }

    const kbStrength = swing.isHeavy ? 8.5 : 5.2;
    hits.push(
      finalizeEnemyHit(
        ctx,
        enemy,
        totalDamage,
        poiseDamage,
        element,
        dx,
        dz,
        horizDist,
        kbStrength,
        isCrit,
        isRiposte,
      ),
    );
  }

  return hits;
}

export function applyAreaDamage(
  ctx: EnemyRuntimeContext,
  center: THREE.Vector3,
  radius: number,
  damage: number,
  poiseDamage: number,
  element: DamageElement,
  callbacks?: EnemyUpdateCallbacks,
  alreadyHitIds?: Set<string>,
): EnemyHitResult[] {
  const hits: EnemyHitResult[] = [];
  const safeRadius = Math.max(0.1, radius);
  const maxVertDiff = Math.max(4.5, safeRadius + 2.0);

  for (const enemy of ctx.enemies) {
    if (!enemy.alive || enemy.state === 'dying' || enemy.state === 'dead') {
      continue;
    }
    if (alreadyHitIds?.has(enemy.id)) continue;

    const dx = enemy.position.x - center.x;
    const dz = enemy.position.z - center.z;
    const horizDist = Math.hypot(dx, dz);
    if (horizDist > safeRadius + enemy.config.radius) continue;

    const enemyCenterY = enemy.position.y + enemy.config.heightOffset * 0.55;
    if (Math.abs(enemyCenterY - center.y) > maxVertDiff) continue;

    alreadyHitIds?.add(enemy.id);

    const elemMult = computeElementMultiplier(element, enemy);
    let totalDamage = damage * elemMult;

    if (enemy.state === 'stagger') {
      totalDamage *= 1.2;
    }

    const kbStrength = poiseDamage >= 50 ? 9.0 : 5.8;
    hits.push(
      finalizeEnemyHit(
        ctx,
        enemy,
        totalDamage,
        poiseDamage,
        element,
        dx,
        dz,
        horizDist,
        kbStrength,
        false,
        false,
      ),
    );
  }

  if (callbacks) {
    flushPendingEvents(ctx, callbacks);
  }

  return hits;
}

export function staggerEnemyFromParry(
  ctx: EnemyRuntimeContext,
  enemyId: string,
): void {
  const enemy = ctx.enemyById.get(enemyId);
  if (
    !enemy ||
    !enemy.alive ||
    enemy.state === 'dying' ||
    enemy.state === 'dead'
  ) {
    return;
  }
  enemy.state = 'stagger';
  enemy.stateTimer = 0;
  enemy.stateDuration = 1.8; // 1.8-second stunned stagger window for 2.25x riposte!
  enemy.parryStaggered = true;
  enemy.poise = enemy.maxPoise;
  enemy.activeMove = null;
  enemy.moveTriggered = false;
  enemy.hitFlashTimer = 0.22;
  enemy.attackCooldown = 0.9;
}
