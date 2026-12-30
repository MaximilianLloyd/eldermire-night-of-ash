import * as THREE from 'three';
import { PLAYER_CONSTANTS } from '../config';
import { lerp } from '../rng';
import {
  SEPARATION_DIST_SQ,
  type EnemyInstance,
  type EnemyMoveDef,
  type EnemyRuntimeContext,
  type EnemyUpdateCallbacks,
} from './types';

// ============================================================================
// Move Selection, Wind-Up Start, Alert & Impact Execution
// ============================================================================

export function startMove(
  ctx: EnemyRuntimeContext,
  enemy: EnemyInstance,
  move: EnemyMoveDef,
  callbacks?: EnemyUpdateCallbacks,
): void {
  enemy.activeMove = move;
  enemy.moveTriggered = false;
  enemy.state = 'windup';
  enemy.stateTimer = 0;
  const phaseTelegraphMult =
    enemy.archetype === 'boss_ashen_sovereign' && enemy.phase === 2 ? 0.8 : 1.0;
  enemy.stateDuration =
    move.telegraphSec *
    phaseTelegraphMult *
    (enemy.frostSlowTimer > 0 ? 1.2 : 1.0);

  // Audio/UI telegraph cue on windup start for unblockable or boss attacks
  if (move.unblockable || enemy.config.isBoss) {
    const pos = new THREE.Vector3(
      enemy.position.x,
      enemy.position.y + enemy.config.heightOffset * 0.65,
      enemy.position.z,
    );
    if (callbacks) {
      callbacks.onEnemyTelegraph?.(pos, move.unblockable, enemy.config.isBoss);
    } else {
      ctx.pendingTelegraphs.push({
        pos,
        unblockable: move.unblockable,
        isBoss: enemy.config.isBoss,
      });
    }
  }
}

export function enterAlert(
  enemy: EnemyInstance,
  callbacks: EnemyUpdateCallbacks,
): void {
  enemy.state = 'alert';
  enemy.stateTimer = 0;
  enemy.stateDuration = enemy.config.isBoss ? 0.5 : 0.32;

  // Suppress onEnemyGrowl when onBossEngage fires on the exact same frame!
  if (enemy.config.isBoss && !enemy.bossEngaged) {
    enemy.bossEngaged = true;
    enemy.growlCooldown = Math.max(enemy.growlCooldown, 8.0);
    callbacks.onBossEngage?.(enemy.config.name, enemy.position.clone());
  } else {
    enemy.growlCooldown = Math.max(enemy.growlCooldown, 5.0);
    callbacks.onEnemyGrowl?.(
      enemy.config.isBoss,
      enemy.archetype,
      enemy.position.clone(),
    );
  }
}

export function chooseAttackMove(
  ctx: EnemyRuntimeContext,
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

  let roll = ctx.combatRng.range(0, totalWeight);
  for (const move of candidates) {
    roll -= move.weight;
    if (roll <= 0) return move;
  }
  return candidates[candidates.length - 1] ?? null;
}

export function executeMoveImpact(
  ctx: EnemyRuntimeContext,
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

    const target = ctx.tmpVecA.set(playerPos.x, playerPos.y + 1.15, playerPos.z);
    const baseDir = ctx.tmpVecB.subVectors(target, origin);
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

  // Slam shockwave: let onShockwaveSpawn handle the impact cleanly on a single hit
  // (never also fire onEnemyAttackHit on the exact same tick to prevent double-hits!).
  if (move.kind === 'slam_shockwave') {
    const impactX = enemy.position.x + fwdX * (enemy.config.radius + 1.2);
    const impactZ = enemy.position.z + fwdZ * (enemy.config.radius + 1.2);
    const impactY = ctx.terrain.getHeight(impactX, impactZ);

    const distToImpact = Math.hypot(
      playerPos.x - impactX,
      playerPos.z - impactZ,
    );
    const isDirectSlam =
      distToImpact <= move.hitRange * 0.85 + PLAYER_CONSTANTS.playerRadius;
    const slamDamage = isDirectSlam
      ? move.damage
      : (move.shockwaveDamage ?? Math.round(move.damage * 0.78));

    callbacks.onShockwaveSpawn({
      position: new THREE.Vector3(impactX, impactY + 0.12, impactZ),
      maxRadius: move.shockwaveRadius ?? 8.0,
      damage: slamDamage,
      color: move.shockwaveColor ?? 0xff5522,
      enemyId: enemy.id,
      enemyName: enemy.config.name,
    });
    return;
  }

  // Standard melee cone hit check against player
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

export function applySiblingSeparation(
  ctx: EnemyRuntimeContext,
  enemy: EnemyInstance,
  selfIdx: number,
  dt: number,
): void {
  let pushX = 0;
  let pushZ = 0;
  for (let j = 0; j < ctx.enemies.length; j++) {
    if (j === selfIdx) continue;
    const other = ctx.enemies[j]!;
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
